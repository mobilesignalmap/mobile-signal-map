// Browser tests for the welcome dialog: when it opens, how it closes, and its layout.
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { skip } from '../needs.js';
import { AT_ONCE, COMPUTER, PHONE, SAMBAG, drawn, hash, pause, pick, place, press, says, visit as anyVisit } from './visit.js';

const TITLE = 'Check the signal in your barangay';
const isOpen = (page) => page.evaluate(() => Boolean(document.querySelector('#welcome')?.open));
const atMap = (page) => page.waitForFunction(() => document.activeElement.className.includes('maplibregl-canvas'));
const visit = (run, options) => anyVisit(run, { closed: false, ...options });
const again = async (page) => { await page.reload({ waitUntil: 'domcontentloaded' }); await drawn(page); };

describe('welcome dialog', { skip, concurrency: AT_ONCE }, () => {
  test('opens on every visit until it is closed once', () => visit(async (page) => {
    await again(page);
    assert.equal(await isOpen(page), true);
    await press(page, 'Explore the map');
    assert.equal(await isOpen(page), false);
    await again(page);
    assert.equal(await isOpen(page), false);
    assert.equal(await page.evaluate(() => window.asked), 0);
  }));

  test('Escape closes it for good and moves focus to the map', () => visit(async (page) => {
    await page.keyboard.press('Escape');
    await page.waitForSelector('#welcome', { hidden: true });
    await atMap(page);
    await again(page);
    assert.equal(await isOpen(page), false);
  }, COMPUTER));

  test('Escape before the map has loaded moves focus to the map later', () => visit(async (page) => {
    await page.waitForSelector('#welcome');
    await page.keyboard.press('Escape');
    await page.waitForSelector('#welcome', { hidden: true });
    page.release();
    await atMap(page);
  }, { ...COMPUTER, hold: /maplibre-gl\.mjs/ }));

  test('tapping the map next to it closes it without opening a place', () => visit(async (page) => {
    await page.touchscreen.tap(195, 200);
    await page.waitForSelector('#welcome', { hidden: true });
    await pause(300);
    assert.equal(await page.$eval('#panel', ({ hidden }) => hidden), true);
  }));

  test('keyboard focus starts at the title and stays inside the dialog', () => visit(async (page) => {
    const at = () => page.evaluate(() => document.activeElement.textContent.trim());
    assert.equal(await at(), TITLE);
    await page.keyboard.press('Tab');
    assert.equal(await at(), 'Use my location');
    await page.keyboard.press('Tab');
    assert.equal(await at(), 'Explore the map');
    for (let i = 0; i < 6; i++) {
      await page.keyboard.press('Tab');
      assert.equal(await page.evaluate(() => document.activeElement === document.body || document.querySelector('#welcome').contains(document.activeElement)), true);
    }
  }, COMPUTER));

  test('screen readers get the title, texts and two buttons, and nothing behind the dialog', () => visit(async (page) => {
    const tree = await page.accessibility.snapshot({ interestingOnly: false });
    const all = [];
    (function walk(node) { all.push(node); (node.children ?? []).forEach(walk); })(tree);
    assert.equal(all.find(({ role }) => role === 'dialog')?.name, TITLE);
    assert.deepEqual(all.filter(({ role }) => role === 'button').map(({ name }) => name), ['Use my location', 'Explore the map']);
    const words = all.filter(({ role }) => role === 'StaticText').map(({ name }) => name).join(' ');
    for (const part of ['Mobile Signal Map', 'Philippines', 'DITO, Globe, Smart', 'Estimated 4G signal. Darker is better.', 'All networks combined, 4G and 5G.', 'TM and GOMO: Globe. TNT: Smart.', 'Gray: not enough data', 'You may still get a signal.', 'Tap a place for 5G and home internet.']) assert.ok(words.includes(part), part);
  }));

  test('without location permission, suggests the search', () => visit(async (page) => {
    await press(page, 'Use my location');
    await says(page, '#message', 'Search for a place');
  }, { allow: false }));

  test('without geolocation support, suggests the search', () => visit(async (page) => {
    await press(page, 'Use my location');
    await says(page, '#message', 'Search for a place');
  }, { before: () => Object.defineProperty(navigator, 'geolocation', { value: undefined }) }));

  test('can be reopened from "About this map" without moving the map', () => visit(async (page) => {
    await press(page, 'Explore the map');
    await pause(1000); // the map moves into the free space
    await pick(page, 'globe');
    const before = await hash(page);
    await press(page, 'About this map');
    await press(page, 'Show the introduction');
    assert.equal(await isOpen(page), true);
    await press(page, 'Explore the map');
    await pause(1000);
    assert.equal(await isOpen(page), false);
    assert.equal(await hash(page), before);
  }));

  test('without local storage, it only opens from About', () => visit(async (page) => {
    assert.equal(await isOpen(page), false);
    await press(page, 'About this map');
    await press(page, 'Show the introduction');
    assert.equal(await isOpen(page), true);
  }, { storage: false }));

  test('fits on all screens, including small phones in landscape', () => visit(async (page) => {
    for (const [width, height] of [[320, 568], [360, 640], [PHONE.width, PHONE.height], [844, 390], [640, 360], [1024, 768]]) {
      await page.setViewport({ width, height });
      await pause(300);
      const { box, ways, wide, high } = await page.evaluate(() => {
        const dialog = document.querySelector('#welcome');
        const high = dialog.scrollHeight > dialog.clientHeight + 1;
        dialog.scrollTop = dialog.scrollHeight;
        const round = (element) => { const { left, top, right, bottom } = element.getBoundingClientRect(); return { left, top, right, bottom }; };
        return { box: round(dialog), ways: [...dialog.querySelectorAll('.ways button')].map(round), wide: dialog.scrollWidth > dialog.clientWidth, high };
      });
      assert.equal(wide, false, `${width}`);
      if (height > 568) assert.equal(high, false, `${width} x ${height}`); // no scrolling needed
      for (const one of [box, ...ways]) assert.ok(one.left >= 0 && one.top >= 0 && one.right <= width && one.bottom <= height + 1, `${width} x ${height}: ${JSON.stringify(one)}`);
    }
  }));

  test('over a shared place, the first Escape closes the dialog and the second one the place', () => visit(async (page) => {
    await drawn(page);
    await page.waitForSelector('#welcome[open]');
    await page.keyboard.press('Escape');
    await place(page, 'Sambag I');
    await pause(300);
    assert.equal(await page.$eval('#panel', ({ hidden }) => hidden), false);
    assert.match(await hash(page), /town=|barangay=|place=/);
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => document.querySelector('#panel').hidden);
  }, { ...COMPUTER, closed: false, hash: `#network=globe${SAMBAG}` }));
});
