// Fits the line in tools/lib/strength.js to Arcep's measurements in France, and tests the estimate with them.
//   node proof/france.js
//
// Fitting and testing use different places. The mainland is split by hexagons of about 12,000 km2 (H3 resolution 3), half of them for
// each. Guadeloupe and Saint Martin are used for fitting, Martinique and French Guiana for testing.
//
// The fit is slightly flatter than the line in use, which is from before towers with widely spread antennas were excluded. The
// difference moves the outer limit by less than 0.2 km.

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
const FAR_KM = 12; // search radius for towers
const LINE_KM = 4; // only places this close to a tower are used for the fit
const MIN_TESTS = 8; // hexagons with fewer tests are skipped
const NO_4G = -140;
const LEVELS = ['strong', 'good', 'fair', 'weak', 'none'];

/** The median strength in a hexagon. Tests without 4G count as weaker than any other. Null with fewer than 3 readings. */
function strengthOf({ tests, with4g, dbm }) {
  const lost = 1 - with4g / tests;
  if (lost >= 0.5) return NO_4G;
  return dbm.length >= 3 ? dbm[Math.floor(((0.5 - lost) / (1 - lost)) * dbm.length)] : null;
}

/** Merges the tests of all years into one place per hexagon and network. */
function merge(rows) {
  const places = Map.groupBy(rows, ({ mcc, network, cell }) => `${mcc} ${network} ${cell}`);
  return [...places.values()].map((some) => {
    const sum = (key) => some.reduce((all, row) => all + row[key], 0);
    const place = { ...some[0], tests: sum('tests'), with4g: sum('with4g'), dbm: some.flatMap(({ dbm }) => dbm ?? []).sort((a, b) => a - b) };
    return { ...place, measured: strengthOf(place) };
  }).filter(({ tests, measured }) => tests >= MIN_TESTS && measured !== null);
}

/** Fits a line with the smallest sum of absolute errors. With squared errors, places without 4G would pull it too much. */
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
  const forTest = mainland ? parseInt(cellToParent(place.cell, 3).slice(4, 6), 16) % 2 === 1 : place.lat < 15.2; // Guadeloupe and Saint Martin are north of 15.2
  return { ...place, where: mainland ? 'France' : 'islands', forTest, far, says: far <= REACH_KM ? levelOf(strengthAt(far)) : null };
};
const rows = await readMeasured({ later: true });
const islandYears = [2019, 2020]; // later campaigns there, until 2024, only report the technology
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

// Accuracy by year. Only populated places, because sources.json doesn't have the road tests of every year. The phones changed from year to
// year, so each share has to be compared with "all of them".
const inYear = (year, where) => merge(rows.filter((row) => row.year === year && row.kind === 'habitations')).map(says).filter((place) => place.forTest && place.where === where);
const years = Object.entries({ France: [2020, 2022, 2023, 2024, 2025, 2026], islands: [2019, 2020, 2025, 2026] })
  .flatMap(([where, years]) => years.map((year) => {
    const some = inYear(year, where);
    return { where, year, places: some.length, 'all of them': percent(share(some, strongOrGood)), ...Object.fromEntries(WORDS.map(([word, level]) => [word, percent(share(some.filter((place) => place.says === level), strongOrGood))])) };
  }));
show('Strong or good in each year, where people live (test places only)', years);

// Same comparison as in pairs.js. Arcep tested all networks in the same places and recorded missing 4G, so its data is better suited for it
// than RTR-Netztest.
const answer = ({ far }) => answerOf(far <= REACH_KM ? strengthAt(far) : null);
const pairs = compare(test.map((place) => ({ ...place, area: cellToParent(place.cell, 5), says: answer(place), dbm: place.measured })));
const two = ['France', 'islands'].map((where) => {
  const some = pairs.filter(({ area }) => (cellToLatLng(area)[0] > 20) === (where === 'France')); // the islands are south of 20 degrees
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
