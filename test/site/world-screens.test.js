// Browser tests for the world map: search, layout on all screens, old browsers and offline use, with the test data of small-world.js.
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { squareBox, squareKey } from '../../site/js/speeds.js';
import { noChrome } from '../needs.js';
import { at, face, isIn, row, turn, view, visit } from './abroad.js';
import { LOW_STRIPS, cut, hidden, inSight, touching } from './fits.js';
import { PLACES } from './small-world.js';
import { AT_ONCE, COMPUTER, PHONE, drawn, en, follow, hash, pause, place, press, says, soon, text, type } from './visit.js';
import { website } from './website.js';

describe('world map search, layout and fallbacks', { skip: noChrome, concurrency: AT_ONCE }, () => {
  test('exact names come first, then larger places, and queries never leave the browser', async () => {
    const asked = [];
    await visit(async (page) => {
      const first = async (typed, name) => (await type(page, typed, name))[0];
      assert.deepEqual(await first('manila', 'Manila'), ['Manila', 'Metro Manila, Philippines']); // not the one in Arkansas
      assert.deepEqual((await type(page, 'manila', 'Manila'))[1], ['Manila', 'Arkansas, United States']);
      await type(page, 'manila ark', 'Manila');
      await soon(async () => assert.deepEqual(await page.$$eval('#found li:first-child *', (all) => all.filter(({ children }) => !children.length).map((one) => one.textContent)), ['Manila', 'Arkansas, United States'])); // the results of the previous query stay until then
      assert.deepEqual(await first('berl', 'Berlin'), ['Berlin', 'Germany']);
      assert.deepEqual(await first('kyiv', 'Kyiv'), ['Kyiv', 'Ukraine']);
      assert.deepEqual(await first('simferopol', 'Simferopol'), ['Simferopol', '']); // no country in disputed areas
      assert.deepEqual(await first('Берл', 'Берлин'), ['Берлин', 'Berlin, Germany']);
      assert.deepEqual(await first('ベルリン', 'ベルリン'), ['ベルリン', 'Berlin, Germany']);
      assert.deepEqual(await first('praha', 'Praha'), ['Praha', 'Prague, Czechia']);
      assert.deepEqual(await first('naga', 'Naga City'), ['Naga City', 'Camarines Sur, Philippines']); // too small for the world list, but included in the Philippine one
      await page.waitForNetworkIdle();
      const own = asked.filter((url) => url.startsWith('http')).map((url) => decodeURIComponent(url));
      assert.deepEqual(own.filter((url) => /manil|berl|kyiv|simfer|Берл|ベル|prah|naga/i.test(url)), []);
      assert.deepEqual(own.filter((url) => /towns\/(search|writing)/.test(url)).map((url) => url.split('towns/')[1]), ['search.json.gz', 'writing/cyrillic.json.gz', 'writing/kana.json.gz']);
    }, { asked });
  });

  test('a Philippine SIM brand opens the Philippine map with its network', () => visit(async (page) => {
    assert.deepEqual((await type(page, 'tnt', 'TNT'))[0], ['TNT', 'TNT uses Smart’s network.']);
    await page.keyboard.press('Enter');
    await face(page, 'Philippines');
    await says(page, '#legend h2', 'Smart, estimated 4G signal');
  }));

  test('towns open with their name and center, and Manila opens with its barangays', () => visit(async (page) => {
    await type(page, 'berlin', 'Berlin');
    await page.keyboard.press('Enter');
    await place(page, 'Berlin');
    assert.match(await hash(page), /place=52\.52440,13\.41050$/); // exact position, not the rounded one from the search list
    await type(page, 'manila', 'Manila');
    await page.keyboard.press('Enter');
    await place(page, 'Manila');
    await face(page, 'Philippines');
    assert.match(await hash(page), /town=1380600000$/);
  }));

  test('a searched town shows the speed at its real center, not at the rounded position', () => visit(async (page) => {
    await type(page, 'nairobi', 'Nairobi');
    await page.keyboard.press('Enter');
    const said = (await place(page, 'Nairobi'))[en.map.speed.title.mobile];
    assert.match(said, /24 Mbps download 9 Mbps upload 800 tests in the marked area/);
    assert.doesNotMatch(said, /Nearest place/);
  }));

  test('countries and regions only move the map, and available networks are selected', () => visit(async (page) => {
    assert.deepEqual((await type(page, 'deutschland', 'Deutschland'))[0], ['Deutschland', 'Germany. Show on the map']);
    await page.keyboard.press('Enter');
    await says(page, '#message', 'Germany: tap a place on the map for details.');
    await soon(async () => assert.ok(isIn(await view(page), [9, 48, 15, 54])));
    await type(page, 'texas', 'Texas');
    await page.keyboard.press('Enter');
    await says(page, '#message', 'Texas: tap a place on the map for details.');
    await soon(async () => assert.ok(isIn(await view(page), [-96, 29, -95, 30.5])));
    assert.equal(await page.$eval('#panel', ({ hidden }) => hidden), true);
    await follow(page, `network=speed&map=11/${PLACES.berlin.lat}/${PLACES.berlin.lon}`);
    await drawn(page);
    await row(page, 'O2', 'Telekom', 'Vodafone');
    assert.deepEqual((await type(page, 'vodafone', 'Vodafone'))[0], ['Vodafone', 'Show this network on the map']);
    await page.keyboard.press('Enter');
    await says(page, '#legend h2', 'Vodafone, estimated 4G signal');
  }));

  test('explains networks that are not available here and postal codes, and suggests names for typos', () => visit(async (page) => {
    const none = async (typed, words) => { await page.evaluate(() => { document.querySelector('#search').value = ''; }); await page.type('#search', typed); await says(page, '.found-none', words); };
    await none('telkomsel', 'Telkomsel is a mobile network. Search for a town first');
    await none('10115', 'Postal codes aren’t supported.');
    await type(page, 'belrin', 'Berlin');
    await soon(async () => assert.deepEqual(await page.$$eval('#found li', (all) => all.map((one) => [...one.children].map(({ textContent }) => textContent))), [['Berlin', 'Germany'], [en.world.search.similar]]));
    await page.keyboard.press('Enter');
    await place(page, 'Berlin');
  }));

  test('shows "Loading…" while the list loads, and Enter waits for it', () => visit(async (page) => {
    await page.type('#search', 'berlin');
    await says(page, '.found-none', 'Loading…');
    await page.keyboard.press('Enter');
    page.release();
    await place(page, 'Berlin');
  }, { hold: /towns\/search/, map: true }));

  test('Enter ignores results of an earlier query', () => visit(async (page) => {
    await type(page, 'manila', 'Manila');
    await page.evaluate(() => { document.querySelector('#search').value = 'Prague'; });
    await page.keyboard.press('Enter');
    await page.type('#search', ' ');
    await pause(500);
    assert.equal(await page.$eval('#panel', ({ hidden }) => hidden), true);
  }));

  test('on the Philippine map, local places come first and other towns fill the rest', () => visit(async (page) => {
    assert.deepEqual((await type(page, 'manila', 'Manila')).at(0), ['Manila', 'Metro Manila']);
    assert.deepEqual((await type(page, 'jakarta', 'Jakarta')).at(0), ['Jakarta', 'Indonesia']);
  }, { zone: 'Asia/Manila' }));

  test('distinguishes between a list that did not load and no results', () => visit(async (page) => {
    await page.type('#search', 'berlin');
    await says(page, '.found-none', 'Search didn’t load. Try again.');
    await pause(500); // the last keystroke has been handled too
    page.repair();
    await type(page, 'berlin', 'Berlin');
    await page.evaluate(() => { document.querySelector('#search').value = ''; });
    await page.type('#search', 'xyzxyz');
    await says(page, '.found-none', en.world.search.none);
  }, { fail: /towns\/search|ph\/towns/ }));

  const SCREENS = [{ width: 320, height: 568 }, { width: 360, height: 640 }, PHONE, { width: 640, height: 360 }, { width: 844, height: 390 }, { width: 768, height: 1024 }, { width: 1024, height: 768 }, COMPUTER, { width: 2240, height: 1260 }];
  test('controls can be pressed and texts are not cut off on any screen', () => visit(async (page) => {
    /** Runs a check on all screen sizes. */
    const everywhere = async (what, check) => {
      for (const size of SCREENS) {
        await page.setViewport(size);
        await pause(250);
        await soon(async () => assert.deepEqual(...await check(), `${what}, ${size.width} x ${size.height}`));
      }
    };
    // In a scrolling row, some names are outside the visible part, which an arrow indicates.
    const free = async () => { const names = await page.$$eval('.networks.long label:not(.apart)', (all) => all.map((one) => one.textContent)); return (await hidden(page)).filter((one) => !names.includes(one)); };
    const isFree = async () => [[await cut(page), await free(), await touching(page)], [[], [], []]];
    await everywhere('the introduction', async () => [[await cut(page), await page.$eval('#welcome', (one) => {
      one.scrollTop = one.scrollHeight;
      const { bottom, top } = one.querySelector('.ways').getBoundingClientRect();
      return top >= 0 && bottom <= innerHeight + 1 && one.scrollWidth <= one.clientWidth;
    })], [[], true]]);
    await press(page, 'Show Basel');
    await place(page, 'Basel');
    await everywhere('the place', isFree);
    await page.click('#panel .heading button');
    await page.waitForSelector('#panel', { hidden: true });
    await everywhere('the map', isFree);
  }, { ...COMPUTER, closed: false, hash: `#network=home&${at(PLACES.basel)}` }));

  test('on phones, a town opens at street level with the area of its speed in view', () => Promise.all(LOW_STRIPS.map((size) => visit(async (page) => {
    const { lat, lon, mobile: [figures] } = PLACES.berlin;
    await place(page, 'Berlin');
    await soon(async () => {
      const { zoom, pin, share } = await inSight(page, [lon, lat], squareBox(squareKey(lat, lon, figures)), size);
      assert.ok(zoom >= 11.5 && pin && share > 0.8, `${size.width} x ${size.height}: ${JSON.stringify({ zoom, pin, share })}`);
    });
  }, { ...size, hash: `#network=speed&${at(PLACES.berlin)}` }))));

  test('long network names stay on one line, with Speed visible', () => visit(async (page) => {
    await place(page, 'Taipei');
    const lines = () => page.evaluate(() => [...document.querySelectorAll('.strength td:last-child, .strength th')].map((one) => { const words = document.createRange(); words.selectNodeContents(one); return [one.tagName, new Set([...words.getClientRects()].map(({ top }) => Math.round(top / 8))).size]; }));
    for (const [size, name] of [[PHONE, 1], [{ width: 320, height: 568 }, 2]]) {
      await page.setViewport(size);
      await soon(async () => {
        assert.ok(await page.$eval('.networks', (one) => one.offsetHeight) < 60, `${size.width}`);
        assert.ok((await page.$eval('.networks .apart', (one) => one.getBoundingClientRect().right)) < size.width);
        assert.deepEqual(await lines(), [['TH', name], ['TD', 1], ['TH', 1], ['TD', 1], ['TH', name], ['TD', 1]], `${size.width}`);
      });
    }
  }, { hash: `#network=speed&${at(PLACES.taipei)}` }));

  test('old browsers get an explanation, and without WebGL the search and places still work', async () => {
    await Promise.all([
      visit(async (page) => {
        await says(page, '#loading', 'This browser is too old for this map.');
        assert.equal(await page.$('#loading button'), null);
        assert.match(await text(page, '#bar'), /^Mobile Signal Map/);
      }, { before: () => { delete window.DecompressionStream; }, map: false }),
      visit(async (page) => {
        await says(page, '#loading', 'This browser can’t display the map. You can still search for a place.');
        await type(page, 'berlin', 'Berlin');
        await page.keyboard.press('Enter');
        assert.match((await place(page, 'Berlin'))[en.map.speed.title.mobile], /280 Mbps/);
        await type(page, 'deutschland', 'Deutschland');
        await page.keyboard.press('Enter');
        await says(page, '#message', 'Germany: search for your town.'); // without a map, there's nothing to tap
        assert.deepEqual(await page.$$eval('.networks, #foot', (all) => all.map((one) => one.hidden)), [true, true]); // no use without a map
        assert.doesNotMatch(await text(page, 'body'), /Loading/);
      }, { before: () => { const get = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function (kind, ...more) { return /webgl/.test(kind) ? null : get.call(this, kind, ...more); }; }, map: false }),
    ]);
  });

  test('visited places open offline, and switching modes shows an error', () => website(async ({ page, show, kept, down }) => {
    const drawn = () => page.waitForFunction(() => document.querySelector('#legend').childElementCount && !document.querySelector('#loading'));
    await show(`#network=speed&${at(PLACES.berlin)}`);
    await drawn();
    const before = await place(page, 'Berlin');
    await kept();
    down();
    await page.reload();
    await drawn();
    assert.deepEqual(await place(page, 'Berlin'), before);
    await page.click('#panel .heading button');
    await turn(page);
    await says(page, '#message', 'The map didn’t load.');
  }, { small: true, zone: 'Europe/Berlin' }));
});
