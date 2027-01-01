// Estimates the 4G signal outside the Philippines, for the networks in networks/world.json. Writes data/world/signal/.
//   node tools/world/signal.js
//
//   16/<8 digits>          all networks of an area, for the zoomed-in map and the place panel
//   14/<5 digits>/<id>     one network, for the zoomed-out map
//   here/<4 digits>        the networks shown around each square of about 10 km, for the buttons and the panel
//
// The formats are described in docs/design.md. index.js writes the list of all files.
//
// Phones recorded some networks far less than others, and those would look like they have no signal. So a tower only counts if, in its
// hexagon of about 250 km2 and the six around it, at least MASTS towers of the network were recorded, and the network's estimates cover at
// least SHARE of the area of the widest network. MASTS is small because all networks have few recorded towers in rural areas, where the
// labels were right nearly as often as elsewhere (see proof/world.js). Outside its home countries, a network needs MASTS_ABROAD. A few
// towers there are usually from across a nearby border, like those of China Mobile in Hong Kong, and would only add names that people there
// don't need.
//
// The map is only drawn from these towers, and everything else is read from the map, so the buttons, the map and the panel always agree.

import { mkdirSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { cellToLatLng, latLngToCell } from 'h3-js';
import { quote, runSql } from '../lib/duckdb.js';
import { readJson, writeJson } from '../lib/files.js';
import { codeOf } from '../lib/land.js';
import { isStarted } from '../lib/main.js';
import { around } from '../lib/near.js';
import { sideBySide } from '../lib/parts.js';
import { root, sourceFile } from '../lib/sources.js';
import { sizes, tileName, writeTile } from '../lib/tiles.js';
import { readTested, readWorld } from '../lib/world.js';
import { rowsOfCountries } from './countries.js';
import { readTowns } from './geonames.js';
import { COUNT, FAR, SQUARE, TILE } from './grid.js';
import { REGION, readRecords } from './records.js';

export const MASTS = 3;
export const MASTS_ABROAD = 10;
export const SHARE = 1 / 5;
const SQUARES = TILE / SQUARE; // squares of about 10 km on each side of a file
const ALL = COUNT * SQUARES; // and around the world
const HERE = { figures: 4, width: 256 };
/** Values in here/ where no network is shown. */
export const NOTHING = 0; // no 4G antenna was recorded in this square or one that touches it
export const TOO_FEW = 65534; // there were some, but no network on the list has enough
export const LEFT_OUT = 65535; // a country in leftOut

const BUILD = join(root, 'build/world');
/** The towers that count, for proof/: network, lat, lon, samples, spread, year. */
export const mastsFile = join(BUILD, 'masts.parquet');
/** The networks on the map, for index.js: [{ id, name, old }]. */
export const networksFile = join(BUILD, 'networks.json');

/** Returns (hexagon) => the countries of its towns, or if it has none, the country of the town nearest to its center. */
export function countriesIn(towns) {
  const found = new Map();
  for (const { lat, lon, country } of towns) { const cell = latLngToCell(lat, lon, REGION); (found.get(cell) ?? found.set(cell, new Set()).get(cell)).add(country); }
  const finders = [50, 500].map((km) => around(towns, km)); // the first one is much faster
  return (cell) => {
    if (!found.has(cell)) {
      const near = finders.values().map((find) => find(...cellToLatLng(cell))).find((some) => some.length);
      found.set(cell, new Set(near ? [near.reduce((a, b) => (b.km < a.km ? b : a)).country] : []));
    }
    return found.get(cell);
  };
}

/** The hexagons in which the towers of each network count. measured: the results of measureNetwork, one per network. isHome(index of the
 *  network, hexagon): whether one of its countries is there. */
export function whereShown(measured, isHome) {
  const widest = new Map();
  for (const rows of measured) for (const [cell, , area] of rows) widest.set(cell, Math.max(widest.get(cell) ?? 0, area));
  const enough = (i, cell, masts) => masts >= MASTS_ABROAD || (masts >= MASTS && isHome(i, cell));
  return measured.map((rows, i) => rows.filter(([cell, masts, area]) => area > 0 && area >= SHARE * widest.get(cell) && enough(i, cell, masts)).map(([cell]) => cell));
}

/** The given squares and those that touch them, without duplicates. A square is row * ALL + column. */
export function withThoseAround(squares) {
  const all = new Set();
  for (const at of squares) {
    const [column, row] = [at % ALL, Math.floor(at / ALL)];
    for (let y = Math.max(0, row - 1); y <= Math.min(ALL - 1, row + 1); y++) for (let x = column - 1; x <= column + 1; x++) all.add(y * ALL + ((x + ALL) % ALL));
  }
  return all;
}

/** The squares that are mostly in some countries. some: rows of pixels from rowsOfCountries. */
export function squaresIn(some) {
  const count = new Map();
  for (const [row, all] of some) for (let i = 0; i < all.length; i += 2) for (let first = all[i]; first <= all[i + 1];) {
    const column = Math.floor(first / SQUARE);
    const next = Math.min(all[i + 1] + 1, (column + 1) * SQUARE);
    const at = Math.floor(row / SQUARE) * ALL + column;
    count.set(at, (count.get(at) ?? 0) + next - first);
    first = next;
  }
  return new Set([...count].filter(([, dots]) => 2 * dots > SQUARE ** 2).map(([at]) => at));
}

/**
 * The contents of the files in here/: { file name: { networks, sets, numbers } }. coloured: for each network, the squares where it has a color
 * on the map. recorded: the squares where phones recorded any antenna. left: the squares in the countries in leftOut.
 */
export function whatIsHere({ ids, coloured, recorded, left }) {
  const networksAt = new Map(); // square -> indexes into ids, sorted
  const own = new Set(coloured.flat());
  coloured.forEach((squares, n) => { for (const at of withThoseAround(squares)) (networksAt.get(at) ?? networksAt.set(at, []).get(at)).push(n); });
  const files = {};
  const put = (at, value) => {
    const [column, row] = [at % ALL, Math.floor(at / ALL)];
    const name = tileName(Math.floor(column / HERE.width), Math.floor(row / HERE.width), HERE.figures);
    const file = (files[name] ??= { places: new Map(), sets: new Map(), numbers: new Uint16Array(HERE.width ** 2) });
    if (Array.isArray(value)) {
      const set = value.map((n) => file.places.get(n) ?? file.places.set(n, file.places.size).get(n)).join();
      value = file.sets.get(set) ?? file.sets.set(set, file.sets.size + 1).get(set);
    }
    file.numbers[(row % HERE.width) * HERE.width + (column % HERE.width)] = value;
  };
  // Sorted, so the same input always gives the same files.
  for (const at of [...withThoseAround(recorded).union(networksAt)].sort((a, b) => a - b)) put(at, left.has(at) && !own.has(at) ? LEFT_OUT : networksAt.get(at) ?? TOO_FEW);
  return Object.fromEntries(Object.entries(files).sort().map(([name, { places, sets, numbers }]) =>
    [name, { networks: [...places.keys()].map((n) => ids[n]), sets: [...sets.keys()].map((set) => set.split(',').map(Number)), numbers }]));
}

const bytesOf = (numbers) => [Uint8Array.from(numbers, (number) => number & 255), Uint8Array.from(numbers, (number) => number >> 8)];

/** Writes the map files to `out`, and masts.parquet and networks.json to `folder`. world: from readWorld(). towns: [{ lat, lon, country }],
 *  used to find the country of a place. never: the countries where "Good signal likely" isn't shown. */
export async function makeWorldSignal({ mozilla, outlines, tests, world, towns, never, out, folder = BUILD }) {
  const { features } = readJson(outlines);
  const missing = new Set([...world.lines.flat(), ...world.leftOut, ...never]).difference(new Set(features.map(({ properties }) => codeOf(properties))));
  if (missing.size) throw new Error(`Natural Earth has no country with the code ${[...missing].join(', ')}. Check networks/world.json.`);
  console.time('records');
  readRecords({ mozilla, outlines, tests, towns, world, folder });
  console.timeEnd('records');

  console.time('grids');
  const [none, notGood] = [world.leftOut, never].map((countries) => rowsOfCountries(towns, countries));
  const shared = { folder, none, notGood };
  const grid = new URL('./grid.js', import.meta.url).href;
  const order = readMastCounts(folder);
  const networks = order.map(({ n }) => world.networks[n]);
  const countriesOf = order.map(({ n }) => new Set(world.codes.filter(({ network }) => network === n).flatMap(({ line }) => world.lines[line])));
  const countriesAt = countriesIn(towns);
  const shown = whereShown(await sideBySide(grid, 'measureNetwork', order, shared), (i, cell) => !countriesOf[i].isDisjointFrom(countriesAt(cell)));
  rmSync(join(folder, 'counted'), { recursive: true, force: true });
  mkdirSync(join(folder, 'counted'), { recursive: true });
  const drawn = await sideBySide(grid, 'drawGrids', order.map(({ n }, i) => ({ n, id: networks[i].id, shown: shown[i] })), shared);
  runSql(`copy (from read_csv(${quote(join(folder, 'counted/*.csv'))}, header = false, auto_detect = false,
    columns = { network: 'varchar', lat: 'double', lon: 'double', samples: 'int', spread: 'double', year: 'int' }) order by network, lat, lon, samples) to ${quote(join(folder, 'masts.parquet'))} (format parquet);`);
  console.timeEnd('grids');

  console.time('files');
  rmSync(out, { recursive: true, force: true });
  // In the order of the list, so the networks in every file are in alphabetical order.
  const list = drawn.map((one, i) => ({ ...one, ...networks[i], place: order[i].n })).filter(({ close }) => close.length).sort((a, b) => a.place - b.place);
  const close = new Map(); // tile number -> [[id, packed grid]]
  for (const { id, close: tiles } of list) for (const [number, packed] of tiles) (close.get(number) ?? close.set(number, []).get(number)).push([id, packed]);
  const nameOf = (number, figures) => tileName(number % 2 ** figures, Math.floor(number / 2 ** figures), figures);
  const files = {
    16: [...close].map(([number, some]) => ({ path: join(out, `16/${nameOf(number, 8)}.bin.gz`), head: { networks: some.map(([id]) => id) }, grids: some.map(([, packed]) => packed) })),
    [FAR.size]: list.flatMap(({ id, far }) => far.map(([number, packed]) => ({ path: join(out, `${FAR.size}/${nameOf(number, FAR.file)}/${id}.bin.gz`), head: {}, grids: [packed] }))),
  };
  const made = {};
  for (const [size, all] of Object.entries(files)) {
    const parts = Array.from({ length: Math.ceil(all.length / 50) }, (_, i) => all.slice(i * 50, (i + 1) * 50));
    made[size] = sizes((await sideBySide(grid, 'writeFiles', parts)).flat());
  }
  const coloured = list.map(({ close: tiles }) => tiles.flatMap(([number, , squares]) =>
    squares.map((at) => (Math.floor(number / COUNT) * SQUARES + Math.floor(at / SQUARES)) * ALL + (number % COUNT) * SQUARES + (at % SQUARES))));
  const recorded = readFileSync(join(folder, 'recorded.csv'), 'utf8').trim().split('\n').map((line) => line.split(',').map(Number)).map(([column, row]) => row * ALL + column);
  const here = whatIsHere({ ids: list.map(({ id }) => id), coloured, recorded, left: squaresIn(none) });
  made.here = sizes(Object.entries(here).map(([name, { networks: some, sets, numbers }]) => writeTile(join(out, `here/${name}.bin.gz`), { networks: some, sets }, ...bytesOf(numbers))));
  // With `old`, the legend mentions that many towers were last seen before 2020.
  writeJson(join(folder, 'networks.json'), list.map(({ id, name, masts, old }) => ({ id, name, ...(old / masts > 0.25 && { old: true }) })));
  for (const large of ['masts', 'antennas', 'counted']) rmSync(join(folder, large), { recursive: true });
  console.timeEnd('files');
  const sum = (key) => drawn.reduce((total, { count }) => total + count[key], 0);
  return { made, networks: list.length, without: world.networks.filter(({ id }) => !list.some((one) => one.id === id)), masts: drawn.reduce((total, { masts }) => total + masts, 0), dots: sum('dots'), other: sum('other') };
}

/** The networks that have towers, as jobs { n }, largest first. */
function readMastCounts(folder) {
  const file = join(folder, 'counts.csv');
  runSql(`copy (select network, count(*) as masts from read_csv(${quote(join(folder, 'masts/*/*.csv'))}, header = false, hive_partitioning = true, all_varchar = true) group by network order by masts desc, network) to ${quote(file)} (header false);`);
  return readFileSync(file, 'utf8').trim().split('\n').map((line) => ({ n: Number(line.split(',')[0]) }));
}

if (isStarted(import.meta.url)) {
  const world = readWorld();
  const { made, networks, without, masts, dots, other } = await makeWorldSignal({
    mozilla: await sourceFile('mozilla'), outlines: await sourceFile('outlines'), tests: await sourceFile('ookla-mobile'),
    world, towns: await readTowns(), never: readTested(world)?.never ?? [], out: join(root, 'data/world/signal'),
  });
  for (const [what, words] of Object.entries(made)) console.log(`${what}: ${words}`);
  console.log(`${networks} networks from ${masts} towers. The smoothed map differs from the estimate in ${other} of ${dots} pixels (${((100 * other) / dots).toFixed(2)}%).`);
  if (without.length) console.log(`Listed but not shown anywhere: ${without.map(({ name }) => name).join(', ')}`);
}
