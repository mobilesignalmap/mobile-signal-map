// What leaves the browser when somebody reports, and what is deleted.
import assert from 'node:assert/strict';
import { after, test } from 'node:test';
import { dayNumber, weekOf } from '../../core/week.js';
import { serveSite } from '../../tools/site.js';
import { smallSite } from './small-data.js';

const site = smallSite();
after(site.remove);
const { openOutbox } = await site.load('js/outbox.js');

const TODAY = dayNumber('2026-12-29');

function setUp(answers = []) {
  const kept = new Map();
  const sent = [];
  const outbox = openOutbox({
    storage: { getItem: (key) => kept.get(key) ?? null, setItem: (key, value) => kept.set(key, value) },
    today: () => weekOf('2026-12-29'),
    send: async (path, body) => {
      sent.push([path, structuredClone(body)]);
      const answer = answers.shift() ?? 200;
      if (typeof answer === 'function') return answer();
      if (answer === 'offline') throw new TypeError('Failed to fetch');
      return { ok: answer === 200, status: answer };
    },
  });
  return { outbox, sent, answers, kept, states: () => outbox.reports().map(({ state }) => state) };
}

const report = (id, more = {}) => ({
  id, day: TODAY, code: '0500506001', place: 'Bagong Abre, City of Legazpi, Albay', brand: 'TM', network: 'globe',
  areas: ['ph:0500506001', 'ph:0500506000'], level: 0, inside: true, usual: true, powercut: null, consent: 1, ...more,
});
const tokens = ([, { votes }]) => votes.map(({ token }) => token);

test('a report becomes one vote for each area, and carries nothing else', async () => {
  const { outbox, sent, states } = setUp();
  outbox.add(report('a'));
  await outbox.flush();
  assert.deepEqual(states(), ['sent']);
  const [[path, body]] = sent;
  assert.equal(path, '/v1/votes');
  assert.deepEqual(body.votes.map(({ token, ...vote }) => vote), ['ph:0500506001', 'ph:0500506000'].map((area) => ({
    area, network: 'globe', kind: 'person', week: 2974, level: 0, inside: 0, outside: null, usual: true, powercut: null,
  })));
  assert.equal(new Set(tokens(sent[0])).size, 2);
  assert.doesNotMatch(JSON.stringify(body), /TM|Bagong|20816/, 'the brand, the name and the day stay here');
  await outbox.flush();
  assert.equal(sent.length, 1, 'nothing is sent twice');
});

test('without internet, or while the server is closed or busy, a report waits', async () => {
  const { outbox, states } = setUp(['offline', 503, 429, 500, 404]);
  outbox.add(report('a'));
  for (let i = 0; i < 5; i++) {
    await outbox.flush();
    assert.deepEqual(states(), ['waiting']);
  }
  await outbox.flush();
  assert.deepEqual(states(), ['sent']);
});

test('a report the server refuses is not sent again, and does not block the next one', async () => {
  for (const answer of [400, 413]) {
    const { outbox, sent, states } = setUp([answer]);
    outbox.add(report('a'));
    outbox.add(report('b', { network: 'smart' }));
    await outbox.flush();
    await outbox.flush();
    assert.deepEqual(states(), ['refused', 'sent']);
    assert.equal(sent.length, 2);
  }
});

test('several reports from one phone make one vote per area, by the rule in core/vote.js', async () => {
  const { outbox, sent } = setUp();
  outbox.add(report('a', { day: TODAY - 1, level: 0, inside: true, usual: true }));
  outbox.add(report('b', { level: 3, inside: false, usual: null, powercut: true, areas: ['ph:0500506002', 'ph:0500506000'] }));
  await outbox.flush();
  const [barangayVote, townVote] = sent[1][1].votes;
  assert.deepEqual([barangayVote.level, barangayVote.inside, barangayVote.outside, barangayVote.usual], [3, null, 3, null]);
  assert.deepEqual([townVote.level, townVote.inside, townVote.outside, townVote.usual, townVote.powercut], [0, 0, 3, true, true]);
  assert.equal(tokens(sent[0])[1], townVote.token, 'the town still hears one voice');
});

test('deleting: the server forgets the votes, also when it is told later', async () => {
  const { outbox, sent, answers } = setUp();
  outbox.add(report('a'));
  await outbox.flush();
  outbox.remove('a');
  assert.deepEqual(outbox.reports(), []);
  answers.push('offline');
  await outbox.flush();
  assert.equal(outbox.toForget(), 2);
  await outbox.flush();
  assert.equal(outbox.toForget(), 0);
  assert.deepEqual(sent.at(-1), ['/v1/forget', { tokens: tokens(sent[0]) }]);
});

test('deleting one of two reports from the same town leaves the voice of the other', async () => {
  const { outbox, sent } = setUp();
  outbox.add(report('a'));
  outbox.add(report('b', { level: 3, usual: null, areas: ['ph:0500506002', 'ph:0500506000'] }));
  await outbox.flush();
  outbox.remove('a');
  await outbox.flush();
  assert.deepEqual(sent[2], ['/v1/forget', { tokens: tokens(sent[0]) }]);
  assert.deepEqual(sent[3][1].votes.map(({ area, level }) => [area, level]), [['ph:0500506002', 3], ['ph:0500506000', 3]]);
  assert.equal(sent.length, 4);
});

test('deleting one of two reports from the same place: we say "deleted" only when the server has forgotten it', async () => {
  const { outbox, sent, answers, states } = setUp();
  outbox.add(report('a'));
  outbox.add(report('b', { level: 3, usual: null }));
  await outbox.flush();
  outbox.remove('a');
  answers.push('offline');
  await outbox.flush();
  assert.equal(outbox.toForget(), 2);
  answers.push(200, 503); // the server is closed: it takes deletions and no votes
  await outbox.flush();
  assert.equal(outbox.toForget(), 0);
  assert.deepEqual(sent.at(-2), ['/v1/forget', { tokens: tokens(sent[0]) }]);
  assert.deepEqual(states(), ['waiting']);
  await outbox.flush();
  assert.deepEqual([states(), sent.at(-1)[1].votes[0].level], [['sent'], 3]);
});

test('deleting a report while another one from the same place is being sent keeps the voice of the other', async () => {
  const { outbox, sent, answers, states } = setUp();
  outbox.add(report('a'));
  await outbox.flush();
  outbox.add(report('b', { level: 3, usual: null }));
  answers.push(() => {
    outbox.remove('a');
    return { ok: true, status: 200 };
  });
  await outbox.flush();
  await outbox.flush();
  assert.deepEqual(sent.map(([path]) => path), ['/v1/votes', '/v1/votes', '/v1/forget', '/v1/votes']);
  assert.deepEqual([states(), sent[3][1].votes[0].level], [['sent'], 3]);
});

test('deleting works for a report nobody got, one whose answer was lost, and one that is on its way', async () => {
  const never = setUp();
  never.outbox.add(report('a'));
  never.outbox.remove('a');
  await never.outbox.flush();
  assert.deepEqual(never.sent, []);

  const lost = setUp(['offline']);
  lost.outbox.add(report('a'));
  await lost.outbox.flush();
  lost.outbox.remove('a');
  await lost.outbox.flush();
  assert.equal(lost.sent[1][0], '/v1/forget', 'the server may have it although we got no answer');

  const underway = setUp([() => {
    underway.outbox.remove('a');
    return { ok: true, status: 200 };
  }]);
  underway.outbox.add(report('a'));
  await underway.outbox.flush();
  await underway.outbox.flush();
  assert.deepEqual(underway.sent.map(([path]) => path), ['/v1/votes', '/v1/forget']);
  assert.deepEqual(underway.states(), []);
});

test('two tabs: what one deletes while the other is still sending it does not stay on the server', async () => {
  const kept = new Map();
  const storage = { getItem: (key) => kept.get(key) ?? null, setItem: (key, value) => kept.set(key, value) };
  /** A tab with a line that brings votes to the server only after wait. lost: the answer never comes back. */
  const tab = (server, wait = 0, lost = false) => openOutbox({ storage, today: () => weekOf('2026-12-29'), send: async (path, { votes, tokens }) => {
    if (votes) await new Promise((resolve) => setTimeout(resolve, wait));
    votes?.forEach((vote) => server.set(vote.token, vote));
    tokens?.forEach((token) => server.delete(token));
    if (votes && lost) throw new TypeError('Failed to fetch');
    return { ok: true, status: 200 };
  } });
  const during = async (map, change) => {
    const sending = map.flush();
    await new Promise((resolve) => setTimeout(resolve, 20));
    await change();
    await sending;
  };
  for (const lost of [false, true]) {
    const server = new Map();
    const [map, mine] = [tab(server, 100, lost), tab(server)];
    map.add(report('a'));
    await during(map, () => { mine.removeAll(); return mine.flush(); });
    await mine.flush(); // the next page that opens
    assert.deepEqual([server.size, mine.toForget()], [0, 0], lost ? 'the answer was lost' : 'the answer came');
  }

  const server = new Map();
  const [map, mine] = [tab(server, 100), tab(server)];
  map.add(report('a'));
  await map.flush();
  map.add(report('b', { level: 3, usual: null }));
  await during(map, () => { mine.remove('a'); return mine.flush(); });
  assert.deepEqual([...server.values()].map(({ level, inside }) => [level, inside]), [[3, 3], [3, 3]], 'only what the other report says');
});

test('deleting everything also makes the next report come from a stranger', async () => {
  const { outbox, sent } = setUp();
  outbox.add(report('a'));
  outbox.add(report('b', { network: 'smart' }));
  await outbox.flush();
  outbox.removeAll();
  await outbox.flush();
  assert.deepEqual(new Set(sent[2][1].tokens), new Set([...tokens(sent[0]), ...tokens(sent[1])]));
  outbox.add(report('c'));
  await outbox.flush();
  assert.notEqual(tokens(sent[3])[0], tokens(sent[0])[0]);
});

test('reports older than the server keeps them leave the list', () => {
  const { outbox } = setUp();
  outbox.add(report('old', { day: TODAY - 53 * 7 }));
  outbox.add(report('kept', { day: TODAY - 52 * 7 }));
  assert.deepEqual(outbox.reports().map(({ id }) => id), ['kept']);
});

test('the pretend server of --serve takes reports and forgets them', async (t) => {
  const { server, votes } = await serveSite({ dir: site.dir, data: site.data, port: 0 });
  t.after(() => server.close().closeAllConnections());
  const address = `http://127.0.0.1:${server.address().port}`;
  const kept = new Map();
  const outbox = openOutbox({
    storage: { getItem: (key) => kept.get(key) ?? null, setItem: (key, value) => kept.set(key, value) },
    send: (path, body) => fetch(address + path, { method: 'POST', body: JSON.stringify(body) }),
  });
  outbox.add(report('a', { day: Math.floor(Date.now() / 86_400_000) }));
  await outbox.flush();
  assert.deepEqual([...votes.values()].map(({ area }) => area), ['ph:0500506001', 'ph:0500506000']);
  outbox.removeAll();
  await outbox.flush();
  assert.equal(votes.size, 0);
});
