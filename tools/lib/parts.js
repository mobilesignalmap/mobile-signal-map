// Runs many jobs of the same kind in worker threads.

import { availableParallelism } from 'node:os';
import { fileURLToPath } from 'node:url';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';

const THREADS = Math.max(1, Math.min(7, availableParallelism() - 2)); // leaves two cores free

/**
 * Runs work(job, shared) for every job and returns the results in the order of the jobs. work is the function `name` exported by the module
 * `from` (import.meta.url). Put long jobs first, because each free thread takes the next one. Arguments and results are copied.
 */
export async function sideBySide(from, name, jobs, shared = {}, threads = THREADS) {
  const results = new Array(jobs.length);
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(threads, jobs.length) }, () => new Promise((resolve, reject) => {
    const thread = new Worker(fileURLToPath(import.meta.url), { workerData: { from, name, shared } });
    let mine;
    const more = () => {
      if (next === jobs.length) { thread.terminate(); return resolve(); }
      mine = next++;
      return thread.postMessage(jobs[mine]);
    };
    thread.on('error', (error) => { next = jobs.length; reject(error); });
    thread.on('message', (result) => { results[mine] = result; more(); });
    more();
  })));
  return results;
}

// In a worker. The import isn't awaited, because the module may import this file too, which would be a deadlock. Jobs that arrive before the
// module has loaded are queued.
if (!isMainThread && workerData?.from && workerData.name) {
  import(workerData.from).then((module) => {
    parentPort.on('message', async (job) => parentPort.postMessage(await module[workerData.name](job, workerData.shared)));
  });
}
