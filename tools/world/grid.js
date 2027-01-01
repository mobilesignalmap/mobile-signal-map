// The estimate as grids of dots, for one network of the world after the other. signal.js runs these jobs in several threads.
//
// The rules and numbers are those of tools/lib/strength.js. One thing is simpler than in tools/estimate.js: that one asks for each hexagon and then draws the
// hexagons as a smooth grid. Here we ask for each dot of the grid itself, because hexagons for the whole world would take hours.

import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { gunzipSync, gzipSync } from 'node:zlib';
import { gridDisk, latLngToCell } from 'h3-js';
import { toEarth, toMap } from '../../site/js/projection.js';
import { LIMITS } from '../../site/js/strength.js';
import { isInside } from '../lib/land.js';
import { REACH_KM, distance, strengthAt } from '../lib/strength.js';
import { WORLD, writeTile } from '../lib/tiles.js';
import { REGION } from './records.js';

export const TILE = 256; // dots of a file from side to side
export const COUNT = WORLD / TILE; // and files around the world
export const EDGE = 2; // dots from the neighbours in every file, because the smooth curve needs them
const ROOM = 8; // dots from the neighbours while we work: enough for the four rounds of smoothing
export const FAR = { size: 14, file: 5, width: 512 }; // the map from farther away
export const SQUARE = 16; // dots of a square of about 10 km from side to side: the squares of the buttons
const BLOCK = 4; // for the area of a network in each hexagon, blocks of 4 x 4 dots are exact enough
const KM_PER_DEGREE = 111.32; // as in tools/lib/near.js
const NOT_GOOD = 144; // the highest number in a grid below "Good signal likely", in whole steps of 4

/** The rows of a file of numbers, made by DuckDB in one or more pieces. Splitting millions of lines into texts takes a minute, so it reads the bytes. */
function readRows(folder, columns) {
  const rows = [];
  for (const file of readdirSync(folder).filter((name) => name.endsWith('.csv')).sort()) {
    const all = readFileSync(join(folder, file));
    let row = new Array(columns);
    let [field, digits, sign, scale] = [0, 0, 1, 0];
    for (let i = 0; i < all.length; i++) {
      const byte = all[i];
      if (byte >= 48 && byte <= 57) { digits = digits * 10 + byte - 48; scale *= 10; }
      else if (byte === 45) sign = -1; // -
      else if (byte === 46) scale = 1; // .
      else if (byte !== 44 && byte !== 10) throw new Error(`${folder}/${file} has "${String.fromCharCode(byte)}" in a number`); // neither a comma nor the end of a line
      else {
        row[field++] = (sign * digits) / (scale || 1);
        [digits, sign, scale] = [0, 1, 0];
        if (byte === 10) { rows.push(row); row = new Array(columns); field = 0; }
      }
    }
  }
  return rows;
}

/** [{ number, lat, lon, samples, spread, year, cell }] of a network, in the folder that records.js has filled. */
const readMasts = (folder, n) => readRows(join(folder, `masts/network=${n}`), 6)
  .map(([number, lat, lon, samples, spread, year]) => ({ number, lat, lon, samples, spread, year, cell: latLngToCell(lat, lon, REGION) }));
const readAntennas = (folder, n) => readRows(join(folder, `antennas/network=${n}`), 2).map(([lat, lon]) => ({ lat, lon }));

const latitudes = Float64Array.from({ length: WORLD }, (_, row) => toEarth(0, (row + 0.5) / WORLD)[1]);

/** Calls mark(row, first column, last column, km to the north, km between two dots, column of the place) for each row of dots within reach of a place. */
function rowsAround(lat, lon, reach, mark) {
  const [x, y] = toMap(lon, lat).map((at) => at * WORLD);
  const high = (reach / ((40075.017 / WORLD) * Math.cos((lat * Math.PI) / 180))) * 1.02 + 1;
  for (let row = Math.max(0, Math.floor(y - high)); row <= Math.min(WORLD - 1, y + high); row++) {
    const north = (latitudes[row] - lat) * KM_PER_DEGREE;
    if (Math.abs(north) > reach) continue;
    const apart = (360 / WORLD) * KM_PER_DEGREE * Math.cos((((latitudes[row] + lat) / 2) * Math.PI) / 180);
    const wide = Math.sqrt(reach ** 2 - north ** 2) / apart;
    mark(row, Math.ceil(x - wide - 0.5), Math.floor(x + wide - 0.5), north, apart, x);
  }
}

// From metres to the byte in the grid: the same numbers as in tools/estimate.js.
const REACH_M = Math.floor(REACH_KM * 1000);
const values = Uint8Array.from({ length: REACH_M + 1 }, (_, metres) => Math.max(1, Math.min(255, 100 + 5 * (strengthAt(Math.max(1, metres) / 1000) + 108))));
const level = (value) => (value >= LIMITS[0]) + (value >= LIMITS[1]);

/** Calls change(value, from, to) for the dots of a tile that lie in rows, which rowsOfCountries() of countries.js gives. */
function within(rows, number, value, change) {
  const [left, top] = [(number % COUNT) * TILE, Math.floor(number / COUNT) * TILE];
  for (let y = 0; y < TILE; y++) {
    const all = rows.get(top + y);
    for (let i = 0; all && i < all.length; i += 2) {
      const [first, last] = [Math.max(0, all[i] - left), Math.min(TILE - 1, all[i + 1] - left)];
      if (first <= last) change(value, y * TILE + first, y * TILE + last + 1);
    }
  }
}

/**
 * The tiles of one network: Map(number of the tile => { value, dots }), without an edge. A dot has an answer where a mast and an antenna are near enough.
 * none: rows of dots that never get one, because a war is fought there. notGood: rows of dots where "Good signal likely" is never said.
 */
export function drawNetwork(masts, antennas, { none = new Map(), notGood = new Map() } = {}) {
  const tiles = new Map();
  const tile = (number) => {
    if (!tiles.has(number)) tiles.set(number, { value: new Uint8Array(TILE ** 2), near: new Uint8Array(TILE ** 2), dots: 0 });
    return tiles.get(number);
  };
  for (const { lat, lon, samples, spread } of masts) {
    const unsure = distance(0, { samples, spread }) ** 2;
    if (unsure >= REACH_KM ** 2) continue;
    rowsAround(lat, lon, Math.sqrt(REACH_KM ** 2 - unsure), (row, first, last, north, apart, x) => {
      for (let column = first; column <= last; column++) {
        const metres = Math.sqrt(((column + 0.5 - x) * apart) ** 2 + north ** 2 + unsure) * 1000;
        if (metres > REACH_M) continue;
        const around = column & (WORLD - 1); // the world is round: west of column 0 is the last one
        const { value } = tile((row >> 8) * COUNT + (around >> 8));
        const at = ((row & 255) << 8) + (around & 255);
        value[at] = Math.max(value[at], values[metres | 0]);
      }
    });
  }
  for (const { lat, lon } of antennas) {
    rowsAround(lat, lon, REACH_KM, (row, first, last) => {
      for (let column = first; column <= last;) {
        const around = column & (WORLD - 1);
        const until = Math.min(last - column, 255 - (around & 255));
        const at = ((row & 255) << 8) + (around & 255);
        tiles.get((row >> 8) * COUNT + (around >> 8))?.near.fill(1, at, at + until + 1);
        column += until + 1;
      }
    });
  }
  for (const [number, one] of tiles) {
    within(none, number, one.value, (value, from, to) => value.fill(0, from, to));
    within(notGood, number, one.value, (value, from, to) => { for (let at = from; at < to; at++) value[at] = Math.min(value[at], NOT_GOOD); });
    one.value.forEach((value, at) => { if (value && one.near[at]) one.dots++; else one.value[at] = 0; });
    if (!one.dots) tiles.delete(number);
    delete one.near;
  }
  return tiles;
}

/** A tile with ROOM dots of its neighbours on each side. */
function withNeighbours(tiles, number) {
  const width = TILE + 2 * ROOM;
  const wide = new Uint8Array(width ** 2);
  const [column, row] = [number % COUNT, Math.floor(number / COUNT)];
  for (const down of [-1, 0, 1]) for (const across of [-1, 0, 1]) {
    const from = row + down >= 0 && row + down < COUNT && tiles.get((row + down) * COUNT + ((column + across + COUNT) % COUNT));
    if (!from) continue;
    const [left, top] = [ROOM + across * TILE, ROOM + down * TILE];
    const [first, last] = [Math.max(0, left), Math.min(width, left + TILE)];
    for (let y = Math.max(0, top); y < Math.min(width, top + TILE); y++) wide.set(from.value.subarray((y - top) * TILE + first - left, (y - top) * TILE + last - left), y * width + first);
  }
  return wide;
}

/**
 * { grid, squares }. grid, read as a smooth curve, says at every dot what the estimate says there. As in tools/estimate.js: read it back, add what is missing,
 * and again. But only where the word is wrong: adding it everywhere moved the edge of every network outwards. squares: which of the 16 x 16 squares of the tile
 * have a colour. count.dots and count.other add up the dots with an answer, and those where the map says something else than the estimate.
 */
export function smoothed(wide, count) {
  const width = TILE + 2 * ROOM;
  const wanted = Float32Array.from(wide);
  const grid = new Uint8Array(wide.length);
  const [rows, curve] = [new Float32Array(wide.length), new Float32Array(wide.length)];
  const draw = () => {
    for (let i = 0; i < grid.length; i++) grid[i] = Math.max(0, Math.min(255, Math.round(wanted[i] / 4) * 4));
    // The curve at the middle of a dot: 1/6 of each neighbour and 4/6 of itself, across and down.
    for (let i = 1; i < grid.length - 1; i++) rows[i] = (grid[i - 1] + 4 * grid[i] + grid[i + 1]) / 6;
    for (let i = width; i < grid.length - width; i++) curve[i] = (rows[i - width] + 4 * rows[i] + rows[i + width]) / 6;
  };
  draw();
  for (let round = 0; round < 4; round++) {
    for (let i = 0; i < wanted.length; i++) if (level(wide[i]) !== level(curve[i])) wanted[i] += 0.8 * (wide[i] - curve[i]);
    draw();
  }
  const squares = new Set();
  for (let y = 0; y < TILE; y++) for (let x = 0; x < TILE; x++) {
    const i = (y + ROOM) * width + x + ROOM;
    if (!wide[i] && curve[i] < LIMITS[0]) continue;
    count.dots++;
    if (level(wide[i]) !== level(curve[i])) count.other++;
    if (curve[i] >= LIMITS[0]) squares.add(Math.floor(y / SQUARE) * (TILE / SQUARE) + Math.floor(x / SQUARE));
  }
  return { grid: part(grid, width, ROOM - EDGE, ROOM - EDGE, TILE + 2 * EDGE), squares: [...squares] };
}

/** A square of `size` dots out of a grid. */
function part(grid, width, left, top, size) {
  const small = new Uint8Array(size ** 2);
  for (let y = 0; y < size; y++) small.set(grid.subarray((top + y) * width + left, (top + y) * width + left + size), y * size);
  return small;
}

/** The grid at half the size, by the rule of site/js/layer.js: of four dots, the average of those with a colour, if they are at least two. */
function half(grid, width) {
  const small = new Uint8Array(grid.length / 4);
  for (let to = 0, w = width / 2; to < small.length; to++) {
    const from = Math.floor(to / w) * 2 * width + (to % w) * 2;
    const some = [from, from + 1, from + width, from + width + 1].map((at) => grid[at]).filter((value) => value >= LIMITS[0]);
    if (some.length > 1) small[to] = some.reduce((sum, value) => sum + value) / some.length;
  }
  return small;
}

/** Puts the small grid of a tile into the one or more larger files it belongs to. */
function putFar(files, small, number) {
  const { file, width } = FAR;
  const [count, wide, size] = [2 ** file, width + 2 * EDGE, Math.sqrt(small.length)];
  const [left, top] = [(number % COUNT) * size, Math.floor(number / COUNT) * size];
  for (let row = Math.floor((top - EDGE) / width); row <= Math.floor((top + size - 1 + EDGE) / width); row++) {
    for (let column = Math.floor((left - EDGE) / width); column <= Math.floor((left + size - 1 + EDGE) / width); column++) {
      if (row < 0 || row >= count) continue;
      const key = row * count + ((column + count) % count);
      if (!files.has(key)) files.set(key, new Uint8Array(wide ** 2));
      const to = files.get(key);
      const [x0, y0] = [left - column * width + EDGE, top - row * width + EDGE];
      for (let y = Math.max(0, -y0); y < Math.min(size, wide - y0); y++) for (let x = Math.max(0, -x0); x < Math.min(size, wide - x0); x++) to[(y0 + y) * wide + x0 + x] = small[y * size + x];
    }
  }
}

/** Masts in a country where a war is fought never count. */
const outside = (none) => ({ lat, lon }) => { const [column, row] = toMap(lon, lat).map((at) => Math.floor(at * WORLD)); return !isInside(none, column, row); };

/**
 * First job: what a network has around each hexagon of about 250 km2. Gives [[hexagon, masts, km2 with an answer], ...], where both numbers are those of the
 * hexagon and the six around it, for every hexagon that has a mast of the network in one of them.
 */
export function measureNetwork({ n }, { folder, none, notGood }) {
  const masts = readMasts(folder, n).filter(outside(none));
  const disks = new Map();
  const around = (cell) => disks.get(cell) ?? disks.set(cell, gridDisk(cell, 1)).get(cell);
  const found = new Map(); // hexagon -> { masts: a set of numbers, area }
  for (const { number, cell } of masts) for (const near of around(cell)) (found.get(near) ?? found.set(near, { masts: new Set(), area: 0 }).get(near)).masts.add(number);

  const areas = new Map();
  for (const [number, { value }] of drawNetwork(masts, readAntennas(folder, n), { none, notGood })) {
    const [left, top] = [(number % COUNT) * TILE, Math.floor(number / COUNT) * TILE];
    for (let y = 0; y < TILE; y += BLOCK) for (let x = 0; x < TILE; x += BLOCK) {
      let dots = 0;
      for (let j = 0; j < BLOCK; j++) for (let i = 0; i < BLOCK; i++) dots += value[(y + j) * TILE + x + i] > 0;
      if (!dots) continue;
      const [lon, lat] = toEarth((left + x + BLOCK / 2) / WORLD, (top + y + BLOCK / 2) / WORLD);
      const cell = latLngToCell(lat, lon, REGION);
      areas.set(cell, (areas.get(cell) ?? 0) + dots * ((40075.017 / WORLD) * Math.cos((lat * Math.PI) / 180)) ** 2);
    }
  }
  for (const [cell, area] of areas) for (const near of around(cell)) if (found.has(near)) found.get(near).area += area;
  return [...found].map(([cell, { masts: { size }, area }]) => [cell, size, area]);
}

/**
 * Second job: the grids of a network from the masts that count, which are those in the hexagons `shown`. Gives { close: [[number of the tile, packed grid,
 * squares with a colour]], far: [[number of the file, packed grid]], count, masts, old }, and writes the masts into counted/<n>.csv.
 */
export function drawGrids({ n, id, shown }, { folder, none, notGood }) {
  const cells = new Set(shown);
  const masts = readMasts(folder, n).filter(outside(none)).filter(({ cell }) => cells.has(cell));
  writeFileSync(join(folder, `counted/${n}.csv`), masts.map(({ lat, lon, samples, spread, year }) => `${id},${lat},${lon},${samples},${spread},${year}\n`).join(''));
  const tiles = drawNetwork(masts, readAntennas(folder, n), { none, notGood });
  const pack = (grid) => gzipSync(grid, { level: 1 }); // packed, because the grids of all networks at once are more than a gigabyte
  const count = { dots: 0, other: 0 };
  const files = new Map();
  const close = [...tiles.keys()].map((number) => {
    const { grid, squares } = smoothed(withNeighbours(tiles, number), count);
    putFar(files, half(half(part(grid, TILE + 2 * EDGE, EDGE, EDGE, TILE), TILE), TILE / 2), number);
    return [number, pack(grid), squares];
  });
  return { close, far: [...files].filter(([, grid]) => grid.some(Boolean)).map(([key, grid]) => [key, pack(grid)]), count, masts: masts.length, old: masts.filter(({ year }) => year < 2020).length };
}

/** Third job: writes files, each { path, head, grids }, and gives their sizes. */
export const writeFiles = (files) => files.map(({ path, head, grids }) => writeTile(path, head, ...grids.map((grid) => gunzipSync(grid))));
