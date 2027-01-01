// Reads the files of the world. They're split into map tiles and named by quadkey (see speeds.js): the first digits of a
// tile are the name of its file. The contents are described in docs/design.md.

import { readPacked } from './files.js';

/** Maximum number of files in memory, and of textures on the GPU. The largest screens need about 40 at once. */
export const MOST_FILES = 96;

const text = new TextDecoder();

/** { head, bytes } of a file: its JSON header, and the data after it. */
export async function readTile(path) {
  const all = await readPacked(path);
  const start = 4 + new DataView(all.buffer).getUint32(0, true);
  return { head: JSON.parse(text.decode(all.subarray(4, start))), bytes: all.subarray(start) };
}

/** The name of a tile from its column and row, with this many digits. */
export const tileName = (column, row, figures) => Array.from({ length: figures }, (_, i) => {
  const bit = figures - 1 - i;
  return ((column >> bit) & 1) + 2 * ((row >> bit) & 1);
}).join('');

/** Column and row of a tile name. */
export const placeOf = (name) => [1, 2].map((bit) => [...name].reduce((sum, figure) => sum * 2 + (figure & bit ? 1 : 0), 0));

const kept = new Map(); // path -> { tile, coming }, the most recently used last

/** The file if it's loaded already, or null. */
export function tileNow(path) {
  const file = kept.get(path);
  if (!file) return null;
  kept.delete(path);
  kept.set(path, file);
  return file.tile;
}

/** Reads a file once. If there are too many, the least recently used ones are removed. */
export function keepTile(path) {
  if (!kept.has(path)) {
    const file = { tile: null };
    file.coming = readTile(path).then((tile) => { file.tile = tile; return tile; });
    file.coming.catch(() => kept.delete(path)); // the next call tries again
    kept.set(path, file);
    for (const [old, { tile }] of kept) {
      if (kept.size <= MOST_FILES) break;
      if (tile) kept.delete(old);
    }
  }
  return kept.get(path).coming;
}

/**
 * The tiles with this many digits in a view, center first: { name, column, row }. column can be below 0 or past the last
 * one, because the world repeats. view: west, north, east and south, where the world is 1 wide and 0, 0 is the upper left
 * corner.
 */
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
