// The same requests against both hosts of the server: Node, and the Worker as "wrangler deploy" would upload it, in a
// simulator on this computer. The Worker part needs "npm ci --prefix server" first and is skipped without it.

import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { connect } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { after, afterEach, before, beforeEach, describe, test } from 'node:test';
import { setImmediate } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { hexAreas } from '../core/area.js';
import { METHOD } from '../core/rules.js';
import { newSecret, makeToken } from '../core/token.js';
import { monthOfWeek, weekOf, weekOfDay } from '../core/week.js';
import { blockOf, createApp, whyClosed } from '../server/app.js';
import { serve } from '../server/node.js';

const path = (name) => fileURLToPath(new URL(`../${name}`, import.meta.url));
const spec = JSON.parse(readFileSync(path('spec/vectors.json')));

const TODAY = Math.floor(Date.now() / 86400000);
const WEEK = weekOfDay(TODAY);
const [H8, H6] = hexAreas(13.1391, 123.7438);
const [BARANGAY, TOWN] = ['ph:0500506012', 'ph:0500506000'];
const TABLES = ['votes', 'crowds', 'salts', 'results', 'run'];
const SITE = 'https://map.example';
const SETTINGS = { OPEN: 'yes', OPERATOR_NAME: 'Test', OPERATOR_EMAIL: 'test@example.org', COUNTRIES: 'ph', ORIGINS: SITE };

function nodeHost(folder) {
  const file = join(folder, 'test.sqlite');
  let server;
  return {
    addressHeader: 'x-real-ip',
    async start(settings) {
      await server?.close();
      server = await serve({ DB: file, PORT: '0', ADDRESS_HEADER: 'X-Real-IP', ...settings });
      this.url = `http://127.0.0.1:${server.port}`;
    },
    async sql(text) {
      const db = new DatabaseSync(file);
      const rows = db.prepare(text).all();
      db.close();
      return rows;
    },
    jobs: () => server.jobs(),
    stop: () => server.close(),
  };
}

async function workerHost() {
  const { createTestHarness } = await import('../server/node_modules/wrangler/wrangler-dist/cli.js');
  const workers = (vars) => ({ workers: [{ configPath: path('server/wrangler.jsonc'), vars }] });
  const simulator = createTestHarness();
  const db = async () => (await simulator.getWorker().getEnv()).DB;
  let started = false;
  return {
    addressHeader: 'cf-connecting-ip',
    async start(settings) {
      await simulator.update(workers(settings));
      this.url = (await simulator.listen()).url.origin;
      if (started) return;
      const schema = readFileSync(path('server/schema.sql'), 'utf8').replace(/--.*/g, '');
      const d1 = await db();
      await d1.batch(schema.split(';').filter((part) => part.trim()).map((part) => d1.prepare(part)));
      started = true;
    },
    sql: async (text) => (await (await db()).prepare(text).all()).results,
    jobs: () => simulator.getWorker().scheduled({ cron: '0 16 * * SUN' }),
    stop: () => simulator.close(),
  };
}

for (const [name, makeHost] of [['Node', nodeHost], ['Worker', workerHost]]) {
  const skip = name === 'Worker' && !existsSync(path('server/node_modules')) && 'run "npm ci --prefix server" to test this host too';
  describe(name, { skip }, () => {
    let folder;
    let host;
    before(async () => {
      folder = mkdtempSync(join(tmpdir(), 'mobile-signal-map-'));
      host = await makeHost(folder);
      await host.start(SETTINGS);
    });
    beforeEach(async () => {
      for (const table of TABLES) await host.sql(`DELETE FROM ${table}`);
    });
    after(async () => {
      await host.stop();
      rmSync(folder, { recursive: true });
    });

    // Every phone gets an address of its own, so that only the tests about crowds meet the crowding rule.
    let phones = 0;
    const newPhone = (address = `10.0.${phones >> 8}.${phones++ & 255}`) => ({ secret: newSecret(), address });
    const voteOf = async ({ secret }, area, more = {}) => ({
      area, network: 'globe', kind: 'phone', week: WEEK, level: 3, inside: null, outside: null, usual: null, powercut: null,
      ...more, token: more.token ?? await makeToken(secret, area, more.network ?? 'globe'),
    });

    async function call(route, body, { address = '10.9.9.9', headers = {} } = {}) {
      const answer = await fetch(host.url + route, {
        method: body === undefined ? 'GET' : 'POST',
        headers: { [host.addressHeader]: address, ...headers },
        body: body === undefined || typeof body === 'string' || body instanceof Uint8Array ? body : JSON.stringify(body),
      });
      const text = await answer.text();
      return { status: answer.status, headers: answer.headers, text, body: text && JSON.parse(text) };
    }
    const post = (votes, from) => call('/v1/votes', { v: 1, consent: 1, votes }, from);

    /** One request from one phone: the same vote for each area. */
    async function send(phone, areas, more) {
      const answer = await post(await Promise.all([areas].flat().map((area) => voteOf(phone, area, more))), phone);
      assert.deepEqual([answer.status, answer.body], [200, { saved: [areas].flat().length }]);
    }
    async function sendMany(count, areas, more) {
      const all = Array.from({ length: count }, () => newPhone());
      for (const phone of all) await send(phone, areas, more);
      return all;
    }

    async function runWeekly() {
      await host.sql('DELETE FROM run');
      await host.jobs();
    }
    async function results() {
      await runWeekly();
      const { text, body } = await call('/v1/results');
      assert.equal(body.next, null);
      return { text, rows: body.rows, of: (area, network = 'globe') => body.rows.find((row) => row.area === area && row.network === network) };
    }
    const count = async (table, where = '1') => (await host.sql(`SELECT count(*) AS n FROM ${table} WHERE ${where}`))[0].n;

    test('one visit is saved as separate votes, and the results have the agreed form', async () => {
      const day = { week: WEEK - 2 };
      await sendMany(4, [H8, H6, BARANGAY, TOWN], { ...day, inside: 3, powercut: true });
      await sendMany(2, [BARANGAY, TOWN], { ...day, inside: 0, outside: 2, powercut: false, kind: 'person', level: 2, usual: true });
      await send(newPhone(), TOWN, { level: 0, inside: 0, usual: true, kind: 'person', week: WEEK - 5 });
      await send(newPhone(), TOWN, { level: 0, inside: 0, usual: false, week: WEEK - 40 });
      assert.equal(await count('votes'), 4 * 4 + 2 * 2 + 2);

      const { rows, of } = await results();
      assert.deepEqual(rows.map((row) => row.area), [TOWN, BARANGAY]);
      assert.deepEqual(of(TOWN), {
        area: TOWN, network: 'globe', n: [2, 0, 2, 4], w: [1.5, 0, 2, 4], people: 3, usual: 1,
        short: false, last: monthOfWeek(WEEK - 2),
        inside: { n: [4, 0, 0, 4], w: [3.5, 0, 0, 4] }, outside: null, powercut: [4, 2], showed5g: null,
      });
      assert.deepEqual([of(BARANGAY).short, of(BARANGAY).usual], [null, 0]);
    });

    test('four phones never appear, in any form', async () => {
      const four = await sendMany(4, [H8, H6, BARANGAY], { inside: 1, outside: 1, powercut: true });
      await sendMany(3, BARANGAY, { network: 'smart' });
      assert.deepEqual((await results()).rows, []);

      // Sending again makes no fifth phone, and a held vote is not one either.
      for (const phone of four) await send(phone, [H8, BARANGAY], { level: 0, inside: 1, outside: 1, powercut: true });
      const crowd = newPhone();
      await send(crowd, BARANGAY);
      await host.sql(`UPDATE votes SET held = 1 WHERE token = '${await makeToken(crowd.secret, BARANGAY, 'globe')}'`);
      const { text } = await results();
      for (const area of [H8, H6, BARANGAY]) assert.ok(!text.includes(area));

      // A fifth phone gives an answer for the barangay. It did not say if it was inside, so that stays hidden.
      const fifth = newPhone();
      await send(fifth, BARANGAY);
      const { rows, of } = await results();
      assert.equal(rows.length, 1);
      const { n, inside, outside, powercut } = of(BARANGAY);
      assert.deepEqual([n, inside, outside, powercut], [[4, 0, 0, 1], null, null, null]);

      // When it takes its vote back, the answer goes with the next weekly run.
      const token = await makeToken(fifth.secret, BARANGAY, 'globe');
      assert.deepEqual((await call('/v1/forget', { tokens: [token] })).body, { removed: 1 });
      assert.deepEqual((await results()).rows, []);
    });

    test('inside and outside stay hidden while they give away fewer than 5 other phones', async () => {
      await sendMany(6, BARANGAY, { level: 3, inside: 3 });
      assert.deepEqual((await results()).of(BARANGAY).inside.n, [0, 0, 0, 6]); // everybody was inside
      await sendMany(1, BARANGAY, { level: 0, outside: 0 });
      assert.deepEqual([(await results()).of(BARANGAY).inside, (await results()).of(BARANGAY).outside], [null, null]);
      await sendMany(4, BARANGAY, { level: 0, outside: 0 });
      const { inside, outside } = (await results()).of(BARANGAY);
      assert.deepEqual([inside.n, outside.n], [[0, 0, 0, 6], [5, 0, 0, 0]]);

      // One phone that does not say where it was could be worked out from both together.
      await sendMany(1, BARANGAY, { level: 1 });
      const { n, inside: still, outside: gone } = (await results()).of(BARANGAY);
      assert.deepEqual([n, still.n, gone], [[5, 1, 0, 6], [0, 0, 0, 6], null]);
    });

    test('short says if all reports of no signal fall within two weeks, and the exact weeks stay here', async () => {
      await sendMany(4, [H8, H6], { week: WEEK - 5 });
      await send(newPhone(), H8, { level: 0, week: WEEK - 9 });
      await send(newPhone(), H8, { level: 0, week: WEEK - 8 });
      await send(newPhone(), H6, { level: 0, week: WEEK - 9 });
      await send(newPhone(), H6, { level: 0, week: WEEK - 7 });
      const { of } = await results();
      assert.deepEqual([of(H8).short, of(H6).short, of(H8).last], [true, false, monthOfWeek(WEEK - 5)]);
    });

    test('a new vote replaces the old one of the same phone, whole', async () => {
      const phone = newPhone();
      await send(phone, BARANGAY, { level: 0, usual: true, inside: 0, powercut: false, week: WEEK - 1 });
      for (let i = 0; i < 5; i++) await send(phone, BARANGAY, { kind: 'person', level: 2, outside: 2 });
      const [vote, ...more] = await host.sql('SELECT * FROM votes');
      assert.deepEqual(more, []);
      assert.deepEqual({ ...vote }, {
        token: await makeToken(phone.secret, BARANGAY, 'globe'), area: BARANGAY, network: 'globe', kind: 'person', week: WEEK,
        level: 2, inside: null, outside: 2, usual: null, powercut: null, held: 0, showed5g: null,
      });
    });

    test('5G: said only when 5 phones showed it, and never how many did or that others did not', async () => {
      const phones = await sendMany(4, [BARANGAY, TOWN], { showed5g: true });
      await sendMany(6, [BARANGAY, TOWN]);
      await send(newPhone(), TOWN, { showed5g: true });
      const { text, of } = await results();
      assert.deepEqual([of(BARANGAY).showed5g, of(TOWN).showed5g], [null, true]);
      assert.doesNotMatch(text, /"showed5g":[^nt]/);

      // The same phones again are no fifth one, and neither is a held vote.
      for (const phone of phones) await send(phone, BARANGAY, { showed5g: true });
      const fifth = newPhone();
      await send(fifth, BARANGAY, { showed5g: true });
      await host.sql(`UPDATE votes SET held = 1 WHERE token = '${await makeToken(fifth.secret, BARANGAY, 'globe')}'`);
      assert.equal((await results()).of(BARANGAY).showed5g, null);
      await host.sql('UPDATE votes SET held = 0');
      assert.equal((await results()).of(BARANGAY).showed5g, true);

      // A phone whose new vote has no 5G takes the old one back.
      await send(phones[0], BARANGAY);
      assert.equal((await results()).of(BARANGAY).showed5g, null);
    });

    test('5G: only the app can say it, and nobody can say "no 5G"', async () => {
      const phone = newPhone();
      for (const change of [{ showed5g: false }, { showed5g: true, kind: 'person' }]) {
        const answer = await post([await voteOf(phone, BARANGAY, change)], phone);
        assert.deepEqual([answer.status, answer.body.where], [400, 'votes[0].showed5g'], JSON.stringify(change));
      }
      assert.equal(await count('votes'), 0);
    });

    test('a token cannot move to another area or network, and then nothing of the request is saved', async () => {
      const phone = newPhone();
      await send(phone, BARANGAY);
      const token = await makeToken(phone.secret, BARANGAY, 'globe');
      const good = await voteOf(phone, TOWN);
      for (const bad of [{ area: 'ph:0500506013' }, { network: 'smart' }]) {
        const answer = await post([good, await voteOf(phone, BARANGAY, { ...bad, token })], phone);
        assert.deepEqual([answer.status, answer.body.where], [400, 'votes[1].token']);
      }
      assert.deepEqual((await host.sql('SELECT area, network FROM votes')).map((row) => ({ ...row })), [{ area: BARANGAY, network: 'globe' }]);
      assert.equal(await count('crowds'), 2); // one for the area, one for the address

      // Also when both requests are on their way at the same time: the first one keeps the token.
      for (let i = 0; i < 20; i++) {
        const { address, secret } = newPhone();
        const token = newSecret().slice(32);
        await Promise.all([[BARANGAY, 1], [TOWN, 2]].map(async ([area, level]) => post([await voteOf({ secret }, area, { token, level })], { address })));
      }
      assert.equal(await count('votes', `level < 3 AND (area = '${BARANGAY}') <> (level = 1)`), 0);
      assert.equal(await count('votes', 'level < 3'), 20);
    });

    test('crowds: from one address, 3 new phones a day count for a small area and 10 for a big one', async () => {
      const address = '198.51.100.7';
      const crowd = Array.from({ length: 12 }, () => newPhone(address));
      await Promise.all(crowd.map((phone) => send(phone, [H8, H6, BARANGAY, TOWN])));
      const held = async () => (await host.sql('SELECT area, sum(held) AS n FROM votes GROUP BY area')).map(({ area, n }) => [area, n]);
      assert.deepEqual(new Map(await held()), new Map([[H8, 9], [BARANGAY, 9], [H6, 2], [TOWN, 2]]));

      // Phones that were here before are not new. Held votes stay held, and the others stay free.
      for (const phone of crowd) await send(phone, [BARANGAY, TOWN], { level: 1 });
      await host.sql('DELETE FROM crowds');
      for (const phone of crowd) await send(phone, [BARANGAY, TOWN], { level: 2 });
      assert.deepEqual(new Map(await held()), new Map([[H8, 9], [BARANGAY, 9], [H6, 2], [TOWN, 2]]));

      // Another network, area or address has a count of its own.
      await send(newPhone(address), BARANGAY);
      await send(newPhone(address), BARANGAY, { network: 'smart' });
      await send(newPhone('198.51.100.8'), BARANGAY);
      assert.equal(await count('votes', `held = 0 AND area = '${BARANGAY}'`), 3 + 3);

      // Held votes are out of the results until the operator releases them.
      let { of } = await results();
      assert.deepEqual([of(H8), of(H6).n, of(TOWN).n], [undefined, [0, 0, 0, 10], [0, 0, 10, 0]]);
      await host.sql('UPDATE votes SET held = 0');
      ({ of } = await results());
      assert.deepEqual([of(H8).n, of(TOWN).n], [[0, 0, 0, 12], [0, 0, 12, 0]]);
    });

    test('crowds: an IPv6 /56 is one address, and headers that a visitor can set change nothing', async () => {
      for (let i = 1; i <= 4; i++) await send(newPhone(`2001:db8:1:2:${i}::1`), BARANGAY);
      assert.equal(await count('votes', 'held'), 1);
      await send(newPhone('2001:db8:1:ff::1'), BARANGAY); // the same /56
      assert.equal(await count('votes', 'held'), 2);
      await send(newPhone('2001:db8:1:100::1'), BARANGAY);
      assert.equal(await count('votes', 'held'), 2);

      const spoofed = ['x-forwarded-for', 'x-real-ip', 'cf-connecting-ip', 'forwarded', 'true-client-ip'].filter((header) => header !== host.addressHeader);
      for (let i = 1; i <= 4; i++) {
        const phone = newPhone('203.0.113.5');
        const headers = Object.fromEntries(spoofed.map((header) => [header, `192.0.2.${i}`]));
        assert.equal((await post([await voteOf(phone, TOWN), await voteOf(phone, H8)], { ...phone, headers })).status, 200);
      }
      assert.equal(await count('votes', `held AND area = '${H8}'`), 1);
    });

    test('crowds: one address cannot fill the whole country', async () => {
      const [salt] = [newSecret()];
      await host.sql(`INSERT INTO salts (day, salt) VALUES (${TODAY}, '${salt}')`);
      await host.sql(`INSERT INTO crowds (key, day, n) VALUES ('${await makeToken(salt, '198.51.100.9', '')}', ${TODAY}, 1999)`);
      const before = newPhone('198.51.100.9');
      await send(before, BARANGAY);
      assert.equal(await count('votes', 'held'), 0); // number 2,000
      await send(newPhone('198.51.100.9'), [H8, TOWN]);
      assert.equal(await count('votes', 'held'), 2);
      await send(before, BARANGAY, { level: 1 }); // not a new one
      await send(newPhone('198.51.100.10'), BARANGAY);
      assert.equal(await count('votes', 'held'), 2);
    });

    test('the salt and the counts of yesterday are deleted, the ones of today stay', async () => {
      await sendMany(2, [BARANGAY, TOWN]);
      await host.sql('UPDATE salts SET day = day - 1');
      await host.sql('UPDATE crowds SET day = day - 1');
      const today = newPhone();
      await send(today, BARANGAY);
      assert.deepEqual([await count('salts'), await count('crowds')], [2, 2 * 3 + 2]); // one for each area, and one for the address
      await host.jobs();
      assert.deepEqual([await count('salts'), await count('crowds'), await count('votes')], [1, 2, 5]);
      assert.equal(await count('salts', `day = ${TODAY}`), 1);
    });

    test('weeks: 52 back and one ahead are fine, and after 26 a vote counts half', async () => {
      const phone = newPhone();
      for (const week of [WEEK - 53, WEEK + 2, 0, -1, WEEK + 0.5, 1e308]) {
        const answer = await post([await voteOf(phone, BARANGAY, { week })], phone);
        assert.deepEqual([answer.status, answer.body.where], [400, 'votes[0].week'], String(week));
      }
      await sendMany(5, TOWN, { week: WEEK - 52 });
      await sendMany(5, H6, { week: WEEK + 1 });
      assert.deepEqual((await results()).of(TOWN).w, [0, 0, 0, 2.5]);
      assert.deepEqual((await results()).of(H6).w, [0, 0, 0, 5]);

      const { body: { week: run } } = await call('/v1/results');
      await sendMany(5, H8, { week: run - 25 });
      await sendMany(5, BARANGAY, { week: run - 26 });
      const { of } = await results();
      assert.deepEqual([of(H8).w, of(BARANGAY).w], [[0, 0, 0, 5], [0, 0, 0, 2.5]]);
    });

    test('the weekly run deletes votes 52 weeks after their week, and happens once a week', async () => {
      await sendMany(6, TOWN);
      await runWeekly();
      const { body } = await call('/v1/results');
      const run = body.week;
      await host.sql(`UPDATE votes SET week = ${run - 51}`);
      const [{ token }] = await host.sql('SELECT token FROM votes LIMIT 1');
      await host.sql(`UPDATE votes SET week = ${run - 52} WHERE token = '${token}'`);

      await host.jobs(); // not due yet
      assert.deepEqual([await count('votes'), (await call('/v1/results')).body], [6, body]);
      await host.sql(`UPDATE run SET week = ${run - 1}`); // a week goes by
      await host.jobs();
      assert.deepEqual([await count('votes'), (await call('/v1/results')).body.rows[0].n], [5, [0, 0, 0, 5]]);
    });

    test('after a change of the method the results are made again at once, not a week later', async () => {
      await sendMany(5, TOWN);
      await runWeekly();
      await host.sql(`UPDATE run SET method = ${METHOD - 1}`);
      await host.sql('DELETE FROM results');
      await host.jobs();
      const { method, rows } = (await call('/v1/results')).body;
      assert.deepEqual([method, rows.length], [METHOD, 1]);
    });

    test('bad requests are refused and leave nothing behind', async () => {
      const phone = newPhone();
      const vote = await voteOf(phone, BARANGAY);
      const whole = (votes) => ({ v: 1, consent: 1, votes });
      const changed = (change) => whole([{ ...vote, ...change }]);
      const sql = "x'; DROP TABLE votes; --";
      const { token, ...noToken } = vote;
      const cases = [
        ['', undefined], ['{', undefined], ['null', undefined], ['[]', undefined], ['"votes"', undefined], ['5', undefined],
        [new Uint8Array([0x7b, 0xff, 0x7d]), undefined],
        ['['.repeat(8000) + ']'.repeat(8000), undefined],
        [`{"v":1,"consent":1,"votes":[${'{"a":'.repeat(2000)}1${'}'.repeat(2000)}]}`, 'votes[0].a'],
        [{ ...whole([vote]), v: 2 }, 'v'], [{ ...whole([vote]), v: '1' }, 'v'], [{ consent: 1, votes: [vote] }, 'v'],
        [{ v: 1, votes: [vote] }, 'consent'], [{ ...whole([vote]), consent: 0 }, 'consent'], [{ ...whole([vote]), consent: true }, 'consent'],
        [{ ...whole([vote]), phone: 'x' }, 'phone'],
        [`{"v":1,"consent":1,"votes":[${JSON.stringify(vote)}],"__proto__":{}}`, '__proto__'],
        [whole([]), 'votes'], [whole({}), 'votes'], [whole(null), 'votes'], [whole(Array(17).fill(vote)), 'votes'],
        [whole([null]), 'votes[0]'], [whole([[vote]]), 'votes[0]'], [whole(['x']), 'votes[0]'],
        [whole([vote, vote]), 'votes'],
        [whole(await Promise.all([H8, H6, BARANGAY, TOWN, 'ph:0500506013'].map((area) => voteOf(phone, area)))), 'votes'],
        [changed({ lat: 13.1 }), 'votes[0].lat'], [changed({ held: 0 }), 'votes[0].held'],
        [whole([noToken]), 'votes[0].token'], [changed({ token: token.toUpperCase() }), 'votes[0].token'],
        [changed({ token: `${token}0` }), 'votes[0].token'], [changed({ token: [token] }), 'votes[0].token'], [changed({ token: sql }), 'votes[0].token'],
        ...[sql, null, 5, [BARANGAY], {}, '', 'ph:500506012', 'ph:050050601A', 'id:0500506012', `${BARANGAY}\n`, `h6:${H8.slice(3)}`, 'h8:ffffffffffffffff']
          .map((area) => [changed({ area }), 'votes[0].area']),
        ...[sql, null, 5, ['globe'], 'Globe', '515-02', 'constructor'].map((network) => [changed({ network }), 'votes[0].network']),
        ...[sql, null, 'phones', ['phone']].map((kind) => [changed({ kind }), 'votes[0].kind']),
        ...[sql, null, '2974', [WEEK]].map((week) => [changed({ week }), 'votes[0].week']),
        ...[sql, null, -1, 4, 1.5, '3', true, [3]].map((level) => [changed({ level }), 'votes[0].level']),
        ...['inside', 'outside'].flatMap((name) => [sql, -1, 4, 1.5, '3', true, [3]].map((value) => [changed({ [name]: value }), `votes[0].${name}`])),
        ...['usual', 'powercut', 'showed5g'].flatMap((name) => [sql, 0, 1, 'true', []].map((value) => [changed({ [name]: value }), `votes[0].${name}`])),
      ];
      for (const [i, [body, where]] of cases.entries()) {
        const answer = await call('/v1/votes', body, { address: `10.8.0.${i % 100}` });
        const about = `${typeof body === 'string' ? body.slice(0, 60) : JSON.stringify(body)} -> ${answer.text}`;
        assert.deepEqual([answer.status, answer.body.where, typeof answer.body.error], [400, where, 'string'], about);
      }
      const wrong = [
        [{}, 'tokens'], [{ tokens: token }, 'tokens'], [{ tokens: [token, sql] }, 'tokens[1]'],
        [{ tokens: Array(501).fill(token) }, 'tokens'], [{ tokens: [], all: true }, 'all'], ['nope', undefined],
      ];
      for (const [body, where] of wrong) {
        const answer = await call('/v1/forget', body);
        assert.deepEqual([answer.status, answer.body.where], [400, where], JSON.stringify(body).slice(0, 80));
      }
      for (const table of TABLES.slice(0, 4)) assert.equal(await count(table), 0, table);
    });

    test('a body over 16 KB gets 413, also when its size is not announced', async () => {
      const vote = await voteOf(newPhone(), BARANGAY);
      const body = JSON.stringify({ v: 1, consent: 1, votes: [vote] });
      assert.equal((await call('/v1/votes', body.padEnd(16 * 1024))).status, 200);
      assert.equal((await call('/v1/votes', body.padEnd(16 * 1024 + 1))).status, 413);
      let left = 500;
      const long = new ReadableStream({ pull: (stream) => (left-- ? stream.enqueue(new Uint8Array(4096).fill(32)) : stream.close()) });
      const answer = await fetch(`${host.url}/v1/votes`, { method: 'POST', body: long, duplex: 'half' });
      assert.equal(answer.status, 413);
      assert.equal((await call('/v1/health')).status, 200);
    });

    test('fields that may be null may also be left out', async () => {
      const phone = newPhone();
      const { token, area, network, kind, week, level } = await voteOf(phone, BARANGAY);
      assert.equal((await post([{ token, area, network, kind, week, level }], phone)).status, 200);
      const [{ inside, outside, usual, powercut, showed5g }] = await host.sql('SELECT * FROM votes');
      assert.deepEqual([inside, outside, usual, powercut, showed5g], [null, null, null, null, null]);
    });

    test('hexagons: Batanes and Kalayaan are in, Jakarta is not', async () => {
      const [albay, manila, batanes, kalayaan, jakarta] = spec.areas.map(({ areas }) => areas);
      for (const areas of [albay, manila, batanes, kalayaan]) await send(newPhone(), areas);
      const phone = newPhone();
      const answer = await post([await voteOf(phone, jakarta[0])], phone);
      assert.deepEqual([answer.status, answer.body.where], [400, 'votes[0].area']);
    });

    test('pages of results join up without gaps or repeats while a run happens', async () => {
      const seed = (from, to) => host.sql(`
        WITH RECURSIVE i (x) AS (SELECT ${from} UNION ALL SELECT x + 1 FROM i WHERE x < ${to}),
          p (y) AS (VALUES (0), (1), (2), (3), (4))
        INSERT INTO votes SELECT printf('%032x', x * 5 + y), printf('ph:%010d', x), 'globe', 'phone', ${WEEK}, 3, NULL, NULL, NULL, NULL, NULL, 0 FROM i, p`);
      await seed(1001, 3500);
      await runWeekly();
      const first = (await call('/v1/results')).body;
      assert.deepEqual([first.rows.length, first.next], [1000, 'ph:0000002000|globe']);

      // Before the second page is read, areas come in before and after it, and some go.
      await seed(1, 10);
      await seed(3501, 3510);
      await host.sql("DELETE FROM votes WHERE area BETWEEN 'ph:0000002500' AND 'ph:0000002509'");
      await runWeekly();
      const rows = [...first.rows];
      for (let { next } = first; next;) {
        const { body } = await call(`/v1/results?after=${encodeURIComponent(next)}`);
        rows.push(...body.rows);
        next = body.next;
      }
      const expected = [];
      for (let x = 1001; x <= 3510; x++) if (x < 2500 || x > 2509) expected.push(`ph:${String(x).padStart(10, '0')}`);
      assert.deepEqual(rows.map((row) => row.area), expected);

      // Nobody ever sees the moment between the old results and the new ones.
      let running = true;
      const runs = (async () => { for (let i = 0; i < 5; i++) await runWeekly(); running = false; })();
      while (running) assert.equal((await call('/v1/results')).body.rows.length, 1000);
      await runs;

      for (const after of ['', 'ph:0000002000', 'a|b|c', "'; DROP TABLE results; --"]) {
        assert.equal((await call(`/v1/results?after=${encodeURIComponent(after)}`)).status, 400, after);
      }
      assert.equal((await call(`/v1/results?after=${encodeURIComponent("zz'; DROP TABLE results; --|x")}`)).body.rows.length, 0);
      assert.ok(await count('results') > 0);
    });

    test('nothing in any table says who sent a vote, when, or together with what', async () => {
      const phone = newPhone('198.51.100.77');
      await send(phone, [H8, H6, BARANGAY, TOWN]);
      await sendMany(5, TOWN);
      await runWeekly();
      const tables = await host.sql("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE '\\_cf\\_%' ESCAPE '\\'");
      assert.deepEqual(tables.map((table) => table.name).sort(), [...TABLES].sort());

      const columns = {};
      for (const table of TABLES) {
        const rows = await host.sql(`SELECT * FROM ${table}`);
        assert.ok(rows.length, table);
        columns[table] = Object.keys(rows[0]).join(' ');
        for (const value of rows.flatMap((row) => Object.values(row))) {
          assert.ok(!/198\.51|100\.77/.test(value), `${table}: ${value}`);
          if (typeof value === 'number') assert.ok(value < 100000, `${table}: ${value} could be a time`);
        }
      }
      assert.deepEqual(columns, {
        votes: 'token area network kind week level inside outside usual powercut showed5g held',
        crowds: 'key day n', salts: 'day salt', results: 'area network row', run: 'week method',
      });
      // SQLite numbers rows as they come in, unless a table says not to.
      for (const table of ['votes', 'crowds', 'results']) await assert.rejects(host.sql(`SELECT rowid FROM ${table}`), /rowid/);
      const stored = await host.sql('SELECT token FROM votes');
      assert.deepEqual(stored.map((row) => row.token), stored.map((row) => row.token).sort());
    });

    test('too many requests from one address get 429, and other addresses do not notice', async () => {
      const flood = { address: '203.0.113.99' };
      const answers = [];
      for (let i = 0; i < 125; i++) answers.push(await call('/v1/votes', '{}', flood)); // the minute can end once in between
      const statuses = answers.map((answer) => answer.status);
      assert.ok(statuses.slice(0, 60).every((status) => status === 400));
      assert.ok(statuses.includes(429));
      assert.equal(answers.find((answer) => answer.status === 429).headers.get('retry-after'), '60');
      assert.equal((await call('/v1/forget', { tokens: [] }, flood)).status, 200);
      await send(newPhone(), BARANGAY);
    });

    test('web pages: only those in ORIGINS may send', async () => {
      const phone = newPhone();
      const vote = await voteOf(phone, BARANGAY);
      const refused = await post([vote], { ...phone, headers: { origin: 'https://other.example', 'content-type': 'text/plain' } });
      assert.deepEqual([refused.status, refused.headers.get('access-control-allow-origin'), await count('votes')], [403, null, 0]);

      const allowed = await post([vote], { ...phone, headers: { origin: SITE } });
      assert.deepEqual([allowed.status, allowed.headers.get('access-control-allow-origin')], [200, SITE]);
      const wrong = await call('/v1/votes', '{', { headers: { origin: SITE } });
      assert.deepEqual([wrong.status, wrong.headers.get('access-control-allow-origin')], [400, SITE]);

      const ask = (origin) => fetch(`${host.url}/v1/votes`, {
        method: 'OPTIONS',
        headers: { origin, 'access-control-request-method': 'POST', 'access-control-request-headers': 'content-type' },
      });
      const yes = await ask(SITE);
      assert.deepEqual([yes.status, yes.headers.get('access-control-allow-origin'), yes.headers.get('access-control-allow-headers')], [204, SITE, 'content-type']);
      assert.equal((await ask('https://other.example')).status, 403);
    });

    test('other addresses and methods are not found', async () => {
      for (const route of ['/', '/v1/votes', '/v1/toString']) assert.equal((await call(route)).status, 404, route);
      for (const route of ['/v1/results', '/v1/votes/', '/v2/votes']) assert.equal((await call(route, {})).status, 404, route);
    });

    // This one changes the settings, so it comes last.
    test('closed by default, does not open without an operator, and forgets also when closed', async () => {
      const phone = newPhone();
      await send(phone, [BARANGAY, TOWN]);
      const tokens = await Promise.all([BARANGAY, TOWN, H8].map((area) => makeToken(phone.secret, area, 'globe')));
      const { OPEN, OPERATOR_NAME, OPERATOR_EMAIL, ...rest } = SETTINGS;
      for (const settings of [{}, rest, { ...rest, OPEN }, { ...SETTINGS, OPERATOR_NAME: ' ' }, { ...SETTINGS, OPERATOR_EMAIL: '' }, { ...SETTINGS, OPEN: 'no' }]) {
        await host.start(settings);
        assert.deepEqual((await call('/v1/health')).body, { ok: true, open: false, method: METHOD });
        const answer = await post([await voteOf(phone, H6)], phone);
        assert.deepEqual([answer.status, answer.body], [503, { error: 'closed' }]);
        assert.equal((await call('/v1/results')).status, 200);
      }
      assert.deepEqual((await call('/v1/forget', { tokens })).body, { removed: 2 });
      assert.deepEqual((await call('/v1/forget', { tokens })).body, { removed: 0 });
      assert.equal(await count('votes'), 0);

      await host.start(SETTINGS);
      assert.equal((await call('/v1/health')).body.open, true);
      await sendMany(3, [H8, H6, BARANGAY, TOWN]);
      const all = (await host.sql('SELECT token FROM votes')).map((row) => row.token);
      const most = [...all, ...Array.from({ length: 488 }, () => newSecret().slice(32))];
      assert.deepEqual((await call('/v1/forget', { tokens: most })).body, { removed: 12 });
    });
  });
}

describe('Node host', () => {
  let folder;
  let file;
  let server;
  before(() => {
    folder = mkdtempSync(join(tmpdir(), 'mobile-signal-map-'));
  });
  beforeEach((t) => {
    file = join(folder, `${t.name.replace(/\W/g, '')}.sqlite`);
  });
  afterEach(async () => {
    await server?.close();
    server = null;
  });
  after(() => rmSync(folder, { recursive: true }));

  const start = async (settings) => {
    await server?.close();
    server = await serve({ ...SETTINGS, DB: file, PORT: '0', ...settings });
  };
  const call = (route, options) => fetch(`http://127.0.0.1:${server.port}${route}`, options);
  const send = async ({ area = BARANGAY, week = WEEK, secret = newSecret(), headers } = {}) => {
    const votes = [{ token: await makeToken(secret, area, 'globe'), area, network: 'globe', kind: 'phone', week, level: 3 }];
    assert.equal((await call('/v1/votes', { method: 'POST', headers, body: JSON.stringify({ v: 1, consent: 1, votes }) })).status, 200);
  };
  const query = (text) => {
    const db = new DatabaseSync(file);
    const rows = db.prepare(text).all();
    db.close();
    return rows;
  };

  test('without ADDRESS_HEADER only the connection counts, and with it only what the proxy added', async () => {
    const other = 'ph:0500506013';
    await start();
    for (let i = 0; i < 5; i++) await send({ headers: { 'x-forwarded-for': `192.0.2.${i}`, 'x-real-ip': `192.0.2.${i}` } });
    await start({ ADDRESS_HEADER: 'X-Forwarded-For' });
    for (let i = 0; i < 5; i++) await send({ area: H8, headers: { 'x-forwarded-for': `192.0.2.1, 198.51.100.${i}` } });
    for (let i = 0; i < 5; i++) await send({ area: other, headers: { 'x-forwarded-for': `192.0.2.${i}, 198.51.100.1` } });
    const held = query('SELECT area, sum(held) AS n FROM votes GROUP BY area');
    assert.deepEqual(new Map(held.map(({ area, n }) => [area, n])), new Map([[BARANGAY, 2], [H8, 0], [other, 2]]));
  });

  test('a deleted vote is gone from the disk within a minute, and an address never gets there', async (t) => {
    t.mock.timers.enable({ apis: ['setInterval'] });
    await start({ ADDRESS_HEADER: 'X-Real-IP' });
    const secret = newSecret();
    const token = await makeToken(secret, BARANGAY, 'globe');
    await send({ secret, headers: { 'x-real-ip': '198.51.100.77' } });
    const onDisk = () => [file, `${file}-wal`].map((name) => readFileSync(name, 'latin1')).join('');
    assert.ok(onDisk().includes(token));
    assert.ok(!onDisk().includes('198.51'));
    await call('/v1/forget', { method: 'POST', body: JSON.stringify({ tokens: [token] }) });
    t.mock.timers.tick(60000);
    await setImmediate();
    assert.ok(!onDisk().includes(token));
  });

  test('a new week starts on Monday 00:00 in Manila, and a new day for the crowding rule at 00:00 UTC', async (t) => {
    t.mock.timers.enable({ apis: ['Date'], now: Date.parse('2026-12-27T15:59:59Z') });
    await start();
    const results = async () => (await call('/v1/results')).json();
    for (let i = 0; i < 5; i++) await send({ area: TOWN, week: weekOf('2026-12-27') });
    await server.jobs();
    const before = await results();
    assert.deepEqual([before.week, before.rows.length], [weekOf('2026-12-20'), 0]);

    t.mock.timers.setTime(Date.parse('2026-12-27T16:00:00Z'));
    await send({ week: weekOf('2026-12-28') }); // it is Monday in Manila, and still Sunday in UTC
    await server.jobs();
    const after = await results();
    assert.deepEqual([after.week, after.rows.length], [weekOf('2026-12-27'), 1]);
    assert.equal(query('SELECT * FROM salts').length, 1);

    t.mock.timers.setTime(Date.parse('2026-12-28T00:00:00Z'));
    await server.jobs();
    assert.deepEqual([query('SELECT * FROM salts'), query('SELECT * FROM crowds')], [[], []]);
  });

  test('requests that are not proper HTTP get 400 and do no harm', async () => {
    await start();
    for (const line of ['GET // HTTP/1.1', 'GET http:// HTTP/1.1', 'TRACE / HTTP/1.1', 'nonsense']) {
      const socket = connect(server.port, '127.0.0.1');
      socket.write(`${line}\r\nHost: x\r\nConnection: close\r\n\r\n`);
      const [answer] = await once(socket, 'data');
      assert.match(String(answer), /^HTTP\/1\.1 400 /, line);
      socket.destroy();
    }
    assert.equal((await call('/v1/health')).status, 200);
  });

  test('started as a program, it is closed, says why, and stops when asked', async () => {
    const program = spawn(process.execPath, [path('server/node.js')], { env: { DB: file, PORT: '0' }, stdio: ['ignore', 'pipe', 'ignore'] });
    const [line] = await once(program.stdout, 'data');
    assert.match(String(line), /^Listening on port \d+\. Takes no votes: OPEN is not "yes"\.\n$/);
    program.kill('SIGTERM');
    assert.deepEqual(await once(program, 'exit'), [0, null]);
  });
});

test('settings that cannot be right stop the server', () => {
  const make = (settings) => createApp({ settings });
  assert.throws(() => make({ COUNTRIES: 'ph,xx' }), /"xx"/);
  assert.throws(() => make({ ORIGINS: 'map.example' }));
  assert.equal(whyClosed(SETTINGS), null);
  assert.match(whyClosed({ ...SETTINGS, OPERATOR_EMAIL: 'nobody' }), /OPERATOR_EMAIL/);
  assert.match(whyClosed({ ...SETTINGS, OPERATOR_NAME: undefined }), /OPERATOR_NAME/);
});

test('addresses: IPv4 whole, IPv6 the /56', () => {
  for (const [address, network] of [
    ['192.0.2.1', '192.0.2.1'], ['::ffff:192.0.2.1', '192.0.2.1'], ['2001:DB8:1:2ab:3:4:5:6', '2001:db8:1:200'], ['2001:db8:0001:02ff::1', '2001:db8:1:200'],
    ['2001:db8:1:300::1', '2001:db8:1:300'], ['2001:db8::1', '2001:db8:0:0'], ['::1', '0:0:0:0'], ['fe80::1%en0', 'fe80:0:0:0'],
  ]) assert.equal(blockOf(address), network, address);
});

test('wrangler.jsonc names no account, keeps no logs with addresses and leaves no old version open', () => {
  const text = readFileSync(path('server/wrangler.jsonc'), 'utf8');
  assert.doesNotMatch(text, /account_id/);
  assert.match(text, /"observability": \{ "enabled": false \}/);
  assert.match(text, /"preview_urls": false/);
});
