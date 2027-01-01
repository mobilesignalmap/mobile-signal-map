import { spawnSync } from 'node:child_process';

/** For tests that run SQL. 1.x does not know -no-init. */
export const noDuckdb = spawnSync('duckdb', ['-no-init', '-version']).status !== 0 && 'needs the duckdb command line, 2.0 or newer';
