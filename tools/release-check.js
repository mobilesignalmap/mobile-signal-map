// Checks a release against the rules in docs/design.md. A public download can't be recalled.
//   node tools/release-check.js             all folders in build/release
//   node tools/release-check.js reports     only the given folders
// It has its own list of allowed columns and values, because with the list from release.js a mistake there would pass. Valid places, towns
// and 5G tests are read from data/, and valid networks and the countries to leave out from networks/.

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
const month = like(/^20\d\d-(0[1-9]|1[0-2])$/); // never a day or a week
const year = like(/^20([01]\d|2[0-4])$/); // the older sightings end in 2024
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
// First and last columns of every table with towns outside the Philippines. checkTown compares them with the towns in data/.
const TOWN = { country: orEmpty(like(/^[A-Z]{2}$/)), region: orEmpty(words), town: words, geonames_id: like(/^\d{1,9}$/) };
const POSITION = { latitude: position, longitude: position, people: like(/^\d{1,8}$/) };
const GEONAMES = ['creativecommons.org/licenses/by/4.0', 'GeoNames'];

const setting = (name) => ({
  [`${name}_label`]: orEmpty(label), [`${name}_sure`]: sure,
  [`${name}_none`]: orEmpty(count), [`${name}_calls`]: orEmpty(count), [`${name}_weak`]: orEmpty(count), [`${name}_good`]: orEmpty(count),
});

// Allowed contents of each folder. tables: files with their columns and the allowed values. also: other files. licence: texts that must be in
// LICENSE. keys: the number of columns at the start that identify a row and must be unique. row: checks a whole row and returns the problem.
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
        // Places from a network's list look the same as places from tests, so every row has to match a test.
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
          showed_5g: oneOf('', 'true'), // never "no 5G" or a count
        },
        row: checkReport,
      },
    },
  },
};

const AT_WAR = 'a network in a country where networks are not shown';
// These files have to mention that towers were selected with a yes or no from Ookla.
const SAY_OOKLA = ['estimate-world/LICENSE', 'estimate-world/README.md'];

function checkPhones({ tests, effective_phones: phones }) {
  if (+phones < MIN_PHONES) return `only ${phones} phones`;
  return +tests < +phones ? 'fewer tests than phones' : null;
}

/** The town has to be in data/ with the same name, country and position. This keeps the positions of phones out of the tables, and countries
 *  out of rows where the page doesn't show one. */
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
  if (!ids.has(row.network) && !(row.newest_month && row.network === 'unknown')) return `there is no network ${row.network} on the list`;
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

/** A network with estimates for less than a fifth of the hexagons of the widest one may only have the value `mast`. */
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
    // The remaining count can be calculated, so it must be zero or enough phones too.
    if (some && some !== all && all - some < MIN_PHONES) return `only ${all - some} phones are left that are not ${name}`;
  }
  const unplaced = Math.abs(all - phones('inside_none', 'inside_calls', 'inside_weak', 'inside_good', 'outside_none', 'outside_calls', 'outside_weak', 'outside_good'));
  if (row.inside_label && row.outside_label && unplaced && unplaced < MIN_PHONES) return `only ${unplaced} phones are left that are neither inside nor outside`;
  const power = phones('power_stays', 'power_goes');
  if ((power || row.power_stays || row.power_goes) && power < MIN_PHONES) return `only ${power} answers about power cuts`;
  return null;
}

// The valid towns, networks and tests outside the Philippines. In disputed areas, a region has the country as a third value, which the page
// doesn't show. Towns without any country are treated like those in the countries to leave out.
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

// The valid places, networks and tests in the Philippines, from the website's data. withTowns: also those outside.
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
    hexagons: new Map(), // network -> number of its hexagons in the estimate
    answers: new Map(), // network -> set of its answers
  };
}

/** Checks the release in the folder `dir` and returns a list of problems. It can be published if the list is empty. only: the folders to check. */
export function checkRelease({ dir, data, only = Object.keys(CONTENTS) }) {
  const problems = [];
  const world = readWorld(data, only.some((name) => Object.values(CONTENTS[name].tables).some(({ columns }) => columns.geonames_id || columns.cell)));
  for (const name of readdirSync(dir)) if (!CONTENTS[name]) problems.push(`${name} does not belong in a release`);

  for (const name of only) {
    const { tables, also = [], licence } = CONTENTS[name];
    if (!existsSync(join(dir, name))) {
      if (name !== 'reports') problems.push(`${name} is missing`); // there may be no reports yet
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
      else if (key <= before) problem = 'is duplicated, or not in alphabetical order';
      else problem = checkRow(row, world);
      if (problem) problems.push(`${file} line ${line}: ${problem}`);
      before = key;
    }
    if (line === 1) problems.push(`${file} is empty`);
  }
}

// Yields one row at a time, because the older sightings are a large file. Quoted values can contain commas, line breaks and doubled quotes.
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
