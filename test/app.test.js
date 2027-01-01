// What the tests of the Android app cannot see: its words, and that it looks like the website.
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { test } from 'node:test';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const texts = [...read('android/app/src/main/res/values/strings.xml').matchAll(/<string name="(\w+)">(.*?)<\/string>/gs)].map(([, key, value]) => [key, value]);

// All we know is that a phone showed 5G and measured a 5G signal: docs/reports.md.
test('no text says that a phone was connected to 5G, unless it also says that this can be wrong', () => {
  const doubt = /can sometimes be wrong/;
  for (const [key, value] of texts) assert.ok(!/\b(used|connected to) 5G\b/.test(value) || doubt.test(value), `${key}: ${value}`);
  assert.ok(texts.some(([, value]) => /5G/.test(value) && doubt.test(value)));
});

test('the app names whoever made the borders of the places, with both licences', () => {
  const words = Object.fromEntries(texts).about_places;
  for (const part of ['NAMRIA', 'PSA', 'OCHA', 'CC BY 3.0 IGO', 'James Faeldon', 'MIT']) assert.ok(words.includes(part), part);
  assert.equal(read('android/app/src/main/assets/licences/philippines-psgc-shapefiles-mit.txt'), read('LICENSES/philippines-psgc-shapefiles-MIT.txt'));
});

test('the app gets only those files of networks/ that it can read, or it stops as soon as it opens', () => {
  const left = [...read('android/app/build.gradle.kts').match(/ignoreAssetsPatterns \+= listOf\((.*)\)/)[1].matchAll(/"(.+?)(\*?)"/g)];
  const files = readdirSync(new URL('../networks', import.meta.url)).filter((file) => !left.some(([, name, more]) => (more ? file.startsWith(name) : file === name)));
  assert.ok(files.includes('ph.json'), files.join());
  for (const file of files) for (const network of JSON.parse(read(`networks/${file}`)).networks) assert.ok(network.id && network.name && network.codes.length, file);
});

test('the colours of the app by day are those of the website', () => {
  const tokens = Object.fromEntries([...read('site/css/tokens.css').matchAll(/--([\w-]+): #([0-9a-f]{6});/g)].map(([, name, color]) => [name, color]));
  const look = read('android/app/src/main/kotlin/io/github/mobilesignalmap/Look.kt');
  const day = Object.fromEntries([.../val day = Colors\((.*)\)/.exec(look)[1].matchAll(/(\w+) = Color\(0xff(\w{6})\)/g)].map(([, name, color]) => [name, color]));
  assert.deepEqual(day, Object.fromEntries(['page', 'land', 'ink', 'grey', 'edge', 'line'].map((name) => [name, tokens[name === 'page' ? 'paper' : name]])));
});
