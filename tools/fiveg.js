// Makes data/ph/5g/facts.json, all that the website knows about 5G.
//   node tools/fiveg.js
// Run tools/places.js first. Needs DuckDB and `unzip`, and reads about 4 GB the first time (see lib/netztest.js).
//
// There are two kinds of facts, and they are never mixed:
// - tests: a phone showed 5G in a speed test of RTR-Netztest. We publish the barangay, the network and the newest month. Never a point, a day, a phone or a
//   number of tests, and nothing from a barangay with fewer than 50 people.
// - sources: what the networks say, from their own lists and from news. networks/5g/ph.json has the news, each with its link, and says what we may read.

import { join } from 'node:path';
import { COUNTRY } from '../site/js/country.js';
import { rowsOf } from './lib/duckdb.js';
import { readJson, writeText } from './lib/files.js';
import { LISTS, townCode } from './lib/lists.js';
import { isStarted } from './lib/main.js';
import { readPlaces } from './lib/names.js';
import { netztest } from './lib/netztest.js';
import { root, sourceOf } from './lib/sources.js';

const FAR_M = 100; // a position less exact than this may be in another barangay
export const MIN_PEOPLE = 50; // about 11 homes, the smallest group for which the French statistics office publishes numbers

/**
 * Gives a function that tells the network of a test: by its number, or by its name, as in "GLOBE | Telekom.de" for a German SIM. An iPhone tells neither,
 * then we take the network of the SIM, if it is one of the country. 'unknown' when nothing says it, null for a network of another country, whose signal
 * can reach over the sea.
 */
export function networkFinder(networks) {
  const byCode = new Map(networks.flatMap(({ id, codes }) => codes.map((code) => [code, id])));
  const byName = new Map(networks.flatMap(({ id, brands }) => brands.map(({ name }) => [name.toLowerCase(), id])));
  return ({ network, name, sim }) => {
    if (network) return byCode.get(network) ?? null;
    return byName.get(name?.toLowerCase().match(/^[a-z]+/)?.[0]) ?? byCode.get(sim) ?? 'unknown';
  };
}

/** The tests as { town: { barangay: { network: newest month } } }. A test outside every barangay is not in the country. */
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

/** The sources as the page needs them: every place with its code. A town that is named is also a part of its province. */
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
