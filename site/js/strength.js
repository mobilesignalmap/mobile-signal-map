// What we say about 4G at a place: the estimate for each network, and whether mobile internet works there on a network that nobody noted. Both are grids
// with one byte per dot of about 600 m. The map (layer.js) and the panel read them in the same way, so a colour and its word always agree.

import { COUNTRY } from './country.js';
import { readBytes, readJson } from './files.js';
import { toMap } from './projection.js';

// The speed tests do not say which network was used, so this is never an answer about one network.
export const HERE = 2; // somebody tested in this square or in one that touches it, and had 1 Mbps or more
export const NEARBY = 1; // the same, up to 2 km away

/** Where level 1, "4G likely", and level 2, "Good signal likely", begin in a grid (see tools/estimate.js). Level 0 is "Not enough records". The estimate
 *  never says fair or weak: a mast that we do not know can only make the signal better. */
export const LIMITS = [50, 147.5];

/** The same rule for every network in grid.json: with records in less than a fifth of the land of the network that has the most, a gap says nothing, and we
 *  say only that a mast was recorded. */
export const isFew = ({ cells }, networks) => cells < Math.max(...networks.map((one) => one.cells)) / 5;

/** Where the grids lie, and the networks: [{ id, name, few, old }]. old: many of its masts were last heard before 2020. */
export async function readFrame() {
  const { networks, ...frame } = await readJson(`data/${COUNTRY}/grid.json`);
  return { ...frame, networks: networks.map((one) => ({ id: one.id, name: one.name, few: isFew(one, networks), old: one.before2020 > 0.25 })) };
}

/** The grid of one network, or of the "land". */
export const readGrid = (name) => readBytes(`data/${COUNTRY}/grid/${name}.bin.gz`);

/** Where people ran speed tests on mobile internet: { about, bytes }, or null when it does not arrive. It comes from Ookla, so it lies in their folder. The page also works without it. */
export async function readWorks() {
  try {
    const [about, bytes] = await Promise.all([readJson('data/ookla/works/works.json'), readBytes('data/ookla/works/works.bin.gz')]);
    return { about, bytes };
  } catch {
    return null;
  }
}

/** Everything that signalAt needs. */
export async function readSignal() {
  const frame = await readFrame();
  const [works, ...grids] = await Promise.all([readWorks(), ...frame.networks.map(({ id }) => readGrid(id))]);
  return { frame, grids, works };
}

/** At a position: the level (0 to 2) of each network, and works, what worksAt gives, or null when we could not look. */
export const signalAt = ({ frame, grids, works }, lon, lat) =>
  ({ levels: grids.map((grid) => levelAt(frame, grid, lon, lat)), works: works && worksAt(works, lon, lat) });

/** Where a position is in the grids, in dots from their upper left corner. */
export function dot({ left, top, world }, lon, lat) {
  const [x, y] = toMap(lon, lat);
  return [x * world - left, y * world - top];
}

/** HERE, NEARBY, or 0 where we found no such test. Null outside of the file: there we did not look. */
export function worksAt({ about, bytes }, lon, lat) {
  const [x, y] = dot(about, lon, lat).map(Math.floor);
  return x >= 0 && y >= 0 && x < about.width && y < about.height ? bytes[y * about.width + x] : null;
}

export function levelAt(frame, grid, lon, lat) {
  const { width, height } = frame;
  const [x, y] = dot(frame, lon, lat).map((at) => at - 0.5);
  const [column, row] = [Math.floor(x), Math.floor(y)];
  const [across, down] = [spline(x - column), spline(y - row)];
  let sum = 0;
  for (let j = 0; j < 4; j++) {
    for (let i = 0; i < 4; i++) {
      const [c, r] = [column + i - 1, row + j - 1];
      if (c >= 0 && r >= 0 && c < width && r < height) sum += across[i] * down[j] * grid[r * width + c];
    }
  }
  return LIMITS.filter((from) => sum >= from).length;
}

/** The weights of the four nearest dots in a smooth curve (cubic B-spline). layer.js does the same on the graphics chip. */
export const spline = (f) => [(1 - f) ** 3, 3 * f ** 3 - 6 * f ** 2 + 4, -3 * f ** 3 + 3 * f ** 2 + 3 * f + 1, f ** 3].map((weight) => weight / 6);
