// Packs data/ into the two archives of get-data.js, and writes their checksums into base-data.sha256.
//   node tools/pack-data.js
//
// The same files always give the same bytes, with the same version of Node: in alphabetical order, and without times, owners and hidden files. So everybody
// who has made the data can see if it is exactly ours. The tar of a system writes all of that into its files, and each system in another way.

import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { gzipSync } from 'node:zlib';
import { ARCHIVES, WORLD, howToGet, missingParts } from './get-data.js';
import { readJson } from './lib/files.js';
import { isStarted } from './lib/main.js';
import { root } from './lib/sources.js';

const BLOCK = 512;

/** The first block of a file in an archive, as POSIX describes it for "ustar". */
function headOf(name, size) {
  const head = Buffer.alloc(BLOCK);
  const octal = (value, digits) => `${value.toString(8).padStart(digits, '0')}\0`;
  if (Buffer.byteLength(name) > 100) throw new Error(`The name is too long for an archive: ${name}`);
  // Name, rights, owner, group, size, time, and room for the sum of all bytes.
  for (const [at, text] of [[0, name], [100, octal(0o644, 7)], [108, octal(0, 7)], [116, octal(0, 7)], [124, octal(size, 11)], [136, octal(0, 11)], [148, ' '.repeat(8)], [156, '0'], [257, 'ustar\x0000']]) head.write(text, at, 'latin1');
  head.write(`${octal(head.reduce((sum, byte) => sum + byte), 6)} `, 148, 'latin1');
  return head;
}

/** The bytes of an archive with these files of a folder. */
export function pack(folder, files) {
  const blocks = files.flatMap((file) => {
    const content = readFileSync(join(folder, file));
    return [headOf(file, content.length), content, Buffer.alloc((BLOCK - (content.length % BLOCK)) % BLOCK)];
  });
  const packed = gzipSync(Buffer.concat([...blocks, Buffer.alloc(2 * BLOCK)]), { level: 9 });
  packed[9] = 255; // the system it was packed on: unknown
  return packed;
}

/** The files of each archive, with their paths from the folder that data/ is in: { ph: [...], world: [...] }. */
export function filesOf(folder) {
  const all = readdirSync(join(folder, 'data'), { recursive: true, withFileTypes: true }).filter((one) => one.isFile() && !one.name.startsWith('.'))
    .map((one) => relative(folder, join(one.parentPath, one.name)).replaceAll('\\', '/')).sort();
  const isWorld = (file) => WORLD.some((one) => file.startsWith(`data/${one}/`));
  return { ph: all.filter((file) => !isWorld(file)), world: all.filter(isWorld) };
}

/** Writes both archives next to data/, and gives their checksums as shasum writes them. */
export function packData(folder) {
  const data = join(folder, 'data');
  const [missing] = missingParts(data);
  if (missing) throw new Error(`${howToGet(missing)} Both archives belong together.`);
  if (readJson(data, 'index.json').results.week !== null) throw new Error('There are answers from reports in data/. They change every week and do not belong here: run "npm run data" first.');
  return Object.entries(filesOf(folder)).map(([id, files]) => {
    const packed = pack(folder, files);
    writeFileSync(join(folder, ARCHIVES[id].file), packed);
    console.log(`${ARCHIVES[id].file}: ${files.length} files, ${(packed.length / 1e6).toFixed(1)} MB`);
    return `${createHash('sha256').update(packed).digest('hex')}  ${ARCHIVES[id].file}\n`;
  }).join('');
}

if (isStarted(import.meta.url)) {
  writeFileSync(join(root, 'tools/base-data.sha256'), packData(root));
  console.log('The checksums are in tools/base-data.sha256. Commit it, and then replace the archives of the release "base-data".');
}
