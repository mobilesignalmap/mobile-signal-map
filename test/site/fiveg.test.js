// What the page says about 5G: the rules of js/fiveg.js, the words, and the file with the facts.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, test } from 'node:test';
import { factsAt } from '../../site/js/fiveg.js';
import { t } from '../../site/js/words.js';
import { noData, root } from '../needs.js';
import { speak } from './speak.js';

await speak('map', 'about');

describe('5G', { skip: noData }, () => {
  const json = (file) => JSON.parse(readFileSync(join(root, 'data/ph', file), 'utf8'));
  const facts = json('5g/facts.json');
  const words = t('fiveg');
  const NETWORKS = [{ id: 'dito', name: 'DITO' }, { id: 'globe', name: 'Globe' }, { id: 'smart', name: 'Smart' }];
  const city = (townCode, province) => ({ kind: 'city', code: townCode, townCode, province });
  const barangay = (code, townCode, province) => ({ kind: 'barangay', code, townCode, province });
  const LA_HUERTA = barangay('1381000003', '1381000000', 'Metro Manila');
  const at = (place, from = facts) => factsAt(from, place, NETWORKS);
  const said = (place, from) => at(place, from).rows.map(({ said }) => said && [said.scope, said.source.id]);

  test('La Huerta in Parañaque: each network has its own word', () => {
    assert.deepEqual(said(LA_HUERTA), [['other', 'dito-list'], ['share', 'globe-2026-12'], ['share', 'smart-2026-11']]);
    assert.equal(at(LA_HUERTA).little, false);
  });

  test('where a phone was on 5G, the page never says that nobody knows of any network', () => {
    // Roxas City, Tagbilaran and Sagay: the phone did not say on which network.
    for (const [code, province] of [['0601914000', 'Capiz'], ['0701242000', 'Bohol'], ['1804523000', 'Negros Occidental']]) assert.match(at(city(code, province)).unnamed.month, /^202\d-\d\d$/, province);
    for (const [town, places] of Object.entries(facts.tests.towns)) {
      for (const place of [city(town, ''), ...Object.keys(places).map((code) => barangay(code, town, '')), barangay('another one', town, '')]) {
        const { rows, unnamed } = at(place);
        assert.ok(unnamed || rows.some(({ seen }) => seen), `${town} ${place.code}`);
      }
    }
  });

  test('a phone in this barangay comes before one elsewhere in the town, and the newest month counts', () => {
    const tests = { towns: { t: { a: { smart: '2022-05', unknown: '2026-01' }, b: { smart: '2024-10', unknown: '2025-01' }, c: { unknown: '2024-01' } } } };
    const smart = (place) => factsAt({ tests, sources: [] }, place, NETWORKS).rows[2].seen;
    assert.deepEqual(smart(barangay('a', 't')), { month: '2022-05', at: 'here' });
    assert.deepEqual(smart(barangay('c', 't')), { month: '2024-10', at: 'town' });
    assert.deepEqual(smart(city('t')), { month: '2024-10', at: 'town' });
    const alone = { tests: { towns: { t: { a: { unknown: '2026-01' } } } }, sources: [] };
    assert.deepEqual(factsAt(alone, barangay('a', 't'), NETWORKS).unnamed, { month: '2026-01', at: 'here' });
    assert.equal(factsAt({ tests, sources: [] }, barangay('a', 't'), NETWORKS).unnamed, null); // a known network says more
  });

  test('every network is treated the same: the most exact word first, then the newest', () => {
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

  test('names on DITO’s list that are written in another way still find their barangay', () => {
    const PLACES = [['0403404002', '0403404000', 'Laguna'], ['1130700152', '1130700000', 'Davao del Sur'], ['0403403006', '0403403000', 'Laguna'], ['0731300012', '0731300000', 'Cebu'], ['1380300020', '1380300000', 'Metro Manila']];
    for (const [code, town, province] of PLACES) assert.deepEqual(said(barangay(code, town, province))[0], ['here', 'dito-list'], code); // Banaybanay, 19-B, De La Paz, Guizo, Poblacion
  });

  test('where a name on a list may mean this barangay, the page does not say "other barangays"', () => {
    const { unsure, towns, barangays } = facts.sources.find(({ id }) => id === 'dito-list');
    assert.ok(unsure.length > 5);
    for (const town of towns) {
      const { province, barangays: all } = json(`town/${town}.json`);
      const missing = all.find(({ code }) => !barangays.includes(code));
      if (missing) assert.equal(said(barangay(missing.code, town, province))[0][0], unsure.includes(town) ? 'some' : 'other', town);
    }
  });

  test('Polillo: TM lists only places on one island of the town, and the page says which', () => {
    const { said: word } = at(city('0405636000', 'Quezon')).rows[1];
    assert.deepEqual([word.scope, word.source.id, word.source.only['0405636000']], ['only', 'tm-list', 'Balesin']);
    assert.match(words.streets.only, /all on \{only\} Island/);
  });

  test('the lists of the networks are there wherever one of them has no word about this town', () => {
    assert.equal(at(city('0200901000', 'Batanes')).little, true); // Basco: nothing at all
    assert.deepEqual(said(city('0200901000', 'Batanes')), [null, null, null]);
    assert.equal(at(city('0631000000', 'Iloilo')).little, true); // DITO is missing
    assert.deepEqual(Object.keys(words.lists), NETWORKS.map(({ id }) => id));
    assert.deepEqual(Object.keys(facts.lists), NETWORKS.map(({ id }) => id));
    for (const url of Object.values(facts.lists)) assert.match(url, /^https:/);
  });

  test('there is a word for every source, every case, and every network whose list we may not use', () => {
    assert.deepEqual(facts.closed, { globe: 'website', smart: 'list' });
    for (const why of Object.values(facts.closed)) assert.ok(words.closed[why]);
    for (const { id, kind, who, publisher, towns, barangays, only } of facts.sources) {
      assert.ok(words.source[kind] && (publisher || !['news', 'share'].includes(kind)), id);
      if (kind === 'share') assert.ok(words.share[id] && words.shareIn[id], id);
      else for (const scope of ['province', ...(towns.length ? ['town'] : []), ...(barangays ? ['here', 'other', 'some'] : []), ...(only ? ['only'] : [])]) assert.equal(typeof words[who === 'ministry' ? who : kind][scope], 'string', `${kind} ${scope}`);
    }
    assert.deepEqual(Object.keys(words.share).sort(), facts.sources.filter(({ kind }) => kind === 'share').map(({ id }) => id).sort());
  });

  test('DITO’s list goes away with one entry, and the page still answers', () => {
    const without = { ...facts, sources: facts.sources.filter(({ id }) => id !== 'dito-list') };
    assert.deepEqual(said(LA_HUERTA, without), [null, ['share', 'globe-2026-12'], ['share', 'smart-2026-11']]);
    assert.equal(without.sources.some(({ barangays }) => barangays), false);
  });

  test('a phone "showed" 5G: that it used it is more than we know', () => {
    assert.doesNotMatch(JSON.stringify([words, t('about.parts')]), /used 5G/);
  });

  test('no word compares networks, promises coverage or counts places', () => {
    const text = JSON.stringify(words);
    assert.doesNotMatch(text, /\bno 5G|without 5G|coverage|covered|dead zone|\bbest\b|\bworst\b|better|strong/i);
    assert.doesNotMatch(text, /\{(count|all|tests|barangays)\}/);
  });
});
