// Finds the masts of the country in the final export of the Mozilla Location Service: build/ph/masts.ndjson, one line for each mast, and
// build/ph/antennas.ndjson.
//   node tools/masts.js
// Needs DuckDB (see lib/duckdb.js) and downloads 1.6 GB the first time.
//
// One row of the export is one antenna (cell). Its position is the average of the places where phones heard it, so it lies
// somewhere in front of the antenna, not at the mast. A 4G cell number divided by 256 is the number of the mast's radio
// (eNodeB). Its antennas point in different directions, so their positions lie around the mast.
//
// The mast is put in the middle of them: we take the median position, leave out the antennas that are more than 2.5 times
// as far from it as half of them are (wrong readings can be hundreds of km off), and average the others.
//
// Some radios serve antennas in towns far from each other. The middle of those is an empty place. So a mast is "far" when
// half of its antennas or more lie farther than FAR_KM from its point, and is not used.

import { mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { COUNTRY } from '../site/js/country.js';
import { quote, readLines, runSql } from './lib/duckdb.js';
import { readJson } from './lib/files.js';
import { isStarted } from './lib/main.js';
import { root, sourceFile } from './lib/sources.js';

/** The columns of the export, for read_csv in DuckDB. */
export const EXPORT_COLUMNS = `{
  radio: 'varchar', mcc: 'int', net: 'int', area: 'bigint', cell: 'bigint', unit: 'int', lon: 'double', lat: 'double',
  range: 'bigint', samples: 'bigint', changeable: 'int', created: 'bigint', updated: 'bigint', averageSignal: 'int' }`;

const FAR_KM = 3;
export const mastsFile = join(root, 'build', COUNTRY, 'masts.ndjson');
export const antennasFile = join(root, 'build', COUNTRY, 'antennas.ndjson');

/** Writes a line for each mast: { mcc, network, antennas, samples, year, lat, lon, spread, far }. codes: [[mcc, mnc, network]]. */
export function findMasts({ mozilla, codes, masts, antennas }) {
  mkdirSync(dirname(masts), { recursive: true });
  runSql(`
    create table antenna as
      select mcc, network, net, cell // 256 as mast, lat, lon, samples, year(to_timestamp(updated)) as year
      from read_csv(${quote(mozilla)}, header = true, columns = ${EXPORT_COLUMNS})
      join (values ${codes.map(([mcc, mnc, network]) => `(${mcc}, ${mnc}, ${quote(network)})`)}) as wanted(mcc, net, network) using (mcc, net)
      where radio = 'LTE';
    create table middle as
      select mcc, net, mast, median(lat) as lat0, median(lon) as lon0 from antenna group by all;
    -- East and north of the middle, in km.
    create table near as
      select *, (lon - lon0) * 111.32 * cos(radians(lat0)) as x, (lat - lat0) * 111.32 as y from antenna join middle using (mcc, net, mast);
    create table spread as
      select mcc, net, mast, median(sqrt(x * x + y * y)) as half from near group by all;
    copy (
      with kept as (
        select mcc, net, mast, avg(x) as x, avg(y) as y from near join spread using (mcc, net, mast)
        where sqrt(x * x + y * y) <= 2.5 * half + 0.05 group by all
      )
      select mcc, network, count(*) as antennas, sum(samples)::int as samples, max(year) as year,
        round(lat0 + kept.y / 111.32, 5) as lat, round(lon0 + kept.x / 111.32 / cos(radians(lat0)), 5) as lon,
        round(median(sqrt((near.x - kept.x) ** 2 + (near.y - kept.y) ** 2)), 3) as spread, spread > ${FAR_KM} as far
      from near join kept using (mcc, net, mast) group by mcc, network, net, mast, lat0, lon0, kept.x, kept.y order by mcc, network, net, mast
    ) to ${quote(masts)} (format json);
    ${antennas ? `copy (select network, lat, lon from antenna order by all) to ${quote(antennas)} (format json);` : ''}`);
  return readLines(masts);
}

if (isStarted(import.meta.url)) {
  const { networks } = readJson(root, 'networks', `${COUNTRY}.json`);
  const codes = networks.flatMap(({ id, codes }) => codes.map((code) => [...code.split('-').map(Number), id]));
  const masts = findMasts({ mozilla: await sourceFile('mozilla'), codes, masts: mastsFile, antennas: antennasFile });
  const count = (list) => `${list.length} masts (${networks.map(({ id, name }) => `${name} ${list.filter(({ network }) => network === id).length}`).join(', ')})`;
  console.log(`${count(masts)}. Not used, because half of the antennas or more are farther than ${FAR_KM} km from the point: ${count(masts.filter(({ far }) => far))}.`);
}
