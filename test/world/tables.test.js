// The tables for research about the towns of the world, made from the finished data: they pass the check, and say the same as the page.
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, describe, test } from 'node:test';
import { openWorld } from '../../site/js/world.js';
import { readJson } from '../../tools/lib/files.js';
import { makeRelease } from '../../tools/release.js';
import { noData, noWorld, root } from '../needs.js';

describe('the downloads from the finished data', { skip: noData || noWorld }, () => {
  const out = mkdtempSync(join(tmpdir(), 'mobile-signal-map-'));
  after(() => rmSync(out, { recursive: true }));
  /** The rows of a table without its first line. The last three columns are the place and its people, so commas in a name do no harm to them. */
  const rows = (file) => readFileSync(join(out, file), 'utf8').trim().split('\n').slice(1);
  /** Of a row about a town: its number, and what stands between that and the place. */
  const cut = (line) => { const [, id, more, lat, lon] = /,(\d+),([^"]+),(-?[\d.]+),(-?[\d.]+),\d+$/.exec(line); return { id, said: more.split(','), lat: Number(lat), lon: Number(lon) }; };

  test('they pass the check', () => {
    assert.deepEqual(makeRelease({ data: join(root, 'data'), build: join(root, 'build'), out, only: ['estimate-world', '5g-tests', 'speeds-ookla'] }), []);
  });

  test('docs/data.md says how long the tables of the world are', () => {
    const told = [...readFileSync(join(root, 'docs/data.md'), 'utf8').matchAll(/^\| `((?:estimate-world|speeds-ookla|5g-tests)\/(?:towns|networks|world-towns)\.csv)` \|.*\| about ([\d,]+) \|/gm)];
    assert.equal(told.length, 4);
    for (const [, file, about] of told) {
      const [count, words] = [rows(file).length, Number(about.replaceAll(',', ''))];
      assert.ok(Math.abs(count - words) < 0.1 * words, `${file} has ${count} rows, and not about ${about}`);
    }
  });

  test('the example in docs/data.md is what comes out of the table', () => {
    const kenya = rows('speeds-ookla/world-towns.csv').filter((line) => line.startsWith('KE,') && !line.includes('"')).map((line) => line.split(','))
      .filter(([, , , , internet, , , , phones]) => internet === 'mobile' && phones >= 20).sort((a, b) => b.at(-1) - a.at(-1)).slice(0, 5);
    const table = kenya.map(([, region, town, , , down, , tests, phones, wide]) => `| ${town} | ${region} | ${Number(down).toFixed(1)} | ${tests} | ${phones} | ${wide} |`).join('\n');
    assert.ok(readFileSync(join(root, 'docs/data.md'), 'utf8').includes(table), table);
  });

  test('every speed of a barangay and a town of the Philippines is there', () => {
    const counted = ['mobile', 'home'].flatMap((set) => readdirSync(join(root, `data/ookla/${set}/ph/town`)).map((name) => readJson(root, `data/ookla/${set}/ph/town/${name}`)));
    assert.equal(rows('speeds-ookla/speeds.csv').length, counted.reduce((sum, { town, barangays }) => sum + (town ? 1 : 0) + Object.keys(barangays).length, 0));
  });

  test('at 400 towns of the world they say what the page says', async (t) => {
    // The page as it is, with files from here in place of a host.
    t.mock.method(globalThis, 'fetch', async (path) => new Response(readFileSync(join(root, path))));
    globalThis.document = { documentElement: null };
    globalThis.getComputedStyle = () => ({ getPropertyValue: () => '#000000' });
    const page = await openWorld();

    const tables = Object.fromEntries(['estimate-world/towns.csv', 'speeds-ookla/world-towns.csv', '5g-tests/world-towns.csv'].map((file) => [file, Map.groupBy(rows(file).map(cut), ({ id }) => id)]));
    const [words, speeds, tests] = Object.values(tables);
    const said = (table, id) => table.get(id)?.map((row) => row.said) ?? [];
    const towns = [...words, ...speeds].map(([, [town]]) => town);
    const seen = { networks: 0, speeds: 0, fiveg: 0 };
    for (let i = 0; i < 400; i++) {
      const { id, lat, lon } = towns[Math.floor(((i + 0.5) / 400) * towns.length)];
      const { networks, levels } = await page.signalAt(lon, lat);
      const answers = networks.map((one, n) => [one.id, ['unknown', '4g', 'good'][levels[n]]]).sort(([a], [b]) => (a < b ? -1 : 1));
      if (words.has(id)) assert.deepEqual(said(words, id), answers, id);
      else assert.ok(answers.every(([, answer]) => answer === 'unknown'), id); // a country that we leave out, beside a border: the networks are those of the other side
      const around = await Promise.all([['mobile', 'mobile'], ['home', 'wifi']].map(async ([set, internet]) => [internet, await page.speedAt(lon, lat, set)]));
      const own = around.filter(([, one]) => one && !one.withheld && !one.away).map(([internet, { down, up, tests, phones, km }]) => [internet, down, up, tests, phones, km.toFixed(1)].map(String));
      assert.deepEqual(said(speeds, id), own, id);
      const fiveg = await page.fivegAt({ lon, lat, id });
      assert.deepEqual(said(tests, id), (fiveg ?? []).toSorted(([a], [b]) => (a < b ? -1 : 1)), id);
      seen.networks += answers.length; seen.speeds += own.length; seen.fiveg += fiveg ? 1 : 0;
    }
    assert.ok(seen.networks > 400 && seen.speeds > 300 && seen.fiveg > 20, JSON.stringify(seen));
  });
});
