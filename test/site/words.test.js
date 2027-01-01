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
  assert.deepEqual(english.map.level, ['Not enough records', '4G likely', 'Good signal likely']);
  const texts = [...walk(english.map), ...walk(english.about)].map(([, text]) => text);
  assert.deepEqual(texts.filter((text) => /strong signal likely|dBm|\bbars?\b|no 5G|no DITO/i.test(text)), []);
  assert.deepEqual(texts.filter((text) => /no signal/i.test(text) && !/does not mean there is no signal/.test(text)), []);
});

test('the words stay neutral about the networks', () => {
  for (const [key, text] of walk(english)) assert.doesNotMatch(text, /\b(covered|coverage|dead ?zones?|dead ?spots?|best|worst)\b/i, key);
});

test('5G: nothing says that a phone used it or was connected to it', () => {
  for (const [key, text] of walk(english)) assert.doesNotMatch(text, /\b(used|connected to) 5G\b/, key);
});

test('the page says what the key and the numbers mean', () => {
  const about = english.about.parts.flatMap(({ text }) => text).join(' ');
  for (const part of ['Smart does not let us use its list of 5G places', 'We never guess it from fast internet', 'about 2 out of 3 phones had strong or good signal, but not equally often for each network', 'Inside a building the signal can be much weaker', '9 out of 10 were on 4G', 'not from satellites', 'in 87 places where our map is grey', 'in 694 places in the Philippines, made from 2018 to 2026', 'In grey places it was about the same', 'means within about a kilometre', 'about 10 kilometres wide', 'They do not say which company it was', 'The tests do not say which network they used']) assert.ok(about.includes(part), part);
  assert.match(english.map.legend.grey, /it can be just as good/);
  const method = all({ method: english.method }).join(' ');
  for (const part of ['iPhones do not tell the strength, so we left them out', 'one model of phone, and in 6 out of 10 places a single test', 'It was not right equally often for each network']) assert.ok(method.includes(part), part);
});

test('About has the order of a place, and says what may be used', () => {
  const { map, about } = english;
  assert.deepEqual([map.signal.title, map.speed.title.mobile, map.fiveg.title, map.speed.title.home, map.provider.title], PARTS);
  assert.deepEqual(about.parts.map(({ title }) => title).filter((title) => PARTS.includes(title)), PARTS);
  const use = about.use.lines.join(' ');
  for (const part of ['CC0', 'CC BY-NC-SA 4.0', 'MIT', 'method.html', 'not to make money']) assert.ok(use.includes(part), part);
});

test('the words about a level are the same in the key, in About and on the page about the method', () => {
  const { map, about, method } = english;
  for (const level of map.level.slice(1)) for (const words of [{ about }, { method }]) assert.ok(all(words).some((text) => text.includes(level)), level);
  assert.ok(all({ about, method }).filter((text) => text.includes(map.works.here)).length > 2);
});

test('a place without any record: whose tests, from when to when, and only what we looked for', async () => {
  await speak('map');
  assert.match(t('works.nowhere', { from: 'October 2025', to: 'September 2026' }), /4G masts near here\. From October 2025 to September 2026 we found no speed test of 1 Mbps or more on mobile internet within 2 km\./);
  assert.deepEqual(all(english).filter((text) => /nobody (ran|tested)/i.test(text)), []);
});
