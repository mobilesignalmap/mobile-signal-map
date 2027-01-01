// Downloads the prebuilt data, verifies its checksums and unpacks it into data/, replacing what was there.
//   node tools/get-data.js          everything
//   node tools/get-data.js ph       Philippines only. The website then has no other countries
//   node tools/get-data.js world    all other countries
// The archives are attached to the release "base-data" of the repository set as "code" in site/config.json. Archives that are already next to package.json
// aren't downloaded again. See docs/data.md for how the data is built, and pack-data.js for how it's packed.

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
export const howToGet = (id) => `No data for ${ARCHIVES[id].what}. Run "npm run get-data -- ${id}" to download it.`;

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
      if (!code) throw new Error(`Can't download ${file}, because "code" in site/config.json is empty. Set it, or put the file in ${folder}.`);
      await download(`${code.replace(/\/+$/, '')}/releases/download/base-data/${file}`, path, { goOn: true });
    }
    const [wanted] = sums.split('\n').find((line) => line.endsWith(` ${file}`)).split(' ');
    if (createHash('sha256').update(readFileSync(path)).digest('hex') !== wanted) {
      if (isHere) throw new Error(`${path} doesn't match tools/base-data.sha256. Delete it and run this again.`);
      rmSync(path);
      throw new Error(`The downloaded ${file} doesn't match tools/base-data.sha256. Run this again. If that doesn't help, update to the latest commit.`);
    }
    remove(folder, id);
    // m: the files get the time of now. In the archive all have the same one, and a browser would take a new file for the one it knows.
    const { status } = spawnSync('tar', ['-xmzf', file], { cwd: folder, stdio: ['ignore', 'ignore', 'inherit'] });
    if (status !== 0) throw new Error(`Failed to unpack ${path}`);
    console.log(`Unpacked ${file} (${what})`);
  }
}

if (isStarted(import.meta.url)) {
  const only = process.argv.slice(2);
  const wrong = only.find((id) => !ARCHIVES[id]);
  if (wrong) throw new Error(`Unknown argument "${wrong}". Use ${Object.keys(ARCHIVES).join(' or ')}.`);
  try {
    await getData(only.length ? { only } : {});
    console.log('Done. Run "npm start" to start the website.');
  } catch (error) { // no stack trace
    console.error(error.message);
    process.exitCode = 1;
  }
}
