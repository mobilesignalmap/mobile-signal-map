// The numbers about the data in README.md, docs/data.md and docs/method.md. They are counted again here, so whoever makes new data reads in the message what has to stand there.
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, test } from 'node:test';
import { gunzipSync } from 'node:zlib';
import { signalAt } from '../site/js/strength.js';
import { ARCHIVES } from '../tools/get-data.js';
import { quote, rowsOf } from '../tools/lib/duckdb.js';
import { readJson } from '../tools/lib/files.js';
import { townCount, fivegRows, signalRows, speedRows } from '../tools/world/tables.js';
import { mastsFile } from '../tools/world/signal.js';
import { noDuckdb } from './duckdb.js';
import { noData, noWorld, root } from './needs.js';

const data = join(root, 'data');
const text = (file) => readFileSync(join(root, file), 'utf8').replace(/\s+/g, ' ');
const says = (file, words) => assert.ok(text(file).includes(words), `${file} has to say: ${words}`);
const percent = (part, all) => `${Math.round((100 * part) / all)}%`;
const number = (count) => count.toLocaleString('en');
const monthOf = (month) => new Date(month).toLocaleDateString('en', { month: 'long', year: 'numeric', timeZone: 'UTC' });

/** Of the Philippines: every barangay, those with a word for a network, those with a mobile speed of their own, and those where a phone showed 5G. */
function countPhilippines() {
  const frame = readJson(data, 'ph/grid.json');
  const grids = frame.networks.map(({ id }) => gunzipSync(readFileSync(join(data, `ph/grid/${id}.bin.gz`))));
  const all = readdirSync(join(data, 'ph/town')).flatMap((file) => readJson(data, 'ph/town', file).barangays);
  const speeds = readdirSync(join(data, 'ookla/mobile/ph/town')).flatMap((file) => Object.keys(readJson(data, 'ookla/mobile/ph/town', file).barangays));
  return {
    all, signal: all.filter(({ center }) => signalAt({ frame, grids, works: null }, ...center).levels.some(Boolean)), speed: speeds.length,
    fiveg: Object.values(readJson(data, 'ph/5g/facts.json').tests.towns).flatMap(Object.keys).length,
  };
}

describe('the numbers about the data', { skip: noData || noWorld }, () => {
  const ph = noData || noWorld ? null : countPhilippines();
  const speeds = noData || noWorld ? [] : speedRows(data).filter(([, , , , internet]) => internet === 'mobile');

  test('README.md: what the map knows today', () => {
    const towns = (rows) => new Set(rows.map(([, , , id]) => id)).size;
    const world = { all: townCount(data), signal: towns(signalRows(data).filter(([, , , , , answer]) => answer !== 'unknown')), speed: towns(speeds), fiveg: towns(fivegRows(data)) };
    const row = (words, home, abroad) => `| ${words} | ${number(home)}${home > 100 ? ` (${percent(home, ph.all.length)})` : ''} | ${number(abroad)} (${percent(abroad, world.all)}) |`;
    const table = [
      `| | Philippines: ${number(ph.all.length)} barangays | Other countries: ${number(world.all)} towns |`, '| --- | --- | --- |', row('Estimated 4G signal of at least one network', ph.signal.length, world.signal),
      row('A measured mobile speed of its own', ph.speed, world.speed), row('A phone showed 5G there', ph.fiveg, world.fiveg),
    ].join('\n');
    assert.ok(readFileSync(join(root, 'README.md'), 'utf8').includes(table), `README.md has to have this table under "What the map knows today":\n${table}`);
    says('README.md', `Those ${percent(ph.signal.length, ph.all.length)} of the barangays`);
  });

  test('README.md: how many people live where there is a word about the signal', { skip: !existsSync(join(root, 'build/ph/barangays.json')) && 'needs the file that tools/places.js leaves in build/' }, () => {
    const people = readJson(root, 'build/ph/barangays.json'); // [people, ...] for each code
    const sum = (some) => some.reduce((all, { code }) => all + (Number(people[code][0]) || 0), 0);
    says('README.md', `of the barangays have ${percent(sum(ph.signal), sum(ph.all))} of the people.`);
  });

  test('README.md: how old the records are', { skip: noDuckdb || (!existsSync(mastsFile) && 'needs build/world/, see "npm run data:world"') }, () => {
    const [globe, smart] = ['globe', 'smart'].map((network) => percent(readJson(data, 'ph/grid.json').networks.find(({ id }) => id === network).before2020, 1));
    const [{ old }] = rowsOf(`select avg((year < 2020)::int) as old from ${quote(mastsFile)}`);
    says('README.md', `${globe === smart ? `${globe} of the masts of Globe and Smart` : `${globe} of the masts of Globe, ${smart} of those of Smart`}, and ${percent(old, 1)} of those in other countries, were last heard before 2020.`);
  });

  test('docs/data.md: how many towns of Kenya have a mobile speed', () => {
    says('docs/data.md', `only ${speeds.filter(([country]) => country === 'KE').length} of the ${townCount(data, 'KE')} towns of Kenya in the list have a number for mobile internet`);
  });

  test('docs/data.md: 5G in Nairobi and in the rest of Kenya', () => {
    const towns = new Set(fivegRows(data).filter(([country]) => country === 'KE').map(([, , name]) => name));
    assert.ok(!towns.has('Nairobi'));
    says('docs/data.md', `${['No other town', 'One other town', 'Two other towns', 'Three other towns', 'Four other towns', 'Five other towns'][towns.size] ?? `${towns.size} other towns`} of Kenya`);
  });

  test('when a phone last showed 5G in the Philippines', () => {
    const months = Object.values(readJson(data, 'ph/5g/facts.json').tests.towns).flatMap(Object.values).flatMap(Object.values).sort();
    for (const file of ['docs/method.md', 'site/i18n/en.json']) says(file, `from May 2021 to ${monthOf(months.at(-1))}`);
  });

  test('how large the ready-made data is', { skip: !Object.values(ARCHIVES).every(({ file }) => existsSync(join(root, file))) && 'needs both archives, see tools/pack-data.js' }, () => {
    const [home, abroad] = ['ph', 'world'].map((id) => statSync(join(root, ARCHIVES[id].file)).size / 1e6);
    for (const file of ['README.md', 'docs/data.md']) {
      says(file, `about ${Math.round(home + abroad)} MB`);
      says(file, `Philippines alone, ${Math.round(home)} MB`);
    }
    says('.github/workflows/test.yml', `about ${Math.round(home + abroad)} MB`);
  });
});
