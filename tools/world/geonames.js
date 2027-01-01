// Reads the towns of GeoNames, and decides which country and region are shown next to their names.

import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { readJson } from '../lib/files.js';
import { isInside, polygonsOf, rowsInside } from '../lib/land.js';
import { sourceFile } from '../lib/sources.js';
import { squareAt } from '../lib/tiles.js';

const SMALLEST = 16; // digits of the smallest squares, as in lib/tiles.js
const GONE = new Set(['PPLQ', 'PPLW', 'PPLH', 'PPLCH']); // abandoned, destroyed or historical

/** Rounded to about 10 m, as in the website's files, so the tools and the page find the same nearest town. */
const degrees = (text) => Number(Number(text).toFixed(4));

/** The rows of a GeoNames table. */
const lines = (text) => text.split('\n').filter(Boolean).map((line) => line.split('\t'));

/** All places with at least 1,000 people, and smaller seats of government: [{ id, name, others, lat, lon, country, region, people, zone,
 *  part }]. part: whether it's part of a town. */
export async function readTowns() {
  const zip = await sourceFile('towns');
  const { stdout, status, error } = spawnSync('unzip', ['-p', zip], { maxBuffer: 2 ** 28 });
  if (error || status !== 0) throw new Error(`Failed to unpack ${zip}. Check that unzip is installed.`);
  return townsOf(stdout.toString(), readFileSync(await sourceFile('regions'), 'utf8'));
}

export function townsOf(towns, regions) {
  const names = new Map(lines(regions).map(([code, name]) => [code, name]));
  return lines(towns).filter((row) => !GONE.has(row[7])).map(([id, name, ascii, others, lat, lon, , kind, country, , region, , , , people, , , zone]) => ({
    id: Number(id), name, others: [ascii, ...others.split(',')].filter(Boolean), lat: degrees(lat), lon: degrees(lon), country, region: names.get(`${country}.${region}`) ?? '', people: Number(people), zone, part: kind === 'PPLX',
  }));
}

const CLOSE = 4; // pixels of about 600 m. The outlines aren't exact, and a town on the coast can be outside them

// Natural Earth's list of disputed areas also has whole countries and towns that others claim, a place that's only leased, and two islands in
// the Danube near Vukovar that have no town. Towns in these areas keep their country.
const KEPT = ['Baykonur', 'Belize', 'Ceuta', 'Courantyne Headwaters', 'Gibraltar', 'Israel', 'Kosovo', 'Mayotte', 'Melilla', 'Taiwan', 'Vukovar Island', 'West of Essequibo River', 'Šarengrad Island'];
// Two island groups in the open sea. The outlines don't have every island, so the whole box around them counts.
const GROUPS = ['Paracel Is.', 'Spratly Is.'];
// These are shown without a region, because some of the region names are disputed too, such as "Taiwan" or "Fujian" in Taiwan, or the
// "Northern District" of Israel, which includes the Golan.
const WITHOUT_REGION = new Set(['BZ', 'GI', 'GY', 'IL', 'TW', 'XK', 'YT']);

/** The box around some polygons, as a list with one polygon. */
function boxAround(polygons) {
  const points = polygons.flat(2);
  const [west, east, south, north] = [0, 1].flatMap((i) => { const all = points.map((point) => point[i]); return [Math.min(...all), Math.max(...all)]; });
  return [[[[west, south], [east, south], [east, north], [west, north]]]];
}

/** Returns ({ lat, lon, country, region }) => [country, region], as shown next to the name of a town. Both are empty in or near every other
 *  disputed area of Natural Earth, such as Crimea, the West Bank or Kashmir. This is a decision of the project, and no rule for it is neutral
 *  (see docs/design.md). Countries at war are named like all others. */
export async function namesBeside() {
  const { features } = readJson(await sourceFile('disputed'));
  const nameOf = ({ properties: { BRK_NAME: name } }) => name.replace('\ufeff', '');
  const missing = [...KEPT, ...GROUPS].filter((name) => !features.some((one) => nameOf(one) === name));
  if (missing.length) throw new Error(`Natural Earth has no disputed area named ${missing.join(', ')}. Check ${import.meta.filename}.`);
  const rows = rowsInside(features.filter((one) => !KEPT.includes(nameOf(one))).flatMap((one) => (GROUPS.includes(nameOf(one)) ? boxAround(polygonsOf([one])) : polygonsOf([one]))));
  const steps = [-CLOSE, 0, CLOSE];
  return ({ lat, lon, country, region }) => {
    const [column, row] = squareAt(lat, lon, SMALLEST);
    if (steps.some((down) => steps.some((across) => isInside(rows, column + across, row + down)))) return ['', ''];
    return [country, WITHOUT_REGION.has(country) ? '' : region];
  };
}
