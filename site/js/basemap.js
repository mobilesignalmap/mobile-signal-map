// The background map. On this page colour means signal and nothing else, so the sea and the roads are white. The grey land comes from layer.js, and in the rest of the
// world from world-layer.js.

import { AROUND } from './country.js';

const STYLE = 'https://tiles.openfreemap.org/styles/positron';
const PATIENCE_MS = 4000; // for the style. It comes from another host, and all that matters is on ours

// The colours of the ground, the edges of roads, the rails, the signs, all borders of countries, and their names.
const GONE = [
  'park', 'landcover_ice_shelf', 'landcover_glacier', 'landcover_wood', 'landuse_residential',
  'highway_major_subtle', 'highway_motorway_subtle', 'highway_motorway_casing', 'highway_major_casing', 'highway_motorway_bridge_casing',
  'tunnel_motorway_casing', 'aeroway-runway-casing', 'highway_path', 'highway-name-path',
  'railway_dashline', 'railway_transit', 'railway_transit_dashline', 'railway_service', 'railway_service_dashline',
  'highway-shield-non-us', 'highway-shield-us-interstate', 'road_shield_us', 'airport', 'waterway_line_label',
  'boundary_2', 'boundary_disputed', 'label_country_1', 'label_country_2', 'label_country_3',
];

export const SEA = '#ffffff';
const width = (...stops) => ['interpolate', ['exponential', 1.4], ['zoom'], ...stops.flat()];
const road = (...stops) => ({ 'line-color': '#ffffff', 'line-opacity': 1, 'line-width': width(...stops) });
const PAINT = {
  background: { 'background-color': SEA }, // the land is ours: see layer.js
  water: { 'fill-color': SEA },
  waterway: { 'line-color': SEA },
  highway_minor: { ...road([12, 0.4], [14, 1.6], [16, 5], [20, 20]), 'line-opacity': ['interpolate', ['linear'], ['zoom'], 11.5, 0, 13, 0.75, 15, 1] },
  highway_major_inner: road([10, 0.6], [12, 1.4], [14, 3.4], [16, 8], [20, 22]),
  highway_motorway_inner: road([6, 0.6], [10, 1.6], [12, 2.6], [14, 5], [16, 11], [20, 30]),
  highway_motorway_bridge_inner: road([6, 0.6], [10, 1.6], [12, 2.6], [14, 5], [16, 11], [20, 30]),
  railway: { 'line-color': '#ffffff', 'line-width': 1 },
  boundary_3: { 'line-color': '#17212a', 'line-opacity': 0.16, 'line-width': 0.8, 'line-dasharray': [1, 0] },
  building: { 'fill-color': '#1d2730', 'fill-outline-color': 'rgba(0,0,0,0)', 'fill-opacity': ['interpolate', ['linear'], ['zoom'], 13, 0, 15, 0.07] },
};

// On the West Philippine Sea the background map also writes foreign names, and it draws the claims of several countries as
// lines around the islands and shoals. We take those out and keep the two Philippine names it has there.
const OUR_NAMES = ['West Philippine Sea', 'Kalayaan'];
const box = (west, south, east, north) => [[[west, south], [east, south], [east, north], [west, north], [west, south]]];
const WEST_SEA = { type: 'Polygon', coordinates: box(105, 3, 119.7, 24) };
const ISLANDS = { type: 'MultiPolygon', coordinates: [box(111, 6.5, 116.6, 12.3), box(117.4, 14.9, 118.1, 15.4)] }; // Kalayaan, Bajo de Masinloc

// From far away only the towns of this country have their name on the map, until it shows the world: app.js sets this state of the map.
export const WORLD = 'world';
const isWorld = ['==', ['global-state', WORLD], true];
const isHome = ['within', AROUND];
// Outside of the Philippines only towns, what is in them, and lakes have a name. Names of regions, islands and seas are often disputed, so none of them stands here.
const isOneOf = (...classes) => ['all', ['!', isHome], ['in', ['get', 'class'], ['literal', classes]]];
const REGIONS = isOneOf('state', 'province', 'region', 'county', 'district', 'island', 'archipelago');
const SEAS = ['all', isWorld, isOneOf('ocean', 'sea', 'bay', 'strait')]; // the map of the Philippines keeps those around it

/** The style of the map service in our colours. The land and the strength go in right after the background, under the borders, the water and the roads. */
export async function basemap() {
  let style;
  try {
    const response = await fetch(STYLE, { signal: AbortSignal.timeout(PATIENCE_MS) });
    if (!response.ok) throw new Error(response.status);
    style = await response.json();
  } catch {
    return { version: 8, sources: {}, layers: [{ id: 'background', type: 'background', paint: PAINT.background }] }; // the strength alone still shows the country
  }
  const isWater = ({ id }) => id === 'water' || id === 'waterway';
  const isBorder = ({ id }) => id === 'boundary_3'; // of towns: they go under the water, where they only confuse
  const kept = style.layers.filter(({ id }) => !GONE.includes(id));
  const order = (layer) => (layer.type === 'background' ? 0 : isBorder(layer) ? 1 : isWater(layer) ? 2 : 3);
  const layers = kept.sort((a, b) => order(a) - order(b)).map((layer) => ({
    ...layer,
    ...(PAINT[layer.id] && { paint: { ...layer.paint, ...PAINT[layer.id] } }),
    ...(layer.type === 'symbol' && label(layer)),
    ...(layer['source-layer'] === 'boundary' && { filter: ['all', layer.filter ?? true, isHome, ['!', ['any', ['==', ['get', 'maritime'], 1], ['within', ISLANDS]]]] }),
  }));
  // Without an address for letters, MapLibre draws them itself with the font of the page. The pictures of the style are a big file, and we need only the dot
  // of a town, so we draw that too.
  return { version: 8, sources: { openmaptiles: style.sources.openmaptiles }, layers };
}

/** The dot beside the name of a town, for three pixels of the screen per pixel of the page. */
export function townDot() {
  const pen = Object.assign(document.createElement('canvas'), { width: 18, height: 18 }).getContext('2d');
  pen.fillStyle = '#1d2730';
  pen.arc(9, 9, 7.5, 0, 2 * Math.PI);
  pen.fill();
  return pen.getImageData(0, 0, 18, 18);
}

function label({ id, filter, layout, paint, 'source-layer': source }) {
  const near = ['within', ISLANDS];
  const atSea = ['all', ['within', WEST_SEA], ['any', ['==', ['get', 'class'], 'sea'], ['!', ['has', 'name:latin']]]];
  const foreign = ['all', ['!', ['in', ['get', 'name_en'], ['literal', OUR_NAMES]]], source === 'water_name' ? ['any', near, atSea] : near];
  const big = /city/.test(id);
  const abroad = ['all', ['==', ['step', ['zoom'], true, 7, false], true], ['!', isHome], ['!', isWorld]];
  const water = source === 'water_name';
  return {
    filter: ['all', filter ?? true, ['!', foreign], ...(water ? [['!', SEAS]] : [['!', REGIONS], ['!', abroad]])],
    layout: {
      ...layout,
      'text-field': ['coalesce', ['get', 'name_en'], ['get', 'name:latin'], ['get', 'name']],
      'text-font': [big ? 'Label Semibold' : 'Label Medium'],
      ...(layout['icon-image'] && { 'icon-image': ['step', ['zoom'], 'town', big ? 9 : 10, ''], 'icon-size': big ? 1 : 0.7 }),
      ...(water && { 'text-letter-spacing': 0.05 }),
      ...(id === 'label_other' && { 'text-transform': 'none', 'text-letter-spacing': 0, 'text-size': ['interpolate', ['linear'], ['zoom'], 11, 11, 15, 13] }),
      ...(id === 'label_state' && { 'text-transform': 'none', 'text-letter-spacing': 0.02 }),
    },
    paint: { ...paint, 'text-color': water ? '#7c8a95' : '#1d2730', 'text-halo-color': water ? SEA : '#ffffff', 'text-halo-width': 1.4, 'text-halo-blur': 0.2 },
  };
}
