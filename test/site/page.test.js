// The map, the search and the place panel in Chrome: the cases beside the main ways, and what must hold on every screen.
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { skip } from '../needs.js';
import { AT_ONCE, COMPUTER, PHONE, SAMBAG, painted, pause, pick, place, press, says, soon, text, type, visit } from './visit.js';

describe('the page', { skip, concurrency: AT_ONCE }, () => {
  test('a name that is a cable and a Wi-Fi box shows both, and a city stands above a company', () => visit(async (page) => {
    assert.deepEqual((await type(page, 'pldt', 'PLDT Home')).slice(0, 2), [['PLDT Home', 'Home internet'], ['PLDT Home WiFi', 'PLDT Home WiFi uses Smart’s mobile network.']]);
    const cebu = (await type(page, 'cebu', 'Cebu Cable')).map(([name]) => name);
    assert.equal(cebu[0], 'Cebu City');
    assert.equal(cebu.at(-1), 'Cebu Cable');
  }));

  test('on a slow line the towns can be found before the barangays are there, and nobody hears that a barangay does not exist', () => visit(async (page) => {
    assert.deepEqual((await type(page, 'lipa', 'Lipa City'))[0], ['Lipa City', 'Batangas']);
    await page.evaluate(() => { document.querySelector('#search').value = ''; });
    await page.type('#search', 'sambag i');
    await says(page, '.found-none', 'Loading the names');
    await pause(500);
    assert.equal(await text(page, '.found-none'), 'Loading the names');
  }, { hold: /names\.json/, map: true }));

  test('a company whose website we may not read: we say that, because the empty place is not its fault', () => visit(async (page) => {
    await type(page, 'globe at home', 'Globe At Home');
    await page.keyboard.press('Enter');
    await says(page, '#panel', 'Its website does not let us read where it sells.');
    assert.deepEqual(await page.$$eval('#panel a', (all) => all.map(({ href, textContent }) => [textContent, new URL(href).hostname])), [['globe.com.ph', 'www.globe.com.ph'], ['Source', 'mb.com.ph']]);
  }));

  test('a city: a line about every network, never which one is stronger, 5G without a count, and the companies that name it', () => visit(async (page) => {
    await type(page, 'lipa city', 'Lipa City');
    await page.keyboard.press('Enter');
    const said = await place(page, 'Lipa City');
    assert.equal(await page.evaluate(() => [...document.querySelectorAll('#panel .share')].at(-1).nextElementSibling.textContent), 'This does not show which network is stronger here.');
    assert.deepEqual(await page.$$eval('#panel .share b', (all) => all.map((one) => one.textContent)), ['DITO', 'Globe', 'Smart']);
    assert.match(said['Estimated 4G signal'], /“Good signal likely” was right in about 2 of 3 tested places in the Philippines\. .*Mobile internet works in \d+ of 72 barangays, network not known/);
    assert.match(said['5G'], /^5G DITO Its list names barangays here Globe TM, its brand, lists some streets of Lipa City Smart It says it has 5G in parts of Batangas/);
    assert.match(said['Home internet companies'], /These name Lipa City on their own page: Galaxy Cable, Kabayan Broadband\./);
  }, { hash: '#network=globe' }));

  test('Iloilo City, where Smart started its new 5G network, has a word for Smart, and its list is not the only one we miss', () => visit(async (page) => {
    await type(page, 'iloilo city', 'Iloilo City');
    await page.keyboard.press('Enter');
    const said = (await place(page, 'Iloilo City'))['5G'];
    assert.match(said, /Smart It says it has 5G in parts of Iloilo City Look for yourself: DITO, TM for Globe, Smart/);
  }, { hash: '#network=smart' }));

  test('Tagbilaran: a phone was on 5G, and we say that we do not know the network', () => visit(async (page) => {
    const said = (await place(page))['5G'];
    assert.match(said, /^5G A phone showed 5G (here|in Tagbilaran City) in December 2025\. We do not know on which network\. DITO We do not know yet Globe It says it has 5G/);
    assert.doesNotMatch(said, /any network/);
    assert.match(said, /Phone tests: RTR-Netztest, CC BY 4\.0$/);
  }, { hash: '#network=globe&place=9.655,123.869' }));

  test('5G: one line for each network by the alphabet, that opens for source and month, links that leave the page alone, and room on a very small phone', () => visit(async (page) => {
    const lines = (await place(page, 'La Huerta'))['5G'];
    assert.match(lines, /^5G DITO Its list names other barangays of Parañaque City Globe It says 5G reached over 98% of people outdoors in Metro Manila and key cities Smart It says 5G reached 99% of people in Metro Manila and Rizal We did not check/);
    await page.$$eval('.fiveg summary', (all) => all.forEach((one) => one.click()));
    const said = await text(page, '.fiveg');
    assert.match(said, /Parañaque City Its list, unchanged since March 2025 Globe .* key cities In September 2026\. Daily Tribune, December 2026 Globe’s website does not let us read it\. Smart .* Rizal In September 2026\. Unbox\.ph, November 2026 Smart does not let us use its list\.$/);
    const links = await page.$$eval('.fiveg a', (all) => all.map(({ href, target, rel }) => ({ href, target, rel })));
    assert.equal(links.length, 4);
    for (const { href, target, rel } of links) assert.ok(href.startsWith('https://') && target === '_blank' && rel === 'noopener');
    assert.equal(await page.$eval('#panel', (panel) => panel.scrollWidth > panel.clientWidth), false);
  }, { width: 320, height: 568, hash: '#network=smart&place=14.49972,120.99231' }));

  test('where only speed tests are known: mobile internet works here, and no word about a network', () => visit(async (page) => {
    const said = (await place(page))['Mobile internet works here'];
    assert.match(said, /between October 2025 and September 2026\. The tests do not say which network they used\./);
    assert.doesNotMatch(said, /DITO|Globe|Smart/);
    assert.equal(await page.$('.strength'), null);
  }, { hash: '#network=globe&place=20.4487,121.9702' }));

  for (const [town, title, more] of [['Banna', /^Mobile internet works in \d+ of 20 barangays$/, /do not say which network/], ['Dilasag', /^We do not know the signal here$/, /Mobile internet works nearby/]]) {
    test(`${town}, a town without any estimate`, () => visit(async (page) => {
      await type(page, town, town);
      await page.keyboard.press('Enter');
      const [[first, words]] = Object.entries(await place(page, town));
      assert.match(first, title);
      assert.match(words, more);
      assert.doesNotMatch(words, /we found no speed test/);
    }));
  }

  test('a gap of one network has the dots of the map, and our records take the blame', () => visit(async (page) => {
    const said = (await place(page))['Estimated 4G signal'];
    assert.deepEqual(await page.$$eval('.strength tr', (rows) => rows.map((row) => [row.querySelector('i').className, row.lastChild.textContent])), [['dot works', 'Not enough records'], ['dot works', 'Not enough records'], ['dot signal-1', '4G likely']]);
    assert.match(said, /we do not know, it can be just as good\. Our records miss most DITO masts\. Mobile internet works here, network not known/);
  }, { hash: '#network=dito&place=16.45,120.75' }));

  test('a file that does not arrive is not "too few tests" and not "we do not know"', () => visit(async (page) => {
    const said = await place(page, 'Sambag I');
    assert.match(said['Measured mobile speed'], /The speed tests did not load/);
    assert.equal(said['5G'], '5G What we know about 5G did not load. Open the place again to retry.');
    assert.match(said['Estimated 4G signal'], /Good signal likely/); // the rest is there
  }, { hash: `#network=globe${SAMBAG}`, fail: /mobile\/ph\/town|5g\/facts/ }));

  test('when the records of a network do not arrive it says so', () => visit(async (page) => {
    await says(page, '#message', 'The signal data did not load.');
    await pick(page, 'smart');
    await page.waitForFunction(() => location.hash.startsWith('#network=smart') && document.querySelector('#message').textContent === '');
  }, { hash: '#network=globe', fail: /grid\/globe/ }));

  test('the dots are on the map only with a network, and without the files of Ookla the rest still works', async () => {
    const dots = (page) => painted(page, 'dots');
    const at = '#network=smart&map=10.5/16.45/120.75';
    await Promise.all([
      visit(async (page) => {
        assert.ok(await dots(page) > 200);
        await pick(page, 'speed');
        assert.ok(await dots(page) < 20);
      }, { hash: at }),
      visit(async (page) => {
        assert.ok(await dots(page) < 20);
        await page.focus('#map canvas');
        await page.keyboard.press('Enter'); // opens the middle of the map
        const [signal] = Object.values(await place(page));
        assert.doesNotMatch(signal, /we found no speed test/); // we could not look
      }, { hash: at, fail: /data\/ookla/ }),
    ]);
  });

  test('a phone that takes the graphics chip away and gives it back: the map has its colours again, and a tap still changes them', () => visit(async (page) => {
    const before = await painted(page, 'signal-2');
    assert.ok(before > 1000, `${before}`);
    await page.evaluate(async () => {
      const chip = document.querySelector('#map canvas').getContext('webgl2').getExtension('WEBGL_lose_context');
      chip.loseContext();
      await new Promise((resolve) => setTimeout(resolve, 500));
      chip.restoreContext();
    });
    await soon(async () => assert.ok(Math.abs(await painted(page, 'signal-2') - before) < before / 20));
    await pick(page, 'speed');
    await soon(async () => assert.ok(await painted(page, 'mobile-3') > 1000));
    assert.ok(await painted(page, 'signal-2') < 100);
  }, { hash: '#network=globe&map=8/14.6/121' }));

  test('an open place leaves the map in sight, also on a small phone, and About gets the room instead', async () => {
    await Promise.all([{ width: 360, height: 640 }, PHONE].map((size) => visit(async (page) => {
      await place(page);
      const room = () => page.evaluate(() => (document.querySelector('#legend').offsetParent ?? document.querySelector('#panel')).getBoundingClientRect().top - document.querySelector('.networks').getBoundingClientRect().bottom);
      assert.ok(await room() >= 120, `${size.height}: ${await room()}`);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
      await press(page, 'About this map');
      await says(page, '#panel h2', 'About this map');
      assert.equal(await page.$eval('#legend', (legend) => legend.offsetHeight), 0);
      assert.ok(await page.$eval('#panel', (panel) => panel.offsetHeight / innerHeight) > 0.75);
    }, { ...size, hash: `#network=home${SAMBAG}` })));
  });

  test('About has every credit in full, and every link of ours leads somewhere', () => visit(async (page) => {
    await press(page, 'About this map');
    await says(page, '#panel', 'Sources');
    const words = await text(page, '#panel');
    for (const months of ['July to September 2026', 'October 2025 to September 2026']) assert.ok(words.includes(`Based on our analysis of Speedtest® by Ookla® Global Fixed and Mobile Network Performance Maps for ${months}. Ookla trademarks used under license and reprinted with permission.`), months);
    assert.doesNotMatch(words, /undefined|\{/);
    const answers = await page.$$eval('#panel a', (all) => Promise.all(all.filter(({ href }) => href.startsWith(location.origin)).map(async ({ href }) => (await fetch(href)).status)));
    assert.deepEqual(answers, Array(10).fill(200)); // privacy, four for "May I use this?", five for the sources
  }, COMPUTER));

  test('once site/config.json names the source code and the downloads, About leads there, and the small pages to the code', async () => {
    const swap = { 'config.json': JSON.stringify({ code: 'https://example.org/code', downloads: 'https://example.org/files' }) };
    const links = (page, where) => page.$$eval(`${where} a`, (all) => all.map(({ href }) => href).filter((href) => href.startsWith('https://example.org/')));
    await Promise.all([
      visit(async (page) => {
        await press(page, 'About this map');
        await says(page, '#panel', 'Sources');
        assert.deepEqual(await links(page, '#panel'), ['https://example.org/code', 'https://example.org/files']);
      }, { swap }),
      visit(async (page) => {
        await page.waitForSelector('#links a');
        assert.deepEqual(await links(page, '#links'), ['https://example.org/code']);
      }, { swap, path: 'privacy.html' }),
    ]);
  });

  test('a town with few phones gets a range also below its barangays, and a barangay without any number still hears about its town', async () => {
    await Promise.all([
      visit(async (page) => {
        const said = (await place(page, 'Nabuangan'))['Measured mobile speed'];
        assert.match(said, /Nearest place with enough tests, \d+ km from the middle of Nabuangan:/);
        assert.match(said, /\d+ tests there, all networks/);
        assert.match(said, /All of Conner: 5 to 20 Mbps download, mostly from a few phones\.$/);
      }, { hash: '#network=speed&place=17.69986,121.13063' }),
      visit(async (page) => {
        await type(page, 'ayod dinapigue', 'Ayod');
        await page.keyboard.press('Enter');
        assert.match((await place(page, 'Ayod'))['Measured mobile speed'], /Too few speed tests here, .* All of Dinapigue: 66 Mbps download\.$/);
      }),
    ]);
  });

  test('from far away the page itself draws the squares of 10 km, for both sets', () => visit(async (page) => {
    for (const set of ['mobile', 'home']) {
      const keys = await page.evaluate(async (set) => {
        const { drawSquares } = await import(new URL('js/squares.js', location.href).href);
        let drawn;
        await drawSquares({ getZoom: () => 5, setPaintProperty() {}, getSource: () => ({ setData: (data) => { drawn = data; } }) }, set);
        return drawn.features.map(({ properties }) => properties.key);
      }, set);
      assert.ok(keys.length > 2500 && keys.every((key) => key.length === 12), `${set}: ${keys.length}`);
    }
  }));

  test('DITO’s key does not say that its masts are old', () => visit(async (page) => {
    await says(page, '#legend', 'Masts recorded until March 2024.');
    assert.doesNotMatch(await text(page, '#legend'), /2020/);
    await pick(page, 'globe');
    await says(page, '#legend', 'Masts recorded until March 2024, many before 2020.');
  }, { hash: '#network=dito' }));

  test('at sea: the nearest shore, not the nearest box around a town', async () => {
    await Promise.all([['8.27,118.0', 'Balabac, Palawan, 53 km'], ['9.6668,119.3051', 'Roxas, Palawan, 43 km'], ['19.3,121.7', 'Calayan, Cagayan, 17 km']].map(([at, nearest]) => visit(async (page) => {
      await place(page, 'Open sea');
      assert.equal(await text(page, '#panel .heading p'), `Nearest town: ${nearest}`);
    }, { hash: `#place=${at}`, streets: true }))); // the streets have the water
  });

  test('without the background map nobody is told that a place in the Philippines lies abroad', async () => {
    const tiles = /openfreemap.*(pbf|planet)/;
    await Promise.all([
      ...['14.38,121.25', '12.3,122.9'].map((at) => visit(async (page) => { await place(page, 'No name for this place'); }, { hash: `#network=globe&place=${at}`, fail: tiles, streets: true })), // Laguna de Bay, and the Sibuyan Sea
      visit(async (page) => { await place(page, 'On the water'); }, { hash: '#place=14.38,121.25', streets: true }),
    ]);
  });

  test('when the host of the background map says nothing at all, the map comes without it', () => visit(async (page) => {
    page.release(); // too late, and only so that no file is on its way any more
    assert.ok(await painted(page, 'signal-2') > 500);
  }, { hash: '#network=globe&map=9/14.6/121', hold: /openfreemap/, map: true }));

  test('on a large sharp screen the map has every pixel of it', () => visit(async (page) => {
    await page.setViewport({ width: 2240, height: 1260, deviceScaleFactor: 2 });
    await soon(async () => assert.deepEqual(await page.$eval('#map canvas', ({ width, height }) => [width, height]), [4480, 2520]));
  }));

  test('a browser that cannot unpack the grids: it says why there is no map, and the search and the speeds still work', () => visit(async (page) => {
    await says(page, '#loading', 'This browser is too old for the map.');
    assert.equal(await page.$('#loading button'), null); // loading the page again would not help
    await type(page, 'sambag i', 'Sambag I');
    await page.keyboard.press('Enter');
    const said = await place(page, 'Sambag I');
    assert.match(said['Estimated 4G signal'], /too old to read the signal data/);
    assert.match(said['Measured mobile speed'], /110 Mbps/);
    assert.match(await page.evaluate(() => location.hash), /^#network=speed&place=/);
  }, { before: () => { delete window.DecompressionStream; }, map: false }));

  test('when the names of SIMs and companies do not arrive, the page says so', async () => {
    await Promise.all([
      visit(async (page) => {
        await page.type('#search', 'tnt');
        await says(page, '.found-none', 'The list of names did not load.');
      }, { fail: /ph\/networks\.json/ }),
      visit(async (page) => {
        assert.match((await place(page, 'Sambag I'))['Home internet companies'], /did not load/);
      }, { hash: `#network=speed${SAMBAG}`, fail: /ph\/home\.json/ }),
    ]);
  });

  test('the answer about a shared place does not wait for the map', () => visit(async (page) => {
    assert.match((await place(page, 'Sambag I'))['Estimated 4G signal'], /Good signal likely/);
    assert.ok(await page.$('#loading svg'));
    page.release();
    await page.waitForFunction(() => !document.querySelector('#loading') && /map=.*place=/.test(location.hash));
  }, { hash: `#network=globe${SAMBAG}`, hold: /maplibre-gl\.mjs/ }));
});
