// Draws where mobile internet works in the country, because people ran speed tests there: data/ookla/works/. lib/squares.js has the rule.
//   node tools/works.js
// Run tools/estimate.js first. Reads four quarters of Ookla's open data and downloads 730 MB the first time.
//
// works.bin.gz has one byte for each square: 2 where somebody tested in it or in a square that touches it, 1 up to 2 km away, 0 elsewhere. works.json
// says where the squares are: in the same frame as the grids of the estimate.

import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';
import { gridDisk, latLngToCell } from 'h3-js';
import { COUNTRY } from '../site/js/country.js';
import { RES, estimateFile } from './estimate.js';
import { readLines } from './lib/duckdb.js';
import { readJson, writeJson } from './lib/files.js';
import { isStarted } from './lib/main.js';
import { WORKS_YEAR, credit, licenceOf, notice } from './lib/ookla.js';
import { root } from './lib/sources.js';
import { WORLD, spread, testedSquares } from './lib/squares.js';

if (isStarted(import.meta.url)) {
  const { left, top, width, height } = readJson(root, 'data', COUNTRY, 'grid.json');
  const land = new Set(readLines(estimateFile).map(({ cell }) => cell));
  // Tests on piers and beaches count, tests in Malaysia and on ships do not.
  const onLand = ({ lat, lon }) => gridDisk(latLngToCell(lat, lon, RES), 1).some((cell) => land.has(cell));
  const box = readJson(root, 'data/index.json').countries[COUNTRY].bbox.map((degrees, side) => degrees + (side < 2 ? -0.1 : 0.1));
  const squares = (await testedSquares(box)).filter(onLand);
  const bytes = new Uint8Array(width * height);
  for (const { column, row } of squares) {
    spread(column, row, (x, y, value) => {
      const at = (y - top) * width + x - left;
      bytes[at] = Math.max(bytes[at], value);
    });
  }

  const out = join(root, 'data/ookla/works');
  mkdirSync(out, { recursive: true });
  writeFileSync(join(out, 'works.bin.gz'), gzipSync(bytes, { level: 9 }));
  writeJson(join(out, 'works.json'), {
    about: 'Squares where people ran speed tests on mobile data. The tests do not include the network.', from: WORKS_YEAR.from, to: WORKS_YEAR.to,
    ...licenceOf('ookla-mobile'), credit: credit(WORKS_YEAR.months), world: WORLD, left, top, width, height,
  });
  writeFileSync(join(out, 'LICENSE.txt'), notice({
    title: 'Where mobile data works, based on speed tests', months: WORKS_YEAR.months,
    changes: `Kept only the positions of the mobile tiles in the Philippines with an average download of 1 Mbps or more, and marked the tiles next to them
and those up to 2 km away. Speeds and the numbers of tests and devices are not included.`,
  }));
  console.log(`${squares.length} squares with a speed test`);
}
