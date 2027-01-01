// Writes data/world/signal/index.bin.gz, which has the networks and the list of existing files, so the page never requests a missing one.
// Also writes the LICENSE.txt files.
//   node tools/world/index.js      run the other tools in this folder first
// The format is described in docs/design.md.

import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { readJson, writeText } from '../lib/files.js';
import { isStarted } from '../lib/main.js';
import { SPEED_MONTHS, YES_OR_NO, notice } from '../lib/ookla.js';
import { root, sourceOf } from '../lib/sources.js';
import { bitsOf, placeOf, readPacked, writeTile } from '../lib/tiles.js';
import { readTested, readWorld } from '../lib/world.js';
import { networksFile } from './signal.js';

/** The names of the files in a folder, up to the first dot. */
const namesIn = (folder) => (existsSync(folder) ? readdirSync(folder).filter((name) => !name.startsWith('.')).map((name) => name.split('.')[0]).sort() : []);

/** One bit per square with this many digits, 1 if there's a file. */
const bitsFor = (names, figures) => bitsOf(names.map((name) => { const [column, row] = placeOf(name); return row * 2 ** figures + column; }), 4 ** figures);

/** The networks that the page needs names for: those on the map, and those that only appear in 5G tests because they're newer than the tower
 *  data. all: the whole list. onMap: the networks that signal.js kept. */
export function networksToName(data, all, onMap) {
  const files = namesIn(join(data, '5g')).map((name) => readPacked(join(data, `5g/${name}.json.gz`)));
  const showed5g = new Set(files.flatMap((towns) => Object.values(towns).flat().map(([id]) => id)));
  return all.flatMap((one) => onMap.find(({ id }) => id === one.id) ?? (showed5g.has(one.id) ? one : []));
}

/** The index as { head, bytes }. networks: [{ id, name, old }]. */
export function makeIndex(data, { networks, tested, leftOut, untested }) {
  const far = Map.groupBy(namesIn(join(data, 'signal/14')).flatMap((name) => namesIn(join(data, 'signal/14', name)).map((id) => [id, name])), ([id]) => id);
  return {
    head: {
      about: 'Estimated 4G signal, from the antennas phones recorded for the Mozilla Location Service. Public domain.', until: '2024-03',
      networks, tested, leftOut, untested, here: namesIn(join(data, 'signal/here')), fiveg: namesIn(join(data, '5g')),
    },
    bytes: [bitsFor(namesIn(join(data, 'signal/16')), 8), bitsFor(namesIn(join(data, 'towns/near')), 7), ...networks.map(({ id }) => bitsFor((far.get(id) ?? []).map(([, name]) => name), 5))],
  };
}

/** The LICENSE.txt of data/world/. */
export const credits = () => {
  const [mozilla, outlines, towns, tests] = ['mozilla', 'outlines', 'towns', 'netztest'].map(sourceOf);
  return `Licenses of the files in this folder (countries other than the Philippines)

signal/      Estimated 4G signal and the network list (networks/world.json in the repo). CC0 1.0: https://creativecommons.org/publicdomain/zero/1.0/
             Calculated from the ${mozilla.name}, March 2024. ${mozilla.licence}: ${mozilla.licenceUrl}
             Source: ${mozilla.url}
             Countries: ${outlines.name}. ${outlines.licence}: ${outlines.url}
             ${YES_OR_NO}

land.bin.gz  Land areas: ${outlines.name}. ${outlines.licence}: ${outlines.url}

towns/, zones.json
             Names, positions, population and time zones of towns, names of regions and countries: GeoNames, ${towns.url}
             ${towns.licence}: ${towns.licenceUrl}
             Changed: limited to places with at least 1,000 people and seats of government, and split into files. Regions and countries removed in disputed
             areas. Time zones reduced to a box around most of their people. Names for the search limited to the local language and up to about 20 others, with
             a few country names added and some Chinese names converted to simplified characters.

5g/          5G detected by phones: RTR-Netztest, Austrian Regulatory Authority for Broadcasting and Telecommunications (RTR), ${tests.url}
             ${tests.licence}: ${tests.licenceUrl}
             Changed: reduced to the town (GeoNames ID, credit above), the network and the newest month, since January 2025.

None of these sources have reviewed or approved this. Speeds are in ../ookla/, under a different license.
`;
};

if (isStarted(import.meta.url)) {
  const data = join(root, 'data/world');
  const world = readWorld();
  const { head, bytes } = makeIndex(data, { networks: networksToName(data, world.networks, readJson(networksFile)), tested: readTested(world), leftOut: world.leftOut, untested: Object.keys(readJson(root, 'networks/world.json').untested.countries) });
  const size = writeTile(join(data, 'signal/index.bin.gz'), head, ...bytes);
  writeText(join(data, 'LICENSE.txt'), credits());
  writeText(join(root, 'data/ookla/world/LICENSE.txt'), notice({
    title: 'Mobile and Wi-Fi speeds worldwide', months: SPEED_MONTHS,
    changes: `Averaged the tiles into larger ones and split them into files. Tiles with fewer than 5 devices have no values, only the color of a larger tile
around them. They are left out in countries where networks are not shown because of an armed conflict or attacks on cell towers.`,
  }));
  console.log(`index: ${size} bytes`);
}
