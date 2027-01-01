// The towns of the world: which one is near a place, and where it lies. It comes from a file of the towns around the place. The search by names is in find.js.

import { orNone, readJson } from './files.js';
import { kmBetween } from './places.js';
import { squareKey } from './speeds.js';

const FILE = 7; // figures in the name of a file with the towns around a place
const AT_TOWN_KM = 0.4; // so near to the middle of a town the place is the town itself. The link to a searched town can lie almost so far from it, as in the list for the search
const SAME_KM = 1; // for the town of that list, too

/** How far a town reaches, as if 4,000 people lived on each km2. */
export const reachOf = ({ people }) => Math.min(25, Math.max(1.5, Math.sqrt(people / 4000 / Math.PI)));

const scripts = new Map(); // country -> its writing
/** "Rajkot" and not "Rājkot": where a country has another writing than ours, such signs only say how to read that. Serbia has both. */
export function everyday(name, cc) {
  if (!/[^ -~]/.test(name)) return name;
  if (!scripts.has(cc)) scripts.set(cc, cc && new Intl.Locale(`und-${cc}`).maximize().script);
  return scripts.get(cc) === 'Latn' || cc === 'RS' ? name : name.normalize('NFD').replace(/\p{M}/gu, '').normalize();
}

const townOf = (regions) => ([name, region, lat, lon, people, id, part]) => ({ name: everyday(name, regions[region][0]), cc: regions[region][0], region: everyday(regions[region][1], regions[region][0]), lat, lon, people, id, isPart: Boolean(part) });

/** What is near a position: { near, big, isTown }. near: the nearest town, { name, cc, region, lat, lon, id, km }, or null when there is none within 100 km. In the middle of a city
 *  it is the city, and not its old town. cc and region are empty at a disputed place. big: the town of which the place is a part. isTown: the place is the middle of
 *  the town. exists(name): whether there is a file with this name. found: the town that somebody searched. */
export async function townsAt(lon, lat, exists, found) {
  const file = squareKey(lat, lon, FILE);
  const all = exists(file) ? await orNone(readJson(`data/world/towns/near/${file}.json.gz`)) : null;
  const towns = (all?.towns ?? []).map(townOf(all?.regions)).map((town) => ({ ...town, km: kmBetween([lon, lat], [town.lon, town.lat]) })).sort((a, b) => a.km - b.km);
  const same = found && towns.find(({ name, km }) => name === found.name && km <= SAME_KM);
  const middle = towns.filter(({ km }) => km < AT_TOWN_KM).sort((a, b) => b.people - a.people)[0];
  const near = same ?? (found ? { ...found, km: 0 } : middle ?? towns[0]) ?? null;
  // At a disputed place, only what GeoNames calls a part of a town gets the name of a larger one.
  const isInside = near && (near.cc || near.isPart);
  const big = isInside ? towns.filter((town) => !town.isPart && town.cc === near.cc && town.km <= reachOf(town)).sort((a, b) => b.people - a.people)[0] : null;
  return { near, big: big ?? null, isTown: Boolean(found) || near?.km < AT_TOWN_KM };
}

const MILES = ['US', 'GB', 'LR']; // where the signs on the road say miles
/** A distance as people at the place say it: "15 km", or "9 miles". */
export function distanceIn(cc, km, digits = 0) {
  const [value, unit] = MILES.includes(cc) ? [km / 1.609, 'mile'] : [km, 'kilometer'];
  return new Intl.NumberFormat('en', { style: 'unit', unit, unitDisplay: unit === 'mile' ? 'long' : 'short', maximumFractionDigits: value < 10 ? digits : 0 }).format(Math.max(digits ? 0.1 : 1, value));
}

let countries;
/** The browser knows the names of the countries. */
export function countryName(cc) {
  countries ??= new Intl.DisplayNames('en', { type: 'region' });
  return cc && countries.of(cc);
}

/** Several of them in one text, by the alphabet. */
export const countryNames = (codes) => new Intl.ListFormat('en', { type: 'conjunction' }).format(codes.map(countryName).sort((a, b) => a.localeCompare(b, 'en')));

/** "Houston, Texas, United States" for a place in or near a big town, without saying a name twice. Nothing at a disputed place. */
export const whereIs = ({ name, region, cc }, big) =>
  [big && big.name !== name && big.name, region && ![name, big?.name].some((one) => one && region.includes(one)) && region, countryName(cc)].filter(Boolean).join(', ');
