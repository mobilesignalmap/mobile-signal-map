// What the pages may say. All words are in site/i18n/en.json.
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { monthName, t, withLinks } from '../../site/js/words.js';
import { cutWords } from '../../tools/site.js';
import { root } from '../needs.js';
import { PARTS } from './parts.js';
import { speak } from './speak.js';

const read = (file) => readFileSync(join(root, 'site', file), 'utf8');
const walk = (value, path = '') =>
  typeof value === 'string' ? [[path, value]] : Object.entries(value).flatMap(([key, child]) => walk(child, path ? `${path}.${key}` : key));
const english = JSON.parse(read('i18n/en.json'));
const all = ({ map = {}, about = {}, method = {} }) => walk({ map, about, method }).map(([, text]) => text);

// The words and their keys

/** A script and everything that it imports, also later. */
function scriptsOf(file, found = new Set([file])) {
  for (const [, path] of read(file).matchAll(/(?:from |import\()'\.\/([\w-]+\.js)'/g)) {
    if (!found.has(`js/${path}`)) scriptsOf(`js/${path}`, found.add(`js/${path}`));
  }
  return found;
}

test('every page has the words that its scripts ask for, and there are no words that nobody asks for', () => {
  const used = new Set();
  const cut = cutWords();
  for (const [start, page, ...more] of [['app', 'map', 'world', 'about', 'answers'], ['reports', 'report'], ['privacy', 'privacy'], ['method', 'method']]) {
    const words = { ...cut[page], ...Object.fromEntries(more.map((part) => [part, cut[part]])) };
    const keys = walk(words).map(([key]) => key);
    const has = (key) => keys.some((one) => one === key || one.startsWith(`${key}.`));
    const code = [...scriptsOf(`js/${start}.js`)].map(read).join('\n').replace(/^\s*(\/\/|\/?\*).*$/gm, ''); // without the comments
    const asked = [...code.matchAll(/\bt\('([\w.]+)'/g)].map(([, key]) => key);
    for (const key of asked) assert.ok(has(key), `${page}: ${key} is missing`);
    // Some keys are written without t( next to them, and of others only the beginning is written.
    const named = [...asked, ...[...code.matchAll(/'([a-z]\w*(?:\.\w+)*)'/g)].map(([, key]) => key).filter(has)];
    const begun = [...code.matchAll(/`([a-z]\w*\.[^`$]*)\$\{/g)].map(([, start]) => start);
    for (const [, start] of code.matchAll(/\bt\(`([\w.]+\.)\$\{/g)) assert.ok(keys.some((key) => key.startsWith(start)), `${page}: ${start}... is missing`);
    for (const key of keys) if (named.some((one) => key === one || key.startsWith(`${one}.`)) || begun.some((start) => key.startsWith(start))) used.add(`${page} ${key}`);
  }
  for (const [part, words] of Object.entries(cut)) {
    for (const [key] of walk(words)) {
      const pages = english.common[key.split('.')[0]] ? ['map', 'report', 'privacy', 'method'] : [part];
      assert.ok(pages.some((page) => used.has(`${page} ${key}`)) || used.has(`map ${part}.${key}`), `${part}: ${key} is never used`);
    }
  }
});

test('the words of one part never hide those that all parts share', () => {
  const { common, ...parts } = english;
  for (const [part, words] of Object.entries(parts)) assert.deepEqual(Object.keys(words).filter((key) => key in common), [], part);
});

test('links in the words lead to pages that exist', () => {
  for (const [key, text] of walk(english)) {
    for (const [, page] of text.matchAll(/\]\(([\w-]+\.html)/g)) assert.ok(existsSync(join(root, 'site', page)), key);
  }
});

test('months and numbers are written as in English', async () => {
  await speak('map');
  assert.deepEqual([monthName('2024-03'), monthName('2026-12-30')], ['March 2024', 'December 2026']);
  assert.match(t('speed.tests', { tests: 2587, place: 'x', whom: 'y', months: 'z' }), /^2,587 tests/);
});

test('no script lets the browser write a number, a date, a list or a name in a language of its own', () => {
  const calls = ['site/js', 'core'].flatMap((folder) => readdirSync(join(root, folder)).flatMap((file) => readFileSync(join(root, folder, file), 'utf8').match(/(\.toLocale\w+|\.localeCompare|Intl\.(?!Locale\b)\w+)\(.*/g) ?? []));
  assert.ok(calls.length > 8, `${calls.length}`);
  assert.deepEqual(calls.filter((call) => !/^[\w.]+\((\w+(\.\w+)?, )?'en'/.test(call)), ['Intl.DateTimeFormat().resolvedOptions().timeZone;']); // it writes nothing
});

test('links and bold words in a text become parts of the page, and nothing else does', (context) => {
  const make = (tag, attributes = {}) => ({ tag, ...attributes, children: [], setAttribute(name, value) { this[name] = value; }, append(...more) { this.children.push(...more); } });
  globalThis.document = { createElement: (tag) => make(tag) };
  context.after(() => delete globalThis.document);
  const parts = withLinks('**Now.** Read [the *page*](privacy.html), or [a wiki](https://example.org/a_(b)) <b>x</b> (maybe).').map((part) => (part.tag ? [part.tag, part.href, part.children[0]] : part));
  assert.deepEqual(parts, ['', ['b', undefined, 'Now.'], ' Read ', ['a', 'privacy.html', 'the *page*'], ', or ', ['a', 'https://example.org/a_(b)', 'a wiki'], ' <b>x</b> (maybe).']);
});

// What they say

test('the estimate never promises more than it can', () => {
  assert.deepEqual(english.map.level, ['Not enough data', '4G likely', 'Good signal likely']);
  const texts = [...walk(english.map), ...walk(english.about)].map(([, text]) => text);
  assert.deepEqual(texts.filter((text) => /strong signal likely|dBm|\bbars?\b|no 5G|no DITO/i.test(text)), []);
  assert.deepEqual(texts.filter((text) => /no signal/i.test(text) && !/doesn’t mean there’s no signal/.test(text)), []);
});

test('the words stay neutral about the networks', () => {
  for (const [key, text] of walk(english)) assert.doesNotMatch(text, /\b(covered|coverage|dead ?zones?|dead ?spots?|best|worst)\b/i, key);
});

test('5G: nothing says that a phone used it or was connected to it', () => {
  for (const [key, text] of walk(english)) assert.doesNotMatch(text, /\b(used|connected to) 5G\b/, key);
});

test('the page says what the key and the numbers mean', () => {
  const about = english.about.parts.flatMap(({ text }) => text).join(' ');
  for (const part of ['Network claims haven’t been verified', 'correct in 67% of 157 test locations', 'Don’t use it to compare networks', 'Most DITO towers are missing', 'within about a kilometer', '10 km when zoomed out', 'for all providers combined', 'The network isn’t known']) assert.ok(about.includes(part), part);
  assert.match(english.map.legend.grey, /may still get a signal/);
  const method = all({ method: english.method }).join(' ');
  for (const part of ['signal strength for most Android tests', 'one phone model, and 6 in 10 have a single test', 'Accuracy differs between networks', '5G isn’t inferred from fast speeds', 'whether the phone was indoors or outdoors']) assert.ok(method.includes(part), part);
});

test('About has the order of a place, and says what may be used', () => {
  const { map, about } = english;
  assert.deepEqual([map.signal.title, map.speed.title.mobile, map.fiveg.title, map.speed.title.home, map.provider.title], PARTS);
  assert.deepEqual(about.parts.map(({ title }) => title).filter((title) => PARTS.includes(title)), PARTS);
  const use = about.use.lines.join(' ');
  for (const part of ['CC0', 'CC BY-NC-SA 4.0', 'MIT', 'non-commercial use only']) assert.ok(use.includes(part), part);
  for (const [{ text: [words] }] of [about.parts, about.world]) assert.ok(words.includes('(method.html)'));
});

test('the words about a level are the same in the key, in About and on the page about the method', () => {
  const { map, about, method } = english;
  for (const level of map.level.slice(1)) for (const words of [{ about }, { method }]) assert.ok(all(words).some((text) => text.includes(level)), level);
  assert.ok(all({ about, method }).filter((text) => text.includes(map.works.here)).length > 2);
});

test('a place without any record: whose tests, from when to when, and only what we looked for', async () => {
  await speak('map');
  assert.match(t('works.nowhere', { from: 'October 2025', to: 'September 2026' }), /Ookla’s data has no mobile speed test of 1 Mbps or more within 2 km from October 2025 to September 2026\./);
  assert.deepEqual(all(english).filter((text) => /nobody (ran|tested)/i.test(text)), []);
});
