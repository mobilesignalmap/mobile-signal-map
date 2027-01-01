// Is there really mobile internet where tools/lib/squares.js says so? A check with tests that also note failures: those of Arcep, the French regulator.
//   node proof/works.js
//
// We make the same map for France and its islands from Ookla's tests, with the same rule, and look at every small hexagon with 8 official tests or more
// of a network: did any network have 4G in most of them? French Guiana says the most about remote places. Its coast has towns, and the rest is forest
// with villages along rivers.

import { HERE, NEARBY } from '../site/js/strength.js';
import { around } from '../tools/lib/near.js';
import { WORLD, spread, squareOf, testedSquares } from '../tools/lib/squares.js';
import { readMeasured } from './measured.js';
import { percent, share, show } from './shares.js';

const REGIONS = {
  'French Guiana': [-55, 2, -51, 6], 'Guadeloupe, Martinique, Saint Martin': [-63.5, 14, -60.5, 18.5], 'Mainland France': [-5.5, 41, 10, 51.5],
};
const MIN_TESTS = 8;
const MIN_PLACES = 20; // with fewer we say nothing

const places = [...Map.groupBy(await readMeasured(), ({ cell }) => cell).values()].flatMap((rows) => {
  const sum = (list, key) => list.reduce((all, row) => all + row[key], 0);
  const networks = [...Map.groupBy(rows, ({ network }) => network).values()].filter((list) => sum(list, 'tests') >= MIN_TESTS);
  return networks.length ? [{ lat: rows[0].lat, lon: rows[0].lon, has4g: networks.some((list) => sum(list, 'with4g') / sum(list, 'tests') >= 0.5) }] : [];
});

const table = [];
for (const [region, box] of Object.entries(REGIONS)) {
  const squares = await testedSquares(box);
  const marked = new Map();
  for (const { column, row } of squares) spread(column, row, (x, y, value) => marked.set(y * WORLD + x, Math.max(value, marked.get(y * WORLD + x) ?? 0)));
  const near = around(squares, 10);
  const [west, south, east, north] = box;
  const inside = places.filter(({ lat, lon }) => lat > south && lat < north && lon > west && lon < east);
  const groups = Map.groupBy(inside, ({ lat, lon }) => {
    const [column, row] = squareOf(lat, lon);
    return { [HERE]: 'here', [NEARBY]: 'nearby' }[marked.get(row * WORLD + column)] ?? (near(lat, lon).length ? '2 to 10 km away' : 'farther');
  });
  for (const where of ['here', 'nearby', '2 to 10 km away', 'farther']) {
    const list = groups.get(where) ?? [];
    if (list.length >= MIN_PLACES) table.push({ region, 'speed test': where, places: list.length, 'some network has 4G': percent(share(list, ({ has4g }) => has4g), 1) });
  }
}
show('Mobile internet works here', table);
