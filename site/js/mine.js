// The reports made in this browser, and the buttons that delete them.

import { KEEP_WEEKS, LEVELS } from '../core/rules.js';
import { h, refill } from './dom.js';
import { placeLink } from './picker.js';
import { levelMark } from './levels.js';
import { outbox } from './sending.js';
import { t } from './words.js';

const DAY = 86_400_000;

export function minePage() {
  const status = h('p', { role: 'status', tabindex: '-1' });
  const list = h('ul', { class: 'mine' });
  const below = h('div', {});

  const draw = () => {
    const reports = outbox?.reports().reverse() ?? [];
    refill(list, reports.map((report) => item(report, () => remove(() => outbox.remove(report.id)))));
    const waiting = reports.some(({ state }) => state === 'waiting');
    refill(below,
      !reports.length && h('p', {}, t('mine.none')),
      waiting && h('button', { type: 'button', class: 'button', onclick: sendNow }, t('mine.sendNow')),
      reports.length > 1 && asked(t('mine.deleteAll'), t('mine.sureAll'), () => remove(outbox.removeAll)),
      reports.length > 0 && h('p', { class: 'small' }, t('mine.published')));
  };

  async function sendNow() {
    status.textContent = t('mine.sending');
    status.focus(); // the button may be gone in a moment
    await outbox.flush();
    status.textContent = t(outbox.reports().some(({ state }) => state === 'waiting') ? 'mine.stillWaiting' : 'mine.noneWaiting');
  }

  async function remove(edit) {
    const atServer = () => t(outbox.toForget() ? 'mine.deleting' : 'mine.deleted');
    edit();
    status.textContent = atServer();
    status.focus();
    await outbox.flush();
    status.textContent = atServer();
  }

  draw();
  document.addEventListener('reports', function again() {
    if (list.isConnected) draw();
    else document.removeEventListener('reports', again); // the reader is on another page now
  });
  return [h('h1', { tabindex: '-1' }, t('mine.title')), status, list, below, h('p', { class: 'small' }, t('mine.about', { weeks: KEEP_WEEKS }))];
}

function item({ code, place, brand, level, day, state }, remove) {
  const date = new Date(day * DAY).toLocaleDateString('en', { dateStyle: 'long', timeZone: 'UTC' });
  return h('li', {},
    levelMark(LEVELS[level]),
    h('div', {},
      h('a', { href: placeLink(code) }, place),
      h('p', {}, `${brand}: ${t('form.levels')[level]}`),
      h('p', { class: 'small' }, `${date}. ${t(`mine.${state}`)}.`),
      asked(t('mine.delete'), t('mine.sure'), remove)));
}

/** A button that asks once more. The browser's own question box is blocked inside some apps, so this one is ours. */
function asked(label, question, yes) {
  const box = h('div', { class: 'asked' });
  const close = () => box.replaceChildren(h('button', { type: 'button', class: 'link', onclick: open }, label));
  const open = () => {
    const sure = h('button', { type: 'button', class: 'button main', onclick: yes }, t('mine.yes'));
    box.replaceChildren(h('p', {}, question), sure, h('button', { type: 'button', class: 'button', onclick: () => {
      close();
      box.firstChild.focus();
    } }, t('mine.no')));
    sure.focus();
  };
  close();
  return box;
}
