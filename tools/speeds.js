// Writes the average speeds in the Philippines from Ookla's open data: data/ookla/mobile/ for mobile data, data/ookla/home/ for Wi-Fi.
//   node tools/speeds.js
// Run tools/places.js first. Needs DuckDB (see lib/duckdb.js) and downloads 555 MB the first time.
//
// Everything written here stays in data/ookla/, because it's CC BY-NC-SA 4.0: no commercial use, and adaptations have to be shared under the
// same license. Don't copy numbers from it into other files.
//
// The source has one row per square of about 600 m in which people ran speed tests, with averages over all tests and providers. A new pair
// of files is published every quarter, both with tests made on phones: "mobile" over mobile data, "fixed" over Wi-Fi. "fixed" is called
// "home" here, because people mostly look for home internet. But it also includes offices, schools, shops, satellite dishes and routers
// with a SIM, and a weak Wi-Fi signal or a cheap plan can make a fast connection look slow.
//
// Minimum number of devices: proof/speeds.js compares April to June with July to September 2026, square by square. The mobile speed of a
// square changed by this factor or more:
//
//   devices in the square             1     2     3     4   5-6   7-9  10-14  20-29  50-99
//   half of the squares            2.26  1.91  1.72  1.65  1.55  1.45   1.34   1.24   1.14
//   one square in ten              10.2   5.7   4.4   3.7   3.1   2.5    2.2    1.8    1.4
//
// With 5 devices or more, most squares keep their color on the map or get the one next to it. Signal reports have the same minimum. Speeds
// from fewer devices are never written.

import { rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { MIN_PHONES } from '../core/rules.js';
import { COUNTRY } from '../site/js/country.js';
import { quote, rowsOf } from './lib/duckdb.js';
import { writeJson } from './lib/files.js';
import { isStarted } from './lib/main.js';
import { SPEED_MONTHS, credit, licenceOf, notice } from './lib/ookla.js';
import { root, sourceFile } from './lib/sources.js';

// Squares are named by their Bing Maps quadkey. Each digit splits a square into four, so the first 12 digits of a small square are the name
// of the large one around it.
const SMALL = 16; // about 600 m, as in the source
const BIG = 12; // about 9.5 km. Larger squares say little about a place
const FAR = 10; // about 38 km, only for the map of the whole country
const FILE = 9; // a file covers about 76 km, so the map needs one to four of them

const COAST_KM = 5; // tests on piers and boats count if they're this close to a barangay
const NEAR_KM = 50; // maximum distance of the nearest speed
const EDGE = 0.01; // squares with a smaller part in a barangay are left out, because the borders aren't that exact

// A weighted average is only as reliable as one from fewer devices with equal weights, which is Kish's effective sample size. For a single
// square, that's its number of devices.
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

  -- Share of each square that lies in each barangay.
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

  -- For the other barangays, the nearest small square with enough phones, measured between centers.
  create table nearest as
    select code, min(km) as km, arg_min(near, km) as near
    from (select code, struct_pack(down, up, delay, tests, phones) as near,
        sqrt(((tile.lat - barangay.lat) * 110.6) ** 2 + ((tile.lon - barangay.lon) * 111.3 * cos(radians(tile.lat))) ** 2) as km
      from barangay join tile on tile.phones >= ${MIN_PHONES} and tile.lat between barangay.lat - 0.5 and barangay.lat + 0.5
      where code not in (select code from inside where phones >= ${MIN_PHONES}))
    where km <= ${NEAR_KM} group by code;`);

const twoFigures = (number) => Number(number.toPrecision(2)); // more digits would look more precise than the data is

/** Download and upload in Mbps, latency in milliseconds, tests, and devices. */
const speed = ({ down, up, delay, tests, phones }) => [twoFigures(down), twoFigures(up), Math.round(delay), tests, Math.floor(phones)];

/** Writes one of the two folders in data/ookla. Returns the number of entries of each kind. */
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
    console.log(`${name}: ${counts.square} squares with at least ${MIN_PHONES} phones, ${counts.few} with fewer. Speeds for `
      + `${counts.barangay} barangays and ${counts.town} towns, nearest speed for ${counts.near} barangays.`);
  }
  writeFileSync(join(folder, 'LICENSE.txt'), notice({
    title: 'Mobile speeds (mobile/) and Wi-Fi speeds (home/) in the Philippines', months: SPEED_MONTHS,
    changes: `Extracted the mobile and fixed tiles of the Philippines, removed values from fewer than ${MIN_PHONES} devices, merged tiles into larger ones,
calculated averages for barangays, cities and towns, and rounded the values.`,
  }) + `
Barangay borders: NAMRIA and PSA, through OCHA, CC BY 3.0 IGO (https://creativecommons.org/licenses/by/3.0/igo/).
Matched to the PSGC by James Faeldon (https://github.com/faeldon/philippines-psgc-shapefiles, MIT).
`);
}
