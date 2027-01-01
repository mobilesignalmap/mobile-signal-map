// The files of the world. The map is cut like every web map: at size 16 the world has 2^16 x 2^16 squares of about 600 m, and one file holds 256 x 256 of
// them. The name of a file is the name of the big square it covers, as in site/js/speeds.js: each figure cuts a square into four.
//
// Every file has the same form, packed with gzip: four bytes that say how long the text is, the text (JSON), and then plain bytes, most of the time one for
// each square. site/js/world-tiles.js reads them on the page.

import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { gunzipSync, gzipSync } from 'node:zlib';
import { toMap } from '../../site/js/projection.js';
import { placeOf, tileName } from '../../site/js/world-tiles.js';

export { placeOf, tileName };

/** Squares of this size are the smallest: 2^16 of them around the world. The grids of the estimate have one dot for each. */
export const WORLD = 2 ** 16;

export function packTile(head, ...bytes) {
  const text = Buffer.from(JSON.stringify(head));
  const length = Buffer.alloc(4);
  length.writeUInt32LE(text.length);
  return gzipSync(Buffer.concat([length, text, ...bytes.map((some) => Buffer.from(some.buffer, some.byteOffset, some.byteLength))]), { level: 9 });
}

function write(path, packed) {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, packed);
  return packed.length;
}

/** Writes a file and gives its size. */
export const writeTile = (path, head, ...bytes) => write(path, packTile(head, ...bytes));

/** The same for a file that is only text, a .json.gz. */
export const writePacked = (path, value) => write(path, gzipSync(JSON.stringify(value), { level: 9 }));

/** { head, bytes } of a file. */
export function readTile(path) {
  const all = gunzipSync(readFileSync(path));
  const start = 4 + all.readUInt32LE(0);
  return { head: JSON.parse(all.subarray(4, start)), bytes: new Uint8Array(all.subarray(start)) };
}

export const readPacked = (path) => JSON.parse(gunzipSync(readFileSync(path)));

/** Column and row of the square that a position is in, of a size with 2^size squares around the world. */
export const squareAt = (lat, lon, size) => toMap(lon, lat).map((at) => Math.floor(at * 2 ** size));

/** How wide a square is in km, at the latitude of its middle. */
export const widthOf = (row, size) => 40075.017 / 2 ** size / Math.cosh(Math.PI * (1 - (2 * (row + 0.5)) / 2 ** size));

/** A list of bits, the lowest first, from the places of the ones. */
export function bitsOf(places, count) {
  const bits = new Uint8Array(count / 8);
  for (const at of places) bits[at >> 3] |= 1 << (at & 7);
  return bits;
}

/** One line that says how many files there are and how large. */
export function sizes(list) {
  if (!list.length) return 'no files';
  const sorted = [...list].sort((a, b) => a - b);
  const at = (share) => sorted[Math.min(sorted.length - 1, Math.floor(share * sorted.length))];
  return `${sorted.length} files, ${(sorted.reduce((sum, one) => sum + one, 0) / 1e6).toFixed(2)} MB; half are under ${at(0.5)} bytes, 9 in 10 under ${at(0.9)}, the largest has ${sorted.at(-1)}`;
}
