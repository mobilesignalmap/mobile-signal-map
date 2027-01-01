// The search box and the "use my location" button of the report form.

import { COUNTRY } from './country.js';
import { h, icon, refill } from './dom.js';
import { orNone, readJson } from './files.js';
import { allTowns, everyday, searchList, townList } from './place.js';
import { barangayAt, search, townCodes, townsAround } from './places.js';
import { t } from './words.js';

const SHOWN = 12;
const WAIT_MS = 25_000; // some browsers inside other apps never answer, not even with "no"

const townFile = (code) => orNone(readJson(`data/${COUNTRY}/town/${code}.json`));

/** The file of the city or town a place is in, or null when there is none. */
export async function townFileOf(code) {
  let failed;
  for (const town of townCodes(code)) {
    try {
      const file = await townFile(town);
      if (file) return file;
    } catch (error) {
      failed = error;
    }
  }
  if (failed) throw failed;
  return null;
}

/** The address of a place on the map. */
export const placeLink = (code) => `./#${code.endsWith('000') ? 'town' : 'barangay'}=${code}`;

/** "Bagong Abre, Legazpi City, Albay" for a barangay, "Legazpi City, Albay" for a city or town. */
export const fullName = ({ code, name, town }) => `${code === town.code ? '' : `${name}, `}${everyday(town.name)}, ${town.province}`;

let whole = null; // the list with all barangays, once it is there

/** What a list has for these words. An island with several towns is no answer to "Where?". */
const find = (list, typed) => search(list, typed).filter(({ area, town }) => !area || town.code);

/**
 * The search box. choose(place) is called with the place somebody picks. A well-known area, such as BGC, leads to its city, and there the form asks for the
 * barangay.
 */
export function searchBox(choose) {
  const results = h('ul', { class: 'results' });
  const status = h('p', { class: 'small', role: 'status' });
  const input = h('input', {
    id: 'search', type: 'search', autocomplete: 'off', autocapitalize: 'words', spellcheck: 'false', enterkeyhint: 'search',
    'aria-describedby': 'search-example', oninput: show, onkeydown: move,
  });

  async function show() {
    const typed = input.value;
    if (typed.trim().length < 2) return draw([], '');
    let list;
    try {
      if (!whole) {
        list = await townList();
        draw(find(list, typed), t('search.reading'));
        whole = await searchList().catch(() => null);
      }
    } catch {
      return draw([], t('search.failed'));
    }
    if (input.value !== typed) return; // more was typed while we waited
    const found = find(whole ?? list, typed);
    const n = found.length;
    const words = !n ? t('search.none') : n > SHOWN ? t('search.more', { shown: SHOWN, n }) : t('search.found', { n });
    draw(found, whole ? words : `${words} ${t('search.townsOnly')}`);
  }

  function draw(found, words) {
    status.textContent = words;
    refill(results, found.slice(0, SHOWN).map((place) => {
      const { name, old, town, area } = place;
      const isTown = place.code === town.code;
      const around = `${everyday(town.name)}, ${town.province}`;
      const where = isTown ? town.province : area ? t('search.area', { place: around }) : around;
      const pick = () => choose(area ? { code: town.code, name: town.name, town } : place);
      return h('li', {}, h('button', { type: 'button', class: 'result', onkeydown: move, onclick: pick }, h('b', {}, isTown ? everyday(name) : name), h('span', {}, old ? `${where} ${t('search.old', { name: old })}` : where)));
    }));
  }

  // Arrow keys walk through the results, and Enter in the box takes the first one.
  function move(event) {
    const stops = [input, ...results.querySelectorAll('.result')];
    const at = stops.indexOf(event.currentTarget);
    if (event.key === 'Enter' && at === 0) stops[1]?.click();
    const next = stops[at + { ArrowDown: 1, ArrowUp: -1 }[event.key]];
    if (!next) return;
    event.preventDefault();
    next.focus();
  }

  return h('div', { role: 'search' },
    h('label', { for: 'search' }, t('search.label')),
    input,
    h('p', { class: 'small', id: 'search-example' }, t('search.example')),
    status,
    results);
}

/**
 * The button that asks for the position. The position stays inside this function: found() gets the names of the places
 * and, only if asked with exact, the two hexagons.
 */
export function locateButton({ label = t('locate.button'), found, outside, exact = false }) {
  const status = h('p', { class: 'small', role: 'status' });
  const say = (words) => refill(status, words);
  const button = h('button', { type: 'button', class: 'button locate', onclick: async () => {
    button.disabled = true;
    say(t('locate.busy'));
    try {
      const { latitude, longitude, accuracy } = await askPosition();
      await use([longitude, latitude], accuracy);
    } catch (error) {
      say(t(error?.code === 2 || error?.code === 3 ? 'locate.failed' : 'locate.refused'));
    }
    button.disabled = false;
  } }, icon('locate'), label);

  const tell = (what) => button.isConnected && found(what); // else somebody went on while we were looking

  async function use(point, accuracy) {
    let hexagons = null;
    let near = [];
    let files;
    try {
      if (exact) hexagons = (await import('../core/area.js')).hexAreas(point[1], point[0]);
      near = townsAround(point, await allTowns());
      files = (await Promise.all(near.map(({ code }) => townFile(code)))).filter(Boolean);
    } catch {
      say(t('locate.offline'));
      return hexagons && tell({ place: null, hexagons, near, accuracy });
    }
    const code = barangayAt(point, files);
    if (!code) return say(outside(point));
    const town = files.find(({ barangays }) => barangays.some((one) => one.code === code));
    const { name } = town.barangays.find((one) => one.code === code);
    say('');
    tell({ place: { code, name, town }, hexagons, near, accuracy: Math.round(accuracy) });
  }

  return [button, status];
}

const askPosition = () => new Promise((resolve, reject) => {
  if (!navigator.geolocation) return reject();
  setTimeout(() => reject({ code: 3 }), WAIT_MS);
  navigator.geolocation.getCurrentPosition(({ coords }) => resolve(coords), reject, { enableHighAccuracy: true, timeout: WAIT_MS - 5000, maximumAge: 60_000 });
});
