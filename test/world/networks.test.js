// Checks the format of networks/world.json, which is edited by contributors.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { ownNetworks } from '../../tools/lib/networks.js';
import { idOf, readTested, readWorld } from '../../tools/lib/world.js';
import { root } from '../needs.js';

const text = readFileSync(join(root, 'networks/world.json'), 'utf8');
const list = JSON.parse(text);
const LONGEST = 20; // characters that fit on a button on a small phone

test('every entry is one line with a network, source and date', () => {
  const lines = text.split('\n').filter((line) => line.startsWith('  {"name"'));
  assert.equal(lines.length, list.networks.length); // one line per entry keeps diffs readable
  assert.deepEqual(lines.map((line) => JSON.parse(line.replace(/,$/, ''))), list.networks);
  for (const { name, countries, codes, source, checked, note, ...more } of list.networks) {
    const who = `${name}, ${countries}`;
    assert.deepEqual(more, {}, who);
    assert.ok(name === name.trim() && name.length > 0 && name.length <= LONGEST, `${who}: name must have 1 to ${LONGEST} characters`);
    assert.match(idOf(name), /^[a-z0-9]+(-[a-z0-9]+)*$/, who);
    assert.ok(countries.length && countries.every((country) => /^[A-Z]{2}$/.test(country)), `${who}: countries must be two-letter codes in capitals`);
    assert.ok(codes.length && codes.every((code) => /^[2-7]\d\d-(0|[1-9]\d{0,2})$/.test(code)), `${who}: codes must look like 262-1, without leading zeros`);
    assert.match(source, /^(https?:\/\/\S+$|seen on phones, RTR-Netztest, 20\d\d-\d\d)/, `${who}: source must be a link that shows the name`);
    assert.ok(/^20\d\d-\d\d-\d\d$/.test(checked) && !Number.isNaN(Date.parse(checked)) && checked >= '2026-12-01', `${who}: checked must be a date like 2026-12-31`);
    assert.ok(note === undefined || note.length > 10, who);
  }
});

test('entries are sorted by name', () => {
  const { compare } = new Intl.Collator('en', { sensitivity: 'base', numeric: true });
  const names = list.networks.map(({ name }) => name);
  const wrong = names.findIndex((name, i) => i && compare(names[i - 1], name) > 0);
  assert.equal(wrong, -1, `not in alphabetical order: ${names[wrong - 1]}, ${names[wrong]}`);
});

test('a network has the same spelling in all entries', () => {
  for (const [id, some] of Map.groupBy(list.networks, ({ name }) => idOf(name))) assert.equal(new Set(some.map(({ name }) => name)).size, 1, `${id}: ${some.map(({ name }) => name)}`);
});

test('a code is used once, or twice with a note about who shares it', () => {
  const lines = Map.groupBy(list.networks.flatMap((line) => line.codes.map((code) => ({ ...line, code }))), ({ code }) => code);
  for (const [code, some] of lines) {
    if (some.length === 1) continue;
    assert.ok(some.length === 2 && idOf(some[0].name) !== idOf(some[1].name), `${code}: ${some.map(({ name }) => name)}`);
    assert.ok(some.every(({ note }) => note), `${code} is shared by ${some.map(({ name }) => name).join(' and ')}, so both need a note`);
  }
});

test('no codes from countries at war, countries without Ookla data, or the Philippines', () => {
  for (const part of [list.leftOut, list.untested]) assert.ok(part.why.length > 40);
  const refused = new Set([...Object.values(list.leftOut.countries), ...Object.values(list.untested.countries), 515]);
  for (const { name, codes } of list.networks) for (const code of codes) assert.ok(!refused.has(Number(code.split('-')[0])), `${code} ${name}`);
  const countries = new Set([...Object.keys(list.leftOut.countries), ...Object.keys(list.untested.countries), 'PH']);
  for (const { name, countries: some } of list.networks) assert.deepEqual(some.filter((one) => countries.has(one)), [], name);
});

test('excluded networks have a reason and source, and are not in the list', () => {
  assert.ok(list.notListed.why.length > 40);
  for (const { name, countries, codes, why, source, ...more } of list.notListed.networks) {
    assert.deepEqual(more, {}, name);
    assert.ok(why.length > 40 && /^https:\/\/\S+$/.test(source), name);
    const here = list.networks.filter((one) => one.countries.some((country) => countries.includes(country)));
    assert.deepEqual(here.filter((one) => idOf(one.name) === idOf(name) || one.codes.some((code) => codes.includes(code))), [], name);
  }
  assert.ok(list.notListed.networks.some(({ name }) => name === 'FirstNet')); // only for first responders
});

test('notes do not refer to other lists or past edits', () => {
  for (const { name, note = '' } of list.networks) assert.doesNotMatch(note, /\bsee "?(closed|unsure)|taken out|by mistake|not on the list and|\blead\b/i, name);
});

test('readWorld() returns one network per name, and every code with its entry', () => {
  const line = (name, countries, codes) => ({ name, countries, codes, source: 'https://example.org/', checked: '2026-12-31' });
  const { networks, codes, lines, leftOut } = readWorld({
    leftOut: { countries: { YE: 421 } }, networks: [line('Vodafone', ['DE'], ['262-2', '262-4']), line('AT&T', ['US'], ['310-410']), line('+Móvil', ['PA'], ['714-1']), line('Vodafone', ['NL'], ['204-4'])],
  });
  assert.deepEqual(networks, [{ id: 'plus-movil', name: '+Móvil' }, { id: 'at-and-t', name: 'AT&T' }, { id: 'vodafone', name: 'Vodafone' }]);
  assert.deepEqual(codes, [{ mcc: 262, mnc: 2, network: 2, line: 0 }, { mcc: 262, mnc: 4, network: 2, line: 0 }, { mcc: 310, mnc: 410, network: 1, line: 1 }, { mcc: 714, mnc: 1, network: 0, line: 2 }, { mcc: 204, mnc: 4, network: 2, line: 3 }]);
  assert.deepEqual([lines, leftOut], [[['DE'], ['US'], ['PA'], ['NL']], ['YE']]);
});

test('networks/world.json is not read as a country file', () => {
  assert.ok(ownNetworks().every(({ country }) => /^[a-z]{2}$/.test(country)));
});

test('accuracy only covers listed countries, in tenths', () => {
  const { others, number, range, never } = readTested(readWorld());
  assert.ok(others.length === 2 && others[0] <= others[1] && others.every((one) => one > 0 && one <= 10));
  for (const [country, right] of Object.entries(number)) assert.ok(Number.isInteger(right) && right >= 0 && right <= 10, country);
  const all = [...Object.keys(number), ...range, ...never];
  assert.equal(new Set(all).size, all.length);
  const ours = new Set(list.networks.flatMap(({ countries }) => countries));
  assert.deepEqual(all.filter((country) => !ours.has(country)), []);
  // The page has a text for each kind, and every country of the file belongs to one.
  const { countries } = JSON.parse(readFileSync(join(root, 'networks/world-tested.json'), 'utf8'));
  for (const [kind, some] of Object.entries({ number: Object.keys(number), range, never })) {
    assert.deepEqual([...some].sort(), Object.keys(countries).filter((country) => countries[country].show === kind && ours.has(country)).sort());
    assert.ok(some.length > 0, kind);
  }
});
