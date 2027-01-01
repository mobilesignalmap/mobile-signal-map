// Runs SQL in DuckDB, for large files and geometry.
// Needs the DuckDB CLI (https://duckdb.org/install), version 2.0 or newer. The project uses 2.0.1. The extensions "spatial" and "h3" are
// downloaded to build/duckdb/ the first time.

import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { root } from './sources.js';

const folder = join(root, 'build/duckdb');

/** Quotes a string for SQL. */
export const quote = (text) => `'${String(text).replaceAll("'", "''")}'`;

/** Runs the statements in a new in-memory database and stops at the first error. */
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

/** Returns the rows of a select as objects. The statements in `before` run first, in the same database. */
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

/** Reads a file with one JSON object per line. */
export const readLines = (path) => readFileSync(path, 'utf8').split('\n').filter(Boolean).map((line) => JSON.parse(line));
