// The small pages beside the map in Chrome: the report form, "My reports", privacy, and how the map is made.
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, test } from 'node:test';
import { serve } from '../../server/node.js';
import { skip } from '../needs.js';
import { AT_ONCE, COMPUTER, OPERATOR, PHONE, en, press, says, text, visit } from './visit.js';
import { answer, website } from './website.js';

const SMALL = { width: 320, height: 568 };
const SAMBAG = 'report.html#place=0730600064';
const PAGES = [ // title in the page, address, whether we take reports, and the title of the window
  [en.report.form.title, SAMBAG, true, 'Report your signal: Mobile Signal Map Philippines'], // reports are only for the Philippines
  [en.report.mine.title, 'report.html#mine', true, 'My reports: Mobile Signal Map Philippines'],
  [en.report.form.closed, 'report.html', false, 'Report your signal: Mobile Signal Map Philippines'],
  [en.privacy.heading, 'privacy.html', true, 'Privacy: Mobile Signal Map'],
  [en.method.heading, 'method.html', false, 'How this map is made: Mobile Signal Map'],
];

describe('the small pages', { skip, concurrency: AT_ONCE }, () => {
  for (const [title, path, reports, name] of PAGES) {
    test(`"${title}": all words are there, every link leads somewhere, and nothing is wider than the screen`, () => visit(async (page) => {
      await says(page, 'h1', title);
      assert.deepEqual([await page.title(), await page.evaluate(() => document.documentElement.lang)], [name, 'en']);
      assert.equal((await page.$$('h1')).length, 1);
      const all = await text(page, 'body');
      assert.doesNotMatch(all, /undefined|null|\{|\]\(|\*\*/);
      for (const size of [SMALL, PHONE, COMPUTER]) {
        await page.setViewport(size);
        assert.deepEqual(await page.$$eval('body *', (parts) => parts.filter((one) => one.getBoundingClientRect().right > innerWidth + 0.5 && !one.closest('.table')).map((one) => one.outerHTML.slice(0, 80))), [], `${size.width}`);
      }
      await page.setViewport(PHONE);
      const small = await page.$$eval('header a, nav a, footer a, form button, .option', (parts) => parts.filter((one) => one.offsetParent && one.getBoundingClientRect().height < 40).map((one) => one.textContent));
      assert.deepEqual(small, [], 'too small for a finger');
      const answers = await page.$$eval('a', (links) => Promise.all(links.filter(({ href }) => href.startsWith(location.origin)).map(async ({ href }) => [href, (await fetch(href)).status])));
      assert.deepEqual(answers.filter(([, status]) => status !== 200), []);
    }, { path, reports }));
  }

  test('no table of the method page is cut on a small phone: nothing would tell that there is more', () => visit(async (page) => {
    await page.waitForSelector('.table');
    for (const width of [320, 340, 360, 375, 390]) {
      await page.setViewport({ width, height: 740 });
      assert.deepEqual(await page.$$eval('.table', (all) => all.map((one) => one.scrollWidth - one.clientWidth)), [0, 0, 0, 0], `${width}`);
    }
  }, { path: 'method.html' }));

  test('the form stays filled in while somebody looks at "My reports", and "Map" leads to the place of the report', () => visit(async (page) => {
    await answer(page, 'brand', 'TNT');
    await page.click('.tabs a:last-child');
    await says(page, 'h1', en.report.mine.title);
    await page.click('.tabs a:first-child');
    await says(page, 'h1', en.report.form.title);
    assert.equal(await text(page, '.option:has([name=brand]:checked)'), 'TNT');
    assert.match(await text(page, '.chosen'), /^Sambag I/);
    assert.match(await page.$eval('#to-map', ({ href }) => href), /#barangay=0730600064$/);
  }, { path: SAMBAG, reports: true }));

  test('privacy: who is responsible when reports are open, and that nobody is when they are not', async () => {
    await Promise.all([
      visit(async (page) => {
        await says(page, 'main', `${OPERATOR.name}, ${OPERATOR.email}.`);
        assert.match(await text(page, 'main'), /Example Hosting \(Singapore\)\.$/);
        assert.equal(await page.$('.note'), null);
      }, { path: 'privacy.html', reports: true }),
      visit(async (page) => {
        await says(page, '.note', 'We do not take reports yet.');
        assert.match(await text(page, 'main'), /Nobody is named yet, so we do not take reports yet\.$/);
        assert.match(await text(page, 'main'), /That computer belongs to GitHub, which stores the internet addresses of visitors for security\./);
        assert.match(await text(page, 'main'), /shows you on the map, and forgets it when you close the page\. The exact position is never sent\./); // see findMe() in app.js
        assert.equal(await page.$('a[href*="report"]'), null);
      }, { path: 'privacy.html' }),
    ]);
  });

  test('a whole report with nothing but the keyboard', () => visit(async (page) => {
    const at = (what) => page.evaluate((what) => document.activeElement.matches(what), what);
    /** Tab, until the keyboard is at this thing. */
    const go = async (what) => { for (let i = 0; !await at(what); i++) { assert.ok(i < 40, what); await page.keyboard.press('Tab'); } };
    await page.waitForSelector('form');
    await go('#search');
    await page.keyboard.type('sambag i');
    await page.waitForSelector('.result');
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Enter');
    assert.equal(await at('.chosen'), true);
    await go('[name=brand]');
    await page.keyboard.press('Space');
    await go('[name=level]');
    for (const key of ['Space', 'ArrowDown', 'ArrowDown']) await page.keyboard.press(key);
    await go('[type=submit]');
    await page.keyboard.press('Enter');
    assert.equal(await at('[type=checkbox]'), true); // it has been forgotten, and the page goes there and says why
    assert.equal(await page.evaluate(() => document.getElementById(document.activeElement.getAttribute('aria-describedby')).textContent), en.report.form.missingConsent);
    await page.keyboard.press('Space');
    await go('[type=submit]');
    await page.keyboard.press('Enter');
    await says(page, 'h1', 'Thank you');
    assert.equal(await at('h1'), true);
    await says(page, '.note', 'Your report for Sambag I, Cebu City, Cebu is saved.');
  }, { ...COMPUTER, path: 'report.html', reports: true }));

  test('a screen reader hears every question as the name of its group, and every answer', () => visit(async (page) => {
    await page.waitForSelector('form');
    const all = [];
    (function walk(node) { all.push(node); (node.children ?? []).forEach(walk); })(await page.accessibility.snapshot({ interestingOnly: false }));
    const names = (role) => all.filter((node) => node.role === role).map(({ name }) => name);
    const { place, brand, level, inside, power, levels, consent, send } = en.report.form;
    assert.deepEqual(names('group').filter(Boolean), [place, brand, level, inside, power]);
    for (const one of levels) assert.ok(names('radio').includes(one), one);
    assert.deepEqual([names('checkbox'), names('button').includes(send)], [[consent], true]);
    assert.ok(names('navigation').includes('Reports'));
  }, { path: SAMBAG, reports: true }));

  test('a page whose words or settings do not arrive says so', async () => {
    await Promise.all([/i18n/, /config\.json/].map((fail) => visit(async (page) => {
      await page.waitForSelector('#no-words', { visible: true });
      assert.equal(await text(page, '#no-words'), 'This page did not load. Check your internet and load it again.');
    }, { path: 'method.html', fail })));
  });

  test('a report in the real server: what it stores, and that it is gone after "Delete"', async () => {
    const folder = mkdtempSync(join(tmpdir(), 'mobile-signal-map-'));
    const DB = join(folder, 'votes.sqlite');
    let server;
    const rows = () => { const db = new DatabaseSync(DB); const all = db.prepare('SELECT area, network, kind, level, inside, powercut FROM votes ORDER BY area').all().map((row) => ({ ...row })); db.close(); return all; };
    try {
      await website(async ({ page, show }) => {
        await show(SAMBAG);
        for (const [name, words] of [['brand', 'GOMO'], ['level', 'Internet works well'], ['inside', 'Outside'], ['powercut', 'It stays']]) await answer(page, name, words);
        await page.click('[type=checkbox]');
        await press(page, 'Send the report');
        await says(page, '.note', 'is saved');
        assert.deepEqual(rows(), ['ph:0730600000', 'ph:0730600064'].map((area) => ({ area, network: 'globe', kind: 'person', level: 3, inside: null, powercut: 1 })));
        await page.click('.tabs a:last-child');
        await says(page, '.mine', 'GOMO: Internet works well');
        await press(page, 'Delete');
        await press(page, 'Yes, delete');
        await says(page, 'main', 'Deleted here and on our server.');
        assert.deepEqual(rows(), []);
      }, { reports: async (address) => {
        server = await serve({ DB, PORT: '0', OPEN: 'yes', OPERATOR_NAME: OPERATOR.name, OPERATOR_EMAIL: OPERATOR.email, ORIGINS: address });
        return `http://127.0.0.1:${server.port}`;
      } });
    } finally {
      await server?.close();
      rmSync(folder, { recursive: true });
    }
  });
});
