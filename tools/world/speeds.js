// Writes the average speeds worldwide: data/ookla/world/mobile/ and data/ookla/world/home/, from the same two Ookla files as
// tools/speeds.js.
//   node tools/world/speeds.js      run tools/world/withheld.js first
//
// Three zoom levels, each with one byte per square:
//   far.bin.gz        size 10, about 38 km at the equator, the whole world in one file. Also shows which of the other files exist
//   12/<4 digits>     size 12, about 9.5 km
//   16/<8 digits>     size 16, about 600 m. The numbers for the place panel follow after the map
//
// Values of the byte:
//   0         too few tests
//   1 to 5    the color, from 5 devices or more
//   6 to 10   fewer devices, with the color of the smallest square around it that has 5 or more
//   11        fewer devices, and no such square around it
//   12, 13    no tests published by Ookla, see withheld.js
//
// The numbers are for the squares that the place panel can use, about 1 km to 11 km wide.

import { createReadStream, mkdirSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { MIN_PHONES } from '../../core/rules.js';
import { WORLD_STEPS } from '../../site/js/speeds.js';
import { quote, runSql } from '../lib/duckdb.js';
import { isInside } from '../lib/land.js';
import { isStarted } from '../lib/main.js';
import { SPEED_MONTHS, licenceOf } from '../lib/ookla.js';
import { sideBySide } from '../lib/parts.js';
import { root, sourceFile } from '../lib/sources.js';
import { WORLD, placeOf, sizes, widthOf, writeTile } from '../lib/tiles.js';
import { readWorld } from '../lib/world.js';
import { rowsOfCountries } from './countries.js';
import { readTowns } from './geonames.js';
import { SIZE, withheldFile } from './withheld.js';

const FAR = 10; // digits of the squares in far.bin.gz
const LEVELS = [ // file: how many digits of a square's name are the name of its file. around: digits of the largest square a color can come from
  { size: FAR, file: 0, around: 8 },
  { size: 12, file: 4, around: 10 },
  { size: 16, file: 8, around: 12, numbers: true },
];
/** Sizes of the squares with numbers, smallest first, and their minimum and maximum width in km. */
const NUMBERS = [15, 14, 13, 12, 11, 10];
const [LEAST_KM, MOST_KM] = [0.9, 11];

const twoFigures = (number) => Number(number.toPrecision(2)); // as in tools/speeds.js

/** Writes the averages of all squares of a level and of the larger ones around them, sorted by file. first: only the squares whose names
 *  start with this digit. */
function squaresOf(tiles, { size, file, around, numbers }, first, out) {
  runSql(`
    set threads = 2; set memory_limit = '2GB';
    copy (
      select key, down, up, tests, phones from (
        select quadkey[:size] as key, sum(tests * avg_d_kbps) / sum(tests) / 1000 as down, sum(tests * avg_u_kbps) / sum(tests) / 1000 as up,
          sum(tests)::int as tests, floor(round(sum(tests) ** 2 / sum(tests ** 2 / devices), 6))::int as phones
        from read_parquet(${quote(tiles)}), range(${numbers ? Math.min(around, NUMBERS.at(-1)) : around}, ${size + 1}) as sizes(size) where quadkey[:1] like ${quote(first || '%')} group by all)
      order by key[:${Math.min(file, around)}], length(key) desc, key
    ) to ${quote(out)} (header false);`);
}

/** Yields the lines of a file, grouped by their first `figures` digits. */
async function* together(path, figures) {
  let [rest, name, rows] = ['', null, []];
  for await (const chunk of createReadStream(path, { highWaterMark: 1 << 22, encoding: 'latin1' })) {
    const lines = (rest + chunk).split('\n');
    rest = lines.pop();
    for (const line of lines) {
      const [key, ...numbers] = line.split(',');
      if (key.slice(0, figures) !== name) {
        if (rows.length) yield [name, rows];
        [name, rows] = [key.slice(0, figures), []];
      }
      const [down, up, tests, phones] = numbers.map(Number);
      rows.push({ key, down: twoFigures(down), up: twoFigures(up), tests, phones });
    }
  }
  if (rows.length) yield [name, rows];
}

const colour = (down, steps) => 1 + steps.filter((from) => down >= from).length;

/** Returns a function that tells whether a square with fewer than 5 devices is hidden, because its center is in a country in leftOut. If that
 *  applies to the large square of far.bin.gz around it, everything in there is hidden, because the page only requests files where far.bin.gz
 *  has a value. */
function hider(known, left) {
  const isLeft = (key) => isInside(left, ...placeOf(key).map((at) => Math.floor(((at + 0.5) * WORLD) / 2 ** key.length)));
  return (key) => isLeft(key) || (!known.has(key.slice(0, FAR)) && isLeft(key.slice(0, FAR)));
}

/** Whether far.bin.gz has a value in the area of a file. Otherwise the page doesn't request it. */
function isWanted(rows, left) {
  const isHidden = hider(new Map(), left);
  return rows.some(({ key, phones }) => key.length === FAR && (phones >= MIN_PHONES || !isHidden(key)));
}

/** The contents of a file: the map, and with `numbers` those of all squares that the place panel can use. left: rows of squares in countries
 *  where a square with fewer than 5 devices isn't drawn. withheld: from findWithheld. */
export function tileOf(name, rows, { size, file, around, numbers }, { steps, left, withheld }) {
  const known = new Map(rows.filter(({ phones }) => phones >= MIN_PHONES).map((row) => [row.key, row]));
  const width = 2 ** (size - file);
  const map = new Uint8Array(width ** 2);
  const at = (key) => { const [column, row] = placeOf(key.slice(file)); return row * 2 ** (key.length - file) + column; };
  const isHidden = hider(known, left);
  for (const { key } of rows) {
    if (key.length !== size) continue;
    let from = size;
    while (from >= around && !known.has(key.slice(0, from))) from--;
    if (from < size && isHidden(key)) continue;
    map[at(key)] = from < around ? 11 : (from === size ? 0 : 5) + colour(known.get(key.slice(0, from)).down, steps);
  }
  markWithheld(map, name, size, withheld);
  if (!numbers) return [map];
  // First, which squares of each size have numbers, one byte each. Then all downloads, all uploads, tests and devices, each with the low bytes
  // first. This order compresses best.
  const has = NUMBERS.map((one) => new Uint8Array(4 ** (one - file)));
  const sorted = NUMBERS.flatMap((one, i) => [...known.values()].filter(({ key }) => key.length === one && fits(key)).map((row) => ({ ...row, at: at(row.key) })).sort((a, b) => a.at - b.at)
    .map((row) => { has[i][row.at] = 1; return row; }));
  const columns = [({ down }) => Math.round(down * 100), ({ up }) => Math.round(up * 100), ({ tests }) => tests, ({ phones }) => phones];
  return [map, ...has, ...columns.flatMap((value) => [0, 8, 16].map((shift) => Uint8Array.from(sorted, (row) => (value(row) >> shift) & 255)))];
}

function fits(key) {
  const km = widthOf(placeOf(key)[1], key.length);
  return km >= LEAST_KM && km <= MOST_KM;
}

/** Writes 12 or 13 into the squares without a test where Ookla doesn't publish any. A square larger than those of withheld gets the more
 *  common value of its parts. */
function markWithheld(map, name, size, withheld) {
  const width = Math.sqrt(map.length);
  const [left, top] = placeOf(name).map((at) => at * width);
  const all = 2 ** SIZE;
  for (let row = 0; row < width; row++) for (let column = 0; column < width; column++) {
    const at = row * width + column;
    if (map[at]) continue;
    if (size >= SIZE) map[at] = withheld[((top + row) >> (size - SIZE)) * all + ((left + column) >> (size - SIZE))];
    else {
      const wide = 2 ** (SIZE - size);
      const count = [0, 0, 0]; // by value: 11 (not used in withheld), 12 and 13
      for (let j = 0; j < wide; j++) for (let i = 0; i < wide; i++) { const one = withheld[((top + row) * wide + j) * all + (left + column) * wide + i]; if (one) count[one - 11]++; }
      if (count[1] + count[2]) map[at] = count[1] >= count[2] ? 12 : 13;
    }
  }
}

/** One job: a level, or a quarter of it. Returns the sizes of its files. folder: for temporary files. */
export async function makeLevel({ set, tiles, size, first, out, licence }, { left, withheldPath, folder }) {
  const level = LEVELS.find((one) => one.size === size);
  const temp = join(folder, `${set}-${size}-${first}.csv`);
  mkdirSync(folder, { recursive: true });
  squaresOf(tiles, level, first, temp);
  const withheld = readFileSync(withheldPath);
  const list = [];
  for await (const [name, rows] of together(temp, level.file)) {
    if (!isWanted(rows, left)) continue;
    const head = { licence, ...(level.file ? {} : { months: SPEED_MONTHS, steps: WORLD_STEPS[set] }) };
    list.push(writeTile(join(out, level.file ? `${size}/${name}.bin.gz` : 'far.bin.gz'), head, ...tileOf(name, rows, level, { steps: WORLD_STEPS[set], left, withheld })));
  }
  rmSync(temp);
  return list;
}

if (isStarted(import.meta.url)) {
  console.time('speeds');
  const left = rowsOfCountries(await readTowns(), readWorld().leftOut);
  const licence = `${licenceOf('ookla-mobile').licence}, Speedtest by Ookla, ${SPEED_MONTHS}, see LICENSE.txt in the folder ookla`;
  const jobs = [];
  for (const [set, id] of [['home', 'ookla-fixed'], ['mobile', 'ookla-mobile']]) {
    const job = { set, tiles: await sourceFile(id), out: join(root, 'data/ookla/world', set), licence };
    rmSync(job.out, { recursive: true, force: true });
    for (const first of '1203') jobs.push({ ...job, size: 16, first });
    for (const size of [10, 12]) jobs.push({ ...job, size, first: '' });
  }
  const made = await sideBySide(import.meta.url, 'makeLevel', jobs, { left, withheldPath: withheldFile, folder: join(root, 'build/world') }, 4);
  for (const set of ['mobile', 'home']) for (const { size } of LEVELS) console.log(`${set}, size ${size}: ${sizes(made.filter((_, i) => jobs[i].set === set && jobs[i].size === size).flat())}`);
  console.timeEnd('speeds');
}
