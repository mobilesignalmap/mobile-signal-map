// The reports made in this browser. They wait here until the server has them, and can be deleted from here. This file
// doesn't use the DOM, so the tests can run it.

import { KEEP_WEEKS } from '../core/rules.js';
import { makeToken, newSecret } from '../core/token.js';
import { voteOf } from '../core/vote.js';
import { localDate, weekOf, weekOfDay } from '../core/week.js';

const KEY = 'mobile-signal-map-reports';
const FORGET_AT_ONCE = 500; // the server's limit for one request

const lastOf = (list) => list[list.length - 1]; // many older phones don't have findLast()

/**
 * A report is { id, day, areas, network, level, inside, usual, powercut, consent, state }, plus anything else the page wants
 * to store with it. state is 'waiting', 'sent' or 'refused'. tokens is added on the first attempt to send it.
 * send(path, body) has to return a response like fetch does, or fail if there's no connection.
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

  /** One vote for each area, based on all reports from this browser for that area and network. */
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
        for (const token of tokens) { // the vote may also have included another report, so that one is sent again
          const other = lastOf(box.reports.filter((one) => one.state !== 'refused' && one.tokens?.includes(token)));
          if (other) other.state = 'waiting';
        }
      });
    }
    for (const { id } of load().reports.filter(({ state }) => state === 'waiting')) {
      const box = load();
      const report = box.reports.find((one) => one.id === id);
      if (!report) continue; // deleted while another one was being sent
      const votes = await votesOf(box, report);
      const set = (values) => change(({ reports }) => Object.assign(reports.find((one) => one.id === id) ?? {}, values));
      const tokens = votes.map(({ token }) => token);
      const isGone = () => !load().reports.some((one) => one.id === id);
      set({ tokens }); // before sending, because the report may have arrived even if the response is lost
      if (isGone()) continue; // deleted while the votes were being made
      // Another tab can delete a report while its votes are on their way. If the deletion reaches the server first, the
      // votes arrive later and would
      // stay. So check again once they've arrived, and delete them again.
      const answer = await send('/v1/votes', { v: 1, consent: report.consent, votes })
        .finally(() => isGone() && change(({ forget }) => forget.push(...tokens)));
      if (isGone()) return run();
      if (answer.ok) {
        const now = await votesOf(load(), report);
        const isSame = JSON.stringify(now) === JSON.stringify(votes); // otherwise another report for this place was deleted, and this one is sent again without it
        set({ state: isSame ? 'sent' : 'waiting' });
        if (!isSame) return run();
      } else if (answer.status === 400 || answer.status === 413) set({ state: 'refused' });
      else return; // closed, too busy or broken: keep it and try again later
    }
  }

  let running = Promise.resolve();

  return {
    /** All reports, oldest first. Those that the server has deleted because of their age are removed here too. */
    reports() {
      const box = load();
      const kept = box.reports.filter(({ day }) => weekOfDay(day) >= today() - KEEP_WEEKS);
      if (kept.length < box.reports.length) change((now) => (now.reports = kept));
      return kept;
    },
    /** Number of deletions that haven't been sent to the server yet. */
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
      box.secret = null; // new reports can't be linked to the old ones
    }),
    /** Sends the waiting reports one after another. Errors are ignored, and everything stays here until it has been sent. */
    flush: () => (running = running.then(run).catch(() => {})),
  };
}
