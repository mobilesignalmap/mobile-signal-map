// Renders the longer texts in i18n/: sections with a title and paragraphs, lists, tables and subheadings.

import { h } from './dom.js';
import { put, withLinks } from './words.js';

/** values: fills the {placeholders} in the text. A part { fill: name } is replaced with the value itself. */
export function article(sections, values = {}) {
  const words = (text) => withLinks(put(text, values));
  const part = (one) => {
    if (one.title) return h('h3', {}, one.title);
    if (one.fill) return values[one.fill];
    if (one.list) return h('ul', {}, one.list.map((text) => h('li', {}, words(text))));
    if (!one.table) return h('p', {}, words(one));
    const [head, ...rows] = one.table;
    return h('div', { class: 'table' }, h('table', {},
      h('thead', {}, h('tr', {}, head.map((text) => h('th', { scope: 'col' }, text)))),
      h('tbody', {}, rows.map(([first, ...others]) => h('tr', {}, h('th', { scope: 'row' }, first), others.map((text) => h('td', {}, text)))))));
  };
  return sections.map(({ title, text }) => [h('h2', {}, title), text.map(part)]);
}
