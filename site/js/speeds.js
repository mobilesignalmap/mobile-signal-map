// The measured speeds in data/ookla/, for the map and for one place. The LICENSE.txt there says where they come from and what was changed.
// There are two sets with the same files: "mobile" for mobile internet and "home" for Wi-Fi.
//
// The numbers belong to squares. The name of a square, its "key", says where it is: each figure cuts a square into four,
// so the square around it has the same name without the last figure.

import { toEarth, toMap } from './projection.js';

const SMALL = 16; // figures of a square of about 600 m
/** Figures of the squares that the map shows from far away, about 9.6 km wide. Their file also has bigger ones, for squares where few phones tested. Do not
 *  take the size from its first key: a key that looks like a small number comes first, whatever the order in the file. */
export const FAR = 12;
const FILE = 9; // the first figures of a key are the name of its file

// Mbps, where the next colour on the map begins. Wi-Fi is faster: with the steps of mobile, four in five squares had one colour.
export const STEPS = { mobile: [5, 20, 50, 100], home: [25, 50, 100, 200] };
/** The same when the map shows the world. With the steps of the Philippines, two in three towns with enough tests would have the darkest colour. */
export const WORLD_STEPS = { mobile: [20, 50, 100, 200], home: [25, 50, 100, 200] };

/** Which colour a download speed has, 0 to 4. */
export const step = (down, set) => STEPS[set].filter((from) => down >= from).length;

/** The key of the square a point is in. */
export function squareKey(lat, lon, size = SMALL) {
  const [across, down] = toMap(lon, lat).map((at) => Math.floor(at * 2 ** size));
  return Array.from({ length: size }, (_, i) => {
    const bit = size - 1 - i;
    return ((across >> bit) & 1) + 2 * ((down >> bit) & 1);
  }).join('');
}

/** West, south, east and north of a square. */
export function squareBox(key) {
  const parts = 2 ** key.length;
  const [across, down] = [1, 2].map((bit) => [...key].reduce((sum, figure) => sum * 2 + (figure & bit ? 1 : 0), 0));
  const [west, north] = toEarth(across / parts, down / parts);
  const [east, south] = toEarth((across + 1) / parts, (down + 1) / parts);
  return [west, south, east, north];
}

// Speeds in Mbps, delay in milliseconds. For a single small square, "phones" are the phones that tested there. For anything
// bigger it is how many phones the average is worth, so do not print that one as a count.
const named = ([down, up, delay, tests, phones]) => ({ down, up, delay, tests, phones });

/** The speed at a square: its own, or that of the smallest square around it with enough phones. Null when there is none. */
export function speedAt(file, key) {
  for (let size = key.length; size >= FILE; size--) {
    const around = key.slice(0, size);
    if (file.squares[around]) return { key: around, own: size === key.length, ...named(file.squares[around]) };
  }
  return null;
}

/** The file with the small squares around a point. Ask only for those in "squares" of about.json: the others do not exist. */
export const squaresFile = (key, set) => `data/ookla/${set}/squares/${key.slice(0, FILE)}.json`;

/** The files needed for what the map shows. */
export function filesInView([west, south, east, north], about) {
  return about.squares.filter((name) => {
    const [w, s, e, n] = squareBox(name);
    return w < east && e > west && s < north && n > south;
  });
}

/**
 * The squares to draw, all of one size: every square where somebody tested. Where 5 phones or more did, "own" is true. The
 * others are drawn half as wide: their "step", the colour, comes from the square around them, or is null when that has no
 * number either. Never show them only paler: a pale dark colour looks like a slower place.
 */
export function squareFeatures(file, set, size = SMALL) {
  const keys = [...Object.keys(file.squares).filter((key) => key.length === size), ...file.few];
  return keys.map((key) => {
    const speed = speedAt(file, key);
    const own = speed?.own ?? false;
    const [w, s, e, n] = squareBox(key);
    const [x, y] = own ? [0, 0] : [(e - w) / 4, (n - s) / 4];
    const [west, south, east, north] = [w + x, s + y, e - x, n - y];
    const ring = [[west, south], [east, south], [east, north], [west, north], [west, south]];
    const properties = { key, own, step: speed && step(speed.down, set) };
    return { type: 'Feature', properties, geometry: { type: 'Polygon', coordinates: [ring] } };
  });
}

/** What to say about a barangay: its own speed, or else the one of its town and the nearest place where enough phones tested. */
export function placeSpeed(town, code) {
  const own = town?.barangays[code];
  const near = town?.near[code];
  return {
    own: own ? named(own) : null,
    town: town?.town ? named(town.town) : null,
    near: near ? { km: near.km, ...named(near.speed) } : null,
  };
}
