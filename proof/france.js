// Finds the line in tools/lib/strength.js, and tests the estimate where official teams measured.
//   node proof/france.js
//
// Places used to find the line are never used to test it: France is cut into hexagons of about 12,000 km2 (H3 resolution 3), every second one for each
// job. Of the islands, Guadeloupe and Saint Martin help to find the line, Martinique and French Guiana only test it.
//
// The line comes out a little flatter than the one we use. We found ours before we left out the masts whose antennas lie far apart, and kept it.
// It moves the farthest limit by less than 0.2 km.

import { join } from 'node:path';
import { cellToLatLng, cellToParent } from 'h3-js';
import { around } from '../tools/lib/near.js';
import { root, sourceFile } from '../tools/lib/sources.js';
import { LINE, REACH_KM, answerOf, distance, levelOf, strengthAt } from '../tools/lib/strength.js';
import { findMasts } from '../tools/masts.js';
import { readMeasured } from './measured.js';
import { compare, isRight } from './pairs.js';
import { keep, percent, range, share, show, thousands } from './shares.js';

const CODES = [
  [208, 1, 'Orange'], [208, 10, 'SFR'], [208, 15, 'Free'], [208, 20, 'Bouygues'],
  [340, 1, 'Orange'], [340, 2, 'SFR'], [340, 20, 'Digicel'],
];
const FAR_KM = 12; // the farthest mast we look for
const LINE_KM = 4; // the line is found with places this near
const MIN_TESTS = 8; // a hexagon with fewer tests says too little
const NO_4G = -140;
const LEVELS = ['strong', 'good', 'fair', 'weak', 'none'];

/** The middle test of a hexagon, where a test without 4G counts as weaker than any other. */
function strengthOf({ tests, with4g, dbm }) {
  const lost = 1 - with4g / tests;
  if (lost >= 0.5) return NO_4G;
  return dbm.length >= 3 ? dbm[Math.floor(((0.5 - lost) / (1 - lost)) * dbm.length)] : null;
}

/** One place for each hexagon and network, with the tests of all years. */
function merge(rows) {
  const places = Map.groupBy(rows, ({ mcc, network, cell }) => `${mcc} ${network} ${cell}`);
  return [...places.values()].map((some) => {
    const sum = (key) => some.reduce((all, row) => all + row[key], 0);
    const place = { ...some[0], tests: sum('tests'), with4g: sum('with4g'), dbm: some.flatMap(({ dbm }) => dbm ?? []).sort((a, b) => a - b) };
    return { ...place, measured: strengthOf(place) };
  }).filter(({ tests, measured }) => tests >= MIN_TESTS && measured !== null);
}

/** The line with the smallest sum of errors (not squares, so that places without 4G do not pull too much). */
function findLine(points) {
  let [a, b] = [-100, -15];
  for (let round = 0; round < 80; round++) {
    let [w, x, y, xx, xy] = [0, 0, 0, 0, 0];
    for (const { log, dbm, weight } of points) {
      const k = weight / Math.max(0.3, Math.abs(dbm - a - b * log));
      w += k; x += k * log; y += k * dbm; xx += k * log * log; xy += k * log * dbm;
    }
    b = (w * xy - x * y) / (w * xx - x * x);
    a = (y - b * x) / w;
  }
  return { at1km: Number(a.toFixed(1)), tenTimesFarther: Number(b.toFixed(1)) };
}

const masts = findMasts({ mozilla: await sourceFile('mozilla'), codes: CODES, masts: join(root, 'build/proof/masts.ndjson') }).filter(({ far }) => !far);
const finders = new Map([...Map.groupBy(masts, ({ mcc, network }) => `${mcc} ${network}`)].map(([key, list]) => [key, around(list, FAR_KM)]));
const says = (place) => {
  const near = finders.get(`${place.mcc} ${place.network}`)(place.lat, place.lon);
  const far = Math.min(Infinity, ...near.map((mast) => distance(mast.km, mast)));
  const mainland = place.mcc === 208;
  const forTest = mainland ? parseInt(cellToParent(place.cell, 3).slice(4, 6), 16) % 2 === 1 : place.lat < 15.2; // Guadeloupe is north of 15.2
  return { ...place, where: mainland ? 'France' : 'islands', forTest, far, says: far <= REACH_KM ? levelOf(strengthAt(far)) : null };
};
const rows = await readMeasured({ later: true });
const islandYears = [2019, 2020]; // the campaigns after that, until 2024, tell only the technology there
const places = merge(rows.filter(({ mcc, year }) => (mcc === 208 ? year <= 2023 : islandYears.includes(year)))).map(says);

const used = places.filter(({ forTest, far }) => !forTest && far <= LINE_KM);
const islands = used.filter(({ where }) => where === 'islands').length;
const points = used.map(({ far, measured, where }) => ({ log: Math.log10(far), dbm: Math.max(measured, -125), weight: where === 'islands' ? used.length / islands : 1 }));
const found = findLine(points);
show(`The line, dBm. ${places.length} places: ${places.filter(({ forTest }) => !forTest).length} to find it, ${places.filter(({ forTest }) => forTest).length} for the test`, [
  { line: 'found here, France and islands count half each', ...found }, { line: 'in tools/lib/strength.js', ...LINE },
]);

const strongOrGood = ({ measured }) => ['strong', 'good'].includes(levelOf(measured));
const parts = (list) => ({
  places: list.length, 'strong or good': percent(share(list, strongOrGood)),
  ...Object.fromEntries(LEVELS.map((level) => [level, percent(share(list, ({ measured }) => levelOf(measured) === level))])),
});
const test = places.filter(({ forTest }) => forTest);
const WORDS = [['Good signal likely', 'strong'], ['4G likely', 'good']];
const measured = WORDS.flatMap(([word, level]) => ['France', 'islands'].map((where) => ({ where, 'we say': word, ...parts(test.filter((place) => place.where === where && place.says === level)) })));
show('What was measured where we say something (test places only)', measured);

// Does the estimate get old? The teams go out every year. Only the places where people live, because we do not have the roads of each year. The phones were
// others in each year, so look at the distance to "all of them", and not only at the share.
const inYear = (year, where) => merge(rows.filter((row) => row.year === year && row.kind === 'habitations')).map(says).filter((place) => place.forTest && place.where === where);
const years = Object.entries({ France: [2020, 2022, 2023, 2024, 2025, 2026], islands: [2019, 2020, 2025, 2026] })
  .flatMap(([where, years]) => years.map((year) => {
    const some = inYear(year, where);
    return { where, year, places: some.length, 'all of them': percent(share(some, strongOrGood)), ...Object.fromEntries(WORDS.map(([word, level]) => [word, percent(share(some.filter((place) => place.says === level), strongOrGood))])) };
  }));
show('Strong or good in each year, where people live (test places only)', years);

// The teams tested all networks in the same places, and noted where there was no 4G. So this answers the question of pairs.js better than the tests of other people.
const answer = ({ far }) => answerOf(far <= REACH_KM ? strengthAt(far) : null);
const pairs = compare(test.map((place) => ({ ...place, area: cellToParent(place.cell, 5), says: answer(place), dbm: place.measured })));
const two = ['France', 'islands'].map((where) => {
  const some = pairs.filter(({ area }) => (cellToLatLng(area)[0] > 20) === (where === 'France')); // the islands lie south of that
  return { where, pairs: some.length, 'better word, stronger signal': range(some, isRight, ({ area }) => area) };
});
show('Two networks in one place, and our words differ: the better word belonged to the stronger signal (test places only)', two);

const fair = parts(places.filter(({ where, far }) => where === 'France' && far > REACH_KM && far <= LINE_KM));
show(`If we went on to ${LINE_KM} km and said "fair" (France, all places)`, [fair]);

keep('france', {
  line: [String(-found.at1km), (-found.tenTimesFarther).toFixed(1)],
  table: measured.map((row) => [row['we say'], row.where === 'France' ? 'mainland' : 'islands', thousands(row.places), row['strong or good'], row.none]),
  'better than fair': fair['strong or good'],
  years: years.filter(({ where, year }) => where === 'France' && [2020, 2023, 2026].includes(year)).map((row) => [String(row.year), row['Good signal likely'], row['all of them']]),
  'two networks': two.map((row) => [thousands(row.pairs), row['better word, stronger signal']]),
});
