// The towns of GeoNames, and what may stand beside their names.

import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { readJson } from '../lib/files.js';
import { isInside, polygonsOf, rowsInside } from '../lib/land.js';
import { sourceFile } from '../lib/sources.js';
import { squareAt } from '../lib/tiles.js';

const SMALLEST = 16; // figures of the smallest squares, as in lib/tiles.js
const GONE = new Set(['PPLQ', 'PPLW', 'PPLH', 'PPLCH']); // left, destroyed, or only in history

/** To about 10 m, as in the files of the page: so the tools and the page find the same nearest town. */
const degrees = (text) => Number(Number(text).toFixed(4));

/** The lines of a table of GeoNames, as lists of texts. */
const lines = (text) => text.split('\n').filter(Boolean).map((line) => line.split('\t'));

/** Every place with 1,000 people or more, and smaller seats of a government: [{ id, name, others, lat, lon, country, region, people, zone, part }]. part: it is
 *  a part of a town. */
export async function readTowns() {
  const zip = await sourceFile('towns');
  const { stdout, status, error } = spawnSync('unzip', ['-p', zip], { maxBuffer: 2 ** 28 });
  if (error || status !== 0) throw new Error(`${zip} could not be unpacked. Is unzip installed?`);
  return townsOf(stdout.toString(), readFileSync(await sourceFile('regions'), 'utf8'));
}

export function townsOf(towns, regions) {
  const names = new Map(lines(regions).map(([code, name]) => [code, name]));
  return lines(towns).filter((row) => !GONE.has(row[7])).map(([id, name, ascii, others, lat, lon, , kind, country, , region, , , , people, , , zone]) => ({
    id: Number(id), name, others: [ascii, ...others.split(',')].filter(Boolean), lat: degrees(lat), lon: degrees(lon), country, region: names.get(`${country}.${region}`) ?? '', people: Number(people), zone, part: kind === 'PPLX',
  }));
}

const CLOSE = 4; // dots of about 600 m. The outlines are not exact, and a town at a coast can lie outside of them

// Natural Earth's list of disputed areas also has whole countries and towns that somebody else claims, a place that is only
// leased, and two islands in the Danube beside Vukovar, on which there is no town. A town there keeps its country.
const KEPT = ['Baykonur', 'Belize', 'Ceuta', 'Courantyne Headwaters', 'Gibraltar', 'Israel', 'Kosovo', 'Mayotte', 'Melilla', 'Taiwan', 'Vukovar Island', 'West of Essequibo River', 'Šarengrad Island'];
// Two groups in the open sea of which the outlines do not have every island. There the whole box around them counts.
const GROUPS = ['Paracel Is.', 'Spratly Is.'];
// But they stand without a region, because some of those names are disputed too, such as "Taiwan" or "Fujian" in Taiwan, or the "Northern District" of Israel, which has the Golan in it.
const WITHOUT_REGION = new Set(['BZ', 'GI', 'GY', 'IL', 'TW', 'XK', 'YT']);

/** One polygon: the box around some. */
function boxAround(polygons) {
  const points = polygons.flat(2);
  const [west, east, south, north] = [0, 1].flatMap((i) => { const all = points.map((point) => point[i]); return [Math.min(...all), Math.max(...all)]; });
  return [[[[west, south], [east, south], [east, north], [west, north]]]];
}

/** Gives a function ({ lat, lon, country, region }) => [country, region], as they may stand beside the name of a town. Both are empty in or beside every other
 *  disputed area of Natural Earth, such as Crimea, the West Bank or Kashmir: that is our rule, and no rule here is neutral (see docs/design.md). A country at
 *  war is named like every other one. */
export async function namesBeside() {
  const { features } = readJson(await sourceFile('disputed'));
  const nameOf = ({ properties: { BRK_NAME: name } }) => name.replace('\ufeff', '');
  const missing = [...KEPT, ...GROUPS].filter((name) => !features.some((one) => nameOf(one) === name));
  if (missing.length) throw new Error(`Natural Earth has no disputed area with the name ${missing.join(', ')}. Look at ${import.meta.filename}.`);
  const rows = rowsInside(features.filter((one) => !KEPT.includes(nameOf(one))).flatMap((one) => (GROUPS.includes(nameOf(one)) ? boxAround(polygonsOf([one])) : polygonsOf([one]))));
  const steps = [-CLOSE, 0, CLOSE];
  return ({ lat, lon, country, region }) => {
    const [column, row] = squareAt(lat, lon, SMALLEST);
    if (steps.some((down) => steps.some((across) => isInside(rows, column + across, row + down)))) return ['', ''];
    return [country, WITHOUT_REGION.has(country) ? '' : region];
  };
}
