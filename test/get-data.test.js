// The ready-made data: only the right files are unpacked, a wrong one does no harm, and a download that broke off goes on.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, utimesSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { getData, howToGet, missingParts } from '../tools/get-data.js';
import { filesOf, packData } from '../tools/pack-data.js';
import { root } from './needs.js';

let chance = 1;
const FILES = {
  'data/index.json': JSON.stringify({ results: { week: null, files: [] } }), 'data/ph/towns.json': 'towns', 'data/ph/town/0500506000.json': 'x'.repeat(5000), 'data/ookla/LICENSE.txt': 'Ookla', 'data/ookla/mobile/about.json': 'mobile',
  'data/world/zones.json': 'zones', 'data/world/signal/16/12022001.bin.gz': 'signal',
  'data/ookla/world/mobile/far.bin.gz': Buffer.from(Array.from({ length: 300_000 }, () => (chance = (chance * 48271) % 2147483647) & 255)), // like chance, so it does not get smaller
};

/** An empty folder for a test, with { path, write, read }. files go into it. */
function folderFor(t, files = {}) {
  const path = mkdtempSync(join(tmpdir(), 'mobile-signal-map-'));
  t.after(() => rmSync(path, { recursive: true }));
  t.mock.method(console, 'log', () => {});
  const write = (file, content) => { mkdirSync(join(path, file, '..'), { recursive: true }); writeFileSync(join(path, file), content); };
  for (const [file, content] of Object.entries(files)) write(file, content);
  return { path, write, read: (file) => readFileSync(join(path, file), 'utf8') };
}

/** A host with the two archives, as GitHub gives out the files of a release. asked: what somebody wanted. breaks: a file of the visitor. The next answer stops in
 *  the middle, as soon as something is in this file: a busy computer needs a moment for that. */
async function hostOf(t, folder) {
  const host = { asked: [], breaks: null };
  const server = createServer(({ url, headers }, response) => {
    host.asked.push([url, headers.range]);
    const all = readFileSync(join(folder, url.split('/').at(-1)));
    const from = Number(/^bytes=(\d+)-$/.exec(headers.range)?.[1] ?? 0);
    if (from >= all.length) return response.writeHead(416).end();
    const rest = all.subarray(from);
    response.writeHead(from ? 206 : 200, { 'content-length': rest.length });
    if (!host.breaks) return response.end(rest);
    const file = host.breaks;
    host.breaks = null;
    response.write(rest.subarray(0, 100_000));
    const look = setInterval(() => {
      if (!existsSync(file) || statSync(file).size === 0) return;
      clearInterval(look);
      response.destroy();
    }, 5);
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(() => server.close().closeAllConnections());
  return Object.assign(host, { code: `http://127.0.0.1:${server.address().port}/somebody/map/` });
}

test('the ready-made data is downloaded once, checked, and put in the place of the old', async (t) => {
  const made = folderFor(t, FILES);
  const sums = packData(made.path);
  const { code, asked } = await hostOf(t, made.path);
  const { path: folder, write, read } = folderFor(t, { 'data/ph/old.json': 'old', 'data/world/old.json': 'old', 'data/ookla/world/old.json': 'old', 'data/ookla/old.json': 'old' });

  await assert.rejects(getData({ folder, code: '', sums }), /Can't download data-ph\.tar\.gz, because "code" in site\/config\.json is empty/);
  write('data-ph.tar.gz', 'something else');
  await assert.rejects(getData({ folder, code, sums }), /data-ph\.tar\.gz doesn't match tools\/base-data\.sha256\. Delete it/);
  assert.equal(read('data/ph/old.json'), 'old');
  rmSync(join(folder, 'data-ph.tar.gz'));

  // The Philippines alone, which is quick to get, and then the rest.
  await getData({ folder, code, sums, only: ['ph'] });
  assert.deepEqual([read('data/ph/towns.json'), existsSync(join(folder, 'data/ph/old.json')), existsSync(join(folder, 'data/ookla/old.json'))], ['towns', false, false]);
  assert.deepEqual([read('data/world/old.json'), read('data/ookla/world/old.json')], ['old', 'old']);
  assert.deepEqual(missingParts(join(folder, 'data')), ['world']);
  assert.match(howToGet('world'), /^No data for the rest of the world\. Run "npm run get-data -- world" to download it\.$/);
  for (let time = 0; time < 2; time++) await getData({ folder, code, sums });
  assert.deepEqual(missingParts(join(folder, 'data')), []);
  assert.deepEqual(filesOf(folder), filesOf(made.path));
  for (const file of Object.keys(FILES)) assert.deepEqual(readFileSync(join(folder, file)), Buffer.from(FILES[file]), file);
  assert.ok(Date.now() - statSync(join(folder, 'data/ph/towns.json')).mtimeMs < 60_000); // else a browser would keep an old file of the same size
  assert.deepEqual(asked, ['data-ph.tar.gz', 'data-world.tar.gz'].map((file) => [`/somebody/map/releases/download/base-data/${file}`, undefined]));
});

test('a download that breaks off says so, and goes on where it stopped', async (t) => {
  const made = folderFor(t, FILES);
  const sums = packData(made.path);
  const host = await hostOf(t, made.path);
  const { path: folder, write, read } = folderFor(t);
  const get = () => getData({ folder, code: host.code, sums, only: ['world'] });

  host.breaks = join(folder, 'data-world.tar.gz.part');
  await assert.rejects(get(), /The download was interrupted after 0 of 0 MB\. Run this again to resume\./);
  const here = statSync(join(folder, 'data-world.tar.gz.part')).size;
  assert.ok(here > 0 && !existsSync(join(folder, 'data-world.tar.gz')) && !existsSync(join(folder, 'data')));
  await get();
  assert.equal(read('data/world/zones.json'), 'zones');
  assert.deepEqual(host.asked.map(([, range]) => range), [undefined, `bytes=${here}-`]);

  // The rest of an older version does not fit to the new one. It goes, and the next try takes the whole file.
  rmSync(join(folder, 'data-world.tar.gz'));
  write('data-world.tar.gz.part', 'from an older version');
  await assert.rejects(get(), /The downloaded data-world\.tar\.gz doesn't match tools\/base-data\.sha256\. Run this again/);
  assert.equal(read('data/world/zones.json'), 'zones');
  await get();
  write('data-world.tar.gz.part', readFileSync(join(folder, 'data-world.tar.gz'))); // all of it was here, and nobody had looked
  rmSync(join(folder, 'data-world.tar.gz'));
  await get();
  await assert.rejects(getData({ folder: folderFor(t).path, code: 'http://127.0.0.1:9/', sums }), /Couldn't connect to .* Check your internet connection\./);
});

test('the same files always give the same archives, whoever packs them and when', (t) => {
  const [one, other] = [folderFor(t, FILES), folderFor(t, Object.fromEntries(Object.entries(FILES).reverse()))];
  utimesSync(join(other.path, 'data/ph/towns.json'), 1e9, 1e9);
  writeFileSync(join(other.path, 'data/.DS_Store'), 'of a Mac');
  const sums = packData(one.path);
  assert.equal(packData(other.path), sums);
  assert.deepEqual(filesOf(one.path).world, ['data/ookla/world/mobile/far.bin.gz', 'data/world/signal/16/12022001.bin.gz', 'data/world/zones.json']);
  for (const [file, id] of [['data-ph.tar.gz', 'ph'], ['data-world.tar.gz', 'world']]) { // and any other tar can read them
    const { stdout, status } = spawnSync('tar', ['-tzf', file], { cwd: one.path, encoding: 'utf8' });
    assert.deepEqual([status, stdout.trim().split('\n')], [0, filesOf(one.path)[id]]);
  }
  other.write('data/ph/towns.json', 'Towns');
  assert.notEqual(packData(other.path), sums);

  other.write('data/index.json', JSON.stringify({ results: { week: 2974, files: [] } }));
  assert.throws(() => packData(other.path), /data\/ contains report results/);
  rmSync(join(other.path, 'data/world'), { recursive: true });
  assert.throws(() => packData(other.path), /No data for the rest of the world/);
});

test('tools/base-data.sha256 has a line for each archive, as shasum reads it', () => {
  assert.match(readFileSync(join(root, 'tools/base-data.sha256'), 'utf8'), /^[0-9a-f]{64}  data-ph\.tar\.gz\n[0-9a-f]{64}  data-world\.tar\.gz\n$/);
});
