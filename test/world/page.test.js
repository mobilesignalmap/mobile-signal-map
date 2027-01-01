// What the page works out about the world, with the made-up files of small-world.js and without a browser.
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { MOST_FILES, keepTile, tileNow } from '../../site/js/world-tiles.js';
import { openWorld } from '../../site/js/world.js';
import { packTile } from '../../tools/lib/tiles.js';
import { PLACES, writeSmallWorld } from '../site/small-world.js';

const data = mkdtempSync(join(tmpdir(), 'mobile-signal-map-'));
before(() => {
  writeSmallWorld(data);
  globalThis.document = { documentElement: null };
  globalThis.getComputedStyle = () => ({ getPropertyValue: () => '#000000' });
  globalThis.fetch = async (path) => {
    if (path.startsWith('made up/')) return new Response(packTile({ path }, new Uint8Array(1)));
    const file = join(data, path.replace('data/', ''));
    return existsSync(file) ? new Response(readFileSync(file)) : new Response('', { status: 404 });
  };
});
after(() => rmSync(data, { recursive: true }));

test('the nearest speed counts up to 60 km away, and what is farther says nothing about a place', async () => {
  const world = await openWorld();
  const north = (degrees) => world.speedAt(PLACES.nairobi.lon, PLACES.nairobi.lat + degrees, 'mobile');
  const [here, near, far] = [await north(0), await north(0.5), await north(0.9)]; // 0, 56 and 100 km
  assert.deepEqual([here.down, here.away], [24, undefined]);
  assert.ok(near.down === 24 && Math.abs(near.away - 56) < 2, String(near.away));
  assert.equal(far, null);
});

test('only so many files stay in memory, and those that somebody looked at last are among them', async () => {
  const path = (n) => `made up/${n}`;
  await keepTile(path(0));
  for (let n = 1; n < MOST_FILES + 30; n++) {
    await keepTile(path(n));
    assert.equal(tileNow(path(0)).head.path, path(0)); // the map draws this one all the time
  }
  await keepTile(path('last'));
  const kept = Array.from({ length: MOST_FILES + 30 }, (_, n) => n).filter((n) => tileNow(path(n)));
  assert.equal(kept.length, MOST_FILES - 1); // and the last one
  assert.deepEqual(kept, [0, ...Array.from({ length: MOST_FILES - 2 }, (_, i) => i + 32)]);
});
