// Writes the towns where phones showed 5G: data/world/5g/<6 digits>.json.gz, { GeoNames ID: [[network, newest month], ...] }.
//   node tools/world/fiveg.js
// Needs DuckDB and `unzip`, and reads the tables of RTR-Netztest since 2025 the first time (see ../lib/netztest.js).
//
// Towns that aren't listed may still have 5G, because people only run this test in some places. Only the town, network and newest month are
// published, never a position, day, phone or number of tests.
//
// iPhones don't report the network. A town that only has such tests gets one entry, ["unknown", newest month].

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

export const FILE = 6; // digits in the file names
export const SINCE = '2025-01'; // this month is also in world.fiveg.nothing in site/i18n/
const FAR_M = 1000; // less accurate positions may be in another town
const NEAR_KM = 5; // "in or near" a town
const UNKNOWN = -1; // instead of the index of a network

/**
 * tests: [{ network: '262-01' or null, month, lat, lon }]. The last argument is from readWorld().
 * Returns { file name: { town: [[network, month], ...] } }.
 *
 * A code only counts near a town of a country that uses it. Elsewhere the position is wrong. If two networks share it there, the network is
 * unknown. AT&T and Liberty share a code, but AT&T uses it in the United States and Liberty in Puerto Rico. The countries in leftOut get no
 * entries, not even for networks from across their borders.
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
  console.log(`5G: ${tests.length} locations, ${all.length} towns, ${all.filter(([[network]]) => network === 'unknown').length} without a network name. ${sizes(made)}`);
}
