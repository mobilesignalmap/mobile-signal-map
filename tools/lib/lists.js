// Reads the 5G locations that networks publish on their own pages. Only facts are taken, the codes of the places a network names, not the
// text, streets or order of the page. networks/5g/ph.json has the lists that may be used, and since when each has been unchanged.

import { readFileSync } from 'node:fs';
import { sourceFile } from './sources.js';

const text = (html) => html.replace(/<[^>]+>/g, '').replaceAll('&amp;', '&').replaceAll('&nbsp;', ' ').trim();

/** Parses DITO's page, which has a tab per area with towns and their barangays: [[area, town, [names]]] */
export function readDito(html) {
  const found = [];
  let area;
  for (const [, tab, town, name] of html.matchAll(/<div class="tab-pane[^>]*? id="([^"]+)"|<div>([^<]+)<\/div>\s*<i class="toggle|list-block__title">([^<]*)</g)) {
    if (tab) area = tab;
    else if (town) found.push([area, text(town), []]);
    else if (text(name)) found.at(-1)[2].push(text(name));
  }
  return found;
}

/** Parses TM's pages, where large headings are provinces and smaller ones towns: [[province, town]]. The streets below them are ignored. */
export function readTm(html, province) {
  const found = [];
  for (const [, size, words] of html.matchAll(/<p style="[^"]*font-size: (24|22)px;?[^"]*"[^>]*><strong>(.*?)<\/strong>/gs)) {
    if (size === '24') province = text(words);
    else found.push([province, text(words)]);
  }
  return found;
}

const DITO_AREAS = {
  metro_manila: 'Metro Manila', batangas: 'Batangas', bacolod_city: 'Negros Occidental', cebu_city: 'Cebu', cavite: 'Cavite',
  davao_city: 'Davao del Sur', laguna: 'Laguna', mandaue_city: 'Cebu', pampanga: 'Pampanga',
};
// Now part of Taguig, with new codes since 2023. DITO's page still lists them under Makati.
const MOVED = new Set(['Cembo', 'Comembo', 'East Rembo', 'Pembo', 'Pitogo', 'Post Proper Northside', 'Post Proper Southside', 'Rizal', 'South Cembo', 'West Rembo']);
const [MAKATI, TAGUIG] = ['1380300000', '1381500000'];
// Names on DITO's page that are spelled differently but can only mean one barangay of their town.
const DITO_SPELT = {
  '1130700000': { 'Barangay 19B (Pob.)': 'Barangay 19-B', 'Barangay 23C (Pob.': 'Barangay 23-C' },
  '0403403000': { 'Dela Paz': 'De La Paz' }, '0403404000': { 'Banay-Banay': 'Banaybanay' }, '0403424000': { 'Bagong Pook 6-C': 'Bagong Pook VI-C' }, '0403428000': { Pook: 'Pooc' },
  '0731300000': { Guizu: 'Guizo' }, '1380300000': { Pobalcion: 'Poblacion' }, '1380900000': { 'North Bay Blvd., North': 'North Bay Boulevard North' }, '1381200000': { Canlogan: 'Caniogan' },
};

/** Matches DITO's list to { barangays: [codes], unsure: ["name, town"], unsureTowns: [codes] }. places: from readPlaces() in names.js. */
export function matchDito(list, { towns, findBarangay, findTowns }) {
  const barangays = new Set();
  const unsure = [];
  const unsureTowns = new Set();
  for (const [area, name, all] of list) {
    // If another town with this name has more of the barangays, the list has it in the wrong area.
    const has = (code) => all.filter((one) => findBarangay(one, code)).length;
    const here = findTowns(name, DITO_AREAS[area]);
    const [town] = findTowns(name).sort((a, b) => has(b) - has(a) || here.includes(b) - here.includes(a));
    if (!town) throw new Error(`Unknown town ${name}`);
    for (const written of all) {
      const one = DITO_SPELT[town]?.[written] ?? written;
      const code = findBarangay(one, town) ?? (town === MAKATI && MOVED.has(one) ? findBarangay(one, TAGUIG) : null);
      if (code) barangays.add(code);
      else {
        unsure.push(`${one}, ${towns.get(town).name}`);
        unsureTowns.add(town);
      }
    }
  }
  return { barangays: [...barangays].sort(), unsure, unsureTowns: [...unsureTowns].sort() };
}

const SPELT = { Baliuag: 'Baliwag', Malabanon: 'Malabon', Norzaragay: 'Norzagaray' }; // spellings on TM's list

/** The code of a town named in a list or an article. Fails unless exactly one town matches. */
export function townCode([province, name], { findTowns }) {
  const found = findTowns(SPELT[name] ?? name, province);
  if (found.length !== 1) throw new Error(`${name}, ${province}: ${found.length} matching towns, expected 1`);
  return found[0];
}

const TM_PAGES = { 'tm-metro-manila': 'Metro Manila', 'tm-rizal': 'Rizal', 'tm-north-luzon': '', 'tm-south-luzon': '', 'tm-visayas': '', 'tm-mindanao': '' };
const ONLY = { Polillo: 'Balesin' }; // TM's list only has this island of the town

const page = async (id) => readFileSync(await sourceFile(id), 'utf8');

/** The lists by their ID in networks/5g/ph.json. Each returns { names, codes: [town codes] }, and barangays, unsure or only if it has them. */
export const LISTS = {
  async 'dito-list'(places) {
    const list = readDito(await page('dito'));
    const { barangays, unsure, unsureTowns } = matchDito(list, places);
    const names = new Set(list.flatMap(([area, town, all]) => all.map((one) => `${area} ${town} ${one}`))).size; // one of them is listed twice
    console.log(`DITO's list has ${names} names. ${unsure.length} don't match exactly one barangay:\n  ${unsure.join('; ')}`);
    return { names, codes: barangays.map(places.townOf), barangays, unsure: unsureTowns };
  },
  async 'tm-list'(places) {
    const headings = [];
    for (const [id, province] of Object.entries(TM_PAGES)) headings.push(...readTm(await page(id), province));
    const only = headings.filter(([, name]) => ONLY[name]).map((heading) => [townCode(heading, places), ONLY[heading[1]]]);
    return { names: headings.length, codes: headings.map((heading) => townCode(heading, places)), only: Object.fromEntries(only) };
  },
};
