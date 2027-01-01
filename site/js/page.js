// What the small pages beside the map have in common: the name, the ways to the other pages, and copies for a visit without internet.

import { h, refill } from './dom.js';
import { isOpen, keep, readConfig } from './files.js';
import { logo } from './pictures.js';
import { readWords, t } from './words.js';

const $ = (id) => document.getElementById(id);
let turns = 0;

/** Shows a page. name: whose words it needs. draw(config) gives what stands in the middle. isLocal: the page is only about the Philippines. Gives
 *  { config, again }, where again() draws the middle once more, or null when the page did not load. */
export async function showPage(name, draw, isLocal = false) {
  if (!await readWords(name)) return null;
  const config = await readConfig().catch(() => null);
  if (!config) {
    $('no-words').hidden = false;
    return null;
  }
  refill($('top'),
    h('a', { class: 'brand', href: './' }, logo(), h('span', {}, t('name'), isLocal && h('small', {}, t('country')))),
    h('a', { id: 'to-map', href: './' }, t('links.map')));
  const other = (page, href = `${page}.html`) => page !== name && h('li', {}, h('a', { href }, t(`links.${page}`)));
  refill($('links'), h('ul', {},
    isOpen(config) && [other('report'), name !== 'report' && other('mine', 'report.html#mine')],
    other('method'), other('privacy'), config.code && other('code', config.code)));
  await again();
  return { config, again };

  async function again() {
    const turn = ++turns;
    const content = await draw(config).catch(() => null); // a file it needs did not come
    if (turn !== turns) return; // the reader has gone on in the meantime
    refill($('main'), content);
    $('no-words').hidden = Boolean(content);
  }
}

/** Copies for later, when the page has all it needs. more: files that somebody may need next. Gives true when they are there. */
export const keepLater = (...more) => new Promise((resolve) => setTimeout(() => resolve(keep(...more)), 1000));
