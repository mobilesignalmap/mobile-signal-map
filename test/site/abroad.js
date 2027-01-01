// Helpers for the world map tests: a visitor in the time zone Europe/Berlin, with the test data of small-world.js.
import assert from 'node:assert/strict';
import { en, hash, soon, visit as anyVisit } from './visit.js';

export const visit = (run, options) => anyVisit(run, { small: true, zone: 'Europe/Berlin', ...options });
/** URL parameter that opens a place. */
export const at = ({ lat, lon }) => `place=${lat},${lon}`;
/** Section titles of a place outside the Philippines, in order. */
export const PARTS = [en.map.signal.title, en.map.speed.title.mobile, en.map.fiveg.title, en.map.speed.title.home, en.map.provider.title];
export const buttons = (page) => page.$$eval('.networks label', (all) => all.map((one) => one.textContent));
/** Waits until the buttons are these networks and Speed. */
export const row = (page, ...names) => soon(async () => assert.deepEqual(await buttons(page), [...names, 'Speed']));
/** Waits until the map is in this mode, Philippines or World. */
export const face = (page, name) => page.waitForFunction((name) => document.querySelector('#face').textContent === name, {}, name);
/** Switches modes with the second entry of the empty search. */
export async function turn(page, name) {
  await page.click('#search');
  await page.waitForSelector('#found li:nth-child(2)');
  await page.click('#found li:nth-child(2)');
  if (name) await face(page, name);
}
export const isAt = (page, file) => page.evaluate((file) => location.pathname.endsWith(file), file);
/** Position of the map: { zoom, lat, lon }. */
export const view = async (page) => { const [zoom, lat, lon] = /map=([^&]+)/.exec(await hash(page))[1].split('/').map(Number); return { zoom, lat, lon }; };
/** Number of pixels that differ between two screenshots. Small color differences are ignored, because text and round corners aren't always rendered the same. */
export const others = (page, ...pictures) => page.evaluate(async (pictures) => {
  const [one, other] = await Promise.all(pictures.map(async (picture) => {
    const image = await createImageBitmap(new Blob([Uint8Array.from(atob(picture), (letter) => letter.charCodeAt(0))]));
    const pen = new OffscreenCanvas(image.width, image.height).getContext('2d');
    pen.drawImage(image, 0, 0);
    return pen.getImageData(0, 0, image.width, image.height).data;
  }));
  let count = 0;
  for (let i = 0; i < one.length; i += 4) if ([0, 1, 2].some((k) => Math.abs(one[i + k] - other[i + k]) > 3)) count++;
  return count;
}, pictures);
/** Whether the map position is inside a box, which can cross the 180th meridian. */
export const isIn = ({ lat, lon }, [west, south, east, north]) => lat > south && lat < north && lon + (lon < west ? 360 : 0) > west && lon + (lon < west ? 360 : 0) < east;
