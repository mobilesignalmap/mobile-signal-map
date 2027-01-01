// The search abroad, every screen, old browsers and no internet, with the made-up world of small-world.js.
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { squareBox, squareKey } from '../../site/js/speeds.js';
import { noChrome } from '../needs.js';
import { at, face, isIn, row, turn, view, visit } from './abroad.js';
import { LOW_STRIPS, cut, hidden, inSight, touching } from './fits.js';
import { PLACES } from './small-world.js';
import { AT_ONCE, COMPUTER, PHONE, drawn, en, follow, hash, pause, place, press, says, soon, text, type } from './visit.js';
import { website } from './website.js';

describe('the search abroad, every screen, and a page without help', { skip: noChrome, concurrency: AT_ONCE }, () => {
  test('exact names first and then the larger ones, ours among them, and nothing that somebody types leaves the phone', async () => {
    const asked = [];
    await visit(async (page) => {
      const first = async (typed, name) => (await type(page, typed, name))[0];
      assert.deepEqual(await first('manila', 'Manila'), ['Manila', 'Metro Manila, Philippines']); // and not the one in Arkansas
      assert.deepEqual((await type(page, 'manila', 'Manila'))[1], ['Manila', 'Arkansas, United States']);
      await type(page, 'manila ark', 'Manila');
      await soon(async () => assert.deepEqual(await page.$$eval('#found li:first-child *', (all) => all.filter(({ children }) => !children.length).map((one) => one.textContent)), ['Manila', 'Arkansas, United States'])); // until then the lines of the word before are there
      assert.deepEqual(await first('berl', 'Berlin'), ['Berlin', 'Germany']);
      assert.deepEqual(await first('kyiv', 'Kyiv'), ['Kyiv', 'Ukraine']);
      assert.deepEqual(await first('simferopol', 'Simferopol'), ['Simferopol', '']); // no country at a disputed place
      assert.deepEqual(await first('Берл', 'Берлин'), ['Берлин', 'Berlin, Germany']);
      assert.deepEqual(await first('ベルリン', 'ベルリン'), ['ベルリン', 'Berlin, Germany']);
      assert.deepEqual(await first('praha', 'Praha'), ['Praha', 'Prague, Czechia']);
      assert.deepEqual(await first('naga', 'Naga City'), ['Naga City', 'Camarines Sur, Philippines']); // too small for the list of the world, but not for ours
      await page.waitForNetworkIdle();
      const own = asked.filter((url) => url.startsWith('http')).map((url) => decodeURIComponent(url));
      assert.deepEqual(own.filter((url) => /manil|berl|kyiv|simfer|Берл|ベル|prah|naga/i.test(url)), []);
      assert.deepEqual(own.filter((url) => /towns\/(search|writing)/.test(url)).map((url) => url.split('towns/')[1]), ['search.json.gz', 'writing/cyrillic.json.gz', 'writing/kana.json.gz']);
    }, { asked });
  });

  test('a name on a Philippine SIM leads home, with its network', () => visit(async (page) => {
    assert.deepEqual((await type(page, 'tnt', 'TNT'))[0], ['TNT', 'TNT uses Smart’s network.']);
    await page.keyboard.press('Enter');
    await face(page, 'Philippines');
    await says(page, '#legend h2', 'Smart, estimated 4G signal');
  }));

  test('a town opens with its own name and the middle of it, and the capital of the Philippines with its barangays', () => visit(async (page) => {
    await type(page, 'berlin', 'Berlin');
    await page.keyboard.press('Enter');
    await place(page, 'Berlin');
    assert.match(await hash(page), /place=52\.52440,13\.41050$/); // exactly, and not as the list for the search has it
    await type(page, 'manila', 'Manila');
    await page.keyboard.press('Enter');
    await place(page, 'Manila');
    await face(page, 'Philippines');
    assert.match(await hash(page), /town=1380600000$/);
  }));

  test('a searched town has the speed of its middle, although the list for the search rounds that to the next square', () => visit(async (page) => {
    await type(page, 'nairobi', 'Nairobi');
    await page.keyboard.press('Enter');
    const said = (await place(page, 'Nairobi'))[en.map.speed.title.mobile];
    assert.match(said, /24 Mbps download 9 Mbps upload 800 tests in the marked area/);
    assert.doesNotMatch(said, /Nearest place/);
  }));

  test('a country and a region open on the map, without a panel, and a network that is on the buttons is chosen', () => visit(async (page) => {
    assert.deepEqual((await type(page, 'deutschland', 'Deutschland'))[0], ['Deutschland', 'Germany. See all of it on the map']);
    await page.keyboard.press('Enter');
    await says(page, '#message', 'Germany: tap your place on the map for more.');
    await soon(async () => assert.ok(isIn(await view(page), [9, 48, 15, 54])));
    await type(page, 'texas', 'Texas');
    await page.keyboard.press('Enter');
    await says(page, '#message', 'Texas: tap your place on the map for more.');
    await soon(async () => assert.ok(isIn(await view(page), [-96, 29, -95, 30.5])));
    assert.equal(await page.$eval('#panel', ({ hidden }) => hidden), true);
    await follow(page, `network=speed&map=11/${PLACES.berlin.lat}/${PLACES.berlin.lon}`);
    await drawn(page);
    await row(page, 'O2', 'Telekom', 'Vodafone');
    assert.deepEqual((await type(page, 'vodafone', 'Vodafone'))[0], ['Vodafone', 'Show this network on the map']);
    await page.keyboard.press('Enter');
    await says(page, '#legend h2', 'Vodafone, estimated 4G signal');
  }));

  test('what the search does not know it says: a network of other places, a post code, and a name with a mistake', () => visit(async (page) => {
    const none = async (typed, words) => { await page.evaluate(() => { document.querySelector('#search').value = ''; }); await page.type('#search', typed); await says(page, '.found-none', words); };
    await none('telkomsel', 'Telkomsel is a mobile network. The networks change with the place');
    await none('10115', 'The search knows names, but no post codes.');
    await type(page, 'belrin', 'Berlin');
    await soon(async () => assert.deepEqual(await page.$$eval('#found li', (all) => all.map((one) => [...one.children].map(({ textContent }) => textContent))), [['Berlin', 'Germany'], ['We did not find exactly this name, so here are similar ones. The search knows towns with 15,000 people or more. For a smaller one, tap it on the map.']]));
    await page.keyboard.press('Enter');
    await place(page, 'Berlin');
  }));

  test('while the list is on its way the search says so, and Enter waits for it', () => visit(async (page) => {
    await page.type('#search', 'berlin');
    await says(page, '.found-none', 'Loading the names');
    await page.keyboard.press('Enter');
    page.release();
    await place(page, 'Berlin');
  }, { hold: /towns\/search/, map: true }));

  test('Enter opens nothing that belongs to an earlier word', () => visit(async (page) => {
    await type(page, 'manila', 'Manila');
    await page.evaluate(() => { document.querySelector('#search').value = 'Prague'; });
    await page.keyboard.press('Enter');
    await page.type('#search', ' ');
    await pause(500);
    assert.equal(await page.$eval('#panel', ({ hidden }) => hidden), true);
  }));

  test('in the Philippines our own places come first, and towns of the world fill the lines below', () => visit(async (page) => {
    assert.deepEqual((await type(page, 'manila', 'Manila')).at(0), ['Manila', 'Metro Manila']);
    assert.deepEqual((await type(page, 'jakarta', 'Jakarta')).at(0), ['Jakarta', 'Indonesia']);
  }, { zone: 'Asia/Manila' }));

  test('when the list does not come it says so, and that it did not find a name only when it looked', () => visit(async (page) => {
    await page.type('#search', 'berlin');
    await says(page, '.found-none', 'The list of names did not load. Try again.');
    await pause(500); // the last letter has had its answer too
    page.repair();
    await type(page, 'berlin', 'Berlin');
    await page.evaluate(() => { document.querySelector('#search').value = ''; });
    await page.type('#search', 'xyzxyz');
    await says(page, '.found-none', 'We did not find this name. The search knows towns with 15,000 people or more. For a smaller one, tap it on the map.');
  }, { fail: /towns\/search|ph\/towns/ }));

  const SCREENS = [{ width: 320, height: 568 }, { width: 360, height: 640 }, PHONE, { width: 640, height: 360 }, { width: 844, height: 390 }, { width: 768, height: 1024 }, { width: 1024, height: 768 }, COMPUTER, { width: 2240, height: 1260 }];
  test('on every screen each control can be pressed and no word is cut, with a long row, an open place and the introduction', () => visit(async (page) => {
    /** check() on every screen. */
    const everywhere = async (what, check) => {
      for (const size of SCREENS) {
        await page.setViewport(size);
        await pause(250);
        await soon(async () => assert.deepEqual(...await check(), `${what}, ${size.width} x ${size.height}`));
      }
    };
    // When the row can be pushed, some of its names lie outside, and an arrow says so.
    const free = async () => { const names = await page.$$eval('.networks.long label:not(.apart)', (all) => all.map((one) => one.textContent)); return (await hidden(page)).filter((one) => !names.includes(one)); };
    const isFree = async () => [[await cut(page), await free(), await touching(page)], [[], [], []]];
    await everywhere('the introduction', async () => [[await cut(page), await page.$eval('#welcome', (one) => {
      one.scrollTop = one.scrollHeight;
      const { bottom, top } = one.querySelector('.ways').getBoundingClientRect();
      return top >= 0 && bottom <= innerHeight + 1 && one.scrollWidth <= one.clientWidth;
    })], [[], true]]);
    await press(page, 'See Basel');
    await place(page, 'Basel');
    await everywhere('the place', isFree);
    await page.click('#panel .heading button');
    await page.waitForSelector('#panel', { hidden: true });
    await everywhere('the map', isFree);
  }, { ...COMPUTER, closed: false, hash: `#network=home&${at(PLACES.basel)}` }));

  test('on a phone a town has its streets, and the area of its speed is in sight', () => Promise.all(LOW_STRIPS.map((size) => visit(async (page) => {
    const { lat, lon, mobile: [figures] } = PLACES.berlin;
    await place(page, 'Berlin');
    await soon(async () => {
      const { zoom, pin, share } = await inSight(page, [lon, lat], squareBox(squareKey(lat, lon, figures)), size);
      assert.ok(zoom >= 11.5 && pin && share > 0.8, `${size.width} x ${size.height}: ${JSON.stringify({ zoom, pin, share })}`);
    });
  }, { ...size, hash: `#network=speed&${at(PLACES.berlin)}` }))));

  test('three long names stay in one line at the top, with Speed in sight, and every answer in the panel has only one', () => visit(async (page) => {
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

  test('a browser that is too old says so in words that are true, and one that cannot draw still has the search and the places', async () => {
    await Promise.all([
      visit(async (page) => {
        await says(page, '#loading', 'This browser is too old for this map.');
        assert.equal(await page.$('#loading button'), null);
        assert.match(await text(page, '#bar'), /^Mobile Signal Map/);
      }, { before: () => { delete window.DecompressionStream; }, map: false }),
      visit(async (page) => {
        await says(page, '#loading', 'This browser cannot draw the map. You can still search a place.');
        await type(page, 'berlin', 'Berlin');
        await page.keyboard.press('Enter');
        assert.match((await place(page, 'Berlin'))[en.map.speed.title.mobile], /280 Mbps/);
        await type(page, 'deutschland', 'Deutschland');
        await page.keyboard.press('Enter');
        await says(page, '#message', 'Germany: search your town.'); // there is nothing to tap
        assert.deepEqual(await page.$$eval('.networks, #foot', (all) => all.map((one) => one.hidden)), [true, true]); // they do nothing without a map
        assert.doesNotMatch(await text(page, 'body'), /Loading/);
      }, { before: () => { const get = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function (kind, ...more) { return /webgl/.test(kind) ? null : get.call(this, kind, ...more); }; }, map: false }),
    ]);
  });

  test('without internet the world opens again with the place that somebody has seen, and going to the other face says what is wrong', () => website(async ({ page, show, kept, down }) => {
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
    await says(page, '#message', 'The map did not load.');
  }, { small: true, zone: 'Europe/Berlin' }));
});
