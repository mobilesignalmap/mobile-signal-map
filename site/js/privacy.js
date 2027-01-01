// Privacy page. The text is in i18n/, the numbers are from core/rules.js, and the operator is from config.json.

import { FRESH_WEEKS, KEEP_WEEKS, MIN_PHONES } from '../core/rules.js';
import { article } from './article.js';
import { h } from './dom.js';
import { isOpen } from './files.js';
import { keepLater, showPage } from './page.js';
import { t } from './words.js';

const NUMBERS = { min: MIN_PHONES, weeks: KEEP_WEEKS, fresh: FRESH_WEEKS };

await showPage('privacy', async (config) => {
  const open = isOpen(config);
  const text = h('div', {}, article(t('sections'), NUMBERS));
  if (!open) text.querySelectorAll('[href^="report.html"]').forEach((link) => link.replaceWith(link.textContent)); // no page links to the form until reports are open
  return [
    h('h1', {}, t('heading')),
    !open && h('p', { class: 'note' }, t('closed')),
    text,
    h('h2', {}, t('who.title')),
    h('p', {}, open ? t('who.is', config.operator) : t('who.nobody')),
    config.hosts && h('p', {}, t('who.hosts', config)),
  ];
});
keepLater();
