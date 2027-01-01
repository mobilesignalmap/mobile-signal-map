// Fills a few towns with made-up reports, to try the website before there are real ones.
//   node tools/pretend.js [data folder]
// Every file it writes says "pretend": true. The website then says so above the answers, and tools/release-check.js
// refuses a release made from it.

import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { hexAreas } from '../core/area.js';
import { FRESH_WEEKS, MIN_PHONES } from '../core/rules.js';
import { localDate, monthOfWeek, weekOf } from '../core/week.js';
import { readJson } from './lib/files.js';
import { isStarted } from './lib/main.js';
import { ownNetworks } from './lib/networks.js';
import { writeResults } from './results.js';

// Legazpi, Basco and Siquijor: a city, a small island town far north, and a town on a small island in the south.
const TOWNS = ['0500506000', '0200901000', '1806106000'];

// How often a phone finds no signal, calls only, weak and good signal, in places of five kinds.
const KINDS = [
  [0, 0, 1, 9],
  [0, 0, 4, 6],
  [2, 2, 3, 3],
  [1, 8, 1, 0],
  [9, 1, 0, 0],
];

/** Rows like the server's. The same reports every time, so two people see the same page. */
export function pretendRows(towns, networks, week) {
  let seed = 1;
  const random = () => { // mulberry32
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const upTo = (n) => Math.floor(random() * n);
  const pick = (odds) => {
    let left = upTo(odds.reduce((a, b) => a + b, 0));
    return odds.findIndex((odd) => (left -= odd) < 0);
  };

  const votes = new Map();
  for (const { code, barangays } of towns) {
    for (const network of networks) {
      const usual = pick([4, 2, 2, 1, 0]);
      for (const { code: barangay, center: [lon, lat] } of barangays) {
        const kind = random() < 0.7 ? usual : pick([4, 3, 2, 1, 2]);
        const phones = upTo(random() < 0.4 ? 16 : 4); // in most barangays too few for an answer
        for (let phone = 0; phone < phones; phone++) {
          const level = pick(KINDS[kind]);
          const indoors = random() < 0.6;
          const vote = {
            level, week: week - upTo(40), typed: random() < 0.7, usual: level === 0 && random() < 0.5,
            inside: indoors ? level : null, outside: indoors ? null : level,
            powercut: random() < 0.5 ? random() < 0.6 : null,
          };
          vote.showed5g = !vote.typed && level === 3;
          // Like a real phone: one voice in each area around it.
          for (const area of [`ph:${barangay}`, `ph:${code}`, ...hexAreas(lat, lon)]) {
            const key = `${area}|${network}`;
            if (!votes.has(key)) votes.set(key, []);
            votes.get(key).push(vote);
          }
        }
      }
    }
  }
  return [...votes].filter(([, list]) => list.length >= MIN_PHONES).map(([key, list]) => {
    const [area, network] = key.split('|');
    return rowOf(area, network, list, week);
  });
}

// What the server's weekly run does with SQL.
function rowOf(area, network, votes, week) {
  const weight = (vote) => (week - vote.week < FRESH_WEEKS ? 1 : 0.5);
  const group = (level) => {
    const at = [0, 1, 2, 3].map((wanted) => votes.filter((vote) => level(vote) === wanted));
    return { n: at.map((list) => list.length), w: at.map((list) => list.reduce((all, vote) => all + weight(vote), 0)) };
  };
  const place = (part) => {
    const phones = part.n.reduce((a, b) => a + b, 0);
    return phones >= MIN_PHONES && (phones === votes.length || votes.length - phones >= MIN_PHONES) ? part : null;
  };
  const none = votes.filter((vote) => vote.level === 0).map((vote) => vote.week);
  const power = [true, false].map((stays) => votes.filter((vote) => vote.powercut === stays).length);
  return {
    area, network, ...group((vote) => vote.level),
    people: votes.filter((vote) => vote.typed).length, usual: votes.filter((vote) => vote.usual).length,
    short: none.length ? Math.max(...none) - Math.min(...none) <= 1 : null, last: monthOfWeek(Math.max(...votes.map((vote) => vote.week))),
    inside: place(group((vote) => vote.inside)), outside: place(group((vote) => vote.outside)),
    powercut: power[0] + power[1] >= MIN_PHONES ? power : null,
    showed5g: votes.filter((vote) => vote.showed5g).length >= MIN_PHONES || null,
  };
}

/** Puts pretend answers into the data folder of a website and returns the names of the towns. */
export function pretend(data, week = weekOf(localDate())) {
  const towns = TOWNS.map((code) => join(data, 'ph', 'town', `${code}.json`)).filter(existsSync).map((file) => readJson(file));
  const networks = ownNetworks().find(({ country }) => country === 'ph').networks.map(({ id }) => id);
  writeResults(data, { week, rows: pretendRows(towns, networks, week), pretend: true });
  return towns.map(({ name, province }) => `${name}, ${province}`);
}

if (isStarted(import.meta.url)) {
  console.log(`Added fake reports for ${pretend(process.argv[2] ?? 'data').join('; ')}`);
}
