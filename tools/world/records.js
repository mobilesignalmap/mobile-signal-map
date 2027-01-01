// The antennas and masts of the networks in networks/world.json, out of the final export of the Mozilla Location Service. signal.js makes the map from them.
//
// The masts are found as in tools/masts.js, in one go for all codes. Then four things decide whether a mast can count at all:
//   - phones heard it more than once, and half of its antennas lie within FAR_KM of its point. Else it could never give an answer (see lib/strength.js)
//   - its code is on the list
//   - one of the countries that use the code is near: its outline or one of its towns touches the hexagon of about 250 km2 around the mast, or one of the six
//     around that. Some records lie in a wrong country, for example those of a German network in the middle of Kenya. The outline alone misses small islands
//   - Ookla has a speed test of the newest quarter in the same square of about 40 km. That is our own rule: we show no networks where Ookla gives out no tests

import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { quote, runSql } from '../lib/duckdb.js';
import { OTHERS } from '../lib/land.js';
import { EXPORT_COLUMNS } from '../masts.js';

const FAR_KM = 3; // as in tools/masts.js
export const REGION = 5; // hexagons of about 250 km2: with the six around it, that is "around here"
const TEST_SIZE = 10; // squares of about 40 km

const square = (size) => [`floor((lon / 360 + 0.5) * ${2 ** size})::int`, `floor((0.5 - asinh(tan(radians(lat))) / (2 * pi())) * ${2 ** size})::int`];

/**
 * Writes into folder: masts/network=<n>/*.csv with number, lat, lon, samples, spread, year. antennas/network=<n>/*.csv with lat, lon. recorded.csv with column
 * and row of each square of about 10 km in which phones recorded any 4G antenna, also of codes that are not on the list. world: what readWorld() gives. towns:
 * [{ lat, lon, country }].
 */
export function readRecords({ mozilla, outlines, tests, towns, world: { codes, lines }, folder }) {
  for (const old of ['masts', 'antennas']) rmSync(join(folder, old), { recursive: true, force: true });
  mkdirSync(folder, { recursive: true });
  const values = (rows) => `(values ${rows.map((row) => `(${row.join(', ')})`).join(', ')})`;
  const townsFile = join(folder, 'towns.csv');
  writeFileSync(townsFile, towns.map(({ country, lat, lon }) => `${country},${lat},${lon}\n`).join(''));
  runSql(`
    set threads = 6; set preserve_insertion_order = false;
    create table export as select mcc, net, cell, lat, lon, samples, year(to_timestamp(updated)) as year
      from read_csv(${quote(mozilla)}, header = true, columns = ${EXPORT_COLUMNS}) where radio = 'LTE' and abs(lat) < 85;
    copy (select distinct ${square(12).join(', ')} from export) to ${quote(join(folder, 'recorded.csv'))} (header false);
    create table code as from ${values(codes.map(({ mcc, mnc, network, line }) => [mcc, mnc, network, line]))} as t(mcc, net, network, line);
    create table used as from ${values(lines.flatMap((countries, line) => countries.map((country) => [line, quote(country)])))} as t(line, country);

    create table antenna as select mcc, net, cell // 256 as mast, lat, lon, samples, year from export semi join code using (mcc, net);
    create table middle as select mcc, net, mast, median(lat) as lat0, median(lon) as lon0 from antenna group by all;
    create table near as select *, (lon - lon0) * 111.32 * cos(radians(lat0)) as x, (lat - lat0) * 111.32 as y from antenna join middle using (mcc, net, mast);
    create table spread as select mcc, net, mast, median(sqrt(x * x + y * y)) as half from near group by all;
    -- Whole millimetres, because the sum of other numbers depends on the order, and that is not the same in every run.
    create table mast as
      with kept as (select mcc, net, mast, avg(x::decimal(12, 6)) as x, avg(y::decimal(12, 6)) as y from near join spread using (mcc, net, mast) where sqrt(x * x + y * y) <= 2.5 * half + 0.05 group by all)
      select mcc, net, mast, sum(samples)::int as samples, max(year) as year, round(lat0 + kept.y / 111.32, 5) as lat, round(lon0 + kept.x / 111.32 / cos(radians(lat0)), 5) as lon,
        round(median(sqrt((near.x - kept.x) ** 2 + (near.y - kept.y) ** 2)), 3) as spread
      from near join kept using (mcc, net, mast) group by mcc, net, mast, lat0, lon0, kept.x, kept.y having sum(samples) > 1;

    create table land as
      with shape as (select case NAME ${Object.entries(OTHERS).map(([name, country]) => `when ${quote(name)} then ${quote(country)}`).join(' ')} else ISO_A2_EH end as country, unnest(st_dump(geom)).geom as shape from st_read(${quote(outlines)}))
      select country, unnest(h3_polygon_wkb_to_cells_experimental(st_aswkb(shape), ${REGION}, 'overlap')) as cell from shape semi join used using (country)
      union select country, h3_latlng_to_cell(lat, lon, ${REGION}) from read_csv(${quote(townsFile)}, header = false, columns = { country: 'varchar', lat: 'double', lon: 'double' });
    create table around as select distinct line, unnest(h3_grid_disk(cell, 1)) as cell from land join used using (country);
    create table tested as select distinct ${square(TEST_SIZE).map((sql, i) => `${sql} as ${'xy'[i]}`).join(', ')} from (select tile_x as lon, tile_y as lat from read_parquet(${quote(tests)}));
    create table good as select mcc, net, mast, lat, lon, samples, spread, year, h3_latlng_to_cell(lat, lon, ${REGION}) as cell from mast
      where spread <= ${FAR_KM} and exists (from tested where x = ${square(TEST_SIZE)[0]} and y = ${square(TEST_SIZE)[1]});
    -- As decimal numbers, or DuckDB writes 0.00002 as 2e-05, and grid.js reads only figures.
    copy (select network, mcc * ${2 ** 20} + mast as number, lat::decimal(9, 5) as lat, lon::decimal(9, 5) as lon, samples, spread::decimal(9, 3) as spread, year from good join code using (mcc, net) semi join around on around.line = code.line and around.cell = good.cell)
      to ${quote(join(folder, 'masts'))} (format csv, header false, partition_by (network));
    copy (select distinct network, lat::decimal(9, 5) as lat, lon::decimal(9, 5) as lon from antenna join code using (mcc, net))
      to ${quote(join(folder, 'antennas'))} (format csv, header false, partition_by (network));`);
  rmSync(townsFile);
}
