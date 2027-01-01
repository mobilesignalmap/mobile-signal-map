// The names on SIM cards and Wi-Fi boxes, and the companies for home internet.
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

test('every SIM and Wi-Fi brand leads to its network, however people write it', () => {
  const wanted = {
    dito: ['DITO', 'dito', 'wowfi', 'DITO Home'],
    globe: ['Globe', 'TM', 'tm sim', 'Touch Mobile', 'GOMO', 'gomo ph', 'Globe At Home prepaid WiFi', 'myfi'],
    smart: ['Smart', 'TNT', 'talk n text', "Talk'N Text", 'talkntext', 'tnt prepaid', 'KiQ', 'Sun', 'sun cellular', 'smartbro', 'Smart Bro', 'PLDT Home WiFi'],
  };
  for (const [network, names] of Object.entries(wanted)) for (const name of names) assert.equal(first(name)?.network, network, name);
});

test('the sentence below a name says why', () => {
  const words = Object.fromEntries(['TNT', 'GOMO', 'DITO Home WoWFi', 'Sun', 'Cherry Prepaid', 'Converge', 'Globe'].map((name) => [name, providerWords(first(name))]));
  assert.deepEqual(words, {
    TNT: 'TNT uses Smart’s network.', GOMO: 'GOMO uses Globe’s network.', 'DITO Home WoWFi': 'DITO Home WoWFi uses DITO’s mobile network.', Sun: 'Sun is now part of Smart.',
    'Cherry Prepaid': 'Cherry Prepaid was discontinued in March 2023.', Converge: 'Home internet', Globe: 'Mobile network',
  });
});

test('a name that two companies share shows both, and the best fit comes first', () => {
  const names = (typed) => findProviders(typed, list).map(({ name }) => name);
  assert.deepEqual(names('PLDT').toSorted(), ['PLDT Home', 'PLDT Home WiFi']);
  assert.equal(names('PLDT')[0], 'PLDT Home');
  assert.deepEqual(names('Globe At Home').slice(0, 2), ['Globe At Home', 'Globe Home Prepaid WiFi']);
  assert.equal(names('sky')[0], 'SKY');
  assert.equal(names('ptt')[0], 'PT&T');
  assert.equal(names('surf2sawa')[0], 'Converge');
});

test('a part of a name is not the name', () => {
  assert.equal(first('Cebu').exact, false);
  assert.equal(first('naic').exact, false);
  assert.equal(first('tnt').exact, true);
});

test('a place is never hidden behind a company with its name', { skip: noData }, () => {
  const towns = json('data/ph/towns.json').towns.map(([, name]) => name.replace(/^City of | City$/g, '').toLowerCase());
  const names = list.flatMap(({ name, also }) => [name, ...also].map((one) => one.toLowerCase()));
  assert.deepEqual(names.filter((name) => towns.includes(name)), []);
});

test('every source is a page for people, and not a file that a website keeps for programs', () => {
  const sources = JSON.stringify([networks, home, json('networks/5g/ph.json')]).match(/https?:[^"\s)]+/g);
  assert.ok(sources.length > 80, `${sources.length}`);
  assert.deepEqual(sources.filter((url) => /\.(txt|xml|json)$/.test(url)), []);
});

test('unknown words find nothing', () => {
  assert.deepEqual(findProviders('verizon', list), []);
  assert.deepEqual(findProviders(' ', list), []);
  assert.deepEqual(findProviders('t', list).some(({ name }) => name === 'PLDT Home'), false);
});

test('a place gets the companies that name its town', () => {
  const { here, wide } = homeProviders(home, { province: 'Batangas', town: 'City of Lipa' });
  assert.deepEqual(here.map(({ name }) => name), ['Galaxy Cable', 'Kabayan Broadband']);
  assert.deepEqual(wide.map(({ name }) => name), ['Converge', 'Globe At Home', 'PLDT Home', 'Starlink']);
  assert.deepEqual(homeProviders(home, { province: 'Batanes', town: 'Basco' }).here, []);
});

test('companies that sell in parts of a province are there too, but not twice', () => {
  const parts = (province, town) => homeProviders(home, { province, town }).parts.map(({ name }) => name);
  assert.deepEqual(parts('Metro Manila', 'City of Marikina'), ['Ignite', 'RED Fiber', 'SKY']);
  assert.deepEqual(parts('Misamis Oriental', 'City of Cagayan De Oro'), []); // both name the city itself
  assert.deepEqual(parts('Batanes', 'Basco'), []);
});
