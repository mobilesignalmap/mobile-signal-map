// The map outside the Philippines: what it draws, which networks were recorded around a place, its speeds, and where 5G was
// detected. Only loaded when the map gets there. Place names are in towns.js, and the text in there.js.
//
// Nothing in here uses the borders of countries.

import { color } from './dom.js';
import { once, readJson } from './files.js';
import { kmBetween } from './places.js';
import { toEarth, toMap } from './projection.js';
import { SETS } from './speed.js';
import { squareBox, squareKey, WORLD_STEPS } from './speeds.js';
import { levelAt } from './strength.js';
import { gridOf, STREETS, WorldLayer } from './world-layer.js';
import { inView, keepTile, placeOf, readTile, tileName, tileNow } from './world-tiles.js';

const LAND = 2048; // width of the land grid
const AT = 12; // zoom of the tiles that have a list of networks, about 10 km wide
const EDGE = 2; // extra cells on each side of a grid
const NEXT_KM = 60; // anything farther away than this isn't used for a place
const AROUND_KM = 20; // the buttons show the networks within this distance of the center of the map, or more, see app.js
const GLOBE_KM = 40075;

// In the speed files, a square has its color step, 1 to 10, or 0 or 11 if it has too few devices. The two values below are
// for areas where Ookla published many tests at the end of 2025 and none in the newest quarter, and for populated areas
// where it never had any.
const WITHHELD = { 12: 'stopped', 13: 'never' };
// In the lists of networks, a tile has the number of its list, or this value in a leftOut country. Other values are in
// docs/design.md.
const LEFT_OUT = 65535;

const bitOf = (bytes, n) => (bytes[n >> 3] >> (n & 7)) & 1;
/** Reads a list with one bit for each tile of this many digits. Returns a function that looks up a tile name. */
const listed = (bits, figures) => (name) => { const [column, row] = placeOf(name); return bitOf(bits, row * 2 ** figures + column) === 1; };

const signalFile = (name) => `data/world/signal/16/${name}.bin.gz`;

/**
 * The map is drawn in levels, from coarse to fine: { size, file, width, edge, from, path, exists }.
 * size: zoom of the squares or cells, 2^size of them go around the world. file: digits in the file names. width: squares
 * along one side of a file. from: the first zoom that uses it. path(name): where the file is. exists(name): whether there is one.
 */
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

/** Opens the data of the world once. What it returns is at the end. */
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

  /** Loads the files for the current view, center first. Resolves when all of them are there. */
  async function load() {
    if (!layer.map) return; // not on the map yet
    if (!layer.land) readLand().then((bytes) => { layer.land = { bytes, width: LAND }; map.triggerRepaint(); }, () => {}); // after the colors, because visitors are waiting for those
    if (!shown) return;
    const level = shown.levels.findLast(({ from }) => map.getZoom() >= from);
    await Promise.all(inView(layer.view(), level.file).filter(({ name }) => level.exists(name) && !tileNow(level.path(name))).map(async ({ name }) => {
      await keepTile(level.path(name));
      map.triggerRepaint();
    }));
  }

  /**
   * The tiles with a list of networks around a position, center first: [{ number, ids, km }]. number: the number of the
   * list (see LEFT_OUT).
   */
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

    /** Adds the layer to the map, below the layer `before`. water: resolves once the basemap has drawn its water. */
    addTo(to, before, water) {
      to.addLayer(layer, before);
      layer.isBare = true;
      if (to.getLayer('water')) water.then(() => { layer.isBare = false; to.triggerRepaint(); });
      for (const { id, source, minzoom = 0, maxzoom = 24 } of to.getStyle().layers) if (source === 'openmaptiles') to.setLayerZoomRange(id, Math.max(minzoom, STREETS), maxzoom);
      if (map) return; // after a lost WebGL context, only the layer is new
      map = to;
      let [last, zoom] = [0, 0];
      map.on('move', () => { // while the map is dragged. While zooming, most of the files in between aren't worth loading
        const now = performance.now();
        if (now - last < 200) return;
        if (Math.abs(map.getZoom() - zoom) < 0.05) load().catch(() => {});
        [last, zoom] = [now, map.getZoom()];
      });
      map.on('moveend', () => load().catch(() => {}));
    },

    /** Loads what the speed map needs first. */
    prepare: readSpeeds,

    /** What the map shows: { set } for speeds, { network }, or null for only the land. Resolves when its files have loaded. */
    async show(choice) {
      const mine = {};
      shown = mine;
      const now = choice?.set ? { look: 'squares', set: choice.set, levels: (await readSpeeds(choice.set)).levels } : choice?.network ? { look: 'grid', network: choice.network, levels: levelsOf.get(choice.network) } : null;
      if (shown !== mine) return; // something else was selected in the meantime
      shown = now;
      layer.show(now);
      await load();
    },

    /** Whether a position certainly has no sea around it. The land grid has an extra square of about 20 km along every coast. */
    async isInland(lon, lat) {
      const land = await readLand().catch(() => null);
      if (!land) return false;
      const [x, y] = toMap(lon, lat).map((at) => Math.floor(at * LAND));
      const all = [-2, -1, 0, 1, 2];
      return all.every((down) => all.every((across) => y + down >= 0 && y + down < LAND && bitOf(land, (y + down) * LAND + ((x + across + LAND) % LAND))));
    },

    /** Whether there are speed tests in the square of about 600 m at a position, going by the files that are loaded. */
    hasTests(lon, lat, set) {
      const key = squareKey(lat, lon);
      const tile = tileNow(`data/ookla/world/${set}/16/${key.slice(0, 8)}.bin.gz`);
      const [column, row] = placeOf(key.slice(8));
      const byte = tile?.bytes[row * 256 + column];
      return Boolean(byte) && !WITHHELD[byte];
    },

    /**
     * 'stopped' or 'never' if Ookla doesn't publish tests here (see WITHHELD), going by the files that are loaded.
     * Otherwise null.
     */
    withheldNow(lon, lat, set) {
      const key = squareKey(lat, lon);
      const [far, close] = ['far', `16/${key.slice(0, 8)}`].map((name) => tileNow(`data/ookla/world/${set}/${name}.bin.gz`));
      const [tile, name, width] = close ? [close, key.slice(8), 256] : [far, key.slice(0, 10), 1024];
      const [column, row] = placeOf(name);
      return WITHHELD[tile?.bytes[row * width + column]] ?? null;
    },

    /**
     * The networks recorded around a position: { networks: [{ id, name, old }] in alphabetical order, why }. km: how far
     * around to look, for the buttons. If nothing is there, as in the middle of a bay, the search continues from the
     * nearest place with a network, up to `most` km away. why: the reason if there are none, 'war', or 'records' if there's
     * too little data.
     */
    async networksAt(lon, lat, km = 0, most = km) {
      const all = await listsAround(lon, lat, most);
      const isWar = all[0].number === LEFT_OUT;
      const first = isWar ? null : all.filter(({ ids }) => ids.length).sort((a, b) => a.km - b.km)[0];
      const found = [...new Set(all.filter((one) => first && one.km <= Math.max(km, first.km + km / 2)).flatMap(({ ids }) => ids))].map((id) => order.get(id)).filter(Boolean).sort((a, b) => a.n - b.n);
      return { networks: found, why: found.length ? null : isWar ? 'war' : 'records' };
    },

    /**
     * The estimate at a position: the result of networksAt, and the level (0 to 2) of each of these networks. farther: if
     * there are none, those around the nearest place that has some, because they're on the buttons too.
     */
    async signalAt(lon, lat) {
      const name = squareKey(lat, lon, 8);
      const { networks: around, why } = await this.networksAt(lon, lat);
      const tile = around.length && signalExists(name) ? await keepTile(signalFile(name)) : null;
      return { networks: around, why, levels: around.map(({ id }) => levelIn(tile, id, name, lon, lat)), farther: around.length ? [] : (await this.networksAt(lon, lat, AROUND_KM, NEXT_KM)).networks };
    },

    /** The level that the map shows at a position, or null if its file isn't loaded. */
    levelNow(lon, lat, network) {
      const name = squareKey(lat, lon, 8);
      if (!signalExists(name)) return 0;
      const tile = tileNow(signalFile(name));
      return tile && levelIn(tile, network, name, lon, lat);
    },

    /**
     * The speed at a position: { down, up, tests, phones, km, box } of the smallest square around it that's about a
     * kilometer wide or more and has 10 devices, or else 5. away: the distance of the nearest such square, if there's none
     * around the position. Null if there's none within 60 km either, and { withheld } if Ookla doesn't publish tests here
     * (see withheldNow).
     */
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

    /**
     * 5G detected in or near a town, by its position and GeoNames ID: [[network ID, newest month]], or null. The ID is
     * "unknown" if no phone reported its network.
     */
    async fivegAt({ lon, lat, id }) {
      const file = squareKey(lat, lon, 6);
      return fiveg.includes(file) ? (await readJson(`data/world/5g/${file}.json.gz`))[id] ?? null : null;
    },
    nameOf: (id) => order.get(id)?.name ?? null,
  };
});

/** The level of a network at a position, from its file. */
export function levelIn(tile, network, name, lon, lat) {
  const width = 256 + 2 * EDGE;
  const grid = tile && gridOf(tile, network, width);
  const [column, row] = placeOf(name);
  return grid ? levelAt({ world: 65536, left: column * 256 - EDGE, top: row * 256 - EDGE, width, height: width }, grid, lon, lat) : 0;
}

// The speeds: after the map, a file has six lists, for squares of zoom 15 to 10, that mark which of them have numbers. Then
// come the numbers of all these squares, one column after another. Each column has all low bytes first, then the middle
// ones, then the high ones.

const SIZES = [15, 14, 13, 12, 11, 10];
const FILE = 8; // digits in the file names

/**
 * { squares: [{ size, at }], byPlace, read(n) }: the squares with numbers in a file, their index in this list by
 * position, and a function that reads the numbers.
 */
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

/**
 * Picks the speed of a place: the smallest square with 10 devices, or else the smallest one with numbers. key: quadkey
 * with 16 digits.
 */
export function speedAround(tile, key) {
  const { byPlace, read } = numbersOf(tile);
  const around = SIZES.map((size) => {
    const [column, row] = placeOf(key.slice(FILE, size));
    const n = byPlace.get(`${size} ${row * 2 ** (size - FILE) + column}`);
    return n === undefined ? null : { ...read(n), name: key.slice(0, size) };
  }).filter(Boolean);
  return around.find(({ phones }) => phones >= 10) ?? around[0] ?? null;
}

/** The square with numbers whose center is nearest to a position. If two are equally near, the smaller one. */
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

/** Adds the box of the square, for the map, and its width in km. */
export function withArea({ name, ...speed }) {
  const [west, south, east, north] = squareBox(name);
  return { ...speed, name, box: [west, south, east, north], km: (GLOBE_KM / 2 ** name.length) * Math.cos((((south + north) / 2) * Math.PI) / 180) };
}
