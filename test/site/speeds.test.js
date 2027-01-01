// The squares of the speed tests: which one a place is in, what it says, and how it is drawn.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { toEarth, toMap } from '../../site/js/projection.js';
import { filesInView, placeSpeed, speedAt, squareBox, squareFeatures, squareKey, step } from '../../site/js/speeds.js';
import { dot } from '../../site/js/strength.js';

test('the projection, there and back', () => {
  assert.deepEqual(toMap(0, 0), [0.5, 0.5]);
  const [lon, lat] = toEarth(...toMap(123.89176, 10.30086));
  assert.ok(Math.abs(lon - 123.89176) < 1e-9 && Math.abs(lat - 10.30086) < 1e-9);
});

test('keys, boxes and colours of the squares', () => {
  const key = squareKey(10.3, 123.89);
  assert.equal(key, '1323300020211021'); // the row in Ookla's file with this place in its box
  assert.deepEqual(dot({ left: 0, top: 0, world: 2 ** 16 }, 123.89176, 10.30086).map(Math.floor), [55321, 30882]); // the same square in the grids
  const [west, south, east, north] = squareBox(key);
  assert.ok(west < 123.887330 && east > 123.892822 && Math.abs(south - 10.2987057105381) < 1e-9 && Math.abs(north - 10.3041103283294) < 1e-9);
  assert.deepEqual([0.1, 4.9, 5, 20, 49, 50, 100, 900].map((down) => step(down, 'mobile')), [0, 0, 1, 2, 2, 3, 4, 4]);
  assert.deepEqual([20, 25, 99, 100, 200].map((down) => step(down, 'home')), [0, 1, 2, 3, 4]);
  assert.deepEqual(filesInView([121, 14.7, 121.1, 14.8], { squares: ['132303120', '132303122'] }), ['132303120']);
});

test('a square with few phones takes the number around it, and is drawn half as wide', () => {
  const [own, few] = ['1323031202232220', '1323031202232221'];
  const file = { squares: { [own]: [100, 10, 20, 10, 5], [own.slice(0, 15)]: [48, 8, 30, 100, 10] }, few: [few] };
  assert.equal(speedAt(file, few).down, 48);
  const [full, half] = squareFeatures(file, 'mobile').map(({ properties, geometry: { coordinates: [ring] } }) => ({ ...properties, width: ((ring[1][0] - ring[0][0]) / (360 / 2 ** 16)).toFixed(2) }));
  assert.deepEqual(full, { key: own, own: true, step: 4, width: '1.00' });
  assert.deepEqual(half, { key: few, own: false, step: 2, width: '0.50' });
  assert.equal(squareFeatures({ squares: {}, few: [few] }, 'home')[0].properties.step, null);
  assert.deepEqual(placeSpeed(null, '1'), { own: null, town: null, near: null }); // a town where nobody tested has no file
});
