// How many of the masts that phones use do our records know, in each country, and does that number fall?
//   node proof/records.js
//
// Many Android phones tell which 4G antenna they use, and RTR-Netztest (see tests.js) publishes its number. Divided by 256 it is the number of the mast, as in
// tools/masts.js. So we can look it up in the records of Mozilla. Each mast counts once in each of the times below. No strength and no distance is in it: this
// shows how large the part is where we have to say "Not enough records", and how fast it grows. A mast that got a new number counts as unknown, although it may
// still stand in the same place.

import { COUNTRY } from '../site/js/country.js';
import { quote, rowsOf } from '../tools/lib/duckdb.js';
import { readJson } from '../tools/lib/files.js';
import { netztest } from '../tools/lib/netztest.js';
import { root, sourceFile } from '../tools/lib/sources.js';
import { EXPORT_COLUMNS } from '../tools/masts.js';
import { countryFinder } from './abroad.js';
import { keep, percent, show } from './shares.js';

const ENOUGH = 100; // masts that phones used
const PERIODS = { '2018 to 2021': ['2018-01', '2021-12'], '2022 to 2024-03': ['2022-01', '2024-03'], '2024-04 to 2025-09': ['2024-04', '2025-09'], 'since 2025-10': ['2025-10', '9999-12'] };

const codes = ['world', COUNTRY].flatMap((name) => readJson(root, 'networks', `${name}.json`).networks.flatMap((network) => network.codes.map((code) => code.split('-').map(Number))));
const { table } = await netztest({ world: true });
const masts = rowsOf(`
  select period, cell, known.mast is not null as known from (
    select period, mcc, mnc, antenna // 256 as mast, min(h3_h3_to_string(h3_latlng_to_cell(lat, lon, 8))) as cell
    from (select *, try_cast(split_part(network, '-', 1) as int) as mcc, try_cast(split_part(network, '-', 2) as int) as mnc from ${table} where antenna is not null and accuracy <= 100)
      semi join code using (mcc, mnc) join period on month between first and last group by all
  ) left join known using (mcc, mnc, mast) order by all`, `
  create table code as from (values ${codes.map(([mcc, mnc]) => `(${mcc}, ${mnc})`)}) as t(mcc, mnc);
  create table period as from (values ${Object.entries(PERIODS).map(([name, [first, last]]) => `(${quote(name)}, ${quote(first)}, ${quote(last)})`)}) as t(period, first, last);
  create table known as
    select distinct mcc, net as mnc, cell // 256 as mast from read_csv(${quote(await sourceFile('mozilla'))}, header = true, columns = ${EXPORT_COLUMNS}) where radio = 'LTE';`);

const countryOf = await countryFinder();
const countries = Map.groupBy(masts, ({ cell }) => countryOf(cell));
const rows = [...countries].flatMap(([country, some]) => {
  const used = Object.keys(PERIODS).map((name) => [name, some.filter(({ period }) => period === name)]);
  if (!country || !used.some(([, list]) => list.length >= ENOUGH)) return [];
  return [{ country, ...Object.fromEntries(used.map(([name, list]) => [name, list.length >= ENOUGH ? `${percent(list.filter(({ known }) => known).length / list.length)} of ${list.length}` : ''])) }];
}).sort((a, b) => (a.country < b.country ? -1 : 1));
show(`Of the masts that phones used, this share is in the records. Countries where phones used ${ENOUGH} or more in one of the times`, rows);

const [, before, , now] = Object.keys(PERIODS);
keep('records', Object.fromEntries(['DE', 'TH'].map((code) => { const row = rows.find(({ country }) => country === code); return [code, [before, now].map((name) => row[name].split(' ')[0])]; })));
