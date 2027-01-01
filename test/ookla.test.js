// The measured speeds, and the rule for "Mobile internet works here", made from a few made-up squares.
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, describe, test } from 'node:test';
import { squareBox, squareKey } from '../site/js/speeds.js';
import { HERE, NEARBY } from '../site/js/strength.js';
import { quote, runSql } from '../tools/lib/duckdb.js';
import { readJson, writeJson } from '../tools/lib/files.js';
import { notice } from '../tools/lib/ookla.js';
import { WORLD, spread, squareOf } from '../tools/lib/squares.js';
import { makeSpeeds } from '../tools/speeds.js';
import { noDuckdb } from './duckdb.js';

test('squares are those of web maps at zoom level 16', () => {
  assert.deepEqual(squareOf(0.001, 0.001), [WORLD / 2, WORLD / 2 - 1]);
  assert.deepEqual(squareOf(10.30086, 123.89176), [55321, 30882]); // Ookla's name for this square is 1323300020211021
  assert.equal(squareKey(10.30086, 123.89176), '1323300020211021');
});

test('one test marks its square and the eight around it, and what is up to 2 km away', () => {
  const [column, row] = squareOf(14.6, 121);
  const marks = new Map();
  spread(column, row, (x, y, value) => marks.set(`${x - column},${y - row}`, value));
  const here = [...marks].filter(([, value]) => value === HERE).map(([key]) => key);
  assert.equal(here.length, 9);
  assert.ok(here.every((key) => key.split(',').every((step) => Math.abs(step) <= 1)));
  assert.equal(marks.get('3,1'), NEARBY); // 1.87 km
  assert.equal(marks.get('3,2'), undefined); // 2.13 km
  assert.equal(marks.get('4,0'), undefined);
});

test('the licence of a folder has the credit that Ookla asks for', () => {
  const text = notice({ title: 'Speeds', months: 'July to September 2026', changes: 'We rounded.' });
  for (const part of ['Speedtest® by Ookla® Global Fixed and Mobile Network Performance Maps was accessed on 30 December 2026 from AWS', 'for July to September 2026.', 'CC BY-NC-SA 4.0', 'We rounded.']) {
    assert.ok(text.includes(part), part);
  }
});

describe('speeds', { skip: noDuckdb }, () => {
  const work = mkdtempSync(join(tmpdir(), 'mobile-signal-map-'));
  const out = join(work, 'ookla');
  after(() => rmSync(work, { recursive: true }));

  // Four small squares of one square of twice the size, one square in the same town 10 km away, and one more than 200 km away.
  const START = squareKey(10.3, 123.89);
  const [A, B, C, D] = [0, 1, 2, 3].map((figure) => START.slice(0, 15) + figure);
  const FAR = squareKey(10.3, 123.975);
  const SEA = squareKey(10.3, 121.9);

  /** A box around a part of a square: from, to of its west side, in widths of a square. */
  const strip = (key, from, to) => {
    const [west, south, east, north] = squareBox(key);
    const [left, right] = [from, to].map((part) => west + (east - west) * part);
    return [[left, south], [right, south], [right, north], [left, north], [left, south]];
  };

  before(() => {
    const rows = [
      [A, 100_000, 10_000, 20, 10, 5], // enough phones
      [B, 40_000, 8_000, 30, 30, 10],
      [C, 1_000, 500, 90, 1, 1], // one test
      [D, 9_460, 954, 41, 60, 4], // many tests, too few phones
      [FAR, 1_000, 500, 90, 50, 2],
      [SEA, 77_000, 7_000, 70, 70, 70],
    ].map(([key, ...numbers]) => {
      const [w, s, e, n] = squareBox(key);
      return `(${quote(key)}, 'POLYGON((${w} ${n}, ${e} ${n}, ${e} ${s}, ${w} ${s}, ${w} ${n}))', ${(w + e) / 2}, ${(s + n) / 2}, ${numbers})`;
    });
    const tiles = join(work, 'tiles.parquet');
    runSql(`copy (from (values ${rows}) as t(quadkey, tile, tile_x, tile_y, avg_d_kbps, avg_u_kbps, avg_lat_ms, tests, devices)) to ${quote(tiles)} (format parquet);`);

    const shapes = {
      '0100000001': strip(A, 0, 1), // exactly one square
      '0100000002': strip(A, 0.5, 1.25), // half of A and a quarter of B
      '0100000003': strip(A, 0.995, 2), // B, and a line of A too thin to count
      '0100000004': strip(C, 0, 1), // tested by one phone
      '0100000005': strip(FAR, 0, 1), // tested by two phones, 10 km away
    };
    writeJson(join(work, 'town/0100000000.json'), {
      code: '0100000000',
      barangays: Object.entries(shapes).map(([code, ring]) => ({ code, center: [(ring[0][0] + ring[1][0]) / 2, (ring[0][1] + ring[2][1]) / 2] })),
      shapes: { type: 'FeatureCollection', features: Object.entries(shapes).map(([id, ring]) => ({ type: 'Feature', id, geometry: { type: 'Polygon', coordinates: [ring] } })) },
    });
    makeSpeeds({ tiles, towns: join(work, 'town/*.json'), out });
  });

  const squares = () => readJson(out, 'squares', `${START.slice(0, 9)}.json`);
  const town = () => readJson(out, 'ph/town/0100000000.json');

  test('no number from fewer than 5 phones, however many tests they made', () => {
    const file = squares();
    assert.deepEqual(file.squares[A], [100, 10, 20, 10, 5]);
    assert.deepEqual([C, D].map((key) => file.squares[key]), [undefined, undefined]);
    assert.deepEqual(file.few.toSorted(), [C, D, FAR].toSorted());
    for (const code of ['0100000004', '0100000005']) assert.equal(town().barangays[code], undefined);
  });

  test('a bigger square is the average of all its tests, and one busy phone does not make it steady', () => {
    const tests = 10 + 30 + 1 + 60;
    const [down, up, delay, all, phones] = squares().squares[START.slice(0, 15)];
    assert.equal(down, Number(((100 * 10 + 40 * 30 + 1 * 1 + 9.46 * 60) / tests).toPrecision(2)));
    assert.equal(up, Number(((10 * 10 + 8 * 30 + 0.5 * 1 + 0.954 * 60) / tests).toPrecision(2)));
    assert.equal(delay, Math.round((20 * 10 + 30 * 30 + 90 * 1 + 41 * 60) / tests));
    assert.equal(all, tests);
    assert.equal(phones, Math.floor(tests ** 2 / (10 ** 2 / 5 + 30 ** 2 / 10 + 1 + 60 ** 2 / 4))); // 10, not the 20 there were
  });

  test('a square counts for a barangay by its tests and by the part of it that lies there', () => {
    const { barangays } = town();
    assert.deepEqual(barangays['0100000001'].slice(0, 4), [100, 10, 20, 10]);
    assert.equal(barangays['0100000002'][0], Number(((100 * 10 * 0.5 + 40 * 30 * 0.25) / (10 * 0.5 + 30 * 0.25)).toPrecision(2)));
    assert.deepEqual(barangays['0100000003'].slice(0, 4), [40, 8, 30, 30]); // the thin line of A brings neither speed nor tests
  });

  test('a barangay without a number of its own gets the one of the nearest place', () => {
    const { near, town: whole } = town();
    assert.deepEqual([near['0100000005'].speed[0], near['0100000005'].km], [40, 10]); // B is nearer than A
    assert.equal(near['0100000001'], undefined);
    assert.ok(whole[3] > 0);
  });

  test('squares far out at sea or in another country are left out, and every file names its licence', () => {
    const files = [squares(), town(), readJson(out, 'far/ph.json')];
    assert.equal(JSON.stringify(files).includes(SEA.slice(0, 10)), false);
    assert.deepEqual(readJson(out, 'about.json').squares, [START.slice(0, 9)]);
    for (const { licence } of files) assert.match(licence, /CC BY-NC-SA 4\.0, see LICENSE\.txt/);
  });
});
