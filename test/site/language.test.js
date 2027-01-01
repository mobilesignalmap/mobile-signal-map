// English for everybody, the parts of the page that come with reports, and what the pages load from elsewhere.
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { skip } from '../needs.js';
import { at } from './abroad.js';
import { PARTS } from './parts.js';
import { PLACES } from './small-world.js';
import { AT_ONCE, COMPUTER, SAMBAG, en, pause, pick, place, press, says, text, type, visit } from './visit.js';

// Made-up results for Cebu City, as tools/pretend.js marks them.
const answer = (label, n, more) => ({ label, sure: 'likely', outage: false, n, people: 2, last: '2026-12', inside: null, outside: null, powercut: null, showed5g: null, ...more });
const RESULTS = { week: 2974, pretend: true, areas: { 'ph:0730600064': { globe: answer('good', [1, 0, 0, 14], { showed5g: true, powercut: [5, 1] }), smart: answer('mixed', [4, 0, 2, 6]) } } };
const reported = { reports: true, swap: { 'results/0730600000.json': JSON.stringify(RESULTS) } };

describe('the language of the page, and reports on the map', { skip, concurrency: AT_ONCE }, () => {
  test('a browser that speaks another language: words, numbers, dates and the names of countries are English', async () => {
    const asked = [];
    await Promise.all([
      visit(async (page) => {
        assert.equal(await page.evaluate(() => (2587.5).toLocaleString()), '٢٬٥٨٧٫٥'); // that is how this browser writes by itself
        await says(page, '#welcome h2', 'Mobile signal in Sambag I');
        assert.deepEqual([await page.evaluate(() => document.documentElement.lang), await page.title()], ['en', en.map.title]);
        await press(page, 'Show Sambag I');
        const said = await place(page, 'Sambag I');
        assert.deepEqual(Object.keys(said), PARTS);
        assert.match(said[en.map.speed.title.mobile], /110 Mbps .* 974 tests in and around Sambag I, all networks, July to September 2026\./);
        await press(page, en.map.aboutLink);
        await says(page, '#panel h2', en.about.title);
        assert.match(await text(page, '#panel'), /using Mozilla Location Service data up to March 2024/);
      }, { ...COMPUTER, locale: 'ar-EG', closed: false, hash: `#network=globe${SAMBAG}`, asked }),
      visit(async (page) => {
        await place(page, 'Berlin');
        assert.match(await text(page, '#panel'), /^Berlin Germany .*O2 \(March 2025\) and Telekom \(November 2026\)/);
        assert.match(await text(page, '#panel'), /130 tests in the marked area, 1\.5 km wide/);
      }, { small: true, locale: 'ar-EG', hash: `#network=speed&${at(PLACES.berlin)}`, asked }),
      visit(async (page) => {
        await page.waitForSelector('.countries');
        const names = await page.$$eval('.countries span', (all) => all.map((one) => one.textContent));
        assert.ok(names.includes('Germany') && names.join() === names.toSorted().join(), names.join());
      }, { path: 'method.html', locale: 'ar-EG', asked }),
    ]);
    const words = asked.map((url) => new URL(url).pathname).filter((path) => path.includes('i18n'));
    assert.deepEqual([...new Set(words)].sort(), ['about', 'map', 'method', 'world'].map((part) => `/i18n/${part}.json`));
  });

  test('a link to a place without a name of its own: the introduction asks about the signal there', () => visit(async (page) => {
    await place(page, en.map.sea);
    assert.equal(await page.$eval('#panel .heading p', (one) => one.textContent), 'Nearest town: Balabac, Palawan, 53 km');
    assert.equal(await text(page, '#welcome h2'), en.map.welcome.titleThere);
  }, { closed: false, hash: '#place=8.27,118.0', streets: true })); // the streets have the water

  test('without the words the map page says that it did not load', () => visit(async (page) => {
    await page.waitForSelector('#no-words', { visible: true });
    assert.equal(await text(page, '#loading'), 'This page didn’t load. Check your connection and reload it.');
  }, { fail: /i18n/, map: false }));

  // Reports

  test('without a server nobody hears about reports: no link, no answers, and nobody asks for them', async () => {
    const asked = [];
    await visit(async (page) => {
      assert.deepEqual(Object.keys(await place(page, 'Sambag I')), PARTS);
      await press(page, en.map.aboutLink);
      await says(page, '#panel', en.about.credits);
      assert.deepEqual(await page.$$eval('a[href*="report"]', (all) => all.length), 0);
      assert.doesNotMatch(await text(page, 'body'), /\breport(s|ed)?\b/i);
      assert.deepEqual(asked.filter((url) => /results|answer|report/.test(url)), []);
    }, { hash: `#network=globe${SAMBAG}`, asked });
  });

  test('with a server: what was reported stands first, marked as made up, with a mark for a level and none for a mixture', () => visit(async (page) => {
    const { map, answers, common } = en;
    await says(page, '.reported', answers.pretend);
    assert.deepEqual(Object.keys(await place(page, 'Sambag I')), [map.reports.title, ...PARTS]);
    assert.deepEqual(await page.$$eval('.reported > table > tbody > tr', (rows) => rows.map((row) => [row.firstChild.textContent, row.children[2].firstChild.textContent, row.querySelectorAll('svg').length])),
      [['DITO', answers.labels.few.big, 0], ['Globe', answers.labels.good.big, 1], ['Smart', answers.labels.mixed.big, 0]]);
    assert.equal(await page.$eval('.reported', (one) => one.compareDocumentPosition(document.querySelector('.strength')) & Node.DOCUMENT_POSITION_FOLLOWING), 4);
    assert.equal(await page.$eval('.heading a', (link) => link.getAttribute('href')), 'report.html#place=0730600064');
    await press(page, map.aboutLink);
    await says(page, '#panel', answers.about.title);
    assert.deepEqual(await page.$$eval('#panel a.button', (all) => all.map((one) => [one.textContent, one.getAttribute('href')])), [[common.links.report, 'report.html'], [common.links.mine, 'report.html#mine']]);
  }, { hash: `#network=globe${SAMBAG}`, ...reported }));

  test('a place without reports has the way to the form and no empty part, and reports that did not load are not "no reports"', async () => {
    await Promise.all([
      visit(async (page) => {
        assert.deepEqual(Object.keys(await place(page, 'Alangilan')), PARTS);
        assert.ok(await page.$('.heading .report'));
      }, { hash: '#network=globe&place=13.78302,121.06819', reports: true }),
      visit(async (page) => {
        await says(page, '#panel', en.map.reports.failed);
      }, { hash: '#network=globe&place=13.78302,121.06819', reports: true, fail: /results\// }),
    ]);
  });

  test('a link with the code of a barangay opens that barangay', () => visit(async (page) => {
    await place(page, 'Sambag I');
    assert.match(await text(page, '.heading'), /^Sambag I Barangay in Cebu City, Cebu/);
  }, { hash: '#barangay=0730600064' }));

  // Other hosts

  test('nothing comes from another host than the street map, on every page, with and without reports', async () => {
    const asked = [];
    const everything = async (page) => {
      await place(page, 'Sambag I');
      for (const one of ['dito', 'speed', 'home']) await pick(page, one);
      await type(page, 'converge', 'Converge');
      await page.keyboard.press('Enter');
      await says(page, '#panel h2', 'Converge');
      await page.click('#panel .heading button');
      await press(page, en.map.aboutLink);
      await says(page, '#panel h2', en.about.title);
      await pause(3000); // the copies for later
    };
    await Promise.all([
      ...[false, true].map((reports) => visit(everything, { ...COMPUTER, hash: `#network=globe${SAMBAG}`, reports, asked, streets: true })),
      ...['report.html', 'report.html#mine', 'privacy.html', 'method.html'].flatMap((path) => [false, true].map((reports) => visit(async (page) => { await page.waitForSelector('h1'); await pause(2500); }, { path, reports, asked }))),
    ]);
    const hosts = new Set(asked.filter((url) => /^https?:/.test(url)).map((url) => new URL(url).hostname));
    assert.deepEqual([...hosts].sort(), ['127.0.0.1', 'tiles.openfreemap.org']);
    assert.ok(asked.length > 300, `${asked.length}`);
  });
});
