// From votes to one answer for one area and network. This runs where the public files are built.

import { CLEAR_SHARE, DOUBT_SHARE, MIN_PHONES, MOST_SHARE } from './rules.js';

/**
 * votes: { n: [none, calls, weak, good], w: [same, with old votes counted half], people, usual, short }
 *   n counts phones, people is how many of them were typed by a person, usual is how many "none" votes came with
 *   "it is usually like this here", and short is true when all "none" votes fall within two weeks.
 * Returns { label, sure }. label: few, good, weak, calls, none, mixed or once. sure: hint, likely, strong or null.
 */
export function labelOf(votes) {
  const { n, w, people = 0, usual = 0, short = false } = votes;
  const phones = sum(n);
  if (phones < MIN_PHONES) return { label: 'few', sure: null };

  const all = sum(w);
  const doubt = atLeast(w[0], all, DOUBT_SHARE);

  // Everybody who lost signal did so within two weeks, and nobody says it is usual: that looks like an outage.
  if (doubt && short && usual === 0) {
    if (atLeast(w[0], all, CLEAR_SHARE)) return { label: 'once', sure: null };
    const rest = labelOf({ n: [0, ...n.slice(1)], w: [0, ...w.slice(1)] });
    if (rest.label !== 'few' && atLeast(all - w[0], all, CLEAR_SHARE)) return { label: rest.label, sure: 'hint', outage: true };
  }

  const onlyTyped = people === phones;
  if (atLeast(w[0], all, CLEAR_SHARE)) return { label: 'none', sure: sureness(w[0], all, onlyTyped) };
  if (doubt) return { label: 'mixed', sure: null };
  if (moreThan(w[0] + w[1], all, MOST_SHARE)) return { label: 'calls', sure: sureness(w[0] + w[1], all, onlyTyped) };
  if (atLeast(w[3], all, CLEAR_SHARE)) return { label: 'good', sure: sureness(w[3], all, onlyTyped) };
  return { label: 'weak', sure: sureness(w[0] + w[1] + w[2], all, onlyTyped) };
}

const sum = (list) => list.reduce((a, b) => a + b, 0);
const atLeast = (part, all, [top, bottom]) => part * bottom >= all * top;
const moreThan = (part, all, [top, bottom]) => part * bottom > all * top;

// Does the lower end of the 95% Wilson interval reach the share t? Written without a square root.
// Reports are not a random sample, so this only sorts answers into three words. We never print "95% sure".
const passes = (k, all, t) => k >= t * all && (k - t * all) ** 2 >= 3.8416 * t * (1 - t) * all;

function sureness(k, all, onlyTyped) {
  if (passes(k, all, 0.7)) return onlyTyped ? 'likely' : 'strong';
  return passes(k, all, 0.5) ? 'likely' : 'hint';
}
