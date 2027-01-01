// Files made by others: tools/sources.json says where each one is, which version we use and what its checksum must be. They are kept in build/sources/,
// so each one is downloaded only once. If you have a big one already, put it there or link to it.
//
// Two kinds have no checksum, because their owners change them: the monthly tables of RTR-Netztest (see netztest.js) and the pages with the lists of
// networks (see lists.js). The files of GeoNames are new every day ("changes"): there the checksum only says if yours is the one that we used.

import { createHash } from 'node:crypto';
import { createReadStream, createWriteStream, existsSync, mkdirSync, readFileSync, renameSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';

export const root = join(import.meta.dirname, '../..');
export const sources = JSON.parse(readFileSync(join(root, 'tools/sources.json')));

export function sourceOf(id) {
  const source = sources.find((one) => one.id === id);
  if (!source) throw new Error(`tools/sources.json has no source ${id}`);
  return source;
}

/** The path of a source file on this computer. Fails when it is not exactly the file we expect. */
export async function sourceFile(id, folder = join(root, 'build/sources')) {
  const { file, from, sha256, changes, version } = sourceOf(id);
  const path = join(folder, file);
  if (!existsSync(path)) await download(from, path);
  if (!sha256) return path;
  const hash = createHash('sha256');
  await pipeline(createReadStream(path), hash);
  const sum = hash.digest('hex');
  if (sum !== sha256 && changes) console.log(`${file} isn't ${version.split('. ')[0]}, so the output won't exactly match the published data.`);
  else if (sum !== sha256) throw new Error(`${path} has the wrong checksum (${sum}, expected ${sha256}). Delete it to download it again.`);
  return path;
}

const megabytes = (bytes) => Math.round(bytes / 1e6);

/** goOn: when an earlier try broke off, take only what is missing. The file can have changed since then, so this is only for one whose checksum somebody looks at. */
export async function download(address, path, { goOn = false } = {}) {
  console.log(`Downloading ${address}`);
  mkdirSync(dirname(path), { recursive: true });
  const part = `${path}.part`; // so that a download that stops halfway is not taken for the file
  let here = goOn && existsSync(part) ? statSync(part).size : 0;
  const again = goOn ? 'Run this again to resume.' : 'Run this again.';
  let answer = await fetch(address, here ? { headers: { range: `bytes=${here}-` } } : {}).catch((error) => { throw new Error(`Couldn't connect to ${address}. Check your internet connection. ${again}`, { cause: error }); });
  if (answer.status === 416) answer = await fetch(address); // there is nothing after what we have, so it was another file
  if (!answer.ok) throw new Error(`${address} returned HTTP ${answer.status}`);
  if (answer.status !== 206) here = 0;
  // Android's website sends files as base64 text.
  if (address.endsWith('?format=TEXT')) writeFileSync(part, Buffer.from(await answer.text(), 'base64'));
  else {
    const all = here + Number(answer.headers.get('content-length'));
    const count = async function* (chunks) {
      for await (const chunk of chunks) {
        here += chunk.length;
        if (process.stdout.isTTY) process.stdout.write(`\r${megabytes(here)}${all ? ` of ${megabytes(all)}` : ''} MB `);
        yield chunk;
      }
    };
    await pipeline(Readable.fromWeb(answer.body), count, createWriteStream(part, { flags: answer.status === 206 ? 'a' : 'w' }))
      .catch((error) => { throw new Error(`The download was interrupted after ${megabytes(here)}${all ? ` of ${megabytes(all)}` : ''} MB. ${again}`, { cause: error }); });
    if (process.stdout.isTTY) console.log();
  }
  renameSync(part, path);
}
