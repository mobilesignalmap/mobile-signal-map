// What people and phones reported at a place: for each network the mark, the words and the numbers behind them. Its own words are the part "answers" of i18n/.
// Where reports are not open, nobody loads any of this.

import { labelOf } from '../core/label.js';
import { FRESH_WEEKS, LEVELS, MIN_PHONES } from '../core/rules.js';
import { COUNTRY } from './country.js';
import { h } from './dom.js';
import { levelMark } from './levels.js';
import { monthName, put, t, withLinks } from './words.js';

const sum = (list) => list.reduce((a, b) => a + b, 0);

// n is [none, calls, weak, good]. How many phones say what the label says?
const BEHIND = { good: [3], weak: [0, 1, 2], calls: [0, 1], none: [0], mixed: [0], once: [0] };
const behind = (label, n) => sum(BEHIND[label].map((level) => n[level]));

/** The four levels have a mark. An answer between them, or none at all, has only words. */
const mark = (label) => LEVELS.includes(label) && levelMark(label);
const small = (...content) => h('p', { class: 'small' }, content);

/** A row for each network, in the order of networks, or null when no network has an answer there. file is the results file of the town, or null when there is none. */
export function reported(file, code, networks) {
  const answers = file?.areas[`${COUNTRY}:${code}`];
  if (!answers) return null;
  return h('section', { class: 'reported' }, h('h3', {}, t('reports.title')),
    file.pretend && h('p', { class: 'pretend' }, t('answers.pretend')),
    h('table', {}, h('tbody', {}, networks.map(({ id, name }) => h('tr', { class: answers[id] ? null : 'gap' },
      h('th', { scope: 'row' }, name), h('td', {}, answers[id] && mark(answers[id].label)), h('td', {}, answers[id] ? words(answers[id]) : t('answers.labels.few.big')))))),
    networks.some(({ id }) => !answers[id]) && small(t('answers.gap')));
}

function words({ label, sure, outage, n, people, last, inside, outside, powercut, showed5g }) {
  const phones = sum(n);
  const counted = outage ? [0, ...n.slice(1)] : n; // after an outage the answer is about the others
  // Old reports count half, so now and then these numbers alone would give another answer. Then we say why.
  const half = labelOf({ n, w: n, short: outage || label === 'once' }).label !== label;
  const row = (level) => h('tr', {}, h('th', { scope: 'row' }, t(`answers.levels.${level}`)), h('td', {}, n[level]));
  return [
    h('p', { class: 'big' }, t(`answers.labels.${label}.big`)),
    small(sure && `${t(`answers.sure.${sure}`)}. `, t(`answers.labels.${label}.small`, { k: behind(label, counted), n: sum(counted) }), ' ', t('answers.latest', { month: monthName(last) })),
    half && small(t('answers.half', { fresh: FRESH_WEEKS })),
    outage && small(t('answers.outage', { k: n[0] })),
    showed5g && small(t('answers.showed5g', { min: MIN_PHONES })),
    h('details', {}, h('summary', { class: 'small' }, t('answers.numbers')),
      h('table', {}, h('tbody', {}, [3, 2, 1, 0].map(row))),
      side('inside', inside), side('outside', outside),
      powercut && small(t('answers.power'), ': ', t('answers.powerStays', { k: powercut[0], n: sum(powercut) }), '.'),
      small(t('answers.typed', { people, n: phones }))),
  ];
}

const side = (where, part) => part && small(t(`answers.${where}`), ': ', t(`answers.labels.${part.label}.word`), ' (', t('answers.phones', { n: sum(part.n) }), ').');

/** What "About this map" says about reports. */
export const aboutReports = () => h('section', { class: 'plain' }, h('h3', {}, t('answers.about.title')),
  t('answers.about.text').map((text) => h('p', {}, put(text, { min: MIN_PHONES, fresh: FRESH_WEEKS }))),
  h('p', {}, withLinks(t('answers.about.more'), true)),
  h('div', { class: 'ways' }, h('a', { class: 'button', href: 'report.html' }, t('links.report')), h('a', { class: 'button', href: 'report.html#mine' }, t('links.mine'))));
