// Reads networks/world.json, the list of networks outside the Philippines. Codes that aren't on the list are never shown.

import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { readJson } from './files.js';
import { root } from './sources.js';

/** The ID of a network is its name in plain letters, so the same name on both sides of a border is one network with one button. */
export const idOf = (name) => name.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replaceAll('&', ' and ').replaceAll('+', ' plus ').split(/[^a-z0-9]+/).filter(Boolean).join('-');

const inOrder = new Intl.Collator('en', { sensitivity: 'base', numeric: true }).compare;

/**
 * Returns:
 * networks  [{ id, name }], in alphabetical order
 * codes     [{ mcc, mnc, network, line }], where network is an index into networks. A code shared by two networks is there twice
 * lines     for each entry of the list, the countries where its codes are used
 * leftOut   countries where networks aren't shown because of an armed conflict or attacks on cell towers
 */
export function readWorld(list = readJson(root, 'networks/world.json')) {
  const names = new Map(list.networks.map(({ name }) => [idOf(name), name]));
  const networks = [...names].map(([id, name]) => ({ id, name })).sort((a, b) => inOrder(a.name, b.name));
  const placeOf = new Map(networks.map(({ id }, n) => [id, n]));
  return {
    networks,
    codes: list.networks.flatMap(({ name, codes }, line) => codes.map((code) => { const [mcc, mnc] = code.split('-').map(Number); return { mcc, mnc, network: placeOf.get(idOf(name)), line }; })),
    lines: list.networks.map(({ countries }) => countries),
    leftOut: Object.keys(list.leftOut.countries),
  };
}

/** The accuracy per country from proof/world.js, in tenths: { others, number: { DE: 7 }, range: [...], never: [...] }. Only has countries on
 *  the list. Null if the file doesn't exist. */
export function readTested({ lines }, path = join(root, 'networks/world-tested.json')) {
  if (!existsSync(path)) return null;
  const { others, countries } = readJson(path);
  const ours = new Set(lines.flat());
  const those = (show) => Object.entries(countries).filter(([code, one]) => one.show === show && ours.has(code));
  return { others, number: Object.fromEntries(those('number').map(([code, { right }]) => [code, Math.round(right * 10)])), range: those('range').map(([code]) => code), never: those('never').map(([code]) => code) };
}
