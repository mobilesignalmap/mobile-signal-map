// Does everything on the page have its place? For the tests of the layout, in both faces of the map.
import { toMap } from '../../site/js/projection.js';
import { hash } from './visit.js';

/** The phones on which an open place has the least room. */
export const LOW_STRIPS = [{ width: 360, height: 640 }, { width: 360, height: 740 }, { width: 390, height: 844 }, { width: 412, height: 785 }];

/** Where a position is on the screen, by the address of the page. It has the zoom to one place after the point, so this is right to a few pixels. */
export async function onScreen(page, lon, lat, { width, height }) {
  const [zoom, y0, x0] = (await hash(page)).match(/map=([^&]+)/)[1].split('/').map(Number);
  const [[x, y], [mx, my]] = [toMap(lon, lat), toMap(x0, y0)];
  return [(x - mx) * 512 * 2 ** zoom + width / 2, (y - my) * 512 * 2 ** zoom + height / 2];
}

/** What one sees of an open place on a phone: { zoom, pin, share }. pin: whether it is in the free strip of the map with its name above it. share: how much of the height of its
 *  area is in that strip. area: west, south, east, north. */
export async function inSight(page, [lon, lat], [west, south, east, north], size) {
  const [top, bottom] = await page.evaluate(() => [document.querySelector('.networks').getBoundingClientRect().bottom, document.querySelector('#legend').getBoundingClientRect().top]);
  const [[x, y], [, first], [, last]] = await Promise.all([[lon, lat], [west, north], [east, south]].map((at) => onScreen(page, ...at, size)));
  return {
    zoom: Number((await hash(page)).match(/map=([^/]+)/)[1]),
    pin: x > 40 && x < size.width - 40 && y > top + 40 && y < bottom - 20,
    share: (Math.min(last, bottom) - Math.max(first, top)) / (last - first),
  };
}

/** Controls that somebody cannot press in their middle, because something else lies there or because they are outside of the screen. */
export const hidden = (page) => page.evaluate(() => {
  const all = document.querySelectorAll('#bar a, #bar input[type=text], #bar .icon, #bar button, #bar label, #foot button, #foot label, #panel .heading button');
  return [...all].filter((one) => one.offsetParent && !one.closest('[hidden]')).filter((one) => {
    const { left, right, top, bottom } = one.getBoundingClientRect();
    const [x, y] = [(left + right) / 2, (top + bottom) / 2];
    const above = document.elementFromPoint(x, y);
    return left < 0 || right > innerWidth + 0.5 || top < 0 || bottom > innerHeight + 0.5 || !(one.contains(above) || above?.contains(one));
  }).map((one) => one.textContent.trim() || one.getAttribute('aria-label') || one.id);
});

/** The parts of the page that lie on the map, and which of them touch each other. */
export const touching = (page) => page.evaluate(() => {
  const parts = ['.top', '.networks', '.locate', '#message', '#legend', '#tools', '#panel'].map((name) => [name, document.querySelector(name)?.getBoundingClientRect()]).filter(([, box]) => box?.width);
  return parts.flatMap(([a, one], i) => parts.slice(i + 1).filter(([, other]) => Math.min(one.right, other.right) - Math.max(one.left, other.left) > 1 && Math.min(one.bottom, other.bottom) - Math.max(one.top, other.top) > 1).map(([b]) => `${a} on ${b}`))
    .filter((pair) => pair !== '.top on #panel'); // the search stays in sight on the panel
});

/** Words that are cut, or that stand outside of the screen. */
export const cut = (page) => page.evaluate(() => [...document.querySelectorAll('#bar *, #legend *, #panel *, #welcome *')]
  // The title of a panel and that of a key have a button that is larger for a finger than it looks. A long row of networks can be pushed.
  .filter((one) => one.offsetWidth > 0 && getComputedStyle(one).clipPath === 'none' && !one.matches('.steps *, .heading, .legend-title, #search') && !one.closest('.networks.long'))
  .filter((one) => (one.scrollWidth > one.clientWidth + 1 && getComputedStyle(one).display !== 'inline') || one.getBoundingClientRect().right > innerWidth + 0.5)
  .map((one) => one.textContent.slice(0, 60)));
