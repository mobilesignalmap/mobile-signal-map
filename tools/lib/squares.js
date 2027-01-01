// The rule for "Mobile data works here", and the speed tests behind it. The tests don't include the network, so this can't be used for a
// single network. tools/works.js applies the rule for the map, and proof/works.js tests it.
//
// Ookla publishes the squares in which people ran its speed test. They're web map tiles of zoom level 16: 65,536 x 65,536 for the world, and
// about 600 m wide in the Philippines.
//
// A single test is enough, because it can't run without internet. The tests cover a year, because they're rare in rural areas. proof/works.js
// checks whether the squares around a test should count too.

import { toMap } from '../../site/js/projection.js';
import { HERE, NEARBY } from '../../site/js/strength.js';
import { quote, rowsOf } from './duckdb.js';
import { sourceFile } from './sources.js';

export const WORLD = 2 ** 16;
const NEARBY_KM = 2;
const MIN_MBPS = 1; // average download. Slower squares don't count
const YEAR = ['ookla-mobile', 'ookla-mobile-1', 'ookla-mobile-2', 'ookla-mobile-3']; // the newest quarter and the three before it

/** Column and row of the square at a position. */
export const squareOf = (lat, lon) => toMap(lon, lat).map((at) => Math.floor(at * WORLD));

/** Width of the squares in a row, in km. */
const squareKm = (row) => 40075.017 / WORLD / Math.cosh(Math.PI * (1 - (2 * (row + 0.5)) / WORLD));

/** Calls mark(column, row, value) for a square with a test and those around it: HERE for the square and its neighbors, NEARBY up to 2 km
 *  away. */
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

/** The squares in a box that had a test in the last year, without duplicates: [{ lat, lon, column, row }]. */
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
