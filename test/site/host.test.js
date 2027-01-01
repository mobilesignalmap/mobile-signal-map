// The website as GitHub Pages has it: in a folder of the host, and from a server that only hands out files. It knows nothing of our paths, and gives a packed file as it is.
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { extname, join } from 'node:path';
import { after, before, describe, test } from 'node:test';
import { buildSite, pathOf } from '../../tools/site.js';
import { EMPTY, noChrome } from '../needs.js';
import { at, buttons, face, isAt, turn } from './abroad.js';
import { PLACES, writeSmallWorld } from './small-world.js';
import { AT_ONCE, PATIENCE, PHONE, drawn, en, newVisitor, pause, place, says, soon } from './visit.js';

const FOLDER = '/mobile-signal-map';
const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'application/javascript; charset=utf-8', '.mjs': 'application/javascript; charset=utf-8', '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.gz': 'application/gzip', '.webmanifest': 'application/manifest+json; charset=utf-8', '.txt': 'text/plain; charset=utf-8' };

describe('on GitHub Pages', { skip: noChrome, concurrency: AT_ONCE }, () => {
  let temp, server, host;
  before(async () => {
    temp = mkdtempSync(join(tmpdir(), 'mobile-signal-map-'));
    writeSmallWorld(join(temp, 'data'));
    const dir = buildSite({ out: join(temp, 'site'), data: join(temp, 'data'), settings: { ...EMPTY, website: `https://somebody.github.io${FOLDER}/` } });
    server = createServer(({ url }, response) => {
      const { pathname } = new URL(url, 'http://localhost');
      if (pathname === FOLDER) return response.writeHead(301, { location: `${FOLDER}/` }).end();
      const file = pathname.startsWith(`${FOLDER}/`) ? join(dir, pathOf(pathname.slice(FOLDER.length))) : '';
      if (!statSync(file, { throwIfNoEntry: false })?.isFile()) return response.writeHead(404, { 'content-type': 'text/html' }).end('<h1>404</h1>');
      return response.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream', 'cache-control': 'max-age=600' }).end(readFileSync(file));
    });
    await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
    host = `http://127.0.0.1:${server.address().port}`;
  });
  after(() => {
    server.close().closeAllConnections();
    rmSync(temp, { recursive: true });
  });

  /** The only files of which the page does not know if they exist: a town of the Philippines where nobody tested has none. */
  const mayBeMissing = /\/favicon\.ico$|\/data\/ookla\/\w+\/ph\/town\/\d+\.json$/;

  /** run(page) for somebody who opens a link. Every file has to be there, and in our folder. */
  async function open(path, run, { zone = 'Europe/Berlin' } = {}) {
    const visitor = await newVisitor();
    const page = await visitor.newPage();
    page.setDefaultTimeout(PATIENCE);
    const wrong = [];
    page.on('pageerror', (error) => wrong.push(error.message));
    page.on('response', (answer) => { if (answer.url().startsWith(host) && answer.status() >= 400 && !mayBeMissing.test(answer.url())) wrong.push(`${answer.status()} ${answer.url()}`); }); // outside of our folder there is nothing
    await page.emulateTimezone(zone);
    await page.setViewport({ ...PHONE, isMobile: true, hasTouch: true });
    await page.evaluateOnNewDocument(() => localStorage.setItem('mobile-signal-map-welcome', 'closed'));
    const line = await page.createCDPSession();
    await line.send('Network.enable');
    await line.send('Network.setBlockedURLs', { urls: ['https://tiles.openfreemap.org/planet*'] });
    try {
      await page.goto(`${host}${FOLDER}${path}`, { waitUntil: 'domcontentloaded' });
      await run(page, line);
      assert.deepEqual(wrong, []);
    } finally {
      await visitor.close();
    }
  }

  test('without the last stroke of the address: the world, a town, and the way to the Philippines, which has an address of its own', () => open('', async (page) => {
    await drawn(page);
    assert.equal(await page.title(), en.world.title);
    assert.equal(await isAt(page, `${FOLDER}/`), true);
    await soon(async () => assert.deepEqual(await buttons(page), ['Telekom', 'Speed']));
    await turn(page, 'Philippines');
    await soon(async () => assert.equal(await isAt(page, `${FOLDER}/ph.html`), true));
    await soon(async () => assert.deepEqual(await buttons(page), ['DITO', 'Globe', 'Smart', 'Speed']));
  }));

  test('a shared link to a place abroad, opened in the Philippines, and one to a place in the Philippines, opened abroad', () => Promise.all([
    open(`/#network=vodafone&${at(PLACES.berlin)}`, async (page) => {
      const said = await place(page, 'Berlin');
      assert.match(said[en.map.signal.title], /O2 Good signal likely Telekom 4G likely Vodafone Good signal likely/);
      assert.match(said[en.map.speed.title.mobile], /280 Mbps download/);
      assert.match(said[en.map.fiveg.title], /O2 \(March 2025\) and Telekom \(November 2026\)/);
      await face(page, 'World');
    }, { zone: 'Asia/Manila' }),
    open('/ph.html#network=globe&barangay=1380601001', async (page) => {
      const said = await place(page, 'Barangay 1');
      assert.match(said[en.map.signal.title], /Globe Good signal likely/);
      await face(page, 'Philippines');
      assert.equal(await page.title(), en.map.title);
    }),
  ]));

  test('the small pages, their links to the map, and all of it once more without internet', () => open(`/#${at(PLACES.berlin)}`, async (page, line) => {
    await place(page, 'Berlin');
    const kept = () => page.waitForFunction(async () => (await Promise.all((await caches.keys()).map(async (name) => (await caches.open(name)).match(location.pathname)))).some(Boolean), { polling: 200 });
    await kept();
    for (const [file, title] of [['method.html', en.method.heading], ['privacy.html', en.privacy.heading]]) {
      await page.goto(`${host}${FOLDER}/${file}`, { waitUntil: 'domcontentloaded' });
      await says(page, 'h1', title);
      await kept();
    }
    await pause(1500);
    await line.send('Network.emulateNetworkConditions', { offline: true, latency: 0, downloadThroughput: 0, uploadThroughput: 0 });
    await page.goto(`${host}${FOLDER}/#${at(PLACES.berlin)}`, { waitUntil: 'domcontentloaded' });
    assert.match((await place(page, 'Berlin'))[en.map.speed.title.mobile], /280 Mbps download/);
  }));

  test('the picture for Facebook and Messenger stands with its whole address', async () => {
    for (const [file, picture] of [['', 'world.png'], ['ph.html', 'share.png']]) {
      const html = await (await fetch(`${host}${FOLDER}/${file}`)).text();
      assert.ok(html.includes(`property="og:image" content="https://somebody.github.io${FOLDER}/share/${picture}"`), file);
      assert.equal((await fetch(`${host}${FOLDER}/share/${picture}`)).status, 200);
    }
  });
});
