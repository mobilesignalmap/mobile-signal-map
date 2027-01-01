// Gets the ready-made data of the website, checks it, and unpacks it into data/.
//   node tools/get-data.js          everything
//   node tools/get-data.js ph       only the Philippines. The website works with it, and shows no other country
//   node tools/get-data.js world    only the rest of the world
// The two archives come from the release "base-data" of the repository that site/config.json names in "code". If they lie next to package.json already, nothing is
// downloaded. What was in data/ before is replaced. docs/data.md says how the data is made, and pack-data.js makes the archives.

import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { readJson } from './lib/files.js';
import { isStarted } from './lib/main.js';
import { download, root } from './lib/sources.js';

/** The rest of the world lies in these folders of data/, and everything else belongs to the Philippines. test: a file that is always there. */
export const WORLD = ['world', 'ookla/world'];
export const ARCHIVES = {
  ph: { file: 'data-ph.tar.gz', what: 'the Philippines', test: 'ph/towns.json' },
  world: { file: 'data-world.tar.gz', what: 'the rest of the world', test: 'world/zones.json' },
};

/** Which of the two parts are not in the folder data, and a friendly sentence for one of them. */
export const missingParts = (data) => Object.keys(ARCHIVES).filter((id) => !existsSync(join(data, ARCHIVES[id].test)));
export const howToGet = (id) => `There is nothing about ${ARCHIVES[id].what} in this copy yet. "npm run get-data -- ${id}" gets it.`;

function remove(folder, id) {
  const data = join(folder, 'data');
  if (id === 'world') for (const one of WORLD) rmSync(join(data, one), { recursive: true, force: true });
  if (id === 'world' || !existsSync(data)) return;
  for (const one of readdirSync(data)) if (one !== 'world' && one !== 'ookla') rmSync(join(data, one), { recursive: true });
  if (existsSync(join(data, 'ookla'))) for (const one of readdirSync(join(data, 'ookla'))) if (one !== 'world') rmSync(join(data, 'ookla', one), { recursive: true });
}

/** folder: where the archives and data/ are. code: the address of the repository. sums: lines as shasum writes them. only: ph and world, or one of them. */
export async function getData({ folder = root, code = readJson(root, 'site/config.json').code, sums = readFileSync(join(root, 'tools/base-data.sha256'), 'utf8'), only = Object.keys(ARCHIVES) } = {}) {
  for (const id of only) {
    const { file, what } = ARCHIVES[id];
    const path = join(folder, file);
    const isHere = existsSync(path);
    if (!isHere) {
      if (!code) throw new Error(`Put ${file} into ${folder} first. This copy does not know where to download it: "code" in site/config.json is empty.`);
      await download(`${code.replace(/\/+$/, '')}/releases/download/base-data/${file}`, path, { goOn: true });
    }
    const [wanted] = sums.split('\n').find((line) => line.endsWith(` ${file}`)).split(' ');
    if (createHash('sha256').update(readFileSync(path)).digest('hex') !== wanted) {
      if (isHere) throw new Error(`${path} is not the file that belongs to this version of the code. Delete it, and run this again.`);
      rmSync(path);
      throw new Error(`${file} came, but it is not the file that belongs to this version of the code. If you have the newest version, run this again.`);
    }
    remove(folder, id);
    // m: the files get the time of now. In the archive all have the same one, and a browser would take a new file for the one it knows.
    const { status } = spawnSync('tar', ['-xmzf', file], { cwd: folder, stdio: ['ignore', 'ignore', 'inherit'] });
    if (status !== 0) throw new Error(`tar could not unpack ${path}`);
    console.log(`${what[0].toUpperCase()}${what.slice(1)}: ready.`);
  }
}

if (isStarted(import.meta.url)) {
  const only = process.argv.slice(2);
  const wrong = only.find((id) => !ARCHIVES[id]);
  if (wrong) throw new Error(`There is no "${wrong}", only ${Object.keys(ARCHIVES).join(' and ')}`);
  try {
    await getData(only.length ? { only } : {});
    console.log('The data is in data/. "npm start" shows the website.');
  } catch (error) { // the sentence is enough, and what called what helps nobody here
    console.error(error.message);
    process.exitCode = 1;
  }
}
