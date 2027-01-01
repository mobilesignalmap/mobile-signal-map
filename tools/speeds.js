// Writes the measured speeds from Ookla's open speed test data: data/ookla/mobile/ for mobile internet, data/ookla/home/ for Wi-Fi.
//   node tools/speeds.js
// Run tools/places.js first. Needs DuckDB (see lib/duckdb.js) and downloads 555 MB the first time.
//
// Everything this file writes stays in that one folder, because its licence is not ours: CC BY-NC-SA 4.0. Nobody may use
// it to make money, and whoever changes it must share it under the same licence. No other file may take numbers from it.
//
// The source has one row for each square of about 600 m in which somebody ran a speed test in three months, with the averages
// of all tests there, for all companies together. There are two files, and a new pair comes out every three months. Both have
// tests on phones: "mobile" those over the mobile network, "fixed" those over Wi-Fi. We call the second one "home", because
// home internet is what people look for in it. But it does not say what is behind the Wi-Fi: it also has offices, schools,
// shops, satellite dishes, and boxes with a SIM inside. And a weak Wi-Fi or a cheap plan makes a fast cable look slow.
//
// How many phones make an answer? proof/speeds.js compares April to June with July to September 2026, square by square. This is how
// many times faster or slower mobile internet was in the same square three months later:
//
//   phones in the square              1     2     3     4   5-6   7-9  10-14  20-29  50-99
//   half of the squares            2.26  1.91  1.72  1.65  1.55  1.45   1.34   1.24   1.14  or more
//   one square in ten              10.2   5.7   4.4   3.7   3.1   2.5    2.2    1.8    1.4  or more
//
// From 5 phones on, most squares keep their colour on the map or get the one next to it. 5 phones is also what we ask of people's
// reports. So we never write down a speed that comes from fewer.

import { rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { MIN_PHONES } from '../core/rules.js';
import { COUNTRY } from '../site/js/country.js';
import { quote, rowsOf } from './lib/duckdb.js';
import { writeJson } from './lib/files.js';
import { isStarted } from './lib/main.js';
import { SPEED_MONTHS, credit, licenceOf, notice } from './lib/ookla.js';
import { root, sourceFile } from './lib/sources.js';

// Squares have the names of the Bing Maps tile system, "quadkeys": each figure cuts a square into four, so the first
// 12 figures of a small square are the name of the big one around it.
const SMALL = 16; // about 600 m, as in the source
const BIG = 12; // about 9.5 km. A bigger one says little about a place
const FAR = 10; // about 38 km, only for the map of the whole country
const FILE = 9; // one file covers about 76 km, so a phone needs one to four files

const COAST_KM = 5; // tests on piers and boats count if they are this close to a barangay
const NEAR_KM = 50; // no nearest place from farther away than this
const EDGE = 0.01; // a square that touches a barangay with less than this part is left out: our borders are not that exact

// An average in which some tests count more than others is only as steady as that of fewer phones that count the same
// (Kish's effective sample size). For one square this is the number of phones in it.
const average = (weight) => `
  sum(${weight} * down) / sum(${weight}) as down, sum(${weight} * up) / sum(${weight}) as up,
  sum(${weight} * delay) / sum(${weight}) as delay, sum(tests)::int as tests,
  round(sum(${weight}) ** 2 / sum((${weight}) ** 2 / phones), 6) as phones`;

const speedRows = (tiles, towns) => rowsOf(`
    select 'square' as kind, key as id, null as town, null as km, down, up, delay, tests, phones from square
    union all select 'town', town, town, null, down, up, delay, tests, phones from within_town where phones >= ${MIN_PHONES}
    union all select 'barangay', code, town, null, inside.* exclude (code) from inside join barangay using (code) where phones >= ${MIN_PHONES}
    union all select 'near', code, town, km, near.* from nearest join barangay using (code)
    order by all`, `
  create table barangay as
    select town, id as code, st_makevalid(st_geomfromgeojson(geometry)) as shape, center[id][1] as lon, center[id][2] as lat
    from (select code as town, map(list_transform(barangays, lambda b: b.code), list_transform(barangays, lambda b: b.center)) as center,
        unnest(shapes.features, recursive := true)
      from read_json(${quote(towns)}, maximum_object_size = 100000000, columns = { code: 'varchar',
        barangays: 'struct(code varchar, center double[])[]', shapes: 'struct(features struct(id varchar, geometry json)[])' }));

  -- The part of each square that lies in each barangay.
  create table tile as
    select quadkey as key, avg_d_kbps / 1000 as down, avg_u_kbps / 1000 as up, avg_lat_ms as delay, tests, devices as phones,
      tile_x as lon, tile_y as lat, st_geomfromtext(tile) as square
    from read_parquet(${quote(tiles)}), (select min(st_xmin(shape)) - 1 as west, max(st_xmax(shape)) + 1 as east,
      min(st_ymin(shape)) - 1 as south, max(st_ymax(shape)) + 1 as north from barangay)
    where tile_x between west and east and tile_y between south and north;
  create table part as
    select key, town, code, st_area(st_intersection(shape, square)) / st_area(square) as part
    from tile join barangay on st_intersects(shape, square);
  delete from tile where key not in (select key from part)
    and not exists (from barangay where st_dwithin(shape, square, ${COAST_KM / 111}));

  create table square as
    select key[:size] as key, ${average('tests')} from tile, range(${FAR}, ${SMALL + 1}) as sizes(size) group by all;
  create table inside as
    select code, ${average('tests * part')}
    from (from part where part > 0 qualify part >= least(${EDGE}, max(part) over (partition by code))) join tile using (key)
    group by code;
  create table within_town as
    select town, ${average('tests * part')}
    from (select town, key, least(sum(part), 1) as part from part group by all having sum(part) >= ${EDGE}) join tile using (key)
    group by town;

  -- For the other barangays, the nearest small square with enough phones, from middle to middle.
  create table nearest as
    select code, min(km) as km, arg_min(near, km) as near
    from (select code, struct_pack(down, up, delay, tests, phones) as near,
        sqrt(((tile.lat - barangay.lat) * 110.6) ** 2 + ((tile.lon - barangay.lon) * 111.3 * cos(radians(tile.lat))) ** 2) as km
      from barangay join tile on tile.phones >= ${MIN_PHONES} and tile.lat between barangay.lat - 0.5 and barangay.lat + 0.5
      where code not in (select code from inside where phones >= ${MIN_PHONES}))
    where km <= ${NEAR_KM} group by code;`);

const twoFigures = (number) => Number(number.toPrecision(2)); // more would look more exact than it is

/** Download and upload in Mbps, delay in milliseconds, tests, and phones. */
const speed = ({ down, up, delay, tests, phones }) => [twoFigures(down), twoFigures(up), Math.round(delay), tests, Math.floor(phones)];

/** Writes one of the two folders in data/ookla. Returns how many of each kind it wrote. */
export function makeSpeeds({ tiles, towns, out }) {
  const { licence, ...link } = licenceOf('ookla-mobile');
  const named = `${licence}, see LICENSE.txt in the folder ookla`; // in every file, because files get copied one by one
  const far = { licence: named, squares: {}, few: [] };
  const files = {};
  const places = {};
  const add = (file, row, smallest) => {
    if (row.phones >= MIN_PHONES) file.squares[row.id] = speed(row);
    else if (row.id.length === smallest) file.few.push(row.id);
  };
  const counts = { square: 0, few: 0, town: 0, barangay: 0, near: 0 };
  for (const row of speedRows(tiles, towns)) {
    const { kind, id, town, km } = row;
    if (kind === 'square') {
      if (id.length <= BIG) add(far, row, BIG);
      if (id.length >= BIG) add(files[id.slice(0, FILE)] ??= { licence: named, squares: {}, few: [] }, row, SMALL);
      if (id.length === SMALL) counts[row.phones >= MIN_PHONES ? 'square' : 'few'] += 1;
      continue;
    }
    counts[kind] += 1;
    const place = (places[town] ??= { licence: named, town: null, barangays: {}, near: {} });
    if (kind === 'town') place.town = speed(row);
    if (kind === 'barangay') place.barangays[id] = speed(row);
    if (kind === 'near') place.near[id] = { km: Math.ceil(km), speed: speed(row) };
  }

  rmSync(out, { recursive: true, force: true });
  writeJson(join(out, `far/${COUNTRY}.json`), far);
  for (const [key, file] of Object.entries(files)) writeJson(join(out, 'squares', `${key}.json`), file);
  for (const [code, place] of Object.entries(places)) writeJson(join(out, COUNTRY, 'town', `${code}.json`), place);
  writeJson(join(out, 'about.json'), { months: SPEED_MONTHS, credit: credit(SPEED_MONTHS), licence, ...link, squares: Object.keys(files).sort() });
  return counts;
}

if (isStarted(import.meta.url)) {
  const folder = join(root, 'data/ookla');
  for (const [name, id] of [['mobile', 'ookla-mobile'], ['home', 'ookla-fixed']]) {
    const counts = makeSpeeds({ tiles: await sourceFile(id), towns: join(root, 'data', COUNTRY, 'town/*.json'), out: join(folder, name) });
    console.log(`${name}: ${counts.square} squares with ${MIN_PHONES} phones or more, ${counts.few} with fewer. Speeds for `
      + `${counts.barangay} barangays and ${counts.town} towns, and the nearest one for ${counts.near} barangays.`);
  }
  writeFileSync(join(folder, 'LICENSE.txt'), notice({
    title: 'Measured speeds of mobile internet (mobile) and of Wi-Fi (home)', months: SPEED_MONTHS,
    changes: `We took the squares of the Philippines from the mobile and the fixed tiles, left out the numbers that come from fewer than ${MIN_PHONES} phones, joined squares
into bigger ones, made averages for barangays, cities and towns, and rounded.`,
  }) + `
The borders of the barangays come from NAMRIA and PSA, through OCHA, under CC BY 3.0 IGO
(https://creativecommons.org/licenses/by/3.0/igo/), matched to the official codes by James Faeldon
(https://github.com/faeldon/philippines-psgc-shapefiles, MIT).
`);
}
