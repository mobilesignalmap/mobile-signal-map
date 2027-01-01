// The texts of a page. They're all in site/i18n/en.json, and tools/site.js splits them into one small file per part of the
// website. They're in English, so numbers, dates and country names need 'en' too, whatever the browser's language is.

import { h } from './dom.js';
import { readJson } from './files.js';

const readPart = (part) => readJson(`i18n/${part}.json`);

let words;

/**
 * Loads the texts. name: map, report, privacy or method. parts: more of them, as for addWords. Resolves to true if they
 * loaded. Otherwise the page shows the error message in its HTML.
 */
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

/** Loads a part that not every visitor needs: t('about.title') after addWords('about'). */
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

/** Renders a text with [links](address) and **bold**. away: open links in a new tab. */
export const withLinks = (text, away = false) => text.split(/(\[[^\]]+\]\((?:[^()]|\([^)]*\))+\)|\*\*.+?\*\*)/).map((part) => {
  const [, words, href] = /^\[(.+?)\]\((.+)\)$/.exec(part) ?? [];
  return href ? h('a', { href, ...(away && { rel: 'noopener', target: '_blank' }) }, words) : part.startsWith('**') ? h('b', {}, part.slice(2, -2)) : part;
});

/** '2024-03' becomes "March 2024". */
export const monthName = (text) => new Date(`${text.slice(0, 7)}-01T00:00:00Z`).toLocaleDateString('en', { month: 'long', year: 'numeric', timeZone: 'UTC' });
