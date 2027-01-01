// Writes the Philippine places: data/ph/towns.json, names.json, town/<code>.json and areas.json, and the LICENSE.txt of data/ph/. What the website does
// not need goes to build/ph/barangays.json: { "<code>": [people in the census, true when the shape is a guess] }.
//   node tools/places.js
// Needs DuckDB (see lib/duckdb.js) and downloads 200 MB the first time. The other tools need these files, so run it first.
//
// Three things in the official codes that look like mistakes but are not:
// - Manila has 14 districts between the city and its 897 barangays. Their codes also end in 000, but they are not towns.
//   We leave them out and keep their names as other names of Manila, because people say "Tondo" or "Sampaloc".
// - Manila North Cemetery and Tutuban Mall are drawn like barangays, but the PSA does not count them as barangays. We
//   leave them out too, so a phone there is in no barangay.
// - Four barangays made in 2024 have no published border. Our source drew a line for each. That line is just as much a
//   guess for the barangay on its other side, so all eight are marked.

import { copyFileSync, mkdirSync, readFileSync, renameSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { quote, rowsOf } from './lib/duckdb.js';
import { writeIndex, writeJson } from './lib/files.js';
import { isStarted } from './lib/main.js';
import { root, sourceFile } from './lib/sources.js';

const EDITION = '3Q 2026';

// Points are left out of a border when that cuts off less than 10 m x 10 m. Neighbours keep the same border.
const SIMPLIFY_M = 10;

// How much the area of a barangay may change, counting the rounding too. The smallest barangay is about 50 m x 50 m. 5% of
// that is one side moved by less than 3 m, and we accept positions that are 50 m off. With 10 m above, the worst barangay
// changes by 4.05%. With 15 m, six go over the limit.
const MAX_CHANGE = 0.05;

const COUNT = 42010; // what the PSA counts in this edition

// Short names that people use and that no rule below can make. All five are on the Wikipedia page of the city.
const SHORT_NAMES = {
  '0301420000': ['SJDM'],
  '1030500000': ['CDO'],
  '1102317000': ['IGaCoS'],
  '1230800000': ['GenSan'],
  '1381300000': ['QC'],
};

/** Removes the marks of the PSA's footnotes: "City of Lucenaa/", "Fuentes*". */
export const cleanName = (text) => text.trim().replace(/([a-z]\/|\*)$/, '').trim();

/** Other names people may type for a city or town. */
export function otherNames(code, name, old = '') {
  const names = [name, name.replace(/^(?:Science |Island Garden )?City of (.+)$/, '$1 City')];
  for (const [long, short] of [['Santo', 'Sto.'], ['Santa', 'Sta.'], ['General', 'Gen.']]) {
    names.push(...names.map((one) => one.replace(`${long} `, `${short} `)), ...names.map((one) => one.replace(`${short} `, `${long} `)));
  }
  names.push(cleanName(old), ...(SHORT_NAMES[code] ?? []));
  return [...new Set(names)].filter((one) => one && one !== name);
}

/** The province a reader expects. Some cities stand under a code that is not a province. */
export function provinceName(code, names) {
  if (code.startsWith('13')) return 'Metro Manila';
  if (code === '0990100000') return 'Basilan'; // the City of Isabela lies there, but belongs to another region
  return names.get(code);
}

/** The PSA's table as [{ code, name, level, old, people }]. Some cells hold a comma, a quote or a line end. */
export function readCodes(csv) {
  const rows = [[]];
  for (const [, quoted, plain, end] of csv.matchAll(/(?:"((?:[^"]|"")*)"|([^",\r\n]*))(,|\r?\n|$)/g)) {
    rows.at(-1).push(quoted?.replaceAll('""', '"') ?? plain);
    if (end !== ',') rows.push([]);
  }
  return rows
    .map(([, code, name, , level, old, , , , people]) => ({ code, name, level, old, people: Number(people) }))
    .filter(({ code }) => /^\d{10}$/.test(code));
}

/** Positions with 5 decimals, about 1 m. Points and rings that become nothing are left out. */
export function roundShape({ type, coordinates }) {
  const ring = (points) => points
    .map((point) => point.map(round))
    .filter(([lon, lat], i, all) => !i || lon !== all[i - 1][0] || lat !== all[i - 1][1]);
  const parts = (type === 'Polygon' ? [coordinates] : coordinates)
    .map((rings) => rings.map(ring))
    .filter(([outer]) => outer.length > 3)
    .map((rings) => rings.filter((points) => points.length > 3));
  return parts.length === 1 ? { type: 'Polygon', coordinates: parts[0] } : { type: 'MultiPolygon', coordinates: parts };
}

const round = (degrees) => Number(degrees.toFixed(5));

/** [west, south, east, north] around boxes. */
const boxAround = (boxes) =>
  [0, 1, 2, 3].map((side) => boxes.map((box) => box[side]).reduce((a, b) => (side < 2 ? Math.min(a, b) : Math.max(a, b))));

/** The box around a town. 3 decimals make towns.json smaller, and it is rounded outwards so that nothing falls out. */
export function boxOf({ features }) {
  const points = features.flatMap(({ geometry: { type, coordinates } }) => coordinates.flat(type === 'Polygon' ? 1 : 2));
  const box = boxAround(points.map(([lon, lat]) => [lon, lat, lon, lat]));
  return box.map((degrees, side) => (side < 2 ? Math.floor(degrees * 1000) : Math.ceil(degrees * 1000)) / 1000);
}

const shapesSql = (zip) => `
  create table shape as
    select row_number() over (order by adm4_psgc) as i, lpad(adm4_psgc::varchar, 10, '0') as code, lpad(adm3_psgc::varchar, 10, '0') as town,
      lpad(adm2_psgc::varchar, 10, '0') as province, geo_level as level, geom_src as drawn, geom
    from st_read(${quote(`/vsizip/${zip}`)}) where geo_level is distinct from 'SubMun';`;

const simplified = (zip) => rowsOf(`
    select code, town, province, drawn = 'approximated' as approximate,
      st_asgeojson(st_transform(simple.geom, 'EPSG:32651', 'EPSG:4326', always_xy := true))::json as shape,
      st_asgeojson(st_transform(st_pointonsurface(simple.geom), 'EPSG:32651', 'EPSG:4326', always_xy := true))::json->'coordinates' as center
    from shape join simple using (i) where level = 'Bgy' order by code`, `${shapesSql(zip)}
  create table simple as
    -- "true" simplifies coasts too, not only the borders between two barangays.
    with part as (select unnest(st_dump(st_coveragesimplify((select list(geom order by i) from shape), ${SIMPLIFY_M}, true))) as d)
    select d.path[1] as i, st_collect(list(d.geom)) as geom from part group by all;`);

/** Compares what we wrote with the full shapes. */
const compared = (zip, towns) => rowsOf(`
    with barangay as (select unnest(barangays, recursive := true) from town),
      feature as (select unnest(shapes.features, recursive := true) from town),
      pair as (
        select id as code, center, barangay.code is not null and shape.level = 'Bgy' as known, geom as before,
          st_transform(st_geomfromgeojson(geometry), 'EPSG:4326', 'EPSG:32651', always_xy := true) as after
        from feature full join barangay on barangay.code = id left join shape on shape.code = id
      )
    select code, coalesce(known, false) as known, st_area(before) as area, st_area(after) / st_area(before) - 1 as change,
      st_contains(after, st_transform(st_point(center[1], center[2]), 'EPSG:4326', 'EPSG:32651', always_xy := true)) as centered
    from pair order by abs(change) desc`, `${shapesSql(zip)}
  create table town as select * from read_json(${quote(towns)}, maximum_object_size = 100000000,
    columns = { barangays: 'struct(code varchar, center double[])[]', shapes: 'struct(features struct(id varchar, geometry json)[])' });`);

/** Fails when the files do not have every barangay once, with the shape it should have. */
export function checkShapes(rows, count = COUNT) {
  if (new Set(rows.map(({ code }) => code)).size !== rows.length) throw new Error('duplicate barangay');
  if (rows.length !== count) throw new Error(`found ${rows.length} barangays, expected ${count}`);
  const bad = rows.filter(({ known, change, centered }) => !known || !(Math.abs(change) <= MAX_CHANGE) || !centered);
  if (bad.length) throw new Error(`${bad.length} shapes failed the accuracy check. First ones:\n${bad.slice(0, 20).map(describe).join('\n')}`);
}

const describe = ({ code, known, area, change, centered }) =>
  `${code}: ${known ? '' : 'unknown, '}${Math.round(area)} m2, area changed by ${(change * 100).toFixed(2)}%${centered ? '' : ', center outside'}`;

if (isStarted(import.meta.url)) {
  const zip = await sourceFile('barangays');
  const codes = readCodes(readFileSync(await sourceFile('psgc'), 'utf8'));
  const list = new Map(codes.map((row) => [row.code, row]));
  const names = new Map(codes.map(({ code, name }) => [code, cleanName(name)]));
  const districts = codes.filter(({ level }) => level === 'SubMun').map(({ name }) => cleanName(name).replace(' I/II', ''));

  const towns = new Map();
  const more = {};
  for (const { code, town, province, approximate, shape, center } of simplified(zip)) {
    if (!towns.has(town)) {
      const shapes = { type: 'FeatureCollection', features: [] };
      towns.set(town, { code: town, name: names.get(town), province: provinceName(province, names), barangays: [], shapes });
    }
    const { barangays, shapes } = towns.get(town);
    barangays.push({ code, name: names.get(code), center: center.map(round) });
    shapes.features.push({ type: 'Feature', id: code, properties: {}, geometry: roundShape(shape) });
    more[code] = [list.get(code).people, approximate];
  }

  const work = join(root, 'build/places');
  const provinces = [...new Set([...towns.values()].map(({ province }) => province))].sort();
  const boxes = new Map([...towns].map(([code, { shapes }]) => [code, boxOf(shapes)]));
  const rows = [...towns.values()].map(({ code, name, province }) => {
    const other = otherNames(code, name, list.get(code).old);
    if (code === '1380600000') other.push(...districts);
    return [code, name, provinces.indexOf(province), boxes.get(code), other];
  });
  for (const [code, town] of towns) {
    town.barangays.sort((a, b) => a.name.localeCompare(b.name, 'en', { numeric: true })); // Barangay 2 before Barangay 10
    writeJson(join(work, `town/${code}.json`), town);
  }
  writeJson(join(work, 'towns.json'), { edition: EDITION, provinces, towns: rows });
  const nameRow = ({ code, name }) => [code, name, cleanName(list.get(code).old)].filter(Boolean); // the old name only when there is one
  writeJson(join(work, 'names.json'), Object.fromEntries([...towns].map(([code, { barangays }]) => [code, barangays.map(nameRow)])));

  // Only files that pass the check go to the website. The answers in data/ph/results/ stay where they are.
  const changes = compared(zip, join(work, 'town/*.json'));
  checkShapes(changes);
  const data = join(root, 'data');
  mkdirSync(join(data, 'ph'), { recursive: true });
  for (const name of ['town', 'towns.json', 'names.json']) {
    rmSync(join(data, 'ph', name), { recursive: true, force: true });
    renameSync(join(work, name), join(data, 'ph', name));
  }
  copyFileSync(join(root, 'tools/areas/ph.json'), join(data, 'ph/areas.json'));
  copyFileSync(join(root, 'LICENSES/data-ph.txt'), join(data, 'ph/LICENSE.txt'));
  copyFileSync(join(root, 'LICENSES/philippines-psgc-shapefiles-MIT.txt'), join(data, 'ph/philippines-psgc-shapefiles-MIT.txt'));
  writeJson(join(root, 'build/ph/barangays.json'), more);
  writeIndex(data, { countries: { ph: { name: 'Philippines', bbox: boxAround([...boxes.values()]), reports: true, edition: EDITION } } });
  rmSync(work, { recursive: true });
  console.log(`${towns.size} cities and towns, ${changes.length} barangays. Largest area changes from simplification:\n${changes.slice(0, 10).map(describe).join('\n')}`);
}
