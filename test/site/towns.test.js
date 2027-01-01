// The towns of the world: which one is near, how far, and where. In Node, with a few towns.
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

test('the nearest town, the larger one around it, and no larger one at a disputed place, but for a part of a town', async () => {
  const at = async (lat, lon, found) => { const { near, big, isTown } = await townsAt(lon, lat, () => true, found); return [near.name, big?.name ?? null, isTown]; };
  assert.deepEqual(await at(52.499, 13.41), ['Kreuzberg', 'Berlin', false]);
  assert.deepEqual(await at(52.5244, 13.4105), ['Berlin', 'Berlin', true]);
  assert.deepEqual(await at(52.5222, 13.4125), ['Berlin', 'Berlin', true]); // so far away the list for the search can have it, and a part of it is nearer
  assert.deepEqual(await at(52.89, 13.39), ['Somewhere', null, false]);
  assert.deepEqual(await at(52.911, 13.411), ['Its part', 'Somewhere', true]);
  assert.deepEqual(await at(52.525, 13.41, { name: 'Berlin', cc: 'DE', region: 'Berlin' }), ['Berlin', 'Berlin', true]);
  assert.equal((await townsAt(13.41, 52.525, () => true, { name: 'Berlin' })).near.id, 1); // the one from the search has no number, and 5G needs it
  assert.deepEqual(await townsAt(0, 0, () => false), { near: null, big: null, isTown: false });
});

test('names as people write them: without the signs that only say how to read another writing', () => {
  const names = [['Rājkot', 'IN'], ['Ḩamāh', 'SY'], ['Thessaloníki', 'GR'], ['Khān Yūnis', ''], ['Łódź', 'PL'], ['Đà Nẵng', 'VN'], ['Zürich', 'CH'], ['Čačak', 'RS'], ['London', 'GB']];
  assert.deepEqual(names.map(([name, cc]) => everyday(name, cc)), ['Rajkot', 'Hamah', 'Thessaloniki', 'Khan Yunis', 'Łódź', 'Đà Nẵng', 'Zürich', 'Čačak', 'London']);
});

test('where it is, without a name twice, and with nothing but the town at a disputed place', () => {
  const town = { name: 'Kreuzberg', region: 'Berlin', cc: 'DE' };
  assert.equal(whereIs(town, { name: 'Berlin' }), 'Berlin, Germany');
  assert.equal(whereIs({ name: 'Berlin', region: 'Berlin', cc: 'DE' }), 'Germany');
  assert.equal(whereIs({ name: 'Houston', region: 'Texas', cc: 'US' }), 'Texas, United States');
  assert.equal(whereIs({ name: 'Simferopol', region: '', cc: '' }), '');
  assert.equal(countryNames(['US', 'AO', 'DE']), 'Angola, Germany, and United States');
});

test('a place outside of the nearest town says how far that is, and a street in a large city does not', () => {
  const near = (people, km) => thereWords({ near: { name: 'Jakarta', region: '', cc: 'ID', people, km }, big: null, isTown: false }).below;
  assert.deepEqual([near(8_540_121, 11), near(8_540_121, 30), near(20_000, 1.2), near(20_000, 5)], ['Indonesia', 'Indonesia. The town is 30 km from here.', 'Indonesia', 'Indonesia. The town is 5 km from here.']);
});

test('distances as the signs on the road say them, and over the 180th meridian the short way', () => {
  assert.deepEqual([distanceIn('DE', 1.53, 1), distanceIn('DE', 12.6, 1), distanceIn('US', 1.53, 1), distanceIn('GB', 32), distanceIn('', 0.2), distanceIn('KE', 1234)], ['1.5 km', '13 km', '1 mile', '20 miles', '1 km', '1,234 km']);
  assert.ok(Math.abs(kmBetween([179.9, 0], [-179.9, 0]) - 22.2) < 0.1);
  assert.ok(Math.abs(kmBetween([13.4105, 52.5244], [11.575, 48.1375]) - 504) < 3);
});
