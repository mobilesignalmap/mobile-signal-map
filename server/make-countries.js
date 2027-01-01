// Writes the hexagons that touch a country to countries.json: H3 resolution 4, about 1,770 km2 each.
//
//   node server/make-countries.js ph country.0.1.json
//
// The second argument is a GeoJSON file with the shape of the whole country. The other fields in countries.json aren't
// changed: "source" is the shape file that was used, "place" the pattern of an official code, and "town" that of a town's.

import { readFileSync, writeFileSync } from 'node:fs';
import { cellToParent, latLngToCell, polygonToCells } from 'h3-js';

const [code, shapeFile] = process.argv.slice(2);
const file = new URL('countries.json', import.meta.url);
const countries = JSON.parse(readFileSync(file));

const cells = new Set();
for (const { geometry } of JSON.parse(readFileSync(shapeFile)).features) {
  for (const polygon of geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates) {
    // Via resolution 8, like a report. Near an edge, the parent of a small hexagon isn't always the large hexagon that
    // contains the point.
    for (const [lon, lat] of polygon.flat()) cells.add(cellToParent(latLngToCell(lat, lon, 8), 4));
    // A hexagon without a border in it is entirely inside or outside, so its center decides.
    for (const cell of polygonToCells(polygon, 4, true)) cells.add(cell);
  }
}

countries[code] = { ...countries[code], cells: [...cells].sort() };
writeFileSync(file, `${JSON.stringify(countries, null, 1)}\n`);
console.log(`${code}: ${cells.size} hexagons`);
