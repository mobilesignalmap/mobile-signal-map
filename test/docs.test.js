// The documents: every link to a file or a heading of this repository finds it, and the addresses of the website and of the downloads stand in them once there are any.
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { test } from 'node:test';
import { root } from './needs.js';

const read = (file) => readFileSync(join(root, file), 'utf8').replace(/^ *```.*?^ *```/gms, '');
const files = ['', 'docs', 'brand', 'proof', 'android', 'server'].flatMap((folder) => readdirSync(join(root, folder)).filter((name) => name.endsWith('.md')).map((name) => join(folder, name)));

/** The names that GitHub gives to the headings of a page. */
const headings = (file) => [...read(file).matchAll(/^#+ (.+)$/gm)].map(([, title]) => title.toLowerCase().replace(/\[(.+?)\]\(.+?\)/g, '$1').replace(/[^\p{L}\d _-]/gu, '').replaceAll(' ', '-'));

test('every link in a document leads somewhere', () => {
  assert.ok(files.includes('README.md') && files.includes('docs/design.md') && files.includes('server/README.md'), files.join());
  for (const file of files) {
    for (const [, link] of read(file).matchAll(/\]\((?!https?:|mailto:)([^)\s]+)\)/g)) {
      const [path, heading] = link.split('#');
      if (path.startsWith('../../')) continue; // a page of GitHub, such as the form for an issue
      const target = path ? relative(root, join(root, dirname(file), path)) : file;
      assert.ok(existsSync(join(root, target)), `${file}: ${link}`);
      if (heading) assert.ok(headings(target).includes(heading), `${file}: ${link}`);
    }
    for (const [, picture] of read(file).matchAll(/<(?:img|source)[^>]* (?:src|srcset)="(?!https?:)([^"]+)"/g)) assert.ok(existsSync(join(root, dirname(file), picture)), `${file}: ${picture}`);
    for (const [, form] of read(file).matchAll(/issues\/new\?template=([\w.-]+)/g)) assert.ok(existsSync(join(root, '.github/ISSUE_TEMPLATE', form)), `${file}: ${form}`);
  }
});

test('why we leave countries out is said as what it is, our own rule, and nothing here claims to be neutral about borders', () => {
  const pages = readdirSync(join(root, 'site/i18n')).map((file) => [file, JSON.parse(readFileSync(join(root, 'site/i18n', file)))]).map(([file, { about, method }]) => [file, JSON.stringify([about, method])]);
  // People do test in Russia, Belarus, Iran and Cuba, only not with Ookla. And nobody knows for most countries of the world how often the estimate is right.
  for (const [file, text] of [...files.map((file) => [file, read(file).replace(/\s+/g, ' ')]), ...pages]) {
    assert.doesNotMatch(text, /nobody can (test|check) (an|our|the) estimate|no open test can|Ookla has given out no|since 2026,? Ookla|there is a war here[^|]*masts can|we take no side|people quarrel|in most other countries/i, file);
  }
});

// The shell of a Mac, zsh, has no comments where somebody types: it gives "#" and the words behind it to the command, and an apostrophe in them makes it wait for ever.
test('every block of commands can be pasted as it stands, so there are no comments in it', () => {
  const lines = files.flatMap((file) => [...readFileSync(join(root, file), 'utf8').matchAll(/^ *```(?:sh|bash|zsh|shell|console)\n(.*?)^ *```/gms)].flatMap(([, block]) => block.split('\n').map((line) => `${file}: ${line}`)));
  assert.ok(lines.length > 40, String(lines.length));
  assert.deepEqual(lines.filter((line) => /\s#/.test(line)), []);
});

// A reader wants to know where a list, a sentence or a number comes from. That somebody wrote it down is no answer.
test('comments and documents say where something comes from', () => {
  const folders = ['.github', 'android/app/src', 'brand', 'core', 'docs', 'networks', 'proof', 'server', 'site', 'spec', 'test', 'tools'];
  const texts = [...files, ...folders.flatMap((folder) => readdirSync(join(root, folder), { recursive: true }).map((name) => join(folder, name)))]
    .filter((file) => /\.(md|js|jsonc?|html|css|sql|kt|xml|yml|txt)$/.test(file) && !/node_modules|\.wrangler/.test(file));
  assert.ok(texts.length > 250, String(texts.length));
  const found = [...new Set(texts)].flatMap((file) => [...readFileSync(join(root, file), 'utf8').matchAll(/.{0,40}\b(by (hand|eye)|hand-?(made|written|drawn))\b/gi)].map(([words]) => `${file}: ${words}`));
  assert.deepEqual(found.filter((line) => !/\bchose/.test(line)), []); // in the app and on the page people choose a network or a place themselves
});

test('LICENSE-DATA.md names every font, library and program that is not ours', () => {
  const list = read('LICENSE-DATA.md');
  const files = ['site', 'tools', 'android'].flatMap((folder) => readdirSync(join(root, folder), { recursive: true }).map((name) => join(folder, name))).filter((file) => /\.(woff2?|ttf|otf|jar)$/.test(file) && !/\/(build|\.gradle)\//.test(file));
  assert.ok(files.length >= 5, files.join());
  for (const what of [...files.map((file) => `${dirname(file)}/`), ...Object.keys(JSON.parse(readFileSync(join(root, 'package.json'))).dependencies)]) assert.ok(list.includes(what), what);
});

test('docs/launch.md is for everybody who has a copy, and what only one person does once stands somewhere else', () => {
  assert.doesNotMatch(readFileSync(join(root, 'docs/launch.md'), 'utf8'), /drafts|gh repo create/);
});

// GitHub shows the README to people with a slow line too, and a picture that moves by itself disturbs some people: their system says so.
test('the moving picture of the README is not too heavy, has a still one beside it, and carries its credit', () => {
  const [, picture] = /<picture>(.+?)<\/picture>/s.exec(read('README.md'));
  const files = [...picture.matchAll(/(?:media="(.+?)" )?(?:srcset|src)="(.+?)"/g)].map(([, media = '', file]) => [media, file]);
  assert.deepEqual(files.map(([media]) => [/reduced-motion: reduce/.test(media), /max-width/.test(media)]), [[true, true], [true, false], [false, true], [false, false]]);
  for (const [media, file] of files) {
    const bytes = readFileSync(join(root, file));
    assert.equal(bytes.includes('ANIM'), !/reduced-motion/.test(media), file);
    assert.ok(bytes.length < 3_000_000, `${file}: ${bytes.length}`);
    assert.equal(dirname(file), 'brand/ookla'); // it shows Ookla's speeds, so it is under their licence
  }
  const [, months] = /Performance Maps for (\w+ to \w+ \d+)\./.exec(readFileSync(join(root, 'brand/ookla/CREDIT.txt'), 'utf8'));
  assert.ok(read('README.md').includes(`Speedtest® by Ookla®, ${months}.`), months);
  assert.ok(read('README.md').includes(`/badge/speeds-${months.replaceAll(' ', '_')}-`), months);
  const [, until] = /phones recorded until (\w+ \d+)/.exec(read('README.md')); // finished.test.js compares it with the data
  assert.ok(read('README.md').includes(`/badge/masts-until_${until.replace(' ', '_')}-`), until);
});

// See docs/launch.md.
const { website, code, downloads } = JSON.parse(readFileSync(join(root, 'site/config.json')));
const isOurs = website.startsWith('https://mobilesignalmap.github.io/') && code.startsWith('https://github.com/mobilesignalmap/');

test('every address of the project is that of the organization', { skip: !isOurs && 'this is a copy with addresses of its own' }, () => {
  const texts = ['package.json', 'CITATION.cff', 'site/config.json', ...files, ...readdirSync(join(root, '.github'), { recursive: true }).filter((name) => /\.(md|yml)$/.test(name)).map((name) => join('.github', name))];
  const found = texts.flatMap((file) => [...readFileSync(join(root, file), 'utf8').matchAll(/([\w.-]+)\/mobile-signal-map\b(?!\.)/g)].map(([, owner]) => [file, owner]));
  assert.ok(found.length > 10, String(found.length));
  for (const [file, owner] of found) assert.ok(['mobilesignalmap', 'mobilesignalmap.github.io', 'your-name.github.io'].includes(owner), `${file}: ${owner}/mobile-signal-map`);
});

test('when site/config.json says where the website is, the README leads there', () => {
  assert.ok(read('README.md').includes(website), `README.md does not name ${website}`);
});

test('when site/config.json says where the downloads are, the documents lead there, and until then they say that there are none', () => {
  for (const file of ['README.md', 'docs/data.md']) {
    assert.ok(read(file).includes(downloads), `${file} does not name ${downloads}`);
    assert.equal(/not published yet|no published download/.test(read(file)), !downloads, `${file} says that there ${downloads ? 'are none' : 'is one'}`);
  }
});

test('CITATION.cff names the project, its author, and the tables that are published', () => {
  const lines = Object.fromEntries(readFileSync(join(root, 'CITATION.cff'), 'utf8').trim().split('\n').filter((line) => /^\w/.test(line)).map((line) => /^([\w-]+):\s*"?(.*?)"?$/.exec(line).slice(1)));
  for (const key of ['cff-version', 'message', 'title', 'authors', 'version', 'date-released', 'repository-code']) assert.ok(key in lines, key);
  assert.match(lines.version, /^tables-20\d\d-\d\d$/);
  assert.match(lines['date-released'], /^20\d\d-\d\d-\d\d$/);
  if (downloads) assert.ok(downloads.endsWith(`/${lines.version}`), `CITATION.cff has the version ${lines.version}, and site/config.json leads to ${downloads}`);
});
