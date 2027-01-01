// Writes build/sightings.csv for the downloads: the networks that phones recorded in each hexagon worldwide, and the last year.
//   node tools/sightings.js
// release.js leaves out the countries with an armed conflict or attacks on cell towers, so the download has fewer rows.
// Needs DuckDB (see lib/duckdb.js) and downloads 1.6 GB the first time.
//
// The source is the final export of the Mozilla Location Service. A row is one antenna. Its position is the average of the places where
// phones heard it, and no phone was farther away than "range", in meters. "updated" is when a phone last changed the row. Mozilla's code for
// this is in station.py and public.py in https://github.com/mozilla/ichnaea/tree/main/ichnaea/data
//
// A row is only used if its position is close to where the phones were. Rows removed in each step:
//                                                    Philippines        world
//   all rows                                             482,931   64,751,923
//   3G, because it's being switched off                  234,396   28,651,558
//   code of no known network                                 639      729,489
//   range over 2 km                                       60,067   12,104,289
//   far from any country that uses the code                  447       49,304
//   rows kept                                            187,382   23,217,283
//
// - Codes: known codes are those in networks/, in Android's list of networks and in more-codes.json. Many others look like misread ones. All
//   British codes in Android's list have two digits, but 234-115 has 30,157 rows here. This step also removes 56 rows of DITO on 2G, which
//   DITO doesn't have.
// - Range: the farther apart the phones were, the less accurate the average is. Of the Philippine positions with a range up to 2 km, 1% are
//   outside every barangay. From 2 to 5 km it's 3%, and over 20 km it's 24%.
// - Country: phones can hear a network across a border, so one hexagon of resolution 4 (about 40 km) is kept around the countries that use
//   the code and their overseas areas. Some areas are disputed: those without a country code in Natural Earth, such as the north of Cyprus,
//   and Crimea, which Natural Earth draws as Russian. This project doesn't decide whose they are, so the codes of all countries next to such
//   an area are kept everywhere in it.
// - Rows with a single sample are kept. They're the exact position of one phone, and 95% of them have a row with more samples of the same
//   network in the same or the next hexagon. For rows with more samples it's 99%.
// - No row is at 0, 0.

import { mkdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { plmn } from '../core/networks.js';
import { quote, runSql } from './lib/duckdb.js';
import { readJson } from './lib/files.js';
import { isStarted } from './lib/main.js';
import { ownNetworks } from './lib/networks.js';
import { root, sourceFile } from './lib/sources.js';
import { EXPORT_COLUMNS } from './masts.js';

const MAX_RANGE_M = 2000;
const CRIMEA = '34.1, 45'; // longitude and latitude of a point in Crimea
const RES = 7; // hexagons of about 5 km2

/** All codes in Android's list of networks. */
export const readCodes = (text) => new Set([...text.matchAll(/mccmnc_tuple: "(\d{5,6})"/g)].map(([, digits]) => plmn(digits)));

/** Parses Android's list of countries: [{ mcc, countries }], with every country that uses the code. Commented-out lines count too, because
 *  those countries are only left out for sharing a time zone with another one. */
export const readCountries = (text) => text.split('mobile_countries:<').slice(1).map((block) => ({
  mcc: /mcc: "(\d{3})"/.exec(block)[1],
  countries: [...new Set([...block.matchAll(/countryIsoCodes: "(\w\w)"/g)].map(([, country]) => country))],
}));

/** The codes to look for in the export, which has them as integers: [{ mcc, mnc, key, tech }]. key is the network ID in networks/, or else the
 *  code. */
export function wantedNetworks(own, codes, countries) {
  const ours = own.flatMap(({ networks }) => networks.flatMap(({ id, codes, generations }) => codes.map((code) => ({ code, key: id, generations }))));
  const ourCountries = new Set(own.flatMap(({ networks, satellite }) => [...networks.flatMap((network) => network.codes), ...satellite]).map((code) => code.slice(0, 3)));
  // Codes without a country are networks on ships, planes or satellites, or test networks.
  const known = new Set(countries.map(({ mcc }) => mcc).filter((mcc) => !ourCountries.has(mcc)));
  const others = [...codes].filter((code) => known.has(code.slice(0, 3))).sort().map((code) => ({ code, key: code, generations: ['2g', '4g'] }));
  const wanted = new Map();
  for (const { code, key, generations } of [...ours, ...others]) {
    const [mcc, mnc] = code.split('-').map(Number);
    for (const tech of ['4g', '2g']) {
      const id = `${mcc} ${mnc} ${tech}`;
      // 310-026 and 310-26 are the same integer, so only the first one is kept.
      if (generations.includes(tech) && !wanted.has(id)) wanted.set(id, { mcc, mnc, key, tech });
    }
  }
  return [...wanted.values()];
}

/** Writes the table of the older sightings. */
export function makeSightings({ mozilla, outlines, countries, wanted, out }) {
  mkdirSync(dirname(out), { recursive: true });
  runSql(`
    create table wanted as from (values ${wanted.map(({ mcc, mnc, key, tech }) => `(${mcc}, ${mnc}, ${quote(key)}, ${quote(tech)})`)}) as t(mcc, mnc, key, tech);
    create table code as from (values ${countries.flatMap(({ mcc, countries: all }) => all.map((one) => `(${+mcc}, ${quote(one.toUpperCase())})`))}) as t(mcc, country);

    -- All countries and disputed areas, with their hexagons and the neighboring ones. Disputed areas have no country.
    create table area as
      with shape as (
        select row_number() over () as id, ISO_A2_EH as iso, SOV_A3 as state, part.geom as geom
        from (select ISO_A2_EH, SOV_A3, unnest(st_dump(geom)) as part from st_read(${quote(outlines)}))
      )
      select id, state, if(iso = '-99' or st_contains(geom, st_point(${CRIMEA})), null, iso) as country,
        h3_grid_disk(unnest(h3_polygon_wkb_to_cells_experimental(st_aswkb(geom), 4, 'overlap')), 1) as cells
      from shape;
    -- Where each code is valid. Disputed areas get the codes of the countries next to them.
    create table heard as
      with state as (select distinct mcc, state from code join area using (country)),
        near as (select distinct mcc, unnest(cells) as cell from area join state using (state)),
        disputed as (select id, unnest(cells) as cell from area where country is null),
        side as (select distinct mcc, id from near join disputed using (cell))
      from near union select mcc, cell from side join disputed using (id);

    copy (
      with near as (
        select mcc, net as mnc, case radio when 'LTE' then '4g' when 'GSM' then '2g' end as tech,
          year(to_timestamp(updated)) as year, h3_latlng_to_cell(lat, lon, ${RES}) as cell
        from read_csv(${quote(mozilla)}, header = true, columns = ${EXPORT_COLUMNS}) where range <= ${MAX_RANGE_M}
      )
      select h3_h3_to_string(cell) as cell, key as network, max(year) filter (tech = '4g') as newest_4g, max(year) filter (tech = '2g') as newest_2g
      from near join wanted using (mcc, mnc, tech)
      where exists (from heard where heard.mcc = near.mcc and heard.cell = h3_cell_to_parent(near.cell, 4))
      group by all order by all
    ) to ${quote(out)} (format csv, header);`);
}

if (isStarted(import.meta.url)) {
  const codes = readCodes(readFileSync(await sourceFile('networks'), 'utf8'));
  for (const code of Object.keys(readJson(root, 'tools/more-codes.json').codes)) codes.add(code);
  const countries = readCountries(readFileSync(await sourceFile('countries'), 'utf8'));
  const out = join(root, 'build/sightings.csv');
  makeSightings({
    mozilla: await sourceFile('mozilla'), outlines: await sourceFile('outlines'), countries, wanted: wantedNetworks(ownNetworks(), codes, countries), out,
  });
  console.log(`Wrote ${out}`);
}
