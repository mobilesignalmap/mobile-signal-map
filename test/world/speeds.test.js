// The measured speeds of the world, and where Ookla gives out nothing, from a few made-up squares. The comments show how the right answers come about.
import assert from 'node:assert/strict';
import { mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, describe, test } from 'node:test';
import { WORLD_STEPS } from '../../site/js/speeds.js';
import { quote, runSql } from '../../tools/lib/duckdb.js';
import { placeOf, readTile } from '../../tools/lib/tiles.js';
import { makeLevel } from '../../tools/world/speeds.js';
import { GONE, NEVER, findWithheld } from '../../tools/world/withheld.js';
import { noDuckdb } from '../duckdb.js';

// Withheld

test('where tests have stopped in a whole region, the land around it is withheld too, up to the first place with tests', () => {
  const width = 64;
  const at = (column, row) => row * width + column;
  // Column 10 and 11 had 30 small squares with tests each, and have none now. Column 30 has some now. Between them lies land where nobody ever tested.
  const before = new Map([[at(10, 20), 30], [at(11, 21), 30], [at(30, 20), 30]]);
  const now = new Map([[at(30, 20), 25]]);
  const land = new Map([[20, [0, 40]]]);
  const found = findWithheld({ before, now, people: new Map(), land, width });
  const row = (y) => Array.from({ length: 41 }, (_, x) => found[at(x, y)]);
  // From 11 to 30 there are 18 squares between them, 9 for each.
  assert.deepEqual(row(20).map((one, x) => (one === GONE ? x : -1)).filter((x) => x >= 0), Array.from({ length: 21 }, (_, i) => i));
  assert.equal(found[at(11, 21)], GONE); // not land by the outlines, but there were tests
  assert.equal(found[at(12, 21)], 0); // not land, and no tests
  assert.equal(found[at(30, 20)], 0);
});

test('a single place whose tests stop is no region, when somebody near it still tests: it needs 50 small squares', () => {
  const width = 64;
  const place = 20 * width + 10;
  const [land, now] = [new Map([[20, [0, 63]]]), new Map([[place + 5, 1]])];
  const find = (count, tests = now) => findWithheld({ before: new Map([[place, count]]), now: tests, people: new Map(), land, width })[place];
  assert.deepEqual([find(49), find(50)], [0, GONE]);
  assert.equal(find(60, new Map([[place, 1]])), 0); // one test is left
});

test('a thin region counts too, when nothing is left of it: 20 small squares with tests, and none now in 10 squares on each side', () => {
  const width = 64;
  const row = (...columns) => new Map(columns.map(([column, count]) => [20 * width + column, count]));
  const land = new Map([[20, [0, 63]]]);
  const find = (before, now, where = land) => findWithheld({ before, now, people: new Map(), land: where, width });
  const three = row([10, 7], [15, 7], [20, 6]); // the middle one has the other two within 10 squares, and so have they
  assert.deepEqual([10, 15, 20].map((column) => find(three, new Map())[20 * width + column]), [GONE, GONE, GONE]);
  assert.ok(find(row([10, 7], [15, 7], [20, 5]), new Map()).every((one) => !one)); // 19
  assert.ok(find(three, row([12, 1])).every((one) => !one)); // somebody still tests there
  assert.ok(find(three, new Map(), new Map([[30, [0, 63]]])).every((one) => !one)); // at sea
});

test('a wide area with a million people and no test, then or now', () => {
  const width = 64;
  const [here, there] = [20 * width + 10, 20 * width + 13]; // 3 squares apart: both in one wide area
  const land = new Map([[20, [0, 63]]]);
  const people = new Map([[here, 600_000], [there, 400_000]]);
  const found = findWithheld({ before: new Map(), now: new Map(), people, land, width });
  assert.deepEqual([found[here], found[there], found[here - 10], found[20 * width + 63]], [NEVER, NEVER, NEVER, NEVER]); // there is nothing else to know in this small world
  const far = findWithheld({ before: new Map(), now: new Map([[20 * width + 40, 1]]), people, land, width });
  assert.deepEqual([13, 26, 27, 40, 57, 58].map((column) => far[20 * width + column]), [NEVER, NEVER, 0, 0, 0, NEVER]); // half way to column 40, and half way around the world
  assert.equal(findWithheld({ before: new Map(), now: new Map(), people: new Map([[here, 600_000], [there, 399_999]]), land, width })[here], 0);
  assert.equal(findWithheld({ before: new Map([[here + 1, 1]]), now: new Map(), people, land, width })[here], 0);
});

// The files

describe('speeds', { skip: noDuckdb }, () => {
  const work = mkdtempSync(join(tmpdir(), 'mobile-signal-map-'));
  after(() => rmSync(work, { recursive: true }));

  // All in the file 12022132 (Milan), where a square of size 15 is 0.85 km wide and one of size 14 is 1.7 km. In the names below only the last eight figures.
  const FILE = '12022132';
  const rows = [
    // Two small squares of one square of size 15 and 14: 8 and 2 phones, with 30 and 10 tests.
    ['00000000', 100, 10, 30, 8], ['00000001', 20, 30, 10, 2],
    // One phone, and nobody else in the square of size 12 around it.
    ['11110000', 500, 50, 1, 1],
    // 5 phones with 5 tests, exactly at a step of the colours.
    ['22222222', 200, 7.77, 5, 5],
    // One phone in a country that we leave out, and 5 phones there.
    ['33330000', 60, 6, 1, 1], ['33333333', 60, 6, 9, 5],
  ].map(([key, down, up, tests, devices]) => ({ key: FILE + key, down, up, tests, devices }));
  const [, top] = placeOf(FILE).map((at) => at * 256);
  const [left] = placeOf(FILE).map((at) => at * 256);
  const war = new Map(Array.from({ length: 16 }, (_, i) => [top + 240 + i, [left + 240, left + 255]])); // the square 3333 of size 12

  const withheld = Buffer.alloc(4096 ** 2);
  const place = (key) => { const [column, row] = placeOf(FILE + key); return row * 4096 + column; };
  withheld[place('2110')] = GONE; // a square of size 12 without a test
  const made = (async () => {
    if (noDuckdb) return;
    const [tiles, withheldPath] = ['tiles.parquet', 'withheld.bin'].map((name) => join(work, name));
    runSql(`copy (select * from (values ${rows.map(({ key, down, up, tests, devices }) => `(${quote(key)}, ${down * 1000}::double, ${up * 1000}::double, ${tests}::bigint, ${devices}::bigint)`).join(', ')})
      as t(quadkey, avg_d_kbps, avg_u_kbps, tests, devices)) to ${quote(tiles)} (format parquet);`);
    writeFileSync(withheldPath, withheld);
    const job = { set: 'mobile', tiles, out: join(work, 'mobile'), licence: 'theirs' };
    for (const [size, first] of [[16, '1'], [16, '0'], [12, ''], [10, '']]) await makeLevel({ ...job, size, first }, { left: war, withheldPath, folder: work });
  })();

  const read = (name) => readTile(join(work, 'mobile', name));
  const byte = (bytes, key) => { const [column, row] = placeOf(key); return bytes[row * 2 ** key.length + column]; };

  test('the colours: its own from 5 phones on, else that of the square around, and nothing in a country at war', async () => {
    await made;
    assert.deepEqual(WORLD_STEPS.mobile, [20, 50, 100, 200]);
    const { head, bytes } = read(`16/${FILE}.bin.gz`);
    assert.deepEqual(head, { licence: 'theirs' });
    assert.equal(byte(bytes, '00000000'), 4); // 100 Mbps begins the fourth step
    // 2 phones. Around it (30 x 100 + 10 x 20) / 40 = 80 Mbps, worth 40^2 / (30^2 / 8 + 10^2 / 2) = 9.8 phones: the third step, and 5 more
    assert.equal(byte(bytes, '00000001'), 8);
    assert.equal(byte(bytes, '11110000'), 11);
    assert.equal(byte(bytes, '22222222'), 5); // 200 begins the fifth
    assert.equal(byte(bytes, '33330000'), 0); // one phone at war
    assert.equal(byte(bytes, '33333333'), 3); // five phones there
    assert.equal(byte(bytes, '00000002'), 0);
    assert.deepEqual(['21100000', '21103333', '21110000'].map((key) => byte(bytes, key)), [GONE, GONE, 0]);
  });

  test('the numbers: only squares from about 1 to 11 km, and 5 phones or more', async () => {
    await made;
    const { bytes } = read(`16/${FILE}.bin.gz`);
    let from = 65536;
    const found = [];
    for (let size = 15; size >= 10; size--) {
      const count = 4 ** (size - 8);
      for (let at = 0; at < count; at++) if (bytes[from + at]) found.push([size, at]);
      from += count;
    }
    const n = found.length;
    assert.equal(bytes.length, 65536 + 21840 + 12 * n);
    const column = (i) => Array.from({ length: n }, (_, k) => [0, 1, 2].reduce((sum, shift) => sum + bytes[from + (3 * i + shift) * n + k] * 256 ** shift, 0));
    const [down, up, tests, phones] = [0, 1, 2, 3].map(column);
    const all = found.map(([size, at], k) => ({ size, at, down: down[k] / 100, up: up[k] / 100, tests: tests[k], phones: phones[k] }));
    assert.deepEqual([...new Set(all.map(({ size }) => size))], [14, 13, 12]); // 1.7, 3.4 and 6.8 km at 46 degrees north. 0.85 km is too small, and 13.6 km too wide
    // The first two squares together: 80 Mbps down, (30 x 10 + 10 x 30) / 40 = 15 up, 40 tests, 9 phones (9.8, and whole ones only).
    assert.deepEqual(all.find(({ size, at }) => size === 14 && at === 0), { size: 14, at: 0, down: 80, up: 15, tests: 40, phones: 9 });
    const [across, below] = placeOf('222222');
    assert.deepEqual(all.find(({ size, at }) => size === 14 && at === below * 64 + across), { size: 14, at: below * 64 + across, down: 200, up: 7.8, tests: 5, phones: 5 }); // two figures
    assert.equal(all.filter(({ size }) => size === 14).length, 3); // not the one with a single phone
  });

  test('from farther away: the same rule, and the head says the steps', async () => {
    await made;
    assert.deepEqual(readdirSync(join(work, 'mobile')).sort(), ['12', '16', 'far.bin.gz']);
    const middle = read('12/1202.bin.gz').bytes;
    assert.deepEqual(['21320000', '21321111', '21322222', '21323333', '21322110'].map((key) => byte(middle, key)), [3, 11, 5, 3, GONE]);
    const { head, bytes } = read('far.bin.gz');
    assert.deepEqual([head.steps, typeof head.months, bytes.length], [[20, 50, 100, 200], 'string', 2 ** 20]);
    // Around the lonely phone, in the square of size 8, are 16 phones: (30 x 100 + 10 x 20 + 500 + 5 x 200 + 60 + 9 x 60) / 56 = 95 Mbps.
    assert.deepEqual(['00', '11', '22', '33', '21'].map((key) => byte(bytes, FILE + key)), [3, 8, 5, 3, GONE]);
  });
});
