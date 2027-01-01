// Writes the hexagons that touch a country into countries.json: H3 resolution 4, about 1,770 km2 each.
//
//   node server/make-countries.js ph country.0.1.json
//
// The second argument is a GeoJSON file with the shape of the whole country. "source" in countries.json says which file
// we used. "place" and "town" there say what an official code looks like, and what a town's looks like. They stay as they are.

import { readFileSync, writeFileSync } from 'node:fs';
import { cellToParent, latLngToCell, polygonToCells } from 'h3-js';

const [code, shapeFile] = process.argv.slice(2);
const file = new URL('countries.json', import.meta.url);
const countries = JSON.parse(readFileSync(file));

const cells = new Set();
for (const { geometry } of JSON.parse(readFileSync(shapeFile)).features) {
  for (const polygon of geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates) {
    // Go through resolution 8, like a report does: at the edges, the parent of a small hexagon is not always the
    // big hexagon that the point itself lies in.
    for (const [lon, lat] of polygon.flat()) cells.add(cellToParent(latLngToCell(lat, lon, 8), 4));
    // A hexagon with no border in it is all inside or all outside, so its centre decides.
    for (const cell of polygonToCells(polygon, 4, true)) cells.add(cell);
  }
}

countries[code] = { ...countries[code], cells: [...cells].sort() };
writeFileSync(file, `${JSON.stringify(countries, null, 1)}\n`);
console.log(`${code}: ${cells.size} hexagons`);
