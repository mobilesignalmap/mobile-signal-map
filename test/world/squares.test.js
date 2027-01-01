// The squares of the speeds as the browser draws them, with the made-up world of small-world.js.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { toMap } from '../../site/js/projection.js';
import { noChrome } from '../needs.js';
import { visit } from '../site/abroad.js';
import { PLACES } from '../site/small-world.js';
import { PHONE, pause } from '../site/visit.js';

test('close by, a square of few phones covers a quarter of its place, so a reader can tell it from the others', { skip: noChrome }, () => {
  const [zoom, { lat, lon }] = [12, PLACES.berlin];
  return visit(async (page) => {
    await page.waitForNetworkIdle();
    await pause(500);
    // The square of size 14 around Berlin has 16 small ones, in four rows. Every third one is of few phones, from the first one on.
    const dot = (512 * 2 ** zoom) / 2 ** 16; // pixels
    const [left, top] = toMap(lon, lat).map((at, i) => (Math.floor(at * 2 ** 14) * 4 - at * 2 ** 16) * dot + [PHONE.width, PHONE.height][i] / 2);
    const picture = await page.screenshot({ encoding: 'base64' });
    const shares = await page.evaluate(async (picture, left, top, dot) => {
      const image = await createImageBitmap(new Blob([Uint8Array.from(atob(picture), (letter) => letter.charCodeAt(0))]));
      const pen = new OffscreenCanvas(image.width, image.height).getContext('2d');
      pen.drawImage(image, 0, 0);
      const land = getComputedStyle(document.documentElement).getPropertyValue('--land').trim().match(/\w\w/g).map((two) => parseInt(two, 16));
      return Array.from({ length: 16 }, (_, n) => {
        const [column, row] = [(n & 1) + ((n >> 1) & 2), ((n >> 1) & 1) + ((n >> 2) & 2)];
        const { data } = pen.getImageData(Math.round(left + column * dot), Math.round(top + row * dot), Math.round(dot), Math.round(dot));
        let count = 0;
        for (let i = 0; i < data.length; i += 4) if (land.some((value, k) => Math.abs(value - data[i + k]) > 8)) count++;
        return count / (data.length / 4);
      });
    }, picture, left, top, dot);
    shares.forEach((share, n) => assert.ok(Math.abs(share - (n % 3 ? 1 : 0.25)) < 0.1, `${n}: ${shares.map((one) => one.toFixed(2))}`));
  }, { hash: `#network=speed&map=${zoom}/${lat}/${lon}` });
});
