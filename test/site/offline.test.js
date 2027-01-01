// Tests for offline use, queued reports and updates of the website. The local server is stopped for real,
// because Chrome's offline emulation doesn't affect service workers.
import assert from 'node:assert/strict';
import { appendFileSync, readdirSync, writeFileSync } from 'node:fs';
import { createServer, get } from 'node:http';
import { join } from 'node:path';
import { describe, test } from 'node:test';
import { finishSite } from '../../tools/site.js';
import { skip } from '../needs.js';
import { AT_ONCE, SAMBAG, drawn, en, hasCopies, hash, pause, place, press, says, text } from './visit.js';
import { answer, website } from './website.js';

/** Makes every script record its version on the page. */
function mark(out, version) {
  for (const folder of ['js', 'core']) for (const file of readdirSync(join(out, folder))) appendFileSync(join(out, folder, file), `\n(globalThis.versions ??= []).push('${version}');\n`);
  finishSite(out);
}
const versions = (page) => page.evaluate(() => [...new Set(globalThis.versions)].join());

describe('offline use and updates', { skip, concurrency: AT_ONCE }, () => {
  test('caching on the first visit downloads less than 8 KB extra', () => website(async ({ page, asked, sent, show, kept }) => {
    await show('');
    await drawn(page);
    await page.waitForNetworkIdle();
    const before = sent();
    await kept();
    assert.ok(asked.includes('/sw.js'));
    assert.ok(sent() - before < 8000, `${sent() - before} bytes for ${asked}`); // sw.js and the HTML of the other map page, which has the same files
    assert.deepEqual(asked.filter((url) => /h3-js|report|js\/about|answer/.test(url)), []);
  }));

  test('visited places open offline, and others show an error', () => website(async ({ page, show, kept, down }) => {
    await show(`#network=globe${SAMBAG}`);
    await drawn(page);
    const before = await place(page, 'Sambag I');
    await kept();
    down();
    await page.reload();
    await drawn(page);
    assert.deepEqual(await place(page, 'Sambag I'), before);
    await page.evaluate(() => { location.hash = '#network=globe&town=0401014000'; });
    await says(page, '#message', 'This place didn’t load.');
  }));

  test('files still loading during the first caching are cached too', () => website(async ({ page, address }) => {
    const held = [];
    let isHeld = true;
    const host = createServer((request, response) => {
      const go = () => get(`${address}${request.url}`, { headers: request.headers }, (answer) => { response.writeHead(answer.statusCode, answer.headers); answer.pipe(response); });
      if (isHeld && /\/data\/ookla\/home\/ph\/town\//.test(request.url)) held.push(go);
      else go();
    });
    await new Promise((resolve) => host.listen(0, '127.0.0.1', resolve));
    try {
      await page.goto(`http://127.0.0.1:${host.address().port}/ph.html#network=globe${SAMBAG}`, { waitUntil: 'domcontentloaded' });
      await page.waitForFunction(async () => Boolean(await caches.match(location.pathname)), { polling: 200 });
      assert.equal(held.length, 1);
      isHeld = false;
      held[0]();
      const said = await place(page, 'Sambag I');
      assert.match(said['Wi-Fi speed'], /Mbps download/);
      await hasCopies(page);
    } finally {
      host.close();
      host.closeAllConnections();
    }
  }));

  test('if the server does not respond, a place opens after a single timeout', () => website(async ({ page, address, kept }) => {
    let silent = false;
    const host = createServer((request, response) => {
      if (!silent) get(`${address}${request.url}`, { headers: request.headers }, (answer) => { response.writeHead(answer.statusCode, answer.headers); answer.pipe(response); });
    });
    await new Promise((resolve) => host.listen(0, '127.0.0.1', resolve));
    try {
      await page.goto(`http://127.0.0.1:${host.address().port}/#network=globe${SAMBAG}`, { waitUntil: 'domcontentloaded' });
      await drawn(page);
      const before = await place(page, 'Sambag I');
      await kept();
      const again = async () => {
        const start = Date.now();
        await page.reload({ waitUntil: 'domcontentloaded' });
        assert.deepEqual(await place(page, 'Sambag I'), before);
        return (Date.now() - start) / 1000;
      };
      const usual = await again(); // baseline with a responding server
      silent = true;
      const seconds = await again();
      assert.ok(seconds - usual < 10, `${seconds} seconds in place of ${usual}`); // one timeout is 4 seconds, and four files in a row would take 16
    } finally {
      host.close();
      host.closeAllConnections();
    }
  }));

  test('a new version is used completely on the next visit, with the same URL', () => website(async ({ page, out, build, show, kept, down }) => {
    mark(out, 'one');
    await show(`#network=globe${SAMBAG}`);
    await drawn(page);
    await kept();
    build();
    writeFileSync(join(out, 'data/ph/new.txt'), 'the data is new as well');
    mark(out, 'two');
    await page.reload({ waitUntil: 'domcontentloaded' });
    await place(page, 'Sambag I');
    assert.equal(await versions(page), 'one');
    await page.waitForFunction(async () => (await navigator.serviceWorker.getRegistration()).waiting);
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => globalThis.versions?.includes('two'));
    await place(page, 'Sambag I');
    assert.equal(await versions(page), 'two');
    assert.match(await hash(page), /^#network=globe&.*place=10\.30086,123\.89176$/);
    await pause(1500);
    assert.equal(await page.evaluate(async () => (await caches.keys()).length), 2); // one for the website and one for the data, no old ones
    down(); // works offline, although this version was never opened before
    await page.reload({ waitUntil: 'domcontentloaded' });
    await place(page, 'Sambag I');
    assert.equal(await versions(page), 'two');
  }));

  test('a new version takes over while the old one still has a request running', () => website(async ({ page, address, out, build, kept }) => {
    const host = createServer((request, response) => {
      const pass = () => get(`${address}${request.url}`, { headers: request.headers }, (answer) => { response.writeHead(answer.statusCode, answer.headers); answer.pipe(response); });
      setTimeout(pass, request.url === '/data/index.json' ? 2000 : 0);
    });
    await new Promise((resolve) => host.listen(0, '127.0.0.1', resolve));
    const show = () => page.goto(`http://127.0.0.1:${host.address().port}/method.html`, { waitUntil: 'domcontentloaded' });
    try {
      mark(out, 'one');
      await show();
      await kept();
      build();
      mark(out, 'two');
      await show();
      await says(page, 'h1', en.method.heading);
      await page.waitForFunction(async () => (await navigator.serviceWorker.getRegistration()).waiting);
      await page.evaluate(() => { fetch('data/index.json'); });
      await pause(100);
      await show();
      await says(page, 'h1', en.method.heading);
      assert.equal(await versions(page), 'two');
    } finally {
      host.close();
      host.closeAllConnections();
    }
  }));

  /** Opens a page, updates the website and reloads. Afterwards the page still has the old version, and the new one is waiting. */
  async function comeBack({ page, out, build, show, kept }, path, ready) {
    mark(out, 'one');
    await show(path);
    await ready();
    await kept();
    build();
    mark(out, 'two');
    await page.reload({ waitUntil: 'domcontentloaded' });
    await ready();
    await page.waitForFunction(async () => (await navigator.serviceWorker.getRegistration()).waiting);
    assert.equal(await versions(page), 'one');
  }

  test('opening an uncached section after an update reloads the page in the new version with that section', () => website(async (site) => {
    const { page } = site;
    await comeBack(site, `#network=globe${SAMBAG}`, () => drawn(page));
    await press(page, en.map.aboutLink);
    await page.waitForFunction(() => globalThis.versions?.includes('two'));
    await says(page, '#panel h2', en.about.title);
    assert.equal(await versions(page), 'two');
    await page.reload({ waitUntil: 'domcontentloaded' }); // the section only opens once
    await drawn(page);
    assert.notEqual(await text(page, '#panel h2').catch(() => ''), en.about.title);
  }));

  test('with two tabs open, the old version stays and shows an error without reloading repeatedly', () => website(async (site) => {
    const { page, show } = site;
    await comeBack(site, '', () => drawn(page));
    const other = await page.browserContext().newPage();
    await other.goto(new URL('method.html', page.url()).href, { waitUntil: 'domcontentloaded' });
    await page.bringToFront();
    let loads = 0;
    page.on('load', () => loads++);
    await press(page, en.map.aboutLink);
    await says(page, '#message', en.map.failed.about);
    await press(page, en.map.again);
    await pause(1000);
    await says(page, '#message', en.map.failed.about);
    assert.deepEqual([loads, await versions(page)], [1, 'one']);
    await other.close();
    await show('');
    await page.waitForFunction(() => globalThis.versions?.includes('two'));
  }));

  test('a page opened for the first time after an update has no old files', () => website(async ({ page, out, build, show, kept }) => {
    mark(out, 'one');
    await show('');
    await drawn(page);
    await kept();
    build();
    mark(out, 'two');
    await show('method.html');
    await says(page, 'h1', 'Methodology');
    assert.equal(await versions(page), 'two');
  }));

  test('no files are cached during an incomplete deployment', () => website(async ({ page, out, show, kept, down }) => {
    mark(out, 'one');
    await show('');
    await drawn(page);
    await kept();
    mark(out, 'two');
    appendFileSync(join(out, 'js/words.js'), '// not the file that sw.js speaks of\n');
    await page.reload({ waitUntil: 'domcontentloaded' });
    await drawn(page);
    await pause(4000);
    assert.equal(await page.evaluate(async () => (await navigator.serviceWorker.getRegistration()).waiting), null);
    down();
    await page.reload({ waitUntil: 'domcontentloaded' });
    await drawn(page);
    assert.equal(await versions(page), 'one');
  }));

  test('works in a subfolder, without requests outside it, and offline', () => website(async ({ page, address, kept }) => {
    const outside = [];
    const host = createServer((request, response) => {
      const [, path] = /^\/mobile-signal-map(\/.*)$/.exec(request.url) ?? [];
      if (!path) { outside.push(request.url); return response.writeHead(404).end(); }
      get(`${address}${path}`, { headers: request.headers }, (answer) => { response.writeHead(answer.statusCode, answer.headers); answer.pipe(response); });
    });
    await new Promise((resolve) => host.listen(0, '127.0.0.1', resolve));
    const folder = `http://127.0.0.1:${host.address().port}/mobile-signal-map/`;
    const down = () => { host.close(); host.closeAllConnections(); };
    try {
      await page.goto(`${folder}#network=globe${SAMBAG}`, { waitUntil: 'domcontentloaded' });
      await drawn(page);
      await place(page, 'Sambag I');
      await kept();
      for (const [file, title] of [['method.html', en.method.heading], ['privacy.html', en.privacy.heading], ['report.html', en.report.form.closed]]) {
        await page.goto(folder + file, { waitUntil: 'domcontentloaded' });
        await says(page, 'h1', title);
        await kept();
      }
      down();
      await page.goto(`${folder}#network=globe${SAMBAG}`, { waitUntil: 'domcontentloaded' });
      await drawn(page);
      await place(page, 'Sambag I');
      await page.goto(`${folder}privacy.html`, { waitUntil: 'domcontentloaded' });
      await says(page, 'h1', en.privacy.heading);
      assert.deepEqual(outside.filter((url) => url !== '/favicon.ico'), []);
    } finally {
      down();
    }
  }));

  test('a report made offline is sent when the map opens online, and deleting works the same way', () => website(async ({ page, votes, show, kept, down, up }) => {
    const { report: { form, mine }, map } = en;
    const stored = (test) => page.waitForFunction(`(({ reports, forget }) => ${test})(JSON.parse(localStorage.getItem('mobile-signal-map-reports')))`);
    await show('#network=globe&barangay=0730600064');
    await drawn(page);
    await place(page, 'Sambag I');
    await kept();
    down();
    await page.locator(`::-p-xpath(//a[text()="${map.reports.add}"])`).click();
    await says(page, '.chosen', 'Sambag I');
    await answer(page, 'brand', 'TM');
    await answer(page, 'level', form.levels[0]);
    await page.click('[type=checkbox]');
    await press(page, form.send);
    await says(page, 'main', form.waiting.replace('{place}', 'Sambag I, Cebu City, Cebu'));
    await show('report.html#mine');
    await says(page, '.mine', `TM: ${form.levels[0]}`);
    await says(page, '.mine', mine.waiting);
    assert.equal(votes.size, 0);

    await up();
    await show('');
    await stored("reports[0].state === 'sent'");
    assert.deepEqual([...votes.values()].map(({ area, network, level }) => [area, network, level]), [['ph:0730600064', 'globe', 0], ['ph:0730600000', 'globe', 0]]);

    await show('report.html#mine');
    await says(page, '.mine', mine.sent);
    down();
    await press(page, mine.delete);
    await press(page, mine.yes);
    await says(page, 'main', mine.deleting);
    assert.equal(await text(page, '.mine'), '');
    assert.equal(votes.size, 2);
    await up();
    await show('');
    await stored('!forget.length');
    assert.equal(votes.size, 0);
  }, { reports: true }));
});
