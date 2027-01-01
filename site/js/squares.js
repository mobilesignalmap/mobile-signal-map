// The measured speeds on the map: squares of about 600 metres close by, and larger ones from far away.

import { COUNTRY } from './country.js';
import { color } from './dom.js';
import { readJson } from './files.js';
import { FADE } from './layer.js';
import { speedAbout } from './speed.js';
import { FAR, filesInView, squareBox, squareFeatures, squaresFile } from './speeds.js';

const CLOSE = 9; // from this zoom on, the small squares
const NOTHING = { type: 'FeatureCollection', features: [] };

/** The colours of a set. The same shade means another speed at home, so it has colours of its own. */
const paint = (set) => {
  const [first, ...others] = [1, 2, 3, 4, 5].map((step) => color(`${set}-${step}`));
  return ['step', ['get', 'step'], first, ...others.flatMap((shade, i) => [i + 1, shade])];
};

export function addSquares(map, before) {
  map.addSource('speed', { type: 'geojson', data: NOTHING, tolerance: 0 }); // else the map leaves out squares smaller than a pixel: on a small phone all of them
  map.addLayer({
    id: 'speed', type: 'fill', source: 'speed', filter: ['!=', ['get', 'step'], null],
    paint: { 'fill-color': paint('mobile'), 'fill-opacity': ['interpolate', ['linear'], ['zoom'], ...FADE.flat()], 'fill-antialias': false },
  }, before);
}

/** The squares of the whole country. */
export const readFar = (set) => readJson(`data/ookla/${set}/far/${COUNTRY}.json`);

let turn = 0;

/** Draws the squares of a set in view, or none. */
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

// From far away half squares are only noise, so all are drawn whole there. The key says that some colours come from around.
function whole(feature) {
  const [w, s, e, n] = squareBox(feature.properties.key);
  return { ...feature, geometry: { type: 'Polygon', coordinates: [[[w, s], [e, s], [e, n], [w, n], [w, s]]] } };
}
