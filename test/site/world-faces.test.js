// Browser tests for the network buttons and for switching between the Philippine and world maps, with the test data of small-world.js.
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { isOurs } from '../../site/js/country.js';
import { noChrome } from '../needs.js';
import { at, buttons, face, isAt, others, row, turn, visit } from './abroad.js';
import { cut, touching } from './fits.js';
import { PLACES } from './small-world.js';
import { AT_ONCE, COMPUTER, PHONE, en, hash, painted, pause, pick, place, press, says, soon, text, type } from './visit.js';

describe('network buttons and map modes', { skip: noChrome, concurrency: AT_ONCE }, () => {
  test('the selected network is kept where available, and the map shows speed elsewhere', () => visit(async (page) => {
    await row(page, 'O2', 'Telekom', 'Vodafone');
    await pick(page, 'vodafone');
    await says(page, '#legend h2', 'Vodafone, estimated 4G signal');
    assert.ok(await painted(page, 'signal-2') + await painted(page, 'signal-1') > 500);
    const chosen = () => page.$eval('[name=network]:checked', ({ value }) => value);
    await type(page, 'prague', 'Prague');
    await page.keyboard.press('Enter');
    await place(page, 'Prague');
    await row(page, 'O2', 'Vodafone');
    assert.equal(await chosen(), 'vodafone');
    await type(page, 'jakarta', 'Jakarta');
    await page.keyboard.press('Enter');
    await place(page, 'Jakarta');
    await row(page, 'Telkomsel');
    assert.equal(await chosen(), 'speed');
    await soon(async () => assert.match(await hash(page), /^#network=speed/));
    await type(page, 'berlin', 'Berlin');
    await page.keyboard.press('Enter');
    await place(page, 'Berlin');
    await row(page, 'O2', 'Telekom', 'Vodafone');
    assert.equal(await chosen(), 'vodafone');
    await soon(async () => assert.match(await hash(page), /^#network=vodafone/));
  }, { hash: `#network=speed&map=8/${PLACES.berlin.lat}/${PLACES.berlin.lon}` }));

  test('when zoomed out, the map shows speed with a message, and the network returns when zoomed in', () => visit(async (page) => {
    await row(page, 'O2', 'Telekom', 'Vodafone');
    for (let i = 0; i < 9; i++) await page.click('.zoom button:last-child');
    await says(page, '.networks', 'Zoom in to see networks');
    await says(page, '#message', 'Zoom in to see networks. Only speed is shown at this zoom level.');
    assert.equal(await page.$eval('[name=network]:checked', ({ value }) => value), 'speed');
    for (let i = 0; i < 9; i++) await page.click('.zoom button:first-child');
    await row(page, 'O2', 'Telekom', 'Vodafone');
    assert.equal(await page.$eval('[name=network]:checked', ({ value }) => value), 'telekom');
    await soon(async () => assert.equal(await text(page, '#message'), ''));
    await page.click('.brand'); // moves to the visitor's region, which has other networks
    await says(page, '#message', 'Telekom isn’t available here. Showing speed instead.');
  }, { ...COMPUTER, zone: 'America/Chicago', hash: `#network=telekom&map=11/${PLACES.berlin.lat}/${PLACES.berlin.lon}` }));

  test("countries without networks do not show their neighbors' buttons, and the legend mentions such countries", () => Promise.all([
    visit(async (page) => {
      await says(page, '.networks .hint', 'Networks aren’t shown here');
      assert.deepEqual([await buttons(page), await cut(page)], [['Speed'], []]);
      await press(page, 'About this map');
      await says(page, '#panel', 'because of an armed conflict or attacks on cell towers: Sudan and Ukraine.');
    }, { width: 320, height: 568, hash: '#network=speed&map=5/49.2/30.3' }), // 130 km from Kyiv and 270 km from Chisinau
    visit(async (page) => {
      await row(page, 'Orange');
      await pick(page, 'orange');
      await says(page, '#legend', 'Some countries aren’t shown, see About this map.');
    }, { hash: '#network=speed&map=5/47.2/28.9' }),
    visit(async (page) => {
      await says(page, '#legend h2', 'Globe, estimated 4G signal');
      assert.doesNotMatch(await text(page, '#legend'), /aren’t shown/);
    }, { zone: 'Asia/Manila', hash: '#network=globe' }),
  ]));

  test('the legend only explains gray areas if the whole view has the same reason', () => Promise.all([[5, 37.6, en.world.grey.far], [7.5, 37.6, en.world.grey.stopped], [7.5, 39.5, en.world.grey.far], [7.5, 45, en.world.grey.few]].map(([zoom, lon, words]) => visit(async (page) => {
    await soon(async () => assert.equal(await text(page, '#legend .none span'), words, `${zoom}/${lon}`));
  }, { hash: `#network=speed&map=${zoom}/${PLACES.moscow.lat}/${lon}` }))));

  test('long rows of networks scroll, with an arrow, and keep Speed and the selected network visible', () => Promise.all([{ width: 360, height: 640 }, PHONE].map((size) => visit(async (page) => {
    await soon(async () => assert.equal((await buttons(page)).length, 10));
    const look = () => page.evaluate(() => {
      const row = document.querySelector('.networks');
      const [box, speed, chosen] = [row, row.querySelector('.apart'), row.querySelector(':checked').parentElement].map((one) => one.getBoundingClientRect());
      return { high: box.height, wide: box.right <= innerWidth, speed: speed.left > box.left && speed.right <= box.right + 5, chosen: chosen.left >= box.left && chosen.right <= speed.left + 1, more: getComputedStyle(row.querySelector('.more')).display !== 'none', at: row.scrollLeft };
    });
    const first = await look();
    assert.deepEqual([first.high < 56, first.wide, first.speed, first.more, first.at], [true, true, true, true, 0]);
    await page.click('.networks .more');
    await soon(async () => assert.ok((await look()).at > 50));
    await pick(page, 'vodafone'); // the last one
    await soon(async () => { const { chosen, speed } = await look(); assert.deepEqual([chosen, speed], [true, true]); });
    assert.deepEqual([await cut(page), await touching(page)], [[], []]);
  }, { ...size, hash: `#network=speed&map=11/${PLACES.basel.lat}/${PLACES.basel.lon}` }))));

  test('networks with the same name in both modes stay selected and show their own map', () => visit(async (page) => {
    await row(page, 'Smart');
    assert.ok(await painted(page, 'signal-1') > 500);
    await turn(page, 'Philippines');
    await says(page, '#legend h2', 'Smart, estimated 4G signal');
    await soon(async () => assert.ok(await painted(page, 'signal-1') > 500));
  }, { hash: `#network=smart&map=9/${PLACES.phnompenh.lat}/${PLACES.phnompenh.lon}` }));

  test('switching modes repeatedly leaves no colors, names or texts behind', () => visit(async (page) => {
    const shot = async () => { await page.evaluate(() => document.activeElement.blur()); await page.mouse.move(800, 5); await page.waitForNetworkIdle(); await pause(700); return page.screenshot({ encoding: 'base64' }); };
    const key = () => page.$$eval('#legend .steps b', (all) => all.map((one) => one.textContent));
    await face(page, 'World');
    await page.click('.brand');
    await pause(1500);
    const world = await shot();
    let first;
    for (let round = 0; round < 4; round++) {
      await turn(page, 'Philippines');
      await row(page, 'DITO', 'Globe', 'Smart');
      assert.deepEqual([await key(), await page.title(), await isAt(page, '/ph.html')], [['5', '20', '50', '100'], en.map.title, true]);
      const now = await shot();
      first ??= now;
      assert.ok(await others(page, now, first) < 50, `the Philippines, round ${round}`);
      await turn(page, 'World');
      await row(page, 'O2', 'Telekom', 'Vodafone');
      assert.deepEqual([await key(), await page.title(), await isAt(page, '/')], [['20', '50', '100', '200'], en.world.title, true]);
      assert.ok(await others(page, await shot(), world) < 50, `the world, round ${round}`);
    }
  }, COMPUTER));

  test('links open places of the other mode with all data and a way back', async () => {
    await Promise.all([
      visit(async (page) => {
        const said = await place(page, 'Bgy. 48 - Bagong Abre');
        assert.match(said[en.map.speed.title.mobile], /70 Mbps/);
        await face(page, 'Philippines');
        assert.equal(await isAt(page, '/ph.html'), true);
        await page.click('#panel .heading button');
        await press(page, 'Back to your region');
        await face(page, 'World');
        await soon(async () => assert.ok((await buttons(page)).includes('Telekom')));
      }, { hash: '#network=speed&place=13.01,123.01' }),
      visit(async (page) => {
        await place(page, 'Berlin');
        await face(page, 'World');
        assert.equal(await isAt(page, '/'), true);
        await page.click('#panel .heading button');
        await press(page, 'Back to the Philippines');
        await face(page, 'Philippines');
        await row(page, 'DITO', 'Globe', 'Smart');
      }, { zone: 'Asia/Manila', path: 'ph.html', map: true, hash: `#network=speed&${at(PLACES.berlin)}` }),
      visit(async (page) => { await place(page, 'Legazpi City'); await face(page, 'Philippines'); }, { hash: '#network=speed&town=0500506000' }),
    ]);
  });

  test('visitors in Manila only load world data after zooming out', async () => {
    const asked = [];
    await visit(async (page) => {
      await page.waitForNetworkIdle();
      assert.deepEqual(asked.filter((url) => /world|towns\.js|there\.js/.test(url)), []);
      assert.equal(await isAt(page, '/ph.html'), true);
      await page.click('.zoom button:last-child');
      await face(page, 'World');
      await row(page, 'DITO', 'Globe', 'Smart'); // after zooming out a little, the networks at the center are still the same
      await pick(page, 'globe');
      await soon(async () => assert.ok(await painted(page, 'signal-2') > 300));
      await pick(page, 'speed');
      await soon(async () => assert.ok(await painted(page, 'signal-2') < 20));
      await press(page, 'Back to the Philippines');
      await face(page, 'Philippines');
      await page.waitForNetworkIdle();
      asked.length = 0;
      for (let i = 0; i < 4; i++) { await page.click('.zoom button:first-child'); await pause(500); }
      assert.deepEqual(asked.filter((url) => /data\/.*world/.test(url)), []);
      await face(page, 'Philippines');
    }, { ...COMPUTER, zone: 'Asia/Manila', asked });
  });

  for (const [name, options, color] of [['the world', { hash: `#network=o2&map=9/${PLACES.berlin.lat}/${PLACES.berlin.lon}` }, 'signal-2'], ['the Philippines', { hash: '#network=globe&map=8/14.6/121', zone: 'Asia/Manila' }, 'signal-2']]) {
    test(`recovers from a lost WebGL context in ${name}`, () => visit(async (page) => {
      const before = await painted(page, color);
      assert.ok(before > 500, `${before}`);
      await page.evaluate(async () => {
        const chip = document.querySelector('#map canvas').getContext('webgl2').getExtension('WEBGL_lose_context');
        chip.loseContext();
        await new Promise((resolve) => setTimeout(resolve, 500));
        chip.restoreContext();
      });
      await soon(async () => assert.ok(Math.abs(await painted(page, color) - before) < before / 20));
      await turn(page, name === 'the world' ? 'Philippines' : 'World');
      await soon(async () => assert.ok(await painted(page, 'land') > 5000));
    }, options));
  }

  test('About describes the world map, lists the countries without networks and has all credits', () => visit(async (page) => {
    await press(page, 'About this map');
    await says(page, '#panel', 'Sources');
    const words = await text(page, '#panel');
    assert.doesNotMatch(words, /undefined|null|\{/);
    for (const part of ['in 6 to 9 of 10 locations', 'attacks on cell towers: Sudan and Ukraine.', 'They also aren’t shown in Russia, Belarus, Iran, Cuba and North Korea', 'wrong too often in Angola, which only show “4G likely”.', 'marked on the map.', 'Borders and names', 'GeoNames, CC BY 4.0', 'Natural Earth']) assert.ok(words.includes(part), part);
    assert.doesNotMatch(words, /157 test locations|TM and GOMO/); // only applies to the Philippines
  }, COMPUTER));
});

test('isOurs() includes all corners of the Philippines and none of its neighbors', () => {
  for (const [lon, lat] of [[120.98, 14.6], [121.95, 20.4], [117.06, 8], [119.8, 5.05], [125.6, 7.07], [114.28, 11.05]]) assert.equal(isOurs([lon, lat]), true, `${lat}, ${lon}`);
  for (const [lon, lat] of [[116.07, 5.98], [121.5, 25], [124.84, 1.49], [106.8, -6.2], [13.4, 52.5]]) assert.equal(isOurs([lon, lat]), false, `${lat}, ${lon}`);
  assert.deepEqual([isOurs([112.5, 10], true), isOurs([112.5, 10]), isOurs([116.07, 5.98], true)], [true, false, false]); // with `true`, the West Philippine Sea is included beyond the line
});
