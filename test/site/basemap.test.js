// The streets and names under our colours: the names of the West Philippine Sea, and no lines of claims around the islands.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { featureFilter } from '@maplibre/maplibre-gl-style-spec'; // comes with maplibre-gl
import { WORLD, basemap } from '../../site/js/basemap.js';

const at = ([lon, lat]) => ({ x: 8192 * (lon / 360 + 0.5), y: 8192 * (0.5 - Math.log(Math.tan(Math.PI * (lat / 360 + 0.25))) / (2 * Math.PI)) }); // on the tile of the whole world
/** Whether a layer of the style shows a thing at a position. world: the face of the map. */
const shows = ({ filter }, place, properties, { zoom = 9, world = false } = {}) =>
  featureFilter(filter, 'filter', { [WORLD]: world }).filter({ zoom, globalState: { [WORLD]: world } }, { type: 1, properties, geometry: [[at(place)]] }, { z: 0, x: 0, y: 0 });

test('the map keeps the Philippine names on the West Philippine Sea, and takes out foreign names and claim lines', async (t) => {
  const layers = ['water_name', 'place', 'transportation_name', 'boundary'].map((source) => ({ id: source, type: source === 'boundary' ? 'line' : 'symbol', layout: {}, 'source-layer': source }));
  t.mock.method(globalThis, 'fetch', async () => Response.json({ sources: { openmaptiles: {} }, layers }));
  const styled = (await basemap()).layers;
  const isShown = (source, place, properties) => shows(styled.find(({ id }) => id === source), place, properties);
  const latin = (name) => ({ name, name_en: name, 'name:latin': name });
  const [open_sea, pagAsa, masinloc, legazpi] = [[119, 16], [114.28, 11.05], [117.76, 15.15], [123.74, 13.14]];
  assert.equal(isShown('water_name', open_sea, { class: 'sea', ...latin('West Philippine Sea') }), true);
  assert.equal(isShown('place', pagAsa, { class: 'town', ...latin('Kalayaan') }), true);
  assert.equal(isShown('water_name', [115, 15], { class: 'sea', ...latin('Another Sea') }), false);
  assert.equal(isShown('water_name', [112.4, 14.6], { class: 'strait', name: '海山' }), false);
  for (const source of ['place', 'water_name', 'transportation_name']) assert.equal(isShown(source, pagAsa, latin('Another name')), false, source);
  for (const at of [pagAsa, masinloc]) assert.equal(isShown('boundary', at, { admin_level: 2 }), false);
  assert.equal(isShown('boundary', legazpi, { admin_level: 2, maritime: 1 }), false);
  assert.equal(isShown('boundary', legazpi, { admin_level: 4 }), true);
  for (const source of ['place', 'water_name', 'transportation_name']) assert.equal(isShown(source, legazpi, latin('Albay')), true, source);
});

test('outside of the Philippines nothing that can be disputed has a name or a line: no regions, countries, islands and seas, and no borders', async (t) => {
  const real = [['label_state', 'place', 'symbol'], ['label_other', 'place', 'symbol'], ['label_town', 'place', 'symbol'], ['label_city', 'place', 'symbol'], ['label_country_1', 'place', 'symbol'], ['water_name_point_label', 'water_name', 'symbol'], ['boundary_2', 'boundary', 'line'], ['boundary_disputed', 'boundary', 'line'], ['boundary_3', 'boundary', 'line']];
  t.mock.method(globalThis, 'fetch', async () => Response.json({ sources: { openmaptiles: {} }, layers: real.map(([id, source, type]) => ({ id, type, layout: {}, 'source-layer': source })) }));
  const { layers } = await basemap();
  const layer = (name) => layers.find(({ id }) => id === name);
  for (const gone of ['label_country_1', 'boundary_2', 'boundary_disputed']) assert.equal(layer(gone), undefined, gone);
  const [crimea, dokdo, gulf, berlin, legazpi, laguna] = [[34.1, 45], [131.87, 37.24], [51, 27], [13.4, 52.5], [123.74, 13.14], [121.25, 14.38]];
  for (const world of [true, false]) {
    for (const kind of ['state', 'province', 'region']) assert.equal(shows(layer('label_state'), crimea, { class: kind }, { world }), false, kind);
    assert.equal(shows(layer('label_other'), dokdo, { class: 'island', 'name:latin': 'x' }, { world }), false);
    assert.equal(shows(layer('boundary_3'), berlin, { admin_level: 4 }, { world }), false);
    assert.equal(shows(layer('label_state'), legazpi, { class: 'state' }, { world }), true); // ours keep their names
    assert.equal(shows(layer('label_other'), berlin, { class: 'suburb' }, { world }), true);
    assert.equal(shows(layer('water_name_point_label'), laguna, { class: 'lake', 'name:latin': 'x' }, { world }), true);
  }
  assert.equal(shows(layer('water_name_point_label'), gulf, { class: 'sea', 'name:latin': 'x' }, { world: true }), false);
  // From far away the towns abroad have a name only when the map shows the world.
  assert.deepEqual([true, false].map((world) => shows(layer('label_city'), berlin, { class: 'city' }, { world, zoom: 5 })), [true, false]);
});
