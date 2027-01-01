// A website of its own for a test, which can go off the net, change, and send its reports to a real server.
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { buildSite, serveSite } from '../../tools/site.js';
import { EMPTY } from '../needs.js';
import { writeSmallWorld } from './small-world.js';
import { OPERATOR, PATIENCE, PHONE, newVisitor, pause } from './visit.js';

/** run() with a website and a visitor. asked: every file that the host was asked for, and sent(): how many bytes it has given. down() takes the website off the net and up() brings it back. reports: true for the pretend server of tools/site.js, or a
 *  function that gets the address of the website and gives that of a server. small and zone: as in visit(). */
export async function website(run, { reports, small, zone = 'Asia/Manila' } = {}) {
  const temp = mkdtempSync(join(tmpdir(), 'mobile-signal-map-'));
  const [out, data] = [join(temp, 'site'), small ? join(temp, 'data') : undefined];
  if (small) writeSmallWorld(data);
  let running = await serveSite({ dir: out, data, port: 0 });
  const { port } = running.server.address();
  const { votes } = running;
  const address = `http://127.0.0.1:${port}`;
  const asked = [];
  const lines = [];
  running.server.on('request', ({ url }) => asked.push(url)).on('connection', (line) => lines.push(line));
  const settings = { ...EMPTY, ...reports && { server: typeof reports === 'function' ? await reports(address) : address, operator: OPERATOR } };
  const build = () => buildSite({ out, data, withData: false, settings });
  build();
  const visitor = await newVisitor();
  const page = await visitor.newPage();
  page.setDefaultTimeout(PATIENCE);
  const wrong = [];
  page.on('pageerror', (error) => wrong.push(error.message));
  await page.emulateTimezone(zone);
  await page.setViewport({ ...PHONE, isMobile: true, hasTouch: true });
  await page.evaluateOnNewDocument(() => localStorage.setItem('mobile-signal-map-welcome', 'closed'));
  const down = () => { running.server.close(); running.server.closeAllConnections(); };
  try {
    await run({
      page, address, asked, votes, down, out, build,
      sent: () => lines.reduce((sum, { bytesWritten }) => sum + bytesWritten, 0),
      up: async () => { running = await serveSite({ dir: out, data, port, votes }); },
      show: (path) => page.goto(`${address}/${path}`, { waitUntil: 'domcontentloaded' }),
      /** Until the page has all of its copies, and a moment more for the data. */
      kept: async () => {
        await page.waitForFunction(async () => (await Promise.all((await caches.keys()).map(async (name) => (await caches.open(name)).match(location.pathname)))).some(Boolean), { polling: 200 });
        await pause(1500);
      },
    });
    assert.deepEqual(wrong, []);
  } finally {
    await visitor.close();
    down();
    rmSync(temp, { recursive: true, force: true });
  }
}

/** The answer of the report form, by its words. */
export const answer = (page, name, words) => page.locator(`::-p-xpath(//label[.//input[@name="${name}"]][normalize-space()="${words}"])`).click();
