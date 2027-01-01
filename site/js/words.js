// The words of a page. All of them are in site/i18n/en.json, and tools/site.js cuts them into one small file for each part of the website. They are English, so
// the browser has to write numbers, dates and the names of countries in English too, whatever it speaks itself. That is why 'en' stands in each of those calls.

import { h } from './dom.js';
import { readJson } from './files.js';

const readPart = (part) => readJson(`i18n/${part}.json`);

let words;

/** name: whose words we need, map, report, privacy or method. parts: more of them, as for addWords. Gives true when they are here. Else the page says in the words of its own HTML
 *  that it did not load. */
export async function readWords(name, ...parts) {
  try {
    const [all, ...others] = await Promise.all([name, ...parts].map(readPart));
    words = { ...all, ...Object.fromEntries(parts.map((part, i) => [part, others[i]])) };
  } catch {
    document.getElementById('no-words').hidden = false;
    return false;
  }
  document.title = t('title');
  return true;
}

/** More words of the same page, which not everybody needs: t('about.title') after addWords('about'). */
export async function addWords(part) {
  words[part] = await readPart(part);
}

/** t('legend.title', { network: 'Globe' }) */
export function t(key, values = {}) {
  const text = key.split('.').reduce((at, part) => at[part], words);
  return typeof text === 'string' ? put(text, values) : text;
}

export const put = (text, values) =>
  text.replace(/\{(\w+)\}/g, (_, name) => (typeof values[name] === 'number' ? values[name].toLocaleString('en') : values[name]));

/** A text in which links are written as [words](address), and what stands out as **words**. away: the links leave the page open. */
export const withLinks = (text, away = false) => text.split(/(\[[^\]]+\]\((?:[^()]|\([^)]*\))+\)|\*\*.+?\*\*)/).map((part) => {
  const [, words, href] = /^\[(.+?)\]\((.+)\)$/.exec(part) ?? [];
  return href ? h('a', { href, ...(away && { rel: 'noopener', target: '_blank' }) }, words) : part.startsWith('**') ? h('b', {}, part.slice(2, -2)) : part;
});

/** '2024-03' as "March 2024". */
export const monthName = (text) => new Date(`${text.slice(0, 7)}-01T00:00:00Z`).toLocaleDateString('en', { month: 'long', year: 'numeric', timeZone: 'UTC' });
