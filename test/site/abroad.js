// What the tests of the map abroad have in common: a visitor from Berlin in the made-up world of small-world.js, and what the page shows.
import assert from 'node:assert/strict';
import { en, hash, soon, visit as anyVisit } from './visit.js';

export const visit = (run, options) => anyVisit(run, { small: true, zone: 'Europe/Berlin', ...options });
/** The part of an address that opens a place. */
export const at = ({ lat, lon }) => `place=${lat},${lon}`;
/** The parts of a place abroad, in their order. */
export const PARTS = [en.map.signal.title, en.map.speed.title.mobile, en.map.fiveg.title, en.map.speed.title.home, en.map.provider.title];
/** The names on the buttons at the top. */
export const buttons = (page) => page.$$eval('.networks label', (all) => all.map((one) => one.textContent));
/** Waits until the buttons are these networks, and Speed. */
export const row = (page, ...names) => soon(async () => assert.deepEqual(await buttons(page), [...names, 'Speed']));
/** Waits until the map has this face: Philippines or World. */
export const face = (page, name) => page.waitForFunction((name) => document.querySelector('#face').textContent === name, {}, name);
/** To the other face, by the line that the search has for it before somebody types. */
export async function turn(page, name) {
  await page.click('#search');
  await page.waitForSelector('#found li:nth-child(2)');
  await page.click('#found li:nth-child(2)');
  if (name) await face(page, name);
}
/** Whether the address of the page ends like this. */
export const isAt = (page, file) => page.evaluate((file) => location.pathname.endsWith(file), file);
/** What the map shows: { zoom, lat, lon }. */
export const view = async (page) => { const [zoom, lat, lon] = /map=([^&]+)/.exec(await hash(page))[1].split('/').map(Number); return { zoom, lat, lon }; };
/** How many pixels of two pictures of the page are not the same. The browser draws a letter or a round corner now and then a little differently. */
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
/** Whether what the map shows lies in a box, also when that goes over the 180th meridian. */
export const isIn = ({ lat, lon }, [west, south, east, north]) => lat > south && lat < north && lon + (lon < west ? 360 : 0) > west && lon + (lon < west ? 360 : 0) < east;
