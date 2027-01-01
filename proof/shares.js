// Small sums for the tables, and the file with the numbers that we quote.

import { join } from 'node:path';
import { readJson, writeText } from '../tools/lib/files.js';
import { root } from '../tools/lib/sources.js';

export const share = (list, test) => (list.length ? list.filter(test).length / list.length : 0);
export const percent = (part, digits = 0) => `${(part * 100).toFixed(digits)}%`;
export const middle = (list) => list.toSorted((a, b) => a - b)[Math.floor((list.length - 1) / 2)];

/** The average of the two in the middle, or the one. */
export function median(list) {
  const sorted = list.toSorted((a, b) => a - b);
  return (sorted[Math.floor((sorted.length - 1) / 2)] + sorted[Math.floor(sorted.length / 2)]) / 2;
}

/**
 * A share with its 95% range (Wilson), for few places: "67% (59 to 74)". Places of one group are often right or wrong together, for example all of them in one
 * area. With groupOf, which gives the group of a place, they count as fewer: as many as would be equally uncertain if each stood alone.
 */
export function range(list, test, groupOf) {
  const [p, z] = [share(list, test), 1.96];
  if (!list.length) return '-';
  let n = list.length;
  if (groupOf) {
    const pull = [...Map.groupBy(list, groupOf).values()].reduce((sum, some) => sum + (some.filter(test).length - p * some.length) ** 2, 0);
    if (pull > 0) n = Math.min(n, (p * (1 - p) * n ** 2) / pull);
  }
  const mid = (p + z ** 2 / (2 * n)) / (1 + z ** 2 / n);
  const half = (z / (1 + z ** 2 / n)) * Math.sqrt((p * (1 - p)) / n + z ** 2 / (4 * n ** 2));
  return `${percent(p)} (${Math.round((mid - half) * 100)} to ${Math.round((mid + half) * 100)})`;
}

export function show(title, rows) {
  console.log(`\n${title}`);
  console.table(rows);
}

export const numbersFile = join(root, 'proof/numbers.json');

/** Writes the numbers of a script that stand in our words into proof/numbers.json, as they are printed. test/proof.test.js compares them with the words, so that
 *  nobody forgets a sentence when a number changes. */
export function keep(script, numbers) {
  const all = { ...readJson(numbersFile), [script]: numbers };
  const sorted = Object.fromEntries(Object.entries(all).sort(([a], [b]) => (a === 'about' ? -1 : b === 'about' ? 1 : a < b ? -1 : 1)));
  writeText(numbersFile, `${JSON.stringify(sorted, null, 1).replace(/\[\n\s*([^[\]{}]*?)\n\s*\]/g, (_, list) => `[${list.replace(/\n\s*/g, ' ')}]`)}\n`);
}

/** 53765 as "53,765". */
export const thousands = (number) => number.toLocaleString('en');
