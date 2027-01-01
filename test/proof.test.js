// How we count how often the estimate is right: which tests count, what is compared, and what the page may say afterwards. With made-up tests.
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { cellToLatLng, cellToParent, latLngToCell } from 'h3-js';
import { codesAbroad, sayAbroad, votesAbroad } from '../proof/abroad.js';
import { compare, isRight, rankedByTests } from '../proof/pairs.js';
import { median, range, share } from '../proof/shares.js';
import { LAST, NO_4G, placesOf, readVotes } from '../proof/tests.js';
import { eightOfTen, verdicts } from '../proof/world.js';
import { quote, runSql } from '../tools/lib/duckdb.js';
import { readJson } from '../tools/lib/files.js';
import { LINE } from '../tools/lib/strength.js';
import { MASTS, MASTS_ABROAD } from '../tools/world/signal.js';
import { noDuckdb } from './duckdb.js';
import { root } from './needs.js';

const many = (count, make) => Array.from({ length: count }, (_, i) => make(i));

test('ranges: 100 places that are right or wrong together in tens say as much as ten', () => {
  const right = ({ right }) => right;
  const alone = many(100, (i) => ({ right: i % 4 > 0, area: i }));
  assert.equal(range(alone, right), '75% (66 to 82)');
  assert.equal(range(alone, right, ({ area }) => area), range(alone, right));
  const together = many(20, (area) => many(10, () => ({ right: area % 4 > 0, area }))).flat();
  assert.equal(share(together, right), 0.75);
  assert.equal(range(together, right, ({ area }) => area), range(many(20, (i) => ({ right: i % 4 > 0 })), right));
  assert.equal(range([], right), '-');
  assert.deepEqual([median([3, 1, 2]), median([4, 1, 2, 3])], [2, 2.5]);
});

/** A table of tests as netztest() gives it. */
const HERE = { lat: 48.2, lon: 16.37 };
const tableOf = (tests) => `(select * from (values ${tests.map((more) => {
  const { month, day, lat, lon, accuracy, technology, rsrp, platform, model, network } = { ...HERE, month: '2024-01', day: '2024-01-05', accuracy: 10, technology: '4G', rsrp: -90, platform: 'Android', model: 'A', network: '232-01', ...more };
  return `(${[quote(month), quote(day), lat, lon, accuracy, quote(technology), rsrp, quote(platform), quote(model), quote(network)].join(', ')})`;
}).join(', ')}) as t(month, day, lat, lon, accuracy, technology, rsrp, platform, model, network))`;
const WHEN = { then: ['2023-01', '2024-09'] };

test('tests: a model of phone has one vote in a place, 3G counts as no 4G, and what we cannot use is left out', { skip: noDuckdb }, () => {
  const table = tableOf([
    { rsrp: -80 }, { rsrp: -90, day: '2024-01-06' }, { rsrp: -120, day: '2024-01-06' }, { model: 'B', technology: '3G', rsrp: 'null' }, { model: 'C', technology: '3G/4G', rsrp: -100 },
    { network: '232-3', rsrp: -70 }, { lat: 47, rsrp: -60 },
    { month: '2025-01', rsrp: -50 }, { platform: 'iOS' }, { accuracy: 101 }, { network: '262-01' }, { rsrp: 0, model: 'D' }, { rsrp: 'null', model: 'E' },
  ]);
  const networks = [{ id: 'a1', codes: ['232-1', '232-11'] }, { id: 'magenta', codes: ['232-03'] }];
  const votes = readVotes(table, networks, WHEN);
  const cell = latLngToCell(HERE.lat, HERE.lon, 8);
  const here = votes.filter((vote) => vote.cell === cell);
  assert.deepEqual(here.map(({ network, model, dbm, tests }) => [network, model, dbm, tests]), [['a1', 'A', -90, 3], ['a1', 'B', NO_4G, 1], ['a1', 'C', -100, 1], ['magenta', 'A', -70, 1]]);
  assert.ok(here.every(({ area }) => area === cellToParent(cell, 5)));
  assert.equal(votes.length, 5);

  const places = placesOf(votes);
  assert.deepEqual(places.map(({ network, dbm, models, tests }) => [network, dbm, models, tests]).sort(([, a], [, b]) => a - b), [['a1', -100, ['A', 'B', 'C'], 5], ['magenta', -70, ['A'], 1], ['a1', -60, ['A'], 1]]);
  const daily = readVotes(table, networks, WHEN, { daily: true }).filter((vote) => vote.cell === cell && vote.model === 'A' && vote.network === 'a1');
  assert.deepEqual(daily.map(({ day, dbm }) => [day, dbm]), [['2024-01-05', -80], ['2024-01-06', -105]]);
});

test('abroad: one name is one network, and a code that two networks share counts only where one of them uses it', { skip: noDuckdb }, async () => {
  const list = {
    networks: [
      { name: 'Vodafone', countries: ['DE'], codes: ['262-2'] }, { name: 'Vodafone', countries: ['NL'], codes: ['204-4'] },
      { name: 'AT&T', countries: ['US'], codes: ['310-410'] }, { name: 'Liberty', countries: ['PR'], codes: ['310-410'] },
      { name: 'Orange', countries: ['BE'], codes: ['206-4'] }, { name: 'Proximus', countries: ['BE'], codes: ['206-1', '206-4'] },
    ],
    leftOut: { countries: { UA: 255 } }, untested: { countries: { RU: 250 } },
  };
  assert.deepEqual(codesAbroad(list).alone, [{ id: 'vodafone', codes: ['262-2', '204-4'] }, { id: 'proximus', codes: ['206-1'] }]);
  const table = tableOf(['262-02', '204-04', '310-410', '206-01', '206-04'].map((network) => ({ network, model: network })));
  const said = async (country) => (await votesAbroad(WHEN, {}, { table, list, countryOf: () => country })).map((vote) => { assert.equal(vote.country, country); return vote.network; }).sort();
  assert.deepEqual(await said('US'), ['at-and-t', 'proximus', 'vodafone', 'vodafone']);
  assert.deepEqual(await said('PR'), ['liberty', 'proximus', 'vodafone', 'vodafone']);
  assert.deepEqual(await said('BE'), ['proximus', 'vodafone', 'vodafone']);
  for (const nowhere of ['PH', 'UA', 'RU', undefined]) assert.deepEqual(await said(nowhere), []);
});

test('abroad: we say of a place what its own masts say, and leave out a network that the page does not name', { skip: noDuckdb }, () => {
  const work = mkdtempSync(join(tmpdir(), 'mobile-signal-map-'));
  after(() => rmSync(work, { recursive: true }));
  const mastsFile = join(work, 'masts.parquet');
  const cell = latLngToCell(50, 10, 8);
  const [lat, lon] = cellToLatLng(cell);
  const mast = (network, north) => `(${quote(network)}, ${lat + north / 111.32}, ${lon}, 10000, 0.1)`;
  runSql(`copy (select * from (values ${[mast('near', 0.3), mast('near', 3), mast('far', 2), mast('gap', 4), mast('gone', 90)].join(', ')}) as t(network, lat, lon, samples, spread)) to ${quote(mastsFile)} (format parquet);`);
  const said = sayAbroad(['near', 'far', 'gap', 'gone'].map((network) => ({ network, cell, dbm: -90 })), mastsFile);
  assert.deepEqual(said.map(({ network, says, dbm }) => [network, says, dbm]), [['near', 'good', -90], ['far', '4g', -90], ['gap', 'unknown', -90]]);
  assert.ok(said.every(({ anyone }) => Math.abs(anyone - 0.3) < 0.01));
});

/** Places in a country: `right` of them strong or good, each in its own area, or all in one. */
const country = (name, count, right, { model = (i) => `phone ${i}`, area = (i) => i } = {}) => many(count, (i) => ({ country: name, area: `${name} ${area(i)}`, network: 'one', models: [model(i)], dbm: i < count * right ? -100 : -115 }));

test('the page says a number only where many places of many phones were tested, and never "good" where it was wrong too often', () => {
  const others = [0.6, 0.65, 0.7, 0.75, 0.8, 0.85, 0.9].flatMap((right, i) => country(`O${i}`, 200, right));
  const { others: spread, countries } = verdicts([
    ...others, ...country('MANY', 100, 0.73), ...country('HALF', 100, 0.45), ...country('FEW', 99, 0.73), ...country('LOW', 20, 0.45), ...country('ONCE', 2, 0),
    ...country('SAME', 300, 0.9, { area: () => 1, model: () => 'one phone' }), ...country('FLEET', 300, 0.9, { model: (i) => (i < 160 ? 'one phone' : `phone ${i}`) }),
  ], ['LATER', 'MANY']);
  assert.deepEqual(spread, [6, 9]);
  assert.deepEqual(countries.MANY, { places: 100, right: 0.73, show: 'number' });
  assert.deepEqual(countries.FEW, { places: 99, right: 0.737, show: 'range' });
  assert.deepEqual([countries.HALF.show, countries.LOW.show], ['never', 'never']);
  assert.deepEqual(countries.ONCE, { places: 2, show: 'range' }); // two places are no reason for anything
  assert.deepEqual(countries.SAME, { places: 1, show: 'range' }); // 300 places of one phone in one area are one
  assert.deepEqual(countries.FLEET, { places: 300, right: 0.9, show: 'range', model: 0.53 });
  assert.deepEqual(countries.LATER, { places: 0, show: 'range' }); // somebody tested there, but not in the time of the records
  assert.deepEqual(Object.keys(countries), Object.keys(countries).toSorted());
  assert.deepEqual(eightOfTen(many(11, (i) => i / 10)), [0.1, 0.5, 0.9]);
});

const vote = (network, says, dbm, more) => ({ cell: 'here', area: 'around', network, says, dbm, ...more });

test('two networks: the better word is compared with the stronger signal, whatever the order', () => {
  const pair = [vote('a', 'good', -90), vote('b', '4g', -100)];
  for (const votes of [pair, pair.toReversed()]) assert.deepEqual(compare(votes), [{ cell: 'here', area: 'around', words: 'good,4g', ahead: 10 }]);
  assert.deepEqual(compare([vote('a', 'good', -100), vote('b', 'unknown', -90)]).map(({ ahead }) => ahead), [-10]);
  assert.deepEqual(compare([vote('a', 'good', -90), vote('b', 'good', -100)]), []); // the same word
  assert.deepEqual(compare([vote('a', 'good', -90), vote('b', '4g', -90)]), []); // equally strong
  assert.deepEqual(compare([vote('a', 'good', -90), vote('b', '4g', -100, { cell: 'elsewhere' })]), []);
  assert.equal(compare([vote('a', 'good', -90), vote('b', '4g', -100), vote('c', 'unknown', -95)]).length, 3);
});

test('two networks: many tests of one place are one case, and only those that fit are compared', () => {
  const votes = [vote('a', 'good', -90, { day: 1 }), vote('a', 'good', -120, { day: 2 }), vote('b', '4g', -100, { day: 1 }), vote('b', '4g', -105, { day: 3 })];
  assert.deepEqual(compare(votes).map(({ ahead }) => ahead), [-2.5]);
  assert.deepEqual(compare(votes, { fit: (a, b) => a.day === b.day }).map(({ ahead }) => ahead), [10]);
  assert.deepEqual(compare(votes, { fit: () => false }), []);
});

test('two networks: the counting gives a coin 50%, and a place that never changes 100%', () => {
  // Every way to give three words to three networks, with the same measured strengths.
  const orders = [[0, 1, 2], [0, 2, 1], [1, 0, 2], [1, 2, 0], [2, 0, 1], [2, 1, 0]];
  const coin = orders.flatMap((order) => compare(['a', 'b', 'c'].map((network, i) => vote(network, ['good', '4g', 'unknown'][order[i]], [-90, -103, -111][i]))));
  assert.equal(coin.length, 18);
  assert.equal(share(coin, isRight), 0.5);

  // Our words are wrong here, but the tests of one day tell the other day.
  const votes = ['2024-01-01', '2024-01-02'].flatMap((day) => [vote('a', '4g', -90, { day }), vote('b', 'good', -100, { day })]);
  assert.equal(share(compare(votes), isRight), 0);
  const others = rankedByTests(votes, ({ day }) => day);
  assert.deepEqual([...new Set(others.map(({ day }) => day))], ['2024-01-02']); // never the tests that already said which one is stronger
  assert.equal(share(compare(others, { rankOf: ({ rank }) => rank }), isRight), 1);
  assert.deepEqual(rankedByTests(votes.slice(0, 2), ({ day }) => day), []); // with one day there is nothing to compare
  assert.deepEqual(compare(others.map((one) => ({ ...one, says: 'good' })), { rankOf: ({ rank }) => rank }), []); // only where our words differ, so that both can be compared
});

test('networks/world-tested.json has only sums for whole countries', () => {
  const { others, countries, ...rest } = readJson(root, 'networks/world-tested.json');
  assert.deepEqual(Object.keys(rest), ['about', 'from', 'until']);
  assert.ok(others.length === 2 && others.every(Number.isInteger) && others[0] < others[1]);
  for (const [country, { places, show, right, model, ...more }] of Object.entries(countries)) {
    assert.match(country, /^[A-Z]{2}$/);
    assert.deepEqual(more, {}, country);
    assert.ok(Number.isInteger(places) && ['number', 'range', 'never'].includes(show), country);
    if (show === 'number') assert.ok(places >= 100 && right >= 0.5 && model === undefined, country);
  }
});

// The numbers in our words. The scripts write them into proof/numbers.json and networks/world-tested.json, and nobody may forget a sentence when they change.

const { others, countries, from, until } = readJson(root, 'networks/world-tested.json');
const numbers = readJson(root, 'proof/numbers.json');
const english = readJson(root, 'site/i18n/en.json');

/** All numbers in a text or a list, in their order: "76% (60 to 88) on 4G" has 76, 60 and 88. */
const figures = (words) => String([words].flat(Infinity).join(' ')).replace(/\b[45]G\b|\]\([^)]*\)/g, ' ').match(/\d+(?:[.,]\d+)*/g) ?? [];
const same = (words, wanted, where) => assert.deepEqual(figures(words), figures(wanted), `${where}: ${JSON.stringify(words).slice(0, 160)}`);

const right = (...codes) => codes.map((code) => Math.round(countries[code].right * 100));
const NEVER = Object.keys(countries).filter((country) => countries[country].show === 'never');
const worst = [Math.min(...right(...NEVER)), Math.max(...right(...NEVER))];
const inTen = (percent) => Math.round(parseInt(percent) / 10);
const years = [from, until].map((month) => month.slice(0, 4));
const { world, pairs, vermont, france, philippines, records } = numbers;
const pairOf = ([count, share]) => [share.split(' ')[0], count];

test('the page about the method says the numbers of the last run', () => {
  const { sections } = english.method;
  const [{ text }] = sections;
  const after = (title) => { const at = text.findIndex((one) => one.title === title); assert.ok(at > 0, title); return at; };
  const [home, abroad, two, weak] = ['How often it was right', 'How often it was right in other countries', 'Why it does not compare networks', 'Why it never says weak'].map(after);
  const about = sections.find(({ title }) => title === 'Around the world');
  same(text[home + 1], [philippines.tests, 2018, LAST.slice(0, 4), philippines.models, philippines.places], 'method.html');
  same(text[home + 2].table.slice(1).map(([, ...row]) => row), philippines.table.map(([, places, , good, , on4g]) => [places, good, on4g]), 'method.html');
  same(text[home + 4].list[2], [inTen(philippines['a single test']), 10], 'method.html');
  same(text[home + 5], [france.table[0][3], france.table[0][2], france.table[2][3], france.table[2][2]], 'method.html');

  same(text[abroad + 1], [years, 8, 10], 'method.html');
  same(text[abroad + 2].table.slice(1).map(([, ...row]) => row), world.table.map(([, ...row]) => row), 'method.html');
  const [each, beats, never, failed] = text[abroad + 3].list;
  same(each, [right('ID', 'DE', 'MX'), inTen(right('DE')), 10, others, 10], 'method.html');
  same(beats, [parseInt(world.table[0][2]), world['better than "good" everywhere'], world['better than near any mast']], 'method.html');
  same(never, worst, 'method.html');
  same(failed, vermont.table[1].slice(2), 'method.html');

  same(text[two + 1], [pairOf(pairs.Austria), pairOf(pairs.Finland), pairOf(pairs['all other countries']), pairOf(france['two networks'][0]), 50, pairs['in the Philippines'][0]], 'method.html');
  same(text[weak + 1], france['better than fair'], 'method.html');
  same(about.text[1].list[0], [MASTS, '1,750', MASTS_ABROAD, 40], 'method.html');

  const names = new Intl.DisplayNames(['en'], { type: 'region' });
  const left = NEVER.map((country) => names.of(country)).sort().map((name) => name.replace('Dominican', 'the Dominican'));
  const count = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'][NEVER.length];
  assert.ok(never.startsWith(`**In ${count} countries we never say “Good signal likely”:** ${new Intl.ListFormat('en-GB').format(left)}.`), left.join());
});

test('"About this map" and the panel say the numbers of the last run', () => {
  const { about, map } = english;
  const part = (parts, title) => parts.find((one) => one.title === title).text;
  const shares = [pairs.Austria, pairs.Finland, pairs['all other countries'], france['two networks'][0]].map((pair) => parseInt(pair[1]));
  same(map.signal.tested, [2, 3], 'About'); // the same number stands in the panel
  same(part(about.parts, 'Estimated 4G signal')[1], [philippines.places[0], 2018, LAST.slice(0, 4), 2, 3, inTen(philippines.table[1][5]), 10], 'About');
  assert.equal(philippines.table[0][3].split(' ')[0], '67%'); // 2 of 3
  same(part(about.world, 'Estimated 4G signal')[2], [6, 10, 5], 'About'); // fewer than 6 of 10
  assert.ok(shares.every((share) => share > 50 && share < 60), shares.join());
  same(part(about.world, 'Which networks')[0], [MASTS], 'About');
});

test('docs/method.md says the numbers of the last run', () => {
  const text = readFileSync(join(root, 'docs/method.md'), 'utf8');
  /** The rows of the table that follows some words. */
  const tableAfter = (words) => {
    const at = text.indexOf(words);
    assert.ok(at > 0, words);
    return text.slice(at).match(/(?:^ *\|.*\n)+/m)[0].trim().split('\n').slice(2).map((row) => row.split('|').slice(1, -1).map((cell) => cell.trim()));
  };
  const after = (words) => { // to the end of the paragraph, or to the next point of a list
    const [, more] = text.split(words);
    assert.ok(more, words);
    return more.split(/\n\n|\n- /)[0];
  };
  const rows = (table, from) => table.map((row) => row.slice(from));
  same(after('**The curve.** `proof/france.js` finds '), [france.line[0], 1, france.line[1], -LINE.tenTimesFarther, 0.2], 'the curve');
  same(rows(tableAfter('**The test in the Philippines**'), 1), rows(philippines.table, 1), 'the Philippines');
  same(after('In the first half, with '), [philippines.places[1], philippines['strong or good in the first half'], 7], 'the first half');
  same(after('a model of phone counts once in it.'), [philippines['one model of phone'], philippines['a single test']], 'one model');
  same(rows(tableAfter('**The share is not the same for each network.**'), 1), rows(philippines.networks, 1), 'networks');
  same(tableAfter('**The test in France**').map(([, , ...row]) => row), [0, 1, 2, 3].map((i) => france.table[i].slice(2)), 'France');

  same(after('*A word for weak signal.*'), france['better than fair'], 'weak');

  same(after('- **Why only 3 masts?**'), [10, 10, world['few masts around'].map(([, places, good, elsewhere]) => [good.split(' ')[0], places, elsewhere])], 'few masts');
  assert.ok(text.includes(`at least ${MASTS} masts of the network`) && text.includes(`**Why ${MASTS_ABROAD} where the network is not at home?**`));
  same(rows(tableAfter('**The test**, by [`proof/world.js`]'), 1), rows(world.table, 1), 'the world');
  same(after('**The test**, by [`proof/world.js`]').split('The app comes')[0], years, 'the time of the tests');
  assert.equal(inTen(world['in Austria']), 4); // "four in ten places are there"
  same(after('- **Each country has its own number.**'), [right('ID', 'DE', 'MX'), world['nearest quarter in Mexico'], world['one half of a country and the other'], world['one number for all']], 'each country');
  same(after('- **Few tests.**'), [100, others, 10, ['BG', 'FI'].map((code) => Math.round(countries[code].model * 100))], 'few tests');
  same(after('- **Where we never say it.**'), [Math.min(...NEVER.map((code) => countries[code].places)), Math.max(...NEVER.map((code) => countries[code].places)), worst], 'never');
  same(after('- **It does not know much more than something simple.**'), [world['better than "good" everywhere'], world['better than near any mast']], 'something simple');
  const [then, middle, now] = france.years;
  same(after('- **Does it get old?**'), [world['countries then and now'], 2025, 2026, then[1], then[0], middle[1], middle[0], now[1], now[0], then[2], middle[2], now[2], records.DE[0], 2022, 2024, records.DE[1], 2025, records.TH], 'old');
  same(rows(tableAfter('**Where somebody also wrote down'), 1), rows(vermont.table, 1), 'Vermont');

  const people = [pairs.Austria, pairs.Finland, pairs['all other countries'], ...france['two networks'], ['', '50%']];
  same(rows(tableAfter('## Two networks in one place'), 1), people, 'two networks');
  same(after('- **It is not the time between the tests.**'), ['the same day', 'more than 180 days', 'the same model', 'two models'].map((row) => pairs[row]), 'time');
  same(after('- **It is not the way of counting.**'), [pairs['said by other tests in Austria'], 100, 0.7, 2], 'counting');
  same(after('- **It is not that phones without a connection are missing.**'), vermont['only one of two had internet'], 'no connection');
  same(after('- **In the Philippines** phones tested'), pairs['in the Philippines'], 'two networks at home');
});

test('the README says the numbers of the last run', () => {
  const text = readFileSync(join(root, 'README.md'), 'utf8').replace(/\s+/g, ' ');
  const point = (title) => { const [, more] = text.split(`- **${title}**`); assert.ok(more, title); return more.split('- **')[0]; };
  same(point('We tested the estimate and say how often it is wrong.'), [philippines.table[0][1], philippines.table[0][3].split(' ')[0], 2, 3], 'README');
  const enough = Object.values(countries).filter(({ places }) => places >= 100).map(({ right }) => Math.round(right * 100)).sort((a, b) => a - b);
  const middle = parseInt(world.table[0][2]);
  same(point('It was tested around the world too.'), [enough.length, enough[0], enough.at(-1), middle], 'README');
  assert.equal(enough.filter((share) => share >= middle).length, enough.length / 2); // "in half of these countries"
  same(point(`What does ${middle}% have to beat?`), [world['better than "good" everywhere'], world['better than near any mast']], 'README');
  same(point('It does not compare networks.'), [pairs['all other countries'][1].split(' ')[0], 50], 'README');
});
