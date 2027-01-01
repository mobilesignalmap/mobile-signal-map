import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { after, test } from 'node:test';
import { gzipSync } from 'node:zlib';
import { cellToParent, gridDisk, latLngToCell } from 'h3-js';
import { hexAreas } from '../core/area.js';
import { labelOf } from '../core/label.js';
import { plmn } from '../core/networks.js';
import { GOOD_DBM, METHOD, MIN_PHONES } from '../core/rules.js';
import { makeToken, newSecret } from '../core/token.js';
import { dayNumber, localDate, weekOf } from '../core/week.js';
import { createApp } from '../server/app.js';
import { serve } from '../server/node.js';
import { toMap } from '../site/js/projection.js';
import { pretend, pretendRows } from '../tools/pretend.js';
import { checkRelease } from '../tools/release-check.js';
import { makeRelease } from '../tools/release.js';
import { answerOf, readResults, writeResults } from '../tools/results.js';
import { root } from './needs.js';
import { PLACES, writeSmallWorld } from './site/small-world.js';

const scratch = mkdtempSync(join(tmpdir(), 'mobile-signal-map-'));
after(() => rmSync(scratch, { recursive: true }));

const WEEK = weekOf('2026-12-29');
const [LAT, LON] = [13.1391, 123.7438];
const [SMALL, BIG] = hexAreas(LAT, LON);
const REGION = cellToParent(SMALL.slice(3), 3);
const PH = JSON.parse(readFileSync(new URL('../networks/ph.json', import.meta.url)));

let folders = 0;
const newFolder = () => join(scratch, String(folders++));
const read = (...path) => JSON.parse(readFileSync(join(...path), 'utf8'));
const save = (path, value) => {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, JSON.stringify(value));
};

const CELL = SMALL.slice(3);

// The made-up world of the tests of the page, only with networks that are on our list.
const world = newFolder();
const { berlin, kreuzberg, jena, weimar, nairobi, phnompenh, luanda, kyiv, moscow, manila } = PLACES;
// A town in a country at war, beside the border: phones recorded the masts of the other side, and showed 5G on them. And one where even the files do not say the country.
const chop = { name: 'Chop', cc: 'UA', region: 'Zakarpattia', lat: 48.4333, lon: 22.2, people: 8919, id: 20, near: { vodafone: 2 }, mobile: [14, 33, 9, 60, 21], fiveg: [['vodafone', '2026-01']] };
writeSmallWorld(world, [berlin, kreuzberg, jena, weimar, nairobi, phnompenh, luanda, { ...kyiv, cc: '', region: '', mobile: [14, 40, 12, 500, 200] }, moscow, manila, chop]);

// Older sightings: in Chop also of a network of another country, and in Berlin also of one of Ukraine, as they were recorded near borders and by travellers.
const [IN_LEGAZPI, IN_CHOP, IN_BERLIN, IN_MOSCOW] = [[LAT, LON], ...[chop, berlin, moscow].map(({ lat, lon }) => [lat, lon])].map((at) => latLngToCell(...at, 7));
const SIGHTINGS = [`${IN_LEGAZPI},310-260,,2016`, `${IN_LEGAZPI},smart,2023,2019`, `${IN_CHOP},231-01,2023,`, `${IN_CHOP},255-03,2024,2024`, `${IN_BERLIN},255-03,2024,`, `${IN_BERLIN},262-01,2024,`, `${IN_MOSCOW},250-01,2022,`].sort();

/** The folders data/ and build/ with one town and two barangays, as docs/design.md describes them. Returns the path of data. */
function dataFolder() {
  const dir = newFolder();
  const [data, build] = [join(dir, 'data'), join(dir, 'build')];
  const square = (code) => ({ type: 'Feature', id: code, properties: {}, geometry: { type: 'Polygon', coordinates: [[[123.7, 13.1], [123.8, 13.1], [123.8, 13.2], [123.7, 13.1]]] } });
  save(join(data, 'index.json'), {
    made: '2026-12-29', method: 1, countries: { ph: { name: 'Philippines', bbox: [114, 4, 127, 22], edition: '3Q 2026' } }, results: { week: null, files: [] }, sources: [],
  });
  save(join(data, 'ph/towns.json'), { edition: '3Q 2026', provinces: ['Albay'], towns: [['0500506000', 'City of Legazpi', 0, [123.7, 13.1, 123.8, 13.2], []]] });
  save(join(data, 'ph/names.json'), { '0500506000': [['0500506012', 'Barangay 12, "Lapu-lapu"'], ['0500506013', 'Barangay 13']] });
  save(join(data, 'ph/town/0500506000.json'), {
    code: '0500506000', name: 'City of Legazpi', province: 'Albay',
    barangays: [{ code: '0500506013', name: 'Barangay 13', center: [LON, LAT + 0.01] }, { code: '0500506012', name: 'Barangay 12, "Lapu-lapu"', center: [LON, LAT] }],
    shapes: { type: 'FeatureCollection', features: [square('0500506012'), square('0500506013')] },
  });
  save(join(build, 'ph/barangays.json'), { '0500506012': [1200, false], '0500506013': [900, true] });

  // Globe has records in all hexagons around, Smart in most and DITO in one.
  const cells = gridDisk(CELL, 2).sort();
  const most = (cell) => (cell === cells[0] ? null : -104);
  const estimate = cells.map((cell) => ({ cell, dito: cell === CELL ? -95 : null, globe: -95, smart: most(cell) }));
  writeFileSync(join(build, 'ph/estimate.ndjson'), estimate.map((line) => `${JSON.stringify(line)}\n`).join(''));
  const [left, top] = toMap(LON, LAT).map((at) => Math.floor(at * 65536) - 10);
  const networks = [['dito', 'DITO', 1, 165], ['globe', 'Globe', 19, 165], ['smart', 'Smart', 18, 120]];
  save(join(data, 'ph/grid.json'), { world: 65536, left, top, width: 20, height: 20, networks: networks.map(([id, name, cells]) => ({ id, name, cells, before2020: 0 })) });
  mkdirSync(join(data, 'ph/grid'));
  for (const [id, , , value] of networks) writeFileSync(join(data, `ph/grid/${id}.bin.gz`), gzipSync(new Uint8Array(400).fill(value)));

  writeFileSync(join(build, 'sightings.csv'), `cell,network,newest_4g,newest_2g\n${SIGHTINGS.join('\n')}\n`);
  save(join(data, 'ph/5g/facts.json'), {
    tests: { towns: { '0500506000': { '0500506013': { smart: '2024-10', unknown: '2022-05' } } } },
    sources: [{ id: 'dito-list', network: 'dito', month: '2025-03', towns: ['0500506000'], barangays: ['0500506012'] }],
  });
  const speeds = { licence: 'CC BY-NC-SA 4.0', town: [45, 9.5, 31, 400, 61], barangays: { '0500506012': [52, 11, 29, 80, 12] }, near: {} };
  for (const set of ['mobile', 'home']) save(join(data, `ookla/${set}/ph/town/0500506000.json`), speeds);
  for (const folder of ['world', 'ookla/world']) cpSync(join(world, folder), join(data, folder), { recursive: true });
  return data;
}

const release = (data, out = newFolder(), only) => makeRelease({ data, build: join(data, '../build'), out, only });

const row = (area, network, more = {}) => ({
  area, network, n: [1, 0, 2, 9], w: [0.5, 0, 2, 8.5], people: 7, usual: 0, short: true, last: '2026-12',
  inside: { n: [0, 1, 3, 2], w: [0, 1, 3, 2] }, outside: null, powercut: [4, 2], showed5g: null, ...more,
});

test('results: each answer lands in the file the website looks in', () => {
  const data = dataFolder();
  const rows = [row('ph:0500506000', 'globe'), row('ph:0500506012', 'globe'), row('ph:0500506012', 'smart', { showed5g: true }), row(SMALL, 'globe'), row(BIG, 'globe')];
  assert.deepEqual(writeResults(data, { week: WEEK, rows }), []);
  const town = read(data, 'ph/results/0500506000.json');
  assert.equal(town.week, WEEK);
  assert.deepEqual(Object.keys(town.areas), ['ph:0500506000', 'ph:0500506012']);
  assert.deepEqual(town.areas['ph:0500506012'].smart, {
    label: 'good', sure: 'hint', outage: false, n: [1, 0, 2, 9], people: 7, last: '2026-12',
    inside: { label: 'weak', sure: 'hint', n: [0, 1, 3, 2] }, outside: null, powercut: [4, 2], showed5g: true,
  });
  assert.equal(town.areas['ph:0500506012'].globe.showed5g, null);
  assert.deepEqual(Object.keys(read(data, `results/${REGION}.json`).areas), [SMALL, BIG]);
  const { method, results } = read(data, 'index.json');
  assert.deepEqual([method, results], [METHOD, { week: WEEK, files: [REGION] }]); // the places may be from before the last method
});

test('results: places and networks that do not exist are left out, and old answers go away', () => {
  const data = dataFolder();
  writeResults(data, { week: WEEK - 1, rows: [row('ph:0500506012', 'globe'), row(SMALL, 'globe')] });
  const wrong = [
    row('ph:0500506999', 'globe'), // no such barangay
    row('ph:0500506012', 'maxis'), // no such network
    row('xx:0500506012', 'globe'), // no such country
    row(hexAreas(0, 0)[0], 'globe'), // far out at sea
    row('h8:ffffffffffffffff', 'globe'),
  ];
  assert.deepEqual(writeResults(data, { week: WEEK, rows: wrong }), wrong);
  assert.ok(!existsSync(join(data, 'ph/results')) && !existsSync(join(data, 'results')));
  assert.deepEqual(read(data, 'index.json').results, { week: WEEK, files: [] });
});

test('results: inside and outside never sound surer than we can know, and an outage counts as one there too', () => {
  const ten = { n: [0, 0, 0, 10], w: [0, 0, 0, 10] };
  const good = answerOf(row(SMALL, 'globe', { ...ten, people: 0, short: null, inside: ten }));
  assert.deepEqual([good.label, good.sure, good.inside.label, good.inside.sure], ['good', 'strong', 'good', 'likely']);

  const five = { n: [5, 0, 0, 0], w: [5, 0, 0, 0] };
  const outage = answerOf(row(SMALL, 'globe', { ...five, people: 5, inside: five }));
  assert.deepEqual([outage.label, outage.inside.label], ['once', 'once']);
  const usual = answerOf(row(SMALL, 'globe', { ...five, people: 5, usual: 1, inside: five }));
  assert.deepEqual([usual.label, usual.inside.label], ['none', 'none']);

  // Six inside had none and five outside had good signal, all in one week. The place is mixed, the inside maybe an outage.
  const inside = { n: [6, 0, 0, 0], w: [6, 0, 0, 0] };
  const outside = { n: [0, 0, 0, 5], w: [0, 0, 0, 5] };
  const both = { n: [6, 0, 0, 5], w: [6, 0, 0, 5], people: 11, inside, outside };
  const mixed = answerOf(row(SMALL, 'globe', both));
  assert.deepEqual([mixed.label, mixed.inside, mixed.outside.label], ['mixed', { label: 'once', sure: null, n: [6, 0, 0, 0] }, 'good']);
  assert.equal(answerOf(row(SMALL, 'globe', { ...both, usual: 1 })).inside.label, 'none');
  assert.equal(answerOf(row(SMALL, 'globe', { ...both, short: false })).inside.label, 'none');

  // Most have good signal and three lost it in the same week: good, with a note about the outage.
  const some = { n: [3, 0, 0, 9], w: [3, 0, 0, 9] };
  const short = answerOf(row(SMALL, 'globe', { ...some, inside: some }));
  assert.deepEqual([short.label, short.sure, short.outage, short.inside.label, short.inside.sure], ['good', 'hint', true, 'good', 'hint']);
});

test('results: reads every page, and stops when the server breaks the rules', async () => {
  let pages;
  const server = createServer((request, answer) => {
    const url = new URL(request.url, 'http://localhost');
    const page = url.pathname === '/api/v1/results' && pages[url.searchParams.get('after') ?? ''];
    answer.writeHead(page ? 200 : 503).end(JSON.stringify(page || { error: 'closed' }));
  });
  await new Promise((done) => server.listen(0, '127.0.0.1', done));
  const address = `http://127.0.0.1:${server.address().port}/api`;
  const page = (rows, next = null, more = {}) => ({ method: METHOD, week: WEEK, rows, next, ...more });
  const [a, b] = [row('ph:0500506012', 'globe'), row('ph:0500506012', 'smart')];
  try {
    pages = { '': page([a], 'ph:0500506012|globe'), 'ph:0500506012|globe': page([b]) };
    assert.deepEqual(await readResults(address), { week: WEEK, rows: [a, b], pretend: false });

    for (const [name, broken, message] of [
      ['weekly run in between', { '': page([a], 'x'), x: page([b], null, { week: WEEK + 1 }) }, /run this again/],
      ['a page that leads to itself', { '': page([a], 'x'), x: page([b], 'x') }, /can't continue/],
      ['other rules', { '': page([a], null, { method: 1 }) }, /method 1,/],
      ['server down', {}, /503/],
      ['four phones', { '': page([row(SMALL, 'globe', { n: [0, 0, 0, 4], w: [0, 0, 0, 4] })]) }, /invalid row/],
      ['one phone that is neither inside nor outside', { '': page([row(SMALL, 'globe', {
        n: [1, 0, 5, 5], w: [1, 0, 5, 5], inside: { n: [0, 0, 0, 5], w: [0, 0, 0, 5] }, outside: { n: [0, 0, 5, 0], w: [0, 0, 5, 0] },
      })]) }, /invalid row/],
      ['a week in place of a month', { '': page([row(SMALL, 'globe', { last: WEEK })]) }, /invalid row/],
      ['three inside', { '': page([row(SMALL, 'globe', { inside: { n: [0, 0, 0, 3], w: [0, 0, 0, 3] } })]) }, /invalid row/],
      ['no 5G', { '': page([row(SMALL, 'globe', { showed5g: false })]) }, /invalid row/],
      ['how many used 5G', { '': page([row(SMALL, 'globe', { showed5g: 5 })]) }, /invalid row/],
      ['5G where only four phones measured', { '': page([row(SMALL, 'globe', { showed5g: true, people: 8 })]) }, /invalid row/],
      ['two answers about power cuts', { '': page([row(SMALL, 'globe', { powercut: [1, 1] })]) }, /invalid row/],
    ]) {
      pages = broken;
      await assert.rejects(readResults(address), message, name);
    }
  } finally {
    server.close();
  }
});

test('results: from a vote at the real server to a release', async () => {
  const data = dataFolder();
  const town = 'ph:0500506000';
  const DB = join(data, 'votes.sqlite');
  const server = await serve({ DB, PORT: '0', OPEN: 'yes', OPERATOR_NAME: 'Test', OPERATOR_EMAIL: 'test@example.org' });
  const address = `http://127.0.0.1:${server.port}`;
  try {
    for (const level of [0, 1, 3, 3, 3, 3, 3, 3]) {
      const vote = { token: await makeToken(newSecret(), town, 'globe'), area: town, network: 'globe', week: weekOf(localDate()) - 1, level, inside: level, outside: null, usual: null, powercut: true, ...(level === 3 ? { kind: 'phone', showed5g: true } : { kind: 'person' }) };
      const answer = await fetch(`${address}/v1/votes`, { method: 'POST', body: JSON.stringify({ v: 1, consent: 1, votes: [vote] }) });
      assert.equal(answer.status, 200, await answer.text());
    }
    const db = new DatabaseSync(DB);
    db.exec('DELETE FROM run'); // as if a week went by
    db.close();
    await server.jobs();
    assert.deepEqual(writeResults(data, await readResults(address)), []);
  } finally {
    await server.close();
  }
  const { globe } = read(data, 'ph/results/0500506000.json').areas[town];
  assert.deepEqual([globe.label, globe.n, globe.people, globe.inside.n, globe.outside, globe.powercut, globe.showed5g], ['good', [1, 1, 0, 6], 2, [1, 1, 0, 6], null, [8, 0], true]);
  assert.deepEqual(release(data, newFolder(), ['reports']), []);
});

function goodRelease() {
  const data = dataFolder();
  writeResults(data, { week: WEEK, rows: [row('ph:0500506012', 'globe'), row('ph:0500506012', 'smart', { showed5g: true }), row(SMALL, 'globe'), row(BIG, 'smart', { outside: null, powercut: null })] });
  const out = newFolder();
  assert.deepEqual(release(data, out), []);
  return { out, data };
}

test('a table says the day on which it was made, and not that of the data in it', () => {
  const [data, out] = [dataFolder(), newFolder()];
  assert.notEqual(read(data, 'index.json').made, localDate());
  assert.deepEqual(release(data, out, ['boundaries']), []);
  assert.ok(readFileSync(join(out, 'boundaries/README.md'), 'utf8').includes(`\nMade on ${localDate()}. `));
});

test('a release has one folder per licence, and its files say what is in them', () => {
  const { out } = goodRelease();
  const text = (path) => readFileSync(join(out, path), 'utf8');
  assert.deepEqual(readdirSync(out).sort(), ['5g-tests', 'boundaries', 'estimate', 'estimate-world', 'mozilla-2024', 'reports', 'speeds-ookla']);
  // Every column of every table is explained, in its own README and in docs/data.md.
  const columnsInDocs = readFileSync(join(root, 'docs/data.md'), 'utf8').split('## Columns')[1].split('## Example queries')[0];
  for (const folder of readdirSync(out)) {
    for (const table of readdirSync(join(out, folder)).filter((name) => name.endsWith('.csv'))) {
      const [, dictionary] = text(`${folder}/README.md`).split(`## Columns of ${table}`);
      for (const column of text(`${folder}/${table}`).split('\n')[0].split(',')) {
        assert.ok(dictionary.includes(`| \`${column}\` |`), `${table}: ${column}`);
        if (folder !== 'reports') assert.ok(columnsInDocs.includes(`\`${column}\``), `docs/data.md: ${table} has a column ${column}`);
      }
    }
  }
  const lines = readFileSync(join(out, 'reports/reports.csv'), 'utf8').trim().split('\n');
  assert.equal(lines.length, 5);
  assert.equal(lines.at(-1), 'ph:0500506012,smart,good,hint,false,1,0,2,9,7,2026-12,weak,hint,0,1,3,2,,,,,,,4,2,true');
  assert.match(lines.at(-2), /^ph:0500506012,globe,.*,4,2,$/); // empty, and nothing that reads like "no 5G"
  assert.match(text('boundaries/places.csv'), /^ph:0500506012,barangay,"Barangay 12, ""Lapu-lapu""",ph:0500506000,Albay,1200,.*,false\nph:0500506013,.*,900,.*,true$/m);
  assert.deepEqual(read(out, 'boundaries/barangays.geojson').features.map((f) => f.properties.area), ['ph:0500506012', 'ph:0500506013']);
  // Nothing of a country at war: none of its codes, and no hexagon in it. Those where we only list no networks stay.
  assert.deepEqual(text('mozilla-2024/older-sightings.csv').trim().split('\n').slice(1), SIGHTINGS.filter((line) => !/255-03|231-01/.test(line)));
  // Which masts count depends on a yes or no from Ookla, and everybody who gets the estimate reads that.
  for (const file of [text('estimate-world/README.md'), text('estimate-world/LICENSE'), readFileSync(join(root, 'LICENSE-DATA.md'), 'utf8')]) assert.match(file, /a tower is only used if Ookla has a speed test in the same square of about 40 km\. There are no Ookla figures in/);
  assert.match(text('boundaries/LICENSE'), /Copyright \(c\) James Faeldon[^]*Permission is hereby granted/);

  // The estimate says what the page says: for DITO, with records in less than a fifth of the land, only that a mast was recorded.
  assert.match(text('estimate/hexagons.csv'), new RegExp(`^${SMALL},dito,mast\\n${SMALL},globe,good\\n${SMALL},smart,4g$`, 'm'));
  assert.equal(text('estimate/hexagons.csv').trim().split('\n').length, 1 + 1 + 19 + 18); // no row without records
  assert.match(text('estimate/barangays.csv'), /^ph:0500506012,dito,mast\nph:0500506012,globe,good\nph:0500506012,smart,4g$/m);
  assert.equal(text('5g-tests/5g-tests.csv'), 'area,network,newest_month\nph:0500506013,smart,2024-10\nph:0500506013,unknown,2022-05\n');
  assert.deepEqual(text('speeds-ookla/speeds.csv').trim().split('\n').slice(1), [
    'ph:0500506000,mobile,45,9.5,31,400,61', 'ph:0500506000,wifi,45,9.5,31,400,61', 'ph:0500506012,mobile,52,11,29,80,12', 'ph:0500506012,wifi,52,11,29,80,12',
  ]);
  assert.match(text('speeds-ookla/LICENSE'), /Speedtest® by Ookla®.*accessed on.*for July to September 2026/);
});

test('the tables of the world say what the page says at the middle of each town, and nothing where it says nothing', () => {
  const { out } = goodRelease();
  const rows = (path) => readFileSync(join(out, path), 'utf8').trim().split('\n').slice(1);
  assert.deepEqual(rows('estimate-world/towns.csv'), [ // in alphabetical order, and none in Chop, Kyiv, Moscow, Nairobi and Manila
    'AO,Luanda,Luanda,10,orange,4g,-8.8368,13.2343,2776168',
    'DE,Berlin,Berlin,1,o2,good,52.5244,13.4105,3426354',
    'DE,Berlin,Berlin,1,telekom,4g,52.5244,13.4105,3426354',
    'DE,Berlin,Berlin,1,vodafone,good,52.5244,13.4105,3426354',
    'DE,Berlin,Kreuzberg,2,o2,good,52.4987,13.4034,153135',
    'DE,Berlin,Kreuzberg,2,telekom,4g,52.4987,13.4034,153135',
    'DE,Berlin,Kreuzberg,2,vodafone,good,52.4987,13.4034,153135',
    'DE,Thuringia,Jena,3,o2,unknown,50.9288,11.5899,104712', // on the list, and too little recorded in the middle of the town
    'DE,Thuringia,Jena,3,telekom,4g,50.9288,11.5899,104712',
    'DE,Thuringia,Jena,3,vodafone,unknown,50.9288,11.5899,104712',
    'DE,Thuringia,Weimar,4,telekom,4g,50.9803,11.329,64131',
    'KH,Phnom Penh,Phnom Penh,8,smart,4g,11.5625,104.916,1573544',
  ]);
  const speeds = rows('speeds-ookla/world-towns.csv');
  assert.equal(speeds[0], ',,Kyiv,12,mobile,40,12,500,200,1.6,50.4547,30.5238,2797553'); // from 5 phones or more, and no country, as on the page
  assert.deepEqual(speeds.slice(1, 5), [
    'DE,Berlin,Berlin,1,mobile,280,35,130,44,1.5,52.5244,13.4105,3426354',
    'DE,Berlin,Berlin,1,wifi,210,63,626,200,1.5,52.5244,13.4105,3426354',
    'DE,Berlin,Kreuzberg,2,mobile,120,20,40,7,1.5,52.4987,13.4034,153135',
    'DE,Thuringia,Jena,3,wifi,90,30,60,6,3.1,50.9288,11.5899,104712', // the page names the mobile speed of Weimar here. It is not that of Jena
  ]);
  assert.equal(speeds.at(-1), 'UA,Zakarpattia,Chop,20,mobile,33,9,60,21,1.6,48.4333,22.2,8919');
  assert.ok(!speeds.some((line) => /Moscow|Manila/.test(line)));
  assert.deepEqual(rows('5g-tests/world-towns.csv'), ['DE,Berlin,Berlin,1,o2,2025-03,52.5244,13.4105,3426354', 'DE,Berlin,Berlin,1,telekom,2026-11,52.5244,13.4105,3426354',
    'KH,Phnom Penh,Phnom Penh,8,unknown,2026-09,11.5625,104.916,1573544']); // no phone told its network
  const networks = rows('estimate-world/networks.csv');
  assert.ok(networks.includes('2degrees,NZ,2degrees,530-24,https://www.2degrees.nz/,2026-12-31'));
  assert.equal(networks.length, read(import.meta.dirname, '../networks/world.json').networks.length);
});

test('before the first answer there is a release without reports', () => {
  const out = newFolder();
  assert.deepEqual(release(dataFolder(), out), []);
  assert.deepEqual(readdirSync(out).sort(), ['5g-tests', 'boundaries', 'estimate', 'estimate-world', 'mozilla-2024', 'speeds-ookla']);

  // The weekly build asks only for the reports, on a computer that never made a release.
  assert.deepEqual(release(dataFolder(), newFolder(), ['reports']), []);
});

test('one folder alone, as the weekly build makes it, needs nothing from build/', () => {
  const data = dataFolder();
  rmSync(join(data, '../build'), { recursive: true });
  writeResults(data, { week: WEEK, rows: [row('ph:0500506012', 'globe')] });
  const out = newFolder();
  assert.deepEqual(release(data, out, ['reports']), []);
  assert.deepEqual(readdirSync(out), ['reports']);
});

test('the check finds each broken promise', () => {
  const { out: good, data } = goodRelease();
  // Changes one file of a good release, makes the checksums fit again, and returns what the check says.
  const broken = (path, change) => {
    const dir = newFolder();
    cpSync(good, dir, { recursive: true });
    const before = readFileSync(join(dir, path), 'utf8');
    const now = change(before);
    assert.notEqual(now, before);
    writeFileSync(join(dir, path), now);
    const folder = join(dir, dirname(path));
    const files = readdirSync(folder).filter((name) => name !== 'SHA256SUMS').sort();
    writeFileSync(join(folder, 'SHA256SUMS'), files.map((name) => `${createHash('sha256').update(readFileSync(join(folder, name))).digest('hex')}  ${name}\n`).join(''));
    return checkRelease({ dir, data });
  };
  const reports = (from, to) => broken('reports/reports.csv', (text) => text.replace(from, to));
  const sightings = (from, to) => broken('mozilla-2024/older-sightings.csv', (text) => text.replace(from, to));
  const hexagons = (from, to) => broken('estimate/hexagons.csv', (text) => text.replace(from, to));
  const barangays = (from, to) => broken('estimate/barangays.csv', (text) => text.replace(from, to));
  const tests = (from, to) => broken('5g-tests/5g-tests.csv', (text) => text.replace(from, to));
  const speeds = (from, to) => broken('speeds-ookla/speeds.csv', (text) => text.replace(from, to));
  const towns = (from, to) => broken('estimate-world/towns.csv', (text) => text.replace(from, to));
  const abroad = (from, to) => broken('speeds-ookla/world-towns.csv', (text) => text.replace(from, to));
  const addRow = (path, line) => broken(path, (text) => `${text}${line}\n`);
  const addColumn = (name, value) => (text) => text.trim().split('\n').map((line, i) => `${line},${i ? value : name}`).join('\n');
  const first = ',1,0,2,9,7,2026-12,'; // counts, typed and month of a row

  for (const [name, problems, message] of [
    ['four phones', reports(first, ',0,0,0,4,4,2026-12,'), /only 4 phones/],
    ['four phones inside', reports(',0,1,3,2,', ',0,1,3,0,'), /only 4 phones inside/],
    ['an answer without counts', reports('weak,hint,0,1,3,2,', 'weak,hint,,,,,'), /only 0 phones inside/],
    ['four answers about power cuts', reports(',4,2,\n', ',2,2,\n'), /only 4 answers about power cuts/],
    ['a day', reports('2026-12', '2026-12-28'), /last_month is "2026-12-28"/],
    ['a week', reports('2026-12', String(WEEK)), /last_month is "2974"/],
    ['no data shown as no signal', reports(`good,hint,false${first}`, 'none,hint,false,0,0,3,9,7,2026-12,'), /no phone reported that/],
    ['the word for too few', reports('good,hint', 'few,'), /label is "few"/],
    ['a place that does not exist', reports('ph:0500506012,smart', 'ph:0500506999,smart'), /no such area/],
    ['a place code without its zero', reports('ph:0500506012,smart', 'ph:500506012,smart'), /no such area/],
    ['a hexagon in the wrong country', reports(SMALL, hexAreas(-6.2, 106.8)[0]), /no such area/],
    ['an exact position as the area', reports(SMALL, '13.1391 123.7438'), /area is "13.1391/],
    ['a network that does not exist', reports('ph:0500506012,smart', 'ph:0500506012,smarty'), /no network smarty/],
    ['more typed reports than phones', reports(first, ',1,0,2,9,13,2026-12,'), /more typed reports than phones/],
    ['a value too many', reports(',4,2,\n', ',4,2,,2026-12-28\n'), /has 27 values/],
    ['"no 5G"', reports(',4,2,\n', ',4,2,false\n'), /showed_5g is "false"/],
    ['how many used 5G', reports(',4,2,true\n', ',4,2,5\n'), /showed_5g is "5"/],
    ['5G where only four phones measured', reports(/,7,(2026-12,.*,true\n)/, ',8,$1'), /only 4 phones measured, too few for 5G/],
    ['one area twice', reports(/(ph:0500506012,smart.*\n)/, '$1$1'), /is there twice/],
    ['a token in a column of its own', broken('reports/reports.csv', addColumn('token', '374f1d2aa17a38790e88c7f83c7b0ee1')), /column "token"/],
    ['a token in a name', broken('boundaries/places.csv', (text) => text.replace('Barangay 13', '374f1d2aa17a38790e88c7f83c7b0ee1')), /looks like a token/],
    ['a ranking', broken('reports/reports.csv', addColumn('rank', '1')), /column "rank"/],
    ['an antenna number', broken('mozilla-2024/older-sightings.csv', addColumn('cell_id', '20251')), /column "cell_id"/],
    ['an antenna number behind the network', sightings('310-260', '310-260-4021-20251'), /no network 310-260-4021/],
    ['a finer hexagon', sightings(/[0-9a-f]{15}/, SMALL.slice(3)), /cell is/],
    ['a sighting with a day', sightings('2023', '2023-05-01'), /newest_4g is/],
    ['a sighting of a network of a country at war', sightings('262-01', '255-03'), /a network in a country where we show none because of a war/],
    ['a sighting inside such a country', broken('mozilla-2024/older-sightings.csv', (text) => `${text.split('\n')[0]}\n${IN_CHOP},231-01,2023,\n`), /a network in a country where we show none because of a war/],
    ['a sighting after the export ended', sightings('2023', '2026'), /newest_4g is/],
    ['a place that does not exist in the list of places', broken('boundaries/places.csv', (text) => text.replace('ph:0500506013', 'ph:0500506014')), /no such area/],
    ['a gap in the records as a row', hexagons(',globe,good', ',globe,unknown'), /answer is "unknown"/],
    ['a gap in the records as no signal', barangays(',smart,4g', ',smart,none'), /answer is "none"/],
    ['an estimate that says weak', hexagons(',smart,4g', ',smart,weak'), /answer is "weak"/],
    ['an estimate in dBm', broken('estimate/hexagons.csv', addColumn('dbm', '-95')), /column "dbm"/],
    ['an estimate far from the country', hexagons(SMALL, hexAreas(-6.2, 106.8)[0]), /no network \w+ there/],
    ['a strength for a network with few records', hexagons(',dito,mast', ',dito,good'), /the answers for dito may not be good/],
    ['the same in a barangay only', barangays(',dito,mast', ',dito,good'), /the answers for dito may not be mast, good/],
    ['less than the page says for a network with many records', hexagons(',globe,good', ',globe,mast'), /the answers for globe may not be/],
    ['a town among the barangays', barangays('ph:0500506012,dito', 'ph:0500506000,dito'), /no such barangay/],
    ['what a network says among the tests of phones', tests('ph:0500506013,smart,2024-10', 'ph:0500506012,dito,2025-03'), /no phone showed that in a test/],
    ['a test with a day', tests('2024-10', '2024-10-03'), /newest_month is/],
    ['how many tests there were', broken('5g-tests/5g-tests.csv', addColumn('tests', '3')), /column "tests"/],
    ['a speed from four phones', speeds(',80,12', ',80,4'), /only 4 phones/],
    ['a speed for one network', speeds(',mobile,52', ',smart,52'), /internet is "smart"/],
    ['fewer tests than phones', speeds(',80,12', ',8,12'), /fewer tests than phones/],
    // The towns of the world.
    ['a place that is not the middle of a town', abroad('52.5244,13.4105', '52.5301,13.4105'), /the latitude of this town is "52.5244" and not "52.5301"/],
    ['a place that is more exact than a town', abroad('52.5244,13.4105', '52.52441,13.4105'), /latitude is "52.52441"/],
    ['a town that does not exist', towns('Weimar,4,', 'Weimar,44,'), /there is no town 44/],
    ['a speed of four phones in a town', abroad(',40,7,', ',40,4,'), /only 4 phones/],
    ['a speed of a whole region', abroad(',44,1.5,', ',44,19.5,'), /an area 19.5 km wide/],
    ['a speed of one small square', abroad(',44,1.5,', ',44,0.4,'), /an area 0.4 km wide/],
    ['a network in the column of the speeds', abroad('1,mobile', '1,telekom'), /internet is "telekom"/],
    ['a network in a country at war', addRow('estimate-world/towns.csv', 'UA,Zakarpattia,Chop,20,vodafone,good,48.4333,22.2,8919'), /a network in a country where we show none because of a war/],
    ['the same with 5G', addRow('5g-tests/world-towns.csv', 'UA,Zakarpattia,Chop,20,vodafone,2026-01,48.4333,22.2,8919'), /a network in a country where we show none because of a war/],
    ['a network where nobody knows the country', towns('AO,Luanda', ',,Kyiv,12,vodafone,good,50.4547,30.5238,2797553\nAO,Luanda'), /a network in a country where we show none because of a war/],
    ['a town out of its order', addRow('speeds-ookla/world-towns.csv', ',,Kyiv,12,mobile,40,12,500,200,1.6,50.4547,30.5238,2797553'), /in alphabetical order/],
    ['a network of a country at war on the list', broken('estimate-world/networks.csv', (text) => text.replace(',NZ,2degrees,530-24', ',NZ UA,2degrees,530-24')), /a network in a country where we show none/],
    ['its code', broken('estimate-world/networks.csv', (text) => text.replace(',NZ,2degrees,530-24', ',NZ,2degrees,530-24 255-1')), /a network in a country where we show none/],
    ['a country at a disputed place', abroad(',,Kyiv', 'UA,,Kyiv'), /the country of this town is "" and not "UA"/],
    ['a network that is not on the list', towns('1,telekom', '1,tele-com'), /no network tele-com on our list/],
    ['the better word where it was wrong too often', towns('orange,4g', 'orange,good'), /never says "good" in this country/],
    ['no signal in a town', towns(',unknown,', ',none,'), /answer is "none"/],
    ['a town of the Philippines', abroad('UA,', 'PH,Metro Manila,Manila,17,mobile,60,10,900,300,1.2,14.05,121.05,1600000\nUA,'), /has tables of its own/],
    ['5G that no phone showed', broken('5g-tests/world-towns.csv', (text) => text.replace('o2,2025-03', 'o2,2025-04')), /no phone showed that in a test/],
    ['towns without their credit', broken('estimate-world/LICENSE', (text) => text.replaceAll('GeoNames', 'Somebody')), /does not say GeoNames/],
    ['speeds of towns without the credit for the towns', broken('speeds-ookla/LICENSE', (text) => text.replaceAll('GeoNames', 'Somebody')), /does not say GeoNames/],
    ['a speed in the estimate of the world', broken('estimate-world/towns.csv', addColumn('download_mbps', '52')), /column "download_mbps"/],
    // Rows and columns in a folder with another licence.
    ['a speed in the estimate', broken('estimate/barangays.csv', addColumn('download_mbps', '52')), /column "download_mbps"/],
    ['a row of speeds in the estimate', addRow('estimate/barangays.csv', 'ph:0500506013,wifi,52,11,29,80,12'), /has 7 values/],
    ['a row of speeds cut to fit', addRow('estimate/barangays.csv', 'ph:0500506013,wifi,good'), /no network wifi there/],
    ['a speed among the places', broken('boundaries/places.csv', addColumn('tests', '80')), /column "tests"/],
    ['an older sighting in the estimate', addRow('estimate/hexagons.csv', `${latLngToCell(LAT, LON, 7)},smart,2023,2019`), /has 4 values/],
    ['a hexagon of the estimate among the reports', addRow('reports/reports.csv', `${SMALL},globe,good`), /has 3 values/],
    ['the estimate of the world without a word of what comes from Ookla', broken('estimate-world/LICENSE', (text) => text.replace('There are no Ookla figures', 'There is nothing of Ookla')), /does not say There are no Ookla figures/],
    ['a network without a name in the estimate', towns('1,telekom', '1,unknown'), /no network unknown on our list/],
    ['a word of Ookla in another folder', broken('estimate/README.md', (text) => `${text}Compared with Ookla.\n`), /has something of Ookla in it/],
    ['speeds without their credit', broken('speeds-ookla/LICENSE', (text) => text.replaceAll('Speedtest®', 'A test')), /does not say Speedtest® by Ookla®/],
    ['speeds that may be sold', broken('speeds-ookla/LICENSE', (text) => text.replace('Non-commercial use only', 'Any use')), /does not say Non-commercial use only/],
    ['speeds without the credit for the borders', broken('speeds-ookla/LICENSE', (text) => text.replace('NAMRIA', '')), /does not say NAMRIA/],
    ['tests without their credit', broken('5g-tests/LICENSE', (text) => text.replaceAll('RTR-Netztest', '')), /does not say RTR-Netztest/],
    ['a table without rows', broken('5g-tests/5g-tests.csv', (text) => text.split('\n')[0]), /is empty/],
    ['the wrong licence', broken('boundaries/LICENSE', (text) => text.replace('NAMRIA', '')), /does not say NAMRIA/],
  ]) {
    assert.equal(problems.length > 0, true, `${name}: not found`);
    assert.match(problems[0], message, name);
  }

  // A file that has no business there, a file that is gone, and a file changed after the checksums were made.
  const copy = () => {
    const dir = newFolder();
    cpSync(good, dir, { recursive: true });
    return dir;
  };
  const extra = copy();
  writeFileSync(join(extra, 'reports/votes.csv'), 'token\n');
  mkdirSync(join(extra, 'raw'));
  assert.deepEqual(checkRelease({ dir: extra, data }), ['raw does not belong in a release', 'reports/votes.csv does not belong in a release', 'reports/SHA256SUMS does not match the files']);
  const gone = copy();
  rmSync(join(gone, 'reports/LICENSE'));
  rmSync(join(gone, 'mozilla-2024'), { recursive: true });
  assert.deepEqual(checkRelease({ dir: gone, data }), ['mozilla-2024 is missing', 'reports has no LICENSE']);
  const changed = copy();
  writeFileSync(join(changed, 'reports/README.md'), 'New words');
  assert.match(checkRelease({ dir: changed, data })[0], /SHA256SUMS does not match/);
});

test('the tools and the server also start through a linked folder', () => {
  const link = newFolder();
  symlinkSync(join(import.meta.dirname, '..'), link);
  const start = (file, env = {}) => spawnSync(process.execPath, [join(link, file)], { env: { ...process.env, ...env }, encoding: 'utf8' }).stderr;
  assert.match(start('tools/results.js'), /Usage/);
  assert.match(start('server/node.js', { DB: ':memory:', COUNTRIES: 'xx' }), /"xx" is not a country we know/);
});

test('pretend reports look like real ones, are marked, and never get into a release', async () => {
  const data = dataFolder();
  assert.deepEqual(pretend(data, WEEK), ['City of Legazpi, Albay']);
  assert.equal(read(data, 'index.json').results.pretend, true);
  assert.equal(read(data, 'ph/results/0500506000.json').pretend, true);
  assert.equal(read(data, `results/${REGION}.json`).pretend, true);

  const problems = release(data);
  assert.match(problems[0], /column "pretend"/);

  // They pass the same door as the server's numbers, and are the same every time.
  const rows = () => pretendRows([read(data, 'ph/town/0500506000.json')], ['globe'], WEEK);
  assert.deepEqual(rows(), rows());
  save(join(data, 'page.json'), { method: METHOD, week: WEEK, rows: rows(), next: null, pretend: true });
  assert.equal((await readResults(join(data, 'page.json'))).pretend, true);
  assert.ok(rows().every(({ n }) => n.reduce((a, b) => a + b) >= MIN_PHONES));
});

test('the worked examples in docs/reports.md are what the code says', () => {
  const text = readFileSync(new URL('../docs/reports.md', import.meta.url), 'utf8');
  const examples = [...text.matchAll(/^\| (\d+), (\d+), (\d+), (\d+) \| (.+?) \| `(\w+)`(?:, `(\w+)`)? \|/gm)];
  assert.equal(examples.length, 12);
  for (const [line, none, calls, weak, good, story, label, sure = null] of examples) {
    const n = [none, calls, weak, good].map(Number);
    const all = n.reduce((a, b) => a + b);
    const got = labelOf({
      n, w: n.map((x) => (/\bold\b/.test(story) ? x / 2 : x)), people: story.includes('typed') ? all : 0,
      usual: story.includes('usual') ? 1 : 0, short: story.includes('one week'),
    });
    assert.deepEqual([got.label, got.sure], [label, sure], line);
  }
  for (const words of [`This is method ${METHOD}.`, `below ${GOOD_DBM} dBm |`, `at ${GOOD_DBM} dBm or better |`]) assert.ok(text.includes(words), words);
});

test('every file in networks/ is complete, and the server knows the country', () => {
  const folder = join(import.meta.dirname, '../networks');
  const land = read(import.meta.dirname, '../server/countries.json');
  const files = readdirSync(folder).filter((name) => /^[a-z]{2}\.json$/.test(name)); // world.json has a test of its own
  const all = files.map((file) => read(folder, file));
  const once = (list, what) => assert.equal(new Set(list).size, list.length, `${what} is there twice`);

  all.forEach(({ country, name, checked, networks, satellite, notes }, i) => {
    assert.equal(files[i], `${country}.json`);
    assert.ok(name && Array.isArray(notes) && dayNumber(checked), country);
    assert.deepEqual(networks.map(({ id }) => id), networks.map(({ id }) => id).sort(), `${country}: sort the networks by id`);
    for (const code of [...networks.flatMap(({ codes }) => codes), ...satellite]) assert.equal(plmn(code), code, code);
    once(networks.flatMap(({ brands }) => brands.flatMap(({ name, also }) => [name, ...also])), `${country}: a brand`);
    for (const { id, name, codes, brands, generations, source } of networks) {
      assert.match(id, /^[a-z0-9-]+$/);
      assert.ok(name && codes.length && brands.length && generations.every((one) => ['2g', '3g', '4g', '5g'].includes(one)), id);
      for (const one of [source, ...brands.map((brand) => brand.source)]) assert.match(one, /^https:\/\//, id);
      assert.ok(brands.every(({ kind }) => ['sim', 'wifi'].includes(kind)), id);
    }
    assert.ok(land[country]?.cells.length && land[country].place && land[country].town, `${country} is not complete in server/countries.json`);
    assert.doesNotThrow(() => createApp({ settings: { COUNTRIES: country } }), `${country} is not in the list in server/app.js`);
  });
  once(all.flatMap(({ networks }) => networks.map(({ id }) => id)), 'a network id');
  once(all.flatMap(({ networks, satellite }) => [...networks.flatMap(({ codes }) => codes), ...satellite]), 'a code');
});
