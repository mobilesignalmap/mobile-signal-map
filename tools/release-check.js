// Checks a release against the rules in docs/design.md. A public download can't be recalled.
//   node tools/release-check.js             all folders in build/release
//   node tools/release-check.js reports     only the folders named here
// It keeps its own list of what may be in a file. If it took the list from release.js, a mistake there would pass. The real places, the towns of the world and
// the tests on 5G come from data/, and the networks and the countries that we leave out from networks/.

import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { cellToLatLng, cellToParent, getResolution, isValidCell } from 'h3-js';
import { parseArea } from '../core/area.js';
import { MIN_PHONES } from '../core/rules.js';
import { COUNTRY } from '../site/js/country.js';
import { readJson } from './lib/files.js';
import { isInside } from './lib/land.js';
import { isStarted } from './lib/main.js';
import { ownNetworks } from './lib/networks.js';
import { root } from './lib/sources.js';
import { readPacked, squareAt } from './lib/tiles.js';
import { readTested, readWorld as readList } from './lib/world.js';
import { rowsOfCountries } from './world/countries.js';

const like = (pattern) => (x) => pattern.test(x);
const oneOf = (...list) => (x) => list.includes(x);
const orEmpty = (rule) => (x) => x === '' || rule(x);

const count = like(/^\d{1,7}$/);
const month = like(/^20\d\d-(0[1-9]|1[0-2])$/); // never a day, never a week
const year = like(/^20([01]\d|2[0-4])$/); // the old sightings end in 2024
const label = oneOf('good', 'weak', 'calls', 'none', 'mixed', 'once');
const sure = oneOf('', 'hint', 'likely', 'strong');
const place = like(new RegExp(`^${COUNTRY}:\\d{10}$`));
const town = like(new RegExp(`^${COUNTRY}:\\d{7}000$`));
const words = like(/\S/);
const degrees = like(/^\d{1,3}(\.\d+)?$/);
const code = like(/^\d{3}-\d{2,3}$/);
const mbps = like(/^\d{1,4}(\.\d+)?$/);
const countries = like(/^[A-Z]{2}( [A-Z]{2})*$/);
const position = like(/^-?\d{1,3}(\.\d{1,4})?$/);
// How every table about the towns of the world begins and ends. checkTown looks if the town is one, and if all of this is true.
const TOWN = { country: orEmpty(like(/^[A-Z]{2}$/)), region: orEmpty(words), town: words, geonames_id: like(/^\d{1,9}$/) };
const POSITION = { latitude: position, longitude: position, people: like(/^\d{1,8}$/) };
const GEONAMES = ['creativecommons.org/licenses/by/4.0', 'GeoNames'];

const setting = (name) => ({
  [`${name}_label`]: orEmpty(label), [`${name}_sure`]: sure,
  [`${name}_none`]: orEmpty(count), [`${name}_calls`]: orEmpty(count), [`${name}_weak`]: orEmpty(count), [`${name}_good`]: orEmpty(count),
});

// What may be in each folder: the tables with the columns of each and what is allowed in them, other files, and words that must stand in the licence.
// "row" looks at a whole row and gives what is wrong with it. "keys": so many columns at the beginning say what a row is about. No two rows have the same.
const CONTENTS = {
  boundaries: {
    also: ['barangays.geojson'],
    licence: ['creativecommons.org/licenses/by/3.0/igo', 'NAMRIA', 'PSA', 'OCHA', 'Copyright (c) James Faeldon'],
    tables: {
      'places.csv': {
        keys: 1,
        columns: {
          area: place, kind: oneOf('town', 'barangay'), name: words, town: orEmpty(place), province: words,
          population: orEmpty(count), longitude: orEmpty(degrees), latitude: orEmpty(degrees), approximate: oneOf('', 'true', 'false'),
        },
        row: ({ area }, { places }) => (places.has(area) ? null : 'there is no such area'),
      },
    },
  },
  estimate: {
    licence: ['creativecommons.org/publicdomain/zero/1.0'],
    tables: {
      'hexagons.csv': { keys: 2, columns: { area: like(/^h8:/), network: words, answer: oneOf('good', '4g', 'mast') }, row: checkHexagon },
      'barangays.csv': { keys: 2, columns: { area: place, network: words, answer: oneOf('good', '4g', 'mast', 'unknown') }, row: checkBarangay },
    },
  },
  'estimate-world': {
    licence: ['creativecommons.org/publicdomain/zero/1.0', 'There are no Ookla figures in this folder', ...GEONAMES],
    tables: {
      'towns.csv': { keys: 5, columns: { ...TOWN, network: words, answer: oneOf('good', '4g', 'unknown'), ...POSITION }, row: checkTownNetwork },
      'networks.csv': {
        keys: 2,
        columns: { network: like(/^[a-z0-9-]+$/), countries, name: words, codes: like(/^\d{3}-\d{1,3}( \d{3}-\d{1,3})*$/), source: words, checked: like(/^20\d\d-\d\d-\d\d$/) },
        row: ({ countries: some, codes }, { abroad }) => (some.split(' ').some((one) => abroad.left.has(one)) || codes.split(' ').some((one) => abroad.leftCodes.has(one.slice(0, 3))) ? AT_WAR : null),
      },
    },
  },
  'mozilla-2024': {
    licence: ['creativecommons.org/publicdomain/mark/1.0'],
    tables: {
      'older-sightings.csv': {
        keys: 2,
        columns: { cell: (x) => isValidCell(x) && getResolution(x) === 7, network: words, newest_4g: orEmpty(year), newest_2g: orEmpty(year) },
        row: checkSighting,
      },
    },
  },
  '5g-tests': {
    licence: ['creativecommons.org/licenses/by/4.0', 'RTR-Netztest', 'Austrian Regulatory Authority', ...GEONAMES],
    tables: {
      'world-towns.csv': {
        keys: 5,
        columns: { ...TOWN, network: words, newest_month: month, ...POSITION },
        row: (row, world) => checkTownNetwork(row, world) ?? (world.abroad.tests.has(`${row.geonames_id} ${row.network} ${row.newest_month}`) ? null : 'no phone showed that in a test'),
      },
      '5g-tests.csv': {
        keys: 2,
        columns: { area: place, network: words, newest_month: month },
        // A place from the list of a network looks just like one from a test. So every row must be one of the tests.
        row: ({ area, network, newest_month }, { tests }) => (tests.has(`${area} ${network} ${newest_month}`) ? null : 'no phone showed that in a test'),
      },
    },
  },
  'speeds-ookla': {
    licence: ['creativecommons.org/licenses/by-nc-sa/4.0', 'Speedtest® by Ookla®', 'Non-commercial use only', 'NAMRIA', 'PSA', 'OCHA', 'James Faeldon', ...GEONAMES],
    tables: {
      'world-towns.csv': {
        keys: 5,
        columns: { ...TOWN, internet: oneOf('mobile', 'wifi'), download_mbps: mbps, upload_mbps: mbps, tests: count, effective_phones: count, wide_km: like(/^\d{1,2}\.\d$/), ...POSITION },
        row: (row, world) => checkTown(row, world) ?? checkPhones(row) ?? (row.wide_km >= 0.9 && row.wide_km <= 11 ? null : `an area ${row.wide_km} km wide`),
      },
      'speeds.csv': {
        keys: 2,
        columns: {
          area: place, internet: oneOf('mobile', 'wifi'), download_mbps: mbps, upload_mbps: mbps, delay_ms: count, tests: count, effective_phones: count,
        },
        row: (row, { places }) => (places.has(row.area) ? checkPhones(row) : 'there is no such area'),
      },
    },
  },
  reports: {
    licence: ['creativecommons.org/publicdomain/zero/1.0'],
    tables: {
      'reports.csv': {
        keys: 2,
        columns: {
          area: (x) => parseArea(x) !== null, network: words, label, sure, outage: oneOf('true', 'false'),
          none: count, calls: count, weak: count, good: count, typed: count, last_month: month,
          ...setting('inside'), ...setting('outside'), power_stays: orEmpty(count), power_goes: orEmpty(count),
          showed_5g: oneOf('', 'true'), // never "no 5G", and never how many
        },
        row: checkReport,
      },
    },
  },
};

const AT_WAR = 'a network in a country where we show none because of a war';
// The masts behind these words were chosen with a yes or no from Ookla, and that has to be said.
const SAY_OOKLA = ['estimate-world/LICENSE', 'estimate-world/README.md'];

function checkPhones({ tests, effective_phones: phones }) {
  if (+phones < MIN_PHONES) return `only ${phones} phones`;
  return +tests < +phones ? 'fewer tests than phones' : null;
}

/** The town has to be one of GeoNames, with its own name and its own middle. So no position in a table can be that of a phone, and no country stands where the page
 *  says none. */
function checkTown(row, { abroad }) {
  const town = abroad.towns.get(row.geonames_id);
  if (!town) return `there is no town ${row.geonames_id}`;
  const wrong = [...Object.keys(TOWN), ...Object.keys(POSITION)].find((column) => row[column] !== town[column]);
  if (wrong) return `the ${wrong} of this town is "${town[wrong]}" and not "${row[wrong]}"`;
  return town.really === COUNTRY.toUpperCase() ? 'this country has tables of its own' : null;
}

function checkTownNetwork(row, world) {
  const { ids, left, never, towns } = world.abroad;
  const problem = checkTown(row, world);
  if (problem) return problem;
  if (!ids.has(row.network) && !(row.newest_month && row.network === 'unknown')) return `there is no network ${row.network} on our list`;
  const { really } = towns.get(row.geonames_id);
  if (!really || left.has(really)) return AT_WAR;
  return row.answer === 'good' && never.has(really) ? 'the page never says "good" in this country' : null;
}

function checkSighting({ cell, network }, { networks, abroad }) {
  if (!code(network) && !networks.some((n) => n.ids.has(network))) return `there is no network ${network}`;
  return abroad.leftCodes.has(network.split('-')[0]) || isInside(abroad.leftLand, ...squareAt(...cellToLatLng(cell), 16)) ? AT_WAR : null;
}

const isHere = (cell, network, { networks }) => networks.some(({ land, ids }) => land.has(cellToParent(cell, 4)) && ids.has(network));

function checkHexagon({ area, network, answer }, world) {
  const { type, cell } = parseArea(area) ?? {};
  if (type !== 'hex') return 'there is no such area';
  if (!isHere(cell, network, world)) return `there is no network ${network} there`;
  world.answers.set(network, (world.answers.get(network) ?? new Set()).add(answer));
  world.hexagons.set(network, (world.hexagons.get(network) ?? 0) + 1);
  return null;
}

function checkBarangay({ area, network, answer }, world) {
  if (!world.places.has(area) || town(area)) return 'there is no such barangay';
  if (!world.networks.some(({ country, ids }) => country === COUNTRY && ids.has(network))) return `there is no network ${network} there`;
  if (answer !== 'unknown') world.answers.get(network)?.add(answer);
  return null;
}

/** With records in less than a fifth of the land of the network that has the most, a network gets no word about its strength. */
function checkFew({ hexagons, answers }) {
  const most = Math.max(...hexagons.values());
  return [...answers].filter(([network, given]) => (hexagons.get(network) < most / 5 ? given.size > 1 || !given.has('mast') : given.has('mast')))
    .map(([network]) => `estimate: with ${hexagons.get(network)} hexagons against ${most}, the answers for ${network} may not be ${[...answers.get(network)].join(', ')}`);
}

function checkReport(row, world) {
  const { type, cell, country } = parseArea(row.area);
  const here = world.networks.filter((n) => (type === 'hex' ? n.land.has(cellToParent(cell, 4)) : n.country === country));
  if (!here.length || (type === 'place' && !world.places.has(row.area))) return 'there is no such area';
  if (!here.some((n) => n.ids.has(row.network))) return `there is no network ${row.network} there`;

  const phones = (...columns) => columns.reduce((all, column) => all + Number(row[column]), 0);
  const all = phones('none', 'calls', 'weak', 'good');
  if (all < MIN_PHONES) return `only ${all} phones`;
  if (phones('typed') > all) return 'more typed reports than phones';
  if (row.showed_5g && all - phones('typed') < MIN_PHONES) return `only ${all - phones('typed')} phones measured, too few for 5G`;
  if (row.label === 'none' && row.none === '0') return 'says no signal, but no phone reported that';
  for (const name of ['inside', 'outside']) {
    const some = phones(`${name}_none`, `${name}_calls`, `${name}_weak`, `${name}_good`);
    if ((some || row[`${name}_label`]) && some < MIN_PHONES) return `only ${some} phones ${name}`;
    // What is left can be worked out, so it must be nobody or enough phones too.
    if (some && some !== all && all - some < MIN_PHONES) return `only ${all - some} phones are left that are not ${name}`;
  }
  const unplaced = Math.abs(all - phones('inside_none', 'inside_calls', 'inside_weak', 'inside_good', 'outside_none', 'outside_calls', 'outside_weak', 'outside_good'));
  if (row.inside_label && row.outside_label && unplaced && unplaced < MIN_PHONES) return `only ${unplaced} phones are left that are neither inside nor outside`;
  const power = phones('power_stays', 'power_goes');
  if ((power || row.power_stays || row.power_goes) && power < MIN_PHONES) return `only ${power} answers about power cuts`;
  return null;
}

// What exists outside of the country. The third value of a region is the country of a town where the page says none, because the place is disputed. Without that too,
// we do not know if a war is fought there.
function readAbroad(data) {
  const list = readList();
  const packed = (folder) => (existsSync(join(data, folder)) ? readdirSync(join(data, folder)).filter((file) => file.endsWith('.json.gz')).map((file) => readPacked(join(data, folder, file))) : []);
  const towns = new Map();
  for (const { regions, towns: some } of packed('world/towns/near')) {
    for (const [town, n, latitude, longitude, people, id] of some) {
      const [country, region, really = country] = regions[n];
      towns.set(String(id), { country, region, town, geonames_id: String(id), latitude: String(latitude), longitude: String(longitude), people: String(people), really });
    }
  }
  const left = new Set(list.leftOut);
  return {
    towns, left, ids: new Set(list.networks.map(({ id }) => id)), leftCodes: new Set(Object.values(readJson(root, 'networks/world.json').leftOut.countries).map(String)), never: new Set(readTested(list)?.never),
    leftLand: rowsOfCountries([...towns.values()].map(({ latitude, longitude, really }) => ({ lat: Number(latitude), lon: Number(longitude), country: !really || left.has(really) ? 'left' : 'other' })), ['left']),
    tests: new Set(packed('world/5g').flatMap((file) => Object.entries(file)).flatMap(([id, networks]) => networks.map(([network, when]) => `${id} ${network} ${when}`))),
  };
}

// What exists in the country, from the data of the website. withTowns: and what exists outside of it.
function readWorld(data, withTowns) {
  const land = readJson(root, 'server/countries.json');
  const names = Object.entries(readJson(data, COUNTRY, 'names.json'));
  const facts = join(data, COUNTRY, '5g/facts.json');
  const tests = existsSync(facts) ? Object.values(readJson(facts).tests.towns).flatMap((barangays) => Object.entries(barangays)) : [];
  return {
    networks: ownNetworks().map(({ country, networks }) => ({ country, ids: new Set(networks.map(({ id }) => id)), land: new Set(land[country]?.cells) })),
    places: new Set(names.flatMap(([code, barangays]) => [code, ...barangays.map(([barangay]) => barangay)]).map((one) => `${COUNTRY}:${one}`)),
    tests: new Set(tests.flatMap(([area, networks]) => Object.entries(networks).map(([network, when]) => `${COUNTRY}:${area} ${network} ${when}`))),
    abroad: withTowns ? readAbroad(data) : null,
    hexagons: new Map(), // how many each network has in the estimate, and which answers
    answers: new Map(),
  };
}

/** Everything that is wrong with the release in the folder dir, as a list of sentences. An empty list means it may go out. only: the folders to look at. */
export function checkRelease({ dir, data, only = Object.keys(CONTENTS) }) {
  const problems = [];
  const world = readWorld(data, only.some((name) => Object.values(CONTENTS[name].tables).some(({ columns }) => columns.geonames_id || columns.cell)));
  for (const name of readdirSync(dir)) if (!CONTENTS[name]) problems.push(`${name} does not belong in a release`);

  for (const name of only) {
    const { tables, also = [], licence } = CONTENTS[name];
    if (!existsSync(join(dir, name))) {
      if (name !== 'reports') problems.push(`${name} is missing`); // there may be none yet
      continue;
    }
    const wanted = [...Object.keys(tables), ...also, 'LICENSE', 'README.md'].sort();
    const found = readdirSync(join(dir, name)).filter((file) => file !== 'SHA256SUMS').sort();
    for (const file of found) if (!wanted.includes(file)) problems.push(`${name}/${file} does not belong in a release`);
    const missing = wanted.filter((file) => !found.includes(file));
    if (missing.length) {
      problems.push(`${name} has no ${missing.join(' and no ')}`);
      continue;
    }
    const text = (file) => readFileSync(join(dir, name, file), 'utf8');
    for (const part of licence) if (!text('LICENSE').includes(part)) problems.push(`${name}/LICENSE does not say ${part}`);
    const sums = found.map((file) => `${createHash('sha256').update(readFileSync(join(dir, name, file))).digest('hex')}  ${file}\n`).join('');
    if (!existsSync(join(dir, name, 'SHA256SUMS')) || text('SHA256SUMS') !== sums) problems.push(`${name}/SHA256SUMS does not match the files`);
    for (const file of found) if (name !== 'speeds-ookla' && !SAY_OOKLA.includes(`${name}/${file}`) && /\bookla\b|speedtest/i.test(text(file))) problems.push(`${name}/${file} has something of Ookla in it`);
    for (const [table, contents] of Object.entries(tables)) checkTable(`${name}/${table}`, text(table), contents);
  }
  if (world.hexagons.size) problems.push(...checkFew(world));
  return problems;

  function checkTable(file, text, { keys, columns, row: checkRow }) {
    const rows = readCsv(text);
    const header = rows.next().value ?? [];
    const extra = header.filter((column) => !Object.hasOwn(columns, column));
    const missing = Object.keys(columns).filter((column) => !header.includes(column));
    problems.push(...extra.map((column) => `${file} has a column "${column}", which does not belong there`));
    problems.push(...missing.map((column) => `${file} has no column "${column}"`));
    if (extra.length || missing.length) return;

    let line = 1;
    let before = '';
    for (const values of rows) {
      line++;
      const row = Object.fromEntries(header.map((column, i) => [column, values[i] ?? '']));
      const bad = header.find((column) => !columns[column](row[column]));
      const key = values.slice(0, keys).join(' ');
      let problem = null;
      if (values.length !== header.length) problem = `has ${values.length} values`;
      else if (values.some((value) => /[0-9a-f]{32}/i.test(value))) problem = 'has something that looks like a token';
      else if (bad) problem = `${bad} is "${row[bad]}"`;
      else if (key <= before) problem = 'is there twice, or not in alphabetical order';
      else problem = checkRow(row, world);
      if (problem) problems.push(`${file} line ${line}: ${problem}`);
      before = key;
    }
    if (line === 1) problems.push(`${file} is empty`);
  }
}

// One row at a time, because the older sightings are long. Quotes hold commas, line ends and doubled quotes.
function* readCsv(text) {
  let row = [];
  for (const [, quoted, plain, end] of text.matchAll(/(?:"((?:[^"]|"")*)"|([^",\n]*))(,|\n|$)/g)) {
    row.push(quoted?.replaceAll('""', '"') ?? plain);
    if (end === ',') continue;
    if (row.join('')) yield row;
    row = [];
  }
}

if (isStarted(import.meta.url)) {
  const only = process.argv.length > 2 ? process.argv.slice(2) : undefined;
  const problems = checkRelease({ dir: join(root, 'build/release'), data: join(root, 'data'), only });
  console.log(problems.length ? `${problems.length} problems found:\n${problems.slice(0, 20).join('\n')}` : 'No problems found.');
  process.exitCode = problems.length ? 1 : 0;
}
