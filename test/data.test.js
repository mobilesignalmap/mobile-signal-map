// The tools that make the data: sources, places, the lists of networks and the older sightings.
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { latLngToCell } from 'h3-js';
import { readJson, writeIndex, writeJson } from '../tools/lib/files.js';
import { root, sourceFile, sources } from '../tools/lib/sources.js';
import { boxOf, checkShapes, cleanName, otherNames, provinceName, readCodes as readPlaceCodes, roundShape } from '../tools/places.js';
import { makeSightings, readCodes, readCountries, wantedNetworks } from '../tools/sightings.js';
import { noDuckdb } from './duckdb.js';

const ph = readJson(root, 'networks/ph.json');
const work = mkdtempSync(join(tmpdir(), 'mobile-signal-map-'));
after(() => rmSync(work, { recursive: true }));

test('sources: a file that is not the one we expect is refused', async () => {
  writeFileSync(join(work, sources.find(({ id }) => id === 'psgc').file), 'something else');
  await assert.rejects(sourceFile('psgc', work), /checksum/);
  await assert.rejects(sourceFile('nothing', work), /no source nothing/);
});

test('sources: each has its licence, its address and, unless its owner keeps changing it, a checksum', () => {
  assert.equal(new Set(sources.map(({ id }) => id)).size, sources.length);
  for (const { id, name, licence, licenceUrl, url, from, date, sha256, version = '' } of sources) {
    assert.ok(name && licence && date && [licenceUrl, url, from].every((address) => address.startsWith('https://')), id);
    if (sha256) assert.match(sha256, /^[0-9a-f]{64}$/, id);
    else assert.match(version, /no checksum/, id);
  }
});

test('places: names without the marks of footnotes', () => {
  assert.equal(cleanName('City of Lucenaa/'), 'City of Lucena');
  assert.equal(cleanName('Fuentes*'), 'Fuentes');
  assert.equal(cleanName(' Bangued '), 'Bangued');
  assert.equal(cleanName('Simuay/Seashore'), 'Simuay/Seashore');
});

test('places: other names people type', () => {
  assert.deepEqual(otherNames('1230800000', 'City of General Santos', 'Dadiangas'), ['General Santos City', 'City of Gen. Santos', 'Gen. Santos City', 'Dadiangas', 'GenSan']);
  assert.deepEqual(otherNames('0401028000', 'City of Sto. Tomas'), ['Sto. Tomas City', 'City of Santo Tomas', 'Santo Tomas City']);
  assert.deepEqual(otherNames('0304917000', 'Science City of Muñoz'), ['Muñoz City']);
  assert.deepEqual(otherNames('0102801000', 'Adams'), []);
});

test('places: a province for cities that stand under none', () => {
  const names = new Map([['0500500000', 'Albay']]);
  assert.equal(provinceName('0500500000', names), 'Albay');
  assert.equal(provinceName('1307400000', names), 'Metro Manila');
  assert.equal(provinceName('0990100000', names), 'Basilan');
});

test('places: codes stay text, and cells with commas, quotes and line ends are read whole', () => {
  const csv = ',Code,Name,Old code,Level,Old names,Class,"Income\nclass",Urban,2024 Population,,Status\r\n'
    + ',0102801001,"Bgy. 1, ""Centro""",012801001,Bgy,Old,,,R,"1816",,Pob.\n,,,,,,,,,,,\na/,A note,,,,,,,,,,\n';
  assert.deepEqual(readPlaceCodes(csv), [{ code: '0102801001', name: 'Bgy. 1, "Centro"', level: 'Bgy', old: 'Old', people: 1816 }]);
});

test('places: rounding keeps neighbours together and drops what becomes nothing', () => {
  const near = [[[121.123456, 14.1], [121.2, 14.1], [121.2, 14.2], [121.123456, 14.1]]];
  const speck = [[[121.5, 14.5], [121.500001, 14.5], [121.500001, 14.500001], [121.5, 14.5]]];
  assert.deepEqual(roundShape({ type: 'MultiPolygon', coordinates: [near, speck] }), {
    type: 'Polygon', coordinates: [[[121.12346, 14.1], [121.2, 14.1], [121.2, 14.2], [121.12346, 14.1]]],
  });
  assert.deepEqual(boxOf({ features: [{ geometry: { type: 'Polygon', coordinates: near } }] }), [121.123, 14.1, 121.2, 14.2]);
});

test('places: the build fails when a shape is lost, doubled or changed too much', () => {
  const good = { code: '0500506012', known: true, area: 1000, change: 0.01, centered: true };
  checkShapes([good], 1);
  assert.throws(() => checkShapes([good], 2), /found 1 barangays, expected 2/);
  assert.throws(() => checkShapes([good, good], 2), /duplicate barangay/);
  for (const bad of [{ change: -0.051 }, { change: null, known: false }, { centered: false }]) {
    assert.throws(() => checkShapes([{ ...good, ...bad }], 1), /0500506012/, JSON.stringify(bad));
  }
});

const COUNTRIES = `# "mobile_countries" follow
mobile_countries:<
    mcc: "208"
    countryIsoCodes: "fr" # France
>
mobile_countries:<
    mcc: "310"
    countryIsoCodes: "us" # United States of America

    overrides:<
        mnc: "370"
        countryIsoCodes: "gu" # Guam
    >
>
mobile_countries:<
    mcc: "340"
    countryIsoCodes: "gp" # Default: Guadeloupe
    # Same UTC offset as "gp"
    # countryIsoCodes: "mq" # Martinique
>
mobile_countries:<
    mcc: "429"
    countryIsoCodes: "np" # Nepal
>
mobile_countries:<
    mcc: "515"
    countryIsoCodes: "ph" # Philippines
>
`;

test('companies for home internet: by the alphabet, each with a source, and never with a speed', () => {
  const { country, checked, providers } = readJson(root, 'networks/home/ph.json');
  assert.equal(country, 'ph');
  assert.match(checked, /^\d{4}-\d\d-\d\d$/);
  const names = providers.map(({ name }) => name);
  assert.deepEqual(names, names.toSorted((a, b) => a.localeCompare(b, 'en')));
  // No name stands for two things, also not for a company and a brand of a network.
  const all = [...providers, ...ph.networks.flatMap(({ brands }) => brands), ...ph.ended].flatMap(({ name, also = [] }) => [name, ...also].map((one) => one.toLowerCase()));
  assert.deepEqual(all.filter((name, i) => all.indexOf(name) !== i), []);
  for (const { name, source, ...others } of providers) {
    assert.match(source, /^https?:\/\//, name);
    assert.deepEqual(Object.keys(others).filter((key) => !['also', 'how', 'uses', 'wide', 'area', 'parts', 'towns', 'closed', 'site'].includes(key)), [], name);
  }
});

test('codes that we looked up: each stands there once, with a page that shows who has it', () => {
  const text = readFileSync(join(root, 'tools/more-codes.json'), 'utf8');
  const { checked, codes } = JSON.parse(text);
  assert.match(checked, /^\d{4}-\d\d-\d\d$/);
  assert.deepEqual([...text.matchAll(/^ {4}"([^"]+)"/gm)].map(([, code]) => code), Object.keys(codes).sort());
  for (const [code, source] of Object.entries(codes)) {
    assert.match(code, /^\d{3}-\d{2,3}$/);
    assert.match(source, /^https:\/\/(?!.*(wikipedia|mcc-mnc))/, code); // lists we may not copy from
  }
});

test('older sightings: which codes we look for', () => {
  const codes = readCodes('mccmnc_tuple: "20810"\nmccmnc_tuple: "310026"\nmccmnc_tuple: "31026"\nmccmnc_tuple: "90112"\nmccmnc_tuple: "51518"');
  const countries = readCountries(COUNTRIES);
  assert.deepEqual(countries.map(({ mcc, countries: all }) => [mcc, all]), [['208', ['fr']], ['310', ['us', 'gu']], ['340', ['gp', 'mq']], ['429', ['np']], ['515', ['ph']]]);
  const wanted = wantedNetworks([ph], codes, countries).map(({ mcc, mnc, key, tech }) => `${mcc} ${mnc} ${tech} ${key}`);
  // Sun counts as Smart, and DITO has no 2G. 310-026 and 310-26 are one number in the export. 901 is no country, and 515-18 is not in our own file.
  assert.deepEqual(wanted.sort(), [
    '208 10 2g 208-10', '208 10 4g 208-10', '310 26 2g 310-026', '310 26 4g 310-026',
    '515 2 2g globe', '515 2 4g globe', '515 3 2g smart', '515 3 4g smart', '515 5 2g smart', '515 5 4g smart', '515 66 4g dito',
  ]);
});

test('older sightings: which rows count, and where', { skip: noDuckdb }, () => {
  const feature = (west, south, size, ISO_A2_EH, SOV_A3) => ({ type: 'Feature', properties: { ISO_A2_EH, SOV_A3 }, geometry: {
    type: 'Polygon', coordinates: [[[west, south], [west + size, south], [west + size, south + size], [west, south + size], [west, south]]],
  } });
  const outlines = join(work, 'outlines.geojson');
  writeJson(outlines, { type: 'FeatureCollection', features: [
    feature(120, 14, 2, 'PH', 'PHL'), feature(-100, 40, 2, 'US', 'US1'), feature(-67, 18, 1, 'PR', 'US1'), feature(84, 28, 1, 'NP', 'NPL'),
    // Two disputed areas, each between the same two countries: one without a country code, and Crimea.
    feature(30, 10, 2, '-99', 'XXX'), feature(29, 10, 1, 'FR', 'FR1'), feature(32, 10, 1, 'GP', 'GLP'), feature(33.5, 44.5, 1, 'FR', 'FR1'), feature(33.5, 45.5, 1, 'GP', 'GLP'),
  ] });
  const np = { networks: [{ id: 'ncell', codes: ['429-02'], generations: ['2g', '3g', '4g'] }], satellite: [] };

  const row = (radio, code, lon, lat, day, { range = 100, samples = 9 } = {}) =>
    [radio, ...code.split('-').map(Number), 1, 1, '', lon, lat, range, samples, 1, 1400000000, Date.parse(day) / 1000, ''].join(',');
  const mozilla = join(work, 'export.csv');
  writeFileSync(mozilla, ['radio,mcc,net,area,cell,unit,lon,lat,range,samples,changeable,created,updated,averageSignal',
    row('LTE', '515-02', 121.05, 14.55, '2019-05-01'),
    row('LTE', '515-02', 121.05, 14.55, '2022-12-31T23:30:00Z', { range: 0, samples: 1 }), // one phone is enough, and it is still 2022
    row('LTE', '515-02', 121.05, 14.55, '2024-01-01', { range: 2001 }), // the phones were too far apart
    row('UMTS', '515-02', 121.05, 14.55, '2024-01-01'), // 3G
    row('GSM', '515-66', 121.05, 14.55, '2024-01-01'), // DITO has no 2G
    row('LTE', '515-88', 121.05, 14.55, '2024-01-01'), // no such network
    row('GSM', '515-05', 121.12, 14.55, '2016-01-01'), // Sun
    row('GSM', '515-03', 121.12, 14.55, '2015-01-01'),
    row('LTE', '515-03', -99, 41, '2023-01-01'), // a Philippine code in America
    row('LTE', '208-10', 30.5, 10.5, '2021-01-01'), // both neighbours of a disputed area
    row('LTE', '340-01', 30.5, 10.5, '2020-01-01'),
    row('LTE', '515-03', 30.5, 10.5, '2021-01-01'), // and a country far from it
    row('LTE', '208-10', 34, 44.7, '2021-01-01'), // the same in Crimea
    row('LTE', '340-01', 34, 44.7, '2020-01-01'),
    row('LTE', '515-03', 34, 44.7, '2021-01-01'),
    row('LTE', '429-02', 84.5, 28.5, '2022-01-01'),
    row('LTE', '310-260', -99, 41, '2020-01-01'),
    row('GSM', '310-260', -66.5, 18.5, '2018-01-01'), // Puerto Rico uses American codes
  ].join('\r\n'));

  const out = join(work, 'sightings.csv');
  const countries = readCountries(COUNTRIES);
  makeSightings({ mozilla, outlines, countries, wanted: wantedNetworks([np, ph], new Set(['208-10', '310-260', '340-01']), countries), out });
  const at = (lat, lon, network, years) => `${latLngToCell(lat, lon, 7)},${network},${years}`;
  const [header, ...lines] = readFileSync(out, 'utf8').trim().split('\n');
  assert.equal(header, 'cell,network,newest_4g,newest_2g');
  assert.deepEqual(lines, [
    at(14.55, 121.05, 'globe', '2022,'), at(14.55, 121.12, 'smart', ',2016'), at(28.5, 84.5, 'ncell', '2022,'),
    at(10.5, 30.5, '208-10', '2021,'), at(10.5, 30.5, '340-01', '2020,'), at(44.7, 34, '208-10', '2021,'), at(44.7, 34, '340-01', '2020,'),
    at(41, -99, '310-260', '2020,'), at(18.5, -66.5, '310-260', ',2018'),
  ].sort());
});

test('index.json: new places do not remove the answers, and it names no source that only proof/ uses', () => {
  writeIndex(work, { countries: {} });
  assert.deepEqual(readJson(work, 'index.json').results, { week: null, files: [] });
  writeJson(join(work, 'index.json'), { ...readJson(work, 'index.json'), results: { week: 2974, files: ['x'] } });
  writeIndex(work, { countries: { ph: {} } });
  const { results, countries, sources: named } = readJson(work, 'index.json');
  assert.deepEqual([results, countries], [{ week: 2974, files: ['x'] }, { ph: {} }]);
  assert.ok(named.some(({ id }) => id === 'mozilla') && !named.some(({ id }) => id.startsWith('arcep')));
});
