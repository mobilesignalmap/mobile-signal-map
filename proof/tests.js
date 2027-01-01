// What phones measured, ready for the questions in this folder: the speed tests that people ran with the app of the Austrian regulator (RTR-Netztest,
// CC BY 4.0). It is open to anybody, and it notes the strength of 4G (RSRP). Nobody chose these places, and a test says nothing about being inside or
// outside. A phone without any connection cannot send one.
//
// - A place is a small hexagon and a network.
// - One vote per place and phone model. The code of a phone changes every day, so the same phone on another day would look like a second one. Several
//   tests of one phone count as their middle.
// - A test on 2G or 3G counts as "no 4G", weaker than any strength.
// - iPhones do not tell the strength. Their tests are left out, and so are positions that may be more than 100 m off.
//
// These rows say where somebody was. They stay in memory and in build/, and the scripts print only sums.

import { quote, rowsOf } from '../tools/lib/duckdb.js';
import { sourceOf } from '../tools/lib/sources.js';
import { median } from './shares.js';

export const NO_4G = -140;
export const LAST = '2026-11'; // the newest month that was whole when we wrote the numbers down
export const ALL = [sourceOf('netztest').first, LAST];
export const THEN = ['2022-04', '2024-09']; // the time of our records: from two years before their end in March 2024 to half a year after

/** The votes: { period, network, cell, area, model, dbm, tests }, and day when it is asked for ('2024-03-31'): then a model has a vote for each day. area: the
 *  large hexagon (resolution 5, about 250 km2) around the place.
 *  networks: [{ id, codes }]. periods: { name: [first month, last month] }. code: SQL for the code of the network, such as '232-01'. */
export function readVotes(table, networks, periods, { code = 'network', daily = false } = {}) {
  const numbers = (text) => `try_cast(split_part(${text}, '-', 1) as int) || '-' || try_cast(split_part(${text}, '-', 2) as int)`; // 262-01 is 262-1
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

/** The places: { period, network, cell, area, country, models, dbm, tests }. models: the one with the most tests first. */
export const placesOf = (votes) => [...Map.groupBy(votes, ({ period, network, cell }) => `${period} ${network} ${cell}`).values()].map((some) => {
  const [{ period, network, cell, area, country }] = some;
  return {
    period, network, cell, area, country, models: some.toSorted((a, b) => b.tests - a.tests).map(({ model }) => model),
    dbm: median(some.map(({ dbm }) => dbm)), tests: some.reduce((sum, { tests }) => sum + tests, 0),
  };
});
