// Makes the downloads in build/release: one folder for each license, each with its own LICENSE and README.
//   node tools/release.js                 all of them. Run "npm run data" first: they need files in build/ that the website does not have
//   node tools/release.js reports         only the folders named here
// tools/release-check.js looks at the result, and a release that fails is deleted.

import { createHash } from 'node:crypto';
import { closeSync, existsSync, mkdirSync, openSync, readdirSync, readFileSync, rmSync, writeFileSync, writeSync } from 'node:fs';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { LEVELS } from '../core/rules.js';
import { localDate } from '../core/week.js';
import { COUNTRY } from '../site/js/country.js';
import { isFew, signalAt } from '../site/js/strength.js';
import { readLines } from './lib/duckdb.js';
import { readJson } from './lib/files.js';
import { isStarted } from './lib/main.js';
import { SPEED_MONTHS, YES_OR_NO, credit } from './lib/ookla.js';
import { root } from './lib/sources.js';
import { answerOf } from './lib/strength.js';
import { readTested, readWorld } from './lib/world.js';
import { checkRelease } from './release-check.js';
import { fivegRows, leftOutAt, networkRows, signalRows, speedRows as worldSpeedRows } from './world/tables.js';

const jsonFiles = (...path) => (existsSync(join(...path)) ? readdirSync(join(...path)).filter((name) => name.endsWith('.json')).sort() : []);

const HOW_SURE = '`hint`, `likely` or `strong`. Empty for `mixed` and `once`';
const setting = (name) => [
  [`${name}_label`, `Result for reports made ${name === 'inside' ? 'indoors' : 'outdoors'}. Empty with fewer than 5`],
  [`${name}_sure`, HOW_SURE],
  ...LEVELS.map((level) => [`${name}_${level}`, `Phones ${name === 'inside' ? 'indoors' : 'outdoors'} at the level ${level}`]),
];

const REPORTS = [
  ['area', '`h8:` and an H3 cell (resolution 8, about 0.7 km²), `h6:` and an H3 cell (resolution 6, about 36 km²), or a country and its official place code. `ph:0500506012` is a barangay. Philippine codes that end in `000` are cities and towns'],
  ['network', 'Network ID from `networks/` in the repo, such as `globe`'],
  ['label', '`good`, `weak`, `calls` (mostly calls and texts only), `none`, `mixed`, or `once` (mostly no signal, but all within two weeks, so possibly an outage)'],
  ['sure', HOW_SURE],
  ['outage', '`true` if reports of no signal were set aside because they look like a single outage'],
  ...LEVELS.map((level) => [level, `Phones at the level ${level}`]),
  ['typed', 'Number of these phones with a typed report. The others were measured by the app'],
  ['last_month', 'Month of the newest report'],
  ...setting('inside'),
  ...setting('outside'),
  ['power_stays', 'People who reported that the signal stays on during a power outage. Empty with fewer than 5 answers'],
  ['power_goes', 'People who reported that it goes off'],
  ['showed_5g', '`true` if at least 5 phones showed 5G, which does not prove a connection. Empty means not enough data, never that there is no 5G'],
];

const HEXAGON = '`h8:` and an H3 cell (resolution 8, about 0.7 km²)';
const NETWORK = 'Network ID from `networks/` in the repo, such as `globe`';
const ANSWERS = '`good` is "Good signal likely", `4g` is "4G likely", `mast` is "Tower nearby", for networks with few recorded towers';

const ESTIMATE = [
  ['area', HEXAGON],
  ['network', NETWORK],
  ['answer', ANSWERS],
];

const ESTIMATE_PLACES = [
  ['area', '`ph:` and the 10-digit PSGC code of a barangay'],
  ['network', NETWORK],
  ['answer', `Estimate for the center of the barangay. ${ANSWERS}. \`unknown\` is "Not enough data"`],
];

const SIGHTINGS = [
  ['cell', 'H3 cell, resolution 7, about 5 km²'],
  ['network', 'Network ID from `networks/` in the repo, such as `globe`, or the MCC and MNC, such as `310-260`, in countries without a file there'],
  ['newest_4g', 'Last year a phone recorded 4G here. Empty if there is no record'],
  ['newest_2g', 'The same for 2G'],
];

const TESTS = [
  ['area', '`ph:` and the 10-digit PSGC code of a barangay'],
  ['network', `${NETWORK}. \`unknown\` if the phone did not report it`],
  ['newest_month', 'Month of the newest test that showed 5G'],
];

const SPEEDS = [
  ['area', '`ph:` and the 10-digit PSGC code. Codes that end in `000` are cities and towns, all others are barangays'],
  ['internet', '`mobile` or `wifi`. Wi-Fi includes homes, offices, schools and shops'],
  ['download_mbps', 'Average download in Mbps, two significant digits'],
  ['upload_mbps', 'Average upload in Mbps, two significant digits'],
  ['delay_ms', 'Average latency in milliseconds'],
  ['tests', 'Tests in all squares of about 600 m that touch the place. A square that touches several places counts for each of them'],
  ['effective_phones', 'Effective sample size (Kish) of the average, at least 5. It can be lower than the number of devices'],
];

const PLACES = [
  ['area', '`ph:` and the 10-digit PSGC code, as in the other tables'],
  ['kind', '`town` (a city or town) or `barangay`'],
  ['name', 'Name'],
  ['town', 'Code of the city or town that a barangay belongs to'],
  ['province', 'Province'],
  ['population', 'Population of a barangay in the 2024 census'],
  ['longitude', 'Longitude of a point in the middle of the barangay'],
  ['latitude', 'Latitude of the same point'],
  ['approximate', '`true` if no exact border was published and the shape is a guess'],
];

// The towns of the world. Every table about them begins and ends in the same way.
const TOWN = [
  ['country', 'ISO 3166-1 alpha-2 code, such as `KE`. `NA` is Namibia, which R and pandas read as a missing value by default. Empty in disputed areas'],
  ['region', 'Region from GeoNames. Empty in disputed areas, in a few countries that others claim, and if GeoNames has none'],
  ['town', 'Name of the town, or part of a town, from GeoNames'],
  ['geonames_id', 'GeoNames ID. Use it to join the tables, since many towns share a name'],
];
const POSITION = [
  ['latitude', 'Latitude of the town center, from GeoNames. It is never the position of a phone, test or tower'],
  ['longitude', 'Longitude of the town center'],
  ['people', 'Population from GeoNames, sometimes of the whole district. `0` if it is not known'],
];
const SAME_ID = 'The same ID in two countries means the same name, but not always the same company';
const WORLD_NETWORK = `Network ID from \`estimate-world/networks.csv\`, such as \`safaricom\`. ${SAME_ID}`;

const WORLD_ESTIMATE = [
  ...TOWN,
  ['network', `Network ID from \`networks.csv\`, such as \`safaricom\`. ${SAME_ID}`],
  ['answer', 'Estimate for the center of the town. `good` is "Good signal likely", `4g` is "4G likely", `unknown` is "Not enough data"'],
  ...POSITION,
];

const WORLD_NETWORKS = [
  ['network', 'Network ID used in `towns.csv`'],
  ['countries', 'ISO 3166-1 alpha-2 codes of the countries where the network uses these codes'],
  ['name', 'Current name on the phone or SIM'],
  ['codes', 'MCC and MNC without leading zeros: `262-1` is 262-01. Networks that share a code both list it'],
  ['source', 'A page that shows the name, or the month in which phones reported it in RTR-Netztest'],
  ['checked', 'Date on which the source was read'],
];

const WORLD_SPEEDS = [
  ...TOWN,
  ['internet', '`mobile` or `wifi`. Wi-Fi includes homes, offices, schools and shops'],
  ['download_mbps', 'Average download in Mbps, two significant digits'],
  ['upload_mbps', 'Average upload in Mbps, two significant digits'],
  ['tests', 'Tests in the area'],
  ['effective_phones', 'Effective sample size (Kish) of the average, at least 5. Below 10, the website only shows a range'],
  ['wide_km', 'Width of the area in km. It is the smallest square of about 1 to 11 km around the town center with at least 10 devices, or else 5'],
  ...POSITION,
];

const WORLD_TESTS = [
  ...TOWN,
  ['network', `${WORLD_NETWORK}. \`unknown\` if no phone reported its network, which iPhones never do`],
  ['newest_month', 'Month of the newest test since January 2025 that showed 5G in the town or within 5 km of its center'],
  ...POSITION,
];

const GEONAMES = `Towns (names, countries, regions, positions, population): GeoNames, https://www.geonames.org/
Creative Commons Attribution 4.0 International, https://creativecommons.org/licenses/by/4.0/
Changed: limited to places with at least 1,000 people and seats of government. Countries and regions removed in disputed areas.
GeoNames has not reviewed or approved this.
`;
const list = readJson(root, 'networks/world.json');
const world = readWorld(list);
const [LOW, HIGH] = readTested(world).others;
const countryNames = ({ countries }) => Object.keys(countries).map((code) => new Intl.DisplayNames(['en'], { type: 'region' }).of(code)).sort().join(', ');
const NOT_SHOWN = `Networks aren't included in these countries because of an armed conflict or attacks on cell towers: ${countryNames(list.leftOut)}.`;

const CC0 = `CC0 1.0 Universal
https://creativecommons.org/publicdomain/zero/1.0/

To the extent possible under law, the Mobile Signal Map contributors have waived all copyright and related or neighboring
rights to this data.
`;

// One folder for each license. "tables" are its files, each with its columns and the function that gives the rows.
const FOLDERS = {
  reports: {
    tables: { 'reports.csv': [REPORTS, reportRows] },
    licence: CC0,
    about: `# Signal reports

Reports from people and phones, grouped by area and network. Every row is based on at least 5 phones.

- Areas that aren't listed have too few reports. That doesn't mean there's no signal.
- People who report aren't a random sample, so the counts aren't the share of all phones in a place.
- A phone has one vote per area and network. It also counts in the larger areas around it, so don't add up areas.
- Reports older than 26 weeks count half in the result and are deleted after 52. The counts are whole phones.

CC0 1.0, see \`LICENSE\`. Use of the data doesn't imply endorsement.
`,
  },
  estimate: {
    tables: { 'hexagons.csv': [ESTIMATE, estimateRows], 'barangays.csv': [ESTIMATE_PLACES, barangayRows] },
    licence: CC0,
    about: `# Estimated 4G signal, Philippines

4G signal by network, estimated from the distance to the nearest cell tower that volunteers' phones recorded until March 2024. These aren't measurements.

- "Good signal likely" was right in 67% (59 to 74%) of 157 places where phones measured the signal. The rate differs by network.
- \`unknown\` and missing hexagons mean there isn't enough data. They don't mean there's no signal or that it's weak.
- Don't use the table to compare networks. Row counts reflect which towers volunteers recorded.
- Newer towers are missing, and some old ones may be gone.

CC0 1.0, see \`LICENSE\`.
`,
  },
  'estimate-world': {
    tables: { 'towns.csv': [WORLD_ESTIMATE, signalRows], 'networks.csv': [WORLD_NETWORKS, networkRows] },
    licence: `Estimates and network list:

${CC0}
${YES_OR_NO}

${GEONAMES}`,
    about: `# Estimated 4G signal, towns worldwide

4G signal by network in the center of each town, estimated from the distance to the nearest cell tower that volunteers' phones recorded until March 2024. These aren't
measurements. The Philippines has its own tables in \`estimate/\`.

- Missing rows and \`unknown\` mean there isn't enough data. They don't mean there's no signal.
- "Good signal likely" was right in ${LOW} to ${HIGH} out of 10 places in most countries with enough tests. Many countries have few or no tests. The rate for each country
  is in networks/world-tested.json in the repo.
- Don't use the table to compare networks. Where two networks were measured in the same place, the one with the better label had the stronger signal only slightly
  more often than chance.
- Newer towers are missing, and some old ones may be gone.
- ${NOT_SHOWN}
- Networks aren't included where Ookla doesn't publish speed data: ${countryNames(list.untested)}.
- ${YES_OR_NO}

The estimates and the network list are CC0 1.0. The towns need the credit in \`LICENSE\`.
`,
  },
  'mozilla-2024': {
    tables: { 'older-sightings.csv': [SIGHTINGS, sightingRows] },
    licence: `Public domain
https://creativecommons.org/publicdomain/mark/1.0/

Made from the final export of the Mozilla Location Service, March 2024, which is free of known copyright.
No additional rights are claimed.
`,
    about: `# Older sightings

The last year in which volunteers of the Mozilla Location Service recorded each network in a hexagon, until March 2024.

- A row doesn't mean there's signal today, and a missing hexagon doesn't mean there's none.
- 3G isn't included. Records were removed if they match no network, are far from the countries that use the code, or could be more than 2 km off.
- DITO launched in 2021 and few volunteers used it, so it has few rows.
- ${NOT_SHOWN}
  Rows with their network codes and hexagons closest to one of their towns are left out.

Source: https://archive.org/details/MLS_Full_Cell_Export_Final
`,
  },
  '5g-tests': {
    tables: { '5g-tests.csv': [TESTS, testRows], 'world-towns.csv': [WORLD_TESTS, fivegRows] },
    licence: `Creative Commons Attribution 4.0 International
https://creativecommons.org/licenses/by/4.0/

Credit: RTR-Netztest, Austrian Regulatory Authority for Broadcasting and Telecommunications (RTR)
https://www.netztest.at/en/interface
Changed: only 5G tests. Reduced to the barangay, network and newest month in the Philippines, and elsewhere to towns within 5 km, the
network and the newest month since January 2025.
RTR has not reviewed or approved this.

world-towns.csv also contains:

${GEONAMES}`,
    about: `# 5G detected by phones

Places where a phone showed 5G during a test with RTR-Netztest, the speed test of the Austrian regulator. \`5g-tests.csv\` has the barangays of the Philippines,
\`world-towns.csv\` the towns of all other countries.

- Places and networks that aren't listed may still have 5G. The Philippines has only about a hundred such tests since 2021, and the app is rarely used in many other countries.
- Don't use row counts to compare networks or countries.
- A phone that shows 5G isn't necessarily connected to it.
- The network is \`unknown\` if no phone reported it. In \`world-towns.csv\`, that's only listed if no other network was detected.
- Countries with an armed conflict or attacks on cell towers aren't included.
- 5G locations published by Philippine networks are only on the website, because that data belongs to the networks.

Source: https://www.netztest.at/en/interface
`,
  },
  'speeds-ookla': {
    tables: { 'speeds.csv': [SPEEDS, speedRows], 'world-towns.csv': [WORLD_SPEEDS, worldSpeedRows] },
    licence: `Creative Commons Attribution-NonCommercial-ShareAlike 4.0 International
https://creativecommons.org/licenses/by-nc-sa/4.0/

Non-commercial use only. Include the credit below, state your changes, and share adaptations under the same license.

Credit: ${credit(SPEED_MONTHS)}
Source: https://github.com/teamookla/ookla-open-data
Changed: averaged by barangay, city and town in the Philippines, and elsewhere for an area around each town. Values rounded, and
removed if they come from fewer than 5 devices. Ookla has not reviewed or approved this.

Barangay borders: NAMRIA and PSA, through OCHA, CC BY 3.0 IGO (https://creativecommons.org/licenses/by/3.0/igo/).
Matched to the PSGC by James Faeldon (https://github.com/faeldon/philippines-psgc-shapefiles, MIT).

world-towns.csv also contains:

${GEONAMES}`,
    about: `# Mobile and Wi-Fi speeds

Averages of tests run with Speedtest by Ookla, ${SPEED_MONTHS}. \`speeds.csv\` has the barangays, cities and towns of the Philippines, \`world-towns.csv\`
the area around the center of each town in all other countries.

- All networks or providers are averaged together. The source doesn't identify them.
- Places that aren't listed had too few tests.
- The tests come from people who chose to run one, so they aren't a random sample.
- Don't add up \`tests\`. A square on a border counts for both barangays, and nearby towns can share the same area and have identical values.
- The areas in \`world-towns.csv\` differ in size. \`wide_km\` is about 1 in cities, and up to 11 where few people test.
- Averages with a low \`effective_phones\` change a lot. Half of the squares with 5 or 6 devices changed by a factor of 1.6 or more from one quarter to the next.
- Ookla doesn't publish data for Russia, Belarus, Iran, Cuba, Syria, North Korea and some other regions.

Non-commercial use only. Don't merge this folder into data under another license, because its license also applies to the result.
`,
  },
  boundaries: {
    tables: { 'places.csv': [PLACES, placeRows] },
    licence: `Creative Commons Attribution 3.0 IGO
https://creativecommons.org/licenses/by/3.0/igo/

Credit: NAMRIA and PSA, through OCHA (COD-AB Philippines).
Matched to the PSGC, and some shapes drawn, by James Faeldon: https://github.com/faeldon/philippines-psgc-shapefiles
Changed: shapes simplified, sub-municipalities removed, names cleaned.

James Faeldon's work is under this license:

${readFileSync(join(root, 'LICENSES/philippines-psgc-shapefiles-MIT.txt'), 'utf8')}`,
    about: `# Philippine places

Every city, town and barangay with its PSGC code, and the barangay shapes in \`barangays.geojson\` (longitude and latitude, WGS 84). The shapes are simplified for
the web and aren't suitable for determining exact borders.

Source: https://github.com/faeldon/philippines-psgc-shapefiles
`,
  },
};

const cellOf = (value) => (/[",\n]/.test(value) ? `"${String(value).replaceAll('"', '""')}"` : String(value ?? ''));

function writeTable(file, columns, rows) {
  const lines = [columns.map(([name]) => name).join(',')];
  for (const row of rows) lines.push(row.map(cellOf).join(','));
  writeFileSync(file, `${lines.join('\n')}\n`);
}

function* reportRows(data) {
  const countries = Object.keys(readJson(data, 'index.json').countries);
  const answers = [];
  for (const folder of ['results', ...countries.map((id) => join(id, 'results'))]) {
    for (const name of jsonFiles(data, folder)) {
      const { areas, pretend } = readJson(data, folder, name);
      for (const [area, networks] of Object.entries(areas)) {
        for (const [network, answer] of Object.entries(networks)) answers.push([area, network, answer, pretend]);
      }
    }
  }
  const four = ['', '', '', ''];
  answers.sort((a, b) => (`${a[0]} ${a[1]}` < `${b[0]} ${b[1]}` ? -1 : 1));
  for (const [area, network, { label, sure, outage, n, people, last, inside, outside, powercut, showed5g }, pretend] of answers) {
    const group = (part) => [part?.label, part?.sure, ...(part?.n ?? four)];
    yield [area, network, label, sure, outage, ...n, people, last, ...group(inside), ...group(outside), ...(powercut ?? ['', '']), showed5g, ...(pretend ? [pretend] : [])];
  }
}

/** The networks in the estimate: [{ id, few }]. few: the page says only that phones recorded a mast near here, and so do we. */
function estimated(data) {
  const { networks } = readJson(data, COUNTRY, 'grid.json');
  return networks.map((one) => ({ id: one.id, few: isFew(one, networks) }));
}

function* estimateRows(data, build) {
  const networks = estimated(data);
  for (const { cell, ...dbm } of readLines(join(build, COUNTRY, 'estimate.ndjson'))) {
    for (const { id, few } of networks) if (dbm[id] !== null) yield [`h8:${cell}`, id, few ? 'mast' : answerOf(dbm[id])];
  }
}

function* barangayRows(data) {
  const networks = estimated(data);
  const frame = readJson(data, COUNTRY, 'grid.json');
  const grids = networks.map(({ id }) => gunzipSync(readFileSync(join(data, COUNTRY, `grid/${id}.bin.gz`))));
  const barangays = readJson(data, COUNTRY, 'towns.json').towns.flatMap(([code]) => townFile(data, code).barangays).sort(byCode);
  for (const { code, center } of barangays) {
    const { levels } = signalAt({ frame, grids, works: null }, ...center);
    for (const [n, { id, few }] of networks.entries()) yield [`${COUNTRY}:${code}`, id, few && levels[n] ? 'mast' : ['unknown', '4g', 'good'][levels[n]]];
  }
}

/** Without the countries where we show no networks because of a war: none of their codes, and nothing inside of them, where phones also recorded codes of others. */
function* sightingRows(data, build) {
  const codes = new Set(Object.values(list.leftOut.countries).map(String));
  const isLeft = leftOutAt(data);
  for (const line of readFileSync(join(build, 'sightings.csv'), 'utf8').trim().split('\n').slice(1)) {
    const row = line.split(',');
    if (!codes.has(row[1].split('-')[0]) && !isLeft(row[0])) yield row;
  }
}

const townFile = (data, code) => readJson(data, COUNTRY, 'town', `${code}.json`);
const byCode = (a, b) => (a.code < b.code ? -1 : 1);

function* testRows(data) {
  const { towns } = readJson(data, COUNTRY, '5g/facts.json').tests;
  const barangays = Object.assign({}, ...Object.values(towns));
  for (const code of Object.keys(barangays).sort()) {
    for (const network of Object.keys(barangays[code]).sort()) yield [`${COUNTRY}:${code}`, network, barangays[code][network]];
  }
}

function* speedRows(data) {
  const speeds = [];
  for (const [set, internet] of [['mobile', 'mobile'], ['home', 'wifi']]) {
    for (const name of jsonFiles(data, 'ookla', set, COUNTRY, 'town')) {
      const { town, barangays } = readJson(data, 'ookla', set, COUNTRY, 'town', name);
      if (town) speeds.push([`${COUNTRY}:${name.slice(0, -5)}`, internet, ...town]);
      for (const [code, speed] of Object.entries(barangays)) speeds.push([`${COUNTRY}:${code}`, internet, ...speed]);
    }
  }
  yield* speeds.sort((a, b) => (`${a[0]} ${a[1]}` < `${b[0]} ${b[1]}` ? -1 : 1));
}

function* placeRows(data, build) {
  const more = readJson(build, COUNTRY, 'barangays.json');
  const { towns, provinces } = readJson(data, COUNTRY, 'towns.json');
  for (const [town, name, province] of towns) {
    yield [`${COUNTRY}:${town}`, 'town', name, '', provinces[province], '', '', '', ''];
    for (const { code, name, center } of townFile(data, town).barangays.sort(byCode)) {
      const [people, approximate] = more[code];
      yield [`${COUNTRY}:${code}`, 'barangay', name, `${COUNTRY}:${town}`, provinces[province], people, ...center, approximate];
    }
  }
}

function writeShapes(file, data) {
  const out = openSync(file, 'w');
  let before = '{"type":"FeatureCollection","features":[\n';
  for (const [code] of readJson(data, COUNTRY, 'towns.json').towns) {
    for (const { id, geometry } of townFile(data, code).shapes.features) {
      writeSync(out, before + JSON.stringify({ type: 'Feature', id, properties: { area: `${COUNTRY}:${id}` }, geometry }));
      before = ',\n';
    }
  }
  writeSync(out, '\n]}\n');
  closeSync(out);
}

const dictionary = ([table, [columns]]) => `## Columns of ${table}

| Column | Description |
| --- | --- |
${columns.map(([column, meaning]) => `| \`${column}\` | ${meaning} |`).join('\n')}
`;

function writeSums(folder) {
  const sum = (file) => createHash('sha256').update(readFileSync(join(folder, file))).digest('hex');
  const lines = readdirSync(folder).sort().map((file) => `${sum(file)}  ${file}\n`);
  writeFileSync(join(folder, 'SHA256SUMS'), lines.join(''));
}

// Only our own folders, in case somebody names a folder with other things in it.
const clear = (out, only) => only.forEach((name) => rmSync(join(out, name), { recursive: true, force: true }));

/** Writes the folders named in `only` and returns what tools/release-check.js found wrong with them. data and build are the folders with these names. */
export function makeRelease({ data, build, out, only = Object.keys(FOLDERS) }) {
  const index = readJson(data, 'index.json');
  clear(out, only);
  mkdirSync(out, { recursive: true });
  for (const name of only) {
    if (name === 'reports' && reportRows(data).next().done) continue; // nobody has reported yet
    const folder = join(out, name);
    mkdirSync(folder, { recursive: true });
    // Pretend answers keep their mark as a column of their own, which the check does not allow.
    const mark = name === 'reports' && index.results.pretend ? [['pretend']] : [];
    for (const [table, [columns, rows]] of Object.entries(FOLDERS[name].tables)) writeTable(join(folder, table), [...columns, ...mark], rows(data, build));
    if (name === 'boundaries') writeShapes(join(folder, 'barangays.geojson'), data);
    writeFileSync(join(folder, 'LICENSE'), FOLDERS[name].licence);
    writeFileSync(join(folder, 'README.md'), `${FOLDERS[name].about}
${Object.entries(FOLDERS[name].tables).map(dictionary).join('\n')}
Made on ${localDate()}${name === 'reports' ? `, method ${index.method}` : ''}. The methodology is in docs/${name === 'reports' ? 'reports' : 'method'}.md in the Mobile Signal Map repo.
Verify the files with \`shasum -a 256 -c SHA256SUMS\`.
`);
    writeSums(folder);
  }
  return checkRelease({ dir: out, data, only });
}

if (isStarted(import.meta.url)) {
  const only = process.argv.length > 2 ? process.argv.slice(2) : Object.keys(FOLDERS);
  const wrong = only.find((name) => !FOLDERS[name]);
  if (wrong) throw new Error(`Unknown download ${wrong}. Choose from ${Object.keys(FOLDERS).join(', ')}`);
  const build = join(root, 'build');
  if (only.some((name) => name !== 'reports') && !(existsSync(join(build, 'sightings.csv')) && existsSync(join(root, 'data/world/signal/index.bin.gz')))) {
    throw new Error('The downloads need files that are not in the archives. Build the data first, see docs/data.md.');
  }
  const out = join(build, 'release');
  const problems = makeRelease({ data: join(root, 'data'), build, out, only });
  if (problems.length) {
    clear(out, only);
    console.error(`No release: ${problems.length} problems found.\n${problems.slice(0, 20).join('\n')}`);
    process.exit(1);
  }
  const made = only.filter((name) => existsSync(join(out, name)));
  console.log(made.length ? `In ${out}: ${made.join(', ')}.` : 'There are no reports to release.');
}
