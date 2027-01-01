// The estimate: from antennas to masts, from masts to words, and from words to the grid of the map.
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { cellToLatLng, gridDisk, latLngToCell } from 'h3-js';
import { levelAt } from '../site/js/strength.js';
import { drawGrids, estimator } from '../tools/estimate.js';
import { readLines } from '../tools/lib/duckdb.js';
import { around, kilometres } from '../tools/lib/near.js';
import { ANSWERS, REACH_KM, answerOf, distance, estimate, levelOf, strengthAt } from '../tools/lib/strength.js';
import { findMasts } from '../tools/masts.js';
import { noDuckdb } from './duckdb.js';

const heard = (km, samples = 1e6, spread = 0) => ({ km, samples, spread });

test('levels change exactly at the limits of a standard Android phone', () => {
  assert.deepEqual([-60, -98, -99, -108, -109, -118, -119, -128, -129].map(levelOf), ['strong', 'strong', 'good', 'good', 'fair', 'fair', 'weak', 'weak', 'none']);
});

test('the estimate has three answers, one step lower than the line from France, and never says weak or strong', () => {
  assert.deepEqual([null, -91, -98, -99, -108].map(answerOf), ['unknown', 'good', 'good', '4g', '4g']);
  assert.deepEqual(ANSWERS.map(({ from }) => levelOf(from)), ['strong', 'good']);
});

test('the farther the mast, the lower the answer, until there is none', () => {
  const steps = Array.from({ length: 60 }, (_, i) => estimate([heard(i / 10)]));
  const said = steps.filter((dbm) => dbm !== null);
  assert.deepEqual(said, said.toSorted((a, b) => b - a));
  assert.deepEqual([...new Set(steps.map(answerOf))], ['good', '4g', 'unknown']);
  assert.equal(answerOf(strengthAt(REACH_KM)), '4g');
  assert.equal(strengthAt(distance(0, heard(0))), -91); // the strongest there can be
});

test('a gap in the records is no answer, never a weak one', () => {
  for (const masts of [[], [heard(REACH_KM + 0.1)], [heard(50), heard(200)]]) assert.equal(estimate(masts), null);
});

test('another mast can only help', () => {
  assert.equal(estimate([heard(1), heard(3)]), estimate([heard(1)]));
  assert.ok(estimate([heard(1), heard(0.2)]) > estimate([heard(1)]));
});

test('a mast that was heard once, or whose antennas are far apart, says little', () => {
  assert.equal(estimate([heard(0, 1)]), null); // it may be 4 km away
  assert.ok(estimate([heard(0, 20)]) < estimate([heard(0, 2000)]));
  assert.equal(estimate([heard(0, 1e6, 100)]), null);
  assert.ok(distance(1, heard(1)) > 1);
});

test('a mast alone is not enough: phones must have heard an antenna near the place too', () => {
  const mast = { network: 'globe', lat: 14.6, lon: 121, samples: 1000, spread: 0.2 };
  const says = estimator([mast], [{ network: 'globe', lat: 14.6, lon: 121.005 }]);
  assert.equal(answerOf(says('globe', 14.6, 121)), 'good');
  assert.equal(says('smart', 14.6, 121), null);
  assert.equal(estimator([mast], [{ network: 'globe', lat: 14.7, lon: 121 }])('globe', 14.6, 121), null);
  assert.equal(estimator([], [{ network: 'globe', lat: 14.6, lon: 121 }])('globe', 14.6, 121), null);
});

test('points around a place: all of them, with the right distance', () => {
  const points = Array.from({ length: 4000 }, (_, i) => ({ lat: 5 + ((i * 7919) % 1500) / 100, lon: 117 + ((i * 104729) % 900) / 100, id: i }));
  const find = around(points, 40);
  for (const [lat, lon] of [[14.6, 121.02], [5.01, 119.7], [19.99, 125.99], [12, 117]]) {
    const near = find(lat, lon).map(({ id }) => id).sort();
    assert.deepEqual(near, points.filter((point) => kilometres(lat, lon, point.lat, point.lon) <= 40).map(({ id }) => id).sort());
  }
  assert.ok(Math.abs(kilometres(14, 121, 15, 121) - 111.3) < 0.1);
  assert.ok(Math.abs(kilometres(14.6, 121, 14.6, 122) - 107.7) < 0.2);
});

test('masts: the middle of their antennas, without wrong readings, and marked when the middle is an empty place', { skip: noDuckdb }, () => {
  const work = mkdtempSync(join(tmpdir(), 'mobile-signal-map-'));
  after(() => rmSync(work, { recursive: true }));
  const row = (radio, net, cell, lon, lat, samples, day) => [radio, 515, net, 1, cell, '', lon, lat, 100, samples, 1, 1400000000, Date.parse(day) / 1000, ''].join(',');
  const mozilla = join(work, 'export.csv');
  writeFileSync(mozilla, ['radio,mcc,net,area,cell,unit,lon,lat,range,samples,changeable,created,updated,averageSignal',
    // One mast with three antennas around it, and a fourth one that somebody noted 200 km away.
    row('LTE', 2, 256 * 7 + 1, 121.001, 14.6, 5, '2019-01-01'), row('LTE', 2, 256 * 7 + 2, 120.999, 14.6, 6, '2023-01-01'),
    row('LTE', 2, 256 * 7 + 3, 121, 14.6, 7, '2018-01-01'), row('LTE', 2, 256 * 7 + 4, 122.9, 14.6, 1, '2018-01-01'),
    // One radio with antennas in two towns 22 km apart.
    row('LTE', 5, 256 * 9 + 1, 121, 15, 5, '2020-01-01'), row('LTE', 5, 256 * 9 + 2, 121, 15.2, 5, '2020-01-01'),
    row('GSM', 2, 256 * 8, 121, 14.6, 5, '2020-01-01'), row('LTE', 88, 256 * 8, 121, 14.6, 5, '2020-01-01'),
  ].join('\n'));
  const masts = findMasts({ mozilla, codes: [[515, 2, 'globe'], [515, 5, 'smart']], masts: join(work, 'masts.ndjson'), antennas: join(work, 'antennas.ndjson') });
  assert.equal(masts.length, 2);
  const [good, bad] = masts;
  assert.deepEqual([good.network, good.antennas, good.samples, good.year, good.lat, good.lon, good.far], ['globe', 4, 19, 2023, 14.6, 121, false]);
  assert.deepEqual([bad.network, bad.far], ['smart', true]);
  assert.equal(readLines(join(work, 'antennas.ndjson')).length, 6);
});

test('the grid says at every hexagon what the estimate says, and nothing at sea', () => {
  const middle = latLngToCell(14.6, 121, 8);
  const cells = gridDisk(middle, 12).map((cell) => {
    const [lat, lon] = cellToLatLng(cell);
    const km = kilometres(14.6, 121, lat, lon);
    return { cell, dbm: [estimate([heard(km)]), null] };
  });
  const { frame, land, grids, other } = drawGrids(cells);
  assert.ok(other <= 5, `${other} of ${cells.length} hexagons differ`);
  assert.ok(grids.every((grid) => grid.length === frame.width * frame.height) && land.length === grids[0].length);
  assert.equal(levelAt(frame, grids[0], 121, 14.6), 2);
  assert.equal(levelAt(frame, grids[0], 121.022, 14.6), 1);
  assert.equal(levelAt(frame, grids[0], 121.2, 14.6), 0); // outside of the land
  assert.ok(grids[1].every((value) => value === 0)); // a network without records
});
