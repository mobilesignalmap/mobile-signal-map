// Is there any 4G where we say "4G likely"? Tested where somebody also wrote down that there was nothing.
//   node proof/vermont.js
// Run tools/world/signal.js first.
//
// A phone without a connection cannot send its test to RTR-Netztest, so world.js hardly sees the places without signal. The state of Vermont in the USA drove
// along its roads from autumn 2024 to summer 2025 with a phone of each network and started a speed test again and again, also where it failed. Vermont has
// mountains, forests and small towns, and many roads there have no signal. The table has no strength, so it cannot test "Good signal likely".
//
// A place is a small hexagon and a network. "Some 4G" is at least half of its tests with 4G or 5G, "internet works" at least half that got through. As in
// world.js, only places count in which the page names the network.

import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { cellToParent, latLngToCell } from 'h3-js';
import { readLines } from '../tools/lib/duckdb.js';
import { root, sourceOf } from '../tools/lib/sources.js';
import { idOf } from '../tools/lib/world.js';
import { sayAbroad } from './abroad.js';
import { compare, isRight } from './pairs.js';
import { keep, percent, range, share, show, thousands } from './shares.js';

const NETWORKS = { ATT: 'AT&T', TMobile: 'T-Mobile', Verizon: 'Verizon' }; // the name in Vermont's tables, and in ours
const MIN_TESTS = 5;

/** All tests of one network, 2,000 at a time. */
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
const WORDS = [['Good signal likely', 'good'], ['4G likely', '4g'], ['Not enough records', 'unknown']];
show('What the phones had', WORDS.map(([word, answer]) => {
  const some = places.filter(({ says }) => says === answer);
  return { 'we say': word, places: some.length, 'some 4G': range(some, with4g, areaOf), 'internet works': range(some, works, areaOf) };
}));

// The question of pairs.js, for places where only one of two networks had internet.
const alone = compare(places.map((place) => ({ ...place, dbm: Number(place.works) })));
keep('vermont', {
  table: WORDS.map(([word, answer]) => { const some = places.filter(({ says }) => says === answer); return [word, thousands(some.length), percent(share(some, with4g)), percent(share(some, works))]; }),
  'only one of two had internet': [thousands(alone.length), range(alone, isRight, areaOf)],
});
console.log(`\nIn ${alone.length} cases our words for two networks differ and only one of the two had internet. It was the one with the better word in ${range(alone, isRight, areaOf)}.`);
