// Towns of the world: which one is near a position, and how to describe where it is. The search by name is in find.js.

import { orNone, readJson } from './files.js';
import { kmBetween } from './places.js';
import { squareKey } from './speeds.js';

const FILE = 7; // digits in the file names of data/world/towns/near/
const AT_TOWN_KM = 0.4; // this close to the center of a town, the place is the town itself. Links to towns from the search can be off by almost as much, like the search list
const SAME_KM = 1; // the same for a town from the search list

/** Radius of a town in km, from 1.5 to 25, assuming 4,000 people per km2. */
export const reachOf = ({ people }) => Math.min(25, Math.max(1.5, Math.sqrt(people / 4000 / Math.PI)));

const scripts = new Map(); // country -> script
/**
 * "Rajkot" instead of "Rājkot": if a country doesn't use the Latin script, accents only show the pronunciation. Serbia
 * uses both scripts.
 */
export function everyday(name, cc) {
  if (!/[^ -~]/.test(name)) return name;
  if (!scripts.has(cc)) scripts.set(cc, cc && new Intl.Locale(`und-${cc}`).maximize().script);
  return scripts.get(cc) === 'Latn' || cc === 'RS' ? name : name.normalize('NFD').replace(/\p{M}/gu, '').normalize();
}

const townOf = (regions) => ([name, region, lat, lon, people, id, part]) => ({ name: everyday(name, regions[region][0]), cc: regions[region][0], region: everyday(regions[region][1], regions[region][0]), lat, lon, people, id, isPart: Boolean(part) });

/**
 * What's near a position: { near, big, isTown }.
 * near: the nearest town, { name, cc, region, lat, lon, id, km }, or null if there's none within 100 km. In the center of a
 * city it's the city, not its old town. cc and region are empty in disputed areas.
 * big: the town that the place is part of. isTown: the place is the center of the town.
 * exists(name): whether there's a file with this name. found: the town picked in the search.
 */
export async function townsAt(lon, lat, exists, found) {
  const file = squareKey(lat, lon, FILE);
  const all = exists(file) ? await orNone(readJson(`data/world/towns/near/${file}.json.gz`)) : null;
  const towns = (all?.towns ?? []).map(townOf(all?.regions)).map((town) => ({ ...town, km: kmBetween([lon, lat], [town.lon, town.lat]) })).sort((a, b) => a.km - b.km);
  const same = found && towns.find(({ name, km }) => name === found.name && km <= SAME_KM);
  const middle = towns.filter(({ km }) => km < AT_TOWN_KM).sort((a, b) => b.people - a.people)[0];
  const near = same ?? (found ? { ...found, km: 0 } : middle ?? towns[0]) ?? null;
  // In disputed areas, only places that GeoNames lists as part of a town get the name of a larger one.
  const isInside = near && (near.cc || near.isPart);
  const big = isInside ? towns.filter((town) => !town.isPart && town.cc === near.cc && town.km <= reachOf(town)).sort((a, b) => b.people - a.people)[0] : null;
  return { near, big: big ?? null, isTown: Boolean(found) || near?.km < AT_TOWN_KM };
}

const MILES = ['US', 'GB', 'LR']; // road signs in miles
/** A distance in the country's own unit: "15 km", or "9 miles". */
export function distanceIn(cc, km, digits = 0) {
  const [value, unit] = MILES.includes(cc) ? [km / 1.609, 'mile'] : [km, 'kilometer'];
  return new Intl.NumberFormat('en', { style: 'unit', unit, unitDisplay: unit === 'mile' ? 'long' : 'short', maximumFractionDigits: value < 10 ? digits : 0 }).format(Math.max(digits ? 0.1 : 1, value));
}

let countries;
/** The browser has the names of the countries. */
export function countryName(cc) {
  countries ??= new Intl.DisplayNames('en', { type: 'region' });
  return cc && countries.of(cc);
}

/** Several country names as one text, in alphabetical order. */
export const countryNames = (codes) => new Intl.ListFormat('en', { type: 'conjunction' }).format(codes.map(countryName).sort((a, b) => a.localeCompare(b, 'en')));

/**
 * "Houston, Texas, United States" for a place in or near a large town, without repeating a name. Has no region or
 * country in disputed areas.
 */
export const whereIs = ({ name, region, cc }, big) =>
  [big && big.name !== name && big.name, region && ![name, big?.name].some((one) => one && region.includes(one)) && region, countryName(cc)].filter(Boolean).join(', ');
