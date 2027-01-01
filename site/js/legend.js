// The key of the map: what its colours mean, from when the data is, and where it comes from.

import { h } from './dom.js';
import { stepWords } from './panel.js';
import { SETS } from './speed.js';
import { monthName, t } from './words.js';

const head = (words, openAbout) => h('div', { class: 'legend-title' }, h('h2', {}, words), h('button', { type: 'button', class: 'link', onclick: openAbout }, t('aboutLink')));
const entry = (look, words) => h('li', { class: look }, h('i', { class: look }), h('span', {}, words));

/** The speeds of a set. ends: where the next colour begins. months: of the tests, or empty while we do not know them. isClose: the map shows the small squares. grey: what a place
 *  without a colour means. choose(set) shows the other half. */
export const speedKey = ({ set, ends, months, isClose, grey, choose, openAbout }) => [
  head([t('legend.speed'), h('span', { class: 'half' }, ` ${t(`legend.on.${set}`)}`)], openAbout),
  h('fieldset', { class: 'halves' }, h('legend', { class: 'hidden' }, t('legend.speed')), SETS.map((one) => {
    const input = h('input', { type: 'radio', name: 'set', value: one, onchange: () => choose(one) });
    input.checked = one === set;
    return h('label', {}, input, h('span', {}, t(`legend.sets.${one}`)));
  })),
  // One bar with the numbers where a colour ends: whole words below each colour would run into each other on a small phone.
  h('ul', { class: 'steps' }, [...ends, null].map((end, i) => h('li', {}, h('i', { class: `${set}-${i + 1}` }), h('span', { class: 'hidden' }, stepWords(ends, i)), end && h('b', { 'aria-hidden': 'true' }, end)))),
  h('ul', {}, entry('none', grey)),
  months && h('p', { class: 'small' }, t(`legend.speedNote.${set}`, { months }), ' ', t(`legend.speedNote.${isClose ? 'close' : 'far'}`)),
];

/** One network: { name, few, old }. until: the month of the last record. isOurs: it is one of the Philippines, where the map also shows
 *  where mobile internet works on some network. In the rest of the world some countries have no networks. */
export const networkKey = ({ name, few, old }, { until, isOurs, openAbout }) => [
  head(t('legend.title', { network: name }), openAbout),
  h('ul', {}, few ? entry('signal-1', t('legend.mast', { network: name })) : [2, 1].map((level) => entry(`signal-${level}`, t(`level.${level}`))), isOurs && entry('works', t('legend.works')), entry('none', t('level.0'))),
  h('p', { class: 'small' }, few && `${t('legend.few', { network: name })} `, `${t('legend.grey')} `, t(old ? 'legend.sourceOld' : 'legend.source', { until: monthName(until) }), !isOurs && ` ${t('world.someLeftOut')}`),
];
