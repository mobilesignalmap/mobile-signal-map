// 4G at a place: the estimate for each network, and whether mobile data works there on an unknown network. Both are grids
// with one byte per cell of about 600 m. The map (layer.js) and the panel read them the same way, so they always match.

import { COUNTRY } from './country.js';
import { readBytes, readJson } from './files.js';
import { toMap } from './projection.js';

// The speed tests don't include the network, so this never applies to a single network.
export const HERE = 2; // a test with 1 Mbps or more in this square or one that touches it
export const NEARBY = 1; // the same, up to 2 km away

/**
 * Where level 1, "4G likely", and level 2, "Good signal likely", start in a grid (see tools/estimate.js). Level 0 is "Not
 * enough data". There's no fair or weak level, because a missing tower can only mean that the real signal is better.
 */
export const LIMITS = [50, 147.5];

/**
 * The same rule for every network in grid.json: if the estimate covers less than a fifth of the area of the widest
 * network, gaps don't mean anything, and the map only shows that there's a tower nearby.
 */
export const isFew = ({ cells }, networks) => cells < Math.max(...networks.map((one) => one.cells)) / 5;

/**
 * The position of the grids, and the networks: [{ id, name, few, old }]. old: more than a quarter of the towers were
 * last seen before 2020.
 */
export async function readFrame() {
  const { networks, ...frame } = await readJson(`data/${COUNTRY}/grid.json`);
  return { ...frame, networks: networks.map((one) => ({ id: one.id, name: one.name, few: isFew(one, networks), old: one.before2020 > 0.25 })) };
}

/** The grid of one network, or of the "land". */
export const readGrid = (name) => readBytes(`data/${COUNTRY}/grid/${name}.bin.gz`);

/**
 * Where mobile speed tests were run: { about, bytes }, or null if it didn't load. It's from Ookla, so it's in their
 * folder. The page also works without it.
 */
export async function readWorks() {
  try {
    const [about, bytes] = await Promise.all([readJson('data/ookla/works/works.json'), readBytes('data/ookla/works/works.bin.gz')]);
    return { about, bytes };
  } catch {
    return null;
  }
}

/** Everything signalAt needs. */
export async function readSignal() {
  const frame = await readFrame();
  const [works, ...grids] = await Promise.all([readWorks(), ...frame.networks.map(({ id }) => readGrid(id))]);
  return { frame, grids, works };
}

/** At a position: the level (0 to 2) of each network, and works, the result of worksAt, or null if that couldn't be checked. */
export const signalAt = ({ frame, grids, works }, lon, lat) =>
  ({ levels: grids.map((grid) => levelAt(frame, grid, lon, lat)), works: works && worksAt(works, lon, lat) });

/** A position in the grids, in cells from their upper left corner. */
export function dot({ left, top, world }, lon, lat) {
  const [x, y] = toMap(lon, lat);
  return [x * world - left, y * world - top];
}

/** HERE, NEARBY, or 0 if there's no such test. Null outside the grid, where nothing was checked. */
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

/** The weights of the four nearest cells in a cubic B-spline. The shader in layer.js does the same. */
export const spline = (f) => [(1 - f) ** 3, 3 * f ** 3 - 6 * f ** 2 + 4, -3 * f ** 3 + 3 * f ** 2 + 3 * f + 1, f ** 3].map((weight) => weight / 6);
