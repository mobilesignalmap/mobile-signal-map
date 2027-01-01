// node tools/pictures/share.js   Draws the share pictures of both pages (1200 x 630, for Facebook and Messenger), the one of the repository (1280 x 640, for its settings on GitHub), the
// header of the README, and the world for docs/data.md. tour.js draws the moving picture of the README. All but the header show the measured speeds, so they have Ookla's credit in them,
// and lie in their folder, brand/ookla, under their licence. Draw them again with every new quarter. The header shows our own estimate around Manila Bay, from public domain records. It
// names no network: a place is green when any network should have signal there.
import { readFileSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { open } from './browser.js';
import { toEarth } from '../../site/js/projection.js';
import { FAR, WORLD_STEPS, speedAt, squareKey, step } from '../../site/js/speeds.js';
import { dot, isFew, LIMITS, spline } from '../../site/js/strength.js';
import { monthName } from '../../site/js/words.js';
import { worldPicture } from './world.js';

const path = (file) => join(import.meta.dirname, '../..', file);
const css = readFileSync(path('site/css/tokens.css'), 'utf8');
const color = (name) => css.match(new RegExp(`--${name}:\\s*#([0-9a-f]{6})`))[1].match(/../g).map((two) => parseInt(two, 16));
const json = (file) => JSON.parse(readFileSync(path(file)));
const about = json('data/ph/grid.json');
const grids = [...about.networks.map(({ id }) => id), 'land'].map((name) => gunzipSync(readFileSync(path(`data/ph/grid/${name}.bin.gz`))));
const few = about.networks.map((one) => isFew(one, about.networks));

/** The smooth map between the dots, as the page draws it: one value per network, and the land. */
function read(x, y) {
  const [column, row] = [Math.floor(x - 0.5), Math.floor(y - 0.5)];
  const [across, down] = [spline(x - 0.5 - column), spline(y - 0.5 - row)];
  const sum = [0, 0, 0, 0];
  if (column < 1 || row < 1 || column + 2 >= about.width || row + 2 >= about.height) return sum;
  for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) grids.forEach((grid, k) => { sum[k] += across[i] * down[j] * grid[(row + j - 1) * about.width + column + i - 1]; });
  return sum;
}

/** What to paint on land: 0 is grey. */
const signal = (values) => Math.max(...about.networks.map((_, i) => (values[i] >= LIMITS[1] && !few[i] ? 2 : values[i] >= LIMITS[0] ? 1 : 0)));

const OOKLA = 'data/ookla/mobile/';
const far = json(`${OOKLA}far/ph.json`);
const steps = new Map([...Object.keys(far.squares).filter((key) => key.length === FAR), ...far.few].map((key) => {
  const speed = speedAt(far, key);
  return [key, speed ? step(speed.down, 'mobile') + 1 : 0];
}));
const speed = (values, lon, lat) => steps.get(squareKey(lat, lon, FAR)) ?? 0;

/** A part of the country, [west, south, east, north], as a picture of the given width: every pixel is the average of a few looks at the map under it. */
function map([west, south, east, north], width, what, colors) {
  const paint = ['land', ...colors].map(color);
  const [[x0, y0], [x1, y1]] = [dot(about, west, north), dot(about, east, south)];
  const step = (x1 - x0) / width;
  const height = Math.round((y1 - y0) / step);
  const pixels = Buffer.alloc(width * height * 4);
  const LOOKS = 4;
  for (let y = 0, to = 0; y < height; y++) {
    for (let x = 0; x < width; x++, to += 4) {
      const sum = [0, 0, 0, 0];
      for (let j = 0; j < LOOKS; j++) for (let i = 0; i < LOOKS; i++) {
        const [column, row] = [x0 + (x + (i + 0.5) / LOOKS) * step, y0 + (y + (j + 0.5) / LOOKS) * step];
        const values = read(column, row);
        if (values[3] < 128) continue; // sea
        paint[what(values, ...toEarth((column + about.left) / about.world, (row + about.top) / about.world))].forEach((v, k) => { sum[k] += v; });
        sum[3]++;
      }
      if (!sum[3]) continue;
      for (let k = 0; k < 3; k++) pixels[to + k] = sum[k] / sum[3];
      pixels[to + 3] = (255 * sum[3]) / LOOKS ** 2;
    }
  }
  return { width, height, data: pixels.toString('base64') };
}

const svg = (name) => readFileSync(path(`brand/logo/${name}.svg`), 'utf8');
const browser = await open();
async function draw(file, width, height, scale, place, body) {
  const page = await browser.newPage();
  await page.setViewport({ width, height, deviceScaleFactor: scale });
  await page.goto(`file://${path('site/css/tokens.css')}`); // any page of this folder may read its font
  await page.setContent(`<!doctype html><style>${css}
    @font-face{font-family:P;src:url(data:font/woff2;base64,${readFileSync(path('site/fonts/public-sans-latin-wght-normal.woff2')).toString('base64')});font-weight:100 900}
    *{margin:0;box-sizing:border-box}body{width:${width}px;height:${height}px;background:#fff;color:var(--ink);font-family:P;overflow:hidden;position:relative}
    canvas{position:absolute;width:${place.width}px;left:${place.left}px;top:${place.top}px}h1{font-weight:700;letter-spacing:-.022em;line-height:1.08;text-wrap:balance}p{color:var(--grey)}
    ul{list-style:none;padding:0;display:flex;gap:28px}li{display:flex;align-items:center;gap:10px}i{width:22px;height:22px;border-radius:5px}</style><canvas></canvas>${body}`);
  const picture = place.box ? map(place.box, place.width * scale, place.what, place.colors)
    : worldPicture({ land: readFileSync(path('data/world/land.bin.gz')), far: readFileSync(path('data/ookla/world/mobile/far.bin.gz')), paint: ['land', ...place.colors].map(color), width: place.width * scale });
  await page.evaluate(({ width: w, height: h, data }) => {
    const canvas = document.querySelector('canvas');
    [canvas.width, canvas.height] = [w, h];
    canvas.getContext('2d').putImageData(new ImageData(Uint8ClampedArray.from(atob(data), (c) => c.charCodeAt(0)), w, h), 0, 0);
  }, picture);
  await page.evaluate(() => document.fonts.ready);
  await save(page, file);
  await page.close();
}
/** Facebook wants PNG. For the README there is WebP, which is a fifth as large. */
async function save(page, file) {
  await page.screenshot({ path: path(file), ...file.endsWith('.webp') && { type: 'webp', quality: 88 } });
  console.log(file, Math.round(statSync(path(file)).size / 1000), 'KB');
}
const lockup = (name, height) => svg(name).replace(/width="[\d.]+" height="32"/, `height="${height}"`);
const GREENS = ['signal-1', 'signal-2'], BLUES = [1, 2, 3, 4, 5].map((i) => `mobile-${i}`);

const { months, licence, credit, licenceUrl, url } = json(`${OOKLA}about.json`);
await draw('brand/ookla/share.png', 1200, 630, 1, { box: [116.7, 4.4, 126.8, 18.85], width: 404, left: 752, top: 20, what: speed, colors: BLUES }, `
  <div style="position:absolute;left:64px;top:60px">${lockup('lockup-philippines', 68)}</div>
  <h1 style="position:absolute;left:62px;top:186px;width:680px;font-size:74px">How good is the signal in your barangay?</h1>
  <p style="position:absolute;left:64px;top:446px;width:680px;font-size:28px;line-height:1.35;font-weight:500">A free map of mobile signal and internet speed.</p>
  <p style="position:absolute;left:64px;bottom:40px;font-size:15px">Map: mobile speed, ${months}. Speedtest by Ookla, ${licence}</p>`);
await draw('brand/ookla/world.png', 1200, 630, 1, { width: 990, left: 186, top: 192, colors: BLUES }, `
  <div style="position:absolute;left:64px;top:46px">${lockup('lockup', 50)}</div>
  <h1 style="position:absolute;left:62px;top:118px;width:1100px;font-size:57px">How good is the signal where you live?</h1>
  <p style="position:absolute;left:64px;bottom:40px;width:166px;font-size:14px;line-height:1.45">Mobile speed,<br>${months}.<br>Grey: too few tests, or none given out.<br>Speedtest by Ookla,<br>${licence}</p>`);
await draw('brand/ookla/repository.png', 1280, 640, 1, { width: 1000, left: 232, top: 222, colors: BLUES }, `
  <div style="position:absolute;left:64px;top:52px">${lockup('lockup', 60)}</div>
  <h1 style="position:absolute;left:63px;top:134px;width:1160px;font-size:54px">An open map of mobile signal, speed and 5G</h1>
  <p style="position:absolute;left:64px;bottom:48px;width:180px;font-size:14px;line-height:1.45">Mobile speed,<br>${months}.<br>Grey: too few tests, or none given out.<br>Speedtest by Ookla,<br>${licence}</p>`);
writeFileSync(path('brand/ookla/CREDIT.txt'), `The pictures in this folder\n\n${credit}\nLicence: ${licence}, ${licenceUrl}\nData: ${url}\nChanged: averages, rounded, as colours of a map.\nShape of the Philippines and names of its places: NAMRIA and PSA through OCHA, CC BY 3.0 IGO. Land of the world: Natural Earth, public domain. Names of towns in other countries: GeoNames, CC BY 4.0.\nStreets, where there are some: OpenFreeMap, OpenMapTiles, OpenStreetMap, ODbL. Tests with 5G, where there are some: RTR-Netztest, CC BY 4.0.\n`);

// The world in docs/data.md: larger, with a key, because nobody can press on it.
const ends = WORLD_STEPS.mobile;
const keys = [...ends, null].map((end, i) => `<li><i style="background:var(--mobile-${i + 1})"></i>${i === 0 ? `Under ${end}` : end ? `${ends[i - 1]} to ${end}` : `${ends.at(-1)} Mbps or more`}</li>`).toReversed();
await draw('brand/ookla/world-with-key.webp', 1000, 470, 2, { width: 960, left: 28, top: 14, colors: BLUES }, `
  <div style="position:absolute;left:28px;bottom:20px;width:230px;font-size:12px;line-height:1.5"><b style="font-size:13px">Measured mobile speed</b>
  <ul style="display:grid;gap:3px;margin:7px 0 9px">${keys.join('')}<li><i style="background:var(--land)"></i>Too few tests, or none given out</li></ul><p>${months}. Speedtest<br>by Ookla, ${licence}</p></div>
  <style>li{gap:7px}i{flex:none;width:18px;height:12px;border-radius:3px}</style>`);
await draw('brand/readme-header.webp', 1280, 320, 2, { box: [119.55, 13.35, 122.1, 15.35], width: 700, left: 640, top: -124, what: signal, colors: GREENS }, `
  <div style="position:absolute;left:64px;top:62px">${lockup('lockup', 64)}</div>
  <p style="position:absolute;left:64px;top:152px;width:640px;font-size:24px;line-height:1.45">An open map of mobile signal and internet speed.<br>The world, and every barangay of the Philippines.</p>
  <p style="position:absolute;left:64px;bottom:26px;font-size:13px">Map: estimated 4G signal around Manila Bay, any network. From masts that phones recorded until ${monthName(about.until)}</p>`);
await browser.close();
