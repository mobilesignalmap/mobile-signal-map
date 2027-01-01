// In which country is a dot of the map? In that of the nearest town, because that is what the panel says of a place. An outline of a country would be wrong at
// every coast: with it, the map said "Good signal likely" in Lagos where the panel says that we never do.

import { toEarth } from '../../site/js/projection.js';
import { kmBetween } from '../../site/js/places.js';
import { WORLD } from '../lib/tiles.js';

const FIRST = 8; // squares from side to side, to begin with
const RADIUS_KM = 6371;
const FAR_KM = 500; // farther than this from every town there is only sea and ice
const ABOUT = 1.02; // a straight line through the Earth and the distance on the map differ by less, as far as the nearest town is on land

/** The point of a position on a ball as large as the Earth, in km from its middle. */
function pointOf([lon, lat]) {
  const [x, y] = [(lon * Math.PI) / 180, (lat * Math.PI) / 180];
  return [RADIUS_KM * Math.cos(y) * Math.cos(x), RADIUS_KM * Math.cos(y) * Math.sin(x), RADIUS_KM * Math.sin(y)];
}
const apart = ([x1, y1, z1], [x2, y2, z2]) => Math.sqrt((x1 - x2) ** 2 + (y1 - y2) ** 2 + (z1 - z2) ** 2);

/**
 * The dots whose nearest town lies in one of some countries: a Map from row to [first column, last column, first, last, ...], like that of rowsInside() in
 * ../lib/land.js. towns: [{ lat, lon, country }]. width: dots around the world.
 *
 * We begin with large squares. Where all towns that can be the nearest one for some place in a square are on the same side, its dots need no look. The others are
 * cut into four.
 */
export function rowsOfCountries(towns, countries, width = WORLD) {
  const wanted = new Set(countries);
  const all = towns.map(({ lat, lon, country }) => ({ at: [lon, lat], point: pointOf([lon, lat]), isIn: wanted.has(country) }));
  const rows = new Map();
  const mark = (column, row, size) => { for (let y = row; y < row + size; y++) (rows.get(y) ?? rows.set(y, []).get(y)).push([column, column + size - 1]); };

  const look = (column, row, size, near) => {
    const place = (x, y) => toEarth((column + x * size) / width, (row + y * size) / width);
    const middle = place(0.5, 0.5);
    if (size === 1) {
      const far = near.map(({ at }) => kmBetween(middle, at));
      if (near[far.indexOf(Math.min(...far))].isIn) mark(column, row, 1);
      return;
    }
    const point = pointOf(middle);
    const reach = Math.max(...[0, 1].flatMap((x) => [0, 1].map((y) => apart(point, pointOf(place(x, y))))));
    const far = near.map((town) => apart(point, town.point));
    const least = far.reduce((a, b) => Math.min(a, b));
    if (least - reach > FAR_KM) return;
    const some = near.filter((_, i) => far[i] <= (least + 2 * reach) * ABOUT);
    const inside = some.filter(({ isIn }) => isIn).length;
    if (inside === some.length) mark(column, row, size);
    else if (inside) for (const down of [0, size / 2]) for (const across of [0, size / 2]) look(column + across, row + down, size / 2, some);
  };
  if (all.some(({ isIn }) => isIn)) for (let y = 0; y < FIRST; y++) for (let x = 0; x < FIRST; x++) look((x * width) / FIRST, (y * width) / FIRST, width / FIRST, all);

  // One piece where several touch.
  return new Map([...rows].sort(([a], [b]) => a - b).map(([row, some]) => [row, some.sort(([a], [b]) => a - b).reduce((list, [first, last]) => {
    if (first === list.at(-1) + 1) list[list.length - 1] = last;
    else list.push(first, last);
    return list;
  }, [])]));
}
