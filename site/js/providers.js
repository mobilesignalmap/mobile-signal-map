// Finds the network behind the name on a SIM card or a Wi-Fi box, and the companies for home internet.

import { COUNTRY } from './country.js';
import { once, readJson } from './files.js';
import { wordsOf } from './places.js';
import { monthName, t } from './words.js';

/** The companies for home internet: { checked, providers }. */
export const readHome = () => readJson(`data/${COUNTRY}/home.json`);

/** Everything about names that the search can find. */
export const readProviders = () => once('providers', async () => providerList(...await Promise.all([readJson(`data/${COUNTRY}/networks.json`), readHome()])));

/** The sentence below a name: "TNT uses Smart’s network." */
export const providerWords = ({ kind, name, networkName, until }) => t(`provider.${kind}`, { name, network: networkName, until: until && monthName(until) });

const plain = (text) => wordsOf(text).join(' ');
const joined = (text) => wordsOf(text).join(''); // people write "talkntext" and "smartbro"

/** Everything somebody may look for, in alphabetical order. "kind" says which sentence belongs to it. */
export function providerList(networks, home) {
  const brands = networks.networks.flatMap(({ id, name: network, brands }) =>
    brands.map(({ name, kind, also, was }) => ({ name, also, network: id, networkName: network, kind: was ? 'was' : name === network ? 'network' : kind })));
  const ended = (networks.ended ?? []).map(({ name, also, until }) => ({ name, also, until, kind: 'ended' }));
  const homes = home.providers.map(({ name, also = [], how, uses }) => ({ name, also, how, uses, kind: 'home' }));
  return [...brands, ...ended, ...homes].sort((a, b) => a.name.localeCompare(b.name, 'en'));
}

/** How well a name fits what somebody typed: 0 is the same, 3 is somewhere in the middle, null is not at all. */
function fit(name, typed) {
  const [word, text] = [plain(name), plain(typed)];
  if (word === text || joined(name) === joined(typed)) return 0;
  if (joined(name).startsWith(joined(typed))) return 1;
  if (text.startsWith(`${word} `)) return 2; // "TNT SIM"
  return text.length > 2 && word.includes(` ${text}`) ? 3 : null;
}

/**
 * What fits best comes first. "PLDT" finds both the Wi-Fi box on Smart's network and the cable to the house. In a list with
 * places, show the "exact" ones above them and the others below: "Cebu" is a city, and only then Cebu Cable.
 */
export function findProviders(typed, list) {
  if (!plain(typed)) return [];
  return list
    .map((one) => ({ one, best: Math.min(...[one.name, ...one.also].map((name) => fit(name, typed) ?? Infinity)) }))
    .filter(({ best }) => best < Infinity)
    .sort((a, b) => a.best - b.best) // the order of the alphabet stays among equals
    .map(({ one, best }) => ({ ...one, exact: best === 0 }));
}

/** The companies that name this city or town on their own page, those that sell in parts of the province, and those that sell in many places. */
export function homeProviders(home, { province, town }) {
  const here = home.providers.filter(({ towns }) => towns?.[province]?.includes(town));
  return {
    here,
    parts: home.providers.filter((one) => one.parts?.includes(province) && !here.includes(one)),
    wide: home.providers.filter(({ wide }) => wide),
  };
}
