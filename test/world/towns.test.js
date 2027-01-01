// The towns of the world, 5G in them, and the list of all files, tried with a few towns.
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { after, test } from 'node:test';
import { kilometres } from '../../tools/lib/near.js';
import { squareAt, tileName, writePacked } from '../../tools/lib/tiles.js';
import { SINCE, townsWith5g } from '../../tools/world/fiveg.js';
import { namesBeside, townsOf } from '../../tools/world/geonames.js';
import { makeIndex, networksToName } from '../../tools/world/index.js';
import { nearFile, nearTowns, searchFiles, simpleSigns, zoneBoxes } from '../../tools/world/towns.js';
import { root } from '../needs.js';

const work = mkdtempSync(join(tmpdir(), 'mobile-signal-map-'));
after(() => rmSync(work, { recursive: true }));

let last = 0;
const town = (name, lat, lon, more) => ({ id: ++last, name, others: [], lat, lon, country: 'DE', region: 'Thuringia', people: 1000, zone: 'Europe/Berlin', part: false, beside: ['DE', 'Thuringia'], ...more });

test('the table of GeoNames: places that are gone stay out, and a part of a town says so', () => {
  const line = (id, name, kind, others = '') => [id, name, name, others, '50.92878', '11.5899', 'P', kind, 'DE', '', '15', '', '', '', '104712', '', '148', 'Europe/Berlin', '2024-01-01'].join('\t');
  const towns = townsOf([line(1, 'Jena', 'PPLA3', 'Iena,Йена'), line(2, 'Lobeda', 'PPLX'), line(3, 'Old Jena', 'PPLH'), line(4, 'Left Jena', 'PPLQ')].join('\n'), 'DE.15\tThuringia\tThuringia\t2822542\n');
  assert.deepEqual(towns.map(({ name, part }) => [name, part]), [['Jena', false], ['Lobeda', true]]);
  assert.deepEqual(towns[0], { id: 1, name: 'Jena', others: ['Jena', 'Iena', 'Йена'], lat: 50.9288, lon: 11.5899, country: 'DE', region: 'Thuringia', people: 104712, zone: 'Europe/Berlin', part: false });
});

test('one file is enough for the nearest town of every place in its square', () => {
  // 300 towns by a rule that looks like chance, in and around the square 1202213 (Bavaria), and one that is alone in Fiji.
  const towns = Array.from({ length: 300 }, (_, i) => town(`Town ${i}`, 46 + ((i * 7919) % 5000) / 1000, 8.5 + ((i * 104729) % 6000) / 1000));
  towns.push(town('Fiji', -17, 179.99));
  const files = nearTowns(towns);
  const nearest = (list, lat, lon) => list.reduce((best, one) => { const km = kilometres(lat, lon, one.lat, one.lon); return km < best.km ? { km, name: one.name } : best; }, { km: Infinity });
  let outside = 0;
  for (let i = 0; i < 4000; i++) {
    const [lat, lon] = [47 + ((i * 31) % 3000) / 1000, 9.5 + ((i * 17) % 4000) / 1000];
    const name = tileName(...squareAt(lat, lon, 7), 7);
    const [right, said] = [nearest(towns, lat, lon), nearest(files[name], lat, lon)];
    assert.ok(said.km - right.km < 0.5, `${lat}, ${lon}: ${said.name} at ${said.km} km, not ${right.name} at ${right.km} km`); // places in between those that asked
    outside += tileName(...squareAt(...towns.filter((one) => one.name === said.name).map((one) => [one.lat, one.lon])[0], 7), 7) !== name;
  }
  assert.ok(outside > 0); // some of the nearest ones lie in another square
  const [west, east] = [-179.9, 179.9].map((lon) => tileName(...squareAt(-17, lon, 7), 7));
  assert.ok(west !== east && [west, east].every((name) => files[name].some((one) => one.name === 'Fiji')));
  assert.equal(files[tileName(...squareAt(-17, -178, 7), 7)] !== undefined, true);
  assert.equal(files[tileName(...squareAt(0, 0, 7), 7)], undefined); // nobody within 100 km
});

test('a file by place: no region and no country at a disputed place, only for the tools', () => {
  assert.deepEqual(nearFile([town('Jena', 50.9288, 11.5899, { id: 7, people: 104712 }), town('Lobeda', 50.9, 11.6, { id: 8, part: true }), town('Pristina', 42.67, 21.17, { id: 9, country: 'XK', beside: ['XK', ''] }), town('Simferopol', 44.95, 34.1, { id: 10, country: 'UA', beside: ['', ''] })]), {
    regions: [['DE', 'Thuringia'], ['XK', ''], ['', '', 'UA']],
    towns: [['Jena', 0, 50.9288, 11.5899, 104712, 7], ['Lobeda', 0, 50.9, 11.6, 1000, 8, 1], ['Pristina', 1, 42.67, 21.17, 1000, 9], ['Simferopol', 2, 44.95, 34.1, 1000, 10]],
  });
});

test('the list for the search: large towns by region, their names in other languages, and boxes for regions and countries', () => {
  const [jena, gera, small, srinagar, taipei] = [
    town('Jena', 50.93, 11.59, { people: 104712, others: ['Jena', 'Iena', 'Йена', 'イェーナ', '耶拿'] }), town('Gera', 50.88, 12.08, { people: 94152, others: ['Гера', 'Gerae'] }), town('Small', 50, 11, { people: 14999 }),
    town('Srinagar', 34.09, 74.81, { people: 1_100_000, country: 'IN', beside: ['', ''], others: ['श्रीनगर'] }), town('Taipei', 25.05, 121.53, { people: 7_871_900, country: 'TW', beside: ['TW', ''], others: ['台北', 'Taibei', 'Taipéi'] }),
  ];
  const names = new Map([
    [jena.id, [['fr', 'Iéna'], ['de', 'Jena'], ['cs', 'Jena nad Sálou'], ['pl', 'Miasto Jena'], ['cs', 'Jéna'], ['cs', 'Ena'], ['en', 'Jena (Saale)'], ['eo', 'Jeno']]], [gera.id, [['cs', 'Géra nad'], ['it', 'Gerà'], ['link', 'https://example.org']]],
    [taipei.id, [['en', 'Taibei'], ['vi', 'Đài Bắc']]], [901, [['en', 'Free State of Thuringia'], ['de', 'Thüringen'], ['fr', 'Thuringe'], ['abbr', 'TH']]],
    [902, [['de', 'Deutschland'], ['en', 'Federal Republic of Germany'], ['ru', 'Германия'], ['fil', 'Alemanya']]], [903, [['en', 'Taiwan'], ['en', 'Taiwan, China'], ['zh', '台灣', '1'], ['zh', '台湾', '1'], ['zh', '中國臺灣'], ['nl', 'Taiwan', '1'], ['nl', 'Republiek China']]], [904, []],
  ]);
  const { search, writing } = searchFiles([jena, gera, small, srinagar, taipei], { countries: [{ code: 'DE', name: 'Germany', id: 902 }, { code: 'TW', name: 'Taiwan', id: 903 }, { code: 'XX', name: 'Nowhere', id: 904 }], regions: new Map([['DE Thuringia', 901]]), names });
  // West, south, width and height in tenths of a degree. 11.0 to 12.08 and 50.0 to 50.93, with 12% more on each side: 10.87 and 49.89 to 12.21 and 51.04.
  assert.deepEqual(search.countries, [['DE', 'Germany;Deutschland;Alemanya', 109, 499, 13, 11], ['TW', 'Taiwan', 1213, 249, 4, 4]]); // without what says the same with more words
  assert.deepEqual(search.regions, [['', '', 1], ['DE', 'Thuringia;Thüringen;TH', 2, 109, 499, 13, 11], ['TW', '', 1]]);
  assert.equal(search.towns, 'Srinagar|Gera|Jena;Iéna;Jena nad Sálou;Ena|Taipei;Taibei;Đài Bắc'); // more languages for more than 100,000 people
  // 34.09 x 200 = 6818, 50.88 x 200 = 10176, 50.93 x 200 = 10186, and 25.05 x 200 = 5010. Each number is a step from the one before.
  assert.deepEqual([search.lats, search.lons], [[6818, 3358, 10, -5176], [14962, -12546, -98, 21988]]);
  // 15,000 x 1.07^63.5 is 1.1 million, ^27.1 is 94,152, ^28.7 is 104,712, and ^92.5 is 7.87 million.
  assert.deepEqual([...search.people].map((sign) => sign.charCodeAt(0) - 48), [63, 27, 29, 93]);
  assert.deepEqual([search.unit, search.writing], [200, ['cyrillic', 'devanagari', 'han', 'kana']]);
  assert.deepEqual(writing.cyrillic, { of: search.of, names: [[1, 'Гера'], [2, 'Йена']], countries: [['DE', 'Германия']] });
  assert.deepEqual([writing.han.names, writing.han.countries, writing.kana.names], [[[2, '耶拿'], [3, '台北']], [['TW', '台灣', '台湾']], [[2, 'イェーナ']]]);
});

test('Chinese names get the simple signs of today, as far as other towns show them', () => {
  const simpler = simpleSigns([['倫敦', '伦敦', 'London'], ['紐倫堡', '纽伦堡'], ['約克', '约克'], ['雪梨', '悉尼'], ['維也納']]);
  assert.deepEqual(['紐約', '倫敦', '伦敦', '維也納'].map(simpler), ['纽约', '伦敦', '伦敦', null]);
});

test('a box for each time zone: most of its people, with some room, also over the 180th meridian', () => {
  const boxes = zoneBoxes([
    town('A', 10, 20, { people: 1_000_000, zone: 'Africa/One' }), town('B', 14, 30, { people: 1_000_000, zone: 'Africa/One' }), town('Lonely', 40, 60, { people: 100, zone: 'Africa/One' }),
    town('Suva', -18, 178, { people: 90_000, zone: 'Pacific/Fiji' }), town('Taveuni', -17, -180, { people: 10_000, zone: 'Pacific/Fiji' }), town('Nowhere', 0, 0, { zone: '' }),
  ]);
  assert.deepEqual(boxes['Africa/One'], [18.8, 9.5, 31.2, 14.5]); // 12% of 10 and of 4 degrees on each side
  assert.deepEqual(boxes['Pacific/Fiji'], [177.8, -18.1, 180.2, -16.9]);
  assert.equal(boxes[''], undefined);
  const { 'Asia/Calcutta': old, 'Asia/Kolkata': now } = zoneBoxes([town('Delhi', 28.6, 77.2, { zone: 'Asia/Kolkata' })]);
  assert.ok(now && JSON.stringify(old) === JSON.stringify(now));
});

test('beside the name of a town: nothing at a disputed place, and no region where some of the names are disputed', { skip: !existsSync(join(root, 'build/sources/ne_10m_admin_0_disputed_areas.geojson')) && 'needs the outlines in build/sources/' }, async () => {
  const besideOf = await namesBeside();
  const beside = (country, lat, lon) => besideOf({ lat, lon, country, region: 'Somewhere' }).join();
  const alone = { Simferopol: ['UA', 44.95, 34.1], Foros: ['UA', 44.3931, 33.7882], Donetsk: ['UA', 48.02, 37.8], Ariel: ['IL', 32.1, 35.19], Ramallah: ['PS', 31.9, 35.2], Gaza: ['PS', 31.5, 34.46], Jerusalem: ['IL', 31.78, 35.23], 'Majdal Shams': ['IL', 33.27, 35.77], Laayoune: ['EH', 27.15, -13.2],
    Srinagar: ['IN', 34.08, 74.8], Tawang: ['IN', 27.59, 91.87], Sukhumi: ['GE', 43, 41.02], Tiraspol: ['MD', 46.84, 29.63], Hargeisa: ['SO', 9.56, 44.06], 'Hoàng Sa': ['VN', 16.667, 112.725], Sansha: ['CN', 16.839, 112.341], 'an island of the Spratlys': ['VN', 9.88, 114.33] };
  for (const [name, at] of Object.entries(alone)) assert.equal(beside(...at), ',', name);
  // Others claim them, and by our rule they keep their country.
  for (const [name, at] of Object.entries({ Taipei: ['TW', 25.05, 121.53], Pristina: ['XK', 42.67, 21.17], Belmopan: ['BZ', 17.25, -88.77], Lethem: ['GY', 3.38, -59.8], Georgetown: ['GY', 6.8, -58.16], Gibraltar: ['GI', 36.14, -5.35], 'Tel Aviv': ['IL', 32.08, 34.78] })) assert.equal(beside(...at), `${at[0]},`, name);
  // Countries at war are named like every other one.
  for (const [name, at] of Object.entries({ Kyiv: ['UA', 50.45, 30.52], Khartoum: ['SD', 15.59, 32.53], Mogadishu: ['SO', 2.04, 45.34], Berlin: ['DE', 52.52, 13.4], Mumbai: ['IN', 19.08, 72.88], Marrakesh: ['MA', 31.63, -8], Tbilisi: ['GE', 41.72, 44.79], Vukovar: ['HR', 45.35, 19], Ceuta: ['ES', 35.89, -5.31] })) assert.equal(beside(...at), `${at[0]},Somewhere`, name);
});

test('5G: the newest month of each network in or near a town, and nothing that is not sure', () => {
  const world = {
    networks: [{ id: 'o2' }, { id: 'telekom' }], lines: [['DE'], ['DE'], ['AT']], leftOut: ['UA'],
    codes: [{ mcc: 262, mnc: 1, network: 1, line: 0 }, { mcc: 262, mnc: 7, network: 0, line: 1 }, { mcc: 262, mnc: 9, network: 0, line: 1 }, { mcc: 262, mnc: 9, network: 1, line: 0 }, { mcc: 232, mnc: 3, network: 1, line: 2 },
      { mcc: 262, mnc: 5, network: 1, line: 0 }, { mcc: 262, mnc: 5, network: 0, line: 2 }],
  };
  const jena = town('Jena', 50.93, 11.59, { id: 7 });
  const test5g = (network, month, north = 0) => ({ network, month, lat: 50.93 + north / 111.32, lon: 11.59 });
  const file = tileName(...squareAt(50.93, 11.59, 6), 6);
  const made = townsWith5g([
    test5g('262-01', '2025-03'), test5g('262-01', '2026-11', 4.9), test5g('262-01', '2026-12', 5.1), // the last one is too far away
    test5g('262-07', '2025-01'), test5g('262-09', '2026-12'), // two networks share this code
    test5g('999-01', '2026-12'), test5g('232-03', '2026-12'), // not on the list, and a code of Austria
    test5g('262-05', '2026-08'), test5g('262-05', '2026-10', 1), // Telekom in Germany, and O2 in Austria
    test5g(null, '2026-12'), // a name says more than none
  ], [jena, town('Fern', 52, 11, { id: 8 })], world);
  assert.deepEqual(made, { [file]: { 7: [['o2', '2025-01'], ['telekom', '2026-11']] } });

  // Where no phone told its network: that one showed 5G, and when. iPhones never tell it.
  assert.deepEqual(townsWith5g([test5g(null, '2025-03'), test5g(null, '2026-09', 4.9), test5g(null, '2026-12', 5.1), test5g('262-09', '2026-08'), test5g('999-01', '2026-12')], [jena], world), { [file]: { 7: [['unknown', '2026-09']] } });
  assert.deepEqual(townsWith5g([test5g('262-09', '2026-08')], [jena], world), { [file]: { 7: [['unknown', '2026-08']] } }); // one of two, and we cannot know which
  // Nothing in a country that we leave out, also not on a network of the country next to it.
  assert.deepEqual(townsWith5g([test5g('262-01', '2026-11'), test5g(null, '2026-12')], [jena, { ...jena, id: 9, country: 'UA' }], world), { [file]: { 7: [['telekom', '2026-11']] } });
});

test('the page says since when we look for 5G', () => {
  const { world } = JSON.parse(readFileSync(join(root, 'site/i18n/en.json'), 'utf8'));
  assert.ok(world.fiveg.nothing.includes(new Date(SINCE).toLocaleDateString('en', { year: 'numeric', month: 'long', timeZone: 'UTC' })), world.fiveg.nothing);
});

test('the page can name a network that only phones with 5G showed, because it is younger than the records', () => {
  const data = join(work, 'names');
  writePacked(join(data, '5g/120220.json.gz'), { 7: [['1-and-1', '2026-06'], ['o2', '2026-11']], 8: [['unknown', '2026-09']] });
  const all = ['1&1', 'O2', 'Rain', 'Telekom'].map((name) => ({ id: name === '1&1' ? '1-and-1' : name.toLowerCase(), name }));
  const onMap = [{ id: 'o2', name: 'O2' }, { id: 'telekom', name: 'Telekom', old: true }];
  assert.deepEqual(networksToName(data, all, onMap), [{ id: '1-and-1', name: '1&1' }, ...onMap]); // in the order of the list, and without Rain, of which nobody knows anything
});

test('the index names every file that is there', () => {
  for (const file of ['signal/here/1202.bin.gz', 'signal/16/00000001.bin.gz', 'signal/16/33333333.bin.gz', 'signal/14/00010/o2.bin.gz', 'signal/14/00010/telekom.bin.gz', 'signal/14/00002/telekom.bin.gz', 'towns/near/0000012.json.gz', '5g/120220.json.gz', 'signal/.DS_Store']) {
    mkdirSync(dirname(join(work, file)), { recursive: true });
    writeFileSync(join(work, file), '');
  }
  const networks = [{ id: 'o2', name: 'O2' }, { id: 'telekom', name: 'Telekom', old: true }];
  const { head, bytes } = makeIndex(work, { networks, tested: null, leftOut: ['YE'], untested: ['RU'] });
  assert.deepEqual({ ...head, about: '' }, { about: '', until: '2024-03', networks, tested: null, leftOut: ['YE'], untested: ['RU'], here: ['1202'], fiveg: ['120220'] });
  const ones = (bits) => [...bits].flatMap((byte, i) => [0, 1, 2, 3, 4, 5, 6, 7].filter((bit) => (byte >> bit) & 1).map((bit) => i * 8 + bit));
  assert.deepEqual(bytes.map((bits) => bits.length), [8192, 2048, 128, 128]);
  // 0000012: columns 0000010 and rows 0000001 in twos, so 1 * 128 + 2. 00010: column 2. 00002: row 1.
  assert.deepEqual(bytes.map(ones), [[1, 65535], [130], [2], [2, 32]]);
});
