// Estimates the 4G signal of each network from the towers that phones recorded. Writes data/ph/grid.json and data/ph/grid/ for the map, and
// build/ph/estimate.ndjson, with one line per hexagon that touches land, for the downloads and proof/.
//   node tools/estimate.js
// Run tools/places.js and tools/masts.js first. docs/method.md explains the method, and lib/strength.js has the constants.

import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';
import { cellToLatLng } from 'h3-js';
import { COUNTRY } from '../site/js/country.js';
import { toMap } from '../site/js/projection.js';
import { LIMITS, spline } from '../site/js/strength.js';
import { quote, readLines, rowsOf } from './lib/duckdb.js';
import { readJson, writeText } from './lib/files.js';
import { isStarted } from './lib/main.js';
import { around } from './lib/near.js';
import { root } from './lib/sources.js';
import { REACH_KM, estimate } from './lib/strength.js';
import { antennasFile, mastsFile } from './masts.js';

export const RES = 8; // hexagons of about 0.7 km2
export const estimateFile = join(root, 'build', COUNTRY, 'estimate.ndjson');

/** Every hexagon that touches land, sorted. */
const landCells = (towns) => rowsOf('select distinct h3_h3_to_string(cell) as cell from (from touch union all from middle) order by cell', `
  create table town as from read_json(${quote(towns)}, maximum_object_size = 100000000, columns = {
    barangays: 'struct(code varchar, center double[])[]', shapes: 'struct(features struct(id varchar, geometry json)[])' });
  create table shape as select st_aswkb(unnest(st_dump(st_geomfromgeojson(f.geometry))).geom) as shape from (select unnest(shapes.features) as f from town);
  create table touch as select distinct unnest(h3_polygon_wkb_to_cells_experimental(shape, ${RES}, 'overlap')) as cell from shape;
  create table middle as select h3_latlng_to_cell(b.center[2], b.center[1], ${RES}) as cell from (select unnest(barangays) as b from town);`).map(({ cell }) => cell);

/** Returns (network, lat, lon) => dBm, or null for "Not enough data". A place needs both a tower and an antenna of the network within reach:
 *  the position of a tower is calculated, while that of an antenna is where phones were. */
export function estimator(masts, antennas) {
  const finder = (list) => {
    const finders = new Map([...Map.groupBy(list, ({ network }) => network)].map(([network, some]) => [network, around(some, REACH_KM)]));
    return (network, lat, lon) => finders.get(network)?.(lat, lon) ?? [];
  };
  const [mastsNear, antennasNear] = [finder(masts), finder(antennas)];
  return (network, lat, lon) => (antennasNear(network, lat, lon).length ? estimate(mastsNear(network, lat, lon)) : null);
}

// The grids use the map's projection, with pixels about 600 m wide and one byte per pixel. Each network has its own file, and so does the
// land, so the browser only loads what the map shows. 0 is "Not enough data". -108 dBm is 100 and each dBm adds 5, which makes -98 dBm,
// where "Good signal likely" starts, 150. The color ends at 50, halfway to 0.
const value = (dbm) => (dbm === null ? 0 : 100 + 5 * (dbm + 108));
const STEP = 4; // rounding to steps of 4 makes the files a sixth smaller

const WORLD = 65536;
const MARGIN = 64; // pixels around the land
const LAND_M = 1500; // pixels this close to a land hexagon count as land. Slightly too much, but the basemap's water covers the rest
const BLUR_M = 300;
const ROUNDS = 4;

/** Draws the hexagons as smooth grids. cells: [{ cell, dbm: [one per network, or null] }]. Returns the frame, the land, one grid per network,
 *  and `other`, how often the map and the estimate differ. */
export function drawGrids(cells) {
  const count = cells[0].dbm.length;
  const dots = cells.map(({ cell, dbm }) => {
    const [lat, lon] = cellToLatLng(cell);
    const [x, y] = toMap(lon, lat);
    return { x: x * WORLD, y: y * WORLD, metres: (40075017 / WORLD) * Math.cos((lat * Math.PI) / 180), values: dbm.map(value) };
  });
  const least = (key) => Math.floor(dots.reduce((a, dot) => Math.min(a, dot[key]), Infinity)) - MARGIN;
  const most = (key) => Math.ceil(dots.reduce((a, dot) => Math.max(a, dot[key]), 0)) + MARGIN;
  const [left, top] = [least('x'), least('y')];
  const [width, height] = [most('x') - left, most('y') - top];

  // Weights of the hexagons around each pixel. Hexagons at sea aren't in the average, so they don't weaken the signal along the coast.
  const near = dots.flatMap(({ x, y, metres }, k) => {
    const reach = Math.ceil(LAND_M / metres);
    const found = [];
    for (let row = Math.floor(y - top) - reach; row <= y - top + reach; row++) {
      for (let column = Math.floor(x - left) - reach; column <= x - left + reach; column++) {
        const away = Math.hypot(column + 0.5 - (x - left), row + 0.5 - (y - top)) * metres;
        if (away <= LAND_M) found.push([k, row * width + column, Math.exp(-(away ** 2) / (2 * BLUR_M ** 2))]);
      }
    }
    return found;
  });
  const weight = new Float32Array(width * height);
  for (const [, at, share] of near) weight[at] += share;

  const blend = (wanted) => {
    const sum = new Float32Array(width * height);
    for (const [k, at, share] of near) sum[at] += share * wanted[k];
    return Uint8Array.from(sum, (total, at) => (total > 0 ? Math.min(255, Math.round(total / weight[at] / STEP) * STEP) : 0));
  };

  /** Reads the smooth grid at the center of a hexagon, like levelAt in site/js/strength.js. */
  const read = (grid, { x, y }) => {
    const [column, row] = [Math.floor(x - left - 0.5), Math.floor(y - top - 0.5)];
    const [across, down] = [spline(x - left - 0.5 - column), spline(y - top - 0.5 - row)];
    let sum = 0;
    for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) sum += across[i] * down[j] * grid[(row + j - 1) * width + column + i - 1];
    return sum;
  };

  const level = (sum) => LIMITS.filter((from) => sum >= from).length;
  let other = 0;
  const grids = Array.from({ length: count }, (_, n) => {
    // Blending moves a quarter of the better hexagons down one level. To correct that, the smooth grid is read back at every hexagon, the
    // difference is added, and it's blended again. After four rounds the map matches the estimate nearly everywhere. `other` counts the rest.
    const wanted = dots.map(({ values }) => values[n]);
    let grid = blend(wanted);
    for (let round = 0; round < ROUNDS; round++) {
      dots.forEach((dot, k) => { wanted[k] += 0.8 * (dot.values[n] - read(grid, dot)); });
      grid = blend(wanted);
    }
    other += dots.filter((dot) => level(dot.values[n]) !== level(read(grid, dot))).length;
    return grid;
  });
  return { frame: { world: WORLD, left, top, width, height }, land: Uint8Array.from(weight, (total) => (total ? 255 : 0)), grids, other };
}

if (isStarted(import.meta.url)) {
  const folder = join(root, 'data', COUNTRY);
  const { networks } = readJson(root, 'networks', `${COUNTRY}.json`);
  const masts = readLines(mastsFile);
  const says = estimator(masts.filter(({ far }) => !far), readLines(antennasFile));
  const cells = landCells(join(folder, 'town/*.json')).map((cell) => ({ cell, dbm: networks.map(({ id }) => says(id, ...cellToLatLng(cell))) }));
  writeText(estimateFile, cells.map(({ cell, dbm }) => `${JSON.stringify({ cell, ...Object.fromEntries(networks.map(({ id }, n) => [id, dbm[n]])) })}\n`).join(''));

  const { frame, land, grids, other } = drawGrids(cells);
  mkdirSync(join(folder, 'grid'), { recursive: true });
  const save = (name, grid) => writeFileSync(join(folder, `grid/${name}.bin.gz`), gzipSync(grid, { level: 9 }));
  save('land', land);
  networks.forEach(({ id }, n) => save(id, grids[n]));

  // Share of the network's towers last seen before 2020. The legend mentions it if it's over 0.25 (site/js/strength.js).
  const before2020 = (id) => {
    const years = masts.filter(({ network, far }) => network === id && !far).map(({ year }) => year);
    return Number((years.filter((year) => year < 2020).length / years.length).toFixed(2));
  };
  const list = networks.map(({ id, name }, n) => ({ id, name, cells: cells.filter(({ dbm }) => dbm[n] !== null).length, before2020: before2020(id) }));
  writeText(join(folder, 'grid.json'), `${JSON.stringify({
    about: 'Estimated 4G signal, from the antennas phones recorded for the Mozilla Location Service. Public domain.', until: '2024-03', ...frame, networks: list,
  }, null, 1)}\n`);
  console.log(`${cells.length} hexagons on land. With an estimate: ${list.map(({ name, cells: some }) => `${name} ${some}`).join(', ')}`);
  console.log(`The smoothed map differs from the estimate at the hexagon center in ${other} cases.`);
}
