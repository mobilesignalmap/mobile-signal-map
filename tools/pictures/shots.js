// node tools/pictures/shots.js [part of a name]   Pictures of the map on a phone and a computer, and a few on other screens: the main ones in build/shots/, the
// others in build/shots/more/, and the map abroad in build/shots/world/. They show Ookla's speeds and the streets of OpenStreetMap, so whoever publishes one has to write the credits of both under it.
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { buildSite, serveSite } from '../site.js';
import { open } from './browser.js';

const SHOTS = join(import.meta.dirname, '../../build/shots');
const SAMBAG = '&place=10.30086,123.89176';
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const click = (words) => (page) => page.locator(`::-p-xpath(//button[normalize-space()="${words}"])`).click();
const type = (words) => async (page) => { await page.type('#search', words, { delay: 40 }); await page.waitForSelector('#found li:not(.mine)'); await pause(1200); };
const search = (words) => async (page) => { await type(words)(page); await page.keyboard.press('Enter'); };
/** Scrolls the open place to one of its sections. */
const to = (title) => (page) => page.evaluate((title) => {
  const panel = document.querySelector('#panel');
  const section = [...panel.querySelectorAll('section')].find((one) => one.querySelector('h3')?.textContent === title);
  const strip = getComputedStyle(panel, '::before'); // on a computer it lies under the search field
  panel.scrollTop += section.getBoundingClientRect().top - panel.getBoundingClientRect().top - (strip.display === 'none' ? 16 : parseFloat(strip.height));
}, title);
const open5g = async (page) => { await to('5G')(page); await page.$$eval('.fiveg summary', (all) => all.forEach((one) => one.click())); };
const JOBS = [
  ['first-visit', { fresh: true }],
  ['sambag-i', { hash: `network=speed${SAMBAG}` }],
  ['iloilo-city', { hash: 'network=smart', act: search('Iloilo City') }],
  ['grey-place', { hash: 'network=globe&place=17.05,122.05' }],
  ['home-speed', { hash: 'network=home' }],
  ['search-tnt', { act: type('tnt') }],
  ['about', { act: click('About this map') }],
  ['more/first-visit-link', { fresh: true, hash: `network=speed${SAMBAG}` }],
  ['more/speed', {}],
  ['more/globe', { hash: 'network=globe' }],
  ['more/dito', { hash: 'network=dito' }],
  ['more/dots', { hash: 'network=smart&map=10.5/16.45/120.75' }],
  ['more/5g', { hash: `network=globe${SAMBAG}`, act: to('5G') }],
  ['more/5g-open', { hash: `network=globe${SAMBAG}`, act: open5g }],
  ['more/5g-list', { hash: 'network=dito&place=13.78302,121.06819', act: to('5G') }],
  ['more/home', { hash: `network=home${SAMBAG}`, act: to('Measured speed at home and on other Wi-Fi') }],
  ['more/works-here', { hash: 'network=globe&place=20.4487,121.9702' }],
  ['more/tnt', { act: search('tnt') }],
  ['more/converge', { act: search('converge') }],
  ['more/bgc', { act: search('bgc') }],
  ['more/loading', { hold: /tiles|openfreemap/ }],
  ['more/no-data', { fail: /\/data\// }],
  ['more/method', { path: 'method.html' }],
  ['more/privacy', { path: 'privacy.html' }],
  // Abroad: the time zone of the browser says where the map begins.
  ...[['berlin', 'Europe/Berlin'], ['nairobi', 'Africa/Nairobi'], ['lima', 'America/Lima'], ['texas', 'America/Chicago'], ['tokyo', 'Asia/Tokyo'], ['dubai', 'Asia/Dubai'], ['nowhere', 'Etc/UTC']].map(([name, zone]) => [`world/first-visit-${name}`, { fresh: true, zone }]),
  ...[['kreuzberg', 'network=speed&place=52.499,13.418'], ['basel', 'network=swisscom&place=47.558,7.588'], ['kitui', 'network=speed&place=-1.37,38.02'], ['mertzon', 'network=speed&place=31.27,-100.82'], ['taipei', 'network=speed&place=25.0478,121.5319'], ['austin', 'network=speed&place=30.2672,-97.7431'], ['kyiv', 'network=speed&place=50.45,30.53'], ['moscow', 'network=speed&place=55.75,37.62'],
    ['ramallah', 'network=speed&place=31.904,35.205'], ['khartoum', 'network=speed&place=15.56,32.54'], ['simferopol', 'network=speed&place=44.948,34.104'], ['sea', 'network=speed&place=36,-40'], ['telekom', 'network=telekom&map=10/52.5/13.4'], ['far', 'network=speed&map=2/25/10']].map(([name, hash]) => [`world/${name}`, { hash, zone: 'Europe/Berlin' }]),
  ['world/search', { act: type('san antonio'), zone: 'Europe/Berlin' }],
  ['world/about', { act: click('About this map'), zone: 'Europe/Berlin' }],
  // As it is with a server that takes reports.
  ['more/report', { path: 'report.html', hash: 'place=0730600064', reports: true }],
  ['more/reports-place', { hash: `network=globe${SAMBAG}`, reports: true }],
  // Low screens: a phone on its side, and a computer at 200%.
  ['more/first-visit', { fresh: true, sizes: ['low', 'lower', 'small'] }],
  ['more/country', { hash: 'network=home', sizes: ['low', 'lower', 'small', 'tablet'] }],
  ['more/place', { hash: `network=home${SAMBAG}`, sizes: ['low', 'lower', 'small', 'tablet'] }],
  ['world/first-visit', { fresh: true, zone: 'Europe/Berlin', sizes: ['low', 'small', 'tablet', 'large'] }],
  ['world/place', { hash: 'network=speed&place=47.558,7.588', zone: 'Europe/Berlin', sizes: ['low', 'lower', 'small', 'tablet', 'large'] }],
];
const SIZES = [['phone', 390, 844], ['computer', 1440, 900], ['small', 360, 640], ['tablet', 768, 1024], ['low', 844, 390], ['lower', 640, 360], ['large', 2240, 1260]];

const only = process.argv[2] ?? '';
for (const folder of ['more', 'world']) mkdirSync(join(SHOTS, folder), { recursive: true });
const { server } = await serveSite({ dir: buildSite({ out: join(SHOTS, 'site'), withData: false }), port: 0 });
const site = `http://127.0.0.1:${server.address().port}/`;
await Promise.all(SIZES.map(async ([size, width, height]) => {
  const phone = width < 700;
  const browser = await open();
  for (const [name, { fresh, path = '', hash = '', act, hold, fail, reports, zone = 'Asia/Manila' }] of JOBS.filter(([name, { sizes = ['phone', 'computer'] }]) => name.includes(only) && sizes.includes(size))) {
    const context = await browser.createBrowserContext();
    const page = await context.newPage();
    const wrong = [];
    page.on('pageerror', (error) => wrong.push(error.message));
    page.on('console', (message) => ['error', 'warn'].includes(message.type()) && !/ReadPixels|GPU stall/.test(message.text()) && wrong.push(message.text().slice(0, 200)));
    await page.setViewport({ width, height, deviceScaleFactor: phone ? 2 : 1, isMobile: phone, hasTouch: phone });
    await page.emulateTimezone(zone);
    if (!fresh) await page.evaluateOnNewDocument(() => localStorage.setItem('mobile-signal-map-welcome', 'closed'));
    if (hold || fail || reports) {
      await page.setRequestInterception(true);
      page.on('request', (request) => {
        const url = request.url();
        if (fail?.test(url)) request.abort();
        else if (reports && url.endsWith('config.json')) request.respond({ contentType: 'application/json', body: JSON.stringify({ server: site, operator: { name: 'Nobody (only a picture)', email: 'test@example.org' } }) });
        else if (!hold?.test(url)) request.continue();
      });
    }
    await page.goto(`${site}${path}#${hash}`, { waitUntil: hold ? 'domcontentloaded' : 'networkidle0', timeout: 60_000 }).catch((error) => wrong.push(error.message));
    await pause(3000);
    if (act) { await act(page); await page.waitForNetworkIdle({ idleTime: 1000, timeout: 30_000 }).catch(() => {}); await pause(1500); }
    await page.screenshot({ path: join(SHOTS, `${name}-${size}.png`) });
    console.log(name, size, wrong.join(' | ') || 'ok');
    await context.close();
  }
  await browser.close();
}));
server.close();
server.closeAllConnections();
