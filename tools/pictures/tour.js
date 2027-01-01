// node tools/pictures/tour.js   Draws the moving picture of the README from the real page, once as a computer shows it and once as a phone does, and for each a still one for people who
// asked their system for less motion: somebody searches Berlin, chooses a network, and then searches a barangay. It needs img2webp, which is in the package "webp" of Homebrew and Debian.
// The picture shows Ookla's speeds, so it lies in brand/ookla, under their licence. Draw it again with every new quarter.
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { buildSite, serveSite } from '../site.js';
import { open } from './browser.js';

// from: what the map shows at first. middle: of the part of the map that an open place leaves free.
const SIZES = [
  { name: 'readme-tour', width: 960, height: 600, scale: 5 / 3, from: '1.5/40/10', middle: [680, 290] },
  { name: 'readme-tour-phone', width: 390, height: 720, scale: 2, from: '1.2/40/10', middle: [195, 215] },
];
const STEP = 70; // milliseconds between two pictures while something moves
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** Runs in the page before its own scripts. The page gets a clock that stands still until we move it on, so the picture runs smoothly however slow the computer is. */
function holdTheClock() {
  localStorage.setItem('mobile-signal-map-welcome', 'closed');
  let [now, last] = [performance.now(), 0];
  const waiting = new Map();
  performance.now = () => now;
  window.requestAnimationFrame = (run) => { waiting.set(++last, run); return last; };
  window.cancelAnimationFrame = (id) => waiting.delete(id);
  window.tick = (ms) => {
    now += ms;
    const all = [...waiting.values()];
    waiting.clear();
    for (const run of all) run(now);
    for (const one of document.getAnimations()) {
      one.pause();
      one.currentTime += ms;
      if (one.currentTime >= one.effect.getComputedTiming().endTime) one.finish();
    }
  };
  const loading = setInterval(() => window.tick(16), 16);
  window.hold = () => clearInterval(loading);
}

async function tour(address, { name, width, height, scale, from, middle }) {
  const folder = mkdtempSync(join(tmpdir(), 'mobile-signal-map-tour-'));
  const out = (file) => join(import.meta.dirname, '../../brand/ookla', file);
  const browser = await open(); // one for each size, because Chrome lets a page rest while another one lies in front of it
  const page = await browser.newPage();
  const phone = width < 700;
  await page.setViewport({ width, height, deviceScaleFactor: scale, isMobile: phone, hasTouch: phone });
  await page.emulateTimezone('Europe/Berlin');
  await page.evaluateOnNewDocument(holdTheClock);
  await page.goto(`${address}#network=speed&map=${from}`, { waitUntil: 'networkidle0', timeout: 60_000 });
  await pause(1500);
  await page.evaluate(() => { window.hold(); document.head.insertAdjacentHTML('beforeend', '<style>* { caret-color: transparent !important; outline: none !important; }</style>'); });

  const frames = []; // [file, milliseconds]
  /** Until everything that the page has asked for is there and drawn. */
  const settle = async () => { for (let i = 0; i < 3; i++) { await page.waitForNetworkIdle({ idleTime: 50, timeout: 30_000 }); await page.evaluate(() => window.tick(0)); await pause(20); } };
  /** One picture that stays for so long. */
  const show = async (ms) => {
    const file = join(folder, `${String(frames.length).padStart(3, '0')}.png`);
    await page.screenshot({ path: file });
    frames.push([file, ms]);
  };
  /** What moves by itself, for so long. */
  const play = async (ms) => { for (let at = 0; at < ms; at += STEP) { await page.evaluate((step) => window.tick(step), STEP); await settle(); await show(STEP); } };
  const search = async (name) => {
    await page.focus('#search');
    for (const letter of name) { await page.keyboard.type(letter); await pause(300); await settle(); await show(90); }
    await show(450);
    await page.keyboard.press('Enter');
    await page.waitForFunction((name) => document.querySelector('#panel h2')?.textContent === name && !document.querySelector('#panel .waiting'), { polling: 100 }, name);
  };

  await show(900);
  await search('Berlin');
  await play(1600);
  await show(1100);
  await page.evaluate(() => document.querySelector('#bar [value=telekom]').click());
  await play(140);
  await show(300);
  await page.mouse.move(...middle);
  for (let i = 0; i < 11; i++) { await page.mouse.wheel({ deltaY: 600 }); await play(STEP); } // farther away, as two fingers do it on a phone
  await play(420);
  await show(1500);
  await page.screenshot({ path: out(`${name}-still.webp`), type: 'webp', quality: 88 });
  await search('Sambag I');
  await play(280);
  await show(2600);
  await browser.close();

  const run = spawnSync('img2webp', ['-loop', '0', ...frames.flatMap(([file, ms]) => ['-d', String(ms), '-lossy', '-q', '70', '-m', '4', file]), '-o', out(`${name}.webp`)], { encoding: 'utf8' });
  if (run.status !== 0) throw new Error(run.error?.code === 'ENOENT' ? 'img2webp not found. It\'s part of the "webp" package.' : run.stderr);
  rmSync(folder, { recursive: true });
  for (const file of [`${name}.webp`, `${name}-still.webp`]) console.log(`brand/ookla/${file}`, Math.round(statSync(out(file)).size / 1000), 'KB');
  console.log(frames.length, 'frames,', frames.reduce((sum, [, ms]) => sum + ms, 0) / 1000, 'seconds');
}

const dir = mkdtempSync(join(tmpdir(), 'mobile-signal-map-'));
const { server } = await serveSite({ dir: buildSite({ out: dir, withData: false }), port: 0 });
await Promise.all(SIZES.map((size) => tour(`http://127.0.0.1:${server.address().port}/`, size)));
server.close();
server.closeAllConnections();
rmSync(dir, { recursive: true });
