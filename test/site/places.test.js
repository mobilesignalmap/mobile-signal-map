// Finding a place by its name or by a position, with a few made-up towns.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { barangayAt, distance, makeList, readTowns, search, townCodes, townsAround } from '../../site/js/places.js';
import { DATA } from './small-data.js';

const towns = readTowns(DATA['ph/towns.json']);

test('search: accents, dots, short forms and word order do not matter', () => {
  const list = makeList(towns, DATA['ph/names.json']);
  const first = (typed) => search(list, typed)[0]?.code;
  for (const typed of ['bagong abre legazpi', 'BAGONG ABRE, Legazpi City, Albay', 'legazpi bagong', 'Brgy. 48 Bagong Abre', 'barangay bagong abre']) assert.equal(first(typed), '0500506001', typed);
  for (const typed of ['santo nino', 'Sto. Niño', 'STO NINO naga']) assert.equal(first(typed), '0501724002', typed);
  for (const typed of ['Naga', 'naga city', 'City of Naga', 'lungsod ng naga']) assert.equal(first(typed), '0501724000', typed);
  for (const typed of ['tabuco', 'Tabuco Centro, Naga']) assert.equal(first(typed), '0501724002', `an old name: ${typed}`);
  assert.equal(first('sta cruz poblacion'), '0501735001');
  assert.equal(first('quezon city'), '1381300000', 'the city before a barangay called Quezon');
  assert.equal(first('manila city'), '1380600000', 'the city before a town called Manila');
  assert.equal(first('tondo'), '1380600000', 'an old or everyday name');
  assert.equal(first('barangay 1 manila'), '1380601001', 'in Manila before elsewhere in Metro Manila');
  assert.equal(first('Midsayap, North Cotabato'), '1204711000', 'a province by its old name');
  assert.equal(first('quezon city ncr'), '1381300000');
  for (const typed of ["T'Boli", 'tboli', 't boli', 'Tboli, Tawitawi']) assert.equal(first(typed), '1907005000', typed);
  for (const typed of ['', 'barangay', 'city of', '...', 'zzz', 'isidro abre']) assert.deepEqual(search(list, typed), [], typed);
});

test('search: a name that several places share gives all of them, with town and province', () => {
  const found = search(makeList(towns, DATA['ph/names.json']), 'san isidro');
  assert.deepEqual(found.map(({ name, town }) => [name, town.name, town.province]), [
    ['San Isidro', 'City of Legazpi', 'Albay'],
    ['San Isidro', 'City of Naga', 'Camarines Sur'],
  ]);
  assert.equal(search(makeList(towns, null), 'san')[0].name, 'San José', 'cities and towns can be found before the barangays are there');
});

test('every barangay code leads to its city or town, also in Manila', () => {
  const town = (code) => townCodes(code).find((one) => towns.has(one));
  for (const [code, expected] of [['0500506001', '0500506000'], ['0500506000', '0500506000'], ['1380601001', '1380600000'], ['1380600000', '1380600000']]) assert.equal(town(code), expected);
});

test('a position is in the barangay around it, or in one close by, and never in one far away', () => {
  const files = [DATA['ph/town/0500506000.json'], DATA['ph/town/0501724000.json']];
  const at = (lon, lat) => barangayAt([lon, lat], files);
  assert.equal(at(123.01, 13.01), '0500506001');
  assert.equal(at(123.021, 13.01), '0500506002');
  assert.equal(at(123.19, 13.01), '0501724001', 'the second island');
  assert.equal(at(123.01, 12.997), '0500506001', 'on a pier, 330 m from the land');
  assert.equal(at(123.01, 12.99), null, '1.1 km out at sea');
  assert.ok(distance([123.03, 13.01], files[0].shapes.features[1].geometry) > 0.1, 'in the hole');
  assert.ok(Math.abs(distance([123.01, 12.99], files[0].shapes.features[0].geometry) - 1.112) < 0.001);
  assert.deepEqual(townsAround([123.01, 12.997], towns).map(({ code }) => code), ['0500506000']);
  assert.deepEqual(townsAround([106.8, -6.2], towns), []);
});
