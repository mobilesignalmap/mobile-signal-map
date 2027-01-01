// Speed squares on the Philippine map: about 600 m wide when zoomed in, and larger when zoomed out.

import { COUNTRY } from './country.js';
import { color } from './dom.js';
import { readJson } from './files.js';
import { FADE } from './layer.js';
import { speedAbout } from './speed.js';
import { FAR, filesInView, squareBox, squareFeatures, squaresFile } from './speeds.js';

const CLOSE = 9; // small squares from this zoom
const NOTHING = { type: 'FeatureCollection', features: [] };

/** The colors of a set. Wi-Fi has its own, because its steps are at different speeds. */
const paint = (set) => {
  const [first, ...others] = [1, 2, 3, 4, 5].map((step) => color(`${set}-${step}`));
  return ['step', ['get', 'step'], first, ...others.flatMap((shade, i) => [i + 1, shade])];
};

export function addSquares(map, before) {
  map.addSource('speed', { type: 'geojson', data: NOTHING, tolerance: 0 }); // otherwise squares smaller than a pixel are dropped, which is all of them on a small phone
  map.addLayer({
    id: 'speed', type: 'fill', source: 'speed', filter: ['!=', ['get', 'step'], null],
    paint: { 'fill-color': paint('mobile'), 'fill-opacity': ['interpolate', ['linear'], ['zoom'], ...FADE.flat()], 'fill-antialias': false },
  }, before);
}

/** The squares of the whole country. */
export const readFar = (set) => readJson(`data/ookla/${set}/far/${COUNTRY}.json`);

let turn = 0;

/** Draws the squares of a set in view. Without a set, removes them. */
export async function drawSquares(map, set) {
  const mine = ++turn;
  let features = [];
  if (set && map.getZoom() < CLOSE) {
    features = squareFeatures(await readFar(set), set, FAR).map(whole);
  } else if (set) {
    const view = map.getBounds().toArray().flat();
    const names = filesInView(view, await speedAbout(set));
    const files = await Promise.all(names.map((name) => readJson(squaresFile(name, set))));
    features = files.flatMap((file) => squareFeatures(file, set));
  }
  if (mine !== turn) return;
  if (set) map.setPaintProperty('speed', 'fill-color', paint(set));
  map.getSource('speed').setData({ type: 'FeatureCollection', features });
}

// When zoomed out, half squares are only noise, so all of them are drawn whole.
function whole(feature) {
  const [w, s, e, n] = squareBox(feature.properties.key);
  return { ...feature, geometry: { type: 'Polygon', coordinates: [[[w, s], [e, s], [e, n], [w, n], [w, s]]] } };
}
