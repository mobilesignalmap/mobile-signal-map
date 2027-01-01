// The files of the world, cut by the squares of the map. The name of a square says where it is: each figure cuts a square into four (see speeds.js), and the
// first figures are the name of its file. docs/design.md says what is in each kind of file.

import { readPacked } from './files.js';

/** So many files stay in memory, and so many pictures of them on the graphics chip. The largest screens need about 40 at once. */
export const MOST_FILES = 96;

const text = new TextDecoder();

/** { head, bytes } of a file: the text at its beginning, and what comes after it. */
export async function readTile(path) {
  const all = await readPacked(path);
  const start = 4 + new DataView(all.buffer).getUint32(0, true);
  return { head: JSON.parse(text.decode(all.subarray(4, start))), bytes: all.subarray(start) };
}

/** The name of a square from its column and row, with `figures` figures. */
export const tileName = (column, row, figures) => Array.from({ length: figures }, (_, i) => {
  const bit = figures - 1 - i;
  return ((column >> bit) & 1) + 2 * ((row >> bit) & 1);
}).join('');

/** Column and row of a name. */
export const placeOf = (name) => [1, 2].map((bit) => [...name].reduce((sum, figure) => sum * 2 + (figure & bit ? 1 : 0), 0));

const kept = new Map(); // path -> { tile, coming }, the one used last at the end

/** The file if it is here already, or null. */
export function tileNow(path) {
  const file = kept.get(path);
  if (!file) return null;
  kept.delete(path);
  kept.set(path, file);
  return file.tile;
}

/** Reads a file once. When there are too many, those that nobody has looked at for the longest time go. */
export function keepTile(path) {
  if (!kept.has(path)) {
    const file = { tile: null };
    file.coming = readTile(path).then((tile) => { file.tile = tile; return tile; });
    file.coming.catch(() => kept.delete(path)); // so that the next try asks again
    kept.set(path, file);
    for (const [old, { tile }] of kept) {
      if (kept.size <= MOST_FILES) break;
      if (tile) kept.delete(old);
    }
  }
  return kept.get(path).coming;
}

/** The squares with `figures` figures in a view, the ones in the middle first: { name, column, row }. The column may be left of 0 or right of the last one: the
 *  world goes round. view: west, north, east, south in parts of the world, where 0, 0 is the upper left corner. */
export function inView([west, north, east, south], figures) {
  const count = 2 ** figures;
  const found = [];
  for (let row = Math.max(0, Math.floor(north * count)); row <= Math.min(count - 1, Math.floor(south * count)); row++) {
    for (let column = Math.floor(west * count); column <= Math.floor(east * count); column++) {
      found.push({ name: tileName(((column % count) + count) % count, row, figures), column, row });
    }
  }
  const [x, y] = [((west + east) / 2) * count - 0.5, ((north + south) / 2) * count - 0.5];
  return found.sort((a, b) => Math.hypot(a.column - x, a.row - y) - Math.hypot(b.column - x, b.row - y));
}
