// What stands on the map for an open place: the pin, its name on a plate, and the lines around it.

import { townDot } from './basemap.js';
import { color } from './dom.js';

const PLATE = { size: 72, sharp: 3, middle: [30, 42], content: [24, 12, 48, 60] };
const EMPTY = { type: 'FeatureCollection', features: [] };

/** A city can have hundreds of barangays. From far away their borders are thin, so that they do not hide the colours. */
const closeBy = (far, near) => ['interpolate', ['linear'], ['zoom'], 11, far, 12.5, near];

/** Puts the layers for it on the map. drawPlace fills them. */
export function addPlace(map) {
  const names = map.getStyle().layers.find(({ type }) => type === 'symbol')?.id;
  const isPart = ['==', ['get', 'part'], true];
  const isWhole = ['all', ['!=', ['get', 'part'], true], ['==', ['geometry-type'], 'Polygon']];
  map.addSource('place', { type: 'geojson', data: EMPTY });
  map.addLayer({ id: 'place-parts-halo', type: 'line', source: 'place', filter: isPart, paint: { 'line-color': '#fff', 'line-width': 3.5, 'line-opacity': closeBy(0, 0.8) } }, names);
  map.addLayer({ id: 'place-parts', type: 'line', source: 'place', filter: isPart, paint: { 'line-color': color('ink'), 'line-width': closeBy(0.6, 0.9), 'line-opacity': closeBy(0.5, 0.75) } }, names);
  map.addLayer({ id: 'place-halo', type: 'line', source: 'place', filter: isWhole, paint: { 'line-color': '#fff', 'line-width': 5, 'line-opacity': 0.8 } }, names);
  map.addLayer({ id: 'place-line', type: 'line', source: 'place', filter: isWhole, paint: { 'line-color': color('ink'), 'line-width': 1.75 } }, names);
  // The pin and the name take part in the placing of names, on top of all others, so the names of the map make room for them.
  map.addImage('pin', pin(), { pixelRatio: 3 });
  map.addLayer({ id: 'place-pin', type: 'symbol', source: 'place', filter: ['==', ['geometry-type'], 'Point'], layout: { 'icon-image': 'pin', 'icon-allow-overlap': true } });
  // The name stands on a plate of ink, so that one can read it on every colour.
  map.addImage('town', townDot(), { pixelRatio: 3 });
  map.addImage('plate', plate(), { pixelRatio: PLATE.sharp, stretchX: [PLATE.middle], stretchY: [PLATE.middle], content: PLATE.content });
  map.addLayer({ id: 'place-name', type: 'symbol', source: 'place', filter: ['all', ['==', ['geometry-type'], 'Point'], ['!=', ['get', 'name'], '']], layout: { 'icon-image': 'plate', 'icon-text-fit': 'both', 'icon-allow-overlap': true, 'text-field': ['get', 'name'], 'text-font': ['Label Semibold'], 'text-size': 15, 'text-anchor': 'bottom', 'text-offset': [0, -1.25], 'text-max-width': 14, 'text-allow-overlap': true }, paint: { 'text-color': '#fff' } });
}

/** shapes: a point for the pin, and lines around the place. properties: name for the plate, and part when the lines are those of its parts. */
export const drawPlace = (map, shapes, properties = {}) =>
  map.getSource('place').setData({ ...EMPTY, features: shapes.map((geometry) => ({ type: 'Feature', properties, geometry })) });

/** The pin: a dot of ink with a white edge. */
function pin() {
  const pen = Object.assign(document.createElement('canvas'), { width: 60, height: 60 }).getContext('2d');
  for (const [paint, radius] of [['#fff', 30], [color('ink'), 21]]) {
    pen.fillStyle = paint;
    pen.beginPath();
    pen.arc(30, 30, radius, 0, 2 * Math.PI);
    pen.fill();
  }
  return pen.getImageData(0, 0, 60, 60);
}

/** The plate under a name: ink with a white edge and round corners. The map stretches its middle. */
function plate() {
  const { size, sharp } = PLATE;
  const pen = Object.assign(document.createElement('canvas'), { width: size, height: size }).getContext('2d');
  for (const [paint, edge] of [['#fff', 0], [color('ink'), 2 * sharp]]) {
    const corner = 8 * sharp - edge;
    pen.fillStyle = paint;
    pen.beginPath();
    pen.moveTo(size / 2, edge);
    for (const [x1, y1, x2, y2] of [[size - edge, edge, size - edge, size / 2], [size - edge, size - edge, size / 2, size - edge], [edge, size - edge, edge, size / 2], [edge, edge, size / 2, edge]]) pen.arcTo(x1, y1, x2, y2, corner);
    pen.closePath();
    pen.fill();
  }
  return pen.getImageData(0, 0, size, size);
}
