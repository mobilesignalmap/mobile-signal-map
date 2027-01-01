// Packs data/ into the two archives for get-data.js, and writes their checksums to base-data.sha256.
//   node tools/pack-data.js
//
// The archives are reproducible with the same version of Node: files are sorted, and times, owners and hidden files are left out. Anyone who
// builds the data can check if it matches the published archives. The system's tar would include all of that, and differently on each system.

import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { gzipSync } from 'node:zlib';
import { ARCHIVES, WORLD, howToGet, missingParts } from './get-data.js';
import { readJson } from './lib/files.js';
import { isStarted } from './lib/main.js';
import { root } from './lib/sources.js';

const BLOCK = 512;

/** The header block of a file in the POSIX "ustar" format. */
function headOf(name, size) {
  const head = Buffer.alloc(BLOCK);
  const octal = (value, digits) => `${value.toString(8).padStart(digits, '0')}\0`;
  if (Buffer.byteLength(name) > 100) throw new Error(`File name is too long for the archive: ${name}`);
  // Name, mode, owner, group, size, time, and space for the checksum, which is the sum of all bytes.
  for (const [at, text] of [[0, name], [100, octal(0o644, 7)], [108, octal(0, 7)], [116, octal(0, 7)], [124, octal(size, 11)], [136, octal(0, 11)], [148, ' '.repeat(8)], [156, '0'], [257, 'ustar\x0000']]) head.write(text, at, 'latin1');
  head.write(`${octal(head.reduce((sum, byte) => sum + byte), 6)} `, 148, 'latin1');
  return head;
}

/** Packs files of a folder into a .tar.gz. */
export function pack(folder, files) {
  const blocks = files.flatMap((file) => {
    const content = readFileSync(join(folder, file));
    return [headOf(file, content.length), content, Buffer.alloc((BLOCK - (content.length % BLOCK)) % BLOCK)];
  });
  const packed = gzipSync(Buffer.concat([...blocks, Buffer.alloc(2 * BLOCK)]), { level: 9 });
  packed[9] = 255; // operating system in the gzip header: unknown
  return packed;
}

/** The files of each archive, relative to the folder that contains data/: { ph: [...], world: [...] }. */
export function filesOf(folder) {
  const all = readdirSync(join(folder, 'data'), { recursive: true, withFileTypes: true }).filter((one) => one.isFile() && !one.name.startsWith('.'))
    .map((one) => relative(folder, join(one.parentPath, one.name)).replaceAll('\\', '/')).sort();
  const isWorld = (file) => WORLD.some((one) => file.startsWith(`data/${one}/`));
  return { ph: all.filter((file) => !isWorld(file)), world: all.filter(isWorld) };
}

/** Writes both archives next to data/ and returns their checksums in the format of shasum. */
export function packData(folder) {
  const data = join(folder, 'data');
  const [missing] = missingParts(data);
  if (missing) throw new Error(`${howToGet(missing)} Both archives have to be packed together.`);
  if (readJson(data, 'index.json').results.week !== null) throw new Error('data/ contains report results, which can\'t be packed. Run "npm run data" first.');
  return Object.entries(filesOf(folder)).map(([id, files]) => {
    const packed = pack(folder, files);
    writeFileSync(join(folder, ARCHIVES[id].file), packed);
    console.log(`${ARCHIVES[id].file}: ${files.length} files, ${(packed.length / 1e6).toFixed(1)} MB`);
    return `${createHash('sha256').update(packed).digest('hex')}  ${ARCHIVES[id].file}\n`;
  }).join('');
}

if (isStarted(import.meta.url)) {
  writeFileSync(join(root, 'tools/base-data.sha256'), packData(root));
  console.log('Updated tools/base-data.sha256. Commit it, then replace the archives in the release "base-data".');
}
