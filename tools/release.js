// Makes the downloads in build/release: one folder for each licence, each with its own LICENSE and README.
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
  [`${name}_label`, `The answer from reports made ${name}. Empty with fewer than 5`],
  [`${name}_sure`, HOW_SURE],
  ...LEVELS.map((level) => [`${name}_${level}`, `Phones ${name} at the level ${level}`]),
];

const REPORTS = [
  ['area', '`h8:` and a small hexagon (H3, about 0.7 km2), `h6:` and a big one (about 36 km2), or a country and its official place code. `ph:0500506012` is a barangay. A Philippine code that ends in `000` is a city or town'],
  ['network', 'The id in our `networks/` folder, such as `globe`'],
  ['label', '`good`, `weak`, `calls` (most phones had no working internet: calls and texts at most), `none`, `mixed`, or `once` (most phones had no signal, all within two weeks, so it may have been an outage)'],
  ['sure', HOW_SURE],
  ['outage', '`true` when reports of no signal were set aside because they look like one outage'],
  ...LEVELS.map((level) => [level, `Phones at the level ${level}`]),
  ['typed', 'How many of these phones were typed in by a person. The others were measured by the app'],
  ['last_month', 'Month of the newest report'],
  ...setting('inside'),
  ...setting('outside'),
  ['power_stays', 'People who say the signal stays when the power is out. Empty with fewer than 5 answers'],
  ['power_goes', 'People who say it goes'],
  ['showed_5g', '`true` when at least 5 phones showed 5G there. That does not prove that they were connected to it. Empty means that we do not know. It never means that there is no 5G'],
];

const HEXAGON = '`h8:` and a small hexagon (H3, resolution 8, about 0.7 km2), as in `reports/`';
const NETWORK = 'The id in our `networks/` folder, such as `globe`';
const ANSWERS = '`good` is "Good signal likely", `4g` is "4G likely". `mast` is all we say for a network with few records: phones recorded a mast near here';

const ESTIMATE = [
  ['area', HEXAGON],
  ['network', NETWORK],
  ['answer', ANSWERS],
];

const ESTIMATE_PLACES = [
  ['area', '`ph:` and the 10-digit PSGC code of a barangay'],
  ['network', NETWORK],
  ['answer', `What the website says for the middle of the barangay. ${ANSWERS}. \`unknown\` means that there are not enough records`],
];

const SIGHTINGS = [
  ['cell', 'H3 hexagon, resolution 7, about 5 km2'],
  ['network', 'The id in our `networks/` folder, such as `globe`. In a country that has no file there yet, the mobile code, such as `310-260`'],
  ['newest_4g', 'The last year a phone picked up 4G here. Empty when there is no record'],
  ['newest_2g', 'The same for 2G'],
];

const TESTS = [
  ['area', '`ph:` and the 10-digit PSGC code of a barangay'],
  ['network', `${NETWORK}. \`unknown\` when the phone did not tell it`],
  ['newest_month', 'The month of the newest test in which a phone showed 5G there'],
];

const SPEEDS = [
  ['area', '`ph:` and the 10-digit PSGC code. A code that ends in `000` is a city or town, any other a barangay'],
  ['internet', '`mobile` is mobile internet. `wifi` is Wi-Fi at home, at work, in shops and elsewhere'],
  ['download_mbps', 'Average download in Mbps, with two figures'],
  ['upload_mbps', 'Average upload in Mbps, with two figures'],
  ['delay_ms', 'Average delay in milliseconds'],
  ['tests', 'Tests in all squares of 600 m that touch the place. A square that touches several places counts in each'],
  ['effective_phones', 'How steady the average is: as steady as one of this many phones that all count the same. It is not a count of phones or people. Never below 5'],
];

const PLACES = [
  ['area', 'The code used in `reports/`. Without `ph:` it is the 10-digit PSGC code'],
  ['kind', '`town` (a city or town) or `barangay`'],
  ['name', 'Name'],
  ['town', 'Code of the city or town a barangay is in'],
  ['province', 'Province'],
  ['population', 'People in the 2024 census, for a barangay'],
  ['longitude', 'A point in the middle of the barangay'],
  ['latitude', 'The same'],
  ['approximate', '`true` when no exact boundary was published, so the shape is a guess'],
];

// The towns of the world. Every table about them begins and ends in the same way.
const TOWN = [
  ['country', 'The country in two letters (ISO 3166-1), such as `KE` for Kenya. `NA` is Namibia and not a missing value: R and pandas read it wrong if you do not tell them. Empty at disputed places'],
  ['region', 'The region, as GeoNames has it. Empty at disputed places, in a few countries that others claim, and where GeoNames has none'],
  ['town', 'The name of the town or of a part of a town, as GeoNames has it'],
  ['geonames_id', 'The number of the town at GeoNames. Use it to join the tables: many towns have the same name'],
];
const POSITION = [
  ['latitude', 'The middle of the town, from GeoNames. It is never the place of a phone, a test or a mast'],
  ['longitude', 'The same'],
  ['people', 'How many live there, from GeoNames. `0` means that GeoNames does not know'],
];
const WORLD_NETWORK = 'The id in `networks.csv` of the folder `estimate-world/`, such as `safaricom`. The same id in two countries is the same name, not always the same company';

const WORLD_ESTIMATE = [
  ...TOWN,
  ['network', 'The id in `networks.csv`, such as `safaricom`. The same id in two countries is the same name, not always the same company'],
  ['answer', '`good` is "Good signal likely", `4g` is "4G likely". `unknown` means that phones recorded this network around here, but not enough to say something about the middle of the town. It does not mean that there is no signal'],
  ...POSITION,
];

const WORLD_NETWORKS = [
  ['network', 'The id in `towns.csv`: the name in simple letters'],
  ['countries', 'Where the network uses these codes, in two letters'],
  ['name', 'The name on the phone or the SIM today'],
  ['codes', 'Mobile country code and network code, without zeros in front: `262-1` is 262-01. A code can stand at two networks when they share it'],
  ['source', 'A page that shows the name, or the month in which phones showed it in RTR-Netztest'],
  ['checked', 'The day on which that page was read'],
];

const WORLD_SPEEDS = [
  ...TOWN,
  ['internet', '`mobile` is mobile internet. `wifi` is Wi-Fi at home, at work, in shops and elsewhere'],
  ['download_mbps', 'Average download in Mbps, with two figures'],
  ['upload_mbps', 'Average upload in Mbps, with two figures'],
  ['tests', 'Tests in the area'],
  ['effective_phones', 'How steady the average is, as in `speeds.csv`. Never below 5. Below 10 the website shows only a rough range'],
  ['wide_km', 'How wide the area is, in km. It is the smallest square of about 1 to 11 km that has the middle of the town in it and tests from 10 phones, or else from 5'],
  ...POSITION,
];

const WORLD_TESTS = [
  ...TOWN,
  ['network', `${WORLD_NETWORK}. \`unknown\` when no phone told its network. iPhones never do`],
  ['newest_month', 'The month of the newest test, since January 2025, in which a phone showed 5G in the town or up to 5 km from its middle'],
  ...POSITION,
];

const GEONAMES = `Names, countries, regions, positions and people of the towns: GeoNames, https://www.geonames.org/
Creative Commons Attribution 4.0 International, https://creativecommons.org/licenses/by/4.0/
Our changes: only places with 1,000 people or more and seats of government, and no country and region at disputed places.
GeoNames did not check or approve this.
`;
const list = readJson(root, 'networks/world.json');
const world = readWorld(list);
const [LOW, HIGH] = readTested(world).others;
const countryNames = ({ countries }) => Object.keys(countries).map((code) => new Intl.DisplayNames(['en'], { type: 'region' }).of(code)).sort().join(', ');
const NOT_SHOWN = `**No networks in countries where a war is fought or masts are targets**: ${countryNames(list.leftOut)}.
  That is our own judgement, and it says nothing about the signal there.`;

const CC0 = `CC0 1.0 Universal
https://creativecommons.org/publicdomain/zero/1.0/

To the extent possible under law, the Mobile Signal Map contributors have waived all copyright and related or neighboring
rights to this data.
`;

// One folder for each licence. "tables" are its files, each with its columns and the function that gives the rows.
const FOLDERS = {
  reports: {
    tables: { 'reports.csv': [REPORTS, reportRows] },
    licence: CC0,
    about: `# Which network works where

What people and phones reported, grouped by area and network. Every row stands for at least 5 different phones.

- An area that is not here has too few reports. That does not mean it has no signal.
- The people who report are not a random sample, so do not read the counts as a share of all phones in a place.
- One phone has one voice per area and network. It also counts in the bigger areas around it, so never add up areas.
- Reports older than 26 weeks count half in the answer, and are deleted after 52. The counts here are whole phones.
- Do not call a network good or bad from a few rows. Say what the rows say: "9 of 12 phones", with the month.

You may use this for anything. If you name Mobile Signal Map as the source, more people will find it and report. Using the data
does not mean that we endorse you.
`,
  },
  estimate: {
    tables: { 'hexagons.csv': [ESTIMATE, estimateRows], 'barangays.csv': [ESTIMATE_PLACES, barangayRows] },
    licence: CC0,
    about: `# Estimated 4G signal

What the map says about the 4G signal of each network. It is not a measurement: we worked it out from the masts that
volunteers' phones recorded until March 2024.

- **"Good signal likely" was right in about 2 of 3 places** in the Philippines where phones had measured: 67%, and with so
  few places it can be 59 to 74%. It was not the same for each network. docs/method.md has the whole test.
- \`unknown\`, and a hexagon that is not in the table, mean that there are not enough records. That does not mean that there
  is no signal, or that it is weak.
- So never count rows to compare networks. That shows whose masts the volunteers recorded, not who has more signal.
- The records end in March 2024. New masts are missing, and some old ones may be gone.

You may use this for anything.
`,
  },
  'estimate-world': {
    tables: { 'towns.csv': [WORLD_ESTIMATE, signalRows], 'networks.csv': [WORLD_NETWORKS, networkRows] },
    licence: `The words about the networks, and the list of the networks:

${CC0}
${YES_OR_NO}

The towns:

${GEONAMES}`,
    about: `# Estimated 4G signal in the towns of the world

What the map says about the 4G signal of each network in the middle of a town, in all countries but the Philippines, which has tables of its own. It
is not a measurement: we worked it out from the masts that volunteers' phones recorded until March 2024.

- **A row that is missing does not mean that there is no signal.** It means that phones recorded too little there, that the network is younger than
  the records or not on our list, or that we leave the country out (see below). \`unknown\` does not mean it either.
- **This cannot compare networks.** Never count rows, and do not call the network with \`good\` the better one: where phones tested two networks in one
  place, our better word belonged to the stronger one only a little more often than when you toss a coin. The table shows whose masts the volunteers recorded.
- **"Good signal likely" was right in ${LOW} to ${HIGH} of 10 places** in most countries where enough phones tested. In many countries nobody has tested it.
  networks/world-tested.json in the Mobile Signal Map repository has the number of each country.
- ${NOT_SHOWN}
- **No networks in countries from which Ookla gives out no speed tests**: ${countryNames(list.untested)}. That is our own choice too, and it says nothing about
  the signal there either.
- ${YES_OR_NO}
- The records end in March 2024. New masts are missing, and some old ones may be gone.

You may use the estimate and the list of networks for anything. The towns need the credit in \`LICENSE\`.
`,
  },
  'mozilla-2024': {
    tables: { 'older-sightings.csv': [SIGHTINGS, sightingRows] },
    licence: `Public domain
https://creativecommons.org/publicdomain/mark/1.0/

Made from the final export of the Mozilla Location Service, March 2024, which is free of known copyright.
We add no rights of our own.
`,
    about: `# Older sightings

Volunteers of the Mozilla Location Service recorded which antennas their phones picked up. This table keeps the newest
year for each hexagon and network.

- ${NOT_SHOWN}
  So there is no row with a code of one of them, and none in a hexagon whose nearest town lies in one of them.
- A row says that a phone picked up this network near here in that year. It does not say that there is signal today.
- A hexagon that is not here has no record. Perhaps no volunteer passed by. It does not mean that there is no signal.
- We left out 3G, because it is being switched off, and records that fit no network, are far from any country that uses
  their code, or could be more than 2 km off. The records end in March 2024.
- DITO opened to customers in 2021 and few volunteers had it, so its short list says little about its signal.

Source: https://archive.org/details/MLS_Full_Cell_Export_Final
`,
  },
  '5g-tests': {
    tables: { '5g-tests.csv': [TESTS, testRows], 'world-towns.csv': [WORLD_TESTS, fivegRows] },
    licence: `Creative Commons Attribution 4.0 International
https://creativecommons.org/licenses/by/4.0/

Credit: RTR-Netztest, Austrian Regulatory Authority for Broadcasting and Telecommunications (RTR)
https://www.netztest.at/en/interface
Our changes: only tests on 5G. In the Philippines of each only the barangay, the network and the newest month. Elsewhere only the
towns within 5 km, the network and the newest month since January 2025.
RTR did not check or approve this.

world-towns.csv also has something of others:

${GEONAMES}`,
    about: `# Where phones showed 5G

People ran RTR-Netztest, the speed test of Austria's regulator, and their phone showed 5G.

\`5g-tests.csv\` has the barangays of the Philippines, and \`world-towns.csv\` the towns of all other countries.

- **A place or a network that is not here may well have 5G.** In the Philippines there are only about a hundred such tests since 2021, and in many
  countries hardly anybody uses this app. So never count rows to compare networks or countries.
- A row does not say how many tests there were. A phone that shows 5G need not be connected to it.
- No test on DITO says nothing about the 5G of DITO.
- \`unknown\` in place of a network means that no phone told it. In \`world-towns.csv\` it stands only where no other network does.
- Nothing from countries where a war is fought or masts are targets. That says nothing about 5G there.
- What Philippine networks say about their own 5G is on the website, with links. It is not in here, because it is not ours to give away.

Source: https://www.netztest.at/en/interface
`,
  },
  'speeds-ookla': {
    tables: { 'speeds.csv': [SPEEDS, speedRows], 'world-towns.csv': [WORLD_SPEEDS, worldSpeedRows] },
    licence: `Creative Commons Attribution-NonCommercial-ShareAlike 4.0 International
https://creativecommons.org/licenses/by-nc-sa/4.0/

You may use and change it if you give the credit below and say what you changed, do not use it to make money, and use the
same licence for what you make from it, if you share it.

Credit: ${credit(SPEED_MONTHS)}
Source: https://github.com/teamookla/ookla-open-data
Our changes: averages of the squares in the Philippines for barangays, cities and towns, and elsewhere for an area around each town,
rounded, and nothing that comes from fewer than 5 phones. Ookla did not check or approve this.

The borders of the barangays come from NAMRIA and PSA, through OCHA, under CC BY 3.0 IGO
(https://creativecommons.org/licenses/by/3.0/igo/), matched to the official codes by James Faeldon
(https://github.com/faeldon/philippines-psgc-shapefiles, MIT).

The towns in world-towns.csv:
${GEONAMES}`,
    about: `# Measured speeds

Averages of the speed tests that people ran with Speedtest by Ookla from ${SPEED_MONTHS}: in \`speeds.csv\` for each barangay, city and
town of the Philippines, and in \`world-towns.csv\` for the area around the middle of each town in all other countries.

- **All networks and all companies together.** Nothing in the data says which one it was, so it can never say which is faster.
- A place that is not here had too few tests. That does not mean that the internet is slow, or that there is none.
- People choose when and where they test, so this is not what every phone there gets.
- Never add up \`tests\`: a square on a border counts on both sides, and towns near each other can have the same area. Then all their numbers are the same.
- **Two rows of \`world-towns.csv\` can be about areas of different sizes**: \`wide_km\` is about 1 in a city, and up to 11 where few people test. It is the area
  around the middle of the town, and not the whole town.
- There is nothing from Russia, Belarus, Iran, Cuba, Syria, North Korea and some other regions, because Ookla gives out no tests from there any more, or never did.
- With a small \`effective_phones\` the number moves a lot. From one quarter to the next, half of the squares with 5 or 6 phones
  changed by 1.6 times or more.

**Do not use this folder to make money, and keep it apart from the others:** its licence reaches over to what it is mixed with.
`,
  },
  boundaries: {
    tables: { 'places.csv': [PLACES, placeRows] },
    licence: `Creative Commons Attribution 3.0 IGO
https://creativecommons.org/licenses/by/3.0/igo/

Credit: NAMRIA and PSA, through OCHA (COD-AB Philippines).
Matched to the PSGC, and some shapes drawn, by James Faeldon: https://github.com/faeldon/philippines-psgc-shapefiles
Our changes: shapes simplified, sub-municipalities left out, names cleaned.

What James Faeldon added is under this licence:

${readFileSync(join(root, 'LICENSES/philippines-psgc-shapefiles-MIT.txt'), 'utf8')}`,
    about: `# Philippine places

Every city, town and barangay with its official code, and the shapes of the barangays in \`barangays.geojson\`
(longitude and latitude, WGS 84). The shapes are simplified for the web. Do not use them to settle where a border is.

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

| Column | What it means |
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
Made on ${localDate()}${name === 'reports' ? `, with method ${index.method}` : ''}. How it works: docs/method.md in the Mobile Signal Map repository.
To see if your copy is complete: \`shasum -a 256 -c SHA256SUMS\`.
`);
    writeSums(folder);
  }
  return checkRelease({ dir: out, data, only });
}

if (isStarted(import.meta.url)) {
  const only = process.argv.length > 2 ? process.argv.slice(2) : Object.keys(FOLDERS);
  const wrong = only.find((name) => !FOLDERS[name]);
  if (wrong) throw new Error(`There is no download called ${wrong}, only ${Object.keys(FOLDERS).join(', ')}`);
  const build = join(root, 'build');
  if (only.some((name) => name !== 'reports') && !(existsSync(join(build, 'sightings.csv')) && existsSync(join(root, 'data/world/signal/index.bin.gz')))) {
    throw new Error('The downloads need the data of the world, and files that are not in the ready-made data. Make the data first, as docs/data.md says.');
  }
  const out = join(build, 'release');
  const problems = makeRelease({ data: join(root, 'data'), build, out, only });
  if (problems.length) {
    clear(out, only);
    console.error(`No release: ${problems.length} problems.\n${problems.slice(0, 20).join('\n')}`);
    process.exit(1);
  }
  const made = only.filter((name) => existsSync(join(out, name)));
  console.log(made.length ? `In ${out}: ${made.join(', ')}.` : 'There are no reports yet, so there is nothing to release.');
}
