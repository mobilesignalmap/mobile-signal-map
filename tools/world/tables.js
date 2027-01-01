// Rows for the downloads with the website's data on each town (see ../release.js). Everything is read from the finished files in data/ with
// the page's own functions. The Philippines isn't included, because it has more detailed tables by barangay.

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

const HERE = 12; // digits of the squares in signal/here/. A file has 65,536 of them
const LISTS = 65536;
const ANSWERS = ['unknown', '4g', 'good']; // the levels of the page

const signal = (data, name) => readTile(join(data, 'world/signal', `${name}.bin.gz`));

/**
 * All towns outside the Philippines, in the order of their files: [{ row, really, id, lat, lon, people, square, isLeft }].
 * withOurs: also those in the Philippines.
 * row: the first columns of every table. Country and region are empty where the page doesn't show them.
 * really: the country, also where the page doesn't show it. square: name of the smallest square at the center of the town.
 * isLeft: whether networks aren't shown there, because of an armed conflict or attacks on cell towers.
 */
function townsOf(data, withOurs = false) {
  const left = new Set(signal(data, 'index').head.leftOut);
  const folder = join(data, 'world/towns/near');
  return readdirSync(folder).filter((file) => file.endsWith('.json.gz')).sort().flatMap((file) => {
    const { regions, towns } = readPacked(join(folder, file));
    return towns.map(([town, n, lat, lon, people, id]) => {
      // The third value is the country where the page doesn't show one. If that's missing too, networks aren't shown.
      const [country, region, really = country] = regions[n];
      return { row: [country, region, town, id], really, id, lat, lon, people, square: squareKey(lat, lon), isLeft: !really || left.has(really) };
    }).filter(({ square, really }) => square.startsWith(file.split('.')[0]) && (withOurs || really !== COUNTRY.toUpperCase())); // the file also has towns of the squares around it
  });
}

/** Number of towns outside the Philippines, or in one country as shown on the page. */
export const townCount = (data, only) => townsOf(data).filter(({ row: [country] }) => !only || country === only).length;

/** Yields every town with the file of the square around it, or null if there's none, and the name of the square. path(name): path of the file. */
function* withFiles(towns, path) {
  for (const [name, some] of Map.groupBy(towns, ({ square }) => square.slice(0, 8))) {
    const file = existsSync(path(name)) ? readTile(path(name)) : null;
    for (const town of some) yield [town, file, name];
  }
}

const where = ({ lat, lon, people }) => [lat, lon, people];
/** Sorts by country, region, town, ID and the column after them. release-check.js expects this order. */
const inOrder = (rows) => rows.map((row) => [row.slice(0, 5).join(' '), row]).sort(([a], [b]) => (a < b ? -1 : 1)).map(([, row]) => row);

/** The networks that the page shows at each town, with their labels: country, region, town, ID, network, answer, latitude, longitude,
 *  people. */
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

/** The speeds around the center of each town, by the rule of the page: country, region, town, ID, internet, download, upload, tests, devices,
 *  width of the area in km, latitude, longitude, people. If a town has no speed, the page shows the nearest place that has one. That isn't
 *  the speed of the town, so it's not included here. */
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

/** 5G detected in or near a town: country, region, town, ID, network or "unknown", newest month, latitude, longitude, people. */
export function fivegRows(data) {
  const folder = join(data, 'world/5g');
  const tests = Object.assign({}, ...readdirSync(folder).filter((file) => file.endsWith('.json.gz')).map((file) => readPacked(join(folder, file))));
  return inOrder(townsOf(data).filter(({ id, isLeft }) => tests[id] && !isLeft).flatMap((town) => tests[town.id].map(([network, month]) => [...town.row, network, month, ...where(town)])));
}

/** Returns (hexagon) => whether networks aren't shown there, because the nearest town to its center is in a country in leftOut or has no
 *  country in the files. */
export function leftOutAt(data) {
  const rows = rowsOfCountries(townsOf(data, true).map(({ lat, lon, isLeft }) => ({ lat, lon, country: isLeft ? 'left' : 'other' })), ['left']);
  return (cell) => isInside(rows, ...squareAt(...cellToLatLng(cell), 16));
}

/** The list of networks, one row per entry: network, countries, name, codes, source, date on which the source was read. */
export const networkRows = () => readJson(root, 'networks/world.json').networks.map(({ name, countries, codes, source, checked }) => [idOf(name), countries.join(' '), name, codes.join(' '), source, checked])
  .sort((a, b) => (`${a[0]} ${a[1]}` < `${b[0]} ${b[1]}` ? -1 : 1));
