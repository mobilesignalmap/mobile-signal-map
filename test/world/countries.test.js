// In which country a dot of the map is: in that of the nearest town, as the panel says it.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { kmBetween } from '../../site/js/places.js';
import { toEarth } from '../../site/js/projection.js';
import { isInside } from '../../tools/lib/land.js';
import { rowsOfCountries } from '../../tools/world/countries.js';

const nearest = (towns, place) => towns.reduce((best, town) => { const km = kmBetween(place, [town.lon, town.lat]); return km < best.km ? { km, country: town.country } : best; }, { km: Infinity }).country;

test('every dot belongs to the country of its nearest town, also over the 180th meridian and far in the north', () => {
  // 200 towns by a rule that looks like chance, in Fiji and in Norway, of three countries.
  const towns = Array.from({ length: 200 }, (_, i) => ({ lat: (i % 2 ? 66 : -20) + ((i * 7919) % 6000) / 1000, lon: (i % 2 ? 14 : 177) + ((i * 104729) % 6000) / 1000, country: ['AA', 'BB', 'CC'][i % 3] }))
    .map((town) => ({ ...town, lon: town.lon > 180 ? town.lon - 360 : town.lon }));
  const width = 2 ** 14;
  const rows = rowsOfCountries(towns, ['AA', 'CC'], width);
  let [inside, looked] = [0, 0];
  for (const [west, north] of [[176, -13], [13, 73]]) for (let i = 0; i < 3000; i++) {
    const [lon, lat] = [west + ((i * 31) % 800) / 100, north - ((i * 17) % 900) / 100];
    const [column, row] = [Math.floor(((lon / 360 + 0.5) % 1) * width), Math.floor((0.5 - Math.asinh(Math.tan((lat * Math.PI) / 180)) / (2 * Math.PI)) * width)];
    const place = toEarth((column + 0.5) / width, (row + 0.5) / width);
    const wanted = ['AA', 'CC'].includes(nearest(towns, place));
    assert.equal(isInside(rows, column, row), wanted, place.join());
    looked++;
    inside += wanted;
  }
  assert.ok(inside > looked / 3 && inside < (looked * 9) / 10);
});

test('pieces that touch are one, and without a town of these countries there is nothing', () => {
  const towns = [{ lat: 10, lon: 10, country: 'AA' }, { lat: 10, lon: 12, country: 'BB' }];
  const rows = rowsOfCountries(towns, ['AA'], 1024);
  const row = Math.floor((0.5 - Math.asinh(Math.tan((10 * Math.PI) / 180)) / (2 * Math.PI)) * 1024);
  assert.equal(rows.get(row).length, 2); // one piece: first and last column
  assert.equal(rows.get(row)[1], Math.floor((11 / 360 + 0.5) * 1024) - 1); // the border lies in the middle between the two towns, at 11 degrees
  assert.equal(rowsOfCountries(towns, ['CC'], 1024).size, 0);
});
