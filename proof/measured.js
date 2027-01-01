// Official measurements in France to test our rules with: rows of { mcc, network, cell, year, kind, tests, with4g, dbm }, one for each small hexagon
// (H3 resolution 8), network, year and kind: 'habitations' where people live, 'transports' on roads. mcc is 208 for the mainland and 340 for
// Guadeloupe, Martinique, French Guiana and Saint Martin.
//
// Arcep, the French regulator, sends teams with phones to towns and roads every year and publishes each test with place,
// network and strength (RSRP), under the Licence Ouverte. We take the tests made outside and in cars. Trains, metros and
// tests in buildings are left out. What we do with a row:
// - With a strength: it counts with it.
// - On 2G, 3G or no network at all: it counts as "no 4G", weaker than any strength. Leaving these out would make far places
//   look good, because only the lucky tests would remain.
// - 2022 and 2023 have no column for the technology on the mainland. There a test without a strength counts as "no 4G" too. Only web page
//   and video tests, because downloads and uploads often have no strength in places with very good 4G as well. The road
//   tests of 2022 and all of 2021 are left out for that reason.
// - On 4G but without a strength (iPhones do not tell it): it counts for the share of tests with 4G only.

import { cellToLatLng } from 'h3-js';
import { quote, rowsOf } from '../tools/lib/duckdb.js';
import { sourceFile } from '../tools/lib/sources.js';

// The files up to 2020 have semicolons, decimal commas, another alphabet, and other column names in each year.
const old = { place: ['latitude', 'longitude'], outside: 'situation', network: 'operateur', strength: 'rsrp', alphabet: 'windows-1252' };
const now = { place: ['latitude_start', 'longitude_start'], outside: 'situation', network: 'operator', strength: 'rsrp', tech: 'techno_start', alphabet: 'utf-8' };
const FILES = [
  { id: 'arcep-2020-metropole-habitations', year: 2020, ...old, tech: 'technologie' },
  { id: 'arcep-2020-metropole-transports', year: 2020, ...old, tech: 'technologie' },
  { id: 'arcep-2022-metropole-habitations', year: 2022, ...now, tech: null, only: "protocole in ('WEB', 'STREAM')" },
  { id: 'arcep-2023-metropole-habitations', year: 2023, ...now, tech: null, only: "protocole in ('WEB', 'STREAM')" },
  { id: 'arcep-2023-metropole-transports', year: 2023, ...now, tech: null },
  { id: 'arcep-2019-outremer-habitations', year: 2019, ...old, tech: 'techno' },
  { id: 'arcep-2019-outremer-transports', year: 2019, ...old, tech: 'technologie', network: 'oeprateur' },
  { id: 'arcep-2020-outremer-habitations', year: 2020, ...old, tech: 'techno' },
  { id: 'arcep-2020-outremer-transports', year: 2020, ...old, tech: 'techno' },
  { id: 'arcep-2022-outremer-habitations', year: 2022, ...now },
  { id: 'arcep-2022-outremer-transports', year: 2022, ...now },
  { id: 'arcep-2024-outremer-habitations', year: 2024, ...now },
  { id: 'arcep-2024-outremer-transports', year: 2024, ...now },
];
// Only for the question how the estimate gets old. In 2025 and 2026 the mainland has 5G in every row, because that is what the phone can do.
const LATER = [
  { id: 'arcep-2024-metropole-habitations', year: 2024, ...now, tech: null, only: "protocole in ('WEB', 'STREAM')" },
  { id: 'arcep-2025-metropole-habitations', year: 2025, ...now, tech: null, only: "protocole in ('WEB', 'STREAM')" },
  { id: 'arcep-2026-metropole-habitations', year: 2026, ...now, tech: null, only: "protocole in ('WEB', 'STREAM')" },
  { id: 'arcep-2025-outremer-habitations', year: 2025, ...now },
  { id: 'arcep-2026-outremer-habitations', year: 2026, ...now },
];

const number = (column) => `try_cast(replace(trim(${column}), ',', '.') as double)`;

const select = ({ id, path, year, place, outside, network, strength, tech, alphabet, only = 'true' }) => `
  select ${year} as year, ${quote(id.split('-').at(-1))} as kind, ${number(place[0])} as lat, ${number(place[1])} as lon, lower(${network}) as name,
    if(${number(strength)} between -139 and -44, ${number(strength)}, null) as dbm,
    case when dbm is not null or ${tech ?? "''"} in ('4G', '5G', 'ISHO_4G') then true
      when ${!tech} or ${tech ?? "''"} in ('2G', '3G', 'HR', 'ISHO', 'ISHO_3G', 'Pas de service') then false end as with4g
  from read_csv(${quote(path)}, header = true, all_varchar = true, encoding = ${quote(alphabet)}, strict_mode = false, null_padding = true, parallel = false,
    ignore_errors = true)
  where upper(${outside}) in ('OUTDOOR', 'INCAR', 'CAR') and ${only}`;

/** Reads the 13 files (1 GB, downloaded the first time) and gives the rows. With later, also five newer ones (0.4 GB). */
export async function readMeasured({ later = false } = {}) {
  const files = [];
  for (const file of later ? [...FILES, ...LATER] : FILES) files.push({ ...file, path: await sourceFile(file.id) });
  return rowsOf(`
    select mcc, network, h3_h3_to_string(h3_latlng_to_cell(lat, lon, 8)) as cell, year, kind, count(*) as tests,
      count(*) filter (with4g) as with4g, list(round(dbm)::int order by dbm) filter (dbm is not null) as dbm
    from test where network is not null group by all order by all`, `
  install encodings; load encodings;
  create table test as
    select *, if(lat < 20, 340, 208) as mcc,
      case when name like '%orange%' then 'Orange' when name like 'sfr%' then 'SFR' when name like 'bouyg%' then 'Bouygues'
        when name like 'digicel%' then 'Digicel' when name like 'free%' and mcc = 208 then 'Free' end as network -- the masts of Free on the islands are not in our records
    from (${files.map(select).join(' union all ')})
    where with4g is not null and lat > 1 and lon is not null;`)
    .map((row) => ({ ...row, ...(([lat, lon]) => ({ lat, lon }))(cellToLatLng(row.cell)) }));
}
