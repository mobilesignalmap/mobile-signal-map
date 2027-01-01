import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { hexAreas, parseArea } from '../core/area.js';
import { labelOf } from '../core/label.js';
import { brandsOf, plmn } from '../core/networks.js';
import * as rules from '../core/rules.js';
import { isToken, makeToken, newSecret } from '../core/token.js';
import { levelOf, voteOf } from '../core/vote.js';
import { dayNumber, monthOfWeek, weekOf, weekOfDay } from '../core/week.js';

const json = (path) => JSON.parse(readFileSync(new URL(`../${path}`, import.meta.url)));
const spec = json('spec/vectors.json');
const ph = json('networks/ph.json');

test('the worked examples in spec/vectors.json still hold', async () => {
  assert.deepEqual(JSON.parse(JSON.stringify({ ...rules })), spec.rules);
  for (const { date, week } of spec.weeks) assert.equal(weekOf(date), week, date);
  for (const { lat, lon, areas } of spec.areas) assert.deepEqual(hexAreas(lat, lon), areas);
  for (const t of spec.tokens) assert.equal(await makeToken(t.secret, t.area, t.network), t.token);
  for (const { tech, dbm, level } of spec.levels) assert.equal(levelOf(tech, dbm), level, `${tech} ${dbm}`);
  for (const { visits, vote } of spec.votes) assert.deepEqual(voteOf(visits), vote);
});

test('weeks run from Monday to Sunday and the month is the one most of the week is in', () => {
  assert.equal(weekOf('2026-12-28'), weekOf('2027-01-03'));
  assert.equal(weekOf('2027-01-04'), weekOf('2027-01-03') + 1);
  assert.equal(monthOfWeek(weekOf('2026-12-29')), '2026-12');
  assert.equal(monthOfWeek(weekOf('2027-02-01')), '2027-02');
  assert.equal(weekOfDay(dayNumber('1970-01-01')), 0);
  for (const bad of ['2026-02-30', '2026-13-01', '26-01-01', '', '2026-1-1']) assert.throws(() => weekOf(bad), bad);
});

test('areas: only well-formed ones pass', () => {
  assert.deepEqual(parseArea('ph:0500506012'), { type: 'place', country: 'ph', code: '0500506012' });
  assert.equal(parseArea(hexAreas(14.6, 121)[0]).res, 8);
  assert.equal(parseArea(hexAreas(14.6, 121)[1]).res, 6);
  const small = hexAreas(14.6, 121)[0].slice(3);
  for (const bad of [`h6:${small}`, 'h8:ffffffffffffffff', 'h8:000000000000000', 'PH:0500506012', 'ph:', 'ph:0500506012;', "ph:1'", null, 5]) {
    assert.equal(parseArea(bad), null, String(bad));
  }
});

test('tokens: same phone and area match, everything else differs', async () => {
  const [a, b] = [newSecret(), newSecret()];
  assert.notEqual(a, b);
  const token = await makeToken(a, 'ph:0500506012', 'globe');
  assert.ok(isToken(token));
  assert.equal(token, await makeToken(a, 'ph:0500506012', 'globe'));
  for (const other of [[b, 'ph:0500506012', 'globe'], [a, 'ph:0500506013', 'globe'], [a, 'ph:0500506012', 'smart']]) {
    assert.notEqual(token, await makeToken(...other));
  }
  await assert.rejects(makeToken('short', 'ph:0500506012', 'globe'));
});

test('Philippine networks: codes and brands', () => {
  assert.equal(plmn('51502'), '515-02');
  for (const [code, id] of [['51502', 'globe'], ['515-03', 'smart'], ['51505', 'smart'], ['51566', 'dito'], ['51501', null], ['310260', null], ['', null]]) {
    assert.equal(ph.networks.find(({ codes }) => codes.includes(plmn(code)))?.id ?? null, id, code);
  }
  assert.deepEqual(ph.satellite, ['515-01']); // never counts, so no network has it
  assert.equal(brandsOf(ph).find((b) => b.brand === 'TNT').network, 'smart');
  assert.equal(brandsOf(ph).find((b) => b.brand === 'TM').network, 'globe');
  assert.equal(new Set(brandsOf(ph).map((b) => b.brand)).size, brandsOf(ph).length);
});

// n and w in the order none, calls, weak, good
const fresh = (n, more = {}) => labelOf({ n, w: n, short: false, ...more });

test('answers: the examples in docs/reports.md', () => {
  const cases = [
    ['nobody', fresh([0, 0, 0, 0]), 'few', null],
    ['four that agree', fresh([4, 0, 0, 0]), 'few', null],
    ['five good', fresh([0, 0, 0, 5]), 'good', 'likely'],
    ['ten good', fresh([0, 0, 0, 10]), 'good', 'strong'],
    ['ten good, all typed', fresh([0, 0, 0, 10], { people: 10 }), 'good', 'likely'],
    ['five with no signal, over ten weeks', fresh([5, 0, 0, 0]), 'none', 'likely'],
    ['five with no signal in one week', fresh([5, 0, 0, 0], { short: true }), 'once', null],
    ['the same, but one says it is usual', fresh([5, 0, 0, 0], { short: true, usual: 1 }), 'none', 'likely'],
    ['8 good, 2 with none over ten weeks', fresh([2, 0, 0, 8]), 'mixed', null],
    ['8 good, 2 with none in one week', fresh([2, 0, 0, 8], { short: true }), 'good', 'hint'],
    ['5 good, 9 with none in one week', fresh([9, 0, 0, 5], { short: true }), 'mixed', null],
    ['5 good, 10 with none in one week', fresh([10, 0, 0, 5], { short: true }), 'once', null],
    ['9 good, 4 weak, 12 with none in one week', fresh([12, 0, 4, 9], { short: true }), 'mixed', null],
    ['4 good, 1 with none in one week', fresh([1, 0, 0, 4], { short: true }), 'mixed', null],
    ['9 good, 1 with none', fresh([1, 0, 0, 9]), 'good', 'likely'],
    ['5 good, 1 weak, 4 none', fresh([4, 0, 1, 5]), 'mixed', null],
    ['7 good, 3 weak', fresh([0, 0, 3, 7]), 'good', 'hint'],
    ['6 good, 4 weak', fresh([0, 0, 4, 6]), 'weak', 'hint'],
    ['calls and texts only', fresh([1, 9, 0, 0]), 'calls', 'strong'],
    ['half calls, half good', fresh([0, 5, 0, 5]), 'weak', 'hint'],
    ['6 calls only, 4 weak', fresh([0, 6, 4, 0]), 'calls', 'hint'],
    ['five old good votes', fresh([0, 0, 0, 5], { w: [0, 0, 0, 2.5] }), 'good', 'hint'],
  ];
  for (const [name, got, label, sure] of cases) assert.deepEqual([got.label, got.sure], [label, sure], name);
});

test('answers: what may never happen, in every mix of up to 60 phones', () => {
  const rank = { none: 0, once: 0, mixed: 1, calls: 1, weak: 2, good: 3 };
  for (const short of [false, true]) for (let none = 0; none <= 12; none++) for (let calls = 0; calls <= 12; calls += 3) for (let weak = 0; weak <= 12; weak += 2) {
    let before = -1;
    for (let good = 0; good <= 24; good++) {
      const all = none + calls + weak + good;
      if (all < rules.MIN_PHONES) continue;
      const mix = `${[none, calls, weak, good]} ${short}`;
      const { label } = fresh([none, calls, weak, good], { short });
      if (label === 'good') assert.ok(none * 2 < all && good > none && good > weak, mix); // never when half had no signal
      if (label === 'good' && !short) assert.ok(none * 5 < all, mix);
      if (label === 'none' || label === 'once') assert.ok(none * 3 >= all * 2, mix); // only when two out of three had none
      const counted = all - (short ? none : 0); // with an outage the others are counted
      if (label === 'weak') assert.ok((calls + (short ? 0 : none)) * 2 <= counted, mix); // "there is signal" needs internet for half
      // Not with an outage: it is only looked for from one in five on, so a good vote more can end that and count the rest again.
      if (!short) assert.ok(rank[label] >= before, `more good votes made it worse: ${mix}`);
      before = rank[label];
    }
  }
});

test('one outage does not grow when the phone comes back later', () => {
  const visits = [{ day: 20800, level: 0, inside: null }, { day: 20821, level: 3, inside: null }];
  assert.deepEqual(voteOf(visits), { day: 20800, level: 0, inside: null, outside: null, showed5g: null });
  assert.equal(voteOf([...visits, { day: 20822, level: 3, inside: null }]).day, 20822);
});

test('one moment on 5G is enough to say so, and without one the vote says nothing, never "no 5G"', () => {
  const day = (n, level, showed5g) => ({ day: n, level, inside: null, showed5g });
  const showed5g = (...visits) => voteOf(visits).showed5g;
  assert.equal(showed5g(day(20816, 3), day(20816, 3, true), day(20817, 2)), true);
  assert.equal(showed5g(day(20816, 3, false), day(20817, 3)), null);
  assert.equal(showed5g(day(20786, 3, true), day(20816, 3)), null); // longer ago than the visits of the vote
  assert.deepEqual(voteOf([day(20816, 3, true), day(20817, 1)]).level, 1); // it does not change the level
});
