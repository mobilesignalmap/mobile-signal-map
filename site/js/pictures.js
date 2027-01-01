// The logo, and the small piece of a town that stands for what the map shows.

import { s } from './dom.js';
import { MARK, TOWN } from './mark.js';

export const logo = () => s('svg', { class: 'logo', viewBox: '0 3 64 56', 'aria-hidden': 'true' }, s('path', { 'fill-rule': 'evenodd', d: MARK }));

/** kind: 'signal', 'mobile' or 'home' for the two speeds, 'works' for "mobile internet works here", or 'none' for a place without records. */
export const town = (kind) => s('svg', { class: 'town', viewBox: '0 0 48 48', 'aria-hidden': 'true' },
  s('path', { class: 'none', d: TOWN.land }),
  kind === 'works' && [s('pattern', { id: 'dots', width: 6, height: 6, patternUnits: 'userSpaceOnUse' }, s('circle', { cx: 3, cy: 3, r: 1.3 })), s('path', { class: 'dotted', d: TOWN.land })],
  (kind === 'signal' ? TOWN.signal : ['mobile', 'home'].includes(kind) ? TOWN.speed : []).map((d, i) => s('path', { class: `${kind}-${i + 1}`, d })));
