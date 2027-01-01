// Reads and writes the files for the rest of the world. They use the web map scheme: at size 16 the world has 2^16 x 2^16 squares of about
// 600 m, and a file covers 256 x 256 of them. A file is named after the large square it covers, as in site/js/speeds.js: each digit splits a
// square into four.
//
// Format, compressed with gzip: four bytes with the length of the header, the header (JSON), then raw bytes, usually one per square.
// site/js/world-tiles.js reads them on the page.

import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { gunzipSync, gzipSync } from 'node:zlib';
import { toMap } from '../../site/js/projection.js';
import { placeOf, tileName } from '../../site/js/world-tiles.js';

export { placeOf, tileName };

/** Number of the smallest squares around the world. The estimate's grids have one pixel for each. */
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

/** Writes a file and returns its size. */
export const writeTile = (path, head, ...bytes) => write(path, packTile(head, ...bytes));

/** The same for a file with only JSON (.json.gz). */
export const writePacked = (path, value) => write(path, gzipSync(JSON.stringify(value), { level: 9 }));

/** Reads a file as { head, bytes }. */
export function readTile(path) {
  const all = gunzipSync(readFileSync(path));
  const start = 4 + all.readUInt32LE(0);
  return { head: JSON.parse(all.subarray(4, start)), bytes: new Uint8Array(all.subarray(start)) };
}

export const readPacked = (path) => JSON.parse(gunzipSync(readFileSync(path)));

/** Column and row of the square at a position, with 2^size squares around the world. */
export const squareAt = (lat, lon, size) => toMap(lon, lat).map((at) => Math.floor(at * 2 ** size));

/** Width of a square in km, at the latitude of its center. */
export const widthOf = (row, size) => 40075.017 / 2 ** size / Math.cosh(Math.PI * (1 - (2 * (row + 0.5)) / 2 ** size));

/** A bit list with ones at the given positions, lowest bit first. */
export function bitsOf(places, count) {
  const bits = new Uint8Array(count / 8);
  for (const at of places) bits[at >> 3] |= 1 << (at & 7);
  return bits;
}

/** Summarizes the number and size of files in one line. */
export function sizes(list) {
  if (!list.length) return 'no files';
  const sorted = [...list].sort((a, b) => a - b);
  const at = (share) => sorted[Math.min(sorted.length - 1, Math.floor(share * sorted.length))];
  return `${sorted.length} files, ${(sorted.reduce((sum, one) => sum + one, 0) / 1e6).toFixed(2)} MB; half are under ${at(0.5)} bytes, 9 in 10 under ${at(0.9)}, the largest has ${sorted.at(-1)}`;
}
