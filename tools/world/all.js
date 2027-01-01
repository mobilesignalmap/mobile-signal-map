// Builds the data for the rest of the world, data/world/ and data/ookla/world/. Same as "npm run data:world".
//   node tools/world/all.js
// Needs DuckDB and `unzip`. Downloads about 7 GB the first time, and then takes about two minutes. Each script can also run on its own.

import { spawn } from 'node:child_process';
import { join } from 'node:path';

/** Runs lists of scripts from this folder in parallel. The scripts in a list run one after the other. */
const together = (...rows) => Promise.all(rows.map(async (files) => { for (const file of files) await run(file); }));

const run = (file) => new Promise((resolve, reject) => {
  spawn(process.execPath, [join(import.meta.dirname, file)], { stdio: 'inherit' }).on('error', reject)
    .on('exit', (code) => (code === 0 ? resolve() : reject(new Error(`tools/world/${file} failed`))));
});

console.time('everything');
await together(['signal.js'], ['land.js', 'towns.js', 'fiveg.js']); // signal.js uses every core for a minute
await together(['withheld.js', 'speeds.js']);
await run('index.js');
console.timeEnd('everything');
