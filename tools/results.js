// Converts the server's grouped report counts to the files that the website reads.
//   node tools/results.js <server URL or saved page> [data folder]

import { existsSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { cellToParent } from 'h3-js';
import { parseArea } from '../core/area.js';
import { labelOf } from '../core/label.js';
import { METHOD, MIN_PHONES } from '../core/rules.js';
import { localDate } from '../core/week.js';
import { readJson, writeJson } from './lib/files.js';
import { isStarted } from './lib/main.js';
import { ownNetworks } from './lib/networks.js';

const sum = (list) => list.reduce((a, b) => a + b, 0);

/** Reads all pages of the last weekly run: { week, rows, pretend }. */
export async function readResults(source) {
  const online = /^https?:\/\//.test(source);
  const rows = [];
  let week;
  let after = '';
  let pretend = false;
  do {
    const page = online ? await fetchPage(source, after) : readJson(source);
    if (page.method !== METHOD) throw new Error(`the server uses method ${page.method}, but this version uses method ${METHOD}`);
    if (week !== undefined && page.week !== week) throw new Error('the weekly run started during the download, run this again');
    page.rows.forEach(checkRow);
    rows.push(...page.rows);
    week = page.week;
    pretend ||= page.pretend === true;
    if (page.next && (!online || page.next === after)) throw new Error(`can't continue after ${page.next}`);
    after = page.next;
  } while (after);
  return { week, rows, pretend };
}

async function fetchPage(server, after) {
  const url = new URL('v1/results', server.endsWith('/') ? server : `${server}/`);
  if (after) url.searchParams.set('after', after);
  const answer = await fetch(url, { signal: AbortSignal.timeout(60_000) });
  if (!answer.ok) throw new Error(`${url} returned HTTP ${answer.status}`);
  return answer.json();
}

// Checks what the server guarantees. If a row is invalid, the build stops and the website keeps last week's files.
function checkRow(row) {
  const { area, network, n, w, people, inside, outside, powercut, showed5g, short, last } = row;
  const counts = (list) => list?.length === 4 && list.every((x) => Number.isInteger(x) && x >= 0) && sum(list) >= MIN_PHONES;
  const weights = (list, most) => list?.length === 4 && list.every((x, i) => x >= most[i] / 2 && x <= most[i]);
  const hides = (...parts) => { // the remaining count can be calculated, so it must be zero or enough phones too
    const left = Math.abs(parts.reduce((all, part) => all - sum(part.n), sum(n)));
    return left === 0 || left >= MIN_PHONES;
  };
  const group = (part) => part === null || (counts(part.n) && weights(part.w, part.n) && hides(part));
  const power = powercut === null || (powercut.length === 2 && powercut.every(Number.isInteger) && sum(powercut) >= MIN_PHONES);
  const fiveG = showed5g === null || (showed5g === true && sum(n) - people >= MIN_PHONES); // only measured reports can include 5G
  const whole = [people, row.usual].every(Number.isInteger) && /^20\d\d-\d\d$/.test(last);
  const outage = short === null || typeof short === 'boolean';
  if (!counts(n) || !weights(w, n) || !group(inside) || !group(outside) || !power || !fiveG || !whole || !outage || (inside && outside && !hides(inside, outside))) {
    throw new Error(`invalid row from the server for ${area} and ${network}`);
  }
}

// The valid networks and land of each country, and the results file of each official place.
function readWorld(data) {
  const land = readJson(import.meta.dirname, '../server/countries.json');
  const world = { countries: [], places: new Map() };
  for (const { country: id, networks } of ownNetworks()) {
    world.countries.push({ id, networks: new Set(networks.map((network) => network.id)), land: new Set(land[id]?.cells) });
    if (!existsSync(join(data, id, 'names.json'))) continue; // countries without open boundaries only have hexagons
    for (const [town, barangays] of Object.entries(readJson(data, id, 'names.json'))) {
      for (const code of [town, ...barangays.map(([code]) => code)]) world.places.set(`${id}:${code}`, `${id}/results/${town}.json`);
    }
  }
  return world;
}

// The results file for a row, or null if the area doesn't exist or doesn't have this network.
function fileOf({ area, network }, { countries, places }) {
  const { type, country, cell } = parseArea(area) ?? {};
  const here = countries.filter((c) => c.networks.has(network) && (type === 'hex' ? c.land.has(cellToParent(cell, 4)) : c.id === country));
  if (!here.length) return null;
  return type === 'hex' ? `results/${cellToParent(cell, 3)}.json` : places.get(area) ?? null;
}

/** Converts a row from the server to the format of the website. */
export function answerOf(row) {
  const { label, sure, outage = false } = labelOf(row);
  const seemsOutage = outage || label === 'once';
  // The server doesn't say which of these reports were typed, so all of them count as typed, which gives the lower `sure`. If the whole row
  // looks like an outage, so does each part.
  const part = (votes) => {
    if (!votes) return null;
    const { label, sure } = labelOf({ ...votes, people: sum(votes.n), usual: row.usual, short: seemsOutage && row.short });
    // All reports of no signal are from one short period, so those of a part are too.
    if (label === 'none' && row.short && row.usual === 0) return { label: 'once', sure: null, n: votes.n };
    return { label, sure, n: votes.n };
  };
  return {
    label, sure, outage, n: row.n, people: row.people, last: row.last,
    inside: part(row.inside), outside: part(row.outside), powercut: row.powercut, showed5g: row.showed5g,
  };
}

/** Replaces the results in the data folder. Returns the rows that were left out. */
export function writeResults(data, { week, rows, pretend }) {
  const world = readWorld(data);
  const files = new Map();
  const leftOut = [];
  for (const row of rows) {
    const file = fileOf(row, world);
    if (!file) {
      leftOut.push(row);
      continue;
    }
    if (!files.has(file)) files.set(file, {});
    (files.get(file)[row.area] ??= {})[row.network] = answerOf(row);
  }

  // Delete the old files first, so towns that no longer have results don't keep outdated ones.
  for (const folder of ['results', ...world.countries.map(({ id }) => join(id, 'results'))]) rmSync(join(data, folder), { recursive: true, force: true });
  const mark = pretend ? { pretend } : {};
  for (const [file, areas] of files) writeJson(join(data, file), { week, ...mark, areas });
  const cells = [...files.keys()].filter((file) => file.startsWith('results/')).map((file) => file.slice(8, -5)).sort();
  writeJson(join(data, 'index.json'), { ...readJson(data, 'index.json'), made: localDate(), method: METHOD, results: { week, ...mark, files: cells } });
  return leftOut;
}

if (isStarted(import.meta.url)) {
  const [source, data = 'data'] = process.argv.slice(2);
  if (!source) throw new Error('Usage: node tools/results.js <server URL or saved page> [data folder]');
  const results = await readResults(source);
  const leftOut = writeResults(data, results);
  console.log(`Week ${results.week}: ${results.rows.length - leftOut.length} results`);
  for (const { area, network } of leftOut) console.log(`Skipped ${area} ${network}: unknown place or network`);
}
