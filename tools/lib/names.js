// Official places, and finding the code of a name that somebody else wrote.

import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { barangayAt, plain, readTowns, townCodes, townsAround } from '../../site/js/places.js';
import { readJson } from './files.js';

const PROVINCES = { 'north cotabato': 'cotabato' }; // the name most people use for it
const provinceName = (name) => PROVINCES[plain(name)] ?? plain(name);

const EXTRA = new Set(['barangay', 'poblacion', 'city', 'of']);
const outside = (name) => name.replace(/\([^)]*\)?/g, ' '); // "Lahug (Pob.)" without the brackets
const bare = (name) => plain(outside(name)).split(' ').filter((word) => !EXTRA.has(word)).join(' ');

/** The only one with this name, or null. First the name as it is written, then without "Barangay", "(Pob.)" and the like. */
function only(name, places) {
  for (const form of [plain, bare]) {
    const wanted = form(name);
    const found = wanted ? places.filter(({ names }) => names.some((one) => form(one) === wanted)) : [];
    if (found.length) return found.length === 1 ? found[0].code : null; // two with one name: we cannot tell which
  }
  return null;
}

/** Reads the official places in a folder such as data/ph. */
export function readPlaces(folder) {
  const towns = readTowns(readJson(folder, 'towns.json'));
  const names = readJson(folder, 'names.json');
  const files = new Map();
  const townFile = (code) => files.get(code) ?? files.set(code, readJson(folder, 'town', `${code}.json`)).get(code);
  return {
    towns,

    /** The code of the town of a barangay. */
    townOf: (barangay) => townCodes(barangay).find((code) => towns.has(code)),

    /** The code of a barangay of a town. It may be written with its old name, if only one barangay had that. */
    findBarangay: (name, town) => only(name, names[town].map(([code, now, old]) => ({ code, names: old ? [now, old] : [now] }))),

    /** The codes of the towns with this name, in one province or in all. */
    findTowns: (name, province) => [...towns.values()]
      .filter((town) => (!province || provinceName(town.province) === provinceName(province)) && [town.name, ...town.other].some((one) => bare(one) === bare(name)))
      .map(({ code }) => code),

    /** The code of the barangay at a position, or null. */
    barangayOf(lon, lat) {
      const near = townsAround([lon, lat], towns).filter(({ code }) => existsSync(join(folder, 'town', `${code}.json`)));
      return barangayAt([lon, lat], near.map(({ code }) => townFile(code)));
    },
  };
}
