// The world outside of the Philippines: what the map draws there, which networks phones recorded around a place, how fast it was, and what phones showed of 5G.
// It opens when the map gets there, and nobody else loads it. The names of places are in towns.js, and the sentences in there.js.
//
// Nothing here knows the border of a country.

import { color } from './dom.js';
import { once, readJson } from './files.js';
import { kmBetween } from './places.js';
import { toEarth, toMap } from './projection.js';
import { SETS } from './speed.js';
import { squareBox, squareKey, WORLD_STEPS } from './speeds.js';
import { levelAt } from './strength.js';
import { gridOf, STREETS, WorldLayer } from './world-layer.js';
import { inView, keepTile, placeOf, readTile, tileName, tileNow } from './world-tiles.js';

const LAND = 2048; // squares of our land around the world
const AT = 12; // the size of the squares that have a list of networks, about 10 km
const EDGE = 2; // dots that a grid has more on every side
const NEXT_KM = 60; // what is farther away than this says nothing about a place
const AROUND_KM = 20; // the buttons show the networks this far around the middle of the map, or farther: see app.js
const GLOBE_KM = 40075;

// In the files of a set of speeds, the byte of a square is the step of its colour, 1 to 10, or 0 or 11 where too few phones tested. And then there are two more: where
// Ookla gave out many tests at the end of 2025 and none in the newest quarter, and where many people live and it never had one.
const WITHHELD = { 12: 'stopped', 13: 'never' };
// In the lists of networks, a square has the number of its list, or one of these.
const LEFT_OUT = 65535;

const bitOf = (bytes, n) => (bytes[n >> 3] >> (n & 7)) & 1;
/** Whether a list of bits, one for each square with `figures` figures, has the one with this name. */
const listed = (bits, figures) => (name) => { const [column, row] = placeOf(name); return bitOf(bits, row * 2 ** figures + column) === 1; };

const signalFile = (name) => `data/world/signal/16/${name}.bin.gz`;

/** What the map draws comes in levels, from the farthest to the closest: { size, file, width, edge, from, path, exists }. size: the squares or dots, of which
 *  2^size go around the world. file: the figures in the name of a file. width: the squares of a file from side to side. from: the zoom from which on it is
 *  shown. path(name) is where the file lies, and exists(name) says whether there is one. */
function speedLevels(set, far) {
  const folder = `data/ookla/world/${set}`;
  const [four, eight] = [new Set(), new Set()];
  far.bytes.forEach((byte, at) => {
    if (!byte || WITHHELD[byte]) return;
    const name = tileName(at & 1023, at >> 10, 10);
    four.add(name.slice(0, 4));
    eight.add(name.slice(0, 8));
  });
  return [
    { size: 10, file: 0, width: 1024, edge: 0, from: 0, path: () => `${folder}/far.bin.gz`, exists: () => true },
    { size: 12, file: 4, width: 256, edge: 0, from: 4.5, path: (name) => `${folder}/12/${name}.bin.gz`, exists: (name) => four.has(name) },
    { size: 16, file: 8, width: 256, edge: 0, from: 9, path: (name) => `${folder}/16/${name}.bin.gz`, exists: (name) => eight.has(name) },
  ];
}

const readSpeeds = (set) => once(`speeds ${set}`, async () => {
  const far = await keepTile(`data/ookla/world/${set}/far.bin.gz`);
  return { far, levels: speedLevels(set, far) };
});

const readLand = () => once('land', async () => (await readTile('data/world/land.bin.gz')).bytes);

/** Everything about the world, once: see what it gives back at the end. */
export const openWorld = () => once('world', async () => {
  const { head, bytes } = await readTile('data/world/signal/index.bin.gz');
  const { networks, until, tested, leftOut, untested, here, fiveg } = head;
  const signalExists = listed(bytes.subarray(0, 8192), 8);
  const townsExist = listed(bytes.subarray(8192, 10240), 7);
  const levelsOf = new Map(networks.map(({ id }, n) => [id, [
    { size: 14, file: 5, width: 512, edge: EDGE, from: 0, path: (name) => `data/world/signal/14/${name}/${id}.bin.gz`, exists: listed(bytes.subarray(10240 + 128 * n, 10368 + 128 * n), 5) },
    { size: 16, file: 8, width: 256, edge: EDGE, from: 8, path: signalFile, exists: signalExists },
  ]]));
  const order = new Map(networks.map((one, n) => [one.id, { ...one, n }]));

  const layer = new WorldLayer({
    land: [color('land')], signal: [1, 2].map((step) => color(`signal-${step}`)),
    ...Object.fromEntries(SETS.map((set) => [set, [1, 2, 3, 4, 5].map((step) => color(`${set}-${step}`))])),
  });
  let map;
  let shown = null;

  /** Asks for the files that the view needs, the ones in the middle first. Gives a promise for all of them. */
  async function load() {
    if (!layer.map) return; // the map has not been here yet
    if (!layer.land) readLand().then((bytes) => { layer.land = { bytes, width: LAND }; map.triggerRepaint(); }, () => {}); // after the colours, because they are what somebody waits for
    if (!shown) return;
    const level = shown.levels.findLast(({ from }) => map.getZoom() >= from);
    await Promise.all(inView(layer.view(), level.file).filter(({ name }) => level.exists(name) && !tileNow(level.path(name))).map(async ({ name }) => {
      await keepTile(level.path(name));
      map.triggerRepaint();
    }));
  }

  /** The squares with a list of networks around a position, the one in the middle first: [{ number, ids, km }], where number is that of the list (see LEFT_OUT). */
  async function listsAround(lon, lat, km) {
    const [x, y] = toMap(lon, lat);
    const reach = km / (GLOBE_KM * Math.cos((lat * Math.PI) / 180));
    const box = [x - reach, y - reach, x + reach, y + reach];
    const files = new Map(await Promise.all(inView(box, 4).filter(({ name }) => here.includes(name)).map(async ({ name }) => [name, await keepTile(`data/world/signal/here/${name}.bin.gz`)])));
    return inView(box, AT).map(({ name, column, row }) => {
      const file = files.get(name.slice(0, 4));
      const at = (row & 255) * 256 + (column & 255);
      const number = file ? file.bytes[at] + 256 * file.bytes[65536 + at] : 0;
      return { number, ids: file?.head.sets[number - 1]?.map((n) => file.head.networks[n]) ?? [], km: Math.hypot(column + 0.5 - x * 2 ** AT, row + 0.5 - y * 2 ** AT) * (reach ? km / (reach * 2 ** AT) : 0) };
    });
  }

  return {
    until, tested, leftOut, untested, townsExist,

    /** Puts the layer on the map, under the layer `before`. water: a promise that ends when the background map has its own. */
    addTo(to, before, water) {
      to.addLayer(layer, before);
      layer.isBare = true;
      if (to.getLayer('water')) water.then(() => { layer.isBare = false; to.triggerRepaint(); });
      for (const { id, source, minzoom = 0, maxzoom = 24 } of to.getStyle().layers) if (source === 'openmaptiles') to.setLayerZoomRange(id, Math.max(minzoom, STREETS), maxzoom);
      if (map) return; // the graphics chip was gone for a moment, and only the layer is new
      map = to;
      let [last, zoom] = [0, 0];
      map.on('move', () => { // while somebody drags the map. When it goes closer or farther, most files on the way are not worth it
        const now = performance.now();
        if (now - last < 200) return;
        if (Math.abs(map.getZoom() - zoom) < 0.05) load().catch(() => {});
        [last, zoom] = [now, map.getZoom()];
      });
      map.on('moveend', () => load().catch(() => {}));
    },

    /** Asks for what the map of the speeds needs first. */
    prepare: readSpeeds,

    /** What the map shows: { set } of the speeds, { network }, or null for the land alone. Gives a promise for its files. */
    async show(choice) {
      const mine = {};
      shown = mine;
      const now = choice?.set ? { look: 'squares', set: choice.set, levels: (await readSpeeds(choice.set)).levels } : choice?.network ? { look: 'grid', network: choice.network, levels: levelsOf.get(choice.network) } : null;
      if (shown !== mine) return; // the reader has chosen something else in the meantime
      shown = now;
      layer.show(now);
      await load();
    },

    /** Whether a position certainly has no sea around it: our land has one square of about 20 km too many along every coast. */
    async isInland(lon, lat) {
      const land = await readLand().catch(() => null);
      if (!land) return false;
      const [x, y] = toMap(lon, lat).map((at) => Math.floor(at * LAND));
      const all = [-2, -1, 0, 1, 2];
      return all.every((down) => all.every((across) => y + down >= 0 && y + down < LAND && bitOf(land, (y + down) * LAND + ((x + across + LAND) % LAND))));
    },

    /** Whether somebody ran a speed test in the square of about 600 m at a position, as far as the files that are here say it. */
    hasTests(lon, lat, set) {
      const key = squareKey(lat, lon);
      const tile = tileNow(`data/ookla/world/${set}/16/${key.slice(0, 8)}.bin.gz`);
      const [column, row] = placeOf(key.slice(8));
      const byte = tile?.bytes[row * 256 + column];
      return Boolean(byte) && !WITHHELD[byte];
    },

    /** 'stopped' or 'never' where Ookla gives out no tests, as far as the files that are here say it: see WITHHELD. Else null. */
    withheldNow(lon, lat, set) {
      const key = squareKey(lat, lon);
      const [far, close] = ['far', `16/${key.slice(0, 8)}`].map((name) => tileNow(`data/ookla/world/${set}/${name}.bin.gz`));
      const [tile, name, width] = close ? [close, key.slice(8), 256] : [far, key.slice(0, 10), 1024];
      const [column, row] = placeOf(name);
      return WITHHELD[tile?.bytes[row * width + column]] ?? null;
    },

    /** The networks that phones recorded around a position: { networks: [{ id, name, old }] by the alphabet, why }. For the buttons, km says how far around to look. When there is
     *  nothing, as in the middle of a bay, the search goes on from the nearest place with a network, up to `most` km away. Where there is none, why says it: 'war', or
     *  'records' when there are too few of them. */
    async networksAt(lon, lat, km = 0, most = km) {
      const all = await listsAround(lon, lat, most);
      const isWar = all[0].number === LEFT_OUT;
      const first = isWar ? null : all.filter(({ ids }) => ids.length).sort((a, b) => a.km - b.km)[0];
      const found = [...new Set(all.filter((one) => first && one.km <= Math.max(km, first.km + km / 2)).flatMap(({ ids }) => ids))].map((id) => order.get(id)).filter(Boolean).sort((a, b) => a.n - b.n);
      return { networks: found, why: found.length ? null : isWar ? 'war' : 'records' };
    },

    /** The estimate at a position: what networksAt gives, and the level (0 to 2) of each of these networks. farther: when there is none, those around the nearest place that
     *  has some, because the buttons show them too. */
    async signalAt(lon, lat) {
      const name = squareKey(lat, lon, 8);
      const { networks: around, why } = await this.networksAt(lon, lat);
      const tile = around.length && signalExists(name) ? await keepTile(signalFile(name)) : null;
      return { networks: around, why, levels: around.map(({ id }) => levelIn(tile, id, name, lon, lat)), farther: around.length ? [] : (await this.networksAt(lon, lat, AROUND_KM, NEXT_KM)).networks };
    },

    /** The level that the map shows at a position, or null when its file is not here. */
    levelNow(lon, lat, network) {
      const name = squareKey(lat, lon, 8);
      if (!signalExists(name)) return 0;
      const tile = tileNow(signalFile(name));
      return tile && levelIn(tile, network, name, lon, lat);
    },

    /** The speed at a position: { down, up, tests, phones, km, box } of the smallest square around it that is about a kilometre wide or more and has 10 phones, or
     *  else 5. away: how far the nearest such square is, when there is none around the position. Null when there is none within 60 km either, and { withheld } where
     *  Ookla gives out no tests: see withheldNow. */
    async speedAt(lon, lat, set) {
      const { levels: [, , { exists, path }] } = await readSpeeds(set);
      const key = squareKey(lat, lon);
      const own = exists(key.slice(0, 8)) && speedAround(await keepTile(path(key.slice(0, 8))), key);
      if (own) return withArea(own);
      const withheld = this.withheldNow(lon, lat, set);
      if (withheld) return { withheld };
      const [x, y] = toMap(lon, lat);
      const reach = NEXT_KM / (GLOBE_KM * Math.cos((lat * Math.PI) / 180));
      const names = inView([x - reach, y - reach, x + reach, y + reach], 8).map(({ name }) => name).filter(exists);
      const near = await Promise.all(names.map(async (name) => nearestIn(await keepTile(path(name)), name, lon, lat)));
      const best = near.filter(Boolean).sort((a, b) => a.away - b.away)[0];
      return best && best.away <= NEXT_KM ? withArea(best) : null;
    },

    /** Phones that showed 5G in or near a town, by its position and its number at GeoNames: [[id of the network, newest month]], or null. The id is "unknown" when none of them told
     *  its network. */
    async fivegAt({ lon, lat, id }) {
      const file = squareKey(lat, lon, 6);
      return fiveg.includes(file) ? (await readJson(`data/world/5g/${file}.json.gz`))[id] ?? null : null;
    },
    nameOf: (id) => order.get(id)?.name ?? null,
  };
});

/** The level of a network in its file, at a position. */
export function levelIn(tile, network, name, lon, lat) {
  const width = 256 + 2 * EDGE;
  const grid = tile && gridOf(tile, network, width);
  const [column, row] = placeOf(name);
  return grid ? levelAt({ world: 65536, left: column * 256 - EDGE, top: row * 256 - EDGE, width, height: width }, grid, lon, lat) : 0;
}

// The numbers of the speeds: after the map of a file come six lists, for squares of size 15 to 10, that say which of them have numbers. Then come the numbers of
// all these squares, one column after the other, and of each number the low byte of all, the middle one and the high one.

const SIZES = [15, 14, 13, 12, 11, 10];
const FILE = 8; // figures in the name of a file

/** { squares: [{ size, at }], byPlace, read(n) }: the squares with numbers in a file, where each of them is in this list, and its numbers. */
function numbersOf(tile) {
  if (tile.numbers) return tile.numbers;
  const squares = [];
  const byPlace = new Map();
  let from = 65536;
  for (const size of SIZES) {
    const length = 4 ** (size - FILE);
    for (let at = 0; at < length; at++) if (tile.bytes[from + at]) byPlace.set(`${size} ${at}`, squares.push({ size, at }) - 1);
    from += length;
  }
  const column = (which, n) => [0, 1, 2].reduce((sum, byte) => sum + tile.bytes[from + (which * 3 + byte) * squares.length + n] * 256 ** byte, 0);
  return tile.numbers = { squares, byPlace, read: (n) => ({ down: column(0, n) / 100, up: column(1, n) / 100, tests: column(2, n), phones: column(3, n) }) };
}

/** The rule for the speed of a place. key: its name with 16 figures. */
export function speedAround(tile, key) {
  const { byPlace, read } = numbersOf(tile);
  const around = SIZES.map((size) => {
    const [column, row] = placeOf(key.slice(FILE, size));
    const n = byPlace.get(`${size} ${row * 2 ** (size - FILE) + column}`);
    return n === undefined ? null : { ...read(n), name: key.slice(0, size) };
  }).filter(Boolean);
  return around.find(({ phones }) => phones >= 10) ?? around[0] ?? null;
}

/** The square with numbers whose middle is nearest to a position, and among equals the smaller one. */
function nearestIn(tile, name, lon, lat) {
  const { squares, read } = numbersOf(tile);
  const [left, top] = placeOf(name);
  let best = null;
  squares.forEach(({ size, at }, n) => {
    const count = 2 ** (size - FILE);
    const [column, row] = [left * count + (at % count), top * count + Math.floor(at / count)];
    const away = kmBetween([lon, lat], toEarth((column + 0.5) / 2 ** size, (row + 0.5) / 2 ** size));
    if (!best || away < best.away) best = { n, away, name: () => tileName(column, row, size) };
  });
  return best && { ...read(best.n), away: best.away, name: best.name() };
}

/** With the square itself, for the map, and how wide it is. */
export function withArea({ name, ...speed }) {
  const [west, south, east, north] = squareBox(name);
  return { ...speed, name, box: [west, south, east, north], km: (GLOBE_KM / 2 ** name.length) * Math.cos((((south + north) / 2) * Math.PI) / 180) };
}
