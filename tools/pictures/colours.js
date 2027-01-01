// Prints the distances and contrasts between the map's colors, also for color-blind people. test/site/colours.test.js has the limits.
//   node tools/pictures/colours.js
// Distance is OKLab x 100. Color blindness is simulated after Machado, Oliveira and Fernandes (2009), at full strength.
import { readFileSync } from 'node:fs';

const css = readFileSync(new URL('../../site/css/tokens.css', import.meta.url), 'utf8');
export const token = (name) => css.match(new RegExp(`--${name}:\\s*(#[0-9a-f]{6})`))[1];
const [speed, home] = ['mobile', 'home'].map((set) => [1, 2, 3, 4, 5].map((i) => token(`${set}-${i}`)));
const signal = [token('signal-1'), token('signal-2')];
const [land, dots, ink, grey] = ['land', 'dots', 'ink', 'grey'].map(token);

const EYES = {
  usual: [[1, 0, 0], [0, 1, 0], [0, 0, 1]],
  protan: [[0.152286, 1.052583, -0.204868], [0.114503, 0.786281, 0.099216], [-0.003882, -0.048116, 1.051998]],
  deutan: [[0.367322, 0.860646, -0.227968], [0.280085, 0.672501, 0.047413], [-0.01182, 0.04294, 0.968881]],
  tritan: [[1.255528, -0.076749, -0.178779], [-0.078411, 0.930809, 0.147602], [0.004733, 0.691367, 0.3039]],
};
const linear = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
const times = (m, v) => m.map((row) => row.reduce((s, x, i) => s + x * v[i], 0));
function lab(rgb) {
  const [l, m, s] = times([[0.4122214708, 0.5363325363, 0.0514459929], [0.2119034982, 0.6806995451, 0.1073969566], [0.0883024619, 0.2817188376, 0.899787005]], rgb).map((v) => Math.cbrt(Math.max(0, v)));
  return times([[0.2104542553, 0.793617785, -0.0040720468], [1.9779984951, -2.428592205, 0.4505937099], [0.0259040371, 0.7827717662, -0.808675766]], [l, m, s]);
}
export const apart = (a, b, eye = 'usual') => 100 * Math.hypot(...lab(times(EYES[eye], linear(a))).map((v, i) => v - lab(times(EYES[eye], linear(b)))[i]));
const light = (hex) => times([[0.2126, 0.7152, 0.0722]], linear(hex))[0];
export const contrast = (a, b) => { const [x, y] = [light(a), light(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
/** A color blended with the land color, as on the map when it's zoomed in. share: the opacity. */
export const tinted = (hex, share, on = land) => `#${[1, 3, 5].map((i) => Math.round(parseInt(hex.slice(i, i + 2), 16) * share + parseInt(on.slice(i, i + 2), 16) * (1 - share)).toString(16).padStart(2, '0')).join('')}`;

export const eyes = Object.keys(EYES);
export const steps = { mobile: speed, home, signal };

if (process.argv[1] === import.meta.filename) print();

function print() {
  const line = (words, a, b) => console.log(words.padEnd(34), eyes.map((eye) => apart(a, b, eye).toFixed(1).padStart(7)).join(''));
  console.log('Distance'.padEnd(34), eyes.map((eye) => eye.padStart(7)).join(''));
  for (const [name, steps] of [['mobile', speed], ['home', home]]) [land, ...steps].slice(0, -1).forEach((one, i) => line(`${name} ${i} to ${i + 1}${i ? '' : ' (0 is grey)'}`, one, steps[i]));
  line('grey to 4G likely', land, signal[0]);
  line('4G likely to good', ...signal);
  line('close by: grey to 4G likely', land, tinted(signal[0], 0.8));
  line('close by: 4G likely to good', tinted(signal[0], 0.8), tinted(signal[1], 0.8));
  line('close by: grey to mobile 1', land, tinted(speed[0], 0.8));
  line('close by: grey to home 1', land, tinted(home[0], 0.8));
  line('dots to 4G likely', dots, signal[0]);
  line('dots to good', dots, signal[1]);
  console.log('\nGreen to the nearest blue');
  signal.forEach((green, i) => console.log(['4G likely', 'good'][i].padEnd(34), eyes.map((eye) => Math.min(...speed.map((blue) => apart(green, blue, eye))).toFixed(1).padStart(7)).join('')));
  console.log('\nContrast');
  for (const [words, a, b] of [['ink on white', ink, '#ffffff'], ['grey text on white', grey, '#ffffff'], ['land on white', land, '#ffffff'], ['ink on land', ink, land], ['good on white', signal[1], '#ffffff'], ['dots on land', dots, land]]) console.log(words.padEnd(34), contrast(a, b).toFixed(2));
}
