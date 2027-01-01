// Runs SQL in DuckDB, for the work that is too big for JavaScript or needs real geometry.
// Install the duckdb command line first (https://duckdb.org/install), version 2.0 or newer; we use 2.0.1. Its extensions
// "spatial" and "h3" are downloaded into build/duckdb/ the first time.

import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { root } from './sources.js';

const folder = join(root, 'build/duckdb');

/** A text as it is written in SQL. */
export const quote = (text) => `'${String(text).replaceAll("'", "''")}'`;

/** Runs the statements in one new database in memory, and stops at the first one that fails. */
export function runSql(sql) {
  mkdirSync(folder, { recursive: true });
  const before = `
    set extension_directories = [${quote(folder)}];
    set temp_directory = ${quote(join(folder, 'tmp'))};
    set memory_limit = '6GB';
    set TimeZone = 'UTC';
    install spatial; load spatial;
    install h3 from community; load h3;
  `;
  const { error, status } = spawnSync('duckdb', ['-no-init', '-bail'], { input: before + sql, stdio: ['pipe', 'ignore', 'inherit'] });
  if (error?.code === 'ENOENT') throw new Error('duckdb not found. Install the DuckDB CLI: https://duckdb.org/install');
  if (error) throw error;
  if (status !== 0) throw new Error('DuckDB exited with an error');
}

/** The rows of a select, as objects. The statements in `before` run first, in the same database. */
export function rowsOf(select, before = '') {
  mkdirSync(folder, { recursive: true });
  const temp = mkdtempSync(join(folder, 'rows-'));
  try {
    const file = join(temp, 'rows.ndjson');
    runSql(`${before}\ncopy (${select}) to ${quote(file)} (format json);`);
    return readLines(file);
  } finally {
    rmSync(temp, { recursive: true });
  }
}

/** A file with one object per line, as DuckDB writes it. */
export const readLines = (path) => readFileSync(path, 'utf8').split('\n').filter(Boolean).map((line) => JSON.parse(line));
