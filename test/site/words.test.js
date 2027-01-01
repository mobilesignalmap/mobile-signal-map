// Checks the texts in site/i18n/en.json: keys, formatting and claims.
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

// Keys

/** A script and all its imports, including dynamic ones. */
function scriptsOf(file, found = new Set([file])) {
  for (const [, path] of read(file).matchAll(/(?:from |import\()'\.\/([\w-]+\.js)'/g)) {
    if (!found.has(`js/${path}`)) scriptsOf(`js/${path}`, found.add(`js/${path}`));
  }
  return found;
}

test('every page has the texts its scripts use, and no text is unused', () => {
  const used = new Set();
  const cut = cutWords();
  for (const [start, page, ...more] of [['app', 'map', 'world', 'about', 'answers'], ['reports', 'report'], ['privacy', 'privacy'], ['method', 'method']]) {
    const words = { ...cut[page], ...Object.fromEntries(more.map((part) => [part, cut[part]])) };
    const keys = walk(words).map(([key]) => key);
    const has = (key) => keys.some((one) => one === key || one.startsWith(`${key}.`));
    const code = [...scriptsOf(`js/${start}.js`)].map(read).join('\n').replace(/^\s*(\/\/|\/?\*).*$/gm, ''); // without comments
    const asked = [...code.matchAll(/\bt\('([\w.]+)'/g)].map(([, key]) => key);
    for (const key of asked) assert.ok(has(key), `${page}: ${key} is missing`);
    // Also count keys passed on as plain strings, and keys of which only the start is written out.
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

test('page texts do not override the common ones', () => {
  const { common, ...parts } = english;
  for (const [part, words] of Object.entries(parts)) assert.deepEqual(Object.keys(words).filter((key) => key in common), [], part);
});

test('links in texts point to existing pages', () => {
  for (const [key, text] of walk(english)) {
    for (const [, page] of text.matchAll(/\]\(([\w-]+\.html)/g)) assert.ok(existsSync(join(root, 'site', page)), key);
  }
});

test('months and numbers use English formats', async () => {
  await speak('map');
  assert.deepEqual([monthName('2024-03'), monthName('2026-12-30')], ['March 2024', 'December 2026']);
  assert.match(t('speed.tests', { tests: 2587, place: 'x', whom: 'y', months: 'z' }), /^2,587 tests/);
});

test('scripts always pass "en" to locale-dependent functions', () => {
  const calls = ['site/js', 'core'].flatMap((folder) => readdirSync(join(root, folder)).flatMap((file) => readFileSync(join(root, folder, file), 'utf8').match(/(\.toLocale\w+|\.localeCompare|Intl\.(?!Locale\b)\w+)\(.*/g) ?? []));
  assert.ok(calls.length > 8, `${calls.length}`);
  assert.deepEqual(calls.filter((call) => !/^[\w.]+\((\w+(\.\w+)?, )?'en'/.test(call)), ['Intl.DateTimeFormat().resolvedOptions().timeZone;']); // no output, only reads the time zone
});

test('only links and bold text are converted to elements', (context) => {
  const make = (tag, attributes = {}) => ({ tag, ...attributes, children: [], setAttribute(name, value) { this[name] = value; }, append(...more) { this.children.push(...more); } });
  globalThis.document = { createElement: (tag) => make(tag) };
  context.after(() => delete globalThis.document);
  const parts = withLinks('**Now.** Read [the *page*](privacy.html), or [a wiki](https://example.org/a_(b)) <b>x</b> (maybe).').map((part) => (part.tag ? [part.tag, part.href, part.children[0]] : part));
  assert.deepEqual(parts, ['', ['b', undefined, 'Now.'], ' Read ', ['a', 'privacy.html', 'the *page*'], ', or ', ['a', 'https://example.org/a_(b)', 'a wiki'], ' <b>x</b> (maybe).']);
});

// Claims

test('estimates are not described as strong signal or no signal', () => {
  assert.deepEqual(english.map.level, ['Not enough data', '4G likely', 'Good signal likely']);
  const texts = [...walk(english.map), ...walk(english.about)].map(([, text]) => text);
  assert.deepEqual(texts.filter((text) => /strong signal likely|dBm|\bbars?\b|no 5G|no DITO/i.test(text)), []);
  assert.deepEqual(texts.filter((text) => /no signal/i.test(text) && !/doesn’t mean there’s no signal/.test(text)), []);
});

test('texts stay neutral about the networks', () => {
  for (const [key, text] of walk(english)) assert.doesNotMatch(text, /\b(covered|coverage|dead ?zones?|dead ?spots?|best|worst)\b/i, key);
});

test('5G texts do not say that a phone used 5G or was connected to it', () => {
  for (const [key, text] of walk(english)) assert.doesNotMatch(text, /\b(used|connected to) 5G\b/, key);
});

test('page explains the legend, accuracy and limits', () => {
  const about = english.about.parts.flatMap(({ text }) => text).join(' ');
  for (const part of ['Network claims haven’t been verified', 'correct in 67% of 157 test locations', 'Don’t use it to compare networks', 'Most DITO towers are missing', 'within about a kilometer', '10 km when zoomed out', 'for all providers combined', 'The network isn’t known']) assert.ok(about.includes(part), part);
  assert.match(english.map.legend.grey, /may still get a signal/);
  const method = all({ method: english.method }).join(' ');
  for (const part of ['signal strength for most Android tests', 'one phone model, and 6 in 10 have a single test', 'Accuracy differs between networks', '5G isn’t inferred from fast speeds', 'whether the phone was indoors or outdoors']) assert.ok(method.includes(part), part);
});

test('About follows the order of the place panel and names the licenses', () => {
  const { map, about } = english;
  assert.deepEqual([map.signal.title, map.speed.title.mobile, map.fiveg.title, map.speed.title.home, map.provider.title], PARTS);
  assert.deepEqual(about.parts.map(({ title }) => title).filter((title) => PARTS.includes(title)), PARTS);
  const use = about.use.lines.join(' ');
  for (const part of ['CC0', 'CC BY-NC-SA 4.0', 'MIT', 'non-commercial use only']) assert.ok(use.includes(part), part);
  for (const [{ text: [words] }] of [about.parts, about.world]) assert.ok(words.includes('(method.html)'));
});

test('levels have the same names in the legend, About and the method page', () => {
  const { map, about, method } = english;
  for (const level of map.level.slice(1)) for (const words of [{ about }, { method }]) assert.ok(all(words).some((text) => text.includes(level)), level);
  assert.ok(all({ about, method }).filter((text) => text.includes(map.works.here)).length > 2);
});

test('places without tests name the source, period and threshold', async () => {
  await speak('map');
  assert.match(t('works.nowhere', { from: 'October 2025', to: 'September 2026' }), /Ookla’s data has no mobile speed test of 1 Mbps or more within 2 km from October 2025 to September 2026\./);
  assert.deepEqual(all(english).filter((text) => /nobody (ran|tested)/i.test(text)), []);
});
