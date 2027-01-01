// The built website, the small server that shows it on this computer, and what works without internet.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { appendFileSync, existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { get } from 'node:http';
import { join, win32 } from 'node:path';
import { after, test } from 'node:test';
import { runInNewContext } from 'node:vm';
import { hexAreas } from '../../core/area.js';
import { writeResults } from '../../tools/results.js';
import { finishSite, pathOf, serveSite } from '../../tools/site.js';
import { EMPTY, root } from '../needs.js';
import { smallSite } from './small-data.js';

const site = smallSite({ settings: { server: 'https://reports.example.org/' } });
after(site.remove);
const { dir, text } = site;
const scripts = ['js', 'core'].flatMap((folder) => readdirSync(join(dir, folder)).map((file) => `${folder}/${file}`));
const pages = readdirSync(dir).filter((file) => file.endsWith('.html'));

test('site/config.json has every setting, and the address of the website goes into the picture for Facebook', (t) => {
  const settings = JSON.parse(readFileSync(join(root, 'site/config.json')));
  assert.deepEqual([Object.keys(settings), Object.keys(settings.operator)], [Object.keys(EMPTY), Object.keys(EMPTY.operator)]);
  const pictures = { 'index.html': 'world.png', 'ph.html': 'share.png' };
  for (const [page, file] of Object.entries(pictures)) assert.ok(text(page).includes(`property="og:image" content="share/${file}"`), page);
  for (const website of ['https://example.org/map/', 'https://example.org/map']) {
    const own = smallSite({ settings: { website } });
    t.after(own.remove);
    for (const [page, file] of Object.entries(pictures)) {
      assert.ok(own.text(page).includes(`property="og:image" content="https://example.org/map/share/${file}"`), page);
      assert.ok(existsSync(join(own.dir, 'share', file)), file);
    }
  }
});

test('the lists of networks and companies come from networks/', () => {
  for (const [file, from] of [['networks', 'networks/ph.json'], ['home', 'networks/home/ph.json']]) assert.equal(text(`data/ph/${file}.json`), readFileSync(join(root, from), 'utf8'));
});

test('a page may load only its own files, the streets of the map, and our own server', () => {
  assert.match(text('index.html'), /connect-src 'self' https:\/\/reports\.example\.org https:\/\/tiles\.openfreemap\.org;/);
  for (const page of pages) {
    const files = [...text(page).matchAll(/<(?:script|link|img)[^>]* (?:src|href)="([^"]+)"/g)].map(([, address]) => address).filter((address) => !address.startsWith('https://tiles.openfreemap.org/') && !address.startsWith('data/'));
    assert.ok(files.length > 2, page);
    for (const file of files) assert.ok(existsSync(join(dir, file)), `${page}: ${file}`);
  }
  for (const file of readdirSync(join(dir, 'css'))) assert.doesNotMatch(text(`css/${file}`), /url\(\s*['"]?https?:/, file);
});

const [FILES, PAGES] = ['FILES', 'PAGES'].map((name) => JSON.parse(new RegExp(`^const ${name} = (.*);$`, 'm').exec(text('sw.js'))[1]));
const imports = (file, pattern) => [...text(file).matchAll(pattern)].map(([, path]) => join(file, '..', path));

test('every script finds the files it imports, and every page asks for all of its own at once', () => {
  for (const file of scripts) for (const path of imports(file, /(?:from|import\()\s*'([^']+)'/g)) assert.ok(existsSync(join(dir, path)), `${file} imports ${path}`);
  for (const page of pages) {
    const needed = new Set([...text(page).matchAll(/<script type="module"[^>]* src="(.+?)">/g)].map(([, file]) => file));
    for (const file of needed) imports(file, /^import .* from '(\..+)';$/gm).forEach((path) => needed.add(path));
    const asked = [...text(page).matchAll(/rel="modulepreload" href="(.+?)"/g)].map(([, file]) => file).filter((file) => !file.startsWith('vendor/'));
    assert.deepEqual(asked.toSorted(), [...needed].toSorted(), page);
  }
});

test('the page of the Philippines is the front page with another title, description and picture, and nothing else', () => {
  const [front, own] = ['index.html', 'ph.html'].map((page) => text(page).split('\n'));
  assert.equal(front.length, own.length);
  const others = front.flatMap((line, i) => (line === own[i] ? [] : [[line, own[i]]]));
  for (const [line, other] of others) for (const one of [line, other]) assert.match(one, /^ {2}<(title>|meta (name="description"|property="og:(title|description|image|image:alt)") )/);
  assert.equal(others.length, 6);
  assert.match(text('ph.html'), /<title>Mobile Signal Map Philippines: DITO, Globe and Smart<\/title>/);
  assert.doesNotMatch(front.slice(0, 20).join('\n'), /barangay\?|DITO/);
});

test('every page is in English and has its title from the start, the same one that its words give it later', () => {
  const words = { 'index.html': 'world', 'ph.html': 'map', 'method.html': 'method', 'privacy.html': 'privacy', 'report.html': 'report' };
  assert.deepEqual(Object.keys(words).sort(), pages);
  for (const [page, part] of Object.entries(words)) {
    assert.ok(text(page).includes('<html lang="en">'), page);
    assert.equal(/<title>(.*)<\/title>/.exec(text(page))[1], JSON.parse(text(`i18n/${part}.json`)).title, page);
  }
});

test('the service worker knows every file with its hash, and what each page needs', () => {
  assert.deepEqual(Object.keys(PAGES), pages.map((page) => (page === 'index.html' ? './' : page)));
  for (const [file, hash] of Object.entries(FILES)) assert.equal(createHash('sha256').update(readFileSync(join(dir, file === './' ? 'index.html' : file))).digest('hex').slice(0, 10), hash, file);
  for (const file of [...scripts, 'config.json', 'vendor/h3-js.js']) assert.ok(FILES[file], file);
  assert.deepEqual(Object.keys(FILES).filter((file) => file.startsWith('i18n/')), ['about', 'answers', 'map', 'method', 'privacy', 'report', 'world'].map((part) => `i18n/${part}.json`));
  for (const [page, files] of Object.entries(PAGES)) {
    for (const file of files) assert.ok(FILES[file], `${page}: ${file}`);
    for (const file of [page, 'config.json', 'css/base.css', 'js/words.js', 'fonts/public-sans-latin-wght-normal.woff2']) assert.ok(files.includes(file), `${page}: ${file}`);
  }
  assert.ok(['vendor/maplibre-gl.mjs', 'vendor/maplibre-gl-worker.mjs', 'vendor/maplibre-gl.css'].every((file) => PAGES['./'].includes(file)));
});

test('the version changes with any file of ours, and the data has one of its own, which stays when only the reports of a week are new', (t) => {
  const own = smallSite();
  t.after(own.remove);
  const read = () => ['VERSION', 'DATA'].map((name) => new RegExp(`^const ${name} = "(\\w+)";$`, 'm').exec(own.text('sw.js'))[1]);
  const versions = [read()];
  for (const file of ['js/words.js', 'data/ph/towns.json']) {
    appendFileSync(join(own.dir, file), ' ');
    finishSite(own.dir, null);
    versions.push(read());
  }
  const [first, script, data] = versions;
  assert.ok(first[0] !== script[0] && first[1] === script[1], 'a script');
  assert.ok(script[0] !== data[0] && script[1] !== data[1], 'the data');

  writeFileSync(join(own.dir, 'data/index.json'), '{}');
  const row = { n: [0, 0, 0, 6], w: [0, 0, 0, 6], people: 6, usual: 0, short: null, last: '2026-12', inside: null, outside: null, powercut: null, showed5g: null };
  for (const week of [2973, 2974]) {
    writeResults(join(own.dir, 'data'), { week, rows: ['ph:0500506000', hexAreas(14.6, 121)[0]].map((area) => ({ ...row, area, network: 'globe' })) });
    assert.equal(readdirSync(join(own.dir, 'data'), { recursive: true }).filter((file) => file.includes('results') && file.endsWith('.json')).length, 2);
    finishSite(own.dir, null);
    assert.deepEqual(read(), data, `the reports of week ${week}`);
  }
});

test('the stylesheet of the map library comes without its pictures of buttons', () => {
  assert.doesNotMatch(text('vendor/maplibre-gl.css'), /data:image/);
  assert.match(text('vendor/maplibre-gl.css'), /\.maplibregl-ctrl-attrib/);
});

test('an app that somebody puts on the home screen has a name, a first page and its icons', () => {
  const { name, short_name, start_url, scope, icons } = JSON.parse(text('manifest.webmanifest'));
  assert.deepEqual([name, short_name, start_url, scope], ['Mobile Signal Map', 'Signal Map', './', './']);
  for (const { src, sizes } of icons) {
    const png = readFileSync(join(dir, src));
    assert.equal(`${png.readUInt32BE(16)}x${png.readUInt32BE(20)}`, sizes, src);
  }
});

test('the server of this computer finds the data on Windows too, where the slashes of a path lean the other way', () => {
  assert.equal(pathOf('/'), '/index.html');
  assert.equal(pathOf('/data/ph/grid.json'), '/data/ph/grid.json');
  assert.equal(win32.join('C:\\map', pathOf('/data/ph/grid.json')), 'C:\\map\\data\\ph\\grid.json');
  for (const path of ['/..%2fsecret.txt', '/..%5csecret.txt', '/data/..%5c..%5csecret.txt']) assert.equal(win32.join('C:\\map', pathOf(path)), 'C:\\map\\secret.txt', path);
});

test('the server of this computer: a broken address does not stop it, and it gives away no file outside of the folder', async (t) => {
  const { server } = await serveSite({ dir, data: site.data, port: 0 });
  t.after(() => server.close().closeAllConnections());
  writeFileSync(join(dir, '../secret.txt'), 'not for visitors');
  const status = (path) => new Promise((resolve, reject) => { // not with fetch(), which cleans the address first
    get({ host: '127.0.0.1', port: server.address().port, path }, (response) => { response.resume(); resolve(response.statusCode); }).on('error', reject);
  });
  for (const [path, expected] of [
    ['/', 200], ['/js/app.js', 200], ['/data/ph/towns.json', 200], ['/data/ph/results/0500506000.json', 404], ['/data', 404], ['/..%2fsecret.txt', 404], ['/data/..%2f..%2fsecret.txt', 404], ['/%E0%A4%A', 400], ['/', 200],
  ]) assert.equal(await status(path), expected, path);
  const address = `http://127.0.0.1:${server.address().port}`;
  assert.equal((await fetch(`${address}/v1/votes`, { method: 'POST', body: '?' })).status, 400);
  const first = await fetch(`${address}/config.json`);
  assert.equal((await fetch(`${address}/config.json`, { headers: { 'if-none-match': first.headers.get('etag') } })).status, 304);
});

// Slow and full phones

/** What the service worker gives for a file of data, and what it still does after that. wait: its clock. ask() asks for the file once more. */
function serviceWorker({ copy, put = async () => {}, answer, wait = () => {} }) {
  const listeners = {};
  const later = [];
  const cache = { put, delete: async () => {} };
  runInNewContext(text('sw.js'), {
    self: { addEventListener: (name, listener) => (listeners[name] = listener) },
    registration: { scope: 'https://example.org/map/' }, URL, Promise, setTimeout: wait, clearTimeout: () => {},
    caches: { open: async () => cache, match: async () => copy, keys: async () => [] }, fetch: async () => answer,
  });
  const ask = () => {
    let given;
    listeners.fetch({
      request: { method: 'GET', url: 'https://example.org/map/data/ph/names.json' },
      respondWith: (promise) => (given = promise), waitUntil: (promise) => later.push(promise),
    });
    return given;
  };
  return { given: ask(), later, ask };
}

test('the service worker hands a file on at once, keeps a copy, and works on a phone with no room left', async () => {
  const kept = [];
  const good = serviceWorker({ answer: new Response('names'), put: async (_, answer) => kept.push(await answer.text()) });
  assert.equal(await (await good.given).text(), 'names');
  await Promise.all(good.later);
  assert.deepEqual(kept, ['names']);

  const slow = serviceWorker({ answer: new Response('names'), put: () => new Promise(() => {}) });
  assert.equal(await (await slow.given).text(), 'names', 'without waiting for the copy');

  const full = serviceWorker({ answer: new Response('names'), put: async () => { throw new Error('QuotaExceededError'); } });
  assert.equal(await (await full.given).text(), 'names');
  await Promise.all(full.later);
});

test('on a line that brings nothing the copies come after one wait, and not after one for each file', async () => {
  let waits = 0;
  const dead = serviceWorker({ copy: new Response('the copy'), answer: new Promise(() => {}), wait: (run) => { waits++; run(); } });
  assert.equal(await (await dead.given).clone().text(), 'the copy');
  for (let i = 0; i < 3; i++) assert.equal(await (await dead.ask()).clone().text(), 'the copy');
  assert.equal(waits, 1);
});

test('when the host has trouble, the copy from last time is better than an error, but a file that is gone is gone', async () => {
  const status = async (status, copy) => (await serviceWorker({ copy, answer: new Response('an answer', { status }) }).given).status;
  for (const trouble of [429, 500, 503]) assert.deepEqual([await status(trouble, new Response('the copy')), await status(trouble)], [200, trouble]);
  assert.equal(await status(404, new Response('the copy')), 404);
});

test('a file that does not come is given up after 20 seconds, and asked for again the next time', async (t) => {
  const { readJson } = await site.load('js/files.js');
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const answers = [(_, { signal }) => new Promise((_, reject) => signal.addEventListener('abort', () => reject(signal.reason))), async () => Response.json({ name: 'here' })];
  t.mock.method(globalThis, 'fetch', (...asked) => answers.shift()(...asked));
  const late = readJson('data/ph/late.json');
  t.mock.timers.tick(20_000);
  await assert.rejects(late, { name: 'AbortError' });
  assert.deepEqual(await readJson('data/ph/late.json'), { name: 'here' });
});
