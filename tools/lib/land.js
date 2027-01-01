// The outlines of Natural Earth: which squares of the map are land. No border from here ever gets into a file. In which country a place is, says the nearest
// town: see ../world/countries.js.

import { toMap } from '../../site/js/projection.js';
import { readJson } from './files.js';
import { sourceFile } from './sources.js';
import { WORLD } from './tiles.js';

export const OTHERS = { Somaliland: 'SO' }; // it has no code of its own there. Its networks use the code of Somalia

/** The code of a country, as in networks/world.json, or null for a piece of land that belongs to none. */
export const codeOf = ({ ISO_A2_EH: code, NAME: name }) => OTHERS[name] ?? (code === '-99' ? null : code);

/** The polygons of features. Each is a list of rings, and a ring is a list of [longitude, latitude]. */
export const polygonsOf = (features) => features.flatMap(({ geometry: { type, coordinates } }) => (type === 'Polygon' ? [coordinates] : coordinates));

/** The polygons of all countries. */
export const countryPolygons = async () => polygonsOf(readJson(await sourceFile('outlines')).features);

/** The squares whose middle lies inside of polygons: a Map from row to [first column, last column, first, last, ...]. width: squares around the world. */
export function rowsInside(polygons, width = WORLD) {
  const rows = new Map();
  for (const rings of polygons) {
    const crossings = new Map(); // row -> where the outline crosses the middle of that row
    for (const ring of rings) {
      const points = ring.map(([lon, lat]) => toMap(lon, Math.max(-85.2, Math.min(85.2, lat))).map((at) => at * width));
      points.forEach(([x1, y1], i) => {
        const [x2, y2] = points[(i + 1) % points.length];
        for (let row = Math.ceil(Math.min(y1, y2) - 0.5); row + 0.5 < Math.max(y1, y2); row++) {
          if (!crossings.has(row)) crossings.set(row, []);
          crossings.get(row).push(x1 + ((x2 - x1) * (row + 0.5 - y1)) / (y2 - y1));
        }
      });
    }
    for (const [row, all] of crossings) {
      all.sort((a, b) => a - b);
      for (let i = 0; i + 1 < all.length; i += 2) {
        const [first, last] = [Math.ceil(all[i] - 0.5), Math.ceil(all[i + 1] - 0.5) - 1];
        if (last < first) continue;
        if (!rows.has(row)) rows.set(row, []);
        rows.get(row).push(first, last);
      }
    }
  }
  return rows;
}

/** Whether the square in a column and row is one of rowsInside. */
export function isInside(rows, column, row) {
  const all = rows.get(row);
  for (let i = 0; all && i < all.length; i += 2) if (column >= all[i] && column <= all[i + 1]) return true;
  return false;
}
