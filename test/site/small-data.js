// A made-up corner of a country, for tests that need no real data, and a website built from it.
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { buildSite } from '../../tools/site.js';
import { EMPTY } from '../needs.js';

// Squares of 0.02 degrees, about 2.2 km. The second barangay of Legazpi has a hole, and San Isidro in Naga has two parts.
export const square = (west, south, size = 0.02) => [[west, south], [west + size, south], [west + size, south + size], [west, south + size], [west, south]];
const shape = (id, type, coordinates) => ({ type: 'Feature', id, properties: {}, geometry: { type, coordinates } });
const barangay = (code, name) => ({ code, name, center: [123, 13] });

export const DATA = {
  'ph/towns.json': {
    edition: 'test', provinces: ['Albay', 'Camarines Sur', 'Metro Manila', 'Cotabato', 'Tawi-Tawi'],
    towns: [
      ['0500506000', 'City of Legazpi', 0, [123, 13, 123.04, 13.02], ['Legazpi City']],
      ['0501724000', 'City of Naga', 1, [123.1, 13, 123.2, 13.02], ['Naga City']],
      ['0501735000', 'San José', 1, [123.3, 13, 123.32, 13.02], []],
      ['1380600000', 'City of Manila', 2, [121, 14, 121.1, 14.1], ['Manila City', 'Tondo']],
      ['1381300000', 'Quezon City', 2, [121, 14.6, 121.1, 14.7], []],
      ['0501736000', 'Manila', 1, [123.4, 13, 123.42, 13.02], []],
      ['1204711000', 'Midsayap', 3, [124.4, 7, 124.6, 7.2], []],
      ['1907005000', "T'Boli", 4, [119.9, 5, 120, 5.1], []],
    ],
  },
  'ph/names.json': {
    '0500506000': [['0500506001', 'Bgy. 48 - Bagong Abre'], ['0500506002', 'San Isidro']],
    '0501724000': [['0501724001', 'San Isidro'], ['0501724002', 'Sto. Niño', 'Tabuco Centro']],
    '0501735000': [['0501735001', 'Santa Cruz (Pob.)']],
    1380600000: [['1380601001', 'Barangay 1']],
    1381300000: [['1381300001', 'Barangay 1'], ['1381300002', 'Quezon']],
  },
  'ph/town/0500506000.json': {
    code: '0500506000', name: 'City of Legazpi', province: 'Albay',
    barangays: [barangay('0500506001', 'Bgy. 48 - Bagong Abre'), barangay('0500506002', 'San Isidro')],
    shapes: { type: 'FeatureCollection', features: [
      shape('0500506001', 'Polygon', [square(123, 13)]),
      shape('0500506002', 'Polygon', [square(123.02, 13), square(123.028, 13.008, 0.004)]),
    ] },
  },
  'ph/town/0501724000.json': {
    code: '0501724000', name: 'City of Naga', province: 'Camarines Sur',
    barangays: [barangay('0501724001', 'San Isidro')],
    shapes: { type: 'FeatureCollection', features: [shape('0501724001', 'MultiPolygon', [[square(123.1, 13)], [square(123.18, 13)]])] },
  },
};

/** Builds a website with this data and these settings. load() gives one of its scripts to Node. Call remove() at the end. */
export function smallSite({ data = DATA, settings } = {}) {
  const temp = mkdtempSync(join(tmpdir(), 'mobile-signal-map-'));
  for (const [path, content] of Object.entries(data)) {
    mkdirSync(join(temp, 'data', path, '..'), { recursive: true });
    writeFileSync(join(temp, 'data', path), JSON.stringify(content));
  }
  const dir = buildSite({ out: join(temp, 'site'), data: join(temp, 'data'), settings: { ...EMPTY, ...settings } });
  writeFileSync(join(dir, 'package.json'), '{ "type": "module" }'); // so that Node reads the scripts the way a browser does
  return {
    dir,
    data: join(temp, 'data'),
    text: (path) => readFileSync(join(dir, path), 'utf8'),
    load: (path, query = '') => import(pathToFileURL(join(dir, path)) + query),
    remove: () => rmSync(temp, { recursive: true, force: true }),
  };
}
