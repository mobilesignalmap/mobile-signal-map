// The main ways through the page, in Chrome: how people come in, look for something, and what they see when the internet is gone.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, test } from 'node:test';
import { noWorld, root, skip } from '../needs.js';
import { PARTS } from './parts.js';
import { AT_ONCE, COMPUTER, MOST_BYTES, SAMBAG, drawn, follow, hash, pause, pick, place, press, says, soon, text, type, visit } from './visit.js';

const isOpen = (page) => page.evaluate(() => Boolean(document.querySelector('#welcome')?.open));

describe('the main ways', { skip, concurrency: AT_ONCE }, () => {
  test('a first visit: the introduction over the map, and less than 600 KB until the colours are there', async () => {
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
      assert.equal(await page.evaluate(() => window.asked), 0); // it does not ask for the location by itself
    }, { closed: false, asked });
  });

  test('a first visit abroad is as light: less than 600 KB from us until its colours are there', { skip: noWorld }, () => Promise.all(['Europe/Berlin', 'Africa/Nairobi', 'Etc/UTC'].map((zone) => visit(async (page) => {
    const far = '/data/ookla/world/mobile/far.bin.gz'; // has the first colours. On a busy computer it comes a moment after the map
    const all = await soon(async () => {
      const files = await page.evaluate((far) => {
        const files = performance.getEntriesByType('resource').filter(({ name }) => name.startsWith(location.origin)).map(({ name, encodedBodySize, responseEnd }) => ({ file: new URL(name).pathname, size: encodedBodySize, end: responseEnd }));
        const until = Math.max(window.coloured, files.find(({ file }) => file === far)?.end ?? 0);
        return files.filter(({ end }) => end <= until).map(({ file, size }) => [file, size]);
      }, far);
      assert.ok(files.some(([file]) => file === far), zone);
      return files;
    });
    const files = [...new Map(all)]; // one of them is asked for early, and then used
    assert.deepEqual(files.filter(([file]) => /data\/ph/.test(file)), []);
    // The names on the buttons come beside the colours. Nothing waits for them, but on a slow computer they can be there first.
    const [beside, needed] = [true, false].map((is) => files.filter(([file]) => file.startsWith('/data/world/signal/here/') === is));
    assert.ok(beside.reduce((sum, [, one]) => sum + one, 0) < 20_000, `${zone}: ${JSON.stringify(beside)}`);
    const bytes = needed.reduce((sum, [, one]) => sum + one, 0);
    assert.ok(bytes < MOST_BYTES, `${zone}: ${bytes} ${JSON.stringify(files)}`);
  }, { closed: false, zone, before: () => {
    // The mark of the page goes away in the moment in which the map gets its colours.
    new MutationObserver((_, watch) => { if (document.body && !document.querySelector('#loading') && document.querySelector('#legend')) { window.coloured = performance.now(); watch.disconnect(); } }).observe(document, { childList: true, subtree: true });
  } }))));

  test('"Use my location" in Sambag I: everything about the barangay in one order, and the exact position stays out of the address', () => visit(async (page) => {
    await press(page, 'Use my location');
    const said = await place(page, 'Sambag I');
    assert.deepEqual(Object.keys(said), PARTS);
    assert.deepEqual(await page.$$eval('.strength tr', (rows) => rows.map((row) => row.innerText.replace(/\s+/g, ' ').trim())), ['DITO Mast recorded near here', 'Globe Good signal likely', 'Smart Good signal likely']);
    assert.equal(await page.$eval('.strength + p', (one) => one.textContent), 'This does not show which network is stronger here.');
    assert.equal(await page.$eval('.strength + p + p', (one) => one.textContent), '“Good signal likely” was right in about 2 of 3 tested places in the Philippines.');
    assert.match(said['Measured mobile speed'], /110 Mbps download 11 Mbps upload 974 tests in and around Sambag I, all networks, July to September 2026\. Speedtest by Ookla, CC BY-NC-SA 4\.0 All of Cebu City: 120 Mbps download\.$/);
    assert.match(said['Measured speed at home and on other Wi-Fi'], /180 Mbps download 180 Mbps upload 3,409 tests in and around Sambag I, all companies/);
    assert.match(said['Home internet companies'], /in parts of Cebu, but maybe not here: RED Fiber\. .* in many parts of the country, but maybe not here: Converge, Globe At Home, PLDT Home, Starlink\./);
    assert.doesNotMatch(said['Home internet companies'], /Mbps/);
    await pause(1000); // the map moves, and writes where it is
    assert.equal(await page.evaluate(() => window.asked), 1);
    assert.match(await hash(page), /place=/);
    assert.doesNotMatch(await hash(page), /10\.3019|10\.3020|123\.8941/);
  }, { closed: false, streets: true })); // once with all that a visitor gets

  test('at the edge of a barangay a phone puts the own position at the edge of the map, and the address still does not give it away', () => visit(async (page) => {
    await press(page, 'Use my location');
    await place(page, 'Lahug');
    await pause(1500);
    assert.match(await hash(page), /map=[\d.]+\/\d+\.\d\d\/\d+\.\d\d&place=/); // about a kilometre
  }, { closed: false, width: 360, height: 640, me: { latitude: 10.3436, longitude: 123.8927 } }));

  test('a barangay in the search', () => visit(async (page) => {
    assert.deepEqual((await type(page, 'brgy sambag i', 'Sambag I'))[0], ['Sambag I', 'Cebu City, Cebu']);
    await page.keyboard.press('Enter');
    assert.deepEqual(Object.keys(await place(page, 'Sambag I')), PARTS);
    assert.match(await hash(page), /place=/); // so that it can be shared
  }));

  test('the whole name of a country stands above barangays that only begin like that, and below a town of ours with this very name', { skip: noWorld }, () => visit(async (page) => {
    const first = async (typed, wanted) => {
      await type(page, typed, wanted[0][0]);
      await soon(async () => assert.deepEqual((await page.$$eval('#found li', (all) => all.map((one) => [...one.children].map(({ textContent }) => textContent)))).slice(0, wanted.length), wanted));
    };
    await first('india', [['India', 'See all of it on the map'], ['Indiana', 'Bambang, Nueva Vizcaya']]);
    await first('panama', [['Panama', 'See all of it on the map']]); // more barangays begin like this than there are lines
    await first('mexico', [['Mexico', 'Pampanga'], ['Mexico', 'See all of it on the map'], ['Acli', 'Mexico, Pampanga']]);
  }));

  test('a network of another place stands above towns that only begin like that, and Enter says how to find it', { skip: noWorld }, () => visit(async (page) => {
    assert.deepEqual((await type(page, 'AT&T', 'AT&T'))[0], ['AT&T', 'AT&T is a mobile network. The networks change with the place: search a town, then choose one at the top.']);
    await page.keyboard.press('Enter');
    await says(page, '#message', 'AT&T is a mobile network.');
    assert.equal(await page.$eval('#panel', ({ hidden }) => hidden), true);
  }, { zone: 'Europe/London' }));

  test('TNT in the search leads to Smart and says why', () => visit(async (page) => {
    assert.deepEqual((await type(page, 'tnt', 'TNT'))[0], ['TNT', 'TNT uses Smart’s network.']);
    await page.keyboard.press('Enter');
    await says(page, '#legend h2', 'Smart, estimated 4G signal');
    assert.match(await hash(page), /^#network=smart/);
    await says(page, '#message', 'TNT uses Smart’s network. So the map shows Smart.');
    await pick(page, 'globe');
    await soon(async () => assert.equal(await text(page, '#message'), '')); // another choice, another map
  }));

  test('Converge in the search: what it is and where it sells, no speed of its own, and a way to all Wi-Fi speeds', () => visit(async (page) => {
    assert.deepEqual((await type(page, 'converge', 'Converge'))[0], ['Converge', 'Home internet']);
    await page.keyboard.press('Enter');
    await says(page, '#panel', 'It sells in many parts of the country.');
    const words = await text(page, '#panel');
    assert.match(words, /No open data says how fast Converge is in each place/);
    assert.doesNotMatch(words, /Mbps/);
    assert.match(await page.$eval('#panel a', ({ href }) => href), /^https:\/\/www\.convergeict\.com/);
    await press(page, 'Show Wi-Fi speeds on the map');
    assert.match(await hash(page), /^#network=home/);
    assert.equal(await page.$eval('#panel', ({ hidden }) => hidden), true);
  }));

  test('all four buttons, each with its own key and its own map', () => visit(async (page) => {
    const looks = new Set();
    for (const [value, title] of [['dito', 'DITO, estimated 4G signal'], ['globe', 'Globe, estimated 4G signal'], ['smart', 'Smart, estimated 4G signal'], ['speed', 'Measured speed in Mbps on mobile internet']]) {
      await pick(page, value);
      await says(page, '#legend h2', title);
      assert.ok((await hash(page)).startsWith(`#network=${value}&`));
      await page.waitForNetworkIdle();
      looks.add(await (await page.$('#map')).screenshot({ encoding: 'base64' }));
    }
    assert.equal(looks.size, 4);
  }));

  test('mobile and home speed: each with its own steps and colours, and the page remembers which', () => visit(async (page) => {
    const steps = () => page.evaluate(() => [...document.querySelectorAll('#legend .steps li')].map((one) => [one.children[1].textContent, getComputedStyle(one.firstChild).backgroundColor])); // at once: the key may be drawn again at any moment
    const mobile = await steps();
    await page.focus('[name=set]:checked');
    await page.keyboard.press('ArrowRight');
    assert.equal(await page.evaluate(() => document.activeElement.value), 'home'); // the keyboard stays where it was
    const home = await steps();
    assert.deepEqual([mobile[0][0], home[0][0]], ['Under 5', 'Under 25']);
    assert.equal(new Set([...mobile, ...home].map(([, color]) => color)).size, 10);
    await says(page, '#legend', 'all companies together. Phones on Wi-Fi');
    assert.match(await hash(page), /^#network=home/);
    await page.evaluate(() => { history.replaceState(null, '', './'); });
    await page.reload({ waitUntil: 'domcontentloaded' });
    await drawn(page);
    assert.equal(await page.$eval('[name=set]:checked', ({ value }) => value), 'home');
    assert.equal(await page.$eval('[name=network]:checked', ({ value }) => value), 'speed');
  }, COMPUTER));

  test('a grey place: we do not know, which is not "no signal" and not "no 5G"', () => visit(async (page) => {
    const { '5G': fiveg, ...others } = await place(page);
    const [first] = Object.values(others);
    assert.match(first, /^We do not know the signal here .*From October 2025 to September 2026 we found no speed test of 1 Mbps or more on mobile internet within 2 km\. That does not mean there is no signal\.$/);
    assert.match(fiveg, /^5G We do not know yet if any network has 5G here\. That does not mean there is none\. .*Look for yourself: DITO, TM for Globe, Smart$/);
  }, { hash: '#network=globe&place=17.05,122.05' }));

  test('a barangay on DITO’s list: the list with its month and a link, and it can be withdrawn', async () => {
    const at = '#network=dito&place=13.78302,121.06819';
    await visit(async (page) => {
      const said = (await place(page, 'Alangilan'))['5G'];
      assert.match(said, /^5G DITO Its list names this barangay Globe /);
      await page.evaluate(() => document.querySelector('.fiveg summary').click());
      assert.match(await text(page, '.fiveg tr'), /^DITO Its list names this barangay Its list, unchanged since March 2025$/);
      assert.equal(await page.$eval('.fiveg a', ({ href }) => href), 'https://dito.ph/network-coverage/5g');
    }, { hash: at });
    const facts = JSON.parse(readFileSync(join(root, 'data/ph/5g/facts.json')));
    facts.sources = facts.sources.filter(({ id }) => id !== 'dito-list');
    await visit(async (page) => assert.match((await place(page, 'Alangilan'))['5G'], /^5G DITO We do not know yet Globe /), { hash: at, swap: { '5g/facts.json': JSON.stringify(facts) } });
  });

  test('a shared link: the introduction first, then the place that was sent', () => visit(async (page) => {
    await says(page, '#welcome h2', 'How good is the signal in Sambag I?');
    assert.deepEqual(await page.$$eval('#welcome .ways button', (all) => all.map((one) => [one.textContent, one.classList.contains('main')])), [['See Sambag I', true], ['Use my location', false]]);
    await press(page, 'See Sambag I');
    assert.deepEqual(Object.keys(await place(page, 'Sambag I')), PARTS);
    assert.ok((await hash(page)).startsWith('#network=globe&'));
    assert.equal(await page.evaluate(() => window.asked), 0);
  }, { closed: false, hash: `#network=globe${SAMBAG}` }));

  test('no internet for the data: the page has its name, says what is missing, and comes back', () => visit(async (page) => {
    await says(page, '#loading', 'The signal data did not load.');
    assert.match(await text(page, '#bar'), /^Mobile Signal Map/);
    page.repair();
    await press(page, 'Load the page again');
    await drawn(page);
  }, { fail: /\/data\//, map: false }));

  test('the internet goes away later: no wrong answer about a place, the reason why, and the next try works', () => visit(async (page) => {
    await page.waitForNetworkIdle();
    await type(page, 'sambag i', 'Sambag I');
    await page.setOfflineMode(true);
    await page.keyboard.press('Enter');
    await says(page, '#message', 'There is no internet. You can still open what you have seen before.');
    await page.touchscreen.tap(195, 400);
    await pause(500);
    await says(page, '#message', 'There is no internet.');
    assert.equal(await page.$eval('#panel', ({ hidden }) => hidden), true);
    await pick(page, 'speed');
    await says(page, '#message', 'The speed tests did not load.');
    await page.setOfflineMode(false);
    await press(page, 'Try again');
    await page.waitForFunction(() => document.querySelector('#message').textContent === '');
    await page.touchscreen.tap(195, 400);
    await place(page);
    assert.equal(await text(page, '#message'), '');
  }, { hash: '#network=globe&map=11/10.32/123.89' }));

  test('Back closes an open place before it leaves the page, and Forward brings it back', () => visit(async (page) => {
    const before = await page.evaluate(() => history.length);
    await type(page, 'sambag i', 'Sambag I');
    await page.keyboard.press('Enter');
    await place(page, 'Sambag I');
    await type(page, 'lipa city', 'Lipa City');
    await page.keyboard.press('Enter'); // another place, and still one step
    await place(page, 'Lipa City');
    assert.equal(await page.evaluate(() => history.length), before + 1);
    await page.evaluate(() => history.back());
    await page.waitForSelector('#panel', { hidden: true });
    assert.doesNotMatch(await hash(page), /place=|town=/);
    assert.equal(await page.$('#loading'), null); // the page was not left
    await page.evaluate(() => history.forward());
    await place(page, 'Lipa City');
  }));

  test('the button that closes a place leaves no step behind', () => visit(async (page) => {
    await place(page, 'Sambag I');
    await page.click('#panel .heading button');
    await page.waitForFunction(() => !location.hash.includes('place=') && !history.state.panel);
    assert.equal(await page.$eval('#panel', ({ hidden }) => hidden), true);
  }, { hash: `#network=globe${SAMBAG}` }));

  test('a second link in the same tab opens its own place and network', () => visit(async (page) => {
    await place(page, 'Sambag I');
    await follow(page, '#network=smart&place=13.78302,121.06819');
    await place(page, 'Alangilan');
    await says(page, '#legend h2', 'Smart');
    assert.match(await hash(page), /^#network=smart&.*place=13\.78302,121\.06819$/);
  }, { hash: `#network=globe${SAMBAG}` }));

  test('a link to a whole city opens the city, and not the barangay in its middle', () => visit(async (page) => {
    await says(page, '#welcome h2', 'How good is the signal in Lipa City?');
    await press(page, 'See Lipa City');
    await place(page, 'Lipa City');
    assert.match(await hash(page), /&town=0401014000$/);
  }, { closed: false, hash: '#network=globe&town=0401014000' }));

  test('a link with a wrong number opens the country, and nobody blames the browser', () => visit(async (page) => {
    assert.equal(await page.$eval('#panel', ({ hidden }) => hidden), true);
    assert.equal(await page.$eval('#map', ({ hidden }) => hidden), false);
    assert.equal(await text(page, '#face'), 'Philippines');
    // The others are read by the same function, and none of them asks for anything.
    for (const at of ['#place=95,123.89', '#map=12/95/123.89', '#map=x/10/123&place=10', '#map=-3/10/123', '#town=lipa']) {
      const { sent, startsAbroad } = await page.evaluate(async (at) => {
        history.replaceState(history.state, '', at);
        const { sent, startsAbroad } = await import(new URL(`js/start.js?${at.slice(1)}`, location.href).href);
        return { sent, startsAbroad };
      }, at);
      assert.deepEqual([sent.view, sent.place, sent.code, startsAbroad], [null, null, undefined, false], at);
    }
  }, { hash: '#place=123.89176,10.30086' }));

  test('a late answer never replaces what the reader opened in the meantime', async () => {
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
        await says(page, '#message', 'Looking for your location');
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

  test('somebody who does not wait for the location gets rid of the message, and the map does not move later', () => visit(async (page) => {
    await page.click('.locate');
    await says(page, '#message', 'Looking for your location');
    await page.click('.brand');
    await soon(async () => assert.equal(await text(page, '#message'), ''));
    await page.evaluate(() => window.answer());
    await pause(500);
    assert.equal(await page.$eval('#panel', (one) => one.hidden), true);
  }, { slow: true }));

  test('TNT on a slow line: the map is on its way, and only then it "shows Smart"', () => visit(async (page) => {
    await type(page, 'tnt', 'TNT');
    await page.keyboard.press('Enter');
    await says(page, '#message', 'TNT uses Smart’s network. Loading the map of Smart');
    page.release();
    await says(page, '#message', 'TNT uses Smart’s network. So the map shows Smart.');
    await page.click('#message button'); // it covers a part of the map, so it can be closed
    assert.equal(await text(page, '#message'), '');
  }, { hold: /grid\/smart/, map: true }));

  test('"Try again" reads the signal of a network once more', () => visit(async (page) => {
    await says(page, '#message', 'The signal data did not load.');
    page.repair();
    await press(page, 'Try again');
    await page.waitForFunction(() => document.querySelector('#message').textContent === '');
  }, { hash: '#network=smart', fail: /grid\/smart/ }));

  test('well-known areas: the map goes there and asks for the exact place', () => visit(async (page) => {
    assert.deepEqual((await type(page, 'bgc', 'BGC'))[0], ['BGC', 'Area in Taguig City, Metro Manila']);
    await page.keyboard.press('Enter');
    await says(page, '#message', 'This is BGC. Tap your place on the map for more.');
    await page.waitForFunction(() => /map=1[34]\.\d\/14\.5[45]\d*\/121\.05/.test(location.hash));
    await page.touchscreen.tap(195, 400);
    await place(page);
    assert.match(await text(page, '#panel .heading'), /Barangay in (Taguig|Makati) City, Metro Manila/);
  }));

  test('"wifi" and "5g" are no names, but they have an answer', () => visit(async (page) => {
    assert.deepEqual((await type(page, 'wifi', 'Wi-Fi speeds on the map'))[0], ['Wi-Fi speeds on the map', 'All internet companies together']);
    await page.keyboard.press('Enter');
    assert.match(await hash(page), /^#network=home/);
    await page.type('#search', '5G');
    await says(page, '.found-none', 'Open a place to see what we know about 5G.');
  }));
});
