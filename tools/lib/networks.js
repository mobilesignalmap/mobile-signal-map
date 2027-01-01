// Reads the files in networks/ for countries with their own map. All others are in world.json, see world.js.

import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { readJson } from './files.js';
import { root } from './sources.js';

export const ownNetworks = () =>
  readdirSync(join(root, 'networks')).filter((name) => /^[a-z]{2}\.json$/.test(name)).sort().map((name) => readJson(root, 'networks', name));
