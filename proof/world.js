// Compares the estimate outside the Philippines with RTR-Netztest results. Writes networks/world-tested.json, the accuracy per country that
// the page shows.
//   node proof/world.js
// Run tools/world/signal.js first. The first run reads about 4 GB of tests, one month at a time (see tools/lib/netztest.js).
//
// tests.js defines which tests count, and abroad.js reads the estimate for a place. The country is that of the nearest town, as on the page.
//
// - "then" has the tests from the period of the tower data, and "now" the newest ones.
// - Places aren't independent, because many can share a phone and a tower. One only counts as independent if it differs from the others in
//   network, phone model or area (about 250 km2).
// - The app is from Austria, which has far more places than any other country. The result is therefore the median country, not the share of
//   all places.
//
// The line was fitted in France, and the labels were set with tests from the Philippines. Tests from Cambodia, Indonesia, Laos, Malaysia,
// Myanmar, Singapore, Taiwan, Thailand and Vietnam had also been looked at during development. No other country was used.

import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { writeText } from '../tools/lib/files.js';
import { isStarted } from '../tools/lib/main.js';
import { root } from '../tools/lib/sources.js';
import { sayAbroad, votesAbroad } from './abroad.js';
import { keep, percent, range, share, show, thousands } from './shares.js';
import { ALL, LAST, NO_4G, THEN, placesOf } from './tests.js';

const NOW = ['2025-10', LAST];
const MANY = 100; // independent places a country needs for its own number
const SOME = 10; // with fewer, the share isn't used
const FEW = 10; // fewer towers of a network than this around a place are checked separately
const WORDS = { good: 'Good signal likely', '4g': '4G likely', unknown: 'Not enough data' };

const isGood = ({ dbm }) => dbm >= -108; // strong or good
const on4g = ({ dbm }) => dbm > NO_4G;
const areaOf = ({ area }) => area;
const byCountry = (places) => [...Map.groupBy(places, ({ country }) => country)].sort(([a], [b]) => (a < b ? -1 : 1));
const independent = (places) => new Set(places.map(({ area, network, models }) => `${area} ${network} ${models[0]}`)).size;

/** The 10th percentile, median and 90th percentile of some shares. */
export const eightOfTen = (shares) => {
  const sorted = shares.toSorted((a, b) => a - b);
  return [0.1, 0.5, 0.9].map((part) => sorted[Math.round(part * (sorted.length - 1))]);
};

/**
 * What the page shows for each country: { others, countries: { DE: { places, right, show } } }. good: the places labeled "Good signal likely".
 * tested: the countries where phones tested a place with either label at any time. The estimate is untested in countries that are in neither.
 * others: the range of 8 in 10 countries with their own number, in tenths.
 *
 * Values of show:
 * number  The country's own share. Needs MANY independent places, with no more than half of them from one phone model. Otherwise the share
 *         would mostly describe that phone.
 * range   Too few tests for its own number, or too many from one phone model. The page shows `others` instead.
 * never   The page doesn't show "Good signal likely". It was wrong more often than right, or there are few tests and it was right less often
 *         than in `others`, so neither the number nor the range would be correct.
 */
export function verdicts(good, tested = []) {
  const list = byCountry(good).map(([country, places]) => {
    const model = Math.max(...Map.groupBy(places, ({ models: [first] }) => first).values().map(({ length }) => length)) / places.length;
    return { country, places: independent(places), right: share(places, isGood), model };
  });
  const own = list.filter(({ places, model }) => places >= MANY && model <= 0.5);
  const [from, , to] = eightOfTen(own.map(({ right }) => right));
  const others = [from, to].map((part) => Math.round(part * 10));
  const showOf = (one) => {
    if (own.includes(one)) return one.right < 0.5 ? 'never' : 'number';
    return one.places >= SOME && Math.round(one.right * 10) < others[0] ? 'never' : 'range';
  };
  const known = Object.fromEntries(list.map((one) => {
    const { country, places, right, model } = one;
    const sure = places >= SOME && { right: Number(right.toFixed(3)) }; // three digits, because the page rounds it to tenths
    return [country, { places, ...sure, show: showOf(one), ...(sure && model > 0.5 && { model: Number(model.toFixed(2)) }) }];
  }));
  const names = [...new Set([...tested, ...Object.keys(known)])].sort();
  return { others, countries: Object.fromEntries(names.map((country) => [country, known[country] ?? { places: 0, show: 'range' }])) };
}

/** The content of the file, with one line per country. */
const written = ({ others, countries }) => `{
 "about": "Accuracy of \\"Good signal likely\\" outside the Philippines, by country. Written by proof/world.js, which explains the values of show. Source: RTR-Netztest (CC BY 4.0). places: independent places tested. right: share of them where phones measured strong or good 4G, from 10 places. model: share of the most common phone model, if it is over half.",
 "from": "${THEN[0]}",
 "until": "${THEN[1]}",
 "others": ${JSON.stringify(others).replace(',', ', ')},
 "countries": {
${Object.entries(countries).map(([country, one]) => `  "${country}": ${JSON.stringify(one).replaceAll('":', '": ').replaceAll(',"', ', "')}`).join(',\n')}
 }
}
`;

if (isStarted(import.meta.url)) {
  const all = sayAbroad(placesOf(await votesAbroad({ then: THEN, now: NOW, ever: ALL })));
  const [then, now, ever] = ['then', 'now', 'ever'].map((period) => all.filter((place) => place.period === period));
  const saying = (places, word) => places.filter(({ says }) => says === word);
  const enough = (places) => independent(places) >= MANY;

  const middleCountry = (places, test) => {
    const [from, middle, to] = eightOfTen(byCountry(places).filter(([, some]) => enough(some)).map(([, some]) => share(some, test)));
    return `${percent(middle)} (${percent(from).slice(0, -1)} to ${percent(to).slice(0, -1)})`;
  };
  const inAustria = percent(share(then, ({ country }) => country === 'AT'));
  const table = (places) => Object.entries(WORDS).map(([word, words]) => {
    const some = saying(places, word);
    return { 'we say': words, places: some.length, 'strong or good': middleCountry(some, isGood), 'on 4G': middleCountry(some, on4g) };
  });
  for (const [period, places] of [[THEN, then], [NOW, now]]) {
    console.log(`\n${period.join(' to ')}: ${places.reduce((sum, { tests }) => sum + tests, 0)} tests in ${places.length} places in ${byCountry(places).length} countries, `
      + `${percent(share(places, ({ country }) => country === 'AT'))} of them in Austria.`);
    show(`The middle one of the countries with ${MANY} independent places, and in brackets where 8 of 10 lie`, table(places));
  }

  // Two baselines: "good" everywhere, and "good" in the same number of places, those nearest to a tower of any network. "Its nearest quarter"
  // shows whether a stricter limit would help.
  const points = (list) => percent(list.reduce((sum, one) => sum + one, 0) / list.length, 1).replace('%', ' points');
  const good = saying(then, 'good');
  const many = byCountry(then).filter(([, places]) => enough(saying(places, 'good')));
  const rivals = many.map(([country, places]) => {
    const ours = saying(places, 'good');
    return {
      country, places: ours.length, independent: independent(ours), 'strong or good': range(ours, isGood, areaOf),
      right: share(ours, isGood), always: share(places, isGood), anyMast: share(places.toSorted((a, b) => a.anyone - b.anyone).slice(0, ours.length), isGood),
      quarter: share(ours.toSorted((a, b) => b.line - a.line).slice(0, Math.ceil(ours.length / 4)), isGood),
    };
  });
  show(`"Good signal likely" in each country with ${MANY} independent places, ${THEN.join(' to ')}`, rivals.map(({ right, always, anyMast, quarter, ...row }) => ({
    ...row, 'its nearest quarter': percent(quarter), 'always "good"': percent(always), 'near any tower': percent(anyMast),
  })));
  const mean = (key) => percent(rivals.reduce((sum, row) => sum + row[key], 0) / rivals.length, 1);
  console.log(`Each of these ${rivals.length} countries has the same weight: ${mean('right')} where labeled, ${mean('anyMast')} near any tower, ${mean('always')} everywhere.`);

  // In rural areas all networks have few recorded towers, and tools/world/signal.js accepts as few as MASTS. This compares the labels there
  // with the other places of the same countries, using the same weight for each country.
  const thin = (place) => place.around < FEW;
  const countryside = ['good', '4g'].map((word) => {
    const [few, rest] = [saying(then, word).filter(thin), Map.groupBy(saying(then, word).filter((place) => !thin(place)), ({ country }) => country)];
    const some = few.filter(({ country }) => rest.has(country));
    const elsewhere = (test) => percent(some.reduce((sum, { country }) => sum + share(rest.get(country), test), 0) / some.length);
    return { 'we say': WORDS[word], places: some.length, countries: byCountry(some).length, 'strong or good': range(some, isGood, areaOf), 'other places': elsewhere(isGood), 'on 4G': range(some, on4g, areaOf), 'other places ': elsewhere(on4g) };
  });
  show(`Where fewer than ${FEW} masts of the network count around the place, ${THEN.join(' to ')}`, countryside);

  // If a country's number is more than chance, one half of its areas should predict the other half.
  const half = ({ area }) => parseInt(createHash('sha256').update(area).digest('hex')[0], 16) % 2;
  const halves = many.map(([, places]) => [0, 1].map((side) => share(saying(places, 'good').filter((place) => half(place) === side), isGood)));
  const one = halves.reduce((sum, [a]) => sum + a, 0) / halves.length;
  const [otherHalf, oneForAll] = [points(halves.map(([a, b]) => Math.abs(a - b))), points(halves.map(([, b]) => Math.abs(b - one)))];
  console.log(`The share of one half of the areas of a country is ${otherHalf} away from the other half, and one number for all countries is ${oneForAll} away.`);

  const result = verdicts(good, ever.filter(({ says }) => says !== 'unknown').map(({ country }) => country));
  writeText(join(root, 'networks/world-tested.json'), written(result));
  const shown = (word) => Object.entries(result.countries).filter(([, { show: what }]) => what === word);
  console.log(`\nnetworks/world-tested.json: ${shown('number').length} countries with a number of their own, ${shown('range').length} with the range of `
    + `${result.others.join(' to ')} of 10, ${shown('never').length} where we never say it.`);
  show('Never', shown('never').map(([country, { places, right }]) => ({ country, 'independent places': places, 'strong or good': percent(right) })));
  // The results of the other phone models
  const oneModel = Object.entries(result.countries).filter(([, { places, model }]) => model && places >= MANY);
  show('One model of phone made most of the places', oneModel.map(([country, { right, model }]) => {
    const places = good.filter((place) => place.country === country);
    const [most] = [...Map.groupBy(places, ({ models: [first] }) => first)].sort(([, a], [, b]) => b.length - a.length)[0];
    const others = places.filter(({ models: [first] }) => first !== most);
    return {
      country, model: percent(model), 'strong or good': percent(right),
      'independent places of others': independent(others), 'strong or good there': range(others, isGood, areaOf),
    };
  }));

  // Accuracy then and now. "All places" also includes the other labels and "Not enough data".
  const later = byCountry(saying(now, 'good')).flatMap(([country, places]) => {
    const [before, after] = [then, now].map((list) => list.filter((place) => place.country === country));
    if (!enough(places) || !enough(saying(before, 'good'))) return [];
    return [{
      country, 'then: strong or good': range(saying(before, 'good'), isGood, areaOf), 'now ': range(places, isGood, areaOf),
      'all places then': percent(share(before, isGood)), 'all places now': percent(share(after, isGood)),
    }];
  });
  show('"Good signal likely" then and now, in the countries with enough places in both times', later);

  keep('world', {
    table: table(then).map(({ places, ...row }) => [row['we say'], thousands(places), row['strong or good'], row['on 4G']]),
    'in Austria': inAustria,
    'nearest quarter in Mexico': percent(rivals.find(({ country }) => country === 'MX').quarter),
    'one half of a country and the other': otherHalf, 'one number for all': oneForAll,
    'better than "good" everywhere': points(rivals.map(({ right, always }) => right - always)), 'better than near any mast': points(rivals.map(({ right, anyMast }) => right - anyMast)),
    'few masts around': countryside.map((row) => [row['we say'], thousands(row.places), row['strong or good'], row['other places'], row['on 4G'], row['other places ']]),
    'countries then and now': later.length,
  });
}
