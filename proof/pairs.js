// Where two networks were tested in the same place and have different labels: does the better label belong to the stronger signal?
//   node proof/pairs.js
// Run tools/estimate.js and tools/world/signal.js first.
//
// A place is a hexagon of about 0.7 km2, and every pair of networks in it is compared. A vote is one phone model on one day (in the
// Philippines, over the whole period). The median difference between the votes of the two networks decides which one was stronger.
// 50% is chance.
//
// As a check of the method, other tests in the same place are also used instead of the labels. They don't reach 100% either, because the
// signal varies within 0.7 km2, between indoors and outdoors, and between phones.
//
// The results show how much a difference between labels means, not which network is better.

import { join } from 'node:path';
import { COUNTRY } from '../site/js/country.js';
import { isFew } from '../site/js/strength.js';
import { estimateFile } from '../tools/estimate.js';
import { readLines } from '../tools/lib/duckdb.js';
import { readJson } from '../tools/lib/files.js';
import { isStarted } from '../tools/lib/main.js';
import { netztest } from '../tools/lib/netztest.js';
import { root } from '../tools/lib/sources.js';
import { answerOf } from '../tools/lib/strength.js';
import { sayAbroad, votesAbroad } from './abroad.js';
import { keep, median, range, show, thousands } from './shares.js';
import { ALL, THEN, readVotes } from './tests.js';

const RANK = { unknown: 0, '4g': 1, good: 2 };
const DAY = 86400000;
const CLEAR_DB = 10; // one bar on a standard Android phone

/**
 * Compares every two networks with different labels in a place. votes: [{ cell, area, network, says, dbm }].
 * Returns [{ cell, area, words, ahead }]. words: both labels, the better one first. ahead: by how many dB the network with the better label
 * was stronger, as the median of all pairs of votes that fit(one, other). Below 0 it was weaker. Ties are left out.
 * rankOf: decides which vote is the better one, by default its label.
 */
export function compare(votes, { fit = () => true, rankOf = ({ says }) => RANK[says] } = {}) {
  return [...Map.groupBy(votes, ({ cell }) => cell).values()].flatMap((here) => {
    const networks = [...Map.groupBy(here, ({ network }) => network).values()];
    return networks.flatMap((one, i) => networks.slice(i + 1).flatMap((other) => {
      const sign = Math.sign(rankOf(one[0]) - rankOf(other[0]));
      if (one[0].says === other[0].says || !sign) return [];
      const ahead = one.flatMap((a) => other.filter((b) => fit(a, b)).map((b) => sign * (a.dbm - b.dbm)));
      const middle = ahead.length ? median(ahead) : 0;
      return middle ? [{ cell: here[0].cell, area: here[0].area, words: [one[0].says, other[0].says].sort((a, b) => RANK[b] - RANK[a]).join(), ahead: middle }] : [];
    }));
  });
}

/** Whether the better label belonged to the stronger signal. */
export const isRight = ({ ahead }) => ahead > 0;

/** For the check: groups the votes of a place, by day or phone model. Every second group gives the `rank` of each network, its median
 *  strength, and the votes of the other groups are returned with it. */
export function rankedByTests(votes, groupOf) {
  return [...Map.groupBy(votes, ({ cell }) => cell).values()].flatMap((here) => {
    const groups = [...new Set(here.map(groupOf))].sort();
    const isFirst = (vote) => groups.indexOf(groupOf(vote)) % 2 === 0;
    const ranks = new Map([...Map.groupBy(here.filter(isFirst), ({ network }) => network)].map(([network, some]) => [network, median(some.map(({ dbm }) => dbm))]));
    return here.filter((vote) => !isFirst(vote) && ranks.has(vote.network)).map((vote) => ({ ...vote, rank: ranks.get(vote.network) }));
  });
}

/** The votes in the Philippines with their labels. Networks that only get "Tower nearby" on the page are left out. */
async function votesAtHome() {
  const { networks: grids } = readJson(root, 'data', COUNTRY, 'grid.json');
  const networks = readJson(root, 'networks', `${COUNTRY}.json`).networks.filter(({ id }) => !isFew(grids.find((grid) => grid.id === id), grids));
  const estimates = new Map(readLines(estimateFile).map(({ cell, ...dbm }) => [cell, dbm]));
  const { table } = await netztest();
  return readVotes(table, networks, { all: ALL }, { code: 'coalesce(network, sim)' })
    .filter(({ cell }) => estimates.has(cell)).map((vote) => ({ ...vote, says: answerOf(estimates.get(vote.cell)[vote.network]) }));
}

if (isStarted(import.meta.url)) {
  const abroad = sayAbroad(await votesAbroad({ then: THEN }, { daily: true }));
  // Shown separately: Austria has the most tests, and nearly all tests in Finland are from one phone model.
  const regions = { Austria: ['AT'], Finland: ['FI'] };
  const votes = { 'all other countries': abroad.filter(({ country }) => !Object.values(regions).flat().includes(country)) };
  for (const [name, codes] of Object.entries(regions)) votes[name] = abroad.filter(({ country }) => codes.includes(country));

  const says = (pairs) => (pairs.length ? `${range(pairs, isRight, ({ area }) => area)} of ${pairs.length}` : '-');
  const each = (test) => Object.fromEntries(Object.entries(votes).map(([name, some]) => [name, says(test(some))]));

  const home = compare(await votesAtHome());
  console.log('How often the better word belonged to the stronger signal, and of how many pairs of networks in one place.');
  console.log(`In the Philippines, ${ALL.join(' to ')}: ${home.filter(isRight).length} of ${home.length}. In other countries, ${THEN.join(' to ')}:`);
  const found = Object.fromEntries(Object.entries(votes).map(([name, some]) => [name, compare(some)]));
  const words = {
    '"Good signal likely" and "4G likely"': 'good,4g', '"Good signal likely" and "Not enough data"': 'good,unknown', '"4G likely" and "Not enough data"': '4g,unknown',
  };
  const of = (test) => Object.fromEntries(Object.entries(found).map(([name, pairs]) => [name, says(pairs.filter(test))]));
  show('Our words', [
    { 'we say': '(all)', ...of(() => true) }, ...Object.entries(words).map(([row, both]) => ({ 'we say': row, ...of((pair) => pair.words === both) })),
    { 'we say': `(all, where ${CLEAR_DB} dB or more lay between them)`, ...of(({ ahead }) => Math.abs(ahead) >= CLEAR_DB) },
  ]);

  const apart = (a, b) => Math.abs(Date.parse(a.day) - Date.parse(b.day)) / DAY;
  const steps = { 'the same day': [0, 0], '1 to 7 days': [1, 7], '8 to 30 days': [8, 30], '31 to 180 days': [31, 180], 'more than 180 days': [181, Infinity] };
  const times = Object.entries(steps).map(([time, [from, to]]) => {
    const fit = (a, b) => apart(a, b) >= from && apart(a, b) <= to;
    return { time, ...each((some) => compare(some, { fit })) };
  });
  show('By the time between the tests', times);
  const models = [
    { phones: 'the same model', ...each((some) => compare(some, { fit: (a, b) => a.model && a.model === b.model })) },
    { phones: 'two models', ...each((some) => compare(some, { fit: (a, b) => a.model !== b.model })) },
  ];
  show('By model of phone', models);
  const checks = Object.entries({ 'tests on other days': ({ day }) => day, 'tests with other models': ({ model }) => model })
    .map(([row, groupOf]) => ({ 'said by': row, ...each((some) => compare(rankedByTests(some, groupOf), { rankOf: ({ rank }) => rank })) }));
  show('The check: other tests in the same places instead of our words', checks);

  const all = 'all other countries';
  const alone = (text) => text.split(' ')[0]; // without its range
  keep('pairs', {
    ...Object.fromEntries(Object.entries(found).map(([name, pairs]) => [name, [thousands(pairs.length), range(pairs, isRight, ({ area }) => area)]])),
    'the same day': alone(times[0][all]), 'more than 180 days': alone(times.at(-1)[all]), 'the same model': alone(models[0][all]), 'two models': alone(models[1][all]),
    'said by other tests in Austria': checks.map(({ Austria }) => alone(Austria)),
    'in the Philippines': [home.length, home.filter(isRight).length],
  });
}
