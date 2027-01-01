// Checks the Android app's strings, colors and bundled files without Gradle.
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { test } from 'node:test';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const texts = [...read('android/app/src/main/res/values/strings.xml').matchAll(/<string name="(\w+)">(.*?)<\/string>/gs)].map(([, key, value]) => [key, value]);

// The app can only tell that 5G was displayed and a 5G signal was measured. See docs/reports.md.
test('strings that say 5G was used also say it can be wrong', () => {
  const doubt = /can sometimes be wrong/;
  for (const [key, value] of texts) assert.ok(!/\b(used|connected to) 5G\b/.test(value) || doubt.test(value), `${key}: ${value}`);
  assert.ok(texts.some(([, value]) => /5G/.test(value) && doubt.test(value)));
});

test('credits the sources of the place borders, with both licenses', () => {
  const words = Object.fromEntries(texts).about_places;
  for (const part of ['NAMRIA', 'PSA', 'OCHA', 'CC BY 3.0 IGO', 'James Faeldon', 'MIT']) assert.ok(words.includes(part), part);
  assert.equal(read('android/app/src/main/assets/licences/philippines-psgc-shapefiles-mit.txt'), read('LICENSES/philippines-psgc-shapefiles-MIT.txt'));
});

test('bundles only the files of networks/ that it can parse', () => {
  const left = [...read('android/app/build.gradle.kts').match(/ignoreAssetsPatterns \+= listOf\((.*)\)/)[1].matchAll(/"(.+?)(\*?)"/g)];
  const files = readdirSync(new URL('../networks', import.meta.url)).filter((file) => !left.some(([, name, more]) => (more ? file.startsWith(name) : file === name)));
  assert.ok(files.includes('ph.json'), files.join());
  for (const file of files) for (const network of JSON.parse(read(`networks/${file}`)).networks) assert.ok(network.id && network.name && network.codes.length, file);
});

test('light theme uses the website colors', () => {
  const tokens = Object.fromEntries([...read('site/css/tokens.css').matchAll(/--([\w-]+): #([0-9a-f]{6});/g)].map(([, name, color]) => [name, color]));
  const look = read('android/app/src/main/kotlin/io/github/mobilesignalmap/Look.kt');
  const day = Object.fromEntries([.../val day = Colors\((.*)\)/.exec(look)[1].matchAll(/(\w+) = Color\(0xff(\w{6})\)/g)].map(([, name, color]) => [name, color]));
  assert.deepEqual(day, Object.fromEntries(['page', 'land', 'ink', 'grey', 'edge', 'line'].map((name) => [name, tokens[name === 'page' ? 'paper' : name]])));
});
