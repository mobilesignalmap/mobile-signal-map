// Tests for the world estimate, from antennas to the tiles where a network is shown. The comments explain the expected values.
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, describe, test } from 'node:test';
import { cellToLatLng, latLngToCell } from 'h3-js';
import { toEarth, toMap } from '../../site/js/projection.js';
import { levelAt } from '../../site/js/strength.js';
import { quote, rowsOf, runSql } from '../../tools/lib/duckdb.js';
import { codeOf, isInside, rowsInside } from '../../tools/lib/land.js';
import { sideBySide } from '../../tools/lib/parts.js';
import { REACH_KM } from '../../tools/lib/strength.js';
import { WORLD, bitsOf, packTile, placeOf, readTile, sizes, squareAt, tileName, widthOf, writeTile } from '../../tools/lib/tiles.js';
import { readWorld } from '../../tools/lib/world.js';
import { COUNT, EDGE, TILE, drawNetwork } from '../../tools/world/grid.js';
import { landBits } from '../../tools/world/land.js';
import { LEFT_OUT, NOTHING, TOO_FEW, countriesIn, makeWorldSignal, squaresIn, whatIsHere, whereShown, withThoseAround } from '../../tools/world/signal.js';
import { noDuckdb } from '../duckdb.js';

const work = mkdtempSync(join(tmpdir(), 'mobile-signal-map-'));
after(() => rmSync(work, { recursive: true }));

// Files

test('tile files keep their header and bytes', () => {
  const path = join(work, 'some/file.bin.gz');
  const size = writeTile(path, { name: 'é' }, Uint8Array.of(1, 2), Uint8Array.of(255));
  assert.deepEqual(readTile(path), { head: { name: 'é' }, bytes: Uint8Array.of(1, 2, 255) });
  assert.equal(size, readFileSync(path).length);
  assert.ok(packTile({}).length > 0);
});

test('tile names have one digit per zoom level', () => {
  assert.equal(tileName(0, 0, 3), '000');
  assert.equal(tileName(5, 3, 3), '123'); // column 101 and row 011 in binary: 1+0, 0+2, 1+2
  assert.deepEqual(placeOf('123'), [5, 3]);
  assert.deepEqual(placeOf(''), [0, 0]);
  assert.equal(tileName(...squareAt(10.30086, 123.89176, 16), 16), '1323300020211021'); // Ookla's quadkey for this tile
  assert.ok(Math.abs(widthOf(2 ** 15, 16) - 0.6115) < 0.0001); // at the equator: 40,075 km in 65,536 tiles
  assert.ok(Math.abs(widthOf(squareAt(60, 0, 16)[1], 16) - 0.3057) < 0.0001); // half of that at 60 degrees north
  assert.deepEqual([...bitsOf([0, 9, 15], 16)], [1, 2 + 128]);
  assert.match(sizes([5, 1, 3]), /^3 files, .* half are under 3 bytes.* the largest has 5$/);
});

// Land

const box = (west, south, east, north) => [[west, south], [east, south], [east, north], [west, north], [west, south]];

test('tiles are inside a country if their center is, without lakes', () => {
  // In a world of 8 x 8 tiles, each is 45 degrees wide. A box from 0 to 90 degrees east contains the centers of columns 4 and 5.
  const north = toEarth(0, 1 / 8)[1];
  const rows = rowsInside([[box(0, 0, 90, north)]], 8);
  assert.deepEqual([...rows].sort(), [[1, [4, 5]], [2, [4, 5]], [3, [4, 5]]]);
  assert.deepEqual([[4, 1], [5, 3], [3, 2], [6, 2], [4, 0], [4, 4]].map(([column, row]) => isInside(rows, column, row)), [true, true, false, false, false, false]);
  const lake = rowsInside([[box(0, 0, 180, north), box(45, 0, 90, north)]], 8);
  assert.deepEqual(lake.get(2), [4, 4, 6, 7]);
});

test('land includes the neighboring tiles, also across the 180th meridian', () => {
  const bits = landBits([[box(-179, 1, -178, 2)]], 32); // one tile in the first column, just north of the equator
  const land = [];
  for (let at = 0; at < 32 * 32; at++) if ((bits[at >> 3] >> (at & 7)) & 1) land.push(at);
  assert.deepEqual(land, [14, 15, 16].flatMap((row) => [0, 1, 31].map((column) => row * 32 + column)));
});

test('areas without a country code have no country, except Somaliland, which uses the networks of Somalia', () => {
  assert.deepEqual([{ ISO_A2_EH: 'FR', NAME: 'France' }, { ISO_A2_EH: '-99', NAME: 'Somaliland' }, { ISO_A2_EH: '-99', NAME: 'N. Cyprus' }].map(codeOf), ['FR', 'SO', null]);
});

// One network

/** A tower with many samples, at the center of a cell. */
const mastAt = (column, row, more) => { const [lon, lat] = toEarth((column + 0.5) / WORLD, (row + 0.5) / WORLD); return { lat, lon, samples: 1e9, spread: 0, ...more }; };
const EQUATOR = WORLD / 2;
const valueAt = (tiles, column, row) => tiles.get((row >> 8) * COUNT + (column >> 8))?.value[((row & 255) << 8) + (column & 255)] ?? 0;
const [GOOD, G4] = [150, 100];

test('cells get the level of the nearest tower in range', () => {
  // At the equator, cells are 0.6115 km wide, and the distance used is sqrt(km² + 0.35²). "Good signal likely" ends at -98.5 dBm on the curve:
  // 10 ** (-0.5 / 17.6) = 0.937 km, which is 0.869 km on the map or 1.42 cells. "4G likely" ends at 3.247 km, 3.228 on the map or 5.28 cells.
  const [column, row] = [EQUATOR + 100, EQUATOR + 100];
  const mast = mastAt(column, row);
  const tiles = drawNetwork([mast], [mast]);
  const good = [];
  let answers = 0;
  for (let y = -8; y <= 8; y++) for (let x = -8; x <= 8; x++) {
    const value = valueAt(tiles, column + x, row + y);
    assert.equal(value >= G4, Math.hypot(x, y) < 5.28, `${x}, ${y}`);
    if (value >= GOOD) good.push([x, y]);
    answers += value > 0;
  }
  assert.deepEqual(good, [-1, 0, 1].flatMap((y) => [-1, 0, 1].map((x) => [x, y])));
  assert.equal(answers, 89); // grid points within 5.28 of the center
  assert.equal([...tiles.values()].reduce((sum, { dots }) => sum + dots, 0), 89);
});

test('no estimate without an antenna nearby, or from a tower with a single sample', () => {
  const [column, row] = [EQUATOR + 100, EQUATOR + 100];
  const mast = mastAt(column, row);
  const far = mastAt(column + 7, row); // 7 cells east, so its range starts 2 cells east of the tower
  const tiles = drawNetwork([mast], [far]);
  assert.deepEqual([1, 2, 5, 6].map((x) => valueAt(tiles, column + x, row) > 0), [false, true, true, false]);
  assert.equal(drawNetwork([mast], []).size, 0);
  assert.equal(drawNetwork([{ ...mast, samples: 1 }], [mast]).size, 0); // could be 4 km away
});

test('a tower in Fiji reaches across the 180th meridian', () => {
  const tiles = drawNetwork([mastAt(0, EQUATOR + 100)], [mastAt(0, EQUATOR + 100)]);
  assert.ok(valueAt(tiles, WORLD - 1, EQUATOR + 100) >= GOOD);
  assert.ok(valueAt(tiles, WORLD - 5, EQUATOR + 100) >= G4);
  assert.equal(valueAt(tiles, WORLD - 6, EQUATOR + 100), 0);
});

test('left-out countries are empty, and some never get "Good signal likely"', () => {
  const [column, row] = [EQUATOR + 100, EQUATOR + 100];
  const mast = mastAt(column, row);
  const none = new Map([[row, [column + 1, column + 300]]]);
  const notGood = new Map([[row, [0, column]], [row + 1, [0, WORLD - 1]]]);
  const tiles = drawNetwork([mast], [mast], { none, notGood });
  assert.deepEqual([-1, 0, 1, 2].map((x) => valueAt(tiles, column + x, row) >= G4), [true, true, false, false]);
  assert.ok(valueAt(tiles, column, row) < 147.5 && valueAt(tiles, column, row + 1) < 147.5);
  assert.ok(valueAt(tiles, column, row - 1) >= GOOD);
});

// Where a network is shown

test("a network needs 3 towers and a fifth of the widest network's area, and 10 towers abroad", () => {
  // Hexagon, towers, km²
  const wide = [['here', 50, 1000], ['there', 2, 700], ['alone', 3, 3]];
  const enough = [['here', 3, 200], ['there', 3, 140]];
  const small = [['here', 30, 199]];
  const without = [['here', 12, 0]];
  const abroad = [['here', 9, 900], ['there', 10, 140], ['alone', 9, 3]];
  assert.deepEqual(whereShown([wide, enough, small, without, abroad], (n, cell) => n < 4 || cell === 'alone'), [['here', 'alone'], ['here', 'there'], [], [], ['there', 'alone']]);
});

test('a hexagon has the countries of its towns, or of the nearest one', () => {
  const at = (lat, lon) => latLngToCell(lat, lon, 5);
  const [lat, lon] = cellToLatLng(at(50.8, 6)); // hexagons are 17 km wide
  const countriesAt = countriesIn([{ lat, lon, country: 'DE' }, { lat: lat + 0.02, lon, country: 'NL' }, { lat, lon: lon + 3, country: 'FR' }]);
  assert.deepEqual([...countriesAt(at(lat, lon))], ['DE', 'NL']);
  assert.deepEqual([at(lat - 0.4, lon), at(lat, lon + 2), at(lat - 3, lon + 3)].map((cell) => [...countriesAt(cell)]), [['DE'], ['FR'], ['FR']]);
  assert.deepEqual([...countriesAt(at(-40, 6))], []); // at sea
});

test('tiles and their neighbors are listed once, also across the 180th meridian', () => {
  const all = COUNT * 16;
  assert.deepEqual([...withThoseAround([5 * all + 7])].sort((a, b) => a - b), [4, 5, 6].flatMap((row) => [6, 7, 8].map((column) => row * all + column)));
  assert.equal(withThoseAround([5 * all + 7, 5 * all + 8]).size, 12);
  assert.ok(withThoseAround([5 * all]).has(5 * all + all - 1));
  assert.equal(withThoseAround([0]).size, 6); // no tiles north of the first row
});

test('networks around a tile include those next door, or the reason why there are none', () => {
  const all = COUNT * 16;
  const at = (column, row) => row * all + column;
  const files = whatIsHere({
    ids: ['blue', 'red'], coloured: [[at(2, 2)], [at(4, 2)]], recorded: [at(2, 2), at(20, 2), at(30, 2), at(258, 2)],
    left: new Set([at(4, 2), at(5, 2), at(29, 2), at(30, 2), at(257, 2), at(258, 2)]),
  });
  assert.deepEqual(Object.keys(files), ['0000', '0001']); // the second file starts at column 256
  const { networks, sets, numbers } = files['0000'];
  const said = (column, row = 2) => { const number = numbers[row * 256 + column]; return number > 0 && number < TOO_FEW ? sets[number - 1].map((n) => networks[n]).join('+') : number; };
  assert.deepEqual([0, 1, 2, 3].map((column) => said(column)), [NOTHING, 'blue', 'blue', 'blue+red']);
  assert.equal(said(4), 'red'); // left out, but the map has a color in this tile
  assert.equal(said(5), LEFT_OUT); // left out, and only the next tile has a color
  assert.deepEqual([said(2, 4), said(3, 1), said(20), said(21, 3), said(22), said(30)], [NOTHING, 'blue+red', TOO_FEW, TOO_FEW, NOTHING, LEFT_OUT]);
  assert.equal(files['0001'].numbers[2 * 256 + 2], LEFT_OUT);
});

test('a tile belongs to a country if most of it is inside', () => {
  // Tiles have 16 x 16 cells. The country covers cells 8 to 47 in the first 8 rows, and 16 to 31 in the ninth. That's a quarter of tile 0,
  // 9 rows of tile 1, and exactly half of tile 2.
  const country = new Map([...Array.from({ length: 8 }, (_, row) => [row, [8, 47]]), [8, [16, 31]]]);
  assert.deepEqual([...squaresIn(country)], [1]);
});

// Full run with a made-up export

describe('full run', { skip: noDuckdb }, () => {
  const LAT = 10;
  const row = (mcc, net, mast, lon, lat, { samples = 5000, year = 2023 } = {}) => [1, 2, 3].map((cell) => ['LTE', mcc, net, 1, mast * 256 + cell, '', (lon + [0.001, -0.001, 0][cell - 1]).toFixed(5), lat.toFixed(5), 100, samples, 1, 1400000000, Date.UTC(year, 5) / 1000, ''].join(','));
  /** This many towers in a line from west to east, 0.01 degrees apart. */
  const line = (count, make) => Array.from({ length: count }, (_, i) => make(i, i * 0.01)).flat();
  const country = (code, ...where) => ({ type: 'Feature', properties: { ISO_A2_EH: code, NAME: code }, geometry: { type: 'Polygon', coordinates: [box(...where)] } });
  const out = join(work, 'signal');

  const make = async () => {
    const [mozilla, outlines, tests] = ['export.csv', 'outlines.json', 'tests.parquet'].map((name) => join(work, name));
    writeFileSync(mozilla, ['radio,mcc,net,area,cell,unit,lon,lat,range,samples,changeable,created,updated,averageSignal',
      ...line(12, (i, step) => row(100, 1, 1000 + i, 20.3 + step, LAT)), // Wide: 12 towers in A
      ...line(2, (i, step) => row(100, 2, 2000 + i, 20.3 + step, LAT)), // Few: 2 towers
      ...line(12, (i, step) => row(100, 3, 3000 + i, 20.3 + step, LAT, { year: i < 6 ? 2017 : 2022 })), // Old, which shares its code with another network
      ...line(12, (i, step) => row(100, 9, 4000 + i, 20.3 + step, LAT)), // a code that isn't in the list
      ...line(12, (i, step) => row(100, 1, 5000 + i, 21.6 + step, LAT)), // Wide in W, a country at war, on a coast missing from the outlines
      ...line(12, (i, step) => row(100, 1, 6000 + i, 40 + step, LAT)), // Wide in the middle of B, far from A
      ...line(12, (i, step) => row(200, 1, 7000 + i, 45 + step, LAT)), // Wide in B, without speed tests nearby
      ...line(12, (i, step) => row(200, 1, 8000 + i, 42 + step, LAT)), // Wide in B, where "Good signal likely" isn't used, on a coast missing from the outlines
      ...line(12, (i, step) => row(400, 1, 9000 + i, 0.00002 + step, LAT)), // Zero, on the prime meridian. DuckDB would write its first longitude as 2e-05.
      ...line(5, (i, step) => row(100, 1, 1100 + i, 20.8 + step, LAT)), // Wide in a rural part of A, with 5 towers
      ...line(5, (i, step) => row(500, 1, 1200 + i, 20.8 + step, LAT)), // 5 towers of Next, a network of D, across the border
      ...line(3, (i, step) => row(500, 1, 1300 + i, 21.1 + step, LAT)), // Next at home, where 3 are enough
      ...line(3, (i, step) => row(200, 1, 1400 + i, 47 + step, LAT)), // Wide on an island of B that's missing from the outlines
    ].join('\n'));
    writeFileSync(outlines, JSON.stringify({ type: 'FeatureCollection', features: [country('AA', 20, 9, 20.99, 11), country('DD', 20.99, 9, 21.3, 11), country('WW', 22, 9, 23, 11), country('BB', 39, 9, 41.99, 11), country('ZZ', -1, 9, 1, 11)] }));
    const lons = [0.00002, 20.35, 20.4, 20.8, 21.1, 21.6, 21.7, 40, 40.1, 42, 42.1, 47];
    runSql(`copy (select * from (values ${lons.map((lon) => `(${lon}::double, ${LAT}::double)`).join(', ')}) as t(tile_x, tile_y)) to ${quote(tests)} (format parquet);`);
    const entry = (name, countries, codes) => ({ name, countries, codes });
    const world = readWorld({ leftOut: { countries: { WW: 300 } }, networks: [entry('Wide', ['AA'], ['100-1']), entry('Wide', ['BB'], ['200-1']), entry('Few', ['AA'], ['100-2']), entry('Next', ['DD'], ['500-1']), entry('Old', ['AA'], ['100-3']), entry('Other', ['AA'], ['100-3']), entry('Zero', ['ZZ'], ['400-1'])] });
    const towns = Object.entries({ AA: [20.35, 20.8], DD: [21.15], WW: [21.65], BB: [40.05, 42.05, 45.05, 47], ZZ: [0] }).flatMap(([code, some]) => some.map((lon) => ({ lat: LAT, lon, country: code })));
    return makeWorldSignal({ mozilla, outlines, tests, world, towns, never: ['BB'], out, folder: join(work, 'build') });
  };
  const made = noDuckdb ? null : make(); // shared by all tests below

  /** Networks with a level at a position, and those listed there. */
  const at = (lon, lat = LAT) => {
    const name = tileName(...squareAt(lat, lon, 8), 8);
    let levels = {};
    if (readdirSync(join(out, '16')).includes(`${name}.bin.gz`)) {
      const { head, bytes } = readTile(join(out, `16/${name}.bin.gz`));
      const width = TILE + 2 * EDGE;
      assert.equal(bytes.length, head.networks.length * width ** 2);
      const [column, top] = placeOf(name);
      const frame = { world: WORLD, left: column * TILE - EDGE, top: top * TILE - EDGE, width, height: width };
      levels = Object.fromEntries(head.networks.map((id, n) => [id, levelAt(frame, bytes.subarray(n * width ** 2, (n + 1) * width ** 2), lon, lat)]).filter(([, level]) => level));
    }
    const [column, below] = squareAt(lat, lon, 12);
    const { head: { networks, sets }, bytes } = readTile(join(out, `here/${tileName(column >> 8, below >> 8, 4)}.bin.gz`));
    const place = (below & 255) * 256 + (column & 255);
    const number = bytes[place] + 256 * bytes[65536 + place];
    return { levels, here: number > 0 && number < TOO_FEW ? sets[number - 1].map((n) => networks[n]) : number };
  };

  test('networks with enough towers are on the map and in the list, and a shared code counts for both', async () => {
    await made;
    assert.deepEqual(at(20.35), { levels: { old: 2, other: 2, wide: 2 }, here: ['old', 'other', 'wide'] });
  });

  test('ignores towers in countries at war, outside the country of their code, or without speed tests nearby', async () => {
    await made;
    assert.equal(at(21.65).here, LEFT_OUT);
    assert.equal(at(40.05).here, TOO_FEW);
    assert.equal(at(45.05).here, TOO_FEW);
    assert.deepEqual([21.65, 40.05, 45.05].map((lon) => at(lon).levels.wide ?? 0), [0, 0, 0]);
  });

  test('a network has one name across borders, and the lower level where "Good signal likely" is not used', async () => {
    await made;
    assert.deepEqual(at(42.05), { levels: { wide: 1 }, here: ['wide'] });
  });

  test('few towers are enough where all networks have few, but not across a border', async () => {
    await made;
    assert.deepEqual(at(20.82), { levels: { wide: 2 }, here: ['wide'] });
    assert.deepEqual(at(21.11), { levels: { next: 2 }, here: ['next'] });
    assert.deepEqual(at(47.01), { levels: { wide: 1 }, here: ['wide'] });
  });

  test('handles longitudes close to zero', async () => {
    await made;
    assert.deepEqual(at(0.00002), { levels: { zero: 2 }, here: ['zero'] });
  });

  test('the zoomed out map has one file per network, and the towers used are saved for proof/', async () => {
    const { networks, masts, without } = await made;
    assert.deepEqual([networks, masts], [5, 12 * 5 + 5 + 3 + 3]); // Wide in A and B, Old, Other and Zero, plus the small groups
    assert.deepEqual(without.map(({ name }) => name), ['Few']);
    const [a, b] = [20.35, 42.05].map((lon) => tileName(...squareAt(LAT, lon, 5), 5));
    assert.deepEqual([a, b].map((name) => readdirSync(join(out, '14', name)).sort()), [['next.bin.gz', 'old.bin.gz', 'other.bin.gz', 'wide.bin.gz'], ['wide.bin.gz']]);
    const { bytes } = readTile(join(out, `14/${a}/wide.bin.gz`));
    const width = 512 + 2 * EDGE;
    assert.equal(bytes.length, width ** 2);
    const [column, row] = toMap(20.35, LAT).map((one, i) => Math.floor(one * 2 ** 14) - placeOf(a)[i] * 512 + EDGE);
    assert.ok(bytes[row * width + column] >= GOOD);
    assert.deepEqual(rowsOf(`select network, count(*)::int as masts, min(year)::int as first from ${quote(join(work, 'build/masts.parquet'))} group by network order by network`),
      [{ network: 'next', masts: 3, first: 2023 }, { network: 'old', masts: 12, first: 2017 }, { network: 'other', masts: 12, first: 2017 }, { network: 'wide', masts: 32, first: 2023 }, { network: 'zero', masts: 12, first: 2023 }]);
    assert.deepEqual(JSON.parse(readFileSync(join(work, 'build/networks.json'), 'utf8')), [{ id: 'next', name: 'Next' }, { id: 'old', name: 'Old', old: true }, { id: 'other', name: 'Other', old: true }, { id: 'wide', name: 'Wide' }, { id: 'zero', name: 'Zero' }]);
  });
});

test('sideBySide() runs each job once, keeps the order and passes on errors', async () => {
  const module = join(work, 'module.mjs');
  writeFileSync(module, 'export const twice = (job, { more }) => { if (job === 13) throw new Error("bad luck"); return 2 * job + more; };');
  const from = new URL(`file://${module}`).href;
  assert.deepEqual(await sideBySide(from, 'twice', [1, 2, 3, 4, 5], { more: 1 }, 2), [3, 5, 7, 9, 11]);
  assert.deepEqual(await sideBySide(from, 'twice', []), []);
  await assert.rejects(sideBySide(from, 'twice', [1, 13, 2], { more: 1 }, 2), /bad luck/);
});

test('towers have the same range as in the Philippines', () => assert.ok(REACH_KM > 3.24 && REACH_KM < 3.25));
