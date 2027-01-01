// What phones really had in the rest of the world, against what we say there. Writes networks/world-tested.json, from which the page says how often the
// estimate was right in a country.
//   node proof/world.js
// Run tools/world/signal.js first. The first run reads about 4 GB of tests, one month after the other (see tools/lib/netztest.js).
//
// tests.js and abroad.js say which tests count, and what we say in a place. The country of a place is that of the nearest town, as on the page.
//
// - "Then" are the tests from the time of our records, and "now" are the newest.
// - Places are not independent: many can be of one phone and one mast. A place is only counted as independent of the others when it is another network,
//   another model of phone, or in another area of about 250 km2.
// - The app comes from Austria, and no other country has so many places. So we do not say the share of all places, but that of the middle country.
//
// The line comes from France and the words from the Philippines. When we looked for the method, we had also seen tests from Cambodia, Indonesia, Laos,
// Malaysia, Myanmar, Singapore, Taiwan, Thailand and Vietnam. No other country had a part in it.

import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { writeText } from '../tools/lib/files.js';
import { isStarted } from '../tools/lib/main.js';
import { root } from '../tools/lib/sources.js';
import { sayAbroad, votesAbroad } from './abroad.js';
import { keep, percent, range, share, show, thousands } from './shares.js';
import { ALL, LAST, NO_4G, THEN, placesOf } from './tests.js';

const NOW = ['2025-10', LAST];
const MANY = 100; // independent places that a country needs for a number of its own
const SOME = 10; // with fewer, a share says nothing at all
const FEW = 10; // masts of a network around a place
const WORDS = { good: 'Good signal likely', '4g': '4G likely', unknown: 'Not enough records' };

const isGood = ({ dbm }) => dbm >= -108; // strong or good
const on4g = ({ dbm }) => dbm > NO_4G;
const areaOf = ({ area }) => area;
const byCountry = (places) => [...Map.groupBy(places, ({ country }) => country)].sort(([a], [b]) => (a < b ? -1 : 1));
const independent = (places) => new Set(places.map(({ area, network, models }) => `${area} ${network} ${models[0]}`)).size;

/** Where 8 of 10 of some shares lie, and the middle one: [from, middle, to]. */
export const eightOfTen = (shares) => {
  const sorted = shares.toSorted((a, b) => a - b);
  return [0.1, 0.5, 0.9].map((part) => sorted[Math.round(part * (sorted.length - 1))]);
};

/**
 * What the page may say about each country: { others, countries: { DE: { places, right, show } } }. good: the places where we say "Good signal likely".
 * tested: every country where phones tested a place with one of our words at any time. If a country is in neither, nobody has tested our estimate there.
 *
 * number  its own share. For that it needs MANY independent places, and no model of phone may have made more than half of them: else we would only know
 *         how good we are for that phone, or for the few people who have it.
 * range   only a few phones tested there, so the page says how it was in 8 of 10 other countries.
 * never   the page does not say "Good signal likely" there. It was wrong more often than right, or few phones tested it and it was right less often than in
 *         8 of 10 other countries. Then neither the number nor the range would be true.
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
    const sure = places >= SOME && { right: Number(right.toFixed(3)) }; // three figures, because the page rounds it to tenths
    return [country, { places, ...sure, show: showOf(one), ...(sure && model > 0.5 && { model: Number(model.toFixed(2)) }) }];
  }));
  const names = [...new Set([...tested, ...Object.keys(known)])].sort();
  return { others, countries: Object.fromEntries(names.map((country) => [country, known[country] ?? { places: 0, show: 'range' }])) };
}

/** The file, with a line for each country. */
const written = ({ others, countries }) => `{
 "about": "How often \\"Good signal likely\\" was right outside of the Philippines: in this share of the places phones measured strong or good 4G. Made by proof/world.js from the tests of RTR-Netztest (CC BY 4.0). It explains the words in show. places: only independent ones. right: that share, from 10 places on. model: the share of one model of phone, where it made most of the places.",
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

  // Two rivals that know less. One always says "good". The other does not know whose mast it is: it says "good" as often as we do, where a mast of any network
  // is nearest. "The nearest quarter" shows whether a stricter limit would help.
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
    ...row, 'its nearest quarter': percent(quarter), 'always "good"': percent(always), 'near any mast': percent(anyMast),
  })));
  const mean = (key) => percent(rivals.reduce((sum, row) => sum + row[key], 0) / rivals.length, 1);
  console.log(`Each of these ${rivals.length} countries counts the same: ${mean('right')} where we say it, ${mean('anyMast')} near any mast, ${mean('always')} everywhere.`);

  // In the countryside all networks have few records, and tools/world/signal.js takes MASTS masts for enough there. Are the words right in such places too? They
  // are compared with the other places of the same countries, and a country counts there as much as it does here.
  const thin = (place) => place.around < FEW;
  const countryside = ['good', '4g'].map((word) => {
    const [few, rest] = [saying(then, word).filter(thin), Map.groupBy(saying(then, word).filter((place) => !thin(place)), ({ country }) => country)];
    const some = few.filter(({ country }) => rest.has(country));
    const elsewhere = (test) => percent(some.reduce((sum, { country }) => sum + share(rest.get(country), test), 0) / some.length);
    return { 'we say': WORDS[word], places: some.length, countries: byCountry(some).length, 'strong or good': range(some, isGood, areaOf), 'other places': elsewhere(isGood), 'on 4G': range(some, on4g, areaOf), 'other places ': elsewhere(on4g) };
  });
  show(`Where fewer than ${FEW} masts of the network count around the place, ${THEN.join(' to ')}`, countryside);

  // Is the number of a country more than chance? Then one half of its areas foretells the other half.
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
  // What do the other phones say there?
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

  // Does it get old? "All places" are those with any of our words or none.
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
