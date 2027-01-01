// Tests for the initial map view: it should show the visitor's country or region with its networks, on every screen size and after the window changes.
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { BOX } from '../../site/js/country.js';
import { noChrome, noWorld } from '../needs.js';
import { at, buttons, face, row, visit as visitAbroad } from './abroad.js';
import { PLACES, ZONES } from './small-world.js';
import { AT_ONCE, COMPUTER, PHONE, WITH_MAP, drawn, hash, pause, pick, place, press, says, soon, text, type } from './visit.js';

const MANILA = { zone: 'Asia/Manila' };
const OURS = ['DITO', 'Globe', 'Smart'];
const turned = ({ width, height }) => ({ width: height, height: width });
/** Resizes the window, like rotating a phone. */
const resize = async (page, size) => { await page.setViewport({ ...page.viewport(), ...size }); await pause(500); };
const look = (page) => press(page, 'Explore the map');
/** Records every map mode shown on the page. */
const before = () => {
  window.faces = [];
  new MutationObserver(() => { const now = document.querySelector('#face')?.textContent; if (now && now !== window.faces.at(-1)) window.faces.push(now); }).observe(document, { childList: true, subtree: true });
};
const visit = (run, options) => visitAbroad(run, { swap: WITH_MAP, before, ...options });
const reload = async (page) => { await page.reload({ waitUntil: 'domcontentloaded' }); await drawn(page); };
const faces = (page) => page.evaluate(() => window.faces);

/** Zoom and center of the map. */
const camera = (page) => page.evaluate(() => [window.theMap.getZoom(), ...window.theMap.getCenter().toArray()].map((one) => one.toFixed(4)).join('/'));

/** Visibility of a box: the share of its height in the free part of the map (0 to 1), whether its center is there, and the distance between the centers in pixels (`off`). */
const seen = (page, box) => page.evaluate(([[west, south], [east, north]]) => {
  const [bar, welcome, legend] = ['.networks', '#welcome', '#legend'].map((one) => document.querySelector(one)?.getBoundingClientRect());
  const isWide = (one) => one?.width > innerWidth - 60; // phone layout
  const [top, bottom] = [bar.bottom, isWide(welcome) ? welcome.top : isWide(legend) ? legend.top : innerHeight];
  const [first, last] = [[west, north], [east, south]].map((corner) => window.theMap.project(corner));
  const [x, y] = [(first.x + last.x) / 2, (first.y + last.y) / 2];
  return { share: Math.max(0, Math.min(last.y, bottom) - Math.max(first.y, top)) / (last.y - first.y), middle: x > 0 && x < innerWidth && y > top - 5 && y < bottom + 5, free: bottom - top, off: Math.abs(y - (top + bottom) / 2) };
}, box);
const inSight = (page, box, share, name = '') => soon(async () => {
  const now = await seen(page, box);
  assert.ok(now.share >= share && (now.middle || now.free < 0), `${name}: ${JSON.stringify(now)}`);
});

describe('first screen', { skip: noChrome, concurrency: AT_ONCE }, () => {
  // On most of these screens, the welcome dialog leaves too little room for the whole country. On the last one it just fits.
  for (const [width, height, share] of [[320, 568, 0], [360, 560, 0.4], [375, 553, 0.35], [360, 600, 0.7], [360, 740, 0.95], [360, 800, 0.99], [390, 844, 0.99]]) {
    test(`first visit in the Philippines at ${width} x ${height}, after a reload, without the introduction and after tapping the logo`, () => visit(async (page) => {
      const steps = { 'the introduction': [null, share], 'a reload': [() => reload(page), share], 'closed': [() => look(page), 0.99], 'another reload': [() => reload(page), 0.99], 'the name': [() => page.click('.brand'), 0.99] };
      for (const [name, [step, least]] of Object.entries(steps)) {
        await step?.();
        await row(page, ...OURS);
        await inSight(page, BOX, least, name);
        assert.deepEqual(await faces(page), ['Philippines'], name);
      }
    }, { ...MANILA, width, height, closed: false }));
  }

  test('first visit abroad on small phones shows the region with the networks of its center', () => Promise.all([[320, 568], [360, 740], [375, 553]].map(([width, height]) => visit(async (page) => {
    const [west, south, east, north] = ZONES['Europe/Berlin'];
    const box = [[west, south], [east, north]];
    for (const [step, least] of [[null, 0], [() => reload(page), 0], [() => look(page), 0.55], [() => reload(page), 0.55], [() => page.click('.brand'), 0.55]]) {
      await step?.();
      await soon(async () => { const all = await buttons(page); assert.ok(all.includes('Telekom') && !all.includes('Proximus'), `${width} x ${height}: ${all}`); }); // the center, not Basel in the south
      await inSight(page, box, least, `${width} x ${height}`);
    }
    assert.deepEqual(await faces(page), ['World']);
  }, { width, height, closed: false }))));

  test('with text at 200%, "My location" does not cover the country', () => visit(async (page) => {
    await page.waitForFunction(() => document.querySelector('.maplibregl-ctrl-attrib').textContent.includes('OpenStreetMap')); // at this size, the credits wrap to more than one line
    await page.click('.brand');
    await soon(async () => {
      const [south, top] = await page.evaluate(() => [window.theMap.project([121.8, 4.6]).y, document.querySelector('.locate').getBoundingClientRect().top]);
      assert.ok(south < top, `${south}, ${top}`);
    });
  }, { ...MANILA, width: 412, height: 892, streets: true, before: () => {
    const sheet = new CSSStyleSheet();
    sheet.replaceSync('html { -webkit-text-size-adjust: 200% !important; }');
    document.adoptedStyleSheets = [sheet];
  } }));

  test('the country moves into the free space when the welcome dialog grows', () => visit(async (page) => {
    await inSight(page, BOX, 0.99);
    await page.addStyleTag({ content: '#welcome li p { line-height: 2; }' });
    await soon(async () => { const { share, off } = await seen(page, BOX); assert.ok(share > 0.5 && off < 5, `${share} ${off}`); });
    await row(page, ...OURS);
  }, { ...MANILA, width: 360, height: 640, closed: false }));

  test('rotating the phone keeps the country and mode, with and without the welcome dialog', () => Promise.all([{ width: 360, height: 640 }, turned(PHONE), PHONE].map((size) => visit(async (page) => {
    for (const isClosed of [false, true]) {
      if (isClosed) await look(page);
      for (const one of [turned(size), size]) {
        await resize(page, one);
        await row(page, ...OURS);
        if (isClosed || one.height > one.width) await inSight(page, BOX, 0.99, `${one.width} x ${one.height}, ${isClosed}`); // in landscape, the dialog covers the country
      }
    }
    assert.deepEqual(await faces(page), ['Philippines']);
  }, { ...MANILA, ...size, closed: false }))));

  test('rotating the phone works during the animation back to the country', () => visit(async (page) => {
    await page.click('#search');
    await page.waitForSelector('#found li:nth-child(2)');
    await page.click('#found li:nth-child(2)');
    await face(page, 'World');
    await page.click('#away');
    await pause(300);
    await resize(page, turned(PHONE));
    await inSight(page, BOX, 0.99);
    await face(page, 'Philippines');
  }, { ...MANILA, moves: true }));

  test('resizing the window keeps the country in view, also with a panel open', () => visit(async (page) => {
    for (const size of [{ width: 1920, height: 1080 }, { width: 900, height: 600 }]) {
      await resize(page, size);
      await inSight(page, BOX, 0.99, `${size.width}`);
    }
    await press(page, 'About this map');
    await says(page, '#panel', 'Sources');
    await resize(page, COMPUTER);
    await page.click('#panel .heading button');
    await inSight(page, BOX, 0.99, 'after "About this map"');
    assert.deepEqual(await faces(page), ['Philippines']);
  }, { ...MANILA, width: 720, height: 500 }));

  test('a map the visitor has moved keeps its position and mode when the window or keyboard changes', () => Promise.all([
    visit(async (page) => { // at this zoom, a phone in portrait would show the world
      const before = await camera(page);
      await resize(page, PHONE);
      await resize(page, { width: 360, height: 640 });
      assert.deepEqual([await camera(page), await faces(page)], [before, ['Philippines']]);
      await row(page, ...OURS);
    }, { ...MANILA, path: 'ph.html', map: true, ...turned(PHONE), hash: '#network=speed&map=3.4/13/116' }),
    visit(async (page) => {
      await pick(page, 'home'); // has a higher legend, which must not move the map
      const before = await camera(page);
      await page.focus('#search');
      await resize(page, { width: PHONE.width, height: 420 });
      assert.equal(await camera(page), before);
      await resize(page, PHONE);
      assert.equal(await camera(page), before);
      await row(page, ...OURS);
    }, MANILA),
  ]));

  test('search results are centered correctly in browsers where the keyboard shrinks the page', () => Promise.all([['prague', 'Prague', 50.088, 14.4208], ['deutschland', 'Deutschland', 51, 12.5]].map(([typed, name, lat, lon]) => visit(async (page) => {
    const search = async () => {
      await type(page, typed, name);
      await page.keyboard.press('Enter');
      await (name === 'Prague' ? place(page, name) : says(page, '#message', 'Germany'));
      await pause(300);
    };
    await search();
    const without = await camera(page);
    await page.click(name === 'Prague' ? '#panel .heading button' : '#message button');
    await page.click('.brand');
    await pause(300);
    await page.focus('#search');
    await resize(page, { width: PHONE.width, height: 420 });
    await search();
    await resize(page, PHONE);
    await soon(async () => assert.equal(await camera(page), without));
    const [x, y] = await page.evaluate((at) => { const { x, y } = window.theMap.project(at); return [x, y]; }, [lon, lat]);
    assert.ok(x > 60 && x < 330 && y > 116 && y < 600, `${x}, ${y}`);
    if (name === 'Deutschland') assert.match(await text(page, '#message'), /^Germany/);
  }, PHONE))));

  test('rotating the phone keeps an open place in view, unless the visitor has moved away from it', () => visit(async (page) => {
    const pin = () => page.evaluate(({ lon, lat }) => { const { x, y } = window.theMap.project([lon, lat]); return [y, y - 30].map((y) => document.elementFromPoint(x, y)?.tagName).join(); }, PLACES.berlin); // the pin and the name above it
    await place(page, 'Berlin');
    await pause(500);
    for (const size of [turned(PHONE), PHONE, turned(PHONE)]) {
      await resize(page, size);
      await soon(async () => assert.equal(await pin(), 'CANVAS,CANVAS', `${size.width}`));
    }
    await page.focus('canvas');
    for (let i = 0; i < 4; i++) { await page.keyboard.press('ArrowDown'); await pause(200); }
    const before = await camera(page);
    await resize(page, PHONE);
    assert.deepEqual(await camera(page), before);
  }, { ...PHONE, hash: `#network=speed&${at(PLACES.berlin)}` }));

  test('a link with a map position shows the whole country on large screens, and the welcome dialog does not move it', () => Promise.all([
    visit(async (page) => {
      await row(page, ...OURS);
      await inSight(page, BOX, 0.99);
      assert.deepEqual(await faces(page), ['Philippines']);
    }, { ...COMPUTER, path: 'ph.html', map: true, hash: '#network=speed&map=2.6/2.4778/121.8000' }),
    visit(async (page) => { // the free part above the dialog is already north of the country
      const before = await camera(page);
      await look(page);
      await pause(500);
      await pick(page, 'home');
      assert.deepEqual([await camera(page), await faces(page)], [before, ['Philippines']]);
      await row(page, ...OURS);
    }, { ...MANILA, width: 360, height: 640, closed: false, hash: '#network=speed&map=4.2/14/121' }),
  ]));

  test('countries without networks do not show those of their neighbors on the first screen', () => visit(async (page) => {
    await says(page, '#welcome', 'Choose one at the top, where available.');
    await says(page, '.networks .hint', 'Networks aren’t shown here');
    await look(page);
    await pause(500);
    await says(page, '.networks .hint', 'Networks aren’t shown here');
    assert.deepEqual(await buttons(page), ['Speed']);
  }, { zone: 'Europe/Kyiv', closed: false }));

  test('real data: no networks are shown in Kinshasa, and Amman and Germany have their own', { skip: noWorld }, () => Promise.all([
    ...[PHONE, COMPUTER].map((size) => visit(async (page) => {
      await says(page, '.networks .hint', 'Networks aren’t shown here');
      assert.deepEqual(await buttons(page), ['Speed']);
    }, { ...size, small: false, zone: 'Africa/Kinshasa' })),
    visit((page) => soon(async () => assert.ok((await buttons(page)).includes('Zain'))), { ...COMPUTER, small: false, zone: 'Asia/Amman' }),
    visit(async (page) => {
      await row(page, 'O2', 'Telekom', 'Vodafone');
      await pick(page, 'home');
      assert.match(await hash(page), /map=/);
      await reload(page);
      await row(page, 'O2', 'Telekom', 'Vodafone');
      const before = await camera(page);
      await page.mouse.move(600, 200);
      await page.mouse.down();
      await page.mouse.move(590, 205, { steps: 4 });
      await page.mouse.up();
      await pause(1000);
      assert.notEqual(await camera(page), before);
      await row(page, 'O2', 'Telekom', 'Vodafone'); // not those of Belgium, which is behind the legend
    }, { ...turned(PHONE), small: false, zone: 'Europe/Berlin' }),
  ]));

  test('the hint to tap the map is only shown while the map shows that country', () => Promise.all([
    visit(async (page) => {
      const search = async () => {
        await type(page, 'deutschland', 'Deutschland');
        await page.keyboard.press('Enter');
        await says(page, '#message', 'Germany: tap a place on the map for details.');
        await pause(500);
        assert.match(await text(page, '#message'), /^Germany/);
      };
      await search();
      await page.click('.brand');
      await face(page, 'Philippines');
      assert.equal(await text(page, '#message'), '');
      await page.click('.zoom button:last-child');
      await pause(500);
      assert.equal(await text(page, '#message'), '');
      await search();
      await page.click('.zoom button:last-child');
      await pause(500);
      assert.match(await text(page, '#message'), /^Germany/); // still there
      await page.focus('canvas');
      for (let i = 0; i < 12; i++) await page.keyboard.press('ArrowLeft');
      await soon(async () => assert.equal(await text(page, '#message'), ''));
    }, { ...MANILA, ...COMPUTER }),
    visit(async (page) => { // search is used before the map has loaded
      await page.waitForSelector('#search');
      await type(page, 'deutschland', 'Deutschland');
      await page.keyboard.press('Enter');
      await says(page, '#message', 'Germany: tap a place');
      page.release();
      await drawn(page);
      await soon(async () => { const [, lon, lat] = (await camera(page)).split('/').map(Number); assert.ok(lat > 47 && lat < 55 && lon > 9 && lon < 16, `${lat}, ${lon}`); });
      assert.match(await text(page, '#message'), /^Germany/);
    }, { hold: /maplibre-gl\.mjs/, zone: 'Africa/Nairobi' }),
  ]));
});
