// What we know about 5G at a place. There are two kinds of facts, and they are never mixed: a phone showed 5G there, or a network says that it has 5G there.
// Where we have neither, we do not know. That is never "no 5G", and we do not guess. To withdraw what a network says, remove its entry from "sources" in
// the file.

import { COUNTRY } from './country.js';
import { readJson } from './files.js';

/** { tests, sources, lists, closed }: what phones did, what networks say, where each network has its list, and which networks do not let us use theirs. */
export const readFiveg = () => readJson(`data/${COUNTRY}/5g/facts.json`);

const EXACT = { here: 3, other: 2, some: 2, only: 2, town: 2, share: 2, province: 1 };

/**
 * What a source says about a place: here, other (barangays of this town), some (the same, but the list has names in this town that we could not match, so
 * one of them may be this place), only (one island of the town), town, share (of the people around), province, or null.
 */
function scopeOf({ kind, barangays = [], unsure = [], only = {}, towns, provinces }, place) {
  if (barangays.includes(place.code)) return 'here';
  if (only[place.townCode]) return 'only';
  if (towns.includes(place.townCode)) return kind !== 'list' || place.kind !== 'barangay' ? 'town' : unsure.includes(place.townCode) ? 'some' : 'other';
  return provinces.includes(place.province) ? (kind === 'share' ? 'share' : 'province') : null;
}

/**
 * What we know about a place: { rows, unnamed, little }. A row for each network has seen, the newest test of a phone, and said, the most exact word of the
 * network, and of two such words the newer one. unnamed is a test on a network we do not know. little: at least one network has no word about this town.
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
