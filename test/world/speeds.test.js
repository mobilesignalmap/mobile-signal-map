// Tests for the world speed data and for areas without Ookla data, with made-up tiles. The comments explain the expected values.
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

// Withheld areas

test('where tests stopped in a whole region, land is withheld up to the nearest place with tests', () => {
  const width = 64;
  const at = (column, row) => row * width + column;
  // Columns 10 and 11 had 30 small tiles with tests each, and have none now. Column 30 still has some. The land in between never had tests.
  const before = new Map([[at(10, 20), 30], [at(11, 21), 30], [at(30, 20), 30]]);
  const now = new Map([[at(30, 20), 25]]);
  const land = new Map([[20, [0, 40]]]);
  const found = findWithheld({ before, now, people: new Map(), land, width });
  const row = (y) => Array.from({ length: 41 }, (_, x) => found[at(x, y)]);
  // There are 18 tiles between 11 and 30, 9 for each side.
  assert.deepEqual(row(20).map((one, x) => (one === GONE ? x : -1)).filter((x) => x >= 0), Array.from({ length: 21 }, (_, i) => i));
  assert.equal(found[at(11, 21)], GONE); // not land in the outlines, but it had tests
  assert.equal(found[at(12, 21)], 0); // not land, and never had tests
  assert.equal(found[at(30, 20)], 0);
});

test('a single place needs 50 small tiles to count as withheld if there are still tests nearby', () => {
  const width = 64;
  const place = 20 * width + 10;
  const [land, now] = [new Map([[20, [0, 63]]]), new Map([[place + 5, 1]])];
  const find = (count, tests = now) => findWithheld({ before: new Map([[place, count]]), now: tests, people: new Map(), land, width })[place];
  assert.deepEqual([find(49), find(50)], [0, GONE]);
  assert.equal(find(60, new Map([[place, 1]])), 0); // still has one test
});

test('sparse regions count from 20 small tiles, if no tests are left within 10 tiles', () => {
  const width = 64;
  const row = (...columns) => new Map(columns.map(([column, count]) => [20 * width + column, count]));
  const land = new Map([[20, [0, 63]]]);
  const find = (before, now, where = land) => findWithheld({ before, now, people: new Map(), land: where, width });
  const three = row([10, 7], [15, 7], [20, 6]); // all three are within 10 tiles of each other
  assert.deepEqual([10, 15, 20].map((column) => find(three, new Map())[20 * width + column]), [GONE, GONE, GONE]);
  assert.ok(find(row([10, 7], [15, 7], [20, 5]), new Map()).every((one) => !one)); // 19
  assert.ok(find(three, row([12, 1])).every((one) => !one)); // still has a test
  assert.ok(find(three, new Map(), new Map([[30, [0, 63]]])).every((one) => !one)); // at sea
});

test('large areas with a million people that never had a test are marked', () => {
  const width = 64;
  const [here, there] = [20 * width + 10, 20 * width + 13]; // 3 tiles apart, in the same large area
  const land = new Map([[20, [0, 63]]]);
  const people = new Map([[here, 600_000], [there, 400_000]]);
  const found = findWithheld({ before: new Map(), now: new Map(), people, land, width });
  assert.deepEqual([found[here], found[there], found[here - 10], found[20 * width + 63]], [NEVER, NEVER, NEVER, NEVER]); // nothing else is in this small world
  const far = findWithheld({ before: new Map(), now: new Map([[20 * width + 40, 1]]), people, land, width });
  assert.deepEqual([13, 26, 27, 40, 57, 58].map((column) => far[20 * width + column]), [NEVER, NEVER, 0, 0, 0, NEVER]); // halfway to column 40, and halfway around the world
  assert.equal(findWithheld({ before: new Map(), now: new Map(), people: new Map([[here, 600_000], [there, 399_999]]), land, width })[here], 0);
  assert.equal(findWithheld({ before: new Map([[here + 1, 1]]), now: new Map(), people, land, width })[here], 0);
});

// Files

describe('speeds', { skip: noDuckdb }, () => {
  const work = mkdtempSync(join(tmpdir(), 'mobile-signal-map-'));
  after(() => rmSync(work, { recursive: true }));

  // All in the file 12022132 (Milan), where a zoom 15 tile is 0.85 km wide and a zoom 14 tile 1.7 km. The names below only have the last eight digits.
  const FILE = '12022132';
  const rows = [
    // Two small tiles in the same tile at zoom 15 and 14: 8 and 2 devices, with 30 and 10 tests.
    ['00000000', 100, 10, 30, 8], ['00000001', 20, 30, 10, 2],
    // One device, and no others in the zoom 12 tile around it.
    ['11110000', 500, 50, 1, 1],
    // 5 devices with 5 tests, exactly at a color step.
    ['22222222', 200, 7.77, 5, 5],
    // One device in a left-out country, and 5 devices there.
    ['33330000', 60, 6, 1, 1], ['33333333', 60, 6, 9, 5],
  ].map(([key, down, up, tests, devices]) => ({ key: FILE + key, down, up, tests, devices }));
  const [, top] = placeOf(FILE).map((at) => at * 256);
  const [left] = placeOf(FILE).map((at) => at * 256);
  const war = new Map(Array.from({ length: 16 }, (_, i) => [top + 240 + i, [left + 240, left + 255]])); // zoom 12 tile 3333

  const withheld = Buffer.alloc(4096 ** 2);
  const place = (key) => { const [column, row] = placeOf(FILE + key); return row * 4096 + column; };
  withheld[place('2110')] = GONE; // zoom 12 tile without tests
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

  test('colors come from tiles with 5 devices, or from the area around them, except in countries at war', async () => {
    await made;
    assert.deepEqual(WORLD_STEPS.mobile, [20, 50, 100, 200]);
    const { head, bytes } = read(`16/${FILE}.bin.gz`);
    assert.deepEqual(head, { licence: 'theirs' });
    assert.equal(byte(bytes, '00000000'), 4); // 100 Mbps starts the fourth step
    // 2 devices. Around it: (30 x 100 + 10 x 20) / 40 = 80 Mbps from 40^2 / (30^2 / 8 + 10^2 / 2) = 9.8 effective devices. That's the third step, plus 5.
    assert.equal(byte(bytes, '00000001'), 8);
    assert.equal(byte(bytes, '11110000'), 11);
    assert.equal(byte(bytes, '22222222'), 5); // 200 starts the fifth step
    assert.equal(byte(bytes, '33330000'), 0); // one device in a country at war
    assert.equal(byte(bytes, '33333333'), 3); // five devices there
    assert.equal(byte(bytes, '00000002'), 0);
    assert.deepEqual(['21100000', '21103333', '21110000'].map((key) => byte(bytes, key)), [GONE, GONE, 0]);
  });

  test('numbers are included for tiles of about 1 to 11 km with at least 5 devices', async () => {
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
    assert.deepEqual([...new Set(all.map(({ size }) => size))], [14, 13, 12]); // 1.7, 3.4 and 6.8 km at 46 degrees north. 0.85 km is too small, and 13.6 km too wide.
    // The first two tiles combined: 80 Mbps down, (30 x 10 + 10 x 30) / 40 = 15 up, 40 tests, 9 devices (9.8 rounded down).
    assert.deepEqual(all.find(({ size, at }) => size === 14 && at === 0), { size: 14, at: 0, down: 80, up: 15, tests: 40, phones: 9 });
    const [across, below] = placeOf('222222');
    assert.deepEqual(all.find(({ size, at }) => size === 14 && at === below * 64 + across), { size: 14, at: below * 64 + across, down: 200, up: 7.8, tests: 5, phones: 5 }); // two significant digits
    assert.equal(all.filter(({ size }) => size === 14).length, 3); // without the one that has a single device
  });

  test('zoomed out files follow the same rules and have the color steps in the header', async () => {
    await made;
    assert.deepEqual(readdirSync(join(work, 'mobile')).sort(), ['12', '16', 'far.bin.gz']);
    const middle = read('12/1202.bin.gz').bytes;
    assert.deepEqual(['21320000', '21321111', '21322222', '21323333', '21322110'].map((key) => byte(middle, key)), [3, 11, 5, 3, GONE]);
    const { head, bytes } = read('far.bin.gz');
    assert.deepEqual([head.steps, typeof head.months, bytes.length], [[20, 50, 100, 200], 'string', 2 ** 20]);
    // The zoom 8 tile around the single device has 16: (30 x 100 + 10 x 20 + 500 + 5 x 200 + 60 + 9 x 60) / 56 = 95 Mbps.
    assert.deepEqual(['00', '11', '22', '33', '21'].map((key) => byte(bytes, FILE + key)), [3, 8, 5, 3, GONE]);
  });
});
