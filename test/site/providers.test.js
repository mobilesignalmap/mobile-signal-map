// Tests for searching SIM and Wi-Fi brands and home internet providers.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { findProviders, homeProviders, providerList, providerWords } from '../../site/js/providers.js';
import { noData, root } from '../needs.js';
import { speak } from './speak.js';

await speak('map');

const json = (file) => JSON.parse(readFileSync(join(root, file)));
const networks = json('networks/ph.json');
const home = json('networks/home/ph.json');
const list = providerList(networks, home);
const first = (typed) => findProviders(typed, list)[0];

test('SIM and Wi-Fi brands lead to their network in any common spelling', () => {
  const wanted = {
    dito: ['DITO', 'dito', 'wowfi', 'DITO Home'],
    globe: ['Globe', 'TM', 'tm sim', 'Touch Mobile', 'GOMO', 'gomo ph', 'Globe At Home prepaid WiFi', 'myfi'],
    smart: ['Smart', 'TNT', 'talk n text', "Talk'N Text", 'talkntext', 'tnt prepaid', 'KiQ', 'Sun', 'sun cellular', 'smartbro', 'Smart Bro', 'PLDT Home WiFi'],
  };
  for (const [network, names] of Object.entries(wanted)) for (const name of names) assert.equal(first(name)?.network, network, name);
});

test('the line below a name explains the match', () => {
  const words = Object.fromEntries(['TNT', 'GOMO', 'DITO Home WoWFi', 'Sun', 'Cherry Prepaid', 'Converge', 'Globe'].map((name) => [name, providerWords(first(name))]));
  assert.deepEqual(words, {
    TNT: 'TNT uses Smart’s network.', GOMO: 'GOMO uses Globe’s network.', 'DITO Home WoWFi': 'DITO Home WoWFi uses DITO’s mobile network.', Sun: 'Sun is now part of Smart.',
    'Cherry Prepaid': 'Cherry Prepaid was discontinued in March 2023.', Converge: 'Home internet', Globe: 'Mobile network',
  });
});

test('shared names return all matches, best one first', () => {
  const names = (typed) => findProviders(typed, list).map(({ name }) => name);
  assert.deepEqual(names('PLDT').toSorted(), ['PLDT Home', 'PLDT Home WiFi']);
  assert.equal(names('PLDT')[0], 'PLDT Home');
  assert.deepEqual(names('Globe At Home').slice(0, 2), ['Globe At Home', 'Globe Home Prepaid WiFi']);
  assert.equal(names('sky')[0], 'SKY');
  assert.equal(names('ptt')[0], 'PT&T');
  assert.equal(names('surf2sawa')[0], 'Converge');
});

test('partial matches are not exact', () => {
  assert.equal(first('Cebu').exact, false);
  assert.equal(first('naic').exact, false);
  assert.equal(first('tnt').exact, true);
});

test('no provider has the same name as a town', { skip: noData }, () => {
  const towns = json('data/ph/towns.json').towns.map(([, name]) => name.replace(/^City of | City$/g, '').toLowerCase());
  const names = list.flatMap(({ name, also }) => [name, ...also].map((one) => one.toLowerCase()));
  assert.deepEqual(names.filter((name) => towns.includes(name)), []);
});

test('sources are web pages, not data files', () => {
  const sources = JSON.stringify([networks, home, json('networks/5g/ph.json')]).match(/https?:[^"\s)]+/g);
  assert.ok(sources.length > 80, `${sources.length}`);
  assert.deepEqual(sources.filter((url) => /\.(txt|xml|json)$/.test(url)), []);
});

test('unknown words return nothing', () => {
  assert.deepEqual(findProviders('verizon', list), []);
  assert.deepEqual(findProviders(' ', list), []);
  assert.deepEqual(findProviders('t', list).some(({ name }) => name === 'PLDT Home'), false);
});

test('a place lists the providers that serve its town', () => {
  const { here, wide } = homeProviders(home, { province: 'Batangas', town: 'City of Lipa' });
  assert.deepEqual(here.map(({ name }) => name), ['Galaxy Cable', 'Kabayan Broadband']);
  assert.deepEqual(wide.map(({ name }) => name), ['Converge', 'Globe At Home', 'PLDT Home', 'Starlink']);
  assert.deepEqual(homeProviders(home, { province: 'Batanes', town: 'Basco' }).here, []);
});

test('providers that serve parts of a province are listed once', () => {
  const parts = (province, town) => homeProviders(home, { province, town }).parts.map(({ name }) => name);
  assert.deepEqual(parts('Metro Manila', 'City of Marikina'), ['Ignite', 'RED Fiber', 'SKY']);
  assert.deepEqual(parts('Misamis Oriental', 'City of Cagayan De Oro'), []); // both list the city itself
  assert.deepEqual(parts('Batanes', 'Basco'), []);
});
