// "Mobile internet works here": the rule, and the speed tests it is about. The tests do not say which network was used, so this is never an answer
// about one network. tools/works.js draws it for the map, and proof/works.js tests it.
//
// Ookla publishes the squares in which people ran its speed test. They are those of web maps at zoom level 16: the world is cut into 65,536 x 65,536,
// and in the Philippines one is about 600 m wide.
//
// A single test is enough, because a phone cannot run it without internet. We take a year, because tests are rare in the countryside. Whether the squares
// around a test count too is what proof/works.js looks at.

import { toMap } from '../../site/js/projection.js';
import { HERE, NEARBY } from '../../site/js/strength.js';
import { quote, rowsOf } from './duckdb.js';
import { sourceFile } from './sources.js';

export const WORLD = 2 ** 16;
const NEARBY_KM = 2;
const MIN_MBPS = 1; // slower than this on average, and we do not say that it works
const YEAR = ['ookla-mobile', 'ookla-mobile-1', 'ookla-mobile-2', 'ookla-mobile-3']; // the newest quarter, and those one, two and three before it

/** Column and row of the square a position is in. */
export const squareOf = (lat, lon) => toMap(lon, lat).map((at) => Math.floor(at * WORLD));

/** How wide the squares of a row are, in km. */
const squareKm = (row) => 40075.017 / WORLD / Math.cosh(Math.PI * (1 - (2 * (row + 0.5)) / WORLD));

/** Calls mark(column, row, value) for a square with a test and those around it: HERE for the ones that touch it, NEARBY up to 2 km away. */
export function spread(column, row, mark) {
  const km = squareKm(row);
  const reach = Math.floor(NEARBY_KM / km);
  for (let down = -reach; down <= reach; down++) {
    for (let across = -reach; across <= reach; across++) {
      if (Math.max(Math.abs(down), Math.abs(across)) <= 1) mark(column + across, row + down, HERE);
      else if (Math.hypot(down, across) * km <= NEARBY_KM) mark(column + across, row + down, NEARBY);
    }
  }
}

/** The squares with a test in the last year, in a box: [{ lat, lon, column, row }], each once. */
export async function testedSquares([west, south, east, north]) {
  const files = [];
  for (const id of YEAR) files.push(await sourceFile(id));
  return rowsOf(`select distinct tile_y as lat, tile_x as lon from read_parquet([${files.map(quote)}])
    where avg_d_kbps >= ${MIN_MBPS * 1000} and tile_x between ${west} and ${east} and tile_y between ${south} and ${north}`)
    .map(({ lat, lon }) => {
      const [column, row] = squareOf(lat, lon);
      return { lat, lon, column, row };
    });
}
