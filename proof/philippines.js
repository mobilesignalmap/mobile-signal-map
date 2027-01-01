// Compares the estimate in the Philippines with RTR-Netztest results.
//   node proof/philippines.js
// Run tools/estimate.js first. tests.js defines which tests count and what a place is.
//
// The places are split in half by hexagons of about 250 km2 (resolution 5), so neighbors are always in the same half. The method was
// developed with the first half and with neighboring countries, and decided before the second half was used. docs/method.md explains why
// the second half wasn't fully blind.

import { createHash } from 'node:crypto';
import { COUNTRY } from '../site/js/country.js';
import { estimateFile } from '../tools/estimate.js';
import { readLines } from '../tools/lib/duckdb.js';
import { readJson } from '../tools/lib/files.js';
import { netztest } from '../tools/lib/netztest.js';
import { root } from '../tools/lib/sources.js';
import { answerOf } from '../tools/lib/strength.js';
import { keep, middle, percent, range, share, show, thousands } from './shares.js';
import { ALL, NO_4G, placesOf, readVotes } from './tests.js';

const { networks } = readJson(root, 'networks', `${COUNTRY}.json`);
const estimates = new Map(readLines(estimateFile).map(({ cell, ...dbm }) => [cell, dbm]));
const { table } = await netztest();
const places = placesOf(readVotes(table, networks, { all: ALL }, { code: 'coalesce(network, sim)' }))
  .filter(({ cell }) => estimates.has(cell)) // on Philippine land
  .map((place) => ({
    ...place, line: estimates.get(place.cell)[place.network],
    held: parseInt(createHash('sha256').update(place.area).digest('hex')[0], 16) % 2 === 1,
  }));

const atLeast = (dbm) => (place) => place.dbm >= dbm;
const saying = (list, answer) => list.filter(({ line }) => answerOf(line) === answer);
const bySaying = (list) => Object.entries({ good: 'Good signal likely', '4g': '4G likely', unknown: 'Not enough data' }).map(([answer, word]) => {
  const some = saying(list, answer);
  return { 'we say': word, places: some.length, strong: range(some, atLeast(-98)), 'strong or good': range(some, atLeast(-108)), 'fair or better': range(some, atLeast(-118)), 'on 4G': range(some, ({ dbm }) => dbm > NO_4G) };
});
const [first, second] = [false, true].map((held) => places.filter((place) => place.held === held));
console.log(`${places.reduce((sum, { tests }) => sum + tests, 0)} tests with ${new Set(places.flatMap(({ models }) => models)).size} models of phones, in ${places.length} places. `
  + `In ${percent(share(places, ({ models }) => models.length === 1))} of them it was one model, and in ${percent(share(places, ({ tests }) => tests === 1))} a single test.`);
const off = middle(first.filter(({ line }) => line !== null).map(({ dbm, line }) => Math.max(dbm, -128) - line));
console.log(`Phones measured ${off} dB against the line from France, in the middle place of the first half.`);
show('The first half', bySaying(first));
show('The half that was held back for the test', bySaying(second));
// The places weren't sampled to compare networks. This only shows that one accuracy figure doesn't fit all of them.
const byNetwork = networks.map(({ id, name }) => {
  const [before, held] = [first, second].map((list) => saying(list, 'good').filter(({ network }) => network === id));
  return { network: name, 'places held back': held.length, 'held back': range(held, atLeast(-108)), 'places in the first half': before.length, 'first half': range(before, atLeast(-108)) };
});
show('"Good signal likely" for each network: strong or good', byNetwork);

keep('philippines', {
  tests: thousands(places.reduce((sum, { tests }) => sum + tests, 0)), models: new Set(places.flatMap(({ models }) => models)).size, places: [places.length, first.length, second.length],
  'one model of phone': percent(share(places, ({ models }) => models.length === 1)), 'a single test': percent(share(places, ({ tests }) => tests === 1)),
  table: bySaying(second).map(({ places: count, ...row }) => [row['we say'], thousands(count), row.strong, row['strong or good'], row['fair or better'], row['on 4G']]),
  'strong or good in the first half': bySaying(first).map((row) => row['strong or good'].split(' ')[0]),
  networks: byNetwork.map((row) => [row.network, row['places held back'], row['held back'], row['places in the first half'], row['first half']]),
});
