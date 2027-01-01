// The reports made in this browser. They stay here until the server says it has them, and can be deleted from here.
// Nothing in this file touches the page, so the tests can run it.

import { KEEP_WEEKS } from '../core/rules.js';
import { makeToken, newSecret } from '../core/token.js';
import { voteOf } from '../core/vote.js';
import { localDate, weekOf, weekOfDay } from '../core/week.js';

const KEY = 'mobile-signal-map-reports';
const FORGET_AT_ONCE = 500; // the server takes no more in one request

const lastOf = (list) => list[list.length - 1]; // not findLast(), which many older phones do not have

/**
 * A report is { id, day, areas, network, level, inside, usual, powercut, consent, state } and whatever the page wants to
 * remember with it. state is 'waiting', 'sent' or 'refused'. tokens is added when we first try to send it.
 * send(path, body) must give back an answer like fetch does, or fail when there is no connection.
 */
export function openOutbox({ storage, send, changed = () => {}, today = () => weekOf(localDate()) }) {
  const load = () => ({ secret: null, reports: [], forget: [], ...JSON.parse(storage.getItem(KEY)) });
  const change = (edit) => {
    const box = load();
    edit(box);
    box.secret ??= newSecret();
    storage.setItem(KEY, JSON.stringify(box));
    changed();
  };

  const sharing = (report, area) => (other) => other.network === report.network && other.areas.includes(area) && other.state !== 'refused';

  /** One vote for each area, made from everything this browser reported there on this network. */
  const votesOf = ({ secret, reports }, report) =>
    Promise.all(report.areas.map(async (area) => {
      const mine = reports.filter(sharing(report, area));
      const { day, level, inside, outside } = voteOf(mine);
      const last = (name, list) => lastOf(list.filter((one) => one[name] !== null))?.[name] ?? null;
      return {
        token: await makeToken(secret, area, report.network), area, network: report.network, kind: 'person', week: weekOfDay(day),
        level, inside, outside,
        usual: level === 0 ? last('usual', mine.filter((one) => one.level === 0)) : null,
        powercut: last('powercut', mine),
      };
    }));

  async function run() {
    for (let { forget } = load(); forget.length; { forget } = load()) {
      const tokens = [...new Set(forget)].slice(0, FORGET_AT_ONCE);
      if (!(await send('/v1/forget', { tokens })).ok) return;
      change((box) => {
        box.forget = box.forget.filter((token) => !tokens.includes(token));
        for (const token of tokens) { // the vote may also have held another report of ours, so that one is sent again
          const other = lastOf(box.reports.filter((one) => one.state !== 'refused' && one.tokens?.includes(token)));
          if (other) other.state = 'waiting';
        }
      });
    }
    for (const { id } of load().reports.filter(({ state }) => state === 'waiting')) {
      const box = load();
      const report = box.reports.find((one) => one.id === id);
      if (!report) continue; // deleted while we sent another one
      const votes = await votesOf(box, report);
      const set = (values) => change(({ reports }) => Object.assign(reports.find((one) => one.id === id) ?? {}, values));
      const tokens = votes.map(({ token }) => token);
      const isGone = () => !load().reports.some((one) => one.id === id);
      set({ tokens }); // before sending: a lost answer does not mean a lost report
      if (isGone()) continue; // deleted while we made the votes
      // Another tab may delete a report while its votes are on their way. If the server hears of that first, the votes come after it and would stay. So
      // look again when they have arrived, and tell the server once more.
      const answer = await send('/v1/votes', { v: 1, consent: report.consent, votes })
        .finally(() => isGone() && change(({ forget }) => forget.push(...tokens)));
      if (isGone()) return run();
      if (answer.ok) {
        const now = await votesOf(load(), report);
        const isSame = JSON.stringify(now) === JSON.stringify(votes); // else another report of this place was deleted, and this one goes out again without it
        set({ state: isSame ? 'sent' : 'waiting' });
        if (!isSame) return run();
      } else if (answer.status === 400 || answer.status === 413) set({ state: 'refused' });
      else return; // closed, too busy or broken: keep it and try again later
    }
  }

  let running = Promise.resolve();

  return {
    /** All reports, oldest first. Those the server has deleted because of their age are dropped here too. */
    reports() {
      const box = load();
      const kept = box.reports.filter(({ day }) => weekOfDay(day) >= today() - KEEP_WEEKS);
      if (kept.length < box.reports.length) change((now) => (now.reports = kept));
      return kept;
    },
    /** How many deletions the server does not know about yet. */
    toForget: () => load().forget.length,
    add: (report) => change(({ reports }) => reports.push({ ...report, state: 'waiting' })),
    remove(id) {
      change((box) => {
        const report = box.reports.find((one) => one.id === id);
        box.reports = box.reports.filter((one) => one !== report);
        box.forget.push(...(report?.tokens ?? []));
      });
    },
    removeAll: () => change((box) => {
      box.forget.push(...new Set(box.reports.flatMap(({ tokens }) => tokens ?? [])));
      box.reports = [];
      box.secret = null; // the next report starts as a stranger
    }),
    /** Sends what is waiting, one request after the other. Fails quietly: everything stays here until it worked. */
    flush: () => (running = running.then(run).catch(() => {})),
  };
}
