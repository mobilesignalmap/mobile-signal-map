// The form of networks/world.json, so that a stranger can correct a name in one place and nothing else breaks.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { ownNetworks } from '../../tools/lib/networks.js';
import { idOf, readTested, readWorld } from '../../tools/lib/world.js';
import { root } from '../needs.js';

const text = readFileSync(join(root, 'networks/world.json'), 'utf8');
const list = JSON.parse(text);
const LONGEST = 20; // letters that a button on a small phone can hold

test('a line is a network, with a source and a day', () => {
  const lines = text.split('\n').filter((line) => line.startsWith('  {"name"'));
  assert.equal(lines.length, list.networks.length); // one line each, so that a change is easy to see
  assert.deepEqual(lines.map((line) => JSON.parse(line.replace(/,$/, ''))), list.networks);
  for (const { name, countries, codes, source, checked, note, ...more } of list.networks) {
    const who = `${name}, ${countries}`;
    assert.deepEqual(more, {}, who);
    assert.ok(name === name.trim() && name.length > 0 && name.length <= LONGEST, `${who}: a name has 1 to ${LONGEST} letters`);
    assert.match(idOf(name), /^[a-z0-9]+(-[a-z0-9]+)*$/, who);
    assert.ok(countries.length && countries.every((country) => /^[A-Z]{2}$/.test(country)), `${who}: countries have two large letters`);
    assert.ok(codes.length && codes.every((code) => /^[2-7]\d\d-(0|[1-9]\d{0,2})$/.test(code)), `${who}: a code is written 262-1, without zeros in front`);
    assert.match(source, /^(https?:\/\/\S+$|seen on phones, RTR-Netztest, 20\d\d-\d\d)/, `${who}: where can we see the name?`);
    assert.ok(/^20\d\d-\d\d-\d\d$/.test(checked) && !Number.isNaN(Date.parse(checked)) && checked >= '2026-12-01', `${who}: when did somebody look?`);
    assert.ok(note === undefined || note.length > 10, who);
  }
});

test('the lines stand in the order of the names', () => {
  const { compare } = new Intl.Collator('en', { sensitivity: 'base', numeric: true });
  const names = list.networks.map(({ name }) => name);
  const wrong = names.findIndex((name, i) => i && compare(names[i - 1], name) > 0);
  assert.equal(wrong, -1, `${names[wrong - 1]} or ${names[wrong]} is not in its place: they stand next to each other, and the list goes by the alphabet`);
});

test('the same name is written in the same way everywhere, because it is one network on the map', () => {
  for (const [id, some] of Map.groupBy(list.networks, ({ name }) => idOf(name))) assert.equal(new Set(some.map(({ name }) => name)).size, 1, `${id}: ${some.map(({ name }) => name)}`);
});

test('a code stands in one line, or in two with a note that says who shares it', () => {
  const lines = Map.groupBy(list.networks.flatMap((line) => line.codes.map((code) => ({ ...line, code }))), ({ code }) => code);
  for (const [code, some] of lines) {
    if (some.length === 1) continue;
    assert.ok(some.length === 2 && idOf(some[0].name) !== idOf(some[1].name), `${code}: ${some.map(({ name }) => name)}`);
    assert.ok(some.every(({ note }) => note), `${code} stands in the lines ${some.map(({ name }) => name).join(' and ')} without a note`);
  }
});

test('no code of a country at war, of one from which Ookla gives out no tests, or of the Philippines, which has a list of its own', () => {
  for (const part of [list.leftOut, list.untested]) assert.ok(part.why.length > 40);
  const refused = new Set([...Object.values(list.leftOut.countries), ...Object.values(list.untested.countries), 515]);
  for (const { name, codes } of list.networks) for (const code of codes) assert.ok(!refused.has(Number(code.split('-')[0])), `${code} ${name}`);
  const countries = new Set([...Object.keys(list.leftOut.countries), ...Object.keys(list.untested.countries), 'PH']);
  for (const { name, countries: some } of list.networks) assert.deepEqual(some.filter((one) => countries.has(one)), [], name);
});

test('a network that we left out on purpose has a reason and a source, and does not come back under its name or its code', () => {
  assert.ok(list.notListed.why.length > 40);
  for (const { name, countries, codes, why, source, ...more } of list.notListed.networks) {
    assert.deepEqual(more, {}, name);
    assert.ok(why.length > 40 && /^https:\/\/\S+$/.test(source), name);
    const here = list.networks.filter((one) => one.countries.some((country) => countries.includes(country)));
    assert.deepEqual(here.filter((one) => idOf(one.name) === idOf(name) || one.codes.some((code) => codes.includes(code))), [], name);
  }
  assert.ok(list.notListed.networks.some(({ name }) => name === 'FirstNet')); // only for first responders
});

test('a note says why, and does not point to lists that are not in the file or tell how it was made', () => {
  for (const { name, note = '' } of list.networks) assert.doesNotMatch(note, /\bsee "?(closed|unsure)|taken out|by mistake|not on the list and|\blead\b/i, name);
});

test('what the tools make of it: one network for each name, and each code with its line', () => {
  const line = (name, countries, codes) => ({ name, countries, codes, source: 'https://example.org/', checked: '2026-12-31' });
  const { networks, codes, lines, leftOut } = readWorld({
    leftOut: { countries: { YE: 421 } }, networks: [line('Vodafone', ['DE'], ['262-2', '262-4']), line('AT&T', ['US'], ['310-410']), line('+Móvil', ['PA'], ['714-1']), line('Vodafone', ['NL'], ['204-4'])],
  });
  assert.deepEqual(networks, [{ id: 'plus-movil', name: '+Móvil' }, { id: 'at-and-t', name: 'AT&T' }, { id: 'vodafone', name: 'Vodafone' }]);
  assert.deepEqual(codes, [{ mcc: 262, mnc: 2, network: 2, line: 0 }, { mcc: 262, mnc: 4, network: 2, line: 0 }, { mcc: 310, mnc: 410, network: 1, line: 1 }, { mcc: 714, mnc: 1, network: 0, line: 2 }, { mcc: 204, mnc: 4, network: 2, line: 3 }]);
  assert.deepEqual([lines, leftOut], [[['DE'], ['US'], ['PA'], ['NL']], ['YE']]);
});

test('the list of the world is not taken for a country of ours', () => {
  assert.ok(ownNetworks().every(({ country }) => /^[a-z]{2}$/.test(country)));
});

test('how often the estimate was right: only countries of the list, in tenths', () => {
  const { others, number, range, never } = readTested(readWorld());
  assert.ok(others.length === 2 && others[0] <= others[1] && others.every((one) => one > 0 && one <= 10));
  for (const [country, right] of Object.entries(number)) assert.ok(Number.isInteger(right) && right >= 0 && right <= 10, country);
  const all = [...Object.keys(number), ...range, ...never];
  assert.equal(new Set(all).size, all.length);
  const ours = new Set(list.networks.flatMap(({ countries }) => countries));
  assert.deepEqual(all.filter((country) => !ours.has(country)), []);
  // The page has a sentence for each kind, and in each is every country of the file.
  const { countries } = JSON.parse(readFileSync(join(root, 'networks/world-tested.json'), 'utf8'));
  for (const [kind, some] of Object.entries({ number: Object.keys(number), range, never })) {
    assert.deepEqual([...some].sort(), Object.keys(countries).filter((country) => countries[country].show === kind && ours.has(country)).sort());
    assert.ok(some.length > 0, kind);
  }
});
