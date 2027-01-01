// Measured speed: Speedtest runs on phones, all companies together. There are two sets, "mobile" on mobile internet and "home" on Wi-Fi. Their files and
// the licence of those stay apart, in data/ookla/.

import { COUNTRY } from './country.js';
import { orNone, readJson } from './files.js';
import { placeSpeed } from './speeds.js';

export const SETS = ['mobile', 'home'];

export const speedAbout = (set) => readJson(`data/ookla/${set}/about.json`);

/** { own, town, near } of a barangay; for a city or town only { town }. */
export async function speedOf({ kind, code, townCode }, set) {
  const file = await orNone(readJson(`data/ookla/${set}/${COUNTRY}/town/${townCode}.json`));
  return kind === 'barangay' ? placeSpeed(file, code) : { own: null, near: null, town: file ? placeSpeed({ ...file, near: {} }, '').town : null };
}
