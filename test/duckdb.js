import { spawnSync } from 'node:child_process';

/** Skip reason for tests that run SQL. DuckDB 1.x doesn't support -no-init. */
export const noDuckdb = spawnSync('duckdb', ['-no-init', '-version']).status !== 0 && 'needs the duckdb command line, 2.0 or newer';
