// Reads and writes the website's data files.

import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { METHOD } from '../../core/rules.js';
import { localDate } from '../../core/week.js';
import { sources } from './sources.js';

export const readJson = (...path) => JSON.parse(readFileSync(join(...path), 'utf8'));

export function writeText(path, text) {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, text);
}

export const writeJson = (path, value) => writeText(path, JSON.stringify(value));

/** Updates the given parts of index.json, which describes the data folder, and keeps the others. */
export function writeIndex(data, parts) {
  const path = join(data, 'index.json');
  const old = existsSync(path) ? readJson(path) : { results: { week: null, files: [] } };
  writeJson(path, {
    ...old,
    ...parts,
    made: localDate(),
    method: METHOD,
    sources: sources.filter(({ proof }) => !proof).map(({ id, name, licence, licenceUrl, url, date }) => ({ id, name, licence, licenceUrl, url, date })),
  });
}
