// Requests the files for the first view while the large scripts are still loading. files.js reads each file only once, so
// app.js reuses them. If one fails, app.js requests it again and shows the error.

import { firstBox, startsAbroad } from './start.js';
import { readFrame, readGrid } from './strength.js';

const files = startsAbroad
  ? [firstBox(), import('./world.js').then(({ openWorld }) => openWorld()), import('./world-layer.js'), import('./world-tiles.js')]
  : [readFrame(), readGrid('land')];
files.forEach((file) => file.catch(() => {}));
