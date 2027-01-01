// Made by tools/pictures/brand.js. Change the drawings there.

import { s } from './dom.js';

/** The marks of the four levels, 24 x 24. Fill them with the rule evenodd. */
export const LEVEL_MARKS = {
  none: 'M12 14.97L17.44 20.41A2.1 2.1 0 0 0 20.41 17.44L14.97 12L20.41 6.56A2.1 2.1 0 0 0 17.44 3.59L12 9.03L6.56 3.59A2.1 2.1 0 0 0 3.59 6.56L9.03 12L3.59 17.44A2.1 2.1 0 0 0 6.56 20.41Z',
  calls: 'M19.21 21.48A15.58 15.58 0 0 1 2.52 4.79L4.35 2.96A1.65 1.65 0 0 1 6.69 2.96L9.19 5.46A1.65 1.65 0 0 1 9.19 7.8L7.61 9.38A13.45 13.45 0 0 0 14.62 16.39L16.2 14.81A1.65 1.65 0 0 1 18.54 14.81L21.04 17.31A1.65 1.65 0 0 1 21.04 19.65Z',
  weak: 'M2 12A10 10 0 1 1 22 12A10 10 0 1 1 2 12ZM4.6 12H19.4A7.4 7.4 0 0 0 4.6 12Z',
  good: 'M2 12A10 10 0 1 0 22 12A10 10 0 1 0 2 12ZM6.11 13.39L9.71 16.99A1.4 1.4 0 0 0 11.77 16.9L18.17 9.3A1.4 1.4 0 0 0 16.03 7.5L10.61 13.93L8.09 11.41A1.4 1.4 0 0 0 6.11 13.39Z',
};

/** level: 'none', 'calls', 'weak' or 'good'. Screen readers skip the mark: the words next to it always say the same. */
export const levelMark = (level) => s('svg', { class: 'level', viewBox: '0 0 24 24', 'aria-hidden': 'true' }, s('path', { 'fill-rule': 'evenodd', d: LEVEL_MARKS[level] }));
