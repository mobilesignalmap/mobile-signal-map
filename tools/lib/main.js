import { existsSync, realpathSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { isMainThread } from 'node:worker_threads';

/** True if the file was started directly, also through a symlink. False if another file or a worker of parts.js imports it. */
export const isStarted = (url) => isMainThread && existsSync(process.argv[1] ?? '') && realpathSync(process.argv[1]) === fileURLToPath(url);
