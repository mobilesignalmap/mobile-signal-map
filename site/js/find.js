// The search for towns, regions and countries worldwide. It uses one list with names in many languages, and small ones for
// other scripts. All of it runs in the browser, so nothing typed is sent.

import { once, readJson } from './files.js';
import { wordsOf } from './places.js';
import { countryName, everyday } from './towns.js';

// Letters that normalize() doesn't split into a letter and an accent, and how people type them.
const LETTERS = { ß: 'ss', æ: 'ae', œ: 'oe', ø: 'o', ł: 'l', đ: 'd', ð: 'd', þ: 'th', ı: 'i', ħ: 'h', ə: 'e', ŋ: 'n' };
const SHORT = { st: 'saint', mt: 'mount', ft: 'fort' };
/** The words of a name in lower case without accents. */
export const plainWords = (text) => (/[^A-Za-z ]/.test(text) ? wordsOf(text.toLowerCase().replace(/[ßæœøłđðþıħəŋ]/g, (letter) => LETTERS[letter]).replace(/['’‘`ʻʼ]/g, '')) : text.toLowerCase().split(' ').filter(Boolean)).map((word) => SHORT[word] ?? word);
/** The letters of a name without accents and spaces, for "newyork" and "sao paulo". */
export const lettersOf = (text) => plainWords(text).join('');
const LEAST = 4; // minimum number of letters to match a later word or a typo
const BREATH = 10; // ms of work before the page gets a moment for the keyboard
export const PEOPLE = { from: 15_000, step: 1.07 }; // the population of a town is one character, see docs/design.md

/**
 * All names: { of, writing, towns, names: [{ place, as, letters, starts }], around }. A place is a town, { name, cc, region,
 * lat, lon, people }, or a region or country, { name, cc, people, box }, and countries have isCountry.
 * as: the name in another language. starts: where its later words begin.
 * around: country, or country and region -> the words of all their names.
 */
export const worldNames = () => once('names of the world', async () => {
  const { of, writing, unit, countries, regions, towns: texts, lats, lons, people } = await readJson('data/world/towns/search.json.gz');
  const names = [];
  const add = (place, own) => own.forEach((name, i) => {
    const words = plainWords(name);
    let at = 0;
    names.push({ place, as: i || place.isCountry ? name : undefined, letters: words.join(''), starts: words.length > 1 ? words.slice(0, -1).map(({ length }) => (at += length)) : [] });
  });
  const around = new Map();
  const towns = [];
  const count = new Map(); // country -> population
  const all = texts.split('|');
  const boxOf = ([west, south, width, height]) => [west, south, west + width, south + height].map((tenths) => tenths / 10);
  let [lat, lon, since] = [0, 0, performance.now()];
  for (const [cc, text, size, ...box] of regions) {
    if (performance.now() - since > BREATH) {
      await new Promise((resolve) => setTimeout(resolve));
      since = performance.now();
    }
    const own = text.split(';');
    const region = everyday(own[0], cc);
    around.set(`${cc} ${region}`, own.flatMap(plainWords));
    let sum = 0;
    for (const end = towns.length + size; towns.length < end;) {
      const n = towns.length;
      const [name, ...others] = all[n].split(';');
      [lat, lon] = [lat + lats[n], lon + lons[n]];
      const town = { name: everyday(name, cc), cc, region, lat: lat / unit, lon: lon / unit, people: PEOPLE.from * PEOPLE.step ** (people.charCodeAt(n) - 48) };
      towns.push(town);
      add(town, [name, ...others]);
      sum += town.people;
    }
    count.set(cc, (count.get(cc) ?? 0) + sum);
    if (box.length) add({ name: region, cc, people: sum, box: boxOf(box) }, own);
  }
  for (const [cc, text, ...box] of countries) {
    const own = text.split(';');
    around.set(cc, own.flatMap(plainWords));
    if (box.length) add({ name: own[0], cc, people: count.get(cc) ?? 0, box: boxOf(box), isCountry: true }, own);
  }
  return { of, writing, towns, names, around };
});

/** The names in another script: [{ place, as, letters }], as above. Empty if the file doesn't belong to this list. */
const namesIn = (writing) => once(`names in ${writing}`, async () => {
  const [{ of, towns, names }, file] = await Promise.all([worldNames(), readJson(`data/world/towns/writing/${writing}.json.gz`)]);
  if (file.of !== of) return [];
  const countries = new Map(names.filter(({ place }) => place.isCountry).map(({ place }) => [place.cc, place]));
  return [...file.names.map(([n, ...some]) => [towns[n], some]), ...file.countries.map(([cc, ...some]) => [countries.get(cc), some])]
    .flatMap(([place, some]) => (place ? some.map((as) => ({ place, as, letters: signsOf(as) })) : [])); // countries without a box aren't in names, so they have no place here
});

const isWriting = (letter) => (writing) => (writing === 'kana' ? /[\p{Script=Hiragana}\p{Script=Katakana}]/u : new RegExp(`\\p{Script=${writing[0].toUpperCase()}${writing.slice(1)}}`, 'u')).test(letter);
const signsOf = (text) => text.normalize('NFKC').toLowerCase().replace(/[\s\p{P}\u064b-\u0652]/gu, ''); // also removes the small marks above Arabic letters

/**
 * Towns, regions and countries whose name starts with the typed text, most likely first: [{ town, as, rank }], or
 * { area, name, as, rank } for a region or country. Words for the location can follow the name: "san antonio texas".
 * as: the name that matched, if it isn't the main one. rank: how well it matches, see NONE.
 */
export async function findPlaces(typed) {
  const { writing, names, around } = await worldNames();
  const letter = /\p{L}/u.exec(typed)?.[0];
  if (!letter) return [];
  const other = writing.find(isWriting(letter));
  if (other) return inOrder(best(await namesIn(other), startsWith(signsOf(typed))));
  const words = plainWords(typed);
  const letters = words.join('');
  if (letters.length < 2) return [];
  const begins = startsWith(letters);
  // If the first words are a name, the others can be its location. In disputed areas they can be anything.
  const splits = words.slice(1, 6).map((_, i) => [words.slice(0, i + 1).join(''), words.slice(i + 1)]).reverse();
  const isAround = ({ cc, region }, more) => {
    const known = [...around.get(`${cc} ${region}`) ?? [], ...around.get(cc) ?? [], 'of', 'de']; // "united states of america"
    return more.every((word) => known.some((one) => one.startsWith(word)));
  };
  return inOrder(best(names, (name, { place, starts }) => {
    const rank = begins(name);
    if (rank < NONE) return rank;
    for (const [first, more] of splits) if (name.startsWith(first) && (place.cc ? isAround(place, more) : name === first)) return name === first ? 0 : 2;
    return letters.length >= LEAST && starts.some((at) => name.startsWith(letters, at)) ? 2 : NONE;
  }));
}

/** For text without a match: names with one letter changed, added or missing, or with two swapped. */
export async function similarPlaces(typed) {
  const letters = lettersOf(typed);
  if (letters.length < LEAST) return [];
  const { names } = await worldNames();
  const ends = [...letters, ''].map((_, i) => letters.slice(i));
  return inOrder(best(names, (name) => {
    let i = 0;
    while (i < letters.length && name[i] === letters[i]) i++;
    const goesOn = (from, at) => name.startsWith(ends[from] ?? '', at);
    const isSimilar = goesOn(i + 1, i + 1) || goesOn(i, i + 1) || goesOn(i + 1, i) || (letters[i] === name[i + 1] && letters[i + 1] === name[i] && goesOn(i + 2, i + 2));
    return isSimilar ? (Math.abs(name.length - letters.length) < 2 ? 3 : 4) : NONE;
  }));
}

// How well a name matches: 0 is all of it, and 1 its start. 2 is the start followed by its location, or a later word, as in
// "hague". 3 and 4 are the same as 0 and 1 with a typo.
const NONE = 5;
const startsWith = (typed) => (letters) => (letters.startsWith(typed) ? Number(letters.length > typed.length) : NONE);

/** The best name of each place: [{ place, as, rank }]. */
function best(names, fit) {
  const found = new Map();
  for (const one of names) {
    const rank = fit(one.letters, one);
    if (rank < (found.get(one.place)?.rank ?? NONE)) found.set(one.place, { place: one.place, as: one.as, rank });
  }
  return [...found.values()];
}

/**
 * Names typed in full come first, then places with more people. A country comes before towns with its name, and a town
 * before the region around it, as in New York. Buenos Aires isn't part of the province around it, so the box of a region
 * counts too. The start of a name rarely means a region or a country, and a short form such as LA rarely a region, so those
 * rank lower.
 */
function inOrder(found) {
  const weight = ({ place, as, rank }) => {
    if (!place.box) return place.people;
    if (place.isCountry && !rank) return place.people + 1e12;
    const [west, south, east, north] = place.box;
    const isInside = ({ cc, region, lon, lat }) => cc === place.cc && (region === place.name || (lon > west && lon < east && lat > south && lat < north));
    const towns = rank ? [] : found.filter((one) => !one.rank && isInside(one.place)); // regions have no position, so this only finds towns
    return towns.length ? Math.max(...towns.map((one) => one.place.people)) - 1 : place.people / (rank || as ? 10 : 1);
  };
  return found.map((one) => ({ ...one, weight: weight(one) })).sort((a, b) => a.rank - b.rank || b.weight - a.weight)
    .map(({ place, as, rank }) => ({ ...(place.box ? { area: place, name: place.isCountry ? countryName(place.cc) : place.name } : { town: place }), as, rank }));
}
