// What the website says about each town of the world, as rows for the downloads (see ../release.js). Nothing is worked out here: it is all read from the finished
// files in data/, with the functions of the page.
//
// The Philippines is not in these rows. Its own tables say more, for each barangay.

import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { cellToLatLng } from 'h3-js';
import { COUNTRY } from '../../site/js/country.js';
import { squareKey } from '../../site/js/speeds.js';
import { levelIn, speedAround, withArea } from '../../site/js/world.js';
import { readJson } from '../lib/files.js';
import { isInside } from '../lib/land.js';
import { root } from '../lib/sources.js';
import { placeOf, readPacked, readTile, squareAt } from '../lib/tiles.js';
import { idOf } from '../lib/world.js';
import { rowsOfCountries } from './countries.js';

const HERE = 12; // figures of the squares in signal/here/, and 65,536 of them in a file
const LISTS = 65536;
const ANSWERS = ['unknown', '4g', 'good']; // the levels of the page

const signal = (data, name) => readTile(join(data, 'world/signal', `${name}.bin.gz`));

/** Every town of GeoNames outside of the Philippines, or with it, by the files they lie in: [{ row, id, lat, lon, people, square, isLeft }]. row: how each of the tables begins,
 *  with an empty country and region where the page leaves them out. square: the name of the small one around the middle of the town. isLeft: in a country where we
 *  show no networks because of a war. */
function townsOf(data, withOurs = false) {
  const left = new Set(signal(data, 'index').head.leftOut);
  const folder = join(data, 'world/towns/near');
  return readdirSync(folder).filter((file) => file.endsWith('.json.gz')).sort().flatMap((file) => {
    const { regions, towns } = readPacked(join(folder, file));
    return towns.map(([town, n, lat, lon, people, id]) => {
      // The third one is the country where we say nothing about it. When there is not even that, we do not know, so we show no networks.
      const [country, region, really = country] = regions[n];
      return { row: [country, region, town, id], really, id, lat, lon, people, square: squareKey(lat, lon), isLeft: !really || left.has(really) };
    }).filter(({ square, really }) => square.startsWith(file.split('.')[0]) && (withOurs || really !== COUNTRY.toUpperCase())); // towns of the next square are in the file too
  });
}

/** How many towns there are outside of the Philippines, or in one country as the page names it. */
export const townCount = (data, only) => townsOf(data).filter(({ row: [country] }) => !only || country === only).length;

/** Every town with the file of the square around it, or null when there is none. path(name) is where that lies. */
function* withFiles(towns, path) {
  for (const [name, some] of Map.groupBy(towns, ({ square }) => square.slice(0, 8))) {
    const file = existsSync(path(name)) ? readTile(path(name)) : null;
    for (const town of some) yield [town, file, name];
  }
}

const where = ({ lat, lon, people }) => [lat, lon, people];
/** By country, region, town and its number, and then the column after them. release-check.js looks for the same order. */
const inOrder = (rows) => rows.map((row) => [row.slice(0, 5).join(' '), row]).sort(([a], [b]) => (a < b ? -1 : 1)).map(([, row]) => row);

/** The networks that the page shows at each town, and its word for each: country, region, town, number, network, answer, latitude, longitude, people. */
export function signalRows(data) {
  const lists = new Map(signal(data, 'index').head.here.map((name) => [name, signal(data, `here/${name}`)]));
  const networksAt = (square) => {
    const list = lists.get(square.slice(0, 4));
    if (!list) return [];
    const [column, row] = placeOf(square.slice(4, HERE));
    const at = row * 256 + column;
    return list.head.sets[list.bytes[at] + 256 * list.bytes[LISTS + at] - 1]?.map((n) => list.head.networks[n]) ?? [];
  };
  const rows = [];
  for (const [town, file, name] of withFiles(townsOf(data).filter(({ isLeft }) => !isLeft), (name) => join(data, `world/signal/16/${name}.bin.gz`))) {
    for (const network of networksAt(town.square)) rows.push([...town.row, network, ANSWERS[levelIn(file, network, name, town.lon, town.lat)], ...where(town)]);
  }
  return inOrder(rows);
}

/** The measured speeds around the middle of each town, by the rule of the page: country, region, town, number, internet, download, upload, tests, phones, how wide the area
 *  is in km, latitude, longitude, people. The page also names the nearest place with a speed when a town has none. That is not the speed of the town, so it is not here. */
export function speedRows(data) {
  const towns = townsOf(data);
  const rows = [];
  for (const [set, internet] of [['mobile', 'mobile'], ['home', 'wifi']]) {
    for (const [town, file] of withFiles(towns, (name) => join(data, `ookla/world/${set}/16/${name}.bin.gz`))) {
      const speed = file && speedAround(file, town.square);
      if (speed) rows.push([...town.row, internet, speed.down, speed.up, speed.tests, speed.phones, withArea(speed).km.toFixed(1), ...where(town)]);
    }
  }
  return inOrder(rows);
}

/** Phones that showed 5G in or near a town: country, region, town, number, network or "unknown", newest month, latitude, longitude, people. */
export function fivegRows(data) {
  const folder = join(data, 'world/5g');
  const tests = Object.assign({}, ...readdirSync(folder).filter((file) => file.endsWith('.json.gz')).map((file) => readPacked(join(folder, file))));
  return inOrder(townsOf(data).filter(({ id, isLeft }) => tests[id] && !isLeft).flatMap((town) => tests[town.id].map(([network, month]) => [...town.row, network, month, ...where(town)])));
}

/** Gives a function (hexagon) => whether we show no networks there because of a war: in the country of the town nearest to its middle, or where the files do not say the country. */
export function leftOutAt(data) {
  const rows = rowsOfCountries(townsOf(data, true).map(({ lat, lon, isLeft }) => ({ lat, lon, country: isLeft ? 'left' : 'other' })), ['left']);
  return (cell) => isInside(rows, ...squareAt(...cellToLatLng(cell), 16));
}

/** Our own list of the networks, a row for each line: network, countries, name, codes, source, the day on which the source was read. */
export const networkRows = () => readJson(root, 'networks/world.json').networks.map(({ name, countries, codes, source, checked }) => [idOf(name), countries.join(' '), name, codes.join(' '), source, checked])
  .sort((a, b) => (`${a[0]} ${a[1]}` < `${b[0]} ${b[1]}` ? -1 : 1));
