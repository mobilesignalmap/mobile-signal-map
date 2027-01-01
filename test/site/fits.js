// Layout checks shared by the tests of both map modes.
import { toMap } from '../../site/js/projection.js';
import { hash } from './visit.js';

/** Phone sizes with the least room around an open place. */
export const LOW_STRIPS = [{ width: 360, height: 640 }, { width: 360, height: 740 }, { width: 390, height: 844 }, { width: 412, height: 785 }];

/** Screen position of a coordinate, based on the URL. The zoom there has one decimal, so this can be off by a few pixels. */
export async function onScreen(page, lon, lat, { width, height }) {
  const [zoom, y0, x0] = (await hash(page)).match(/map=([^&]+)/)[1].split('/').map(Number);
  const [[x, y], [mx, my]] = [toMap(lon, lat), toMap(x0, y0)];
  return [(x - mx) * 512 * 2 ** zoom + width / 2, (y - my) * 512 * 2 ** zoom + height / 2];
}

/**
 * Visibility of an open place on a phone: { zoom, pin, share }. `pin` is true if the pin and its label are in the free strip of the map.
 * `share` is how much of the area's height is in that strip. The area is [west, south, east, north].
 */
export async function inSight(page, [lon, lat], [west, south, east, north], size) {
  const [top, bottom] = await page.evaluate(() => [document.querySelector('.networks').getBoundingClientRect().bottom, document.querySelector('#legend').getBoundingClientRect().top]);
  const [[x, y], [, first], [, last]] = await Promise.all([[lon, lat], [west, north], [east, south]].map((at) => onScreen(page, ...at, size)));
  return {
    zoom: Number((await hash(page)).match(/map=([^/]+)/)[1]),
    pin: x > 40 && x < size.width - 40 && y > top + 40 && y < bottom - 20,
    share: (Math.min(last, bottom) - Math.max(first, top)) / (last - first),
  };
}

/** Controls whose center is covered or off screen. */
export const hidden = (page) => page.evaluate(() => {
  const all = document.querySelectorAll('#bar a, #bar input[type=text], #bar .icon, #bar button, #bar label, #foot button, #foot label, #panel .heading button');
  return [...all].filter((one) => one.offsetParent && !one.closest('[hidden]')).filter((one) => {
    const { left, right, top, bottom } = one.getBoundingClientRect();
    const [x, y] = [(left + right) / 2, (top + bottom) / 2];
    const above = document.elementFromPoint(x, y);
    return left < 0 || right > innerWidth + 0.5 || top < 0 || bottom > innerHeight + 0.5 || !(one.contains(above) || above?.contains(one));
  }).map((one) => one.textContent.trim() || one.getAttribute('aria-label') || one.id);
});

/** Pairs of elements on the map that overlap. */
export const touching = (page) => page.evaluate(() => {
  const parts = ['.top', '.networks', '.locate', '#message', '#legend', '#tools', '#panel'].map((name) => [name, document.querySelector(name)?.getBoundingClientRect()]).filter(([, box]) => box?.width);
  return parts.flatMap(([a, one], i) => parts.slice(i + 1).filter(([, other]) => Math.min(one.right, other.right) - Math.max(one.left, other.left) > 1 && Math.min(one.bottom, other.bottom) - Math.max(one.top, other.top) > 1).map(([b]) => `${a} on ${b}`))
    .filter((pair) => pair !== '.top on #panel'); // the search stays above the panel
});

/** Elements with cut off or off-screen text. */
export const cut = (page) => page.evaluate(() => [...document.querySelectorAll('#bar *, #legend *, #panel *, #welcome *')]
  // The titles of the panel and the legend have buttons with a larger touch area. Long rows of networks can be scrolled.
  .filter((one) => one.offsetWidth > 0 && getComputedStyle(one).clipPath === 'none' && !one.matches('.steps *, .heading, .legend-title, #search') && !one.closest('.networks.long'))
  .filter((one) => (one.scrollWidth > one.clientWidth + 1 && getComputedStyle(one).display !== 'inline') || one.getBoundingClientRect().right > innerWidth + 0.5)
  .map((one) => one.textContent.slice(0, 60)));
