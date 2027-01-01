// Everything about the rest of the world: data/world/ and data/ookla/world/. This is "npm run data:world".
//   node tools/world/all.js
// Needs DuckDB and `unzip`, about 7 GB of downloads the first time, and then about two minutes. Each part can also run alone.

import { spawn } from 'node:child_process';
import { join } from 'node:path';

/** Runs some tools side by side. Each takes one or more files of this folder, one after the other. */
const together = (...rows) => Promise.all(rows.map(async (files) => { for (const file of files) await run(file); }));

const run = (file) => new Promise((resolve, reject) => {
  spawn(process.execPath, [join(import.meta.dirname, file)], { stdio: 'inherit' }).on('error', reject)
    .on('exit', (code) => (code === 0 ? resolve() : reject(new Error(`tools/world/${file} stopped with an error`))));
});

console.time('everything');
await together(['signal.js'], ['land.js', 'towns.js', 'fiveg.js']); // the first one takes every core for a minute
await together(['withheld.js', 'speeds.js']);
await run('index.js');
console.timeEnd('everything');
