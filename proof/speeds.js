// How steady is a measured speed, and does fast internet tell where 5G is?
//   node proof/speeds.js
// Run tools/places.js, tools/speeds.js and tools/fiveg.js first.
//
// 1. We compare the squares of April to June with those of July to September 2026: how many times faster or slower was mobile internet in the same square?
// 2. Of two barangays of one town, is the one on DITO's list of 5G the faster one?
//
// Ookla's data is CC BY-NC-SA 4.0. Only a few numbers come out of it here, no file.

import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { COUNTRY } from '../site/js/country.js';
import { quote, rowsOf } from '../tools/lib/duckdb.js';
import { readJson } from '../tools/lib/files.js';
import { root, sourceFile } from '../tools/lib/sources.js';
import { percent, show } from './shares.js';

const data = join(root, 'data');
const [west, south, east, north] = readJson(data, 'index.json').countries[COUNTRY].bbox;
const tiles = async (id) => `(select quadkey as key, avg_d_kbps as down, devices as phones, tile as square from read_parquet(${quote(await sourceFile(id))})
  where tile_x between ${west} and ${east} and tile_y between ${south} and ${north})`;
show('The same square three months later, by the phones in it (in the quarter with fewer)', rowsOf(`
  select case when phones < 5 then phones::varchar when phones < 7 then '5 to 6' when phones < 10 then '7 to 9' when phones < 15 then '10 to 14'
      when phones < 20 then '15 to 19' when phones < 30 then '20 to 29' when phones < 50 then '30 to 49' when phones < 100 then '50 to 99' else '100 or more' end as phones,
    count(*) as squares, round(exp(median(factor)), 2) as "half of them, times or more", round(exp(quantile_cont(factor, 0.9)), 1) as "one in ten, times or more"
  from (
    select least(a.phones, b.phones) as phones, abs(ln(greatest(a.down, 1) / greatest(b.down, 1))) as factor
    from ${await tiles('ookla-mobile-1')} a join ${await tiles('ookla-mobile')} b using (key)
    where exists (from shape where st_intersects(shape, st_geomfromtext(a.square)))
  ) group by 1 order by min(phones)`, `
  create table shape as select st_makevalid(st_geomfromgeojson(f.geometry)) as shape from (select unnest(shapes.features) as f
    from read_json(${quote(join(data, COUNTRY, 'town/*.json'))}, maximum_object_size = 100000000, columns = { shapes: 'struct(features struct(id varchar, geometry json)[])' }));
  create index around on shape using rtree (shape);`));

const listed = readJson(data, COUNTRY, '5g/facts.json').sources.find(({ id }) => id === 'dito-list');
const onList = new Set(listed.barangays);
const folder = join(data, 'ookla/mobile', COUNTRY, 'town');
let [pairs, faster] = [0, 0];
for (const name of readdirSync(folder).filter((file) => listed.towns.includes(file.slice(0, -5)))) {
  const { true: on = [], false: off = [] } = Object.groupBy(Object.entries(readJson(folder, name).barangays), ([code]) => onList.has(code));
  for (const [, [a]] of on) {
    for (const [, [b]] of off) {
      pairs += 1;
      faster += a > b ? 1 : a === b ? 0.5 : 0;
    }
  }
}
console.log(`\nOf two barangays of one town, the one on DITO's list has the faster mobile internet in ${percent(faster / pairs)} of ${pairs} pairs. A coin has 50%.`);
