// Checks the docs: links between files and headings, and the URLs of the website and the downloads.
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { test } from 'node:test';
import { root } from './needs.js';

const read = (file) => readFileSync(join(root, file), 'utf8').replace(/^ *```.*?^ *```/gms, '');
const files = ['', 'docs', 'brand', 'proof', 'android', 'server'].flatMap((folder) => readdirSync(join(root, folder)).filter((name) => name.endsWith('.md')).map((name) => join(folder, name)));

/** Heading anchors as GitHub generates them. */
const headings = (file) => [...read(file).matchAll(/^#+ (.+)$/gm)].map(([, title]) => title.toLowerCase().replace(/\[(.+?)\]\(.+?\)/g, '$1').replace(/[^\p{L}\d _-]/gu, '').replaceAll(' ', '-'));

test('links point to existing files and headings', () => {
  assert.ok(files.includes('README.md') && files.includes('docs/design.md') && files.includes('server/README.md'), files.join());
  for (const file of files) {
    for (const [, link] of read(file).matchAll(/\]\((?!https?:|mailto:)([^)\s]+)\)/g)) {
      const [path, heading] = link.split('#');
      if (path.startsWith('../../')) continue; // GitHub page, such as an issue form
      const target = path ? relative(root, join(root, dirname(file), path)) : file;
      assert.ok(existsSync(join(root, target)), `${file}: ${link}`);
      if (heading) assert.ok(headings(target).includes(heading), `${file}: ${link}`);
    }
    for (const [, picture] of read(file).matchAll(/<(?:img|source)[^>]* (?:src|srcset)="(?!https?:)([^"]+)"/g)) assert.ok(existsSync(join(root, dirname(file), picture)), `${file}: ${picture}`);
    for (const [, form] of read(file).matchAll(/issues\/new\?template=([\w.-]+)/g)) assert.ok(existsSync(join(root, '.github/ISSUE_TEMPLATE', form)), `${file}: ${form}`);
  }
});

test('docs and pages avoid false claims about testing, left-out countries and borders', () => {
  const pages = readdirSync(join(root, 'site/i18n')).map((file) => [file, JSON.parse(readFileSync(join(root, 'site/i18n', file)))]).map(([file, { about, method }]) => [file, JSON.stringify([about, method])]);
  // Speed tests do exist in Russia, Belarus, Iran and Cuba, only not from Ookla. And the accuracy of the estimate is unknown for most countries.
  for (const [file, text] of [...files.map((file) => [file, read(file).replace(/\s+/g, ' ')]), ...pages]) {
    assert.doesNotMatch(text, /nobody can (test|check) (an|our|the) estimate|no open test can|Ookla has given out no|since 2026,? Ookla|there is a war here[^|]*masts can|we take no side|people quarrel|in most other countries/i, file);
  }
});

// Interactive zsh, the default shell on macOS, doesn't treat # as a comment, and an apostrophe after it leaves the command waiting for input.
test('command blocks contain no comments', () => {
  const lines = files.flatMap((file) => [...readFileSync(join(root, file), 'utf8').matchAll(/^ *```(?:sh|bash|zsh|shell|console)\n(.*?)^ *```/gms)].flatMap(([, block]) => block.split('\n').map((line) => `${file}: ${line}`)));
  assert.ok(lines.length > 40, String(lines.length));
  assert.deepEqual(lines.filter((line) => /\s#/.test(line)), []);
});

// Rejects phrases that only say that a person made something, because they don't name a source.
test('docs and comments name their sources', () => {
  const folders = ['.github', 'android/app/src', 'brand', 'core', 'docs', 'networks', 'proof', 'server', 'site', 'spec', 'test', 'tools'];
  const texts = [...files, ...folders.flatMap((folder) => readdirSync(join(root, folder), { recursive: true }).map((name) => join(folder, name)))]
    .filter((file) => /\.(md|js|jsonc?|html|css|sql|kt|xml|yml|txt)$/.test(file) && !/node_modules|\.wrangler/.test(file));
  assert.ok(texts.length > 250, String(texts.length));
  const found = [...new Set(texts)].flatMap((file) => [...readFileSync(join(root, file), 'utf8').matchAll(/.{0,40}\b(by (hand|eye)|hand-?(made|written|drawn))\b/gi)].map(([words]) => `${file}: ${words}`));
  assert.deepEqual(found.filter((line) => !/\bchose/.test(line)), []); // users choose a network or place themselves
});

test('LICENSE-DATA.md lists all third-party fonts, libraries and programs', () => {
  const list = read('LICENSE-DATA.md');
  const files = ['site', 'tools', 'android'].flatMap((folder) => readdirSync(join(root, folder), { recursive: true }).map((name) => join(folder, name))).filter((file) => /\.(woff2?|ttf|otf|jar)$/.test(file) && !/\/(build|\.gradle)\//.test(file));
  assert.ok(files.length >= 5, files.join());
  for (const what of [...files.map((file) => `${dirname(file)}/`), ...Object.keys(JSON.parse(readFileSync(join(root, 'package.json'))).dependencies)]) assert.ok(list.includes(what), what);
});

test('docs/launch.md has no steps that only apply to the original repository', () => {
  assert.doesNotMatch(readFileSync(join(root, 'docs/launch.md'), 'utf8'), /drafts|gh repo create/);
});

// The README is also read on slow connections and by people who have reduced motion turned on.
test('README animation is under 3 MB, has a still version and shows the credit', () => {
  const [, picture] = /<picture>(.+?)<\/picture>/s.exec(read('README.md'));
  const files = [...picture.matchAll(/(?:media="(.+?)" )?(?:srcset|src)="(.+?)"/g)].map(([, media = '', file]) => [media, file]);
  assert.deepEqual(files.map(([media]) => [/reduced-motion: reduce/.test(media), /max-width/.test(media)]), [[true, true], [true, false], [false, true], [false, false]]);
  for (const [media, file] of files) {
    const bytes = readFileSync(join(root, file));
    assert.equal(bytes.includes('ANIM'), !/reduced-motion/.test(media), file);
    assert.ok(bytes.length < 3_000_000, `${file}: ${bytes.length}`);
    assert.equal(dirname(file), 'brand/ookla'); // contains Ookla speeds, so it's under their license
  }
  const [, months] = /Performance Maps for (\w+ to \w+ \d+)\./.exec(readFileSync(join(root, 'brand/ookla/CREDIT.txt'), 'utf8'));
  assert.ok(read('README.md').includes(`Speedtest® by Ookla®, ${months},`), months);
});

// See docs/launch.md.
const { website, code, downloads } = JSON.parse(readFileSync(join(root, 'site/config.json')));
const isOurs = website.startsWith('https://mobilesignalmap.github.io/') && code.startsWith('https://github.com/mobilesignalmap/');

test('project URLs use the organization account', { skip: !isOurs && 'this is a copy with addresses of its own' }, () => {
  const texts = ['package.json', 'CITATION.cff', 'site/config.json', ...files, ...readdirSync(join(root, '.github'), { recursive: true }).filter((name) => /\.(md|yml)$/.test(name)).map((name) => join('.github', name))];
  const found = texts.flatMap((file) => [...readFileSync(join(root, file), 'utf8').matchAll(/([\w.-]+)\/mobile-signal-map\b(?!\.)/g)].map(([, owner]) => [file, owner]));
  assert.ok(found.length > 10, String(found.length));
  for (const [file, owner] of found) assert.ok(['mobilesignalmap', 'mobilesignalmap.github.io', 'your-name.github.io'].includes(owner), `${file}: ${owner}/mobile-signal-map`);
});

test('README links to the website in site/config.json', () => {
  assert.ok(read('README.md').includes(website), `README.md does not name ${website}`);
});

test('docs link to the downloads in site/config.json, or say there are none', () => {
  for (const file of ['README.md', 'docs/data.md']) {
    assert.ok(read(file).includes(downloads), `${file} does not name ${downloads}`);
    assert.equal(/not published yet|no published download/.test(read(file)), !downloads, `${file} says that there ${downloads ? 'are none' : 'is one'}`);
  }
});

test('CITATION.cff is complete and matches the published tables', () => {
  const lines = Object.fromEntries(readFileSync(join(root, 'CITATION.cff'), 'utf8').trim().split('\n').filter((line) => /^\w/.test(line)).map((line) => /^([\w-]+):\s*"?(.*?)"?$/.exec(line).slice(1)));
  for (const key of ['cff-version', 'message', 'title', 'authors', 'version', 'date-released', 'repository-code']) assert.ok(key in lines, key);
  assert.match(lines.version, /^tables-20\d\d-\d\d$/);
  assert.match(lines['date-released'], /^20\d\d-\d\d-\d\d$/);
  if (downloads) assert.ok(downloads.endsWith(`/${lines.version}`), `CITATION.cff has the version ${lines.version}, and site/config.json leads to ${downloads}`);
});
