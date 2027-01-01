// Average speeds from Ookla's Speedtest data, all providers combined: "mobile" for mobile data and "home" for Wi-Fi. The
// files have their own license and stay separate, in data/ookla/.

import { COUNTRY } from './country.js';
import { orNone, readJson } from './files.js';
import { placeSpeed } from './speeds.js';

export const SETS = ['mobile', 'home'];

export const speedAbout = (set) => readJson(`data/ookla/${set}/about.json`);

/** { own, town, near } for a barangay. For a city or town, only town is set. */
export async function speedOf({ kind, code, townCode }, set) {
  const file = await orNone(readJson(`data/ookla/${set}/${COUNTRY}/town/${townCode}.json`));
  return kind === 'barangay' ? placeSpeed(file, code) : { own: null, near: null, town: file ? placeSpeed({ ...file, near: {} }, '').town : null };
}
