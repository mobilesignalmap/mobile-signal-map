// The first screen abroad, and what the panel says about a place there, with the made-up world of small-world.js. So these tests need no finished data.
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { noChrome } from '../needs.js';
import { PARTS, at, face, isAt, isIn, row, view, visit } from './abroad.js';
import { PLACES } from './small-world.js';
import { AT_ONCE, COMPUTER, PHONE, en, hash, pause, place, press, says, text } from './visit.js';

describe('the first screen and a place abroad', { skip: noChrome, concurrency: AT_ONCE }, () => {
  test('it asks about the place where the reader lives, names the networks there, and says nothing of a barangay', async () => {
    const asked = [];
    await visit(async (page) => {
      await says(page, '#welcome h2', 'Check the signal where you live');
      await row(page, 'O2', 'Telekom', 'Vodafone');
      assert.deepEqual([await page.title(), await isAt(page, '/')], [en.world.title, true]);
      assert.doesNotMatch(await text(page, '#welcome'), /in your barangay|DITO|TNT/);
      assert.deepEqual(await page.$$eval('#welcome button', (all) => all.map((one) => one.textContent)), ['Use my location', 'Explore the map', en.world.welcome.philippines]);
      await page.waitForNetworkIdle();
      const files = asked.filter((url) => url.startsWith('http://127.0.0.1')).map((url) => new URL(url).pathname);
      assert.deepEqual(files.filter((file) => /data\/ph|works|towns\/(?!near)|5g|search\./.test(file) && !/js\//.test(file)), []); // nothing of the Philippines, and nothing that nobody asked for
      assert.ok(files.filter((file) => /towns\/near/.test(file)).length < 2); // only the towns around the middle of the map, where no phone recorded a network: they say in which country it is
      assert.deepEqual(asked.filter((url) => /Europe|Berlin/i.test(url)), []); // the time zone stays here
      assert.equal(await page.evaluate(() => window.asked), 0);
    }, { closed: false, asked });
  });

  for (const [zone, box, size] of [['Europe/Berlin', [4, 45, 17, 56], PHONE], ['Europe/Berlin', [4, 45, 17, 56], COMPUTER], ['Africa/Nairobi', [33, -5, 42, 5], PHONE], ['America/Chicago', [-105, 25, -80, 50], COMPUTER], ['Pacific/Fiji', [176, -20, 182, -15], PHONE]]) {
    test(`"Explore the map" stays in ${zone} at ${size.width} x ${size.height}`, () => visit(async (page) => {
      await press(page, 'Explore the map');
      await pause(1000);
      const there = await view(page);
      assert.ok(isIn(there, box), JSON.stringify(there));
      await face(page, 'World');
      assert.equal(await page.$eval('#away', (one) => one.hidden), true); // nobody has to find the way back from home
    }, { ...size, zone, closed: false }));
  }

  test('a browser that does not say where it is shows the whole world, and one that asked for the Philippines before begins there', async () => {
    await Promise.all([
      visit(async (page) => {
        await says(page, '.networks', 'Zoom in to see networks');
        assert.equal(await isAt(page, '/'), true);
      }, { zone: 'Etc/UTC' }),
      visit(async (page) => {
        await press(page, en.world.welcome.philippines);
        await face(page, 'Philippines');
        await row(page, 'DITO', 'Globe', 'Smart');
        assert.equal(await isAt(page, '/ph.html'), true);
        await page.evaluate(() => { history.replaceState(null, '', './'); });
        await page.reload({ waitUntil: 'domcontentloaded' });
        await face(page, 'Philippines');
        assert.equal(await page.title(), en.map.title);
      }, { closed: false }),
    ]);
  });

  test('a link to a place says how the signal is near there, and shows it above the introduction', () => visit(async (page) => {
    await says(page, '#welcome h2', 'Mobile signal near Kreuzberg');
    assert.deepEqual(await page.$$eval('#welcome .ways button', (all) => all.map((one) => one.textContent)), ['Show the shared place', 'Use my location']);
    await press(page, 'Show the shared place');
    await place(page, 'Near Kreuzberg');
  }, { closed: false, hash: '#network=speed&place=52.4990,13.4100' }));

  test('Berlin: the networks, how often the estimate was right, the speed of the marked area, and 5G as a fact', () => visit(async (page) => {
    const said = await place(page, 'Berlin');
    assert.deepEqual(Object.keys(said), PARTS);
    assert.equal(await text(page, '#panel .heading p'), 'Germany');
    assert.equal(said[en.map.signal.title], 'Estimated 4G signal O2 Good signal likely Telekom 4G likely Vodafone Good signal likely Estimated from tower data up to March 2024. “Good signal likely” was correct in about 7 of 10 test locations (Germany). Don’t use it to compare networks. Some networks may be missing.');
    assert.match(said[en.map.speed.title.mobile], /280 Mbps download 35 Mbps upload 130 tests in the marked area, 1\.5 km wide, all networks, July to September 2026\./);
    assert.match(said[en.map.fiveg.title], /^5G 5G detected in or near Berlin: O2 \(March 2025\) and Telekom \(November 2026\)\. Other networks may have 5G here too\. 5G tests: RTR-Netztest, CC BY 4\.0$/);
    assert.match(said[en.map.speed.title.home], /210 Mbps download 63 Mbps upload 626 tests in the marked area/);
    assert.match(said[en.map.provider.title], /Only available for the Philippines so far/);
    assert.doesNotMatch(await text(page, '#panel'), /undefined|null|\{|barangay/);
  }, { hash: `#network=speed&${at(PLACES.berlin)}` }));

  test('5G on an unknown network is shown', () => visit(async (page) => {
    const said = await place(page, 'Phnom Penh');
    assert.match(said[en.map.fiveg.title], /^5G 5G detected in or near Phnom Penh in September 2026 \(network unknown\)\. 5G tests: RTR-Netztest, CC BY 4\.0$/);
  }, { hash: `#${at(PLACES.phnompenh)}` }));

  test('the rule for the speed: 10 phones or else 5 with only a range, and else the nearest place with its distance', async () => {
    await Promise.all([
      visit(async (page) => {
        const said = await place(page, 'Near Kreuzberg');
        assert.match(await text(page, '#panel .heading p'), /^Berlin, Germany$/);
        assert.match(said[en.map.speed.title.mobile], /100 to 200 Mbps download Mostly from a few phones, so this is a rough range\. 40 tests in the marked area/);
        assert.match(said[en.map.fiveg.title], /5G hasn’t been detected in or near Kreuzberg since January 2025\. .* it may still be available\. 5G tests: RTR-Netztest/);
      }, { hash: '#place=52.4990,13.4100' }),
      visit(async (page) => {
        const said = await place(page, 'Jena');
        assert.match(said[en.map.speed.title.mobile], /Nearest place with enough tests, 22 km away: 62 Mbps download 11 Mbps upload 30 tests in the marked area, 6\.2 km wide/);
        assert.match(said[en.map.speed.title.home], /50 to 100 Mbps download .* 60 tests in an area 3\.1 km wide around here/); // only one area is marked
        assert.match(said[en.map.signal.title], /O2 Not enough data Telekom 4G likely Vodafone Not enough data .* You may still get a signal where there’s not enough data\./);
      }, { hash: `#${at(PLACES.jena)}` }),
      visit(async (page) => {
        const said = await place(page, 'Houston');
        assert.match(said[en.map.speed.title.mobile], /1\.3 miles wide/); // as the signs on the road say it
        assert.doesNotMatch(said[en.map.signal.title], /compare networks/); // there is only one
        assert.match(said[en.map.signal.title], /There are no tests here to check it \(United States\)\. In most countries with enough tests, “Good signal likely” was correct in 6 to 9 of 10 locations\./);
      }, { hash: `#${at(PLACES.houston)}` }),
    ]);
  });

  test('why there is no estimate: not enough data, a conflict, no data from Ookla any more, and a country that never had any', async () => {
    const signal = async (page) => Object.entries(await place(page))[0];
    await Promise.all([
      visit(async (page) => {
        const [title, said] = await signal(page);
        assert.equal(title, 'Not enough 4G data');
        assert.match(said, /There isn’t enough tower data for any network here\. You may still get a signal\./);
        await says(page, '.networks .hint', 'No network data here');
      }, { hash: `#${at(PLACES.nairobi)}` }),
      visit(async (page) => {
        const [title, said] = await signal(page);
        assert.equal(title, 'No 4G estimate here');
        assert.match(said, /Networks aren’t shown in this country because of an armed conflict or attacks on cell towers\./);
        assert.match(await text(page, '#panel'), /^Kyiv Ukraine No 4G estimate/);
        assert.match(await text(page, '#panel'), /40 Mbps/); // the measured speed stays
        assert.match(await text(page, '#panel'), /5G 5G data isn’t shown here either\./);
      }, { hash: `#${at(PLACES.kyiv)}` }),
      visit(async (page) => {
        const [title, said] = await signal(page);
        assert.equal(title, 'No 4G estimate here');
        assert.match(said, /Networks aren’t shown in this region because of an armed conflict or attacks on cell towers\./); // the page names no country here, so the sentence does not speak of one
        assert.match(await text(page, '#panel'), /5G data isn’t shown here either/);
        assert.match(await text(page, '#panel'), /^Simferopol No 4G estimate/); // no region and no country, because it is disputed
      }, { hash: `#${at(PLACES.simferopol)}` }),
      ...[['moscow', 'Ookla no longer publishes data for this area.', 'Ookla no longer publishes data here'], ['pyongyang', 'Ookla has no data for this area.', 'Ookla has no data here']].map(([name, words, key]) => visit(async (page) => {
        const [title, said] = await signal(page);
        assert.equal(title, 'No 4G estimate here');
        assert.match(said, /Networks aren’t shown where Ookla doesn’t publish speed data\./);
        const all = await text(page, '#panel');
        assert.match(all, /5G data isn’t shown here either/);
        assert.equal(all.split(words).length, 2); // once, and for Wi-Fi in few words
        assert.match(all, /There’s no Wi-Fi data either\./);
        assert.doesNotMatch(all, /Estimated from tower data/); // there is no estimate
        await page.click('#panel .heading button');
        await says(page, '#legend', key);
        assert.doesNotMatch(await text(page, '#legend'), /Not enough tests/);
        await says(page, '.networks .hint', 'Networks aren’t shown here');
      }, { hash: `#network=speed&${at(PLACES[name])}` })),
    ]);
    assert.ok(!Object.values(en.world.signal).some((one) => one.includes('tower data near here')) && en.map.signal.nothingWhy); // that sentence was false where the records do hold masts
  });

  test('where no network has an answer, the panel does not sound as if the buttons were wrong', async () => {
    const said = (hash, buttons, words) => visit(async (page) => {
      await row(page, ...buttons);
      const [title, all] = Object.entries(await place(page, 'Near Weimar'))[0];
      assert.equal(title, 'Not enough 4G data');
      assert.ok(all.includes(words), all);
    }, { hash });
    await Promise.all([
      said('#map=11/51.0550/11.3290&place=51.0550,11.3290', ['O2', 'Telekom', 'Vodafone'], 'There are Telekom towers in this area, but none known to be close to this spot.'), // 8 km from Weimar
      said('#map=11/51.1500/11.2000&place=51.1500,11.2000', ['Telekom'], 'There isn’t enough tower data here. The nearest data is for Telekom, farther away.'), // 21 km
    ]);
  });

  test('how often it was right is said for each kind of country, and never with a country at a disputed place', async () => {
    await Promise.all([['prague', /There are too few tests here to check it \(Czechia\)\. In most countries with enough tests, .* 6 to 9 of 10 locations\./], ['luanda', /“Good signal likely” isn’t used here \(Angola\) because it was wrong too often in tests\./], ['jakarta', /There are no tests here to check it \(Indonesia\)\./]].map(([name, sentence]) =>
      visit(async (page) => assert.match((await place(page))[en.map.signal.title], sentence), { hash: `#${at(PLACES[name])}` })));
  });

  test('the open sea, the far north, and both sides of the 180th meridian', async () => {
    await Promise.all([
      visit(async (page) => {
        await says(page, '#panel h2', 'Open sea');
        assert.match(await text(page, '#panel'), /There’s no town here\. Tap a place on land\./);
        assert.doesNotMatch(await text(page, '#panel'), /Mbps/);
      }, { streets: true, hash: '#place=30,-40' }), // the streets have the water
      visit(async (page) => {
        assert.match((await place(page, 'Longyearbyen'))[en.map.speed.title.mobile], /80 Mbps/);
        assert.match((await place(page, 'Longyearbyen'))[en.map.signal.title], /Telekom 4G likely/);
      }, { hash: `#${at(PLACES.longyearbyen)}` }),
      visit(async (page) => { await place(page, 'This place'); }, { hash: '#place=84.9,-20.5' }),
      visit(async (page) => { await place(page, 'This place'); }, { hash: '#place=-84.9,170' }),
      ...[179.98, -179.97].map((lon) => visit(async (page) => {
        assert.match((await place(page))[en.map.speed.title.mobile], /22 Mbps/);
        await pause(1000);
        assert.ok((await view(page)).zoom > 7, await hash(page)); // the pin and its area are next to each other, and not a world apart
        await row(page, 'Vodafone');
      }, { hash: `#network=speed&place=-16.8,${lon}`, zone: 'Pacific/Fiji' })),
    ]);
  });

  test('the own location: the reader sees it, and nobody can read it from the address, also when the panel is closed again', async () => {
    const me = { latitude: 50.941234, longitude: 11.561234 }; // between Jena and Weimar
    await visit(async (page) => {
      await press(page, 'Use my location');
      await place(page, 'Near Jena');
      const checks = async () => {
        await pause(1500);
        assert.match(await hash(page), /map=[\d.]+\/-?\d+\.\d\d\/-?\d+\.\d\d(&place=50\.92880,11\.58990)?$/); // about a kilometre, and the middle of the town
        assert.doesNotMatch(await hash(page), /50\.94[12]|11\.56[12]/);
      };
      await checks();
      await page.click('#panel .heading button');
      await checks();
    }, { closed: false, me });
  });

  test('a file that does not come is not "not enough tests" and not "no data", and the next try works', async () => {
    await Promise.all([
      visit(async (page) => {
        const said = await place(page, 'Berlin');
        assert.match(said[en.map.speed.title.mobile], /The speed data didn’t load/);
        assert.match(said[en.map.fiveg.title], /didn’t load/);
        assert.match(said[en.map.signal.title], /The signal data didn’t load/);
      }, { hash: `#network=speed&${at(PLACES.berlin)}`, fail: /world\/mobile\/16|5g\/|signal\/16/ }),
      visit(async (page) => {
        await says(page, '#message', 'This place didn’t load.');
        page.repair();
        await press(page, 'Try again');
        await place(page, 'Berlin');
      }, { hash: `#network=speed&${at(PLACES.berlin)}`, fail: /towns\/near/ }),
    ]);
  });
});
