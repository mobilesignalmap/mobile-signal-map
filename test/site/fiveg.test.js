// Tests for the 5G information of a place: the rules in js/fiveg.js, the texts and the data file.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, test } from 'node:test';
import { factsAt } from '../../site/js/fiveg.js';
import { t } from '../../site/js/words.js';
import { noData, root } from '../needs.js';
import { speak } from './speak.js';

await speak('map', 'about');

describe('5G section', { skip: noData }, () => {
  const json = (file) => JSON.parse(readFileSync(join(root, 'data/ph', file), 'utf8'));
  const facts = json('5g/facts.json');
  const words = t('fiveg');
  const NETWORKS = [{ id: 'dito', name: 'DITO' }, { id: 'globe', name: 'Globe' }, { id: 'smart', name: 'Smart' }];
  const city = (townCode, province) => ({ kind: 'city', code: townCode, townCode, province });
  const barangay = (code, townCode, province) => ({ kind: 'barangay', code, townCode, province });
  const LA_HUERTA = barangay('1381000003', '1381000000', 'Metro Manila');
  const at = (place, from = facts) => factsAt(from, place, NETWORKS);
  const said = (place, from) => at(place, from).rows.map(({ said }) => said && [said.scope, said.source.id]);

  test('La Huerta, Parañaque: each network has its own text', () => {
    assert.deepEqual(said(LA_HUERTA), [['other', 'dito-list'], ['share', 'globe-2026-12'], ['share', 'smart-2026-11']]);
    assert.equal(at(LA_HUERTA).little, false);
  });

  test('where 5G was detected, the page names a network or says it is unknown', () => {
    // Roxas City, Tagbilaran and Sagay have 5G tests without a network.
    for (const [code, province] of [['0601914000', 'Capiz'], ['0701242000', 'Bohol'], ['1804523000', 'Negros Occidental']]) assert.match(at(city(code, province)).unnamed.month, /^202\d-\d\d$/, province);
    for (const [town, places] of Object.entries(facts.tests.towns)) {
      for (const place of [city(town, ''), ...Object.keys(places).map((code) => barangay(code, town, '')), barangay('another one', town, '')]) {
        const { rows, unnamed } = at(place);
        assert.ok(unnamed || rows.some(({ seen }) => seen), `${town} ${place.code}`);
      }
    }
  });

  test('detections in the barangay come before the rest of the town, then the newest month counts', () => {
    const tests = { towns: { t: { a: { smart: '2022-05', unknown: '2026-01' }, b: { smart: '2024-10', unknown: '2025-01' }, c: { unknown: '2024-01' } } } };
    const smart = (place) => factsAt({ tests, sources: [] }, place, NETWORKS).rows[2].seen;
    assert.deepEqual(smart(barangay('a', 't')), { month: '2022-05', at: 'here' });
    assert.deepEqual(smart(barangay('c', 't')), { month: '2024-10', at: 'town' });
    assert.deepEqual(smart(city('t')), { month: '2024-10', at: 'town' });
    const alone = { tests: { towns: { t: { a: { unknown: '2026-01' } } } }, sources: [] };
    assert.deepEqual(factsAt(alone, barangay('a', 't'), NETWORKS).unnamed, { month: '2026-01', at: 'here' });
    assert.equal(factsAt({ tests, sources: [] }, barangay('a', 't'), NETWORKS).unnamed, null); // a known network takes priority
  });

  test('all networks follow the same rules: most specific source first, then the newest', () => {
    for (const { id } of NETWORKS) {
      const say = (kind, month, places) => ({ id: `${kind} ${month}`, network: id, kind, month, towns: [], provinces: ['p'], ...places });
      const list = say('list', '2024-04', { towns: ['t'], barangays: ['b'] });
      const [old, now, near, share] = [say('news', '2021-02', { towns: ['t'] }), say('news', '2025-09', { towns: ['t'] }), say('news', '2026-10'), say('share', '2026-11')];
      const word = (sources, place = barangay('b', 't', 'p')) => {
        const found = factsAt({ tests: { towns: {} }, sources }, place, NETWORKS).rows.find((row) => row.id === id).said;
        return found && [found.scope, found.source.id];
      };
      assert.deepEqual(word([old, now, near, share, list]), ['here', 'list 2024-04']);
      assert.deepEqual(word([list, old, now, near], barangay('c', 't', 'p')), ['town', 'news 2025-09']);
      assert.deepEqual(word([list], barangay('c', 't', 'p')), ['other', 'list 2024-04']);
      assert.deepEqual(word([list], city('t', 'p')), ['town', 'list 2024-04']);
      assert.deepEqual(word([now, share]), ['share', 'share 2026-11']);
      assert.deepEqual(word([now, near, list], city('another', 'p')), ['province', 'news 2026-10']);
      assert.equal(word([list, now, share], city('another', 'q')), null);
    }
  });

  test('finds barangays that are spelled differently on the DITO list', () => {
    const PLACES = [['0403404002', '0403404000', 'Laguna'], ['1130700152', '1130700000', 'Davao del Sur'], ['0403403006', '0403403000', 'Laguna'], ['0731300012', '0731300000', 'Cebu'], ['1380300020', '1380300000', 'Metro Manila']];
    for (const [code, town, province] of PLACES) assert.deepEqual(said(barangay(code, town, province))[0], ['here', 'dito-list'], code); // Banaybanay, 19-B, De La Paz, Guizo, Poblacion
  });

  test('unclear names on a list are not shown as "other barangays"', () => {
    const { unsure, towns, barangays } = facts.sources.find(({ id }) => id === 'dito-list');
    assert.ok(unsure.length > 5);
    for (const town of towns) {
      const { province, barangays: all } = json(`town/${town}.json`);
      const missing = all.find(({ code }) => !barangays.includes(code));
      if (missing) assert.equal(said(barangay(missing.code, town, province))[0][0], unsure.includes(town) ? 'some' : 'other', town);
    }
  });

  test('Polillo: says that the TM list only covers Balesin', () => {
    const { said: word } = at(city('0405636000', 'Quezon')).rows[1];
    assert.deepEqual([word.scope, word.source.id, word.source.only['0405636000']], ['only', 'tm-list', 'Balesin']);
    assert.match(words.streets.only, /all on \{only\} Island/);
  });

  test("links the networks' lists if a network has no information for a town", () => {
    assert.equal(at(city('0200901000', 'Batanes')).little, true); // Basco: no information at all
    assert.deepEqual(said(city('0200901000', 'Batanes')), [null, null, null]);
    assert.equal(at(city('0631000000', 'Iloilo')).little, true); // no information from DITO
    assert.deepEqual(Object.keys(words.lists), NETWORKS.map(({ id }) => id));
    assert.deepEqual(Object.keys(facts.lists), NETWORKS.map(({ id }) => id));
    for (const url of Object.values(facts.lists)) assert.match(url, /^https:/);
  });

  test('texts exist for every source, scope and restricted list', () => {
    assert.deepEqual(facts.closed, { globe: 'website', smart: 'list' });
    for (const why of Object.values(facts.closed)) assert.ok(words.closed[why]);
    for (const { id, kind, who, publisher, towns, barangays, only } of facts.sources) {
      assert.ok(words.source[kind] && (publisher || !['news', 'share'].includes(kind)), id);
      if (kind === 'share') assert.ok(words.share[id] && words.shareIn[id], id);
      else for (const scope of ['province', ...(towns.length ? ['town'] : []), ...(barangays ? ['here', 'other', 'some'] : []), ...(only ? ['only'] : [])]) assert.equal(typeof words[who === 'ministry' ? who : kind][scope], 'string', `${kind} ${scope}`);
    }
    assert.deepEqual(Object.keys(words.share).sort(), facts.sources.filter(({ kind }) => kind === 'share').map(({ id }) => id).sort());
  });

  test('works without the DITO list', () => {
    const without = { ...facts, sources: facts.sources.filter(({ id }) => id !== 'dito-list') };
    assert.deepEqual(said(LA_HUERTA, without), [null, ['share', 'globe-2026-12'], ['share', 'smart-2026-11']]);
    assert.equal(without.sources.some(({ barangays }) => barangays), false);
  });

  test('texts do not say that a phone used 5G', () => {
    assert.doesNotMatch(JSON.stringify([words, t('about.parts')]), /used 5G/);
  });

  test('texts do not compare networks, promise coverage or show counts', () => {
    const text = JSON.stringify(words);
    assert.doesNotMatch(text, /\bno 5G|without 5G|coverage|covered|dead zone|\bbest\b|\bworst\b|better|strong/i);
    assert.doesNotMatch(text, /\{(count|all|tests|barangays)\}/);
  });
});
