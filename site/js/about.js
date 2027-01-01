// "About this map" in the panel. Its words are the part "about" of i18n/. Nobody loads them before somebody asks.

import { h } from './dom.js';
import { small } from './panel.js';
import { town } from './pictures.js';
import { countryNames } from './towns.js';
import { monthName, put, t, withLinks } from './words.js';

/** until: the month of the last record of a mast. world: what world.js gives while the map shows the world, else null. speeds and tests: the files about both kinds of data
 *  from Ookla. config: that of the website. answers: js/answer.js, or false where reports are not open. showWelcome() opens the introduction again. */
export function aboutPart({ until, world, speeds, tests, config: { code, downloads }, answers, showWelcome }) {
  const [low, high] = world?.tested.others ?? [];
  const values = {
    ...(world && { left: countryNames(world.leftOut), only: countryNames(world.tested.never), low, high }),
    until: monthName(until), months: speeds.months, from: monthName(tests.from), to: monthName(tests.to), speeds: speeds.credit, tests: tests.credit, code, downloads,
  };
  const words = (text) => withLinks(put(text, values), true);
  return [
    h('section', {}, h('p', {}, t('about.lead')), h('button', { type: 'button', class: 'button', onclick: showWelcome }, t('about.again'))),
    answers && answers.aboutReports(),
    // Some parts are the same everywhere: the world names them by their id.
    t(world ? 'about.world' : 'about.parts').map((one) => (one.title ? one : t('about.parts').find(({ id }) => id === one.id))).map(({ picture, title, text }) => h('section', { class: 'plain' }, h('h3', {}, picture && town(picture), title), text.map((one) => h('p', {}, words(one))))),
    h('section', {}, h('h3', {}, t('about.use.title')), [...t('about.use.lines'), code && t('about.use.code', values), downloads && t('about.use.downloads', values)].map((text) => text && h('p', {}, words(text)))),
    h('section', {}, h('h3', {}, t('about.credits')), t('about.list').map((text) => small(words(text)))),
  ];
}
