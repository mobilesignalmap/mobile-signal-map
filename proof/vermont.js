// Compares the estimate with drive tests in Vermont (USA), which also recorded places without service.
//   node proof/vermont.js
// Run tools/world/signal.js first.
//
// A phone without a connection can't submit its RTR-Netztest result, so world.js has hardly any places without signal. The state of Vermont
// drove its roads from fall 2024 to summer 2025 with one phone per network, running speed tests repeatedly and recording the failed ones.
// Vermont has mountains, forests and small towns, and many of its roads have no signal. The data has no signal strength, so it can't test
// "Good signal likely".
//
// A place is one network in one hexagon of about 0.7 km2. "Some 4G" means at least half of its tests were on 4G or 5G, "internet works" that
// at least half succeeded. As in world.js, only places where the page lists the network count.

import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { cellToParent, latLngToCell } from 'h3-js';
import { readLines } from '../tools/lib/duckdb.js';
import { root, sourceOf } from '../tools/lib/sources.js';
import { idOf } from '../tools/lib/world.js';
import { sayAbroad } from './abroad.js';
import { compare, isRight } from './pairs.js';
import { keep, percent, range, share, show, thousands } from './shares.js';

const NETWORKS = { ATT: 'AT&T', TMobile: 'T-Mobile', Verizon: 'Verizon' }; // the name in Vermont's tables, and in networks/world.json
const MIN_TESTS = 5;

/** Downloads all tests of one network, 2,000 at a time. */
async function download(network) {
  const file = join(root, `build/proof/vermont-${network}.ndjson`);
  if (!existsSync(file)) {
    const rows = [];
    for (let last = 0; last !== undefined; last = rows.at(-1)?.OBJECTID) {
      const ask = new URLSearchParams({
        where: `OBJECTID > ${last}`, orderByFields: 'OBJECTID', outFields: 'OBJECTID,result,technologies,latitude,longitude', resultRecordCount: 2000,
        returnGeometry: false, f: 'json',
      });
      const { features, error } = await (await fetch(`${sourceOf('vermont').from.replace('{network}', network)}?${ask}`)).json();
      if (error) throw new Error(`Vermont's table answered: ${error.message}`);
      if (!features.length) break;
      rows.push(...features.map(({ attributes }) => attributes));
    }
    writeFileSync(file, rows.map((row) => `${JSON.stringify(row)}\n`).join(''));
  }
  return readLines(file);
}

mkdirSync(join(root, 'build/proof'), { recursive: true });
const tests = [];
for (const [table, name] of Object.entries(NETWORKS)) {
  for (const { result, technologies, latitude, longitude } of await download(table)) {
    if (result === 'End by user' || latitude === null) continue;
    const works = result === 'Success';
    tests.push({ network: idOf(name), cell: latLngToCell(latitude, longitude, 8), works, with4g: works || /LTE|NR/.test(technologies ?? '') });
  }
}
const places = sayAbroad([...Map.groupBy(tests, ({ network, cell }) => `${network} ${cell}`).values()].filter((some) => some.length >= MIN_TESTS).map((some) => {
  const [{ network, cell }] = some;
  return { network, cell, area: cellToParent(cell, 5), with4g: share(some, (test) => test.with4g) >= 0.5, works: share(some, (test) => test.works) >= 0.5 };
}));

const with4g = (place) => place.with4g;
const works = (place) => place.works;
const areaOf = ({ area }) => area;
console.log(`${tests.length} tests. ${places.length} places have ${MIN_TESTS} tests or more, and the page names the network there.`);
const WORDS = [['Good signal likely', 'good'], ['4G likely', '4g'], ['Not enough data', 'unknown']];
show('What the phones had', WORDS.map(([word, answer]) => {
  const some = places.filter(({ says }) => says === answer);
  return { 'we say': word, places: some.length, 'some 4G': range(some, with4g, areaOf), 'internet works': range(some, works, areaOf) };
}));

// Same comparison as in pairs.js, for places where only one of two networks had internet.
const alone = compare(places.map((place) => ({ ...place, dbm: Number(place.works) })));
keep('vermont', {
  table: WORDS.map(([word, answer]) => { const some = places.filter(({ says }) => says === answer); return [word, thousands(some.length), percent(share(some, with4g)), percent(share(some, works))]; }),
  'only one of two had internet': [thousands(alone.length), range(alone, isRight, areaOf)],
});
console.log(`\nIn ${alone.length} cases the labels of two networks differ and only one of them had internet. It had the better label in ${range(alone, isRight, areaOf)}.`);
