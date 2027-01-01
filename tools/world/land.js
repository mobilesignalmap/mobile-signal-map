// Where the land of the world is, for the moment before the water of the background map is there: data/world/land.bin.gz.
//   node tools/world/land.js
//
// One bit for each square of size 11, about 20 km at the equator: 1 where the outline of a country touches it or a square next to it. That is too much,
// because the water of the background map covers the rest, and the outlines are not exact: without it, parts of Svalbard were white like the sea. Only the
// union of all countries is written: no border is in the file.

import { join } from 'node:path';
import { toMap } from '../../site/js/projection.js';
import { countryPolygons, rowsInside } from '../lib/land.js';
import { isStarted } from '../lib/main.js';
import { root } from '../lib/sources.js';
import { writeTile } from '../lib/tiles.js';

const WIDTH = 2 ** 11;

/** The squares that these polygons touch, and those next to them. */
export function landBits(polygons, width = WIDTH) {
  const bits = new Uint8Array((width * width) / 8);
  const mark = (column, row) => {
    for (let y = Math.max(0, row - 1); y <= Math.min(width - 1, row + 1); y++) for (let x = column - 1; x <= column + 1; x++) {
      const at = y * width + ((x + width) % width);
      bits[at >> 3] |= 1 << (at & 7);
    }
  };
  for (const ring of polygons.flat()) {
    const points = ring.map(([lon, lat]) => toMap(lon, Math.max(-85.2, Math.min(85.2, lat))).map((at) => at * width));
    points.forEach(([x1, y1], i) => {
      const [x2, y2] = points[(i + 1) % points.length];
      const steps = Math.ceil(Math.max(Math.abs(x2 - x1), Math.abs(y2 - y1)) * 4) || 1;
      for (let step = 0; step <= steps; step++) mark(Math.floor(x1 + ((x2 - x1) * step) / steps), Math.floor(y1 + ((y2 - y1) * step) / steps));
    });
  }
  for (const [row, all] of rowsInside(polygons, width)) for (let i = 0; i < all.length; i += 2) for (let column = all[i]; column <= all[i + 1]; column++) mark(column, row);
  return bits;
}

if (isStarted(import.meta.url)) {
  const bytes = writeTile(join(root, 'data/world/land.bin.gz'), { about: 'Land of the world, from Natural Earth. Public domain.' }, landBits(await countryPolygons()));
  console.log(`land: ${bytes} bytes`);
}
