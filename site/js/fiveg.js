// 5G at a place. Two kinds of facts are kept apart: 5G detected on a phone, and 5G published by a network. With neither,
// it's unknown. Never show that as "no 5G", and never guess. To withdraw a source, see "For maintainers" in docs/data.md.

import { COUNTRY } from './country.js';
import { readJson } from './files.js';

/**
 * { tests, sources, lists, closed }: 5G detected on phones, 5G published by networks, the URL of each network's list,
 * and the networks whose list isn't used.
 */
export const readFiveg = () => readJson(`data/${COUNTRY}/5g/facts.json`);

const EXACT = { here: 3, other: 2, some: 2, only: 2, town: 2, share: 2, province: 1 };

/**
 * How a source covers a place: here, other (other barangays of this town), some (the same, but some names listed for this
 * town couldn't be matched, and one of them may be this place), only (one island of the town), town, share (of the people
 * in the area), province, or null.
 */
function scopeOf({ kind, barangays = [], unsure = [], only = {}, towns, provinces }, place) {
  if (barangays.includes(place.code)) return 'here';
  if (only[place.townCode]) return 'only';
  if (towns.includes(place.townCode)) return kind !== 'list' || place.kind !== 'barangay' ? 'town' : unsure.includes(place.townCode) ? 'some' : 'other';
  return provinces.includes(place.province) ? (kind === 'share' ? 'share' : 'province') : null;
}

/**
 * 5G at a place: { rows, unnamed, little }. Each network has a row with seen, the newest detection, and said, its most exact
 * source, or the newest of several. unnamed: 5G detected on an unknown network, if none is known.
 * little: at least one network has no detection, and no source that's more exact than the province.
 */
export function factsAt({ tests, sources }, place, networks) {
  const inTown = tests.towns[place.townCode] ?? {};
  const seenOn = (id) => {
    const here = inTown[place.code]?.[id];
    if (here) return { month: here, at: 'here' };
    const month = Object.values(inTown).map((one) => one[id] ?? '').sort().at(-1);
    return month ? { month, at: 'town' } : null;
  };
  const saidBy = (id) => sources.filter(({ network }) => network === id)
    .map((source) => ({ source, scope: scopeOf(source, place) })).filter(({ scope }) => scope)
    .sort((a, b) => EXACT[b.scope] - EXACT[a.scope] || (a.source.month < b.source.month ? 1 : -1))[0] ?? null;
  const rows = networks.map(({ id, name }) => ({ id, name, seen: seenOn(id), said: saidBy(id) }));
  return {
    rows,
    unnamed: rows.some(({ seen }) => seen) ? null : seenOn('unknown'),
    little: rows.some(({ seen, said }) => !seen && (!said || said.scope === 'province')),
  };
}
