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

  test('README.md: the table under "Coverage"', () => {
    const towns = (rows) => new Set(rows.map(([, , , id]) => id)).size;
    const world = { all: townCount(data), signal: towns(signalRows(data).filter(([, , , , , answer]) => answer !== 'unknown')), speed: towns(speeds), fiveg: towns(fivegRows(data)) };
    const row = (words, home, abroad) => `| ${words} | ${number(home)}${home > 100 ? ` (${percent(home, ph.all.length)})` : ''} | ${number(abroad)} (${percent(abroad, world.all)}) |`;
    const table = [
      '| | Philippines | Other countries |', '| --- | --- | --- |', `| Places | ${number(ph.all.length)} barangays | ${number(world.all)} towns |`,
      row('With a 4G estimate', ph.signal.length, world.signal), row('With local mobile speeds', ph.speed, world.speed), row('With 5G detected', ph.fiveg, world.fiveg),
    ].join('\n');
    assert.ok(readFileSync(join(root, 'README.md'), 'utf8').includes(table), `README.md has to have this table under "Coverage":\n${table}`);
  });

  test('README.md: how many people live where there is a word about the signal', { skip: !existsSync(join(root, 'build/ph/barangays.json')) && 'needs the file that tools/places.js leaves in build/' }, () => {
    const people = readJson(root, 'build/ph/barangays.json'); // [people, ...] for each code
    const sum = (some) => some.reduce((all, { code }) => all + (Number(people[code][0]) || 0), 0);
    says('README.md', `The barangays with a 4G estimate are home to ${percent(sum(ph.signal), sum(ph.all))} of the population.`);
  });

  test('README.md: how old the records are', { skip: noDuckdb || (!existsSync(mastsFile) && 'needs build/world/, see "npm run data:world"') }, () => {
    const [globe, smart] = ['globe', 'smart'].map((network) => percent(readJson(data, 'ph/grid.json').networks.find(({ id }) => id === network).before2020, 1));
    const [{ old }] = rowsOf(`select avg((year < 2020)::int) as old from ${quote(mastsFile)}`);
    says('README.md', `${globe === smart ? `${globe} of Globe and Smart towers` : `${globe} of Globe towers, ${smart} of Smart towers`} and ${percent(old, 1)} of towers elsewhere were last seen before 2020.`);
  });

  test('docs/data.md: how many towns in Kenya and barangays in Bohol have a mobile speed', () => {
    says('docs/data.md', `Only ${speeds.filter(([country]) => country === 'KE').length} of the ${townCount(data, 'KE')} towns in Kenya have a mobile speed.`);
    const { towns, provinces } = readJson(data, 'ph/towns.json');
    const codes = towns.filter(([, , province]) => provinces[province] === 'Bohol').map(([code]) => code);
    const withSpeed = codes.map((code) => `ookla/mobile/ph/town/${code}.json`).filter((file) => existsSync(join(data, file))).flatMap((file) => Object.keys(readJson(data, file).barangays));
    says('docs/data.md', `Only ${withSpeed.length} of the ${number(codes.flatMap((code) => readJson(data, `ph/town/${code}.json`).barangays).length)} barangays in Bohol have a mobile speed.`);
  });

  test('when a phone last showed 5G in the Philippines', () => {
    const months = Object.values(readJson(data, 'ph/5g/facts.json').tests.towns).flatMap(Object.values).flatMap(Object.values).sort();
    for (const file of ['docs/method.md', 'site/i18n/en.json']) says(file, `from May 2021 to ${monthOf(months.at(-1))}`);
  });

  test('how large the ready-made data is', { skip: !Object.values(ARCHIVES).every(({ file }) => existsSync(join(root, file))) && 'needs both archives, see tools/pack-data.js' }, () => {
    const [home, abroad] = ['ph', 'world'].map((id) => statSync(join(root, ARCHIVES[id].file)).size / 1e6);
    for (const file of ['README.md', 'docs/data.md']) {
      says(file, `about ${Math.round(home + abroad)} MB`);
      says(file, `Philippines only (${Math.round(home)} MB)`);
    }
    says('.github/workflows/test.yml', `about ${Math.round(home + abroad)} MB`);
  });
});
