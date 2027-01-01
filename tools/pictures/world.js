// The measured mobile speed of the whole world as a picture, for share.js. Equal Earth (Savric, Patterson and Jenny, 2018) shows every country in its true size next to
// the others, which the map of the website cannot do.

import { gunzipSync } from 'node:zlib';
import { toMap } from '../../site/js/projection.js';

const [A, B, C, D] = [1.340264, -0.081106, 0.000893, 0.003796];
const TOP = 84; // degrees north, and south to the tip of South America: beyond them nobody runs a speed test
const BOTTOM = -57;
const LEFT = -169; // the picture begins in the Bering Strait
const LAND = 2048; // squares around the world in data/world/land.bin.gz
const SQUARES = 1024; // and in far.bin.gz
const LOOKS = 3; // each way in a pixel

/** Where a latitude lies in the projection: the height, and how much wider than the equator its line is drawn. */
function line(lat) {
  const o = Math.asin((Math.sqrt(3) / 2) * Math.sin((lat * Math.PI) / 180));
  return { y: D * o ** 9 + C * o ** 7 + B * o ** 3 + A * o, wide: (2 * Math.sqrt(3) * Math.cos(o)) / (3 * (9 * D * o ** 8 + 7 * C * o ** 6 + 3 * B * o ** 2 + A)) };
}

/** What comes after the text at the beginning of a packed file. */
const bytesOf = (file) => { const all = gunzipSync(file); return all.subarray(4 + all.readUInt32LE(0)); };

/** land and far: the two files. paint: the colour of the land, and of the five steps. Gives { width, height, data } with four numbers for each pixel. */
export function worldPicture({ land: landFile, far: farFile, paint, width }) {
  const [land, far] = [landFile, farFile].map(bytesOf);
  const isLand = (x, y) => { const n = y * LAND + ((x + LAND) % LAND); return y >= 0 && y < LAND && (land[n >> 3] >> (n & 7)) & 1; };
  // The file has one square too many along every coast.
  const isDry = (x, y) => [-1, 0, 1].every((down) => [-1, 0, 1].every((across) => isLand(x + across, y + down)));

  const scale = width / (line(0).wide * 2 * Math.PI); // pixels for one unit of the projection
  const [top, bottom] = [line(TOP).y, line(BOTTOM).y];
  const height = Math.round((top - bottom) * scale);
  // For every line of looks its latitude, from the closest of many.
  const table = Array.from({ length: 20_000 }, (_, i) => { const lat = BOTTOM + ((TOP - BOTTOM) * i) / 19_999; return { lat, ...line(lat) }; });
  const pixels = Buffer.alloc(width * height * 4);
  const sums = new Float64Array(width * height * 4);
  let near = table.length - 1;
  for (let look = 0; look < height * LOOKS; look++) {
    const y = top - (look + 0.5) / LOOKS / scale;
    while (near > 0 && table[near].y > y) near--;
    const { lat, wide } = table[near];
    const row = toMap(0, lat)[1];
    for (let i = 0; i < width * LOOKS; i++) {
      const lon = (((i + 0.5) / LOOKS - width / 2) / scale / wide) * (180 / Math.PI);
      if (Math.abs(lon) > 180) continue;
      const across = ((lon + 180 + LEFT + 180 + 360) % 360) / 360;
      if (!isDry(Math.floor(across * LAND), Math.floor(row * LAND))) continue;
      const byte = far[Math.floor(row * SQUARES) * SQUARES + Math.floor(across * SQUARES)];
      const colour = paint[byte > 0 && byte < 11 ? ((byte - 1) % 5) + 1 : 0];
      const to = (Math.floor(look / LOOKS) * width + Math.floor(i / LOOKS)) * 4;
      for (let k = 0; k < 3; k++) sums[to + k] += colour[k];
      sums[to + 3]++;
    }
  }
  for (let to = 0; to < sums.length; to += 4) {
    if (!sums[to + 3]) continue;
    for (let k = 0; k < 3; k++) pixels[to + k] = sums[to + k] / sums[to + 3];
    pixels[to + 3] = (255 * sums[to + 3]) / LOOKS ** 2;
  }
  return { width, height, data: pixels.toString('base64') };
}
