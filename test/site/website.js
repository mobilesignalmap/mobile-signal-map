// Runs a separate website for one test, which can go offline, be rebuilt, and use a real report server.
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { buildSite, serveSite } from '../../tools/site.js';
import { EMPTY } from '../needs.js';
import { writeSmallWorld } from './small-world.js';
import { OPERATOR, PATIENCE, PHONE, hasCopies, newVisitor } from './visit.js';

/**
 * Calls run() with a new website and visitor. `asked` lists the requested files and sent() returns the bytes sent so far.
 * down() and up() stop and restart the web server. `reports` is true for the test server of tools/site.js, or a function that
 * gets the website's URL and returns a server's. `small` and `zone` are the same as in visit().
 */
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
      kept: () => hasCopies(page),
    });
    assert.deepEqual(wrong, []);
  } finally {
    await visitor.close();
    down();
    rmSync(temp, { recursive: true, force: true });
  }
}

/** Selects an answer in the report form by its text. */
export const answer = (page, name, words) => page.locator(`::-p-xpath(//label[.//input[@name="${name}"]][normalize-space()="${words}"])`).click();
