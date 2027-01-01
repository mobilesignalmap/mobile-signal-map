// The page "Methodology". Nearly all of it is words, in i18n/. The numbers of the countries come from the same file as those on the map, so they always agree.

import { article } from './article.js';
import { h } from './dom.js';
import { keepLater, showPage } from './page.js';
import { countryName, countryNames } from './towns.js';
import { t } from './words.js';
import { readTile } from './world-tiles.js';

const index = readTile('data/world/signal/index.bin.gz');
index.catch(() => {}); // the page says it when it is drawn

/** In how many of 10 places the estimate was right, for each country, by the alphabet. */
const countries = (number) => h('ul', { class: 'countries' }, Object.entries(number).map(([cc, right]) => [countryName(cc), right]).sort(([a], [b]) => a.localeCompare(b, 'en'))
  .map(([name, right]) => h('li', {}, h('span', {}, name), h('b', {}, right))));

await showPage('method', async () => {
  const { head: { tested, leftOut } } = await index;
  return [h('h1', {}, t('heading')), h('p', {}, t('lead')), article(t('sections'), { tested: countries(tested.number), left: countryNames(leftOut) })];
});
keepLater('data/world/signal/index.bin.gz');
