// Area IDs: 'h8:8869...' is an H3 hexagon of about 0.7 km2, 'h6:8669...' one of about 36 km2,
// and 'ph:0500506012' an official place code with its country.

import { cellToParent, getResolution, isValidCell, latLngToCell } from 'h3-js';

const HEX = /^h([68]):([0-9a-f]{15})$/;
const PLACE = /^([a-z]{2}):([0-9A-Z]{1,16})$/;

export function parseArea(text) {
  if (typeof text !== 'string') return null;
  const hex = HEX.exec(text);
  if (hex) return isValidCell(hex[2]) && getResolution(hex[2]) === +hex[1] ? { type: 'hex', res: +hex[1], cell: hex[2] } : null;
  const place = PLACE.exec(text);
  return place ? { type: 'place', country: place[1], code: place[2] } : null;
}

/** The two hexagons around a point. Runs on the phone. The point itself is never sent. */
export function hexAreas(lat, lon) {
  const cell = latLngToCell(lat, lon, 8);
  return [`h8:${cell}`, `h6:${cellToParent(cell, 6)}`];
}
