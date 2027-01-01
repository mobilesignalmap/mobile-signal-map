// Asks for the files of the first picture while the large scripts of the page are still on their way. files.js reads every file only once, so app.js finds them
// there. If one of them does not come, app.js asks again and says so.

import { firstBox, startsAbroad } from './start.js';
import { readFrame, readGrid } from './strength.js';

const files = startsAbroad
  ? [firstBox(), import('./world.js').then(({ openWorld }) => openWorld()), import('./world-layer.js'), import('./world-tiles.js')]
  : [readFrame(), readGrid('land')];
files.forEach((file) => file.catch(() => {}));
