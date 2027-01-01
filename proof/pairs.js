// Two networks were tested in one place, and our words for them differ. Did the better word belong to the stronger signal?
//   node proof/pairs.js
// Run tools/estimate.js and tools/world/signal.js first.
//
// A place is a small hexagon here, and we compare every two networks in it. A vote is one model of phone on one day. We take the difference between each vote
// of the one network and each of the other, and the middle one decides which network was stronger. A coin would be right in 50%.
//
// Is this way of counting at fault, when the answer is near 50%? For that we count once more in the same way, but let other tests in the same place say which
// network is the better one, instead of our words. They do not reach 100% either: the signal is not the same everywhere in 0.7 km2, inside and outside, and in
// every phone.
//
// This is never an answer about which network is better. It only says how much a difference between two of our words means.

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
const CLEAR_DB = 10; // from one bar of a standard Android phone to the next

/**
 * votes: [{ cell, area, network, says, dbm }]. For each place and two networks with different words there: { cell, area, words, ahead }, where ahead is by how
 * many dB the one with the better word was stronger, in the middle of all pairs of votes that fit(one, other). Below 0 it was the weaker one. Pairs that are
 * equally strong are left out, because they do not say anything. rankOf: what makes a vote the better one, instead of our words.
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

/** Whether the better word belonged to the stronger signal. */
export const isRight = ({ ahead }) => ahead > 0;

/** For the check: every second group of votes in a place (of a day, or of a model of phone) says how strong each network is there, as `rank`, and the other votes
 *  are given back to be compared. */
export function rankedByTests(votes, groupOf) {
  return [...Map.groupBy(votes, ({ cell }) => cell).values()].flatMap((here) => {
    const groups = [...new Set(here.map(groupOf))].sort();
    const isFirst = (vote) => groups.indexOf(groupOf(vote)) % 2 === 0;
    const ranks = new Map([...Map.groupBy(here.filter(isFirst), ({ network }) => network)].map(([network, some]) => [network, median(some.map(({ dbm }) => dbm))]));
    return here.filter((vote) => !isFirst(vote) && ranks.has(vote.network)).map((vote) => ({ ...vote, rank: ranks.get(vote.network) }));
  });
}

/** The votes in the Philippines, with our words for them. The page never uses these words for a network with few records, so such a network is left out. */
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
  // Austria has the most tests, and in Finland one model of phone made nearly all of them. So both stand alone.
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
    '"Good signal likely" and "4G likely"': 'good,4g', '"Good signal likely" and "Not enough records"': 'good,unknown', '"4G likely" and "Not enough records"': '4g,unknown',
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
