// Nothing lies on something else, on any screen: a phone, a phone on its side, a computer at 200%, and with larger letters.
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { readJson } from '../../tools/lib/files.js';
import { root, skip } from '../needs.js';
import { LOW_STRIPS, cut, hidden, inSight, onScreen, touching } from './fits.js';
import { AT_ONCE, COMPUTER, PHONE, SAMBAG, WITH_MAP, hash, pause, pick, place, press, says, soon, text, visit } from './visit.js';

const SMALL = { width: 360, height: 640 };
const LOW = { width: 640, height: 360 };
const SCREENS = [{ width: 320, height: 568 }, SMALL, PHONE, LOW, { width: 844, height: 390 }, { width: 720, height: 450 }, { width: 768, height: 1024 }, { width: 1024, height: 768 }, COMPUTER];
const named = ({ width, height }) => `${width} x ${height}`;

const isMap = (page, [x, y]) => page.evaluate((x, y) => document.elementFromPoint(x, y)?.className === 'maplibregl-canvas maplibregl-interactive' || Boolean(document.elementFromPoint(x, y)?.matches('canvas')), x, y);

describe('the layout', { skip, concurrency: AT_ONCE }, () => {
  for (const size of SCREENS) {
    test(`${named(size)}: every control can be pressed, with and without an open place, and the pin of the place is in sight`, () => visit(async (page) => {
      await place(page, 'Sambag I');
      await pause(700);
      await soon(async () => {
        assert.deepEqual([await hidden(page), await touching(page)], [[], []], 'open');
        const pin = await onScreen(page, 123.89176, 10.30086, size);
        assert.ok(await isMap(page, pin), `the pin: ${pin}`);
        assert.ok(await isMap(page, [pin[0], pin[1] - 30]), 'the name above it');
      });
      await page.click('#panel .heading button');
      await page.waitForFunction(() => document.querySelector('#panel').hidden);
      await pause(300);
      await soon(async () => assert.deepEqual([await hidden(page), await touching(page)], [[], []], 'closed'));
    }, { ...size, hash: `#network=home${SAMBAG}` }));
  }

  test('over a shared place on a phone, the introduction covers neither the location button nor the credits of the map, however high it is', () => Promise.all(LOW_STRIPS.map((size) => visit(async (page) => {
    await page.waitForFunction(() => document.querySelector('#welcome h2').textContent.includes('Sambag I'));
    await soon(async () => assert.deepEqual(await page.evaluate(() => {
      const { top } = document.querySelector('#welcome').getBoundingClientRect();
      return ['.locate', '.maplibregl-ctrl-attrib'].filter((one) => document.querySelector(one).getBoundingClientRect().bottom > top);
    }), [], named(size)));
  }, { ...size, closed: false, hash: `#network=speed${SAMBAG}` }))));

  test('on a phone a barangay has its streets and its borders, and a whole city the small squares', async () => {
    const { shapes } = readJson(root, 'data/ph/town/0730600000.json'); // Cebu City
    const corners = shapes.features.find(({ id }) => id === '0730600041').geometry.coordinates.flat();
    const [lons, lats] = [0, 1].map((i) => corners.map((one) => one[i]));
    const area = [Math.min(...lons), Math.min(...lats), Math.max(...lons), Math.max(...lats)];
    await Promise.all(LOW_STRIPS.flatMap((size) => [
      visit(async (page) => {
        await place(page, 'Lahug');
        await soon(async () => {
          const pin = (await hash(page)).match(/place=([^&]+)/)[1].split(',').map(Number).reverse();
          const { zoom, pin: isSeen, share } = await inSight(page, pin, area, size);
          assert.ok(zoom >= 11.5 && isSeen && share > 0.8, `${named(size)}: ${JSON.stringify({ zoom, isSeen, share })}`);
        });
      }, { ...size, hash: '#network=speed&barangay=0730600041' }),
      visit(async (page) => {
        await place(page, 'Cebu City');
        await soon(async () => assert.ok(Number((await hash(page)).match(/map=([^/]+)/)[1]) >= 9, named(size)));
      }, { ...size, hash: '#network=speed&town=0730600000' }),
    ]));
  });

  for (const size of [{ width: 844, height: 390 }, { width: 768, height: 1024 }, { width: 1024, height: 768 }, PHONE]) {
    test(`${named(size)}: once the introduction is closed, no part of the country lies under the controls`, () => visit(async (page) => {
      await press(page, 'Look around the map');
      await pause(1500);
      for (const [name, lon, lat] of [['Batanes', 121.95, 20.4], ['Balabac', 117.06, 8.0], ['Zamboanga', 122.07, 6.92], ['Tawi-Tawi', 119.8, 5.05], ['Davao', 125.6, 7.07]]) {
        await soon(async () => {
          const at = await onScreen(page, lon, lat, size);
          assert.ok(await isMap(page, at), `${name} at ${at.map(Math.round)}`);
        });
      }
    }, { ...size, closed: false }));
  }

  for (const size of [{ width: 320, height: 568 }, PHONE, COMPUTER]) {
    test(`${named(size)}: every word has its place in the introduction, in every key and in a place with all it says`, () => visit(async (page) => {
      assert.deepEqual(await cut(page), [], 'the introduction');
      await press(page, 'See Sambag I');
      await place(page, 'Sambag I');
      await page.$$eval('#panel summary', (all) => all.forEach((one) => one.click()));
      assert.deepEqual(await cut(page), [], 'the place');
      await page.click('#panel .heading button');
      await page.waitForSelector('#panel', { hidden: true });
      for (const one of ['dito', 'globe', 'smart', 'speed', 'home']) {
        await pick(page, one);
        await pause(300);
        await soon(async () => assert.deepEqual([await cut(page), await hidden(page), await touching(page)], [[], [], []], `the key of ${one}`));
      }
    }, { ...size, closed: false, hash: `#network=globe${SAMBAG}` }));
  }

  test('the numbers of the speed key stay apart, for both halves', async () => {
    await Promise.all([[320, 568], [768, 1024]].flatMap(([width, height]) => ['speed', 'home'].map((set) => visit(async (page) => {
      const gaps = await page.$$eval('#legend .steps b', (all) => all.map((one) => one.getBoundingClientRect()).map(({ left }, i, boxes) => (i ? left - boxes[i - 1].right : 99)));
      assert.equal(gaps.length, 4);
      assert.ok(gaps.every((gap) => gap >= 6), `${width} ${set}: ${gaps}`);
    }, { width, height, hash: `#network=${set}` }))));
  });

  // Android makes the letters of the browser inside Messenger larger when somebody has chosen that for the phone.
  for (const [factor, size] of [[1.3, SMALL], [1.3, PHONE], [2, PHONE]]) {
    test(`letters ${factor} times as large at ${named(size)}, with an open place and without: all controls stay on the screen, and no word leaves its button`, () => visit(async (page) => {
      await place(page, 'Sambag I');
      for (const open of [true, false]) {
        if (!open) {
          await page.click('#panel .heading button');
          await page.waitForSelector('#panel', { hidden: true });
        }
        await page.evaluate((factor) => {
          const all = [...document.querySelectorAll('body, body *')];
          for (const one of all) one.style.fontSize = '';
          const sizes = all.map((one) => parseFloat(getComputedStyle(one).fontSize));
          all.forEach((one, i) => { one.style.fontSize = `${sizes[i] * factor}px`; });
        }, factor);
        await pause(500);
        await soon(async () => assert.deepEqual([await hidden(page), await touching(page)], [[], []], open ? 'open' : 'closed'));
        const out = await page.$$eval('.networks span, .halves span, .locate, .legend-title > *, .steps b', (all) => all.filter((one) => one.scrollWidth > one.clientWidth + 1 && getComputedStyle(one).display !== 'inline').map((one) => one.textContent));
        assert.deepEqual(out, []);
        const gaps = await page.$$eval('#legend .steps b', (all) => all.map((one) => one.getBoundingClientRect()).map(({ left }, i, boxes) => (i ? left - boxes[i - 1].right : 99)));
        assert.ok(gaps.every((gap) => gap > 2), `${gaps}`);
      }
    }, { ...size, hash: `#network=home${SAMBAG}` }));
  }

  test('with a place open on a phone, everybody can read whose map it is', async () => {
    await Promise.all([PHONE, SMALL].map((size) => visit(async (page) => {
      await place(page, 'Sambag I');
      await pause(700);
      const inSight = () => page.evaluate(() => {
        const credit = document.querySelector('.maplibregl-ctrl-attrib');
        const { left, right, top, bottom } = credit.getBoundingClientRect();
        return credit.textContent.includes('OpenStreetMap') && [left + 3, (left + right) / 2, right - 3].every((x) => credit.contains(document.elementFromPoint(x, (top + bottom) / 2)));
      });
      await soon(async () => assert.equal(await inSight(), true, named(size)));
    }, { ...size, hash: `#network=globe${SAMBAG}`, streets: true })));
  });

  test('the first screen is white around the introduction, and even a very small phone shows the country in colour', async () => {
    const colours = async (page) => {
      await page.waitForNetworkIdle();
      await pause(1000);
      const picture = await page.screenshot({ encoding: 'base64' });
      return page.evaluate(async (picture) => {
        const image = await createImageBitmap(new Blob([Uint8Array.from(atob(picture), (letter) => letter.charCodeAt(0))]));
        const pen = new OffscreenCanvas(image.width, image.height).getContext('2d');
        pen.drawImage(image, 0, 0);
        const { data } = pen.getImageData(0, 0, image.width, image.height);
        const corner = [...pen.getImageData(4, 300, 1, 1).data].slice(0, 3);
        let blue = 0;
        for (let i = 0; i < data.length; i += 4) if (data[i + 2] - data[i] > 60) blue++;
        return { corner, blue };
      }, picture);
    };
    await Promise.all([
      visit(async (page) => assert.deepEqual((await colours(page)).corner, [255, 255, 255]), { ...COMPUTER, closed: false, streets: true }),
      visit(async (page) => {
        await page.$eval('#legend', (legend) => { legend.style.visibility = 'hidden'; }); // it has blue too
        const { blue } = await colours(page);
        assert.ok(blue > 500, `${blue} blue pixels`);
      }, { width: 320, height: 568 }),
    ]);
  });

  test('on a first visit with a small phone the Philippines are large enough to see, and the map keeps its face where the introduction hides all of it', () => Promise.all([SMALL, { width: 320, height: 568 }].map((size) => visit(async (page) => {
    await pause(500);
    assert.equal(await text(page, '#face'), 'Philippines');
    const { zoom, x, y } = await page.evaluate(() => ({ zoom: window.theMap.getZoom(), ...window.theMap.project([121.8, 12.6]) }));
    assert.ok(Math.abs(zoom - 2.4) < 0.01 && Math.abs(x - size.width / 2) < 20 && y > 60 && y < 220, `${size.width}: ${[zoom, x, y]}`);
  }, { ...size, closed: false, swap: WITH_MAP }))));

  test('on a computer the text of the panel goes away under the search field, and does not look out around it', () => visit(async (page) => {
    await place(page, 'Sambag I');
    for (const scroll of [200, 330, 470]) {
      const text = await page.evaluate((scroll) => {
        document.querySelector('#panel').scrollTop = scroll;
        return [[200, 5], [200, 64], [5, 36]].map(([x, y]) => document.elementFromPoint(x, y).id);
      }, scroll);
      assert.deepEqual(text, ['panel', 'panel', 'panel']); // its white strip, and none of the paragraphs in it
    }
  }, { ...COMPUTER, hash: `#network=globe${SAMBAG}` }));

  test('"About this map" is large enough for a finger', () => visit(async (page) => {
    await says(page, '#legend', 'About this map');
    const { width, height } = await page.$eval('.legend-title .link', (one) => one.getBoundingClientRect().toJSON());
    assert.ok(width >= 44 && height >= 32, `${width} x ${height}`);
  }, SMALL));
});
