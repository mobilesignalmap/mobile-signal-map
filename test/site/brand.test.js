// One drawing for the website and the app: tools/pictures/brand.js writes all of these files, so change the drawing there.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { LEVELS } from '../../core/rules.js';
import { LEVEL_MARKS } from '../../site/js/levels.js';
import { MARK } from '../../site/js/mark.js';
import { root } from '../needs.js';

const read = (file) => readFileSync(join(root, file), 'utf8');
const drawable = (name) => read(`android/app/src/main/res/drawable/${name}.xml`);

test('every level has its mark, the same on the website, in brand/ and in the app', () => {
  assert.deepEqual(Object.keys(LEVEL_MARKS), LEVELS);
  for (const [level, path] of Object.entries(LEVEL_MARKS)) for (const file of [read(`brand/levels/${level}.svg`), drawable(`level_${level}`)]) assert.ok(file.includes(`"${path}"`), level);
});

test('the logo is the same everywhere', () => {
  for (const file of [read('brand/logo/mark.svg'), read('brand/icon/app-icon.svg'), drawable('ic_launcher_foreground'), drawable('ic_launcher_monochrome')]) assert.ok(file.includes(`"${MARK}"`));
  const small = /d="(.+?)"/.exec(read('brand/logo/mark-16px.svg'))[1];
  for (const file of [read('brand/icon/favicon.svg'), drawable('ic_notification')]) assert.ok(file.includes(`"${small}"`));
});
