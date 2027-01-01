// The introduction in Chrome: when it opens, every way out of it, and that it fits.
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { skip } from '../needs.js';
import { AT_ONCE, COMPUTER, PHONE, SAMBAG, drawn, hash, pause, pick, place, press, says, visit as anyVisit } from './visit.js';

const TITLE = 'How good is the signal in your barangay?';
const isOpen = (page) => page.evaluate(() => Boolean(document.querySelector('#welcome')?.open));
const atMap = (page) => page.waitForFunction(() => document.activeElement.className.includes('maplibregl-canvas'));
const visit = (run, options) => anyVisit(run, { closed: false, ...options });
const again = async (page) => { await page.reload({ waitUntil: 'domcontentloaded' }); await drawn(page); };

describe('the introduction', { skip, concurrency: AT_ONCE }, () => {
  test('it comes back until somebody closed it, and then never again', () => visit(async (page) => {
    await again(page);
    assert.equal(await isOpen(page), true);
    await press(page, 'Look around the map');
    assert.equal(await isOpen(page), false);
    await again(page);
    assert.equal(await isOpen(page), false);
    assert.equal(await page.evaluate(() => window.asked), 0);
  }));

  test('Escape closes it, also for good, and the keyboard goes on at the map', () => visit(async (page) => {
    await page.keyboard.press('Escape');
    await page.waitForSelector('#welcome', { hidden: true });
    await atMap(page);
    await again(page);
    assert.equal(await isOpen(page), false);
  }, COMPUTER));

  test('Escape before the map is there: the keyboard goes on at the map once it comes', () => visit(async (page) => {
    await page.waitForSelector('#welcome');
    await page.keyboard.press('Escape');
    await page.waitForSelector('#welcome', { hidden: true });
    page.release();
    await atMap(page);
  }, { ...COMPUTER, hold: /maplibre-gl\.mjs/ }));

  test('a tap on the map beside it closes it, and does not also open a place', () => visit(async (page) => {
    await page.touchscreen.tap(195, 200);
    await page.waitForSelector('#welcome', { hidden: true });
    await pause(300);
    assert.equal(await page.$eval('#panel', ({ hidden }) => hidden), true);
  }));

  test('the keyboard stays inside: title first, then the two ways on', () => visit(async (page) => {
    const at = () => page.evaluate(() => document.activeElement.textContent.trim());
    assert.equal(await at(), TITLE);
    await page.keyboard.press('Tab');
    assert.equal(await at(), 'Use my location');
    await page.keyboard.press('Tab');
    assert.equal(await at(), 'Look around the map');
    for (let i = 0; i < 6; i++) {
      await page.keyboard.press('Tab');
      assert.equal(await page.evaluate(() => document.activeElement === document.body || document.querySelector('#welcome').contains(document.activeElement)), true);
    }
  }, COMPUTER));

  test('a screen reader hears the name of the dialog, all texts and the two buttons, and nothing behind it', () => visit(async (page) => {
    const tree = await page.accessibility.snapshot({ interestingOnly: false });
    const all = [];
    (function walk(node) { all.push(node); (node.children ?? []).forEach(walk); })(tree);
    assert.equal(all.find(({ role }) => role === 'dialog')?.name, TITLE);
    assert.deepEqual(all.filter(({ role }) => role === 'button').map(({ name }) => name), ['Use my location', 'Look around the map']);
    const words = all.filter(({ role }) => role === 'StaticText').map(({ name }) => name).join(' ');
    for (const part of ['Mobile Signal Map', 'Philippines', 'DITO, Globe, Smart', 'Estimated 4G signal. Darker is better.', 'All networks together, 4G and 5G.', 'TM, GOMO: tap Globe. TNT: tap Smart.', 'We do not know. There may be signal.', 'Tap a place for 5G and home internet.']) assert.ok(words.includes(part), part);
  }));

  test('without permission it says what to do instead', () => visit(async (page) => {
    await press(page, 'Use my location');
    await says(page, '#message', 'Search a place');
  }, { allow: false }));

  test('where location is switched off in the browser it says the same', () => visit(async (page) => {
    await press(page, 'Use my location');
    await says(page, '#message', 'Search a place');
  }, { before: () => Object.defineProperty(navigator, 'geolocation', { value: undefined }) }));

  test('"About this map" brings it back, and the map stays where it was', () => visit(async (page) => {
    await press(page, 'Look around the map');
    await pause(1000); // the country moves into the free room
    await pick(page, 'globe');
    const before = await hash(page);
    await press(page, 'About this map');
    await press(page, 'Show the introduction');
    assert.equal(await isOpen(page), true);
    await press(page, 'Look around the map');
    await pause(1000);
    assert.equal(await isOpen(page), false);
    assert.equal(await hash(page), before);
  }));

  test('where the browser keeps nothing it does not open by itself, but About still has it', () => visit(async (page) => {
    assert.equal(await isOpen(page), false);
    await press(page, 'About this map');
    await press(page, 'Show the introduction');
    assert.equal(await isOpen(page), true);
  }, { storage: false }));

  test('it fits every screen, also a small phone and one on its side', () => visit(async (page) => {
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
      if (height > 568) assert.equal(high, false, `${width} x ${height}`); // no line is cut
      for (const one of [box, ...ways]) assert.ok(one.left >= 0 && one.top >= 0 && one.right <= width && one.bottom <= height + 1, `${width} x ${height}: ${JSON.stringify(one)}`);
    }
  }));

  test('over a shared place the first Escape closes the introduction, and only the second one the place', () => visit(async (page) => {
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
