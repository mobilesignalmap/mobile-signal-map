// Tests for finding the nearest town and describing where a place is.
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { gzipSync } from 'node:zlib';
import { kmBetween } from '../../site/js/places.js';
import { thereWords } from '../../site/js/there.js';
import { countryNames, distanceIn, everyday, townsAt, whereIs } from '../../site/js/towns.js';
import { speak } from './speak.js';

const NEAR = { regions: [['DE', 'Berlin'], ['', '']], towns: [['Berlin', 0, 52.5244, 13.4105, 3426354, 1], ['Kreuzberg', 0, 52.4987, 13.4034, 153135, 2, 1], ['Somewhere', 1, 52.9, 13.4, 5000, 3], ['Its part', 1, 52.91, 13.41, 2000, 4, 1], ['Mitte', 0, 52.5234, 13.4114, 102465, 5, 1]] };

const { fetch } = globalThis;
before(async () => {
  await speak('map', 'world');
  globalThis.fetch = async () => new Response(gzipSync(JSON.stringify(NEAR)));
});
after(() => { globalThis.fetch = fetch; });

test('finds the nearest town and the larger one around it, in disputed areas only for parts of a town', async () => {
  const at = async (lat, lon, found) => { const { near, big, isTown } = await townsAt(lon, lat, () => true, found); return [near.name, big?.name ?? null, isTown]; };
  assert.deepEqual(await at(52.499, 13.41), ['Kreuzberg', 'Berlin', false]);
  assert.deepEqual(await at(52.5244, 13.4105), ['Berlin', 'Berlin', true]);
  assert.deepEqual(await at(52.5222, 13.4125), ['Berlin', 'Berlin', true]); // within the rounding of the search list, although a part of the city is closer
  assert.deepEqual(await at(52.89, 13.39), ['Somewhere', null, false]);
  assert.deepEqual(await at(52.911, 13.411), ['Its part', 'Somewhere', true]);
  assert.deepEqual(await at(52.525, 13.41, { name: 'Berlin', cc: 'DE', region: 'Berlin' }), ['Berlin', 'Berlin', true]);
  assert.equal((await townsAt(13.41, 52.525, () => true, { name: 'Berlin' })).near.id, 1); // entries of the search list have no ID, which the 5G data needs
  assert.deepEqual(await townsAt(0, 0, () => false), { near: null, big: null, isTown: false });
});

test('names drop romanization marks but keep the letters of the local alphabet', () => {
  const names = [['Rājkot', 'IN'], ['Ḩamāh', 'SY'], ['Thessaloníki', 'GR'], ['Khān Yūnis', ''], ['Łódź', 'PL'], ['Đà Nẵng', 'VN'], ['Zürich', 'CH'], ['Čačak', 'RS'], ['London', 'GB']];
  assert.deepEqual(names.map(([name, cc]) => everyday(name, cc)), ['Rajkot', 'Hamah', 'Thessaloniki', 'Khan Yunis', 'Łódź', 'Đà Nẵng', 'Zürich', 'Čačak', 'London']);
});

test('location text has no repeated names, and only the town in disputed areas', () => {
  const town = { name: 'Kreuzberg', region: 'Berlin', cc: 'DE' };
  assert.equal(whereIs(town, { name: 'Berlin' }), 'Berlin, Germany');
  assert.equal(whereIs({ name: 'Berlin', region: 'Berlin', cc: 'DE' }), 'Germany');
  assert.equal(whereIs({ name: 'Houston', region: 'Texas', cc: 'US' }), 'Texas, United States');
  assert.equal(whereIs({ name: 'Simferopol', region: '', cc: '' }), '');
  assert.equal(countryNames(['US', 'AO', 'DE']), 'Angola, Germany, and United States');
});

test('shows the distance to the town center outside the town, scaled by its size', () => {
  const near = (people, km) => thereWords({ near: { name: 'Jakarta', region: '', cc: 'ID', people, km }, big: null, isTown: false }).below;
  assert.deepEqual([near(8_540_121, 11), near(8_540_121, 30), near(20_000, 1.2), near(20_000, 5)], ['Indonesia', 'Indonesia. 30 km from the town center', 'Indonesia', 'Indonesia. 5 km from the town center']);
});

test('distances are rounded, use local units, and work across the 180th meridian', () => {
  assert.deepEqual([distanceIn('DE', 1.53, 1), distanceIn('DE', 12.6, 1), distanceIn('US', 1.53, 1), distanceIn('GB', 32), distanceIn('', 0.2), distanceIn('KE', 1234)], ['1.5 km', '13 km', '1 mile', '20 miles', '1 km', '1,234 km']);
  assert.ok(Math.abs(kmBetween([179.9, 0], [-179.9, 0]) - 22.2) < 0.1);
  assert.ok(Math.abs(kmBetween([13.4105, 52.5244], [11.575, 48.1375]) - 504) < 3);
});
