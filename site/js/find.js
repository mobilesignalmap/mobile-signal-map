// The search among the towns of the world, their regions and all countries. The phone has one list with their names in many languages, and small ones for other writing. So nobody
// hears what somebody types.

import { once, readJson } from './files.js';
import { wordsOf } from './places.js';
import { countryName, everyday } from './towns.js';

// Letters that are no letter with a mark, so taking the marks away does not help. People type them like this.
const LETTERS = { ß: 'ss', æ: 'ae', œ: 'oe', ø: 'o', ł: 'l', đ: 'd', ð: 'd', þ: 'th', ı: 'i', ħ: 'h', ə: 'e', ŋ: 'n' };
const SHORT = { st: 'saint', mt: 'mount', ft: 'fort' };
/** The words of a name in small letters without marks. */
export const plainWords = (text) => (/[^A-Za-z ]/.test(text) ? wordsOf(text.toLowerCase().replace(/[ßæœøłđðþıħəŋ]/g, (letter) => LETTERS[letter]).replace(/['’‘`ʻʼ]/g, '')) : text.toLowerCase().split(' ').filter(Boolean)).map((word) => SHORT[word] ?? word);
/** The letters of a name without marks and spaces: people type "newyork" and "sao paulo". */
export const lettersOf = (text) => plainWords(text).join('');
const LEAST = 4; // letters before we guess what somebody meant
const BREATH = 10; // milliseconds of work, before the phone gets a moment for the keyboard
export const PEOPLE = { from: 15_000, step: 1.07 }; // one sign for each town says how many live there: see docs/design.md

/** Everything that has a name: { of, writing, towns, names: [{ place, as, letters, starts }], around }. A place is a town, { name, cc, region, lat, lon, people }, or a region or a country,
 *  { name, cc, people, box }, where a country has isCountry. as: its name in another language. starts: where its other words begin. around: country, or country and region => the words
 *  of all their names. */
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
  const count = new Map(); // country -> its people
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

/** The names in another writing: [{ place, as, letters }] as above. Empty when the file does not fit to the list. */
const namesIn = (writing) => once(`names in ${writing}`, async () => {
  const [{ of, towns, names }, file] = await Promise.all([worldNames(), readJson(`data/world/towns/writing/${writing}.json.gz`)]);
  if (file.of !== of) return [];
  const countries = new Map(names.filter(({ place }) => place.isCountry).map(({ place }) => [place.cc, place]));
  return [...file.names.map(([n, ...some]) => [towns[n], some]), ...file.countries.map(([cc, ...some]) => [countries.get(cc), some])]
    .flatMap(([place, some]) => (place ? some.map((as) => ({ place, as, letters: signsOf(as) })) : [])); // no place: see "Berlin" in tools/world/towns.js
});

const isWriting = (letter) => (writing) => (writing === 'kana' ? /[\p{Script=Hiragana}\p{Script=Katakana}]/u : new RegExp(`\\p{Script=${writing[0].toUpperCase()}${writing.slice(1)}}`, 'u')).test(letter);
const signsOf = (text) => text.normalize('NFKC').toLowerCase().replace(/[\s\p{P}\u064b-\u0652]/gu, ''); // also without the small signs above Arabic letters

/** Towns, regions and countries whose name begins with the typed words, the most probable one first: [{ town, as, rank }], or { area, name, as, rank } for a region or a country. After
 *  the name there can be words that say where it is: "san antonio texas". as: the name that somebody typed, when it is not that of the place itself. rank: how well it fits, see below. */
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
  // Where the first words are a name, the others can say where it is. At a disputed place they can say anything.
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

/** For a name that nobody has: those with one other letter, one more or less, or two that changed places. */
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

// How well a name fits: 0 is all of it, and 1 its beginning. 2 is the beginning with words that say where it is, or another word of it: "hague". 3 and 4 are the same as 0 and 1 with a
// mistake in one letter.
const NONE = 5;
const startsWith = (typed) => (letters) => (letters.startsWith(typed) ? Number(letters.length > typed.length) : NONE);

/** Of the names of each place the one that fits best: [{ place, as, rank }]. */
function best(names, fit) {
  const found = new Map();
  for (const one of names) {
    const rank = fit(one.letters, one);
    if (rank < (found.get(one.place)?.rank ?? NONE)) found.set(one.place, { place: one.place, as: one.as, rank });
  }
  return [...found.values()];
}

/** Names typed in full come first, and then where most people live. A country stands above the towns with its name, and a town above the region around it, as in New York. The city of Buenos
 *  Aires is no part of the province around it, so the box of a region counts too. Few people mean a region or a country when they type the beginning of its name, or a region with a short form
 *  such as LA. */
function inOrder(found) {
  const weight = ({ place, as, rank }) => {
    if (!place.box) return place.people;
    if (place.isCountry && !rank) return place.people + 1e12;
    const [west, south, east, north] = place.box;
    const isInside = ({ cc, region, lon, lat }) => cc === place.cc && (region === place.name || (lon > west && lon < east && lat > south && lat < north));
    const towns = rank ? [] : found.filter((one) => !one.rank && isInside(one.place)); // a region has no position
    return towns.length ? Math.max(...towns.map((one) => one.place.people)) - 1 : place.people / (rank || as ? 10 : 1);
  };
  return found.map((one) => ({ ...one, weight: weight(one) })).sort((a, b) => a.rank - b.rank || b.weight - a.weight)
    .map(({ place, as, rank }) => ({ ...(place.box ? { area: place, name: place.isCountry ? countryName(place.cc) : place.name } : { town: place }), as, rank }));
}
