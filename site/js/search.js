// The search field and its results. On the Philippine map it finds places, well-known areas, SIM and Wi-Fi brands and home
// internet providers, and then places worldwide. On the world map it finds towns, regions and countries, including the
// Philippine ones, and the networks on the buttons. Everything runs on lists in the browser, so nothing typed is sent.

import { COUNTRY } from './country.js';
import { h, icon, refill } from './dom.js';
import { once } from './files.js';
import { everyday, searchList, townList } from './place.js';
import { bare, plain, search, wordsOf } from './places.js';
import { findProviders, providerWords, readProviders } from './providers.js';
import { t } from './words.js';

const MOST = 7; // fits above the keyboard of a phone
const ANY_WIFI = ['wifi', 'homewifi', 'internet', 'homeinternet']; // not the name of a provider or place, but often typed
const HOME = COUNTRY.toUpperCase();
const PATIENCE = 500; // ms before "Loading" is shown for a slow list
const REST = 250; // ms without typing before the slower searches start

let towns; // towns.js, once it's loaded
/** Loads find.js, which has the search for towns, regions and countries worldwide. */
async function readFind() {
  const [find, more] = await Promise.all([import('./find.js'), import('./towns.js')]);
  towns = more;
  return find;
}

/** The two lines of a result: its name, and where it is. On the world map that includes the country. */
export function linesOf({ code, name, as, area, town }, isWorld) {
  if ((town ?? area).cc !== undefined) { // from the world list
    const [own, isCountry] = town ? [town.name] : [name, area.isCountry];
    const isNamesake = area && !isCountry && bare(as ?? own) === bare(towns.countryName(area.cc)); // México is a region of Mexico
    const where = [as && as !== own && own, !isCountry && (isNamesake ? t('search.region', { country: towns.countryName(area.cc) }) : towns.whereIs(town ?? area))].filter(Boolean).join(', ');
    return [as ?? own, town ? where : [where, t('search.whole')].filter(Boolean).join('. ')];
  }
  const country = isWorld && towns.countryName(HOME);
  const around = [town.name && everyday(town.name), town.province, country].filter(Boolean).join(', ');
  if (area) return [name, t('search.area', { place: around })];
  return code === town.code ? [everyday(name), [town.province, country].filter(Boolean).join(', ')] : [name, around];
}

/**
 * choose(found) is called with a place, an area, a provider, a town from the world list, or a region or country as an area.
 * ways: the actions listed before anything is typed. locate() finds the visitor, and philippines() and world() switch maps.
 */
export function searchField(choose, ways) {
  let isWorld = false;
  let found = []; // a string is the name of one of the ways
  let active = -1;
  let shown = ''; // the text that the results belong to
  let entered = false; // Enter was pressed before the results were there
  const list = h('ul', { id: 'found', role: 'listbox', hidden: true });
  const words = h('p', { class: 'found-none', role: 'status', hidden: true });
  const input = h('input', {
    id: 'search', type: 'text', role: 'combobox', 'aria-controls': 'found', 'aria-expanded': 'false',
    'aria-autocomplete': 'list', autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false', enterkeyhint: 'search',
    onfocus: () => { // towns load first, and the barangays a moment later
      (isWorld ? Promise.all([readFind().then(({ worldNames }) => worldNames()), townList()]) : searchList()).then(() => input.value && look(), () => {});
      look();
    },
    oninput: () => { entered = false; look(); },
    onkeydown: keys,
    onblur: () => show([]),
  });
  const clear = h('button', { type: 'button', class: 'icon', 'aria-label': t('search.clear'), hidden: true, onclick: () => { empty(); input.focus(); } }, icon('close'));
  const glass = h('span', { class: 'icon' }, icon('search'));

  async function look() {
    const typed = input.value.trim();
    clear.hidden = !input.value;
    glass.hidden = !clear.hidden;
    if (!isEnough(typed)) return show(['locate', isWorld ? 'philippines' : 'world']);
    if (found.includes('locate')) show([]);
    const isNow = () => typed === input.value.trim() && document.activeElement === input;
    const slow = setTimeout(() => isNow() && (shown !== typed || !found.length) && show([], t('search.loading')), PATIENCE);
    await answer(typed, isNow).catch(() => isNow() && show([], t('search.failed')));
    clearTimeout(slow);
  }

  async function answer(typed, isNow) {
    let all = await (isWorld ? findAbroad(typed) : find(typed));
    if (!isNow()) return;
    if (entered && all.length) return take(all[0]);
    if (all.length) show(all);
    if (!isWorld && (all.length < MOST || isCountry(typed))) { // the Philippine results are shown already, and the others are added
      const more = await withWorld(typed, all);
      if (!isNow()) return;
      if (entered && more.length) return take(more[0]);
      if (more.some((one) => !all.includes(one))) show(more, '', active > 0 ? more.indexOf(all[active]) : 0);
      all = more;
    }
    if (all.length) return;
    if (/^5g$/.test(wordsOf(typed).join(''))) return show([], t('search.fiveg'));
    if (!isWorld) return show([], t('search.none'));
    await new Promise((resolve) => setTimeout(resolve, REST));
    if (!isNow()) return;
    const [others, message] = await otherwise(typed);
    if (isNow()) show(others, message);
  }

  /** message: text to show instead of the results, or below them. at: which result is selected. */
  function show(all, message = '', at = 0) {
    [found, active, shown] = [all, all.length ? Math.max(0, at) : -1, input.value.trim()];
    refill(list, all.map((one, i) => {
      // Otherwise pointerdown takes the focus from the field and closes the list before the click arrives.
      const item = (attributes, ...content) => h('li', { id: `found-${i}`, role: 'option', onpointerdown: (event) => event.preventDefault(), onclick: () => take(one), ...attributes }, content);
      if (one === 'locate') return item({ class: 'mine' }, icon('locate'), h('b', {}, t('locate.button')));
      const [name, below] = typeof one === 'string' ? ['name', 'more'].map((key) => t(`search.ways.${one}.${key}`))
        : one.kind === 'speeds' ? [t('search.wifi'), t('search.wifiWhose')] : one.kind === 'here' ? [one.name, t('world.search.network')] : one.kind === 'elsewhere' ? [one.name, t('world.search.elsewhere', one)] : one.kind ? [one.name, providerWords(one)] : linesOf(one, isWorld);
      return item({}, h('b', {}, name), h('span', {}, below));
    }), all.length > 0 && message && h('li', { role: 'presentation' }, h('span', {}, message)));
    list.hidden = !all.length;
    refill(words, !all.length && message);
    words.hidden = all.length > 0 || !message;
    input.setAttribute('aria-expanded', String(!list.hidden));
    mark();
  }

  function mark() {
    [...list.children].forEach((item, i) => item.setAttribute('aria-selected', String(i === active)));
    if (active < 0) input.removeAttribute('aria-activedescendant');
    else input.setAttribute('aria-activedescendant', `found-${active}`);
  }

  function keys(event) {
    const step = { ArrowDown: 1, ArrowUp: -1 }[event.key];
    if (step && found.length) {
      active = (Math.max(active, step > 0 ? -1 : 0) + step + found.length) % found.length;
      mark();
      event.preventDefault();
    } else if (event.key === 'Enter') {
      if (active >= 0 && shown === input.value.trim()) take(found[active]);
      else entered = true;
    } else if (event.key === 'Escape') input.blur();
  }

  function take(one) {
    empty(); // the panel has the name now
    input.blur();
    if (typeof one === 'string') ways[one]();
    else if (one.kind === 'here') one.press();
    else choose(one);
  }

  function empty() {
    input.value = '';
    clear.hidden = true;
    glass.hidden = false;
    show([]);
  }

  /** The placeholder and the order of the results depend on which map is shown. */
  function turnTo(world) {
    isWorld = world;
    input.placeholder = t(world ? 'world.search.hint' : 'search.hint');
    for (const one of [input, list]) one.setAttribute('aria-label', t(world ? 'world.search.label' : 'search.label'));
  }

  return { empty, turnTo, element: h('div', { class: 'search' }, input, glass, clear, list, words) };
}

/** Two letters, or one character that can be a whole word, as in Chinese. */
const isEnough = (typed) => typed.length > 1 || /[\p{Script=Han}\p{Script=Hangul}]/u.test(typed);

/**
 * The search on the Philippine map. Exact names come before the places, partial ones after them: "TNT" is a SIM, but
 * "Cebu" should find the city before Cebu Cable.
 */
async function find(typed) {
  const [providers, first] = await Promise.all([readProviders().catch(() => null), Promise.race([searchList(), townList()])]);
  const names = findProviders(typed, providers ?? []);
  const [exact, others] = [true, false].map((is) => names.filter((one) => one.exact === is).slice(0, 2));
  if (ANY_WIFI.includes(wordsOf(typed).join(''))) exact.unshift({ kind: 'speeds' });
  let places = search(first, typed);
  if (!places.length && !exact.length) places = search(await searchList(), typed);
  const all = [...exact, ...places.slice(0, MOST - exact.length - others.length), ...others];
  if (!all.length && !providers) throw new Error('the names of the SIMs and companies are missing'); // the text may be one of them
  return all;
}

/**
 * Adds places worldwide below the Philippine results. Only a country typed in full comes before Philippine places with
 * another name: India, then Indiana in Bambang.
 */
async function withWorld(typed, ours) {
  const found = await readFind().then(({ findPlaces }) => findPlaces(typed)).catch(() => []);
  const abroad = found.filter(({ town, area }) => area?.isCountry || (town ?? area).cc !== HOME);
  const countries = abroad.filter(({ area, rank }) => area?.isCountry && !rank);
  if (!countries.length) return [...ours, ...abroad].slice(0, MOST);
  const [named, others] = [true, false].map((is) => ours.filter((one) => (one.kind ? one.exact ?? true : isNamed(one, typed)) === is));
  return [...named, ...countries, ...others, ...abroad.filter((one) => !countries.includes(one))].slice(0, MOST);
}

let known;
/**
 * Whether this is the full name of a country. The browser has those names, so the world list isn't loaded for names that
 * are common in the Philippines.
 */
function isCountry(typed) {
  if (!known) {
    const letters = [...'ABCDEFGHIJKLMNOPQRSTUVWXYZ'];
    const names = new Intl.DisplayNames('en', { type: 'region' });
    known = new Set(letters.flatMap((a) => letters.map((b) => bare(names.of(a + b)))));
  }
  return known.has(bare(typed));
}

/**
 * The search on the world map. Names typed in full come first: networks on the buttons, then countries, towns and regions in
 * the order of find.js. That includes the Philippine ones, so "Manila" finds the capital before the one in Arkansas. Then
 * come smaller Philippine towns and SIM brands, a network from elsewhere, and names that only start with the text.
 */
export async function findAbroad(typed) {
  const [world, list] = await Promise.all([readFind().then(({ findPlaces }) => findPlaces(typed)).catch(() => null), townList().catch(() => null)]);
  const [exact, begin] = [0, 1].map((is) => (world ?? []).filter(({ rank }) => rank === is).slice(0, MOST).map((one) => ownOf(one, list)));
  const [here, partly] = [true, false].map((is) => findProviders(typed, networksHere()).filter((one) => one.exact === is));
  const named = search(list ?? [], typed).filter((one) => one.code === one.town.code && isNamed(one, typed));
  const providers = here.length || exact.length || named.length ? [] : findProviders(typed, await readProviders().catch(() => [])).filter(({ network, exact: is }) => network && is);
  const elsewhere = begin.length && !here.length && !exact.length && !named.length && !providers.length ? await networkElsewhere(typed) : null; // AT&T isn't the start of Attica
  const all = unique([...here, ...exact, ...named, ...providers, elsewhere, ...begin, ...partly].filter(Boolean));
  if (!all.length && !world) throw new Error('the list of the world did not come'); // it's unknown whether the list has this name
  return all.slice(0, MOST);
}

/**
 * If no name in the world starts with the text: [results, message]. It can be a network from elsewhere, a postal code, a
 * Philippine barangay, a later word of a name, or a typo.
 */
export async function otherwise(typed) {
  const network = await networkElsewhere(typed);
  if (network) return [[], t('world.search.elsewhere', network)];
  const words = plain(typed).split(' ');
  const ours = /\p{L}/u.test(typed) ? search((await searchList()).filter(({ own }) => words.some((word) => own.includes(word))), typed) : [];
  const { findPlaces, similarPlaces } = await readFind();
  const all = unique([...ours.filter((one) => isNamed(one, typed)), ...await findPlaces(typed), ...ours]);
  if (all.length) return [all.slice(0, MOST), all[0].rank ? t('world.search.similar') : '']; // Philippine results have no rank
  if (/\d/.test(typed)) return [[], t('world.search.code')];
  const similar = (await similarPlaces(typed)).slice(0, MOST);
  return [similar, t(similar.length ? 'world.search.similar' : 'world.search.none')];
}

/** The network with exactly this name, for a message on how to find it: { kind, name }, or undefined. */
async function networkElsewhere(typed) {
  const networks = await once('networks of the world', async () => (await (await import('./world-tiles.js')).readTile('data/world/signal/index.bin.gz')).head.networks).catch(() => []);
  return findProviders(typed, networks.map(({ name }) => ({ kind: 'elsewhere', name, also: [] }))).find(({ exact }) => exact);
}

/** Whether a Philippine place has exactly this name. */
const isNamed = ({ names }, typed) => names.includes(bare(typed));

/** The networks that can be selected, as search results. They depend on the location, so they're read from the buttons. */
const networksHere = () => [...document.querySelectorAll('.networks label:not(.apart) input')].map((input) => ({ kind: 'here', name: input.parentElement.textContent, also: [], press: () => input.click() }));

/**
 * Replaces a town from the world list with its entry in the Philippine list, if it has one. That one has the province
 * and more data.
 */
function ownOf(found, list) {
  const { cc, name, lat, lon } = found.town ?? {};
  const isIn = ([west, south, east, north]) => lon > west && lon < east && lat > south && lat < north;
  return (cc === HOME && list?.find((one) => one.code && one.code === one.town.code && [name, found.as ?? name].every((as) => one.names.includes(bare(as))) && isIn(one.town.box))) || found;
}

/** Removes results with the same two lines, except for the first. */
function unique(all) {
  const lines = all.map((one) => (one.kind ? `${one.kind} ${one.name}` : linesOf(one, true).join('|')));
  return all.filter((_, i) => lines.indexOf(lines[i]) === i);
}
