// Shared by the pages without a map: header, links to the other pages, and copies for offline use.

import { h, refill } from './dom.js';
import { isOpen, keep, readConfig } from './files.js';
import { logo } from './pictures.js';
import { readWords, t } from './words.js';

const $ = (id) => document.getElementById(id);
let turns = 0;

/**
 * Shows a page. name: its part of the texts. draw(config) returns the main content. isLocal: the page is only about the
 * Philippines. Returns { config, again }, where again() redraws the main content, or null if the page didn't load.
 */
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
    const content = await draw(config).catch(() => null); // a file it needs didn't load
    if (turn !== turns) return; // drawn again in the meantime
    refill($('main'), content);
    $('no-words').hidden = Boolean(content);
  }
}

/**
 * Saves copies for offline use, once the page has everything it needs. more: files that may be needed next. Resolves to
 * true if it worked.
 */
export const keepLater = (...more) => new Promise((resolve) => setTimeout(() => resolve(keep(...more)), 1000));
