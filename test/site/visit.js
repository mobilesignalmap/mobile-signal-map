// Browser helpers for the website tests.
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { availableParallelism, tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before } from 'node:test';
import { open } from '../../tools/pictures/browser.js';
import { buildSite, serveSite } from '../../tools/site.js';
import { EMPTY, noChrome, root } from '../needs.js';
import { writeSmallWorld } from './small-world.js';

export const ME = { latitude: 10.30198, longitude: 123.89412 }; // in Sambag I, Cebu City, but not at its center
export const SAMBAG = '&place=10.30086,123.89176';
export const PHONE = { width: 390, height: 844 };
export const COMPUTER = { width: 1440, height: 900 };
export const OPERATOR = { name: 'Test', email: 'test@example.org' };
/** Maximum download from the website's host until the first visit shows map colors, in bytes. Applies to both maps. */
export const MOST_BYTES = 600_000;
export const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** Visitors per test file at the same time. Each one draws a map, and several files run in parallel, so more would only compete for memory and the GPU. */
export const AT_ONCE = Math.min(3, Math.ceil(availableParallelism() / 2));
export const PATIENCE = 60_000; // ms, for slow computers

/** Retries a check until it passes, for up to 10 seconds. */
export async function soon(check) {
  for (const end = Date.now() + 10_000; ;) {
    try {
      return await check();
    } catch (error) {
      if (Date.now() > end) throw error;
      await pause(200);
    }
  }
}

let browser;
const temp = noChrome ? null : mkdtempSync(join(tmpdir(), 'mobile-signal-map-'));
if (temp) {
  before(async () => { browser = await open(); });
  after(async () => {
    await browser.close();
    for (const { server } of await Promise.all(sites.values())) { server.close(); server.closeAllConnections(); }
    rmSync(temp, { recursive: true });
  });
}

const sites = new Map();
/** Serves the website with the finished data, or with the test data of small-world.js. */
function siteOf(small) {
  if (!sites.has(small)) {
    const [out, data] = [join(temp, `site-${small}`), small ? join(temp, 'data') : undefined];
    if (small) writeSmallWorld(data);
    // These visitors have no service worker, so the build can skip hashing the 28,000 data files, which takes a second per test file.
    sites.set(small, serveSite({ dir: buildSite({ out, data: data ?? temp, withData: false, settings: EMPTY }), data, port: 0 }));
  }
  return sites.get(small);
}

/** New browser profile. Close it when done. */
export const newVisitor = () => browser.createBrowserContext();

/**
 * Opens the website as a new visitor and calls run(page) once the map is drawn. Errors on the page fail the test.
 * The page counts location requests in `window.asked`. Options:
 * - path, hash: page and fragment to open
 * - closed: the welcome dialog was closed on an earlier visit
 * - fail: requests to abort until page.repair()
 * - hold: requests to delay until page.release()
 * - swap: { end of a URL: response body }
 * - asked: array that collects all requested URLs
 * - slow: the location is only returned when the test calls window.answer()
 * - before: function to run before the page's own scripts
 * - map: false if no map will be drawn
 * - moves: keep map animations, which are turned off by default to save time
 * - zone, locale: time zone and language of the browser
 * - small: use the test data of small-world.js
 * - streets: load the basemap tiles, for tests that need streets, water or labels. Off by default, because they're external and slow.
 * - reports: enable reports with the test server of tools/site.js
 */
export async function visit(run, { hash = '', width = PHONE.width, height = PHONE.height, storage = true, allow = true, me = ME, slow = false, before, closed = true, fail, hold, swap = {}, asked, path = '', map = !hold && !path, moves = false, zone = 'Asia/Manila', small = false, streets = false, locale, reports = false } = {}) {
  const context = await newVisitor();
  const page = await context.newPage();
  page.setDefaultTimeout(PATIENCE);
  const wrong = [];
  page.on('pageerror', (error) => wrong.push(error.message));
  page.on('console', (message) => /Content Security Policy/.test(message.text()) && wrong.push(message.text())); // catches requests that aren't allowed by the page's policy
  if (asked) page.on('request', (request) => asked.push(request.url()));
  await page.setBypassServiceWorker(true); // tested separately, and it would bypass `hold`
  if (!moves) await page.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'reduce' }]);
  await page.emulateTimezone(zone);
  await page.setViewport({ width, height, isMobile: width < 700, hasTouch: width < 700 });
  const { server } = await siteOf(small);
  const address = `http://127.0.0.1:${server.address().port}`;
  if (reports) swap = { ...swap, 'config.json': JSON.stringify({ server: address, operator: OPERATOR, hosts: 'Example Hosting (Singapore)' }) };
  await page.evaluateOnNewDocument((me, works, allowed, closed, slow) => {
    window.asked = 0;
    navigator.geolocation.getCurrentPosition = (yes, no) => { window.asked++; window.answer = () => (allowed ? yes({ coords: me }) : no({ code: 1 })); if (!slow) setTimeout(window.answer, 50); };
    if (!works) Object.defineProperty(window, 'localStorage', { get() { throw new DOMException('blocked', 'SecurityError'); } });
    else if (closed) localStorage.setItem('mobile-signal-map-welcome', 'closed');
  }, me, storage, allow, closed, slow);
  if (before) await page.evaluateOnNewDocument(before);
  const line = await page.createCDPSession();
  if (locale) await line.send('Emulation.setLocaleOverride', { locale });
  if (!streets) {
    await line.send('Network.enable');
    await line.send('Network.setBlockedURLs', { urls: ['https://tiles.openfreemap.org/planet*'] });
  }
  if (fail || hold || Object.keys(swap).length) {
    await page.setRequestInterception(true);
    let held = [];
    page.release = () => { held.forEach((request) => request.continue()); held = null; };
    page.repair = () => { fail = null; };
    page.on('request', (request) => {
      const url = request.url();
      const other = Object.keys(swap).find((part) => url.endsWith(part));
      if (fail?.test(url)) request.abort();
      else if (held && hold?.test(url)) held.push(request);
      else if (other) request.respond({ status: 200, contentType: other.endsWith('.js') ? 'text/javascript' : 'application/json', body: swap[other] });
      else request.continue();
    });
  }
  await page.goto(`${address}/${path}${hash}`, { waitUntil: 'domcontentloaded' });
  if (map) await drawn(page);
  await run(page);
  assert.deepEqual(wrong, []);
  await context.close();
}

/** Value for `swap` that exposes the map as window.theMap. */
export const WITH_MAP = { 'js/app.js': `${readFileSync(join(root, 'site/js/app.js'))}\nObject.defineProperty(window, 'theMap', { get: () => map });` };

/** Texts of all pages, such as en.map.close. */
export const en = JSON.parse(readFileSync(join(root, 'site/i18n/en.json')));

/** Opens another link in the same tab. */
export const follow = (page, hash) => page.evaluate((hash) => { location.hash = hash; }, hash);

/** Waits until the map has colors. */
export const drawn = (page) => page.waitForFunction(() => document.querySelector('#legend').childElementCount && !document.querySelector('#loading'));

/** Clicks a button once it has stopped moving. The locator retries if the legend is redrawn in between. */
export const press = (page, words) => page.locator(`::-p-xpath(//button[normalize-space()="${words}"])`).click();

/** Selects DITO, Globe, Smart, Speed or one of the two speed types. */
export const pick = (page, value) => page.evaluate((value) => document.querySelector(`#bar [value=${value}], #legend [value=${value}]`).click(), value);

/** Types into the search and returns the results once one has the expected name. */
export async function type(page, words, expected) {
  await page.evaluate(() => { document.querySelector('#search').value = ''; });
  await page.type('#search', words);
  await page.waitForFunction((name) => [...document.querySelectorAll('#found li b')].some((one) => one.textContent === name), {}, expected);
  return page.$$eval('#found li', (items) => items.map((item) => [...item.children].map((one) => one.textContent)));
}

/** Waits until the page and all data files it has loaded are cached, plus 1.5 seconds for the basemap. */
export async function hasCopies(page) {
  await page.waitForFunction(async () => (await Promise.all((await caches.keys()).map(async (name) => (await caches.open(name)).match(location.pathname)))).some(Boolean), { polling: 200 });
  await page.waitForFunction(async () => {
    const read = performance.getEntriesByType('resource').filter(({ name, responseStatus }) => name.startsWith(new URL('data/', document.baseURI).href) && responseStatus === 200);
    return (await Promise.all(read.map(({ name }) => caches.match(name)))).every(Boolean);
  }, { polling: 200 });
  await pause(1500);
}

export const text = (page, selector) => page.$eval(selector, (element) => element.innerText.replace(/\s+/g, ' ').trim());
export const hash = (page) => page.evaluate(() => location.hash);

/** Number of map pixels in this color of css/tokens.css, between the controls and the legend on a phone. */
export async function painted(page, name) {
  await page.waitForNetworkIdle();
  await pause(500);
  const picture = await page.screenshot({ encoding: 'base64' });
  return page.evaluate(async (picture, name) => {
    const image = await createImageBitmap(new Blob([Uint8Array.from(atob(picture), (letter) => letter.charCodeAt(0))]));
    const pen = new OffscreenCanvas(image.width, image.height).getContext('2d');
    pen.drawImage(image, 0, 0);
    const { data } = pen.getImageData(0, 130, image.width, image.height - 450);
    const wanted = getComputedStyle(document.documentElement).getPropertyValue(`--${name}`).trim().match(/\w\w/g).map((two) => parseInt(two, 16));
    let count = 0;
    for (let i = 0; i < data.length; i += 4) if (wanted.every((value, k) => Math.abs(value - data[i + k]) < 4)) count++;
    return count;
  }, picture, name);
}

/** Waits until an element contains this text. */
export const says = (page, selector, words) => page.waitForFunction((selector, words) => document.querySelector(selector)?.textContent.includes(words), {}, selector, words);

/** Waits until the panel shows a place, optionally with this name, and all of its data. Returns the sections as { title: text }. */
export async function place(page, name) {
  await page.waitForFunction((name) => {
    const panel = document.querySelector('#panel');
    const title = panel.querySelector('h2')?.textContent;
    const welcome = document.querySelector('#welcome');
    if (welcome && !welcome.open) return false; // covers the panel on phones
    return title && (!name || title === name) && panel.querySelector('.last') && !panel.querySelector('.waiting');
  }, {}, name);
  return page.$$eval('#panel section:has(h3)', (all) => Object.fromEntries(all.map((one) => [one.querySelector('h3').textContent, one.innerText.replace(/\s+/g, ' ').trim()])));
}
