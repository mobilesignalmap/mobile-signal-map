// What the tests of the finished website need, and the sentence that says what is missing.
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { chrome } from '../tools/pictures/browser.js';

export const root = join(import.meta.dirname, '..');

/** The settings of a website that nobody has filled in. The tests bring their own, so they say the same when site/config.json is filled in. */
export const EMPTY = { website: '', code: '', downloads: '', server: '', operator: { name: '', email: '' }, hosts: '' };

/** For tests that read the finished data. */
export const noData = !existsSync(join(root, 'data/ph/grid.json')) && 'needs the finished data in data/, see README.md';

/** For tests that read the finished data of the world outside of the Philippines. */
export const noWorld = !existsSync(join(root, 'data/world/zones.json')) && 'needs the finished data of the world in data/world/, see README.md';

/** For tests that use the page in a browser with made-up data. */
export const noChrome = !chrome && 'needs Google Chrome or Chromium; CHROME_PATH can say where it is';

/** For tests that use the page in a browser. */
export const skip = noData || noChrome;
