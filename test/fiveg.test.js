// Tests for the 5G tools: matching place names to codes, reading the networks' lists, and grouping speed tests.
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { MIN_PEOPLE, groupTests, networkFinder, readSources } from '../tools/fiveg.js';
import { readJson, writeJson } from '../tools/lib/files.js';
import { matchDito, readDito, readTm, townCode } from '../tools/lib/lists.js';
import { readPlaces } from '../tools/lib/names.js';
import { isFresh, monthsBetween } from '../tools/lib/netztest.js';
import { root } from '../tools/lib/sources.js';

const work = mkdtempSync(join(tmpdir(), 'mobile-signal-map-'));
after(() => rmSync(work, { recursive: true }));

// Real places with made-up shapes.
const TOWNS = {
  '0401031000': ['Talisay', 'Batangas', [['0401031001', 'Aya'], ['0401031012', 'Poblacion Barangay 1']]],
  '0730600000': ['City of Cebu', 'Cebu', [['0730600064', 'Sambag I'], ['0730600069', 'San Roque', 'Ciudad']]],
  '0702250000': ['City of Talisay', 'Cebu', [['0702250001', 'Biasong'], ['0702250002', 'Bulacao'], ['0702250022', 'San Isidro']]],
  '1380100000': ['City of Caloocan', 'Metro Manila', [['1380100177', 'Barangay 176-A'], ['1380100178', 'Barangay 176-B']]],
  '1380300000': ['City of Makati', 'Metro Manila', [['1380300001', 'Bangkal'], ['1380300020', 'Poblacion']]],
  '1381500000': ['City of Taguig', 'Metro Manila', [['1381500030', 'Cembo']]],
};
const LIST = Object.entries(TOWNS).sort(); // sorted, because objects put integer-like keys before those with a leading zero
const box = (i) => [121 + i, 14, 121.5 + i, 14.5];
const provinces = [...new Set(Object.values(TOWNS).map(([, province]) => province))];
writeJson(join(work, 'towns.json'), { provinces, towns: LIST.map(([code, [name, province]], i) => [code, name, provinces.indexOf(province), box(i), name.startsWith('City of') ? [`${name.slice(8)} City`] : []]) });
writeJson(join(work, 'names.json'), Object.fromEntries(LIST.map(([code, [, , barangays]]) => [code, barangays])));
LIST.forEach(([code, [name, , barangays]], i) => {
  const [west, south, east, north] = box(i);
  writeJson(join(work, `town/${code}.json`), { code, name, shapes: { features: [{ id: barangays[0][0], geometry: { type: 'Polygon', coordinates: [[[west, south], [east, south], [east, north], [west, north], [west, south]]] } }] } });
});
const places = readPlaces(work);
const [CEBU, SAMBAG, CALOOCAN, MAKATI, TAGUIG] = ['0730600000', '0730600064', '1380100000', '1380300000', '1381500000'];

test('names only match if exactly one place fits', () => {
  assert.equal(places.findBarangay('Sambag I', CEBU), SAMBAG);
  assert.equal(places.findBarangay('Barangay Sambag I (Pob.)', CEBU), SAMBAG);
  assert.equal(places.findBarangay('Ciudad', CEBU), '0730600069'); // old name
  assert.equal(places.findBarangay('Barangay 176', CALOOCAN), null); // split into six
  assert.equal(places.findBarangay('Barangay', MAKATI), null);
  assert.equal(townCode(['Batangas', 'Talisay'], places), '0401031000');
  assert.throws(() => townCode([undefined, 'Talisay'], places), /2 matching towns/);
  assert.throws(() => townCode(['Batangas', 'Bangkerohan'], places), /0 matching towns/);
});

test('DITO list: fixes wrong areas and moved barangays, and keeps unclear names separate', () => {
  const list = [['batangas', 'Talisay', ['Biasong', 'Bulacao', 'San Isidro']], ['metro_manila', 'Makati City', ['Bangkal', 'Cembo', 'Pobalcion']], ['metro_manila', 'Caloocan', ['Barangay 176']]];
  const { barangays, unsure, unsureTowns } = matchDito(list, places);
  assert.deepEqual([...new Set(barangays.map(places.townOf))], ['0702250000', MAKATI, TAGUIG]);
  assert.ok(barangays.includes('1380300020')); // typo in the list for Poblacion
  assert.deepEqual([unsure, unsureTowns], [['Barangay 176, City of Caloocan'], [CALOOCAN]]);
});

test('parses the list pages by their headings', () => {
  const dito = '<div class="tab-pane fade" id="cavite" role="tabpanel"><button><div>Imus</div>\n <i class="toggle"></i></button><p class="list-block__title">Toclong I-A</p><p class="list-block__title"> </p>';
  assert.deepEqual(readDito(dito), [['cavite', 'Imus', ['Toclong I-A']]]);
  const tm = '<p style="font-size: 24px;"><strong>Cebu</strong></p><p style="color: yellow; font-size: 22px;"><strong>Cebu (Capital)</strong></p><ul><li>A street</li></ul>';
  assert.deepEqual(readTm(tm), [['Cebu', 'Cebu (Capital)']]);
});

test('sources: dates and places are converted, and a changed list is an error', async () => {
  const news = { id: 'news', network: 'globe', kind: 'news', publisher: 'A paper', title: 'Not for the page', url: 'https://a.example', date: '2026-06-14', towns: [['Metro Manila', 'Makati']], provinces: ['Cebu'], note: 'Nor this' };
  const list = { id: 'a-list', network: 'dito', kind: 'list', url: 'https://b.example', since: '2025-03', names: 3 };
  const lists = { 'a-list': async () => ({ names: 3, codes: [CEBU], barangays: [SAMBAG], unsure: [] }) };
  assert.deepEqual(JSON.parse(JSON.stringify(await readSources([news, list], places, lists))), [
    { id: 'news', network: 'globe', kind: 'news', publisher: 'A paper', url: 'https://a.example', month: '2026-06', towns: [MAKATI], provinces: ['Cebu', 'Metro Manila'] },
    { id: 'a-list', network: 'dito', kind: 'list', url: 'https://b.example', month: '2025-03', barangays: [SAMBAG], unsure: [], towns: [CEBU], provinces: ['Cebu'] },
  ]);
  await assert.rejects(readSources([{ ...list, names: 4 }], places, lists), /3 names, expected 4/);
  await assert.rejects(readSources([{ ...news, provinces: ['Quezon City'] }], places, lists), /unknown province Quezon City/);
});

test('network of a test comes from its code, its name or the SIM', () => {
  const networkOf = networkFinder(readJson(root, 'networks/ph.json').networks);
  assert.equal(networkOf({ network: '515-66', name: 'SMART', sim: '515-02' }), 'dito');
  assert.equal(networkOf({ network: null, name: 'GLOBE | Telekom.de', sim: '262-01' }), 'globe');
  assert.equal(networkOf({ network: null, name: 'SUN', sim: null }), 'smart');
  assert.equal(networkOf({ network: null, name: null, sim: '515-05' }), 'smart');
  assert.equal(networkOf({ network: null, name: null, sim: '262-01' }), 'unknown'); // roaming, could be on any network
  assert.equal(networkOf({ network: null, name: null, sim: null }), 'unknown');
  assert.equal(networkOf({ network: '502-19', name: 'TuneTalk', sim: '515-02' }), null); // Malaysian network
});

test('tests are grouped by barangay with the newest month, except in sparsely populated ones', () => {
  const one = { network: 'smart', month: '2022-01', lon: 123.2, lat: 14.2 };
  const [many, few] = [() => MIN_PEOPLE, () => MIN_PEOPLE - 1];
  const tests = [one, { ...one, month: '2024-10' }, { ...one, month: '2023-01' }, { ...one, network: 'unknown' }];
  assert.deepEqual(groupTests(tests, places, many), { [CEBU]: { [SAMBAG]: { smart: '2024-10', unknown: '2022-01' } } });
  assert.deepEqual(groupTests([one], places, few), {});
  assert.deepEqual(groupTests([{ ...one, network: null }, { ...one, lon: 116.13, lat: 6.03 }], places, many), {}); // other network, other country
});

test('incomplete months are downloaded again, at most once a day', () => {
  assert.deepEqual(monthsBetween('2020-11', '2021-02'), ['2020-11', '2020-12', '2021-01', '2021-02']);
  const fresh = (taken, now) => isFresh('2026-12', Date.parse(taken), Date.parse(now));
  assert.equal(fresh('2026-12-30', '2026-12-30T12:00'), true);
  assert.equal(fresh('2026-12-30', '2027-01-08'), false);
  assert.equal(fresh('2027-01-03', '2027-06-01'), true);
});

test('networks/5g/ph.json: sources have a known network, link and month, and none is a restricted website', () => {
  const { read, sources, lists, closed } = readJson(root, 'networks/5g/ph.json');
  const networks = readJson(root, 'networks/ph.json').networks.map(({ id }) => id);
  assert.match(read, /^\d{4}-\d\d-\d\d$/);
  assert.deepEqual(Object.keys(lists), networks);
  assert.ok(Object.entries(closed).every(([network, why]) => networks.includes(network) && ['list', 'website'].includes(why)));
  assert.equal(new Set(sources.map(({ id }) => id)).size, sources.length);
  for (const { id, network, kind, url, title, date, since, names, towns = [], provinces = [] } of sources) {
    assert.ok(networks.includes(network) && ['list', 'streets', 'news', 'share'].includes(kind) && title, id);
    assert.match(url, /^https:\/\/(?!(www\.)?(smart|globe)\.com\.ph)/, id);
    if (since) assert.ok(/^\d{4}-\d\d$/.test(since) && names > 0 && !date, id);
    else assert.ok(/^\d{4}-\d\d-\d\d$/.test(date) && date <= read && towns.length + provinces.length > 0, id);
  }
});
