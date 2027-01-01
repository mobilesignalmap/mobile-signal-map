// Reads the speeds in data/ookla/, for the map and for single places. Their source and all changes are in LICENSE.txt there.
// There are two sets with the same files: "mobile" for mobile data and "home" for Wi-Fi.
//
// Speeds belong to squares, and the key of a square is its quadkey: each digit splits a square into four, so the square
// around it has the same key without the last digit.

import { toEarth, toMap } from './projection.js';

const SMALL = 16; // digits of a square of about 600 m
/**
 * Digits of the squares shown when zoomed out, which are about 9.6 km wide. Their file also has larger ones, for squares
 * with few devices. Don't take the size from its first key: JavaScript lists keys that look like small integers first,
 * whatever their order in the file.
 */
export const FAR = 12;
const FILE = 9; // a file is named after the first digits of its keys

// Mbps where the next color starts. Wi-Fi is faster: with the steps for mobile, four in five squares had the same color.
export const STEPS = { mobile: [5, 20, 50, 100], home: [25, 50, 100, 200] };
/** The steps on the world map. With the Philippine ones, two in three towns with enough tests would have the darkest color. */
export const WORLD_STEPS = { mobile: [20, 50, 100, 200], home: [25, 50, 100, 200] };

/** The color of a download speed, 0 to 4. */
export const step = (down, set) => STEPS[set].filter((from) => down >= from).length;

/** The key of the square that contains a point. */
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

// Speeds in Mbps, delay in milliseconds. For a single small square, phones is the number of devices that tested there. For
// anything larger it's the effective sample size of the average, so don't show it as a count.
const named = ([down, up, delay, tests, phones]) => ({ down, up, delay, tests, phones });

/** The speed of a square, or of the smallest square around it with enough devices. Null if there's none. */
export function speedAt(file, key) {
  for (let size = key.length; size >= FILE; size--) {
    const around = key.slice(0, size);
    if (file.squares[around]) return { key: around, own: size === key.length, ...named(file.squares[around]) };
  }
  return null;
}

/** The file with the small squares around a point. Only request the ones in "squares" of about.json. The others don't exist. */
export const squaresFile = (key, set) => `data/ookla/${set}/squares/${key.slice(0, FILE)}.json`;

/** The files needed for the current view. */
export function filesInView([west, south, east, north], about) {
  return about.squares.filter((name) => {
    const [w, s, e, n] = squareBox(name);
    return w < east && e > west && s < north && n > south;
  });
}

/**
 * The squares to draw, all of one size, for every square with tests. own is true with 5 devices or more. The others are
 * drawn half as wide. Their color, "step", is that of the square around them, or null if that has no speed either.
 * Don't just make them paler: a pale dark color looks like a slower place.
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

/** The speeds for a barangay: its own, that of its town, and that of the nearest place with enough devices. */
export function placeSpeed(town, code) {
  const own = town?.barangays[code];
  const near = town?.near[code];
  return {
    own: own ? named(own) : null,
    town: town?.town ? named(town.town) : null,
    near: near ? { km: near.km, ...named(near.speed) } : null,
  };
}
