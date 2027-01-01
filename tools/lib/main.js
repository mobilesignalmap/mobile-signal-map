import { existsSync, realpathSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { isMainThread } from 'node:worker_threads';

/** True for the file that somebody started, also through a linked folder, and false when another file or a thread of parts.js imports it. */
export const isStarted = (url) => isMainThread && existsSync(process.argv[1] ?? '') && realpathSync(process.argv[1]) === fileURLToPath(url);
