// Browser tests for the main flows: first visit, search, opening and sharing places, and going offline.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, test } from 'node:test';
import { noWorld, root, skip } from '../needs.js';
import { PARTS } from './parts.js';
import { AT_ONCE, COMPUTER, MOST_BYTES, SAMBAG, drawn, follow, hash, pause, pick, place, press, says, soon, text, type, visit } from './visit.js';

const isOpen = (page) => page.evaluate(() => Boolean(document.querySelector('#welcome')?.open));

describe('main flows', { skip, concurrency: AT_ONCE }, () => {
  test('first visit shows the welcome dialog and loads less than 600 KB', async () => {
    const asked = [];
    await visit(async (page) => {
      assert.equal(await isOpen(page), true);
      await page.waitForNetworkIdle();
      const files = asked.filter((one) => one.startsWith('http://127.0.0.1')).map((one) => new URL(one).pathname);
      assert.deepEqual(files.filter((file) => /grid\/(dito|globe|smart)|works\/|5g\/|names|towns|town\/|home|world/.test(file)), []);
      assert.ok(files.includes('/data/ph/grid/land.bin.gz') && files.includes('/data/ookla/mobile/far/ph.json'));
      const sizes = new Map(await page.evaluate(() => performance.getEntriesByType('resource').filter(({ name }) => name.startsWith(location.origin)).map(({ name, encodedBodySize }) => [name, encodedBodySize])));
      const bytes = [...sizes.values()].reduce((sum, one) => sum + one, 0);
      assert.ok(bytes < MOST_BYTES, `${bytes} ${JSON.stringify([...sizes])}`);
      assert.equal(await page.evaluate(() => window.asked), 0); // doesn't request the location on its own
    }, { closed: false, asked });
  });

  test('first visit abroad loads less than 600 KB before the map has colors', { skip: noWorld }, () => Promise.all(['Europe/Berlin', 'Africa/Nairobi', 'Etc/UTC'].map((zone) => visit(async (page) => {
    const far = '/data/ookla/world/mobile/far.bin.gz'; // has the first colors. On slow computers it's listed shortly after the map is drawn
    const all = await soon(async () => {
      const files = await page.evaluate((far) => {
        const files = performance.getEntriesByType('resource').filter(({ name }) => name.startsWith(location.origin)).map(({ name, encodedBodySize, responseEnd }) => ({ file: new URL(name).pathname, size: encodedBodySize, end: responseEnd }));
        const until = Math.max(window.coloured, files.find(({ file }) => file === far)?.end ?? 0);
        return files.filter(({ end }) => end <= until).map(({ file, size }) => [file, size]);
      }, far);
      assert.ok(files.some(([file]) => file === far), zone);
      return files;
    });
    const files = [...new Map(all)]; // removes the duplicate of a preloaded file
    assert.deepEqual(files.filter(([file]) => /data\/ph/.test(file)), []);
    // The button names load in parallel and block nothing, but on slow computers they can finish first.
    const [beside, needed] = [true, false].map((is) => files.filter(([file]) => file.startsWith('/data/world/signal/here/') === is));
    assert.ok(beside.reduce((sum, [, one]) => sum + one, 0) < 20_000, `${zone}: ${JSON.stringify(beside)}`);
    const bytes = needed.reduce((sum, [, one]) => sum + one, 0);
    assert.ok(bytes < MOST_BYTES, `${zone}: ${bytes} ${JSON.stringify(files)}`);
  }, { closed: false, zone, before: () => {
    // The loading screen is removed when the map gets its colors.
    new MutationObserver((_, watch) => { if (document.body && !document.querySelector('#loading') && document.querySelector('#legend')) { window.coloured = performance.now(); watch.disconnect(); } }).observe(document, { childList: true, subtree: true });
  } }))));

  test('"Use my location" shows the barangay and keeps the exact position out of the URL', () => visit(async (page) => {
    await press(page, 'Use my location');
    const said = await place(page, 'Sambag I');
    assert.deepEqual(Object.keys(said), PARTS);
    assert.deepEqual(await page.$$eval('.strength tr', (rows) => rows.map((row) => row.innerText.replace(/\s+/g, ' ').trim())), ['DITO Tower nearby', 'Globe Good signal likely', 'Smart Good signal likely']);
    assert.equal(await page.$eval('.strength + p', (one) => one.textContent), 'Estimated from tower data up to March 2024. “Good signal likely” was correct in 67% of 157 test locations. Don’t use it to compare networks. Most DITO towers are missing from the data.');
    assert.equal(await page.$('.strength + p + p'), null); // a single note
    assert.match(said['Mobile speed'], /110 Mbps download 11 Mbps upload 974 tests in and around Sambag I, all networks, July to September 2026\. Speedtest by Ookla, CC BY-NC-SA 4\.0 Cebu City average: 120 Mbps download\.$/);
    assert.match(said['Wi-Fi speed'], /180 Mbps download 180 Mbps upload 3,409 tests in and around Sambag I, all providers/);
    assert.match(said['Home internet providers'], /In parts of Cebu: RED Fiber\. In many parts of the country: Converge, Globe At Home, PLDT Home, Starlink\./);
    assert.doesNotMatch(said['Home internet providers'], /Mbps/);
    await pause(1000); // the map moves and updates the URL
    assert.equal(await page.evaluate(() => window.asked), 1);
    assert.match(await hash(page), /place=/);
    assert.doesNotMatch(await hash(page), /10\.3019|10\.3020|123\.8941/);
  }, { closed: false, streets: true })); // once with everything a visitor loads

  test('a position at the edge of a barangay is not revealed by the map position in the URL', () => visit(async (page) => {
    await press(page, 'Use my location');
    await place(page, 'Lahug');
    await pause(1500);
    assert.match(await hash(page), /map=[\d.]+\/\d+\.\d\d\/\d+\.\d\d&place=/); // about a kilometer
  }, { closed: false, width: 360, height: 640, me: { latitude: 10.3436, longitude: 123.8927 } }));

  test('finds and opens a barangay', () => visit(async (page) => {
    assert.deepEqual((await type(page, 'brgy sambag i', 'Sambag I'))[0], ['Sambag I', 'Cebu City, Cebu']);
    await page.keyboard.press('Enter');
    assert.deepEqual(Object.keys(await place(page, 'Sambag I')), PARTS);
    assert.match(await hash(page), /place=/); // makes the URL shareable
  }));

  test('full country names rank above barangays that only start with them, and below a town of the same name', { skip: noWorld }, () => visit(async (page) => {
    const first = async (typed, wanted) => {
      await type(page, typed, wanted[0][0]);
      await soon(async () => assert.deepEqual((await page.$$eval('#found li', (all) => all.map((one) => [...one.children].map(({ textContent }) => textContent)))).slice(0, wanted.length), wanted));
    };
    await first('india', [['India', 'Show on the map'], ['Indiana', 'Bambang, Nueva Vizcaya']]);
    await first('panama', [['Panama', 'Show on the map']]); // there are more matching barangays than result lines
    await first('mexico', [['Mexico', 'Pampanga'], ['Mexico', 'Show on the map'], ['Acli', 'Mexico, Pampanga']]);
  }));

  test('searching for a network that is not available here explains how to find it', { skip: noWorld }, () => visit(async (page) => {
    assert.deepEqual((await type(page, 'AT&T', 'AT&T'))[0], ['AT&T', 'AT&T is a mobile network. Search for a town first, then choose the network at the top.']);
    await page.keyboard.press('Enter');
    await says(page, '#message', 'AT&T is a mobile network.');
    assert.equal(await page.$eval('#panel', ({ hidden }) => hidden), true);
  }, { zone: 'Europe/London' }));

  test('searching for TNT selects Smart and explains why', () => visit(async (page) => {
    assert.deepEqual((await type(page, 'tnt', 'TNT'))[0], ['TNT', 'TNT uses Smart’s network.']);
    await page.keyboard.press('Enter');
    await says(page, '#legend h2', 'Smart, estimated 4G signal');
    assert.match(await hash(page), /^#network=smart/);
    await says(page, '#message', 'TNT uses Smart’s network. Showing Smart.');
    await pick(page, 'globe');
    await soon(async () => assert.equal(await text(page, '#message'), '')); // cleared when another map is selected
  }));

  test('Converge shows its area without a speed, and a button for the Wi-Fi speed map', () => visit(async (page) => {
    assert.deepEqual((await type(page, 'converge', 'Converge'))[0], ['Converge', 'Home internet']);
    await page.keyboard.press('Enter');
    await says(page, '#panel', 'Available in many parts of the country.');
    const words = await text(page, '#panel');
    assert.match(words, /There’s no open data on Converge’s speed by area/);
    assert.doesNotMatch(words, /Mbps/);
    assert.match(await page.$eval('#panel a', ({ href }) => href), /^https:\/\/www\.convergeict\.com/);
    await press(page, 'Show Wi-Fi speed on the map');
    assert.match(await hash(page), /^#network=home/);
    assert.equal(await page.$eval('#panel', ({ hidden }) => hidden), true);
  }));

  test('all four buttons have their own legend and map', () => visit(async (page) => {
    const looks = new Set();
    for (const [value, title] of [['dito', 'DITO, estimated 4G signal'], ['globe', 'Globe, estimated 4G signal'], ['smart', 'Smart, estimated 4G signal'], ['speed', 'Average speed in Mbps on mobile data']]) {
      await pick(page, value);
      await says(page, '#legend h2', title);
      assert.ok((await hash(page)).startsWith(`#network=${value}&`));
      await page.waitForNetworkIdle();
      looks.add(await (await page.$('#map')).screenshot({ encoding: 'base64' }));
    }
    assert.equal(looks.size, 4);
  }));

  test('mobile and Wi-Fi speed have their own steps and colors, and the choice is saved', () => visit(async (page) => {
    const steps = () => page.evaluate(() => [...document.querySelectorAll('#legend .steps li')].map((one) => [one.children[1].textContent, getComputedStyle(one.firstChild).backgroundColor])); // read in one call, because the legend can be redrawn at any time
    const mobile = await steps();
    await page.focus('[name=set]:checked');
    await page.keyboard.press('ArrowRight');
    assert.equal(await page.evaluate(() => document.activeElement.value), 'home'); // focus stays in place
    const home = await steps();
    assert.deepEqual([mobile[0][0], home[0][0]], ['Under 5', 'Under 25']);
    assert.equal(new Set([...mobile, ...home].map(([, color]) => color)).size, 10);
    await says(page, '#legend', 'all providers combined. Includes offices and shops.');
    assert.match(await hash(page), /^#network=home/);
    await page.evaluate(() => { history.replaceState(null, '', './'); });
    await page.reload({ waitUntil: 'domcontentloaded' });
    await drawn(page);
    assert.equal(await page.$eval('[name=set]:checked', ({ value }) => value), 'home');
    assert.equal(await page.$eval('[name=network]:checked', ({ value }) => value), 'speed');
  }, COMPUTER));

  test('places without data say "Not enough data", not "no signal" or "no 5G"', () => visit(async (page) => {
    const { '5G': fiveg, ...others } = await place(page);
    const [first] = Object.values(others);
    assert.match(first, /^Not enough 4G data .*Ookla’s data has no mobile speed test of 1 Mbps or more within 2 km from October 2025 to September 2026\. You may still get a signal\.$/);
    assert.match(fiveg, /^5G There’s no data on 5G here\. It may still be available\. Official lists: DITO, TM \(Globe\), Smart$/);
  }, { hash: '#network=globe&place=17.05,122.05' }));

  test('a barangay on the DITO list shows the date and a link, and the list can be removed', async () => {
    const at = '#network=dito&place=13.78302,121.06819';
    await visit(async (page) => {
      const said = (await place(page, 'Alangilan'))['5G'];
      assert.match(said, /^5G DITO This barangay is on DITO’s 5G list Globe /);
      await page.evaluate(() => document.querySelector('.fiveg summary').click());
      assert.match(await text(page, '.fiveg tr'), /^DITO This barangay is on DITO’s 5G list 5G list, unchanged since March 2025$/);
      assert.equal(await page.$eval('.fiveg a', ({ href }) => href), 'https://dito.ph/network-coverage/5g');
    }, { hash: at });
    const facts = JSON.parse(readFileSync(join(root, 'data/ph/5g/facts.json')));
    facts.sources = facts.sources.filter(({ id }) => id !== 'dito-list');
    await visit(async (page) => assert.match((await place(page, 'Alangilan'))['5G'], /^5G DITO No data Globe /), { hash: at, swap: { '5g/facts.json': JSON.stringify(facts) } });
  });

  test('a shared link shows the welcome dialog first, then the place', () => visit(async (page) => {
    await says(page, '#welcome h2', 'Mobile signal in Sambag I');
    assert.deepEqual(await page.$$eval('#welcome .ways button', (all) => all.map((one) => [one.textContent, one.classList.contains('main')])), [['Show Sambag I', true], ['Use my location', false]]);
    await press(page, 'Show Sambag I');
    assert.deepEqual(Object.keys(await place(page, 'Sambag I')), PARTS);
    assert.ok((await hash(page)).startsWith('#network=globe&'));
    assert.equal(await page.evaluate(() => window.asked), 0);
  }, { closed: false, hash: `#network=globe${SAMBAG}` }));

  test('without the data files, the page shows an error and can be reloaded', () => visit(async (page) => {
    await says(page, '#loading', 'The signal data didn’t load.');
    assert.match(await text(page, '#bar'), /^Mobile Signal Map/);
    page.repair();
    await press(page, 'Reload the page');
    await drawn(page);
  }, { fail: /\/data\//, map: false }));

  test('going offline shows an error instead of wrong data, and retrying works', () => visit(async (page) => {
    await page.waitForNetworkIdle();
    await type(page, 'sambag i', 'Sambag I');
    await page.setOfflineMode(true);
    await page.keyboard.press('Enter');
    await says(page, '#message', 'You’re offline. Places you’ve already opened still work.');
    await page.touchscreen.tap(195, 400);
    await pause(500);
    await says(page, '#message', 'You’re offline.');
    assert.equal(await page.$eval('#panel', ({ hidden }) => hidden), true);
    await pick(page, 'speed');
    await says(page, '#message', 'The speed data didn’t load.');
    await page.setOfflineMode(false);
    await press(page, 'Try again');
    await page.waitForFunction(() => document.querySelector('#message').textContent === '');
    await page.touchscreen.tap(195, 400);
    await place(page);
    assert.equal(await text(page, '#message'), '');
  }, { hash: '#network=globe&map=11/10.32/123.89' }));

  test('Back closes an open place before leaving the page, and Forward reopens it', () => visit(async (page) => {
    const before = await page.evaluate(() => history.length);
    await type(page, 'sambag i', 'Sambag I');
    await page.keyboard.press('Enter');
    await place(page, 'Sambag I');
    await type(page, 'lipa city', 'Lipa City');
    await page.keyboard.press('Enter'); // another place, but no new history entry
    await place(page, 'Lipa City');
    assert.equal(await page.evaluate(() => history.length), before + 1);
    await page.evaluate(() => history.back());
    await page.waitForSelector('#panel', { hidden: true });
    assert.doesNotMatch(await hash(page), /place=|town=/);
    assert.equal(await page.$('#loading'), null); // still the same page
    await page.evaluate(() => history.forward());
    await place(page, 'Lipa City');
  }));

  test('closing a place leaves no history entry behind', () => visit(async (page) => {
    await place(page, 'Sambag I');
    await page.click('#panel .heading button');
    await page.waitForFunction(() => !location.hash.includes('place=') && !history.state.panel);
    assert.equal(await page.$eval('#panel', ({ hidden }) => hidden), true);
  }, { hash: `#network=globe${SAMBAG}` }));

  test('another link in the same tab opens its place and network', () => visit(async (page) => {
    await place(page, 'Sambag I');
    await follow(page, '#network=smart&place=13.78302,121.06819');
    await place(page, 'Alangilan');
    await says(page, '#legend h2', 'Smart');
    assert.match(await hash(page), /^#network=smart&.*place=13\.78302,121\.06819$/);
  }, { hash: `#network=globe${SAMBAG}` }));

  test('a link to a city opens the city instead of the barangay at its center', () => visit(async (page) => {
    await says(page, '#welcome h2', 'Mobile signal in Lipa City');
    await press(page, 'Show Lipa City');
    await place(page, 'Lipa City');
    assert.match(await hash(page), /&town=0401014000$/);
  }, { closed: false, hash: '#network=globe&town=0401014000' }));

  test('invalid links open the whole country', () => visit(async (page) => {
    assert.equal(await page.$eval('#panel', ({ hidden }) => hidden), true);
    assert.equal(await page.$eval('#map', ({ hidden }) => hidden), false);
    assert.equal(await text(page, '#face'), 'Philippines');
    // The rest are parsed by the same function without loading anything.
    for (const at of ['#place=95,123.89', '#map=12/95/123.89', '#map=x/10/123&place=10', '#map=-3/10/123', '#town=lipa']) {
      const { sent, startsAbroad } = await page.evaluate(async (at) => {
        history.replaceState(history.state, '', at);
        const { sent, startsAbroad } = await import(new URL(`js/start.js?${at.slice(1)}`, location.href).href);
        return { sent, startsAbroad };
      }, at);
      assert.deepEqual([sent.view, sent.place, sent.code, startsAbroad], [null, null, undefined, false], at);
    }
  }, { hash: '#place=123.89176,10.30086' }));

  test('late responses do not replace what was opened in the meantime', async () => {
    await Promise.all([
      visit(async (page) => {
        await press(page, 'About this map');
        await type(page, 'lipa city', 'Lipa City');
        await page.keyboard.press('Enter');
        await says(page, '#panel h2', 'Lipa City');
        page.release();
        await place(page, 'Lipa City');
        await pause(1000);
        assert.equal(await text(page, '#panel h2'), 'Lipa City');
      }, { hold: /works\/works\.json/, map: true }),
      ...[true, false].map((allow) => visit(async (page) => {
        await page.click('.locate');
        await says(page, '#message', 'Finding your location');
        await type(page, 'lipa city', 'Lipa City');
        await page.keyboard.press('Enter');
        await place(page, 'Lipa City');
        await page.evaluate(() => window.answer());
        await pause(1000);
        assert.equal(await text(page, '#panel h2'), 'Lipa City');
        assert.equal(await text(page, '#message'), '');
      }, { slow: true, allow })),
    ]);
  });

  test('a location request can be canceled, and a late position does not move the map', () => visit(async (page) => {
    await page.click('.locate');
    await says(page, '#message', 'Finding your location');
    await page.click('.brand');
    await soon(async () => assert.equal(await text(page, '#message'), ''));
    await page.evaluate(() => window.answer());
    await pause(500);
    assert.equal(await page.$eval('#panel', (one) => one.hidden), true);
  }, { slow: true }));

  test('on a slow connection, "Showing Smart" only appears once the map has loaded', () => visit(async (page) => {
    await type(page, 'tnt', 'TNT');
    await page.keyboard.press('Enter');
    await says(page, '#message', 'TNT uses Smart’s network. Loading Smart');
    page.release();
    await says(page, '#message', 'TNT uses Smart’s network. Showing Smart.');
    await page.click('#message button'); // it covers part of the map, so it can be closed
    assert.equal(await text(page, '#message'), '');
  }, { hold: /grid\/smart/, map: true }));

  test('"Try again" reloads the signal data', () => visit(async (page) => {
    await says(page, '#message', 'The signal data didn’t load.');
    page.repair();
    await press(page, 'Try again');
    await page.waitForFunction(() => document.querySelector('#message').textContent === '');
  }, { hash: '#network=smart', fail: /grid\/smart/ }));

  test('well-known areas move the map and ask for the exact place', () => visit(async (page) => {
    assert.deepEqual((await type(page, 'bgc', 'BGC'))[0], ['BGC', 'Area in Taguig City, Metro Manila']);
    await page.keyboard.press('Enter');
    await says(page, '#message', 'BGC: tap a place on the map for details.');
    await page.waitForFunction(() => /map=1[34]\.\d\/14\.5[45]\d*\/121\.05/.test(location.hash));
    await page.touchscreen.tap(195, 400);
    await place(page);
    assert.match(await text(page, '#panel .heading'), /Barangay in (Taguig|Makati) City, Metro Manila/);
  }));

  test('"wifi" and "5g" have their own search results', () => visit(async (page) => {
    assert.deepEqual((await type(page, 'wifi', 'Wi-Fi speed map'))[0], ['Wi-Fi speed map', 'All providers combined']);
    await page.keyboard.press('Enter');
    assert.match(await hash(page), /^#network=home/);
    await page.type('#search', '5G');
    await says(page, '.found-none', 'Open a place to see its 5G data.');
  }));
});
