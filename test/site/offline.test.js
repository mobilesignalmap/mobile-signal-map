// Visits without internet, reports that have to wait for it, and a new version of the website after an old one. The server of this computer goes away for
// real: a service worker does not notice when Chrome only pretends to be offline.
import assert from 'node:assert/strict';
import { appendFileSync, readdirSync, writeFileSync } from 'node:fs';
import { createServer, get } from 'node:http';
import { join } from 'node:path';
import { describe, test } from 'node:test';
import { finishSite } from '../../tools/site.js';
import { skip } from '../needs.js';
import { AT_ONCE, SAMBAG, drawn, en, hasCopies, hash, pause, place, press, says, text } from './visit.js';
import { answer, website } from './website.js';

/** Every script tells the page of which version it is. */
function mark(out, version) {
  for (const folder of ['js', 'core']) for (const file of readdirSync(join(out, folder))) appendFileSync(join(out, folder, file), `\n(globalThis.versions ??= []).push('${version}');\n`);
  finishSite(out);
}
const versions = (page) => page.evaluate(() => [...new Set(globalThis.versions)].join());

describe('without internet, and after a change', { skip, concurrency: AT_ONCE }, () => {
  test('the copies cost a first visitor nothing but sw.js, and that is small', () => website(async ({ page, asked, sent, show, kept }) => {
    await show('');
    await drawn(page);
    await page.waitForNetworkIdle();
    const before = sent();
    await kept();
    assert.ok(asked.includes('/sw.js'));
    assert.ok(sent() - before < 8000, `${sent() - before} bytes for ${asked}`); // and the page of the other face, which has the same files
    assert.deepEqual(asked.filter((url) => /h3-js|report|js\/about|answer/.test(url)), []);
  }));

  test('the map opens again with the place that somebody has seen, and another place says that it did not load', () => website(async ({ page, show, kept, down }) => {
    await show(`#network=globe${SAMBAG}`);
    await drawn(page);
    const before = await place(page, 'Sambag I');
    await kept();
    down();
    await page.reload();
    await drawn(page);
    assert.deepEqual(await place(page, 'Sambag I'), before);
    await page.evaluate(() => { location.hash = '#network=globe&town=0401014000'; });
    await says(page, '#message', 'This place did not load.');
  }));

  test('a file that is still on its way when the first copies are made gets its copy too', () => website(async ({ page, address }) => {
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
      assert.match(said['Measured speed at home and on other Wi-Fi'], /Mbps download/);
      await hasCopies(page);
    } finally {
      host.close();
      host.closeAllConnections();
    }
  }));

  test('a second visit on a line that takes every question and brings no answer: a place is there after one wait, and not after one for each file', () => website(async ({ page, address, kept }) => {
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
      const usual = await again(); // what this computer needs when the host answers
      silent = true;
      const seconds = await again();
      assert.ok(seconds - usual < 10, `${seconds} seconds in place of ${usual}`); // one wait is 4 seconds, and four files in a row would take 16
    } finally {
      host.close();
      host.closeAllConnections();
    }
  }));

  test('a new version comes at the next visit, all of it at once, and the address stays', () => website(async ({ page, out, build, show, kept, down }) => {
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
    assert.equal(await page.evaluate(async () => (await caches.keys()).length), 2); // one for the website and one for the data: nothing old is left
    down(); // and it has everything, although nobody has seen it before
    await page.reload({ waitUntil: 'domcontentloaded' });
    await place(page, 'Sambag I');
    assert.equal(await versions(page), 'two');
  }));

  test('a new version also takes over when the old one is still busy, as on a slow line', () => website(async ({ page, address, out, build, kept }) => {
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

  /** Visits a page, changes the website, and comes back: the page is of the old version, and the new one waits. */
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

  test('a part of the page that nobody had opened before a change: the page comes back whole in the new version, with that part open', () => website(async (site) => {
    const { page } = site;
    await comeBack(site, `#network=globe${SAMBAG}`, () => drawn(page));
    await press(page, en.map.aboutLink);
    await page.waitForFunction(() => globalThis.versions?.includes('two'));
    await says(page, '#panel h2', en.about.title);
    assert.equal(await versions(page), 'two');
    await page.reload({ waitUntil: 'domcontentloaded' }); // that was only for once
    await drawn(page);
    assert.notEqual(await text(page, '#panel h2').catch(() => ''), en.about.title);
  }));

  test('with the website open in two tabs the old version stays, so the page says what did not load and does not start again and again', () => website(async (site) => {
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

  test('a page that somebody opens for the first time after a change is never put together from old and new files', () => website(async ({ page, out, build, show, kept }) => {
    mark(out, 'one');
    await show('');
    await drawn(page);
    await kept();
    build();
    mark(out, 'two');
    await show('method.html');
    await says(page, 'h1', 'How this map is made');
    assert.equal(await versions(page), 'two');
  }));

  test('while the host is in the middle of a change, no copies are made, and the old ones stay whole', () => website(async ({ page, out, show, kept, down }) => {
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

  test('in a folder of its host, as on GitHub Pages: every page works there, asks for nothing outside of it, and opens again without internet', () => website(async ({ page, address, kept }) => {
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

  test('a report without internet: it starts from the map, waits on the phone, goes out as soon as the map opens with internet, and is deleted in the same way', () => website(async ({ page, votes, show, kept, down, up }) => {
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
