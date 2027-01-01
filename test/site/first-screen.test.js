// What the map shows first, before anybody has moved it: the country or the part of the world where the reader lives, with its own buttons, on every screen, and also when that changes.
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
/** Another size for the same phone or window. */
const resize = async (page, size) => { await page.setViewport({ ...page.viewport(), ...size }); await pause(500); };
const look = (page) => press(page, 'Look around the map');
/** The window remembers every face that it has shown. */
const before = () => {
  window.faces = [];
  new MutationObserver(() => { const now = document.querySelector('#face')?.textContent; if (now && now !== window.faces.at(-1)) window.faces.push(now); }).observe(document, { childList: true, subtree: true });
};
const visit = (run, options) => visitAbroad(run, { swap: WITH_MAP, before, ...options });
const reload = async (page) => { await page.reload({ waitUntil: 'domcontentloaded' }); await drawn(page); };
const faces = (page) => page.evaluate(() => window.faces);

/** Where the map is: zoom and middle. */
const camera = (page) => page.evaluate(() => [window.theMap.getZoom(), ...window.theMap.getCenter().toArray()].map((one) => one.toFixed(4)).join('/'));

/** How much of the height of a box is in the free part of the map, from 0 to 1, and whether its middle is there. off: how far from the middle of that part, in pixels. */
const seen = (page, box) => page.evaluate(([[west, south], [east, north]]) => {
  const [bar, welcome, legend] = ['.networks', '#welcome', '#legend'].map((one) => document.querySelector(one)?.getBoundingClientRect());
  const isWide = (one) => one?.width > innerWidth - 60; // as on a phone
  const [top, bottom] = [bar.bottom, isWide(welcome) ? welcome.top : isWide(legend) ? legend.top : innerHeight];
  const [first, last] = [[west, north], [east, south]].map((corner) => window.theMap.project(corner));
  const [x, y] = [(first.x + last.x) / 2, (first.y + last.y) / 2];
  return { share: Math.max(0, Math.min(last.y, bottom) - Math.max(first.y, top)) / (last.y - first.y), middle: x > 0 && x < innerWidth && y > top - 5 && y < bottom + 5, free: bottom - top, off: Math.abs(y - (top + bottom) / 2) };
}, box);
const inSight = (page, box, share, name = '') => soon(async () => {
  const now = await seen(page, box);
  assert.ok(now.share >= share && (now.middle || now.free < 0), `${name}: ${JSON.stringify(now)}`);
});

describe('the first screen', { skip: noChrome, concurrency: AT_ONCE }, () => {
  // On all of these the introduction leaves less room than the country needs, or none, and on the last one just enough.
  for (const [width, height, share] of [[320, 568, 0], [360, 560, 0.4], [375, 553, 0.35], [360, 600, 0.7], [360, 740, 0.95], [360, 800, 0.99], [390, 844, 0.99]]) {
    test(`a first visit in the Philippines at ${width} x ${height}: one face, four buttons and the country, also after a reload, without the introduction, and after a tap on the name`, () => visit(async (page) => {
      const steps = { 'the introduction': [null, share], 'a reload': [() => reload(page), share], 'closed': [() => look(page), 0.99], 'another reload': [() => reload(page), 0.99], 'the name': [() => page.click('.brand'), 0.99] };
      for (const [name, [step, least]] of Object.entries(steps)) {
        await step?.();
        await row(page, ...OURS);
        await inSight(page, BOX, least, name);
        assert.deepEqual(await faces(page), ['Philippines'], name);
      }
    }, { ...MANILA, width, height, closed: false }));
  }

  test('a first visit abroad on small phones: the networks in the middle of the region, and that in sight', () => Promise.all([[320, 568], [360, 740], [375, 553]].map(([width, height]) => visit(async (page) => {
    const [west, south, east, north] = ZONES['Europe/Berlin'];
    const box = [[west, south], [east, north]];
    for (const [step, least] of [[null, 0], [() => reload(page), 0], [() => look(page), 0.55], [() => reload(page), 0.55], [() => page.click('.brand'), 0.55]]) {
      await step?.();
      await soon(async () => { const all = await buttons(page); assert.ok(all.includes('Telekom') && !all.includes('Proximus'), `${width} x ${height}: ${all}`); }); // and not those of Basel in the south
      await inSight(page, box, least, `${width} x ${height}`);
    }
    assert.deepEqual(await faces(page), ['World']);
  }, { width, height, closed: false }))));

  test('letters twice as large: "My location" does not lie on the country', () => visit(async (page) => {
    await page.waitForFunction(() => document.querySelector('.maplibregl-ctrl-attrib').textContent.includes('OpenStreetMap')); // the credits below it have more than one line then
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

  test('the introduction gets higher, as when our font comes late, and the country goes where room is left', () => visit(async (page) => {
    await inSight(page, BOX, 0.99);
    await page.addStyleTag({ content: '#welcome li p { line-height: 2; }' });
    await soon(async () => { const { share, off } = await seen(page, BOX); assert.ok(share > 0.5 && off < 5, `${share} ${off}`); });
    await row(page, ...OURS);
  }, { ...MANILA, width: 360, height: 640, closed: false }));

  test('somebody turns the phone, before and after the introduction: the country keeps its face and fits again', () => Promise.all([{ width: 360, height: 640 }, turned(PHONE), PHONE].map((size) => visit(async (page) => {
    for (const isClosed of [false, true]) {
      if (isClosed) await look(page);
      for (const one of [turned(size), size]) {
        await resize(page, one);
        await row(page, ...OURS);
        if (isClosed || one.height > one.width) await inSight(page, BOX, 0.99, `${one.width} x ${one.height}, ${isClosed}`); // on its side the introduction lies over the country
      }
    }
    assert.deepEqual(await faces(page), ['Philippines']);
  }, { ...MANILA, ...size, closed: false }))));

  test('somebody turns the phone while the map is on its way back to the country', () => visit(async (page) => {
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

  test('a window that gets larger or smaller, and words over the map in the meantime', () => visit(async (page) => {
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

  test('a map that somebody has moved stays where it is and keeps its face, whatever happens to the window. The keyboard of a phone moves nothing either', () => Promise.all([
    visit(async (page) => { // so far away a phone that stands upright would show the world
      const before = await camera(page);
      await resize(page, PHONE);
      await resize(page, { width: 360, height: 640 });
      assert.deepEqual([await camera(page), await faces(page)], [before, ['Philippines']]);
      await row(page, ...OURS);
    }, { ...MANILA, path: 'ph.html', map: true, ...turned(PHONE), hash: '#network=speed&map=3.4/13/116' }),
    visit(async (page) => {
      await pick(page, 'home'); // its key is higher, and the map stays where it is for that
      const before = await camera(page);
      await page.focus('#search');
      await resize(page, { width: PHONE.width, height: 420 });
      assert.equal(await camera(page), before);
      await resize(page, PHONE);
      assert.equal(await camera(page), before);
      await row(page, ...OURS);
    }, MANILA),
  ]));

  test('a keyboard that takes its height from the page, as in some browsers: a searched town and a country stand as they do without it', () => Promise.all([['prague', 'Prague', 50.088, 14.4208], ['deutschland', 'Deutschland', 51, 12.5]].map(([typed, name, lat, lon]) => visit(async (page) => {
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

  test('an open place that was in sight is in sight again after somebody has turned the phone, and one that somebody has left is not fetched back', () => visit(async (page) => {
    const pin = () => page.evaluate(({ lon, lat }) => { const { x, y } = window.theMap.project([lon, lat]); return [y, y - 30].map((y) => document.elementFromPoint(x, y)?.tagName).join(); }, PLACES.berlin); // the pin, and the name above it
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

  test('a link with the whole country from a small phone shows it whole on a computer, and the introduction over a link changes nothing under it', () => Promise.all([
    visit(async (page) => {
      await row(page, ...OURS);
      await inSight(page, BOX, 0.99);
      assert.deepEqual(await faces(page), ['Philippines']);
    }, { ...COMPUTER, path: 'ph.html', map: true, hash: '#network=speed&map=2.6/2.4778/121.8000' }),
    visit(async (page) => { // the free part above the introduction is already north of the country
      const before = await camera(page);
      await look(page);
      await pause(500);
      await pick(page, 'home');
      assert.deepEqual([await camera(page), await faces(page)], [before, ['Philippines']]);
      await row(page, ...OURS);
    }, { ...MANILA, width: 360, height: 640, closed: false, hash: '#network=speed&map=4.2/14/121' }),
  ]));

  test('a country that we leave out has no buttons of its neighbours on its first screen, also where the middle of that is in another country', () => visit(async (page) => {
    await says(page, '#welcome', 'Choose it at the top, where we have it.');
    await says(page, '.networks .hint', 'We show no networks here');
    await look(page);
    await pause(500);
    await says(page, '.networks .hint', 'We show no networks here');
    assert.deepEqual(await buttons(page), ['Speed']);
  }, { zone: 'Europe/Kyiv', closed: false }));

  test('the same with the real data: Kinshasa, Amman beside a country that we leave out, and Germany with its own networks also on a phone on its side', { skip: noWorld }, () => Promise.all([
    ...[PHONE, COMPUTER].map((size) => visit(async (page) => {
      await says(page, '.networks .hint', 'We show no networks here');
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
      await row(page, 'O2', 'Telekom', 'Vodafone'); // and not those of Belgium, which lies under the key
    }, { ...turned(PHONE), small: false, zone: 'Europe/Berlin' }),
  ]));

  test('the words "tap your place on the map" are there only while the map shows that country', () => Promise.all([
    visit(async (page) => {
      const search = async () => {
        await type(page, 'deutschland', 'Deutschland');
        await page.keyboard.press('Enter');
        await says(page, '#message', 'Germany: tap your place on the map for more.');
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
      assert.match(await text(page, '#message'), /^Germany/); // it is still there
      await page.focus('canvas');
      for (let i = 0; i < 12; i++) await page.keyboard.press('ArrowLeft');
      await soon(async () => assert.equal(await text(page, '#message'), ''));
    }, { ...MANILA, ...COMPUTER }),
    visit(async (page) => { // the search is faster than the map
      await page.waitForSelector('#search');
      await type(page, 'deutschland', 'Deutschland');
      await page.keyboard.press('Enter');
      await says(page, '#message', 'Germany: tap your place');
      page.release();
      await drawn(page);
      await soon(async () => { const [, lon, lat] = (await camera(page)).split('/').map(Number); assert.ok(lat > 47 && lat < 55 && lon > 9 && lon < 16, `${lat}, ${lon}`); });
      assert.match(await text(page, '#message'), /^Germany/);
    }, { hold: /maplibre-gl\.mjs/, zone: 'Africa/Nairobi' }),
  ]));
});
