// Finds the place at a position, and loads the place picked in the search.

import { COUNTRY } from './country.js';
import { once, readJson } from './files.js';
import { barangayAt, distance, isCity, makeList, readTowns, townCodes, townsAround } from './places.js';

/** All cities and towns, as returned by readTowns. */
export const allTowns = () => once('towns', async () => readTowns(await readJson(`data/${COUNTRY}/towns.json`)));
const townFile = (code) => readJson(`data/${COUNTRY}/town/${code}.json`);

const areas = async () => (await readJson(`data/${COUNTRY}/areas.json`)).areas;

/** Every place for the search. The barangays are a large file, so townList() is used until it has loaded. */
export const searchList = () => once('all places', async () => makeList(await allTowns(), await readJson(`data/${COUNTRY}/names.json`), await areas()));
export const townList = () => once('only towns', async () => makeList(await allTowns(), null, await areas()));

/** "Lipa City" is the common name, and "City of Lipa" the one in the official list. */
export const everyday = (name) => (name === 'City of Manila' ? 'Manila' : name.replace(/^City of (.+)$/, '$1 City'));

/** The barangay at a position, or null. */
export async function placeAt(lon, lat) {
  const files = await Promise.all(townsAround([lon, lat], await allTowns()).map(({ code }) => townFile(code)));
  const code = barangayAt([lon, lat], files);
  return code && barangay(code, files.find(({ barangays }) => barangays.some((one) => one.code === code)));
}

/** A place from the search: a barangay, or a city or town with all its barangays. */
export async function placeOf({ code, town }) {
  const file = await townFile(town.code);
  if (code !== town.code) return barangay(code, file);
  const [west, south, east, north] = town.box;
  return {
    kind: isCity(town.name) ? 'city' : 'town', code, townCode: file.code, name: everyday(town.name), officialTown: file.name, province: file.province, box: town.box,
    lon: (west + east) / 2, lat: (south + north) / 2, centers: file.barangays.map(({ center }) => center), shapes: file.shapes.features.map(({ geometry }) => geometry),
  };
}

/** The place with this code, for links: a city, a town or a barangay. */
export async function placeWith(code) {
  const all = await allTowns();
  return placeOf({ code, town: all.get(townCodes(code).find((town) => all.has(town))) });
}

function barangay(code, file) {
  const { name, center: [lon, lat] } = file.barangays.find((one) => one.code === code);
  const shape = file.shapes.features.find(({ id }) => id === code)?.geometry ?? null;
  const town = everyday(file.name);
  return { kind: 'barangay', code, townCode: file.code, name, town, officialTown: file.name, province: file.province, lon, lat, shape };
}

const FAR_KM = 400; // farther than this from every town, it's neither the Philippines nor the sea around them

/**
 * The nearest town to a position outside all barangays, as { km, town }, or null if all are too far away. The box around a
 * town is mostly sea, so the distance is measured to its borders. Nearest boxes first, until the next box is farther away
 * than the best result. That takes one to four files.
 */
export async function nearestTown(lon, lat) {
  const boxes = [...(await allTowns()).values()].map(({ code, name, province, box: [west, south, east, north] }) =>
    ({ code, town: `${everyday(name)}, ${province}`, km: distance([lon, lat], { type: 'Polygon', coordinates: [[[west, south], [east, south], [east, north], [west, north], [west, south]]] }) }));
  let best = { km: FAR_KM };
  for (const { code, town, km: box } of boxes.sort((a, b) => a.km - b.km)) {
    if (box >= best.km) break;
    for (const { geometry } of (await townFile(code)).shapes.features) {
      const km = distance([lon, lat], geometry);
      if (km < best.km) best = { km, town };
    }
  }
  return best.town ? best : null;
}
