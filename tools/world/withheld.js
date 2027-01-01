// Finds the areas for which Ookla no longer publishes speed tests. Writes build/world/withheld.bin, which speeds.js adds to its files.
//   node tools/world/withheld.js
//
// Whole countries and regions are no longer in Ookla's open data, and "too few tests" would be wrong there. They're found by comparing the
// newest quarter with the last one of 2025 in squares of about 10 km, without a list of countries.
//
//   GONE     had tests at the end of 2025 and has none now, on mobile data or Wi-Fi. Either squares that touch each other and had at least
//            LOST small squares with tests together (a single town whose tests stop by chance has fewer), or a whole region, REGION squares
//            in each direction, that had at least SOME. The second rule finds sparse areas such as Kamchatka
//   NEVER    a wide area with at least PEOPLE people in its towns that had no tests then and has none now
//
// Land in between that had no tests before either gets the value of the nearest known square, which has tests now or is one of the two above.
// So the edges of these areas aren't exact, and no borders are needed.

import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { quote, runSql } from '../lib/duckdb.js';
import { countryPolygons, isInside, rowsInside } from '../lib/land.js';
import { isStarted } from '../lib/main.js';
import { root, sourceFile } from '../lib/sources.js';
import { placeOf, squareAt } from '../lib/tiles.js';
import { readTowns } from './geonames.js';

export const SIZE = 12;
/** Values in the files. 0 to 11 are used by speeds.js. */
export const GONE = 12;
export const NEVER = 13;
export const withheldFile = join(root, 'build/world/withheld.bin');

const ENOUGH = 5; // minimum number of small squares with tests at the end of 2025 for a square of about 10 km to count
const LOST = 50;
const REGION = 10;
const SOME = 20;
const PEOPLE = 1_000_000;
const WIDE = 3; // a wide area is a square and this many more in each direction

/** Calls visit(square) for a square and those around it, `reach` of them in each direction. Columns wrap around at the 180th meridian. */
function eachAround(at, width, reach, visit) {
  const [column, row] = [at % width, Math.floor(at / width)];
  for (let y = Math.max(0, row - reach); y <= Math.min(width - 1, row + reach); y++) for (let x = column - reach; x <= column + reach; x++) visit(y * width + ((x + width) % width));
}

/**
 * before, now: Map from square (row * width + column) to the number of small squares with tests in it. people: the same with the population
 * of its towns. land: rows from rowsInside. Returns one byte per square: GONE, NEVER or 0.
 */
export function findWithheld({ before, now, people, land, width = 2 ** SIZE }) {
  const from = new Uint8Array(width * width); // 1 if there are tests, or else GONE, NEVER or 0
  const tested = [...now.keys()];
  for (const at of tested) from[at] = 1;

  const isLand = (at) => isInside(land, at % width, Math.floor(at / width));
  const sum = (counts, middle, reach) => { let all = 0; eachAround(middle, width, reach, (at) => { all += counts.get(at) ?? 0; }); return all; };
  const lost = new Set([...before].filter(([at, count]) => count >= ENOUGH && !now.has(at)).map(([at]) => at));
  const gone = [];
  for (const first of lost) {
    const group = [first];
    lost.delete(first);
    for (let i = 0; i < group.length; i++) eachAround(group[i], width, 1, (at) => { if (lost.delete(at)) group.push(at); });
    if (group.reduce((all, at) => all + before.get(at), 0) >= LOST) gone.push(...group);
  }
  // Only on land, because tests at sea come and go with ships and oil rigs.
  gone.push(...[...before.keys()].filter((at) => !now.has(at) && isLand(at) && sum(before, at, REGION) >= SOME && !sum(now, at, REGION)));
  for (const at of gone) from[at] = GONE;

  const never = [...people.keys()].filter((at) => sum(people, at, WIDE) >= PEOPLE && !sum(before, at, WIDE) && !sum(now, at, WIDE));
  for (const at of never) from[at] = NEVER;

  // Expands all of them at the same time, one square per round. Where two meet, squares with tests take priority. Every other round skips the
  // diagonal neighbors, or the areas would look like boxes.
  let edge = [...tested, ...gone, ...never];
  for (let round = 0; edge.length; round++) {
    const next = [];
    for (const middle of edge) eachAround(middle, width, 1, (at) => {
      if (from[at] || (round % 2 && at % width !== middle % width && Math.floor(at / width) !== Math.floor(middle / width))) return;
      from[at] = from[middle];
      next.push(at);
    });
    edge = next;
  }

  const found = new Uint8Array(width * width);
  for (const [row, all] of land) for (let i = 0; i < all.length; i += 2) for (let at = row * width + all[i]; at <= row * width + all[i + 1]; at++) if (from[at] > 1) found[at] = from[at];
  for (const at of gone) found[at] = GONE; // also on small islands that are missing in the outlines
  return found;
}

/** Counts Ookla's small squares in each square of about 10 km. */
function countSquares(files) {
  const file = join(root, 'build/world/tests.csv');
  mkdirSync(join(root, 'build/world'), { recursive: true });
  runSql(`copy (select quadkey[:${SIZE}] as key, count(distinct quadkey) as squares from read_parquet([${files.map(quote)}]) group by key) to ${quote(file)} (header false);`);
  return new Map(readFileSync(file, 'utf8').trim().split('\n').map((line) => {
    const [key, count] = line.split(',');
    const [column, row] = placeOf(key);
    return [row * 2 ** SIZE + column, Number(count)];
  }));
}

if (isStarted(import.meta.url)) {
  const people = new Map();
  for (const { lat, lon, people: live } of await readTowns()) {
    const [column, row] = squareAt(lat, lon, SIZE);
    people.set(row * 2 ** SIZE + column, (people.get(row * 2 ** SIZE + column) ?? 0) + live);
  }
  const found = findWithheld({
    before: countSquares([await sourceFile('ookla-mobile-3')]), now: countSquares([await sourceFile('ookla-mobile'), await sourceFile('ookla-fixed')]), people,
    land: rowsInside(await countryPolygons(), 2 ** SIZE),
  });
  writeFileSync(withheldFile, found);
  console.log(`withheld: ${found.filter((one) => one === GONE).length} squares of about 10 km removed by Ookla, ${found.filter((one) => one === NEVER).length} populated squares that never had a test`);
}
