// Downloads the source files. tools/sources.json has the URL, version and checksum of each. They're kept in build/sources/, so each one is
// only downloaded once. To reuse a file you already have, copy or symlink it there.
//
// Two kinds have no checksum, because they change: the monthly tables of RTR-Netztest (see netztest.js) and the networks' 5G pages (see
// lists.js). GeoNames files change every day ("changes" in sources.json), so a different checksum only prints a message.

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

/** The local path of a source file, which is downloaded if needed. Fails if the checksum is wrong, except for files with "changes". */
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

/** goOn: resume an interrupted download. The file may have changed in between, so only use this if its checksum is verified afterwards. */
export async function download(address, path, { goOn = false } = {}) {
  console.log(`Downloading ${address}`);
  mkdirSync(dirname(path), { recursive: true });
  const part = `${path}.part`; // renamed when the download is complete
  let here = goOn && existsSync(part) ? statSync(part).size : 0;
  const again = goOn ? 'Run this again to resume.' : 'Run this again.';
  let answer = await fetch(address, here ? { headers: { range: `bytes=${here}-` } } : {}).catch((error) => { throw new Error(`Couldn't connect to ${address}. Check your internet connection. ${again}`, { cause: error }); });
  if (answer.status === 416) answer = await fetch(address); // nothing left to download, so the partial file is from another version
  if (!answer.ok) throw new Error(`${address} returned HTTP ${answer.status}`);
  if (answer.status !== 206) here = 0;
  // Android's source website sends files as base64 text.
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
