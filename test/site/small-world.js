// Small made-up world map in the file formats of docs/design.md, for tests without the real data.
// The towns are at their real positions, because they have to match the basemap. Their data is invented.
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { gzipSync } from 'node:zlib';
import { kmBetween } from '../../site/js/places.js';
import { toEarth, toMap } from '../../site/js/projection.js';
import { WORLD_STEPS, squareKey } from '../../site/js/speeds.js';
import { placeOf } from '../../site/js/world-tiles.js';
import { searchFiles } from '../../tools/world/towns.js';
import { DATA, square } from './small-data.js';

const NETWORKS = [
  ...['1&1', '3', 'A1', 'Bouygues', 'Chunghwa Telecom', 'FarEasTone', 'Free', 'Orange', 'Proximus'].map((name) => ({ id: name.toLowerCase().replace(/\W/g, ''), name })),
  { id: 'o2', name: 'O2' }, { id: 'smart', name: 'Smart' }, { id: 'taiwanmobile', name: 'Taiwan Mobile' }, { id: 'telekom', name: 'Telekom', old: true }, { id: 'telkomsel', name: 'Telkomsel' }, { id: 'vodafone', name: 'Vodafone' },
];
const GERMAN = { o2: 2, telekom: 1, vodafone: 2 };

/**
 * `near` has the networks and their level at the place: 2 is good, 1 is 4G, 0 is not enough data. `here` is used instead for places
 * without networks: 'war', or 'records' if towers were recorded but no network has enough data. `mobile` and `home` are
 * [zoom of the tile, download, upload, tests, devices], or 'stopped' or 'never' where Ookla publishes no data.
 */
export const PLACES = {
  berlin: { name: 'Berlin', cc: 'DE', region: 'Berlin', lat: 52.5244, lon: 13.4105, people: 3426354, id: 1, near: GERMAN, mobile: [14, 280, 35, 130, 44], home: [14, 210, 63, 626, 200], fiveg: [['o2', '2025-03'], ['telekom', '2026-11']], as: { cyrillic: 'Берлин', arabic: 'برلين', kana: 'ベルリン' } },
  kreuzberg: { name: 'Kreuzberg', cc: 'DE', region: 'Berlin', lat: 52.4987, lon: 13.4034, people: 153135, id: 2, isPart: true, near: {}, mobile: [14, 120, 20, 40, 7] },
  jena: { name: 'Jena', cc: 'DE', region: 'Thuringia', lat: 50.9288, lon: 11.5899, people: 104712, id: 3, near: { o2: 0, telekom: 1, vodafone: 0 }, home: [13, 90, 30, 60, 6] }, // shows the mobile speed of Weimar
  weimar: { name: 'Weimar', cc: 'DE', region: 'Thuringia', lat: 50.9803, lon: 11.3290, people: 64131, id: 4, near: { telekom: 1 }, mobile: [12, 62, 11, 30, 12] },
  prague: { name: 'Prague', cc: 'CZ', region: 'Prague', lat: 50.0880, lon: 14.4208, people: 1165581, id: 5, near: { o2: 1, vodafone: 1 }, mobile: [15, 95, 20, 300, 90], as: { latin: 'Praha' } },
  basel: { name: 'Basel', cc: 'CH', region: 'Basel-City', lat: 47.5584, lon: 7.5733, people: 164488, id: 6, near: Object.fromEntries(['11', '3', 'a1', 'bouygues', 'free', 'orange', 'proximus', 'telekom', 'vodafone'].map((id, i) => [id, 1 + (i % 2)])), mobile: [15, 150, 30, 90, 30] },
  nairobi: { name: 'Nairobi', cc: 'KE', region: 'Nairobi Area', lat: -1.2833, lon: 36.8167, people: 4397073, id: 7, here: 'records', mobile: [15, 24, 9, 800, 300] },
  phnompenh: { name: 'Phnom Penh', cc: 'KH', region: 'Phnom Penh', lat: 11.5625, lon: 104.916, people: 1573544, id: 8, near: { smart: 1 }, mobile: [15, 31, 12, 200, 80], fiveg: [['unknown', '2026-09']] },
  jakarta: { name: 'Jakarta', cc: 'ID', region: 'Jakarta', lat: -6.2146, lon: 106.8451, people: 8540121, id: 9, near: { telkomsel: 2 }, mobile: [15, 45, 14, 900, 400] },
  luanda: { name: 'Luanda', cc: 'AO', region: 'Luanda', lat: -8.8368, lon: 13.2343, people: 2776168, id: 10, near: { orange: 1 } },
  houston: { name: 'Houston', cc: 'US', region: 'Texas', lat: 29.7633, lon: -95.3633, people: 2304580, id: 11, near: { a1: 2 }, mobile: [14, 240, 20, 2000, 900] },
  kyiv: { name: 'Kyiv', cc: 'UA', region: 'Kyiv City', lat: 50.4547, lon: 30.5238, people: 2797553, id: 12, here: 'war', mobile: [15, 40, 12, 500, 200], as: { cyrillic: 'Київ' } },
  chisinau: { name: 'Chisinau', cc: 'MD', region: 'Chisinau', lat: 47.0056, lon: 28.8575, people: 635994, id: 21, near: { orange: 1 } }, // closest networks to southern Ukraine
  simferopol: { name: 'Simferopol', cc: '', region: '', lat: 44.9572, lon: 34.1108, people: 341799, id: 20, here: 'war', mobile: 'stopped', home: 'stopped' },
  moscow: { name: 'Moscow', cc: 'RU', region: 'Moscow', lat: 55.7522, lon: 37.6156, people: 10381222, id: 13, mobile: 'stopped', home: 'stopped' },
  pyongyang: { name: 'Pyongyang', cc: 'KP', region: 'Pyongyang', lat: 39.0339, lon: 125.7543, people: 3222000, id: 14, mobile: 'never', home: 'never' },
  taipei: { name: 'Taipei', cc: 'TW', region: '', lat: 25.0478, lon: 121.5319, people: 7871900, id: 19, near: { chunghwatelecom: 2, fareastone: 2, taiwanmobile: 0 }, mobile: [15, 170, 33, 800, 300] },
  suva: { name: 'Taveuni', cc: 'FJ', region: 'Northern', lat: -16.8, lon: 179.98, people: 16000, id: 15, near: { vodafone: 1 }, mobile: [13, 22, 7, 25, 11] },
  longyearbyen: { name: 'Longyearbyen', cc: 'SJ', region: '', lat: 78.2233, lon: 15.6469, people: 2060, id: 16, near: { telekom: 1 }, mobile: [13, 80, 30, 25, 11] },
  manila: { name: 'Manila', cc: 'PH', region: 'Metro Manila', lat: 14.05, lon: 121.05, people: 1600000, id: 17, mobile: [15, 60, 10, 900, 300] },
  manilaArkansas: { name: 'Manila', cc: 'US', region: 'Arkansas', lat: 35.88, lon: -90.167, people: 3300, id: 18 },
};

export const TESTED = { others: [6, 9], number: { DE: 7 }, range: ['CZ'], never: ['AO'] };
const UKRAINE = [26.9, 44, 30.8, 50]; // the center is in Chisinau, across the border
export const ZONES = { 'Europe/Berlin': [6, 47.4, 14.9, 54.6], 'Europe/Kyiv': UKRAINE, 'Europe/Kiev': UKRAINE, 'Africa/Nairobi': [34, -4.6, 41, 4], 'Pacific/Fiji': [177, -19, 180.5, -16], 'America/Chicago': [-103, 27, -83, 48], 'Asia/Dubai': [52, 22.7, 58.8, 26.2] };

const COUNTRIES = { DE: { name: 'Germany', id: 1001, others: [['de', 'Deutschland'], ['ru', 'Германия']] }, US: { name: 'United States', id: 1002, others: [['en', 'USA']] }, PH: { name: 'Philippines', id: 1003, others: [] } };

const all = Object.values(PLACES);
const SPEED_CODES = { stopped: 12, never: 13 };
const pack = (head, ...bytes) => {
  const text = Buffer.from(JSON.stringify(head));
  const length = Buffer.alloc(4);
  length.writeUInt32LE(text.length);
  return gzipSync(Buffer.concat([length, text, ...bytes]));
};
const columnRow = (lon, lat, size) => toMap(lon, lat).map((at) => Math.floor(at * 2 ** size));

/** Empty bit list for 2^figures × 2^figures cells, with a setter. */
const bits = (figures) => {
  const bytes = new Uint8Array(4 ** figures / 8);
  return { bytes, set: (column, row) => { const n = row * 2 ** figures + column; bytes[n >> 3] |= 1 << (n & 7); } };
};
const memo = (make) => { const made = new Map(); return { made, get: (key) => { if (!made.has(key)) made.set(key, make(key)); return made.get(key); } }; };

/** Writes the world files and a small Philippine map around the towns of small-data.js. */
export function writeSmallWorld(folder, places = all) {
  const write = (path, content) => {
    mkdirSync(dirname(join(folder, path)), { recursive: true });
    writeFileSync(join(folder, path), content);
  };
  const json = (path, content) => write(path, path.endsWith('.gz') ? gzipSync(JSON.stringify(content)) : JSON.stringify(content));

  json('world/zones.json', ZONES);
  const land = bits(11);
  for (let row = 0; row < 2048; row++) for (let column = 0; column < 2048; column++) {
    const [lon, lat] = toEarth((column + 0.5) / 2048, (row + 0.5) / 2048);
    if (!(lon > -50 && lon < -20 && lat > -40 && lat < 50)) land.set(column, row); // everything is land except a part of the Atlantic
  }
  write('world/land.bin.gz', pack({}, land.bytes));

  // Each network is a circle with "4G likely" up to 6 km and "Good signal likely" up to 3 km.
  const value = (level, km) => (level && km < 6 ? (level > 1 && km < 3 ? 220 : 100) : 0);
  const paint = (size, figures, dots) => memo((name) => {
    const [column, row] = placeOf(name);
    const grids = {};
    for (const { near = {}, lat, lon } of places) for (const [id, level] of Object.entries(near)) {
      const [x, y] = toMap(lon, lat).map((at, i) => at * 2 ** size - [column, row][i] * dots);
      if (x < -20 || y < -20 || x > dots + 20 || y > dots + 20) continue;
      const grid = grids[id] ??= new Uint8Array((dots + 4) ** 2);
      for (let v = Math.max(-2, Math.floor(y - 60)); v < Math.min(dots + 2, y + 60); v++) for (let u = Math.max(-2, Math.floor(x - 60)); u < Math.min(dots + 2, x + 60); u++) {
        const at = (v + 2) * (dots + 4) + u + 2;
        grid[at] = Math.max(grid[at], value(level, kmBetween([lon, lat], toEarth((column * dots + u + 0.5) / 2 ** size, (row * dots + v + 0.5) / 2 ** size))));
      }
    }
    return grids;
  });
  const [close, far] = [paint(16, 8, 256), paint(14, 5, 512)];
  const [hasClose, hasNear] = [bits(8), bits(7)];
  const hasFar = NETWORKS.map(() => bits(5));
  const here = memo(() => ({ sets: [], numbers: new Uint16Array(65536) }));
  const near = memo(() => []);
  const fiveg = memo(() => ({}));
  for (const place of places) {
    const { lat, lon, near: networks, here: why } = place;
    const key = squareKey(lat, lon);
    if (networks) {
      close.get(key.slice(0, 8));
      far.get(key.slice(0, 5));
      hasClose.set(...columnRow(lon, lat, 8));
      Object.keys(networks).forEach((id) => hasFar[NETWORKS.findIndex((one) => one.id === id)].set(...columnRow(lon, lat, 5)));
    }
    if (networks || why) {
      const { sets, numbers } = here.get(key.slice(0, 4));
      const set = Object.keys(networks ?? {}).map((id) => NETWORKS.findIndex((one) => one.id === id)).sort((a, b) => a - b);
      const number = set.length ? sets.push(set) : why === 'war' ? 65535 : 65534;
      const [column, row] = placeOf(key.slice(4, 12));
      for (let y = row - 2; y <= row + 2; y++) for (let x = column - 2; x <= column + 2; x++) if (x >= 0 && y >= 0 && x < 256 && y < 256 && (set.length || !numbers[y * 256 + x])) numbers[y * 256 + x] = number;
    }
    // Each town is also in the neighboring files, which always have the nearest town.
    for (const down of [-1, 0, 1]) for (const across of [-1, 0, 1]) {
      const [x, y] = columnRow(lon, lat, 7);
      const [column, row] = [(x + across + 128) % 128, y + down];
      if (row < 0 || row > 127) continue;
      hasNear.set(column, row);
      const name = squareKey(...toEarth((column + 0.5) / 128, (row + 0.5) / 128).reverse(), 7);
      if (!near.get(name).includes(place)) near.get(name).push(place);
    }
    if (place.fiveg) fiveg.get(key.slice(0, 6))[place.id] = place.fiveg;
  }
  const head = { until: '2024-03', networks: NETWORKS, tested: TESTED, leftOut: ['UA', 'SD'], untested: ['RU', 'KP'], here: [...here.made.keys()], fiveg: [...fiveg.made.keys()] };
  write('world/signal/index.bin.gz', pack(head, hasClose.bytes, hasNear.bytes, ...hasFar.map(({ bytes }) => bytes)));
  for (const [name, { sets, numbers }] of here.made) write(`world/signal/here/${name}.bin.gz`, pack({ networks: NETWORKS.map(({ id }) => id), sets }, Uint8Array.from(numbers, (n) => n & 255), Uint8Array.from(numbers, (n) => n >> 8)));
  for (const [name, grids] of close.made) write(`world/signal/16/${name}.bin.gz`, pack({ networks: Object.keys(grids) }, ...Object.values(grids)));
  for (const [name, grids] of far.made) for (const [id, grid] of Object.entries(grids)) write(`world/signal/14/${name}/${id}.bin.gz`, pack({}, grid));
  for (const [name, facts] of fiveg.made) json(`world/5g/${name}.json.gz`, facts);

  // Towns
  const group = (towns) => { const regions = [...new Set(towns.map(({ cc, region }) => `${cc}|${region}`))]; return { regions: regions.map((one) => one.split('|')), of: ({ cc, region }) => regions.indexOf(`${cc}|${region}`) }; };
  for (const [name, towns] of near.made) {
    const { regions, of } = group(towns);
    json(`world/towns/near/${name}.json.gz`, { regions, towns: towns.map((one) => [one.name, of(one), one.lat, one.lon, one.people, one.id, ...one.isPart ? [1] : []]) });
  }
  const large = places.filter(({ people, isPart }) => people >= 3000 && !isPart).map(({ as = {}, cc, people, ...one }) => ({ ...one, country: cc || 'UA', beside: [cc, one.region], others: Object.values(as), people: Math.max(15_000, people) }));
  const names = new Map([...places.map(({ id, as }) => [id, as?.latin ? [['cs', as.latin]] : []]), ...Object.values(COUNTRIES).map(({ id, others }) => [id, others])]);
  const { search, writing } = searchFiles(large, { countries: Object.entries(COUNTRIES).map(([code, { name, id }]) => ({ code, name, id })), regions: new Map(), names });
  json('world/towns/search.json.gz', search);
  for (const [id, file] of Object.entries(writing)) json(`world/towns/writing/${id}.json.gz`, file);

  // Speeds
  for (const set of ['mobile', 'home']) {
    const [byte10, byte12] = [new Uint8Array(4 ** 10), memo(() => new Uint8Array(65536))];
    const files = memo(() => ({ map: new Uint8Array(65536), squares: [] }));
    for (const place of places) {
      const speed = place[set];
      if (!speed) continue;
      const key = squareKey(place.lat, place.lon);
      if (typeof speed === 'string') { // a wide area without data
        const [column, row] = columnRow(place.lon, place.lat, 10);
        for (let y = row - 6; y <= row + 6; y++) for (let x = column - 6; x <= column + 6; x++) byte10[y * 1024 + x] = SPEED_CODES[speed];
        continue;
      }
      const [size, down, up, tests, phones] = speed;
      const byte = 1 + WORLD_STEPS[set].filter((from) => down >= from).length;
      const mark = (bytes, name, byte) => { const [column, row] = placeOf(name); bytes[row * 2 ** name.length + column] = byte; };
      mark(byte10, key.slice(0, 10), byte);
      mark(byte12.get(key.slice(0, 4)), key.slice(4, 12), byte);
      const file = files.get(key.slice(0, 8));
      for (let n = 0; n < 4 ** (16 - size); n++) mark(file.map, key.slice(8, size) + n.toString(4).padStart(16 - size, '0'), n % 3 ? byte : byte + 5);
      file.squares.push({ name: key.slice(8, size), numbers: [down * 100, up * 100, tests, phones] });
    }
    write(`ookla/world/${set}/far.bin.gz`, pack({ months: 'July to September 2026', steps: WORLD_STEPS[set] }, byte10));
    for (const [name, bytes] of byte12.made) write(`ookla/world/${set}/12/${name}.bin.gz`, pack({}, bytes));
    for (const [name, { map, squares }] of files.made) {
      const lists = [15, 14, 13, 12, 11, 10].map((size) => ({ size, bytes: new Uint8Array(4 ** (size - 8)) }));
      const at = ({ name }) => { const [column, row] = placeOf(name); return row * 2 ** name.length + column; };
      for (const one of squares) lists.find(({ size }) => size === one.name.length + 8).bytes[at(one)] = 1;
      const order = squares.toSorted((a, b) => b.name.length - a.name.length || at(a) - at(b));
      const numbers = [0, 1, 2, 3].flatMap((which) => [0, 8, 16].map((shift) => Uint8Array.from(order, (one) => (one.numbers[which] >> shift) & 255)));
      write(`ookla/world/${set}/16/${name}.bin.gz`, pack({}, map, ...lists.map(({ bytes }) => bytes), ...numbers));
    }
    const about = { months: 'July to September 2026', credit: 'Made up for a test.', licence: 'CC BY-NC-SA 4.0', licenceUrl: 'https://creativecommons.org/licenses/by-nc-sa/4.0/', url: 'https://example.org/', squares: [] };
    json(`ookla/${set}/about.json`, about);
    json(`ookla/${set}/far/ph.json`, { squares: Object.fromEntries([[13.01, 123.01, 60], [14.05, 121.05, 12], [7.1, 124.5, 30], [16, 121, 120]].map(([lat, lon, down]) => [squareKey(lat, lon, 12), [down, 10, 30, 50, 20]])), few: [] });
    json(`ookla/${set}/ph/town/0500506000.json`, { town: [64, 10, 30, 900, 90], barangays: { '0500506001': [70, 11, 30, 80, 25] }, near: {} });
  }

  // The Philippines, with larger cells than the real grid.
  const WIDE = 4096;
  const [[left, top], [right, bottom]] = [[116, 21.5], [128, 4]].map(([lon, lat]) => toMap(lon, lat).map((at) => Math.floor(at * WIDE)));
  const [width, height] = [right - left, bottom - top];
  const grid = (make) => gzipSync(Uint8Array.from({ length: width * height }, (_, n) => make(...toEarth((left + (n % width) + 0.5) / WIDE, (top + Math.floor(n / width) + 0.5) / WIDE))));
  json('ph/grid.json', { until: '2024-03', world: WIDE, left, top, width, height, networks: [['dito', 'DITO', 10], ['globe', 'Globe', 100], ['smart', 'Smart', 100]].map(([id, name, cells]) => ({ id, name, cells, before2020: 0.1 })) });
  write('ph/grid/land.bin.gz', grid((lon, lat) => (lon > 118 && lon < 126.6 && lat > 5 && lat < 19 ? 255 : 0)));
  write('ph/grid/dito.bin.gz', grid(() => 0));
  write('ph/grid/globe.bin.gz', grid((lon) => (lon > 120 && lon < 124.4 ? 220 : 0)));
  write('ph/grid/smart.bin.gz', grid((lon) => (lon > 121 && lon < 125 ? 100 : 0)));
  for (const [path, content] of Object.entries(DATA)) json(path, content);
  json('ph/areas.json', { areas: [] });
  json('ph/town/1380600000.json', { code: '1380600000', name: 'City of Manila', province: 'Metro Manila', barangays: [{ code: '1380601001', name: 'Barangay 1', center: [121.05, 14.05] }], shapes: { type: 'FeatureCollection', features: [{ type: 'Feature', id: '1380601001', properties: {}, geometry: { type: 'Polygon', coordinates: [square(121.01, 14.01, 0.08)] } }] } });
  json('ph/5g/facts.json', { tests: { towns: {}, url: 'https://example.org/', licence: 'CC BY 4.0', licenceUrl: 'https://example.org/' }, sources: [], lists: {}, closed: {} });
  const [works, empty] = [{ from: '2025-10', to: '2026-09', credit: 'Made up for a test.', world: WIDE, left, top, width, height }, new Uint8Array(width * height)];
  json('ookla/works/works.json', works);
  write('ookla/works/works.bin.gz', gzipSync(empty));
}

if (process.argv[1] === import.meta.filename) writeSmallWorld(process.argv[2]); // to inspect the files: node test/site/small-world.js <folder>
