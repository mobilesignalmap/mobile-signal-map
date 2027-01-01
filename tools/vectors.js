// Writes spec/vectors.json, the test cases that both the JavaScript and the Android tests must reproduce.
//   node tools/vectors.js
// Only run it after an intended rule change, and review the diff.

import { writeFileSync } from 'node:fs';
import { hexAreas } from '../core/area.js';
import * as rules from '../core/rules.js';
import { makeToken } from '../core/token.js';
import { levelOf, voteOf } from '../core/vote.js';
import { weekOf } from '../core/week.js';

const secret = '000102030405060708090a0b0c0d0e0f101112131415161718191a1b1c1d1e1f';
const visit = (day, level, inside = null, showed5g = false) => ({ day, level, inside, showed5g });

const points = [[13.1391, 123.7438], [14.5995, 120.9842], [20.4487, 121.9702], [11.0534, 114.2841], [-6.2, 106.8166]];
const visits = [
  [visit(20816, 3)],
  [visit(20816, 0), visit(20816, 3)],
  [visit(20816, 3), visit(20816, 3), visit(20816, 3), visit(20817, 0)],
  [visit(20816, 3), visit(20817, 0), visit(20818, 3)],
  [visit(20700, 0), visit(20816, 3)],
  [visit(20787, 0), visit(20816, 3)],
  [visit(20786, 0), visit(20816, 3)],
  [visit(20816, 0, true), visit(20816, 3, false), visit(20817, 3, false)],
  [visit(20814, 1), visit(20815, 2, true), visit(20816, 2, true), visit(20817, 3, true)],
  [visit(20787, 3, null, true), visit(20815, 1), visit(20816, 1)],
  [visit(20786, 3, null, true), visit(20816, 3)],
];

const out = {
  about: 'Made by tools/vectors.js. The JavaScript and Android tests both read this file.',
  rules: { ...rules },
  weeks: ['1969-12-29', '1970-01-04', '1970-01-05', '2026-12-27', '2026-12-28', '2027-01-03', '2027-01-04'].map((date) => ({ date, week: weekOf(date) })),
  areas: points.map(([lat, lon]) => ({ lat, lon, areas: hexAreas(lat, lon) })),
  tokens: await Promise.all(
    [['ph:0500506012', 'globe'], ['ph:0500506012', 'smart'], [hexAreas(13.1391, 123.7438)[0], 'globe']].map(async ([area, network]) => ({
      secret, area, network, token: await makeToken(secret, area, network),
    })),
  ),
  levels: [['2g', -80], ['2g', null], ['3g', -100], ['4g', -108], ['4g', -109], ['4g', null], ['4g', -140], ['4g', -141], ['4g', -43], ['4g', -42], ['5g', -108], ['5g', -109], ['5g', -156], ['5g', -157], ['5g', -31], ['5g', -30], ['wifi', -50]].map(([tech, dbm]) => ({
    tech, dbm, level: levelOf(tech, dbm),
  })),
  votes: visits.map((list) => ({ visits: list, vote: voteOf(list) })),
};

writeFileSync(new URL('../spec/vectors.json', import.meta.url), `${JSON.stringify(out, null, 1)}\n`);
