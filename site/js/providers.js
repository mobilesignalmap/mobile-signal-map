// Finds the network behind a SIM or Wi-Fi brand, and home internet providers.

import { COUNTRY } from './country.js';
import { once, readJson } from './files.js';
import { wordsOf } from './places.js';
import { monthName, t } from './words.js';

/** Home internet providers: { checked, providers }. */
export const readHome = () => readJson(`data/${COUNTRY}/home.json`);

/** All brands and providers for the search. */
export const readProviders = () => once('providers', async () => providerList(...await Promise.all([readJson(`data/${COUNTRY}/networks.json`), readHome()])));

/** The text below a name, such as "TNT uses Smart’s network." */
export const providerWords = ({ kind, name, networkName, until }) => t(`provider.${kind}`, { name, network: networkName, until: until && monthName(until) });

const plain = (text) => wordsOf(text).join(' ');
const joined = (text) => wordsOf(text).join(''); // finds "talkntext" and "smartbro"

/** All brands and providers in alphabetical order. kind selects the text for each. */
export function providerList(networks, home) {
  const brands = networks.networks.flatMap(({ id, name: network, brands }) =>
    brands.map(({ name, kind, also, was }) => ({ name, also, network: id, networkName: network, kind: was ? 'was' : name === network ? 'network' : kind })));
  const ended = (networks.ended ?? []).map(({ name, also, until }) => ({ name, also, until, kind: 'ended' }));
  const homes = home.providers.map(({ name, also = [], how, uses }) => ({ name, also, how, uses, kind: 'home' }));
  return [...brands, ...ended, ...homes].sort((a, b) => a.name.localeCompare(b.name, 'en'));
}

/**
 * How well a name matches the typed text: 0 is the same, 1 the start, 2 a name with more text after it, 3 a later word,
 * null no match.
 */
function fit(name, typed) {
  const [word, text] = [plain(name), plain(typed)];
  if (word === text || joined(name) === joined(typed)) return 0;
  if (joined(name).startsWith(joined(typed))) return 1;
  if (text.startsWith(`${word} `)) return 2; // "TNT SIM"
  return text.length > 2 && word.includes(` ${text}`) ? 3 : null;
}

/**
 * Best match first. "PLDT" finds both the Wi-Fi modem on Smart's network and the wired service. In a list with places, show
 * the "exact" ones above them and the others below: "Cebu" should find the city before Cebu Cable.
 */
export function findProviders(typed, list) {
  if (!plain(typed)) return [];
  return list
    .map((one) => ({ one, best: Math.min(...[one.name, ...one.also].map((name) => fit(name, typed) ?? Infinity)) }))
    .filter(({ best }) => best < Infinity)
    .sort((a, b) => a.best - b.best) // equal matches stay in alphabetical order
    .map(({ one, best }) => ({ ...one, exact: best === 0 }));
}

/** Providers that list this city or town, those that cover parts of the province, and those available in many places. */
export function homeProviders(home, { province, town }) {
  const here = home.providers.filter(({ towns }) => towns?.[province]?.includes(town));
  return {
    here,
    parts: home.providers.filter((one) => one.parts?.includes(province) && !here.includes(one)),
    wide: home.providers.filter(({ wide }) => wide),
  };
}
