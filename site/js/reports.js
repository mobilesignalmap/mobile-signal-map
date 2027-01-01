// The report page: the form, and the reports made in this browser at #mine.

import { COUNTRY } from './country.js';
import { h } from './dom.js';
import { isOpen } from './files.js';
import { minePage } from './mine.js';
import { keepLater, showPage } from './page.js';
import { placeLink } from './picker.js';
import { reportPage } from './report.js';
import { outbox } from './sending.js';
import { t } from './words.js';

const address = () => new URLSearchParams(location.hash.slice(1));
let map = './'; // link back to the map, to the place the visitor came from
const offline = h('p', { class: 'small', role: 'status' });

const page = await showPage('report', draw, true);
if (page) {
  addEventListener('hashchange', async () => {
    await page.again();
    document.querySelector('h1')?.focus();
  });
  outbox?.flush();
  addEventListener('online', () => outbox?.flush());
  // Everything the form needs, so it can be filled in without a signal.
  const ready = await keepLater(...['towns', 'names', 'areas', 'networks'].map((file) => `data/${COUNTRY}/${file}.json`), 'core/area.js', 'vendor/h3-js.js');
  if (ready && isOpen(page.config)) offline.textContent = t('form.offlineReady');
}

async function draw(config) {
  const mine = address().has('mine');
  const place = address().get('place');
  if (place) map = placeLink(place);
  document.getElementById('to-map').href = map;
  document.title = mine ? `${t('mine.title')}: ${t('name')} ${t('country')}` : t('title');
  const tab = (hash, words, here) => h('a', { href: hash, 'aria-current': here && 'page' }, words);
  return [
    (isOpen(config) || outbox?.reports().length > 0) && h('nav', { class: 'tabs', 'aria-label': t('tabs.label') }, tab('#new', t('tabs.form'), !mine), tab('#mine', t('tabs.mine'), mine)),
    mine ? minePage() : [await reportPage(config, place), offline],
  ];
}
