// In which towns of the world phones showed 5G: data/world/5g/<6 figures>.json.gz, { number of the town at GeoNames: [[network, newest month], ...] }.
//   node tools/world/fiveg.js
// Needs `unzip`, and reads the tables of RTR-Netztest since 2025 the first time (see ../lib/netztest.js).
//
// It is a fact and never a gap: people run this test only in some places. We publish the town, the network and the newest month, and never a point, a day, a
// phone or a number of tests.
//
// iPhones do not tell the network. A town that has only such tests gets one line, ["unknown", newest month].

import { rmSync } from 'node:fs';
import { join } from 'node:path';
import { rowsOf } from '../lib/duckdb.js';
import { isStarted } from '../lib/main.js';
import { around } from '../lib/near.js';
import { netztest } from '../lib/netztest.js';
import { root } from '../lib/sources.js';
import { sizes, squareAt, tileName, writePacked } from '../lib/tiles.js';
import { readWorld } from '../lib/world.js';
import { readTowns } from './geonames.js';

export const FILE = 6; // figures of the names of the files
export const SINCE = '2025-01'; // the page says this month too: world.fiveg.nothing in site/i18n/
const FAR_M = 1000; // a position less exact than this may be in another town
const NEAR_KM = 5; // "in or near" a town
const UNKNOWN = -1; // in place of the number of a network

/**
 * tests: [{ network: '262-01' or null, month, lat, lon }]. world: what readWorld() gives. Gives { name of the file: { town: [[network, month], ...] } }.
 *
 * A code counts only beside a town of a country that uses it: elsewhere the position is wrong. Where two networks share it, it does not say which of them it
 * was. But AT&T and Liberty share one only on paper: the first uses it in the United States, the other in Puerto Rico. Nothing is said in the countries that
 * we leave out, also not about the networks on the other side of their borders.
 */
export function townsWith5g(tests, towns, { networks, codes, lines, leftOut }) {
  const byCode = Map.groupBy(codes, ({ mcc, mnc }) => `${mcc}-${mnc}`);
  const near = around(towns, NEAR_KM);
  const right = tests.flatMap(({ network, month, lat, lon }) => {
    if (!network) return [{ lat, lon, month, network: UNKNOWN }];
    const wanted = byCode.get(network.split('-').map(Number).join('-'));
    if (!wanted) return [];
    const countries = new Set(near(lat, lon).map(({ country }) => country));
    const here = new Set(wanted.filter(({ line }) => lines[line].some((country) => countries.has(country))).map((one) => one.network));
    return here.size ? [{ lat, lon, month, network: here.size === 1 ? [...here][0] : UNKNOWN }] : [];
  });
  const find = around(right, NEAR_KM);
  const files = {};
  for (const { id, lat, lon, country } of towns) {
    if (leftOut.includes(country)) continue;
    const newest = new Map();
    for (const { network, month } of find(lat, lon)) if (month > (newest.get(network) ?? '')) newest.set(network, month);
    if (newest.size > 1) newest.delete(UNKNOWN);
    if (newest.size) (files[tileName(...squareAt(lat, lon, FILE), FILE)] ??= {})[id] = [...newest].sort(([a], [b]) => a - b).map(([network, month]) => [networks[network]?.id ?? 'unknown', month]);
  }
  return files;
}

if (isStarted(import.meta.url)) {
  const { table } = await netztest({ world: true, since: SINCE });
  const tests = rowsOf(`select network, max(month) as month, round(lat, 3) as lat, round(lon, 3) as lon from ${table}
    where technology = '5G' and accuracy <= ${FAR_M} group by network, round(lat, 3), round(lon, 3) order by all`);
  const files = townsWith5g(tests, await readTowns(), readWorld());
  const out = join(root, 'data/world/5g');
  rmSync(out, { recursive: true, force: true });
  const made = Object.entries(files).sort().map(([name, towns]) => writePacked(join(out, `${name}.json.gz`), towns));
  const all = Object.values(files).flatMap((towns) => Object.values(towns));
  console.log(`5G: from ${tests.length} places, ${all.length} towns, ${all.filter(([[network]]) => network === 'unknown').length} of them without the name of a network. ${sizes(made)}`);
}
