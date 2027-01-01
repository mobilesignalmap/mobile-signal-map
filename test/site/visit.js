// A visitor in Chrome, for the tests that use the page.
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { availableParallelism, tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before } from 'node:test';
import { open } from '../../tools/pictures/browser.js';
import { buildSite, serveSite } from '../../tools/site.js';
import { EMPTY, noChrome, root } from '../needs.js';
import { writeSmallWorld } from './small-world.js';

export const ME = { latitude: 10.30198, longitude: 123.89412 }; // somewhere in Sambag I, a barangay of Cebu City, but not its middle
export const SAMBAG = '&place=10.30086,123.89176';
export const PHONE = { width: 390, height: 844 };
export const COMPUTER = { width: 1440, height: 900 };
export const OPERATOR = { name: 'Test', email: 'test@example.org' };
/** The most that a first visit may load from our own host until the colours are there, in the Philippines and in the world. Somebody on a slow line pays for every byte. */
export const MOST_BYTES = 600_000;
export const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** How many visitors a file of tests may have at once. Each draws a map, and several files run at the same time: with more visitors all of them only wait for the memory and the graphics chip. */
export const AT_ONCE = Math.min(3, Math.ceil(availableParallelism() / 2));
export const PATIENCE = 60_000; // such a computer may need that long, and nobody waits for it when all is well

/** Tries a check until it passes, for up to 10 seconds: after a change the page needs a moment, and a slow computer more than one. */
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
/** The website with the finished data, or with the made-up data of small-world.js. */
function siteOf(small) {
  if (!sites.has(small)) {
    const [out, data] = [join(temp, `site-${small}`), small ? join(temp, 'data') : undefined];
    if (small) writeSmallWorld(data);
    // The visitors here have no service worker. So nobody needs to know what is in the finished data, and to look at its 28,000 files takes a second in every file of tests.
    sites.set(small, serveSite({ dir: buildSite({ out, data: data ?? temp, withData: false, settings: EMPTY }), data, port: 0 }));
  }
  return sites.get(small);
}

/** A visitor of its own, who has never been here. Close it at the end. */
export const newVisitor = () => browser.createBrowserContext();

/**
 * run(page) with a visitor of its own, once the page has drawn its map. The page counts how often it asks for the location, and any error on it fails
 * the test. closed: the introduction was closed on an earlier visit. fail: files that do not arrive before page.repair(). hold: files that do not
 * answer before page.release(). swap: { part of an address: text } to answer with something else. asked: gets the address of every file. slow: the
 * location answers only when the test calls window.answer() in the page. before: runs in the page before its own scripts.
 * map: false when no map will come. moves: with the slow ways of the map to a place, which other tests need not wait for. path: another page than the map.
 * zone: the time zone of the browser. small: with made-up data in place of the finished ones. streets: true for a test that needs the streets, the water or the names under our
 * colours. They come from another host and are work for the browser, so the others go without them. locale: the language of the browser. reports: they are open, and the pretend server of tools/site.js takes them.
 */
export async function visit(run, { hash = '', width = PHONE.width, height = PHONE.height, storage = true, allow = true, me = ME, slow = false, before, closed = true, fail, hold, swap = {}, asked, path = '', map = !hold && !path, moves = false, zone = 'Asia/Manila', small = false, streets = false, locale, reports = false } = {}) {
  const context = await newVisitor();
  const page = await context.newPage();
  page.setDefaultTimeout(PATIENCE);
  const wrong = [];
  page.on('pageerror', (error) => wrong.push(error.message));
  page.on('console', (message) => /Content Security Policy/.test(message.text()) && wrong.push(message.text())); // the page may load only what it says it loads
  if (asked) page.on('request', (request) => asked.push(request.url()));
  await page.setBypassServiceWorker(true); // it has tests of its own, and it would bring files that a test here holds back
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

/** For swap: the page gives its map to the test as window.theMap. */
export const WITH_MAP = { 'js/app.js': `${readFileSync(join(root, 'site/js/app.js'))}\nObject.defineProperty(window, 'theMap', { get: () => map });` };

/** The words of all pages: en.map.close. */
export const en = JSON.parse(readFileSync(join(root, 'site/i18n/en.json')));

/** Somebody opens another link in the tab that is already here. */
export const follow = (page, hash) => page.evaluate((hash) => { location.hash = hash; }, hash);

/** Until the map has its colours. */
export const drawn = (page) => page.waitForFunction(() => document.querySelector('#legend').childElementCount && !document.querySelector('#loading'));

/** A click, once nothing slides any more. The key is drawn again when its data comes, so it may take a second try. */
export const press = (page, words) => page.locator(`::-p-xpath(//button[normalize-space()="${words}"])`).click();

/** A tap on DITO, Globe, Smart, Speed, or one of its halves. */
export const pick = (page, value) => page.evaluate((value) => document.querySelector(`#bar [value=${value}], #legend [value=${value}]`).click(), value);

/** Types into the search and gives the lines of the list once one of them has the expected name. */
export async function type(page, words, expected) {
  await page.evaluate(() => { document.querySelector('#search').value = ''; });
  await page.type('#search', words);
  await page.waitForFunction((name) => [...document.querySelectorAll('#found li b')].some((one) => one.textContent === name), {}, expected);
  return page.$$eval('#found li', (items) => items.map((item) => [...item.children].map((one) => one.textContent)));
}

/** Until the browser has a copy of the page and of every file of the data that it has read, however slow the computer is, and a moment more for the streets. */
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

/** How many pixels of the map, between the controls and the key of a phone, have this colour of css/tokens.css. */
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

/** Waits until an element says something. */
export const says = (page, selector, words) => page.waitForFunction((selector, words) => document.querySelector(selector)?.textContent.includes(words), {}, selector, words);

/** Waits until the panel has a place with this name, or any, and everything about it. Gives its sections: { title: words }. */
export async function place(page, name) {
  await page.waitForFunction((name) => {
    const panel = document.querySelector('#panel');
    const title = panel.querySelector('h2')?.textContent;
    const welcome = document.querySelector('#welcome');
    if (welcome && !welcome.open) return false; // on a phone it hides the panel until it is gone
    return title && (!name || title === name) && panel.querySelector('.last') && !panel.querySelector('.waiting');
  }, {}, name);
  return page.$$eval('#panel section:has(h3)', (all) => Object.fromEntries(all.map((one) => [one.querySelector('h3').textContent, one.innerText.replace(/\s+/g, ' ').trim()])));
}
