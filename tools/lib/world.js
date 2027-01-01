// networks/world.json, the list of the networks outside of the Philippines, in the form that the tools need. The list is the gate: a code that is not on it
// is never shown.

import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { readJson } from './files.js';
import { root } from './sources.js';

/** The id of a network is its name in simple letters, so the same name on two sides of a border is one network and one button. */
export const idOf = (name) => name.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replaceAll('&', ' and ').replaceAll('+', ' plus ').split(/[^a-z0-9]+/).filter(Boolean).join('-');

const inOrder = new Intl.Collator('en', { sensitivity: 'base', numeric: true }).compare;

/**
 * { networks: [{ id, name }], in alphabetical order. codes: [{ mcc, mnc, network, line }], where network is a place in networks, and a code that two networks
 * share is there twice. lines: for each line of the list the countries where its codes are used. leftOut: the countries where a war is fought }.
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

/** How often the estimate was right, from proof/world.js: { others, number: { DE: 7 }, range: [...], never: [...] }, in tenths, for the countries of the list.
 *  Null while nobody has made that file. */
export function readTested({ lines }, path = join(root, 'networks/world-tested.json')) {
  if (!existsSync(path)) return null;
  const { others, countries } = readJson(path);
  const ours = new Set(lines.flat());
  const those = (show) => Object.entries(countries).filter(([code, one]) => one.show === show && ours.has(code));
  return { others, number: Object.fromEntries(those('number').map(([code, { right }]) => [code, Math.round(right * 10)])), range: those('range').map(([code]) => code), never: those('never').map(([code]) => code) };
}
