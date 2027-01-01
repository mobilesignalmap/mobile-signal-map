// Writes the towns worldwide: data/world/towns/ for "near ..." and the search, and data/world/zones.json with a box for each time zone.
//   node tools/world/towns.js
//
//   near/<7 digits>.json.gz       every town that's the nearest one for some point in the square, so one file is always enough
//   search.json.gz                towns with 15,000 people or more, regions and countries, also with their names in other languages. It's a
//                                 single file, so the search runs on the device and nothing typed is sent
//   writing/<script>.json.gz      names of towns and countries in other scripts, such as Cyrillic
//
// The formats are described in docs/design.md. The data is from GeoNames and includes the Philippines.

import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { once } from 'node:events';
import { readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { toEarth } from '../../site/js/projection.js';
import { PEOPLE, lettersOf, plainWords } from '../../site/js/find.js';
import { writeJson } from '../lib/files.js';
import { isStarted } from '../lib/main.js';
import { around } from '../lib/near.js';
import { root, sourceFile } from '../lib/sources.js';
import { placeOf, sizes, squareAt, tileName, writePacked } from '../lib/tiles.js';
import { namesBeside, readTowns } from './geonames.js';

export const NEAR = 7; // digits in the file names of near/
export const FAR_KM = 100; // maximum distance of the nearest town
const STEPS = 512; // points on each side of a square for which the nearest town is looked up, one every 600 m at the equator
const LARGE = PEOPLE.from; // minimum population for the search
const FAMOUS = 100_000; // and for names in more languages, CITIES instead of TOWNS
const WELL_KNOWN = 4_000_000; // the same for regions such as Bavaria or California, TOWNS instead of REGIONS
// Languages in which the search finds a place, in addition to that of its country. "abbr" has short names such as NYC and TX.
const REGIONS = ['en', 'abbr'];
const TOWNS = [...REGIONS, 'de', 'fr', 'es', 'it', 'pt', 'nl', 'pl'];
const CITIES = [...TOWNS, 'sv', 'da', 'nb', 'no', 'fi', 'cs', 'hu', 'ro', 'hr', 'tr', 'id', 'vi', 'ca'];
const COUNTRIES = [...CITIES, 'fil', 'tl'];
const ALSO = { CN: ['中國'], GB: ['Great Britain', 'Großbritannien'], KR: ['Korea'] }; // common country names that GeoNames doesn't have, or doesn't mark as usual
export const UNIT = 200; // 1/200 degree is about 550 m
const OTHER = { hiragana: 'kana', katakana: 'kana' };
const WRITINGS = ['Arabic', 'Armenian', 'Bengali', 'Cyrillic', 'Devanagari', 'Ethiopic', 'Georgian', 'Greek', 'Gujarati', 'Gurmukhi', 'Han', 'Hangul', 'Hebrew', 'Hiragana', 'Kannada', 'Katakana', 'Khmer', 'Lao',
  'Malayalam', 'Mongolian', 'Myanmar', 'Oriya', 'Sinhala', 'Tamil', 'Telugu', 'Thaana', 'Thai', 'Tibetan'].map((name) => [OTHER[name.toLowerCase()] ?? name.toLowerCase(), new RegExp(`\\p{Script=${name}}`, 'u')]);
const LATIN = /^[\p{Script=Latin}\p{M}0-9 .,'’()-]+$/u;
const HAN = /^\p{Script=Han}+$/u;

const SMALLEST = 0.4; // minimum size of a country or region on the map, in degrees

const inOrder = (a, b) => (a < b ? -1 : a > b ? 1 : 0);

/** The country and region shown next to a town. If the country isn't shown, it's the third value, which is only used for the accuracy per
 *  country and never displayed. */
const whereIs = ({ country, beside }) => (beside[0] ? beside : ['', '', country]);

/** Numbers distinct values in the order in which they first appear. */
function numbered() {
  const numbers = new Map();
  return { list: () => [...numbers.keys()].map((key) => JSON.parse(key)), of: (value) => { const key = JSON.stringify(value); return numbers.get(key) ?? numbers.set(key, numbers.size).get(key); } };
}

/** The contents of near/: { file name: [towns] }, with the towns inside the square and those that are the nearest for some point in it. If a
 *  town outside is the nearest one for a point inside, it's also the nearest for every point on the line between them. So it's enough to
 *  check the edge of the square. */
export function nearTowns(towns, figures = NEAR, steps = STEPS) {
  const files = new Map(); // name -> set of indexes into towns
  const add = (name, n) => (files.get(name) ?? files.set(name, new Set()).get(name)).add(n);
  towns.forEach(({ lat, lon }, n) => add(tileName(...squareAt(lat, lon, figures), figures), n));
  // Near the 180th meridian, towns on the other side count too.
  const points = towns.flatMap(({ lat, lon }, n) => [{ lat, lon, n }, ...(lon > 175 ? [{ lat, lon: lon - 360, n }] : []), ...(lon < -175 ? [{ lat, lon: lon + 360, n }] : [])]);
  const count = 2 ** figures;
  // Only squares that can have a town within FAR_KM, which are those with towns and the ones around them.
  const squares = new Set([...files.keys()].flatMap((name) => {
    const [column, row] = placeOf(name);
    const reach = Math.ceil(FAR_KM / (40075 / count) * Math.cosh(Math.PI * (1 - (2 * (row + 0.5)) / count)));
    const near = [];
    for (let y = Math.max(0, row - reach); y <= Math.min(count - 1, row + reach); y++) for (let x = column - reach; x <= column + reach; x++) near.push(tileName((x + count) % count, y, figures));
    return near;
  }));
  const find = nearest(points, FAR_KM);
  for (const name of squares) {
    const [column, row] = placeOf(name);
    for (let i = 0; i <= steps; i++) for (const [x, y] of [[i / steps, 0], [i / steps, 1], [0, i / steps], [1, i / steps]]) {
      const [lon, lat] = toEarth((column + x) / count, (row + y) / count);
      const n = find(lat, lon);
      if (n !== null) add(name, n);
    }
  }
  return Object.fromEntries([...files].sort(([a], [b]) => inOrder(a, b)).map(([name, some]) => [name, [...some].sort((a, b) => a - b).map((n) => towns[n])]));
}

/** Returns (lat, lon) => n of the nearest point, or null if there's none within `km`. Tries smaller distances first. */
function nearest(points, km) {
  const circles = [5, 25, km].map((reach) => around(points, reach));
  return (lat, lon) => {
    for (const find of circles) {
      const near = find(lat, lon);
      if (near.length) return near.reduce((a, b) => (b.km < a.km ? b : a)).n;
    }
    return null;
  };
}

export function nearFile(towns) {
  const regions = numbered();
  const rows = towns.map((town) => [town.name, regions.of(whereIs(town)), town.lat, town.lon, town.people, town.id, ...(town.part ? [1] : [])]);
  return { regions: regions.list(), towns: rows };
}

/** Drops names that contain a shorter one, such as "Province of Trento" with Trento, or "中国台湾省" with 台湾. The short name is enough to find
 *  a region or a country, and doesn't take a side. */
function shortest(names) {
  const words = names.map((name) => (HAN.test(name) ? name : ` ${(LATIN.test(name) ? plainWords(name) : name.split(/[^\p{L}\p{M}]+/u)).join(' ')} `));
  return names.filter((_, i) => !i || !words.some((one, n) => one !== words[i] && words[i].includes(one) && (n < i || one.length < words[i].length)));
}

/** The names of a country: the usual one in each language if GeoNames marks it, and all names in English. The others are long or take sides,
 *  see Taiwan. */
const usual = (all) => all.filter(([language, name, isUsual]) => !name.includes(', ') && (isUsual || language === 'en' || !all.some(([one, , is]) => is && one === language)));

/** All names of a place in Latin script, starting with its own: ["Vienna", "Wien", "Vienne"]. Names with the same plain letters are only listed
 *  once. The language of the country comes first, so it's "København" and not "Köbenhavn". */
function allNames({ name, country }, others = [], languages) {
  const own = new Intl.Locale(`und-${country}`).maximize().language;
  const some = new Map([[lettersOf(name), name]]);
  for (const language of [own, ...languages]) for (const [one, other] of others) {
    if (one === language && LATIN.test(other) && lettersOf(other).length > 1 && !some.has(lettersOf(other))) some.set(lettersOf(other), other);
  }
  return [...some.values()];
}

/** Returns a function that converts Chinese names to simplified characters: 紐約 becomes 纽约. Many towns in GeoNames only have traditional
 *  ones. The conversion is derived from towns with both, such as 倫敦 and 伦敦. lists: the names of each town. The function returns null if
 *  a character is unknown. */
export function simpleSigns(lists) {
  const table = new TextDecoder('gb18030');
  const simple = new Set(); // this range is GB 2312, China's first character set, which only has simplified characters
  for (let a = 0xb0; a < 0xf8; a++) for (let b = 0xa1; b < 0xff; b++) simple.add(table.decode(Uint8Array.of(a, b)));
  const isSimple = (signs) => signs.every((sign) => simple.has(sign));
  const pairs = {}; // "紐纽" -> count
  for (const list of lists) {
    const all = list.filter((name) => HAN.test(name)).map((name) => [...name]);
    for (const older of all.filter((one) => !isSimple(one))) for (const name of all) {
      if (!isSimple(name) || name.length !== older.length || !older.every((sign, i) => sign === name[i] || !simple.has(sign))) continue;
      older.forEach((sign, i) => { if (sign !== name[i]) pairs[sign + name[i]] = (pairs[sign + name[i]] ?? 0) + 1; });
    }
  }
  const known = new Map(Object.entries(pairs).sort((a, b) => a[1] - b[1]).map(([pair]) => [...pair])); // the last pair wins, which is the most common
  return (name) => { const signs = [...name].map((sign) => (simple.has(sign) ? sign : known.get(sign))); return signs.includes(undefined) ? null : signs.join(''); };
}

/** The search files for all large towns, their regions and all countries: { search, writing: { cyrillic: ... } }. countries: [{ code, name,
 *  id }]. regions: Map("DE Bavaria" => GeoNames ID). names: Map(GeoNames ID => [[language, name, whether it's the usual one]]). */
export function searchFiles(towns, { countries: every, regions, names }) {
  const large = [...Map.groupBy(towns.filter(({ people }) => people >= LARGE), ({ beside }) => JSON.stringify(beside))].sort(([a], [b]) => inOrder(a, b))
    .map(([where, some]) => [...JSON.parse(where), some.sort((a, b) => a.lat - b.lat || a.lon - b.lon || a.id - b.id)]);
  const all = large.flatMap(([, , some]) => some);
  const steps = (values) => values.map((value) => Math.round(value * UNIT)).map((value, i, all) => (i ? value - all[i - 1] : value));
  const [byCountry, byRegion] = [({ country }) => country, ({ beside }) => beside.join(' ')].map((key) => Map.groupBy(towns, key));
  const countries = every.filter(({ code }) => byCountry.has(code)).map((one) => ({ ...one, country: one.code, others: usual(names.get(one.id)) }));
  const count = (some) => some.reduce((sum, { people, part }) => sum + (part ? 0 : people), 0);
  /** A country or region as [country, names, ...more, box]. The box is left out if most of the people live in the town with the same name, such
   *  as Berlin or Singapore. The town is enough then, because it has a panel. */
  const area = ({ name, country, others, code }, some, languages, ...more) => {
    const isTown = some.some((town) => !town.part && town.people * 2 > count(some) && lettersOf(name).includes(lettersOf(town.name)));
    const [west, south, east, north] = boxAround(some, SMALLEST).map((value) => Math.round(value * 10));
    return [country, [...shortest(allNames({ name, country }, others, languages)), ...(ALSO[code] ?? []).filter((one) => LATIN.test(one))].join(';'), ...more, ...(isTown ? [] : [west, south, east - west, north - south])];
  };
  const search = {
    unit: UNIT,
    countries: countries.map((one) => area(one, byCountry.get(one.code), COUNTRIES)),
    regions: large.map(([country, name, some]) => {
      if (!name) return [country, '', some.length];
      const [key, all] = [`${country} ${name}`, byRegion.get(`${country} ${name}`)];
      return area({ name, country, others: names.get(regions.get(key)) }, all, count(all) < WELL_KNOWN ? REGIONS : TOWNS, some.length);
    }),
    // Longer names are only kept if they start with the short one: people type "Palma de Mallorca", but not "Ciudad de Panamá" or "York (England)".
    towns: all.map((town) => allNames(town, names.get(town.id), town.people < FAMOUS ? TOWNS : CITIES).filter((name, i) => !i || !(name.includes('(') || lettersOf(name).includes(lettersOf(town.name), 1))).join(';')).join('|'),
    lats: steps(all.map(({ lat }) => lat)), lons: steps(all.map(({ lon }) => lon)),
    people: all.map(({ people }) => String.fromCharCode(48 + Math.round(Math.log(people / LARGE) / Math.log(PEOPLE.step)))).join(''),
  };
  const of = createHash('sha256').update(JSON.stringify(search)).digest('hex').slice(0, 6);

  const writing = {}; // script -> { of, names: [[index of the town, names...]], countries: [[code, names...]] }
  const simpler = simpleSigns(all.map(({ others }) => others));
  const add = (list, key, others) => {
    const more = others.filter((one) => HAN.test(one)).map(simpler).filter(Boolean);
    for (const [id, letters] of WRITINGS) {
      const same = [...new Set([...others, ...more])].filter((other) => letters.test(other));
      const some = list === 'countries' ? shortest(same) : same;
      if (some.length) ((writing[id] ??= { of, names: [], countries: [] })[list]).push([key, ...some]);
    }
  };
  all.forEach(({ others }, n) => add('names', n, others));
  for (const { code, others } of countries) add('countries', code, [...others.map(([, name]) => name), ...ALSO[code] ?? []]);
  return { search: { of, writing: Object.keys(writing).sort(), ...search }, writing };
}

/** A box around most of the people in some towns: [west, south, east, north]. East can be over 180. least: minimum size in degrees. */
function boxAround(towns, least) {
  const AIR = 0.12; // margin on each side, as a share of the size
  /** The coordinate that has this share of the people to its west or south. */
  const middle = (list, share) => {
    let left = list.reduce((sum, [, people]) => sum + people, 0) * share;
    return (list.find(([, people]) => (left -= people) <= 0) ?? list.at(-1))[0];
  };
  const home = towns.reduce((a, b) => (b.people > a.people ? b : a)).lon;
  const side = (lon) => home + ((lon - home + 540) % 360) - 180; // keeps Fiji from reaching around the world
  const range = (get) => {
    const list = towns.map((town) => [get(town), town.people || 500]).sort((a, b) => a[0] - b[0]);
    const [from, to] = [middle(list, 0.02), middle(list, 0.98)];
    const more = Math.max((to - from) * AIR, (least - (to - from)) / 2);
    return [from - more, to + more];
  };
  const [[west, east], [south, north]] = [range(({ lon }) => side(lon)), range(({ lat }) => lat)];
  return [west, south, east, north].map((value) => Number(value.toFixed(1)));
}

/** A box for each time zone: { "Europe/Berlin": [west, south, east, north] }. */
export function zoneBoxes(towns) {
  const boxes = {};
  for (const [zone, some] of [...Map.groupBy(towns, (town) => town.zone)].filter(([zone]) => zone).sort(([a], [b]) => inOrder(a, b))) boxes[zone] = boxAround(some, 1.2);
  // Browsers use older names for some zones ("Asia/Calcutta"). Names that Node resolves to the same zone get the same box.
  const now = (timeZone) => { try { return new Intl.DateTimeFormat('en', { timeZone }).resolvedOptions().timeZone; } catch { return null; } };
  const twins = Map.groupBy(Object.keys(boxes), now);
  for (const zone of [...Intl.supportedValuesOf('timeZone'), ...twins.keys()]) if (zone && !boxes[zone] && twins.has(now(zone))) boxes[zone] = boxes[twins.get(now(zone))[0]];
  return boxes;
}

/** Reads the countries and regions of GeoNames, and the names of these and of all large towns in many languages, for searchFiles. The names
 *  table has 16 million lines. */
async function readNames(towns) {
  const rows = async (id) => readFileSync(await sourceFile(id), 'utf8').split('\n').filter((line) => line && !line.startsWith('#')).map((line) => line.split('\t'));
  const countries = (await rows('country-names')).map((row) => ({ code: row[0], name: row[4], id: Number(row[16]) }));
  const regions = new Map((await rows('regions')).map(([code, name, , id]) => [`${code.split('.')[0]} ${name}`, Number(id)]));
  const names = new Map([...countries.map(({ id }) => id), ...regions.values(), ...towns.filter(({ people }) => people >= LARGE).map(({ id }) => id)].map((id) => [id, []]));
  const zip = await sourceFile('town-names');
  const unzip = spawn('unzip', ['-p', zip, 'alternateNamesV2.txt'], { stdio: ['ignore', 'pipe', 'inherit'] });
  const end = once(unzip, 'close');
  for await (const line of createInterface({ input: unzip.stdout })) {
    const [, id, language, name, isUsual, , isColloquial] = line.split('\t', 7);
    if (!isColloquial || name.split(' ').length < 3) names.get(Number(id))?.push([language, name, isUsual]); // colloquial names need fewer than three words: "America", but not "Venice of the Philippines"
  }
  if ((await end)[0] !== 0) throw new Error(`Failed to unpack ${zip}. Check that unzip is installed.`);
  return { countries, regions, names };
}

if (isStarted(import.meta.url)) {
  const besideOf = await namesBeside();
  const towns = (await readTowns()).map((town) => ({ ...town, beside: besideOf(town) }));
  const out = join(root, 'data/world/towns');
  rmSync(out, { recursive: true, force: true });
  const near = Object.entries(nearTowns(towns)).map(([name, some]) => writePacked(join(out, `near/${name}.json.gz`), nearFile(some)));
  const { search, writing } = searchFiles(towns, await readNames(towns));
  const list = writePacked(join(out, 'search.json.gz'), search);
  const names = Object.entries(writing).map(([id, one]) => writePacked(join(out, `writing/${id}.json.gz`), one));
  const boxes = zoneBoxes(towns);
  writeJson(join(root, 'data/world/zones.json'), boxes);
  console.log(`towns: ${towns.length}, ${towns.filter(({ beside: [country] }) => !country).length} without a country. By location: ${sizes(near)}`);
  console.log(`search: ${list} bytes. Names in other scripts: ${sizes(names)}. Bounding boxes for ${Object.keys(boxes).length} time zones`);
}
