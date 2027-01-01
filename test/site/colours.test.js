// Checks the contrast of the map colors, also with simulated color blindness.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { apart, contrast, eyes, steps, tinted, token } from '../../tools/pictures/colours.js';

test('neighboring legend colors can be told apart with any color vision', () => {
  for (const [set, colours] of Object.entries(steps)) {
    [token('land'), ...colours].slice(0, -1).forEach((one, i) => {
      for (const eye of eyes) assert.ok(apart(one, colours[i], eye) > 8, `${set} ${i} and ${i + 1}, ${eye}: ${apart(one, colours[i], eye)}`);
    });
    for (const eye of eyes) assert.ok(apart(token('land'), tinted(colours[0], 0.8), eye) > 5, `${set} 1 on grey, pale as it is close by, ${eye}`);
  }
});

test('text and dots have enough contrast', () => {
  for (const [one, on, least] of [['ink', 'paper', 7], ['grey', 'paper', 4.5], ['ink', 'land', 7], ['dots', 'land', 3]]) assert.ok(contrast(token(one), token(on)) >= least, `${one} on ${on}: ${contrast(token(one), token(on))}`);
});
