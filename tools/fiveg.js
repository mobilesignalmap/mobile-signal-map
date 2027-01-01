// Writes data/ph/5g/facts.json, the website's 5G data for the Philippines.
//   node tools/fiveg.js
// Run tools/places.js first. Needs DuckDB and `unzip`, and reads about 4 GB the first time (see lib/netztest.js).
//
// It has two kinds of data, which are kept apart:
// - tests: a phone showed 5G during a speed test with RTR-Netztest. Only the barangay, network and newest month are published, never a
//   position, day, phone or number of tests, and nothing from barangays with fewer than 50 people.
// - sources: 5G published by the networks, in their own lists or in news. networks/5g/ph.json has the news with links, and which pages may
//   be read.

import { join } from 'node:path';
import { COUNTRY } from '../site/js/country.js';
import { rowsOf } from './lib/duckdb.js';
import { readJson, writeText } from './lib/files.js';
import { LISTS, townCode } from './lib/lists.js';
import { isStarted } from './lib/main.js';
import { readPlaces } from './lib/names.js';
import { netztest } from './lib/netztest.js';
import { root, sourceOf } from './lib/sources.js';

const FAR_M = 100; // less accurate positions may be in another barangay
export const MIN_PEOPLE = 50; // about 11 homes, the smallest group the French statistics office publishes numbers for

/**
 * Returns a function that finds the network of a test: by its code, by its name ("GLOBE | Telekom.de" with a German SIM), or by the SIM if it's
 * a local one, since iPhones report neither code nor name. Returns 'unknown' if none of them match, and null for a foreign network, whose
 * signal can reach across the sea.
 */
export function networkFinder(networks) {
  const byCode = new Map(networks.flatMap(({ id, codes }) => codes.map((code) => [code, id])));
  const byName = new Map(networks.flatMap(({ id, brands }) => brands.map(({ name }) => [name.toLowerCase(), id])));
  return ({ network, name, sim }) => {
    if (network) return byCode.get(network) ?? null;
    return byName.get(name?.toLowerCase().match(/^[a-z]+/)?.[0]) ?? byCode.get(sim) ?? 'unknown';
  };
}

/** Groups the tests as { town: { barangay: { network: newest month } } }. Tests outside all barangays aren't in the country. */
export function groupTests(tests, { barangayOf, townOf }, peopleOf) {
  const towns = {};
  for (const { network, month, lon, lat } of tests) {
    const barangay = network && barangayOf(lon, lat);
    if (!barangay || peopleOf(barangay) < MIN_PEOPLE) continue;
    const networks = ((towns[townOf(barangay)] ??= {})[barangay] ??= {});
    if (month > (networks[network] ?? '')) networks[network] = month;
  }
  return towns;
}

const unique = (list) => [...new Set(list)].sort();

/** The sources in the format of the page, with codes for all places. The provinces of the named towns are added. */
export async function readSources(sources, places, lists = LISTS) {
  const provinces = new Set([...places.towns.values()].map(({ province }) => province));
  const said = [];
  for (const { id, network, kind, who, publisher, url, date, since, names, towns = [], provinces: named = [] } of sources) {
    const wrong = named.find((name) => !provinces.has(name));
    if (wrong) throw new Error(`${id}: unknown province ${wrong}`);
    const { names: now, codes, ...more } = since ? await lists[id](places) : { codes: towns.map((town) => townCode(town, places)) };
    if (now !== names) throw new Error(`${id} has ${now} names, expected ${names}. Check the page. If the change is correct, update "names" and "since" in networks/5g/.`);
    said.push({
      id, network, kind, who, publisher, url, month: since ?? date.slice(0, 7), ...more,
      towns: unique(codes), provinces: unique([...named, ...codes.map((code) => places.towns.get(code).province)]),
    });
  }
  return said;
}

if (isStarted(import.meta.url)) {
  const folder = join(root, 'data', COUNTRY);
  const places = readPlaces(folder);
  const people = readJson(root, 'build', COUNTRY, 'barangays.json');
  const networkOf = networkFinder(readJson(root, 'networks', `${COUNTRY}.json`).networks);

  const { months, table } = await netztest();
  const tests = rowsOf(`select month, network, name, sim, lat, lon from ${table} where technology = '5G' and accuracy <= ${FAR_M} order by all`)
    .map((test) => ({ ...test, network: networkOf(test) }));
  const here = tests.filter(({ network, lon, lat }) => network && places.barangayOf(lon, lat));
  const counts = Object.entries(Object.groupBy(here, ({ network }) => network)).map(([network, some]) => `${network} ${some.length}`);
  console.log(`${here.length} 5G tests from ${here[0]?.month} to ${months.at(-1)}: ${counts.join(', ')}`);

  const { sources, lists, closed } = readJson(root, 'networks/5g', `${COUNTRY}.json`);
  const { licence, licenceUrl, url } = sourceOf('netztest');
  writeText(join(folder, '5g/facts.json'), `${JSON.stringify({
    about: 'What we know about 5G in the Philippines. The tests are open data. What the networks say is theirs, and not part of our open downloads.',
    tests: {
      credit: 'RTR-Netztest, Austrian Regulatory Authority for Broadcasting and Telecommunications (RTR). Changed: only 5G in the Philippines, only barangay, network and newest month',
      url, licence, licenceUrl, until: months.at(-1), towns: groupTests(tests, places, (code) => people[code][0]),
    },
    sources: await readSources(sources, places),
    lists,
    closed,
  })}\n`);
}
