// The search among towns, regions and countries, in Node with a few made-up ones. The words that people really type are in search.test.js.
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { gzipSync } from 'node:zlib';
import { findPlaces, similarPlaces } from '../../site/js/find.js';
import { searchFiles } from '../../tools/world/towns.js';
import { speak } from './speak.js';

let id = 0;
/** cc, region, name, latitude, longitude, thousands of people, names in other languages, and in other writing. */
const TOWNS = [
  ['DE', 'Bavaria', 'Munich', 48.1375, 11.575, 1500, { de: 'München', it: 'Monaco di Baviera' }], ['DE', 'Berlin', 'Berlin', 52.52, 13.41, 3400], ['DE', 'Berlin', 'Köpenick', 52.445, 13.575, 67],
  ['US', 'Texas', 'San Antonio', 29.425, -98.495, 1500], ['CL', 'Valparaíso', 'San Antonio', -33.595, -71.62, 91], ['US', 'New York', 'New York City', 40.715, -74.005, 8800, { en: 'New York', abbr: 'NYC' }], ['US', 'New York', 'Buffalo', 42.89, -78.88, 9000],
  ['US', 'New York', 'Newburgh', 41.5, -74.01, 28], ['US', 'Florida', 'St. Petersburg', 27.77, -82.68, 258], ['RU', 'St. Petersburg', 'Saint Petersburg', 59.94, 30.315, 5400], ['PL', 'Lodz Voivodeship', 'Łódź', 51.77, 19.475, 660], ['NO', 'Troms', 'Tromsø', 69.65, 18.955, 64],
  ['', '', "Sana'a", 15.355, 44.205, 2000], ['JP', 'Tokyo', 'Tokyo', 35.69, 139.69, 9700, {}, ['東京', '东京']], ['US', 'Idaho', 'Moscow', 46.73, -117, 25, {}, ['Москва']], ['RU', 'Moscow', 'Moscow', 55.755, 37.615, 10000, {}, ['Москва']], ['NL', 'South Holland', 'The Hague', 52.08, 4.3, 474],
  ['IN', 'Bihar', 'Germanpur', 25, 85, 200], ['US', 'Ohio', 'Texas', 40, -83, 16], ['CU', 'Camagüey', 'Florida', 21.5, -78.2, 53],
  ['AR', 'Buenos Aires F.D.', 'Buenos Aires', -34.61, -58.38, 2900], ['AR', 'Buenos Aires', 'La Matanza', -34.77, -58.62, 1700], ['AR', 'Buenos Aires', 'La Plata', -34.92, -57.95, 700], ['AR', 'Buenos Aires', 'San Isidro', -34.47, -58.51, 1300],
].map(([cc, region, name, lat, lon, people, other = {}, others = []]) => ({ id: ++id, name, others, other: Object.entries(other), lat, lon, country: cc || 'YE', beside: [cc, region], people: people * 1000 }));
const COUNTRIES = [['DE', 'Germany', [['de', 'Deutschland'], ['ru', 'Германия']]], ['US', 'United States', [['en', 'USA'], ['en', 'America']]], ['MX', 'Mexico', []]].map(([code, name, others]) => ({ code, name, id: ++id, others }));
const REGIONS = [['US Texas', [['abbr', 'TX']]], ['US New York', [['abbr', 'NY']]]].map(([key, others]) => ({ key, id: ++id, others }));

const { search, writing } = searchFiles(TOWNS, {
  countries: COUNTRIES, regions: new Map(REGIONS.map((one) => [one.key, one.id])),
  names: new Map([...TOWNS.map((one) => [one.id, one.other]), ...COUNTRIES.map((one) => [one.id, one.others]), ...REGIONS.map((one) => [one.id, one.others])]),
});
const asked = [];
const { fetch } = globalThis;
before(async () => {
  await speak('map', 'world');
  globalThis.fetch = async (path) => {
    asked.push(path);
    const other = /writing\/(\w+)\.json/.exec(path)?.[1];
    return new Response(gzipSync(JSON.stringify(other ? writing[other] : search)));
  };
});
after(() => { globalThis.fetch = fetch; });

/** [name, where] of what is found. Regions and countries say "all". */
const lines = (all) => all.map(({ town, name, as }) => [as ?? town?.name ?? name, town ? town.region : 'all']);
const found = async (typed) => lines(await findPlaces(typed));

test('exact names first, then larger towns, and words that say where it is', async () => {
  assert.deepEqual(await found('san antonio'), [['San Antonio', 'Texas'], ['San Antonio', 'Valparaíso']]);
  assert.deepEqual(await found('San Antonio, tex'), [['San Antonio', 'Texas']]);
  assert.deepEqual(await found('san antonio tx'), [['San Antonio', 'Texas']]);
  assert.deepEqual((await found('moscow'))[0], ['Moscow', 'Moscow']);
  assert.deepEqual((await found('moscow usa')), [['Moscow', 'Idaho']]);
  assert.deepEqual((await found('sana')).map(([name]) => name), ["Sana'a", 'San Antonio', 'San Antonio']); // people also type "sanantonio"
  assert.deepEqual((await found("sana'a yemen")).map(([name]) => name), ["Sana'a"]); // we do not say in which country it is, and do not contradict either
  assert.deepEqual(await found('st petersburg'), [['Saint Petersburg', 'St. Petersburg'], ['St. Petersburg', 'Florida']]);
  assert.deepEqual([await found('antonio'), await found('hague')], [[['San Antonio', 'Texas'], ['San Antonio', 'Valparaíso']], [['The Hague', 'South Holland']]]);
  assert.deepEqual([await found('x'), await found('!?'), await found('10115')], [[], [], []]);
});

test('names as people type them, without the marks and special letters, and in other languages at once', async () => {
  for (const [typed, name] of [['kopenick', 'Köpenick'], ['Köpenick', 'Köpenick'], ['lodz', 'Łódź'], ['Łódź', 'Łódź'], ['tromso', 'Tromsø'], ['sanaa', "Sana'a"], ['munchen', 'München'], ['münch', 'München'], ['mun', 'Munich'], ['monaco di b', 'Monaco di Baviera'], ['nyc', 'NYC']]) {
    assert.deepEqual((await found(typed)).map(([one]) => one)[0], name, typed);
  }
  assert.deepEqual(asked, ['data/world/towns/search.json.gz']);
});

test('countries and regions: above a town with the same name, but below the town that gave a region its name, and no region where that town is most of it', async () => {
  assert.deepEqual((await found('germany')), [['Germany', 'all']]);
  assert.deepEqual((await found('german')).map(([name]) => name), ['Germany', 'Germanpur']);
  assert.deepEqual((await found('Deutschland')), [['Deutschland', 'all']]);
  assert.deepEqual((await found('united states of america'))[0], ['United States', 'all']);
  assert.deepEqual((await found('texas')), [['Texas', 'all'], ['Texas', 'Ohio']]);
  assert.deepEqual((await found('florida')), [['Florida', 'all'], ['Florida', 'Camagüey']]);
  assert.deepEqual((await found('new york')).slice(0, 2), [['New York', 'New York'], ['New York', 'all']]);
  assert.deepEqual((await found('berlin')), [['Berlin', 'Berlin']]);
  assert.deepEqual((await found('buenos aires')), [['Buenos Aires', 'Buenos Aires F.D.'], ['Buenos Aires', 'all']]); // the city lies in the province, but is no part of it
  const [{ area, name }] = await findPlaces('Deutschland');
  assert.deepEqual([name, area.cc, area.box], ['Germany', 'DE', [11.4, 47.6, 13.6, 53]]); // 11.575 to 13.41 and 48.14 to 52.52, with 12% more on each side. Köpenick is too small to count
});

test('other writing comes from files of its own, and only when it is needed', async () => {
  assert.deepEqual(await found('Моск'), [['Москва', 'Moscow'], ['Москва', 'Idaho']]);
  assert.deepEqual(await found('東京'), [['東京', 'Tokyo']]);
  assert.deepEqual(await found('Германия'), [['Германия', 'all']]);
  assert.deepEqual(asked.map((path) => path.split('towns/')[1]), ['search.json.gz', 'writing/cyrillic.json.gz', 'writing/han.json.gz']);
});

test('a mistake in one letter: another one, one too few or too many, and two that changed places', async () => {
  for (const typed of ['Berlim', 'Berin', 'Berliin', 'Belrin', 'nerlin']) {
    assert.deepEqual(await found(typed), [], typed);
    assert.deepEqual(lines(await similarPlaces(typed))[0], ['Berlin', 'Berlin'], typed);
  }
  assert.deepEqual(lines(await similarPlaces('monaco di bavaria')).length, 0);
  assert.deepEqual([await similarPlaces('brelni'), await similarPlaces('bxr')], [[], []]);
});
