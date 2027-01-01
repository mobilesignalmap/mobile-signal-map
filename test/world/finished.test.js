// The finished files in data/world/ and data/ookla/world/: they agree with each other and with networks/world.json, and nothing in them that has to stay out.
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, test } from 'node:test';
import { kmBetween } from '../../site/js/places.js';
import { PEOPLE } from '../../site/js/find.js';
import { toEarth } from '../../site/js/projection.js';
import { LIMITS, levelAt } from '../../site/js/strength.js';
import { readJson } from '../../tools/lib/files.js';
import { isInside } from '../../tools/lib/land.js';
import { rowsOf, quote } from '../../tools/lib/duckdb.js';
import { WORLD, placeOf, readPacked, readTile, squareAt, tileName } from '../../tools/lib/tiles.js';
import { readTested, readWorld } from '../../tools/lib/world.js';
import { rowsOfCountries } from '../../tools/world/countries.js';
import { credits } from '../../tools/world/index.js';
import { LEFT_OUT, NOTHING, TOO_FEW, mastsFile } from '../../tools/world/signal.js';
import { noDuckdb } from '../duckdb.js';
import { root } from '../needs.js';

const DATA = join(root, 'data/world');
const SPEEDS = join(root, 'data/ookla/world');
const skip = !existsSync(join(DATA, 'signal/index.bin.gz')) && 'needs data/world/, see "npm run data:world"';

/** Numbers from 0 to 1 that look like chance, the same ones every time (Lehmer's rule). */
function chance(seed) {
  let now = seed;
  return () => (now = (now * 48271) % 2147483647) / 2147483647;
}

const kept = new Map();
const once = (path, read) => kept.get(path) ?? kept.set(path, read(path)).get(path);
const namesIn = (folder) => readdirSync(folder).filter((name) => !name.startsWith('.')).map((name) => name.split('.')[0]).sort();

describe('the finished world', { skip }, () => {
  const { networks } = readWorld();
  const ids = new Set(networks.map(({ id }) => id));
  const index = skip ? null : readTile(join(DATA, 'signal/index.bin.gz'));
  // Somebody has corrected the list, and the data comes later. For a pull request that is fine: .github/workflows/test.yml says so with NEWER_LIST. Before the website goes online it is not.
  const newer = Boolean(process.env.NEWER_LIST) && index?.head.networks.some(({ id }) => !ids.has(id)) && 'networks/world.json is newer than the data, see "npm run data:world"';
  const bit = (from, at) => (index.bytes[from + (at >> 3)] >> (at & 7)) & 1;
  const named = (from, figures) => { const names = []; for (let at = 0; at < 4 ** figures; at++) if (bit(from, at)) names.push(tileName(at % 2 ** figures, Math.floor(at / 2 ** figures), figures)); return names.sort(); };
  const close = skip ? null : new Set(named(0, 8));

  /** The networks around a place: a list, or one of the three numbers. */
  function hereAt(lat, lon) {
    const [column, row] = squareAt(lat, lon, 12);
    const name = tileName(column >> 8, row >> 8, 4);
    if (!index.head.here.includes(name)) return NOTHING;
    const { head, bytes } = once(join(DATA, `signal/here/${name}.bin.gz`), readTile);
    const at = (row & 255) * 256 + (column & 255);
    const number = bytes[at] + 256 * bytes[65536 + at];
    return number > 0 && number < TOO_FEW ? head.sets[number - 1].map((n) => head.networks[n]) : number;
  }

  /** The grids of the networks in a file: Map(id => { grid, frame }). */
  const gridsOf = (name) => once(name, () => {
    if (!close.has(name)) return new Map();
    const { head, bytes } = readTile(join(DATA, `signal/16/${name}.bin.gz`));
    const [column, row] = placeOf(name);
    const frame = { world: WORLD, left: column * 256 - 2, top: row * 256 - 2, width: 260, height: 260 };
    return new Map(head.networks.map((id, n) => [id, { frame, grid: bytes.subarray(n * 67600, (n + 1) * 67600) }]));
  });
  /** Every town outside of the Philippines: { id, name, country, region, really, lat, lon, people }. country and region as the panel says them, and really where it lies. */
  const towns = skip ? [] : namesIn(join(DATA, 'towns/near')).flatMap((file) => {
    const { regions, towns: some } = readPacked(join(DATA, `towns/near/${file}.json.gz`));
    return some.map(([name, n, lat, lon, people, id]) => ({ id, name, country: regions[n][0], region: regions[n][1], really: regions[n][2] ?? regions[n][0], lat, lon, people, file: tileName(...squareAt(lat, lon, 7), 7) })).filter((town) => town.file === file && town.really !== 'PH');
  });
  /** The town that the panel names at a place: the nearest one in its file. */
  const nearestAt = (lat, lon) => {
    const { regions, towns: some } = once(join(DATA, `towns/near/${tileName(...squareAt(lat, lon, 7), 7)}.json.gz`), readPacked);
    const [name, n] = some.reduce((a, b) => (kmBetween([lon, lat], [b[3], b[2]]) < kmBetween([lon, lat], [a[3], a[2]]) ? b : a));
    return { name, country: regions[n][2] ?? regions[n][0] };
  };
  const levelsAt = (lat, lon) => new Map([...gridsOf(tileName(...squareAt(lat, lon, 8), 8))].map(([id, { frame, grid }]) => [id, levelAt(frame, grid, lon, lat)]));

  test('there is a file for every name in the index, and a name for every file', { skip: newer }, () => {
    assert.deepEqual(index.head.networks.map(({ id }) => id), networks.filter(({ id }) => index.head.networks.some((one) => one.id === id)).map(({ id }) => id)); // in the order of the list
    assert.equal(index.bytes.length, 8192 + 2048 + 128 * index.head.networks.length);
    assert.deepEqual([index.head.leftOut, index.head.untested], ['leftOut', 'untested'].map((part) => Object.keys(readJson(root, 'networks/world.json')[part].countries)));
    assert.deepEqual([...close], namesIn(join(DATA, 'signal/16')));
    assert.deepEqual(named(8192, 7), namesIn(join(DATA, 'towns/near')));
    assert.deepEqual(index.head.here, namesIn(join(DATA, 'signal/here')));
    assert.deepEqual(index.head.fiveg, namesIn(join(DATA, '5g')));
    const far = index.head.networks.flatMap(({ id }, n) => named(10240 + 128 * n, 5).map((name) => `${name}/${id}`)).sort();
    assert.deepEqual(far, namesIn(join(DATA, 'signal/14')).flatMap((name) => namesIn(join(DATA, 'signal/14', name)).map((id) => `${name}/${id}`)).sort());
    assert.deepEqual(readPacked(join(DATA, 'towns/search.json.gz')).writing, namesIn(join(DATA, 'towns/writing')));
    for (const set of ['mobile', 'home']) {
      const { bytes } = readTile(join(SPEEDS, set, 'far.bin.gz'));
      const names = [4, 8].map((figures) => new Set([...bytes].flatMap((byte, at) => (byte > 0 && byte < 12 ? [tileName((at % 1024) >> (10 - figures), Math.floor(at / 1024) >> (10 - figures), figures)] : []))));
      assert.deepEqual([12, 16].map((size, i) => [...names[i]].sort().join() === namesIn(join(SPEEDS, set, String(size))).join()), [true, true], set);
    }
  });

  test('no network that is not on the list, in any file', { skip: newer }, () => {
    const said = new Set(index.head.networks.map(({ id }) => id));
    assert.ok([...said].every((id) => ids.has(id)));
    for (const name of index.head.here) for (const id of readTile(join(DATA, `signal/here/${name}.bin.gz`)).head.networks) assert.ok(said.has(id), id);
    for (const name of close) for (const id of readTile(join(DATA, `signal/16/${name}.bin.gz`)).head.networks) assert.ok(said.has(id), id);
  });

  test('5G: the page has a name for every network, or says that no phone told it, and nothing in a country at war', { skip: newer }, () => {
    const named = new Set(index.head.networks.map(({ id }) => id));
    const { leftOut } = readWorld();
    const left = new Set(towns.filter(({ really }) => leftOut.includes(really)).map(({ id }) => String(id)));
    let without = 0;
    for (const name of index.head.fiveg) for (const [town, some] of Object.entries(readPacked(join(DATA, `5g/${name}.json.gz`)))) {
      assert.ok(!left.has(town), town);
      if (some[0][0] === 'unknown') { assert.equal(some.length, 1, town); without++; }
      for (const [id, month] of some) assert.ok((named.has(id) || id === 'unknown') && /^202[5-9]-\d\d$/.test(month), `${id} in ${town}`);
    }
    assert.ok(without > 1000, String(without)); // iPhones never tell it
  });

  test('the buttons, the map and the panel agree in 200 places', { skip: newer }, () => {
    const next = chance(20261231);
    const files = [...close];
    let [networksSeen, colours] = [0, 0];
    for (let i = 0; i < 200; i++) {
      // Half of them anywhere in a file, half where the map has a colour.
      let place;
      do {
        const [column, row] = placeOf(files[Math.floor(next() * files.length)]);
        place = toEarth((column + next()) / 256, (row + next()) / 256).reverse();
      } while (i % 2 && ![...levelsAt(...place).values()].some(Boolean));
      const [x, y] = squareAt(...place, 12);
      const here = hereAt(...place);
      // The colours of the map in this square and the eight around it, read dot by dot as the page draws them.
      const seen = new Set();
      for (let down = -1; down <= 1; down++) for (let across = -1; across <= 1; across++) {
        const [left, top] = [(x + across + 4096) % 4096, y + down];
        for (const [id, { frame, grid }] of gridsOf(tileName(left >> 4, top >> 4, 8))) {
          for (let dot = 0; dot < 256 && !seen.has(id); dot++) {
            const [lon, lat] = toEarth((left * 16 + (dot & 15) + 0.5) / WORLD, (top * 16 + (dot >> 4) + 0.5) / WORLD);
            if (levelAt(frame, grid, lon, lat)) seen.add(id);
          }
        }
      }
      if (here !== LEFT_OUT) assert.deepEqual(Array.isArray(here) ? [...here].sort() : [], [...seen].sort(), place.join());
      if (Array.isArray(here)) assert.deepEqual(here, networks.filter(({ id }) => here.includes(id)).map(({ id }) => id)); // in alphabetical order
      networksSeen += seen.size;
      // What the panel says is on the buttons, and on the map from farther away.
      for (const [id, level] of levelsAt(...place)) {
        if (!level) continue;
        colours++;
        assert.ok(here.includes(id), `${id} at ${place}`);
        const [farX, farY] = squareAt(...place, 14);
        const { bytes } = once(join(DATA, `signal/14/${tileName(farX >> 9, farY >> 9, 5)}/${id}.bin.gz`), readTile);
        const around = [-1, 0, 1].flatMap((down) => [-1, 0, 1].map((across) => bytes[((farY & 511) + 2 + down) * 516 + (farX & 511) + 2 + across]));
        assert.ok(around.some((value) => value >= LIMITS[0]), `${id} at ${place} from farther away`);
      }
    }
    assert.ok(networksSeen > 300 && colours > 150, `${networksSeen} networks, ${colours} colours`); // else we have looked at the sea
  });

  test('beside a mast of a listed network there is an answer', { skip: noDuckdb || (!existsSync(mastsFile) && 'needs build/world/, see "npm run data:world"') }, () => {
    const never = readTested(readWorld())?.never ?? [];
    const masts = rowsOf(`select network, lat, lon from ${quote(mastsFile)} where samples >= 100 and spread < 0.5 order by hash(lat, lon) limit 1000`);
    const said = masts.map(({ network, lat, lon }) => {
      assert.ok(hereAt(lat, lon).includes?.(network), `${network} at ${lat}, ${lon}`);
      return levelsAt(lat, lon).get(network);
    });
    assert.ok(said.every((level) => level >= 1));
    assert.ok(never.length > 0 && said.filter((level) => level === 2).length > 900); // the others are in the countries of never
  });

  const CITIES = { Khartoum: [15.59, 32.53], Kyiv: [50.45, 30.52], Yangon: [16.8, 96.15], 'Tel Aviv': [32.08, 34.78], Ramallah: [31.9, 35.2], Gaza: [31.5, 34.46], Damascus: [33.51, 36.29], Sanaa: [15.35, 44.2], Tripoli: [32.88, 13.18], Mogadishu: [2.04, 45.34],
    Juba: [4.85, 31.6], Kinshasa: [-4.33, 15.31], Goma: [-1.67, 29.22], Bamako: [12.64, -8], Ouagadougou: [12.37, -1.52], Niamey: [13.51, 2.11], 'Port-au-Prince': [18.55, -72.33], Kabul: [34.53, 69.17], Beirut: [33.89, 35.5], Bangui: [4.37, 18.56] };

  test('no network in a country at war', () => {
    for (const [name, place] of Object.entries(CITIES)) {
      const here = hereAt(...place);
      assert.ok(here === LEFT_OUT || ['Kinshasa', 'Goma', 'Bangui'].includes(name), `${name}: ${here}`); // these three lie at a border, and there can be a network on the other side
      assert.ok([...levelsAt(...place).values()].every((level) => level === 0), name);
    }
  });

  /** The dots of the file `name` that lie in rows. */
  function dotsIn(rows, name) {
    const [column, row] = placeOf(name);
    const dots = [];
    for (let y = 0; y < 256; y++) for (let i = 0, all = rows.get(row * 256 + y); all && i < all.length; i += 2) for (let x = Math.max(0, all[i] - column * 256); x <= Math.min(255, all[i + 1] - column * 256); x++) dots.push([x, y]);
    return dots;
  }

  /** Reads every dot of these countries as the map does. most: the highest level that it may have. */
  function checkCountries(countries, most) {
    const rows = rowsOfCountries(towns.map((town) => ({ ...town, country: town.really })), countries);
    let looked = 0;
    for (const name of close) {
      const [column, row] = placeOf(name);
      const dots = dotsIn(rows, name);
      if (!dots.length) continue;
      for (const [id, { frame, grid }] of gridsOf(name)) for (const [x, y] of dots) {
        if (!grid[(y + 2) * 260 + x + 2]) continue;
        const [lon, lat] = toEarth((column * 256 + x + 0.5) / WORLD, (row * 256 + y + 0.5) / WORLD);
        if (levelAt(frame, grid, lon, lat) > most) assert.fail(`${id} at ${lat}, ${lon}, near ${nearestAt(lat, lon).name}`);
      }
      looked++;
    }
    return { rows, looked };
  }

  test('no dot with an answer in any country at war', () => {
    const { rows, looked } = checkCountries(readWorld().leftOut, 0);
    assert.ok(looked > 50); // files at the borders
    assert.ok(isInside(rows, ...squareAt(...CITIES.Khartoum, 16)));
  });

  const NEVER = readTested(readWorld()).never;

  test('"Good signal likely" on the map nowhere where the panel says that we never say it, also at the coast', () => {
    assert.ok(checkCountries(NEVER, 1).looked > 100);
    const coast = { Lagos: 'NG', 'Puerto Plata': 'DO', 'Santa Teresita': 'AR', Luanda: 'AO' };
    for (const [name, country] of Object.entries(coast)) {
      if (!NEVER.includes(country)) continue;
      const { lat, lon } = towns.filter((town) => town.name === name && town.really === country).sort((a, b) => b.people - a.people)[0];
      const levels = [...levelsAt(lat, lon).values()];
      assert.ok(levels.includes(1) && !levels.includes(2), `${name}: ${levels}`);
    }
  });

  test('the panel names the same country as the one that the map has used, in 2,000 places near borders and coasts', () => {
    const really = towns.map((town) => ({ ...town, country: town.really }));
    const some = [...NEVER, ...readWorld().leftOut];
    const rows = rowsOfCountries(really, some);
    const next = chance(7);
    const mine = really.filter(({ country }) => some.includes(country));
    let inside = 0;
    for (let i = 0; i < 2000; i++) {
      const town = mine[Math.floor(next() * mine.length)];
      const [column, row] = squareAt(town.lat + next() - 0.5, town.lon + next() - 0.5, 16);
      const [lon, lat] = toEarth((column + 0.5) / WORLD, (row + 0.5) / WORLD);
      const { name, country } = nearestAt(lat, lon);
      assert.equal(some.includes(country), isInside(rows, column, row), `${lat}, ${lon}: near ${name}`);
      inside += some.includes(country);
    }
    assert.ok(inside > 1000 && inside < 1990, String(inside));
  });

  const farAt = (set, lat, lon) => { const [column, row] = squareAt(lat, lon, 10); return once(join(SPEEDS, set, 'far.bin.gz'), readTile).bytes[row * 1024 + column]; };

  test('Ookla gives out nothing in Moscow and Tehran, and it does in Berlin, Lagos and Beijing', () => {
    for (const set of ['mobile', 'home']) {
      for (const place of [[55.75, 37.62], [35.7, 51.4], [53.9, 27.56], [23.12, -82.38], [44.95, 34.1], [33.51, 36.29], [59.94, 30.31], [68.97, 33.07], [53.02, 158.65]]) assert.equal(farAt(set, ...place), 12, `${set} at ${place}`);
      assert.equal(farAt(set, 39.02, 125.75), 13); // Pyongyang
      for (const place of [[52.52, 13.4], [6.52, 3.37], [39.9, 116.4], [14.6, 121], [50.45, 30.52], [15.6, 32.5]]) assert.ok(farAt(set, ...place) >= 1 && farAt(set, ...place) <= 5, `${set} at ${place}`);
      assert.equal(farAt(set, 30, -40), 0); // the Atlantic
    }
  });

  test('no small square with fewer than 5 phones in a country at war', () => {
    const rows = rowsOfCountries(towns.map((town) => ({ ...town, country: town.really })), readWorld().leftOut);
    let five = 0;
    for (const set of ['mobile', 'home']) for (const name of namesIn(join(SPEEDS, set, '16'))) {
      const [column, row] = placeOf(name);
      if (!Array.from({ length: 256 }, (_, y) => rows.get(row * 256 + y)).some((all) => all?.some((at, i) => i % 2 === 0 && at <= column * 256 + 255 && all[i + 1] >= column * 256))) continue;
      readTile(join(SPEEDS, set, `16/${name}.bin.gz`)).bytes.subarray(0, 65536).forEach((byte, at) => {
        if (!byte || byte > 11 || !isInside(rows, column * 256 + (at & 255), row * 256 + (at >> 8))) return;
        assert.ok(byte <= 5, `${set} ${name} ${at}: ${byte}`);
        five++;
      });
    }
    assert.ok(five > 1000); // the others stay
  });

  test('towns: the list for the search has the capital of the Philippines, and only the name of a town at a disputed place', () => {
    const { countries, regions, of, unit, towns: names, lats, lons, people } = readPacked(join(DATA, 'towns/search.json.gz'));
    const where = regions.flatMap(([country, region, count]) => Array.from({ length: count }, () => ({ country, region: region.split(';')[0] })));
    let [lat, lon] = [0, 0];
    const all = names.split('|').map((line, n) => { [lat, lon] = [lat + lats[n], lon + lons[n]]; return { name: line.split(';')[0], ...where[n], lat: lat / unit, lon: lon / unit, people: PEOPLE.from * PEOPLE.step ** (people.charCodeAt(n) - 48) }; });
    assert.ok([where, lats, lons, people].every(({ length }) => length === all.length) && where.at(-1).country > 'ZA');
    assert.ok(all.length > 30000 && all.every(({ people, lat, lon }) => people >= 15000 && Math.abs(lat) < 85 && Math.abs(lon) <= 180.01));
    assert.ok(countries.length > 200 && [...countries.map(([, , ...box]) => box), ...regions.map(([, , , ...box]) => box)].every((box) => !box.length || (box.length === 4 && box.every(Number.isInteger) && box[2] > 0 && box[3] > 0)));
    const manila = all.filter(({ name }) => name === 'Manila');
    assert.deepEqual(manila.map(({ country }) => country), ['PH']);
    assert.ok(Math.hypot(manila[0].lat - 14.6, manila[0].lon - 120.98) < 0.05);
    const said = (name) => new Set(all.filter((one) => one.name === name && one.people > 18000).map(({ country, region }) => `${country}, ${region}`));
    for (const name of ['Simferopol', 'Luhansk', 'Ariel', 'Jerusalem', 'Gaza', 'Srinagar', 'Laayoune']) assert.deepEqual([...said(name)], [', '], name);
    for (const [name, words] of Object.entries({ Kyiv: 'UA, Kyiv City', Khartoum: 'SD, Khartoum', Taipei: 'TW, ', Pristina: 'XK, ' })) assert.deepEqual([...said(name)], [words]);
    for (const writing of namesIn(join(DATA, 'towns/writing'))) {
      const file = readPacked(join(DATA, `towns/writing/${writing}.json.gz`));
      assert.ok(file.of === of && file.names.every(([n, ...names]) => all[n] && names.length) && file.countries.every(([code]) => /^[A-Z]{2}$/.test(code)), writing);
    }
    const nameOf = (writing, other) => readPacked(join(DATA, `towns/writing/${writing}.json.gz`)).names.filter(([, ...names]) => names.includes(other)).map(([n]) => all[n].name);
    assert.ok(/\|Munich;[^|]*;München;/.test(names) && nameOf('cyrillic', 'Берлин').includes('Berlin') && nameOf('arabic', 'القاهرة').includes('Cairo') && nameOf('hangul', '서울').includes('Seoul'));
  });

  test('no file is too large, and no tap', () => {
    const size = (path) => (existsSync(path) ? statSync(path).size : 0);
    const everything = [DATA, SPEEDS].flatMap((folder) => readdirSync(folder, { recursive: true, withFileTypes: true }).filter((one) => one.isFile()).map((one) => join(one.parentPath, one.name)));
    for (const path of everything) assert.ok(size(path) <= (path.endsWith('search.json.gz') ? 420_000 : 400_000), `${path}: ${size(path)}`);
    for (const name of close) {
      const tap = [`signal/16/${name}.bin.gz`, `signal/here/${name.slice(0, 4)}.bin.gz`, `towns/near/${name.slice(0, 7)}.json.gz`].reduce((sum, file) => sum + size(join(DATA, file)), 0);
      assert.ok(tap <= 150_000, `${name}: ${tap}`);
    }
    assert.ok(size(join(DATA, 'signal/index.bin.gz')) < 20_000);
  });

  test('every folder says whose it is', () => {
    assert.ok(existsSync(join(SPEEDS, 'LICENSE.txt')));
    assert.equal(readFileSync(join(DATA, 'LICENSE.txt'), 'utf8'), credits(), 'the credits in data/world are older than the tool that writes them: run tools/world/index.js');
    // CC BY asks us to say what we changed, and the search has more than the towns of the list.
    for (const change of ['limited to places with at least 1,000 people', 'about 20 others', 'simplified characters']) assert.ok(credits().includes(change), change);
  });
});
