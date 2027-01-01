// data/world/signal/index.bin.gz: the networks, and which files there are, so that the page never asks for one that does not exist. And the LICENSE.txt files.
//   node tools/world/index.js      run the other tools of this folder first
// docs/design.md says what is in it.

import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { readJson, writeText } from '../lib/files.js';
import { isStarted } from '../lib/main.js';
import { SPEED_MONTHS, YES_OR_NO, notice } from '../lib/ookla.js';
import { root, sourceOf } from '../lib/sources.js';
import { bitsOf, placeOf, readPacked, writeTile } from '../lib/tiles.js';
import { readTested, readWorld } from '../lib/world.js';
import { networksFile } from './signal.js';

/** The names of the files in a folder, without what comes after the first dot. */
const namesIn = (folder) => (existsSync(folder) ? readdirSync(folder).filter((name) => !name.startsWith('.')).map((name) => name.split('.')[0]).sort() : []);

/** A bit for each square with this many figures, 1 where there is a file. */
const bitsFor = (names, figures) => bitsOf(names.map((name) => { const [column, row] = placeOf(name); return row * 2 ** figures + column; }), 4 ** figures);

/** The networks that the page has to name: those on the map, and those that only phones with 5G showed, because they are younger than the records. all: the whole list.
 *  onMap: what signal.js left over. */
export function networksToName(data, all, onMap) {
  const files = namesIn(join(data, '5g')).map((name) => readPacked(join(data, `5g/${name}.json.gz`)));
  const showed5g = new Set(files.flatMap((towns) => Object.values(towns).flat().map(([id]) => id)));
  return all.flatMap((one) => onMap.find(({ id }) => id === one.id) ?? (showed5g.has(one.id) ? one : []));
}

/** { head, bytes } of the index. networks: [{ id, name, old }]. */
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
  return `The world outside of the Philippines: what is in this folder, and whose it is

signal/      Where phones recorded 4G antennas until March 2024, from the ${mozilla.name}.
             ${mozilla.licence}: ${mozilla.licenceUrl}
             Source: ${mozilla.url}
             We worked out the masts, the signal around them and the squares in which a network is shown. The names of the networks are our own list,
             networks/world.json in the repository. Our part is CC0: https://creativecommons.org/publicdomain/zero/1.0/
             Which countries a code belongs to is checked with ${outlines.name}. ${outlines.licence}: ${outlines.url}
             ${YES_OR_NO}

land.bin.gz  The land of the world, from ${outlines.name}. ${outlines.licence}.

towns/, zones.json
             Names, positions, people and time zones of towns, and names of regions and countries: GeoNames, ${towns.url}
             ${towns.licence}: ${towns.licenceUrl}
             Changed: only places with 1,000 people or more and seats of government, cut into files, no region and country at disputed places, and a box around
             most of the people of each time zone. For the search we took names in the language of the country and in up to about 20 others, and added
             a few names of countries. Some Chinese names we wrote with the simple signs of today.

5g/          Phones that showed 5G: RTR-Netztest, by the Austrian Regulatory Authority for Broadcasting and Telecommunications (RTR), ${tests.url}
             ${tests.licence}: ${tests.licenceUrl}
             Changed: only the town (numbers of GeoNames, credit above), the network and the newest month, since January 2025.

None of them checked or approved this. The measured speeds are not in this folder. They have their own licence, in the folder ookla.
`;
};

if (isStarted(import.meta.url)) {
  const data = join(root, 'data/world');
  const world = readWorld();
  const { head, bytes } = makeIndex(data, { networks: networksToName(data, world.networks, readJson(networksFile)), tested: readTested(world), leftOut: world.leftOut, untested: Object.keys(readJson(root, 'networks/world.json').untested.countries) });
  const size = writeTile(join(data, 'signal/index.bin.gz'), head, ...bytes);
  writeText(join(data, 'LICENSE.txt'), credits());
  writeText(join(root, 'data/ookla/world/LICENSE.txt'), notice({
    title: 'Measured speeds of the whole world', months: SPEED_MONTHS,
    changes: 'We averaged the squares into larger ones, and cut them into files. A square with fewer than 5 phones has no number of its own, only the colour of the one around it. In countries where a war is fought such squares are left out.',
  }));
  console.log(`index: ${size} bytes`);
}
