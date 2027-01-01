// node tools/pictures/brand.js
// Draws the logo and the marks of the four levels once, and writes every file that carries them: brand/logo, brand/icon, brand/levels, site/js/mark.js and levels.js, the
// loading picture in site/index.html and site/ph.html, and the drawings of the Android app.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { openSync } from 'fontkit';
import { open, picture } from './browser.js';
import { between, inside, square, whole } from './geometry.js';

const path = (file) => join(import.meta.dirname, '../..', file);
const [INK, WHITE, BLACK] = ['#17212a', '#ffffff', '#000000'];

// The mark: a folded map with the four signal bars of a phone and the pin of a place cut out of it. Each bar leans with the fold it lies on.
// 64 units wide, drawn from 3.8 to 58. The parts are separate because the loading picture moves the bars.
const SHEET = 'M0 12.466A3.6 3.6 0 0 1 2.299 9.109L15.711 3.912A0.8 0.8 0 0 1 16.289 3.912L31.711 9.888A0.8 0.8 0 0 0 32.289 9.888L47.711 3.912A0.8 0.8 0 0 1 48.289 3.912L61.701 9.109A3.6 3.6 0 0 1 64 12.466L64 52.744A3.6 3.6 0 0 1 59.099 56.101L48.289 51.912A0.8 0.8 0 0 0 47.711 51.912L32.289 57.888A0.8 0.8 0 0 1 31.711 57.888L16.289 51.912A0.8 0.8 0 0 0 15.711 51.912L4.901 56.101A3.6 3.6 0 0 1 0 52.744Z';
const BARS = [
  'M6 41.634A1.4 1.4 0 0 1 6.894 40.329L13.494 37.771A1.4 1.4 0 0 1 15.4 39.076L15.4 45.074A1.4 1.4 0 0 1 14.506 46.379L7.906 48.936A1.4 1.4 0 0 1 6 47.631Z',
  'M20.2 32.471A1.4 1.4 0 0 1 22.106 31.166L28.706 33.724A1.4 1.4 0 0 1 29.6 35.029L29.6 49.026A1.4 1.4 0 0 1 27.694 50.331L21.094 47.774A1.4 1.4 0 0 1 20.2 46.469Z',
  'M34.4 27.029A1.4 1.4 0 0 1 35.294 25.724L41.894 23.166A1.4 1.4 0 0 1 43.8 24.471L43.8 46.469A1.4 1.4 0 0 1 42.906 47.774L36.306 50.331A1.4 1.4 0 0 1 34.4 49.026Z',
  'M48.6 15.076A1.4 1.4 0 0 1 50.506 13.771L57.106 16.329A1.4 1.4 0 0 1 58 17.634L58 47.631A1.4 1.4 0 0 1 56.094 48.936L49.494 46.379A1.4 1.4 0 0 1 48.6 45.074Z',
];
const PIN = 'M9.402 17.845A6.8 6.8 0 1 1 22.598 17.845A27.629 27.629 0 0 1 16.681 29.242A0.9 0.9 0 0 1 15.319 29.242A27.629 27.629 0 0 1 9.402 17.845ZM13.3 16.2a2.7 2.7 0 1 0 5.4 0a2.7 2.7 0 1 0 -5.4 0Z';
const MARK = [SHEET, ...BARS, PIN].join('');
// For 16 pixels: the same on whole pixels, with upright bars.
const SMALL = 'M0 3.618A1 1 0 0 1 0.553 2.724L3.911 1.045A0.2 0.2 0 0 1 4.089 1.045L7.911 2.955A0.2 0.2 0 0 0 8.089 2.955L11.911 1.045A0.2 0.2 0 0 1 12.089 1.045L15.447 2.724A1 1 0 0 1 16 3.618L16 13.382A1 1 0 0 1 14.553 14.276L12.089 13.045A0.2 0.2 0 0 0 11.911 13.045L8.089 14.955A0.2 0.2 0 0 1 7.911 14.955L4.089 13.045A0.2 0.2 0 0 0 3.911 13.045L1.447 14.276A1 1 0 0 1 0 13.382ZM1 10.35A0.35 0.35 0 0 1 1.35 10L2.65 10A0.35 0.35 0 0 1 3 10.35L3 11.65A0.35 0.35 0 0 1 2.65 12L1.35 12A0.35 0.35 0 0 1 1 11.65ZM5 8.35A0.35 0.35 0 0 1 5.35 8L6.65 8A0.35 0.35 0 0 1 7 8.35L7 11.65A0.35 0.35 0 0 1 6.65 12L5.35 12A0.35 0.35 0 0 1 5 11.65ZM9 6.35A0.35 0.35 0 0 1 9.35 6L10.65 6A0.35 0.35 0 0 1 11 6.35L11 11.65A0.35 0.35 0 0 1 10.65 12L9.35 12A0.35 0.35 0 0 1 9 11.65ZM13 4.35A0.35 0.35 0 0 1 13.35 4L14.65 4A0.35 0.35 0 0 1 15 4.35L15 11.65A0.35 0.35 0 0 1 14.65 12L13.35 12A0.35 0.35 0 0 1 13 11.65ZM2 5A1.5 1.5 0 1 1 5 5C5 6.1 4.2 7 3.5 8.3C2.8 7 2 6.1 2 5Z';

// The small pictures of the page show a piece of a town: a main road with a side street below and one above, and the reach of a signal over it.
// 32 units wide. The side streets touch only their side of the main road.
const PLAN = [[0, 22, 32, 10, 3.8], [11.5, 0, 11.5, 32, 2.8, [16, 99]], [20.5, 0, 20.5, 32, 2.8, [16, -99]]];

// The marks of the four levels that people and phones report, 24 wide and 24 high: a cross, the receiver of a phone, a disc filled to the half, and a disc
// with a tick. Their outlines are so different that nobody needs a colour to tell them apart. All words about them stand next to them.
const LEVELS = {
  none: 'M12 14.97L17.44 20.41A2.1 2.1 0 0 0 20.41 17.44L14.97 12L20.41 6.56A2.1 2.1 0 0 0 17.44 3.59L12 9.03L6.56 3.59A2.1 2.1 0 0 0 3.59 6.56L9.03 12L3.59 17.44A2.1 2.1 0 0 0 6.56 20.41Z',
  calls: 'M19.21 21.48A15.58 15.58 0 0 1 2.52 4.79L4.35 2.96A1.65 1.65 0 0 1 6.69 2.96L9.19 5.46A1.65 1.65 0 0 1 9.19 7.8L7.61 9.38A13.45 13.45 0 0 0 14.62 16.39L16.2 14.81A1.65 1.65 0 0 1 18.54 14.81L21.04 17.31A1.65 1.65 0 0 1 21.04 19.65Z',
  weak: 'M2 12A10 10 0 1 1 22 12A10 10 0 1 1 2 12ZM4.6 12H19.4A7.4 7.4 0 0 0 4.6 12Z',
  good: 'M2 12A10 10 0 1 0 22 12A10 10 0 1 0 2 12ZM6.11 13.39L9.71 16.99A1.4 1.4 0 0 0 11.77 16.9L18.17 9.3A1.4 1.4 0 0 0 16.03 7.5L10.61 13.93L8.09 11.41A1.4 1.4 0 0 0 6.11 13.39Z',
};

const file = (name, box, body, style = '') => {
  const [, , width, height] = box;
  writeFileSync(path(name), `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${box.join(' ')}" width="${width}" height="${height}">${style}${body}</svg>\n`);
};
const fill = (color, d, extra = '') => `<path fill="${color}" d="${d}"${extra}/>`;
/** The mark, width wide, with the middle of the drawing at x, y. Its holes stay open. */
const mark = (color, width, x, y, part = MARK) => `<g transform="translate(${+(x - width / 2).toFixed(3)} ${+(y - (30.9 * width) / 64).toFixed(3)}) scale(${+(width / 64).toFixed(4)})">${fill(color, part, ' fill-rule="evenodd"')}</g>`;
for (const folder of ['brand/logo', 'brand/icon', 'brand/levels']) mkdirSync(path(folder), { recursive: true });

// Logo

const bold = openSync(path('tools/pictures/fonts/public-sans-latin-700-normal.woff2'));
const medium = openSync(path('tools/pictures/fonts/public-sans-latin-500-normal.woff2'));
/** Words as one path. x and y are the left end of the line they stand on. */
function letters(font, words, size, x, y, tracking) {
  const { glyphs, positions } = font.layout(words);
  const scale = size / font.unitsPerEm;
  let [at, d] = [x, ''];
  glyphs.forEach((glyph, i) => {
    d += glyph.path.scale(scale, -scale).translate(at + positions[i].xOffset * scale, y).toSVG().replace(/-?\d+\.\d+/g, (v) => +(+v).toFixed(2));
    at += positions[i].xAdvance * scale + tracking * size;
  });
  return { d, end: at - tracking * size };
}
const cap = bold.capHeight / bold.unitsPerEm;
const GAP = 9;
const lockups = {
  // The height of the capitals stands in the middle of the mark.
  lockup: [letters(bold, 'Mobile Signal Map', 27, 32 + GAP, 16 + (27 * cap) / 2, -0.015)],
  'lockup-two-lines': [letters(bold, 'Mobile', 17, 32 + GAP, 13.6, -0.01), letters(bold, 'Signal Map', 17, 32 + GAP, 28, -0.01)],
  'lockup-philippines': [letters(bold, 'Mobile Signal Map', 19, 32 + GAP, 14, -0.012), letters(medium, 'Philippines', 14, 32 + GAP + 0.3, 28.6, 0)],
};
for (const [suffix, color] of [['', INK], ['-white', WHITE], ['-black', BLACK]]) {
  file(`brand/logo/mark${suffix}.svg`, [0, 0, 64, 64], mark(color, 64, 32, 32));
  for (const [name, lines] of Object.entries(lockups)) {
    file(`brand/logo/${name}${suffix}.svg`, [0, 0, +Math.max(...lines.map(({ end }) => end)).toFixed(1), 32], mark(color, 32, 16, 16) + lines.map(({ d }) => fill(color, d)).join(''));
  }
}
file('brand/logo/mark-16px.svg', [0, 0, 16, 16], fill(INK, SMALL, ' fill-rule="evenodd"'));

// Icons: the white mark on ink.

const onInk = (width) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="512" height="512">${fill(INK, 'M0 0H512V512H0Z')}${mark(WHITE, width, 256, 256)}</svg>`;
const appIcon = onInk(348);
writeFileSync(path('brand/icon/app-icon.svg'), `${appIcon}\n`);
// Android cuts the icon to a circle or another shape. At 50 of 108 the corners of the mark stay inside every one of them.
file('brand/icon/android-background.svg', [0, 0, 108, 108], fill(INK, 'M0 0H108V108H0Z'));
file('brand/icon/android-foreground.svg', [0, 0, 108, 108], mark(WHITE, 50, 54, 54));
file('brand/icon/android-monochrome.svg', [0, 0, 108, 108], mark(BLACK, 50, 54, 54));
// On a dark tab the ink would disappear.
file('brand/icon/favicon.svg', [0, 0, 16, 16], `<path class="m" fill-rule="evenodd" d="${SMALL}"/>`, `<style>.m{fill:${INK}}@media(prefers-color-scheme:dark){.m{fill:${WHITE}}}</style>`);

/** A piece of town in a square of the given size, with a reach of the given width in the middle. */
function onMap(size, reach) {
  const scale = reach / 32;
  const move = ([x, y]) => [x * scale + (size - reach) / 2, y * scale + (size - reach) / 2];
  return PLAN.map(([x1, y1, x2, y2, width, only]) => [...move([x1, y1]), ...move([x2, y2]), width * scale, only && move(only)]);
}

const browser = await open();
// The page is white behind the small picture, for browsers that do not take the SVG and may have dark tabs.
const tab = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16">${fill(WHITE, 'M2 0H14A2 2 0 0 1 16 2V14A2 2 0 0 1 14 16H2A2 2 0 0 1 0 14V2A2 2 0 0 1 2 0Z')}${fill(INK, SMALL, ' fill-rule="evenodd"')}</svg>`;
await picture(browser, tab, path('brand/icon/favicon-32.png'), 32);
for (const size of [192, 512]) await picture(browser, appIcon, path(`brand/icon/app-icon-${size}.png`), size);
// For the website on the home screen of an Android phone, which cuts everything outside of a circle of four fifths.
await picture(browser, onInk(300), path('brand/icon/app-icon-maskable-512.png'), 512);
await picture(browser, appIcon, path('brand/icon/apple-touch-icon.png'), 180);
await browser.close();

// The small pictures on the page: the same piece of a town as the map shows it for signal, for speed, and without records.

const streets = onMap(48, 36);
const STEPS = [[2, 3, 4, 4], [2, 3, 5, 4], [1, 3, 4, 3], [0, 2, 3, 3]]; // of the speed scale, 0 is nothing
const squares = [1, 2, 3, 4, 5].map((step) => between(streets, STEPS.flatMap((row, y) => row.flatMap((one, x) => (one === step ? [square(x * 12, y * 12, 12)] : [])))).map(whole).join(''));
const blocks = between(streets, [square(0, 0, 48)]);
const around = (radius) => blocks.map((block) => inside(block, [24, 24, radius])).join('');
writeFileSync(path('site/js/mark.js'), `// Made by tools/pictures/brand.js. Change the drawings there.

/** The mark: 64 wide, from 3.8 to 58 high. Fill it with the rule evenodd. */
export const MARK = '${MARK}';

/** A piece of a town, 48 x 48: the blocks, the two levels of signal, and the five steps of speed. */
export const TOWN = {
  land: '${blocks.map(whole).join('')}',
  signal: ['${around(21)}', '${around(13)}'],
  speed: [
${squares.map((d) => `    '${d}',`).join('\n')}
  ],
};
`);
writeFileSync(path('site/js/levels.js'), `// Made by tools/pictures/brand.js. Change the drawings there.

import { s } from './dom.js';

/** The marks of the four levels, 24 x 24. Fill them with the rule evenodd. */
export const LEVEL_MARKS = {
${Object.entries(LEVELS).map(([name, d]) => `  ${name}: '${d}',`).join('\n')}
};

/** level: 'none', 'calls', 'weak' or 'good'. Screen readers skip the mark: the words next to it always say the same. */
export const levelMark = (level) => s('svg', { class: 'level', viewBox: '0 0 24 24', 'aria-hidden': 'true' }, s('path', { 'fill-rule': 'evenodd', d: LEVEL_MARKS[level] }));
`);
// The loading picture stands in the pages of the map themselves, so that it is there before any script or picture. css/page.css fills its bars one after another.
const loading = `<svg viewBox="0 0 64 64" aria-hidden="true"><g transform="translate(0 1.1)">${fill(INK, SHEET + PIN, ' fill-rule="evenodd"')}${BARS.map((d) => fill(WHITE, d, ' class="bar"')).join('')}</g></svg>`;
for (const page of ['site/index.html', 'site/ph.html']) {
  writeFileSync(path(page), readFileSync(path(page), 'utf8').replace(/(<div id="loading" role="status">)<svg.*?<\/svg>/, `$1${loading}`));
}

for (const [name, d] of Object.entries(LEVELS)) file(`brand/levels/${name}.svg`, [0, 0, 24, 24], fill(INK, d, ' fill-rule="evenodd"'));

// The Android app. Android gives the notification a colour of its own, and the app the marks.

/** A drawing for Android. box: how wide and high the path is drawn, size: how large the picture is. */
function drawable(name, size, box, d, move = '') {
  const part = `<path android:fillColor="#ffffff" android:fillType="evenOdd" android:pathData="${d}" />`;
  writeFileSync(path(`android/app/src/main/res/drawable/${name}.xml`), `<?xml version="1.0" encoding="utf-8"?>
<!-- Made by tools/pictures/brand.js. Change the drawing there. -->
<vector xmlns:android="http://schemas.android.com/apk/res/android"
    android:width="${size}dp"
    android:height="${size}dp"
    android:viewportWidth="${box}"
    android:viewportHeight="${box}">
    ${move ? `<group ${move}>\n        ${part}\n    </group>` : part}
</vector>
`);
}
const [wide, middle] = [50 / 64, 54]; // the same place as in android-foreground.svg
const onIcon = `android:scaleX="${wide}" android:scaleY="${wide}" android:translateX="${middle - 25}" android:translateY="${+(middle - 30.9 * wide).toFixed(3)}"`;
for (const name of ['foreground', 'monochrome']) drawable(`ic_launcher_${name}`, 108, 108, MARK, onIcon);
drawable('ic_notification', 24, 16, SMALL);
for (const [name, d] of Object.entries(LEVELS)) drawable(`level_${name}`, 24, 24, d);

console.log('written: brand/logo, brand/icon, brand/levels, site/js/mark.js, site/js/levels.js, site/index.html, site/ph.html, and drawings of the app');
