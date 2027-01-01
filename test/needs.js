// Shared requirements of the website tests, with the reason shown when a test is skipped.
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { chrome } from '../tools/pictures/browser.js';

export const root = join(import.meta.dirname, '..');

/** Empty site settings, which keep the tests independent of site/config.json. */
export const EMPTY = { website: '', code: '', downloads: '', server: '', operator: { name: '', email: '' }, hosts: '' };

/** Skip reason for tests that read the finished data. */
export const noData = !existsSync(join(root, 'data/ph/grid.json')) && 'needs the finished data in data/, see README.md';

/** Skip reason for tests that read the finished data outside the Philippines. */
export const noWorld = !existsSync(join(root, 'data/world/zones.json')) && 'needs the finished data of the world in data/world/, see README.md';

/** Skip reason for browser tests with made-up data. */
export const noChrome = !chrome && 'needs Google Chrome or Chromium; CHROME_PATH can say where it is';

/** Skip reason for browser tests with the finished data. */
export const skip = noData || noChrome;
