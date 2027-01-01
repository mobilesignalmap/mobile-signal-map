// Reads the results of RTR-Netztest, the speed test of the Austrian regulator (CC BY 4.0), for the scripts in this folder. Anyone can run
// the test, and it records the 4G signal strength (RSRP). The places aren't a representative sample, the results don't say if a phone was
// indoors, and a phone without a connection can't submit one.
//
// - A place is one network in one hexagon of about 0.7 km2 (resolution 8).
// - Each phone model has one vote per place, the median of its tests. Phone IDs change every day, so counting IDs would count the same phone
//   again on another day.
// - A test on 2G or 3G counts as "no 4G", weaker than any strength.
// - iPhones don't report the strength, so their tests are left out. So are positions that may be more than 100 m off.
//
// The rows contain people's positions. They stay in memory and in build/, and the scripts only print totals.

import { quote, rowsOf } from '../tools/lib/duckdb.js';
import { sourceOf } from '../tools/lib/sources.js';
import { median } from './shares.js';

export const NO_4G = -140;
export const LAST = '2026-11'; // the last complete month when the numbers in the docs were written
export const ALL = [sourceOf('netztest').first, LAST];
export const THEN = ['2022-04', '2024-09']; // around the end of the tower data in March 2024: from two years before to half a year after

/** Returns the votes: [{ period, network, cell, area, model, dbm, tests }]. area is the hexagon of about 250 km2 (resolution 5) around the
 *  place. With `daily`, a model has one vote per day, and each vote has its `day` ('2024-03-31').
 *  networks: [{ id, codes }]. periods: { name: [first month, last month] }. code: SQL for the network code, such as '232-01'. */
export function readVotes(table, networks, periods, { code = 'network', daily = false } = {}) {
  const numbers = (text) => `try_cast(split_part(${text}, '-', 1) as int) || '-' || try_cast(split_part(${text}, '-', 2) as int)`; // 262-01 becomes 262-1
  return rowsOf(`
    with test as (
      select period, id as network, h3_h3_to_string(hexagon) as cell, h3_h3_to_string(h3_cell_to_parent(hexagon, 5)) as area,
        coalesce(model, '') as model, ${daily ? 'day,' : ''} if(regexp_matches(technology, '[45]G'), rsrp, ${NO_4G}) as dbm
      from (select *, ${numbers(code)} as code, h3_latlng_to_cell(lat, lon, 8) as hexagon from ${table}) join known using (code) join period on month between first and last
      where platform = 'Android' and accuracy <= 100
    )
    select * exclude (dbm), median(dbm) as dbm, count(*)::int as tests from test where dbm between ${NO_4G} and -44 group by all order by all`, `
    create table known as select distinct ${numbers('code')} as code, id
      from (values ${networks.flatMap(({ id, codes }) => codes.map((one) => `(${quote(one)}, ${quote(id)})`))}) as t(code, id);
    create table period as from (values ${Object.entries(periods).map(([name, [first, last]]) => `(${quote(name)}, ${quote(first)}, ${quote(last)})`)}) as t(period, first, last);`);
}

/** Merges votes into places: [{ period, network, cell, area, country, models, dbm, tests }]. models starts with the one with the most tests. */
export const placesOf = (votes) => [...Map.groupBy(votes, ({ period, network, cell }) => `${period} ${network} ${cell}`).values()].map((some) => {
  const [{ period, network, cell, area, country }] = some;
  return {
    period, network, cell, area, country, models: some.toSorted((a, b) => b.tests - a.tests).map(({ model }) => model),
    dbm: median(some.map(({ dbm }) => dbm)), tests: some.reduce((sum, { tests }) => sum + tests, 0),
  };
});
