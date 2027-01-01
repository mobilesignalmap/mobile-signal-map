// The legend: what the colors mean, and the date and source of the data.

import { h } from './dom.js';
import { stepWords } from './panel.js';
import { SETS } from './speed.js';
import { monthName, t } from './words.js';

const head = (words, openAbout) => h('div', { class: 'legend-title' }, h('h2', {}, words), h('button', { type: 'button', class: 'link', onclick: openAbout }, t('aboutLink')));
const entry = (look, words) => h('li', { class: look }, h('i', { class: look }), h('span', {}, words));

/**
 * Legend for the speeds of a set. ends: where each next color starts. months: period of the tests, empty until loaded.
 * isClose: the map shows the small squares. grey: text for places without a color. choose(set) switches to the other set.
 */
export const speedKey = ({ set, ends, months, isClose, grey, choose, openAbout }) => [
  head([t('legend.speed'), h('span', { class: 'half' }, ` ${t(`legend.on.${set}`)}`)], openAbout),
  h('fieldset', { class: 'halves' }, h('legend', { class: 'hidden' }, t('legend.speed')), SETS.map((one) => {
    const input = h('input', { type: 'radio', name: 'set', value: one, onchange: () => choose(one) });
    input.checked = one === set;
    return h('label', {}, input, h('span', {}, t(`legend.sets.${one}`)));
  })),
  // One bar with a number at each color change. Full text below each color would overlap on a small phone.
  h('ul', { class: 'steps' }, [...ends, null].map((end, i) => h('li', {}, h('i', { class: `${set}-${i + 1}` }), h('span', { class: 'hidden' }, stepWords(ends, i)), end && h('b', { 'aria-hidden': 'true' }, end)))),
  h('ul', {}, entry('none', grey)),
  months && h('p', { class: 'small' }, t(`legend.speedNote.${set}`, { months }), ' ', t(`legend.speedNote.${isClose ? 'close' : 'far'}`)),
];

/**
 * Legend for one network: { name, few, old }. until: last month of the data. isOurs: a Philippine network. That map also
 * shows where mobile data works on some network, and the world map has countries without networks.
 */
export const networkKey = ({ name, few, old }, { until, isOurs, openAbout }) => [
  head(t('legend.title', { network: name }), openAbout),
  h('ul', {}, few ? entry('signal-1', t('legend.mast', { network: name })) : [2, 1].map((level) => entry(`signal-${level}`, t(`level.${level}`))), isOurs && entry('works', t('legend.works')), entry('none', t('level.0'))),
  h('p', { class: 'small' }, few && `${t('legend.few', { network: name })} `, `${t('legend.grey')} `, t(old ? 'legend.sourceOld' : 'legend.source', { until: monthName(until) }), !isOurs && ` ${t('world.someLeftOut')}`),
];
