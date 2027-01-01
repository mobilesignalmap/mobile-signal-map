// Work that is too long for one thread: many jobs of the same kind, in several threads side by side.

import { availableParallelism } from 'node:os';
import { fileURLToPath } from 'node:url';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';

const THREADS = Math.max(1, Math.min(7, availableParallelism() - 2)); // two are left for whoever uses this computer meanwhile

/**
 * Runs work(job, shared) for every job and gives the results in the order of the jobs. work is a function that the module `from` (import.meta.url) exports
 * under the name `name`. Put long jobs first: whichever thread is free takes the next one. What goes in and out is copied.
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

// In a thread. Without await, because the module may import this file too, and then each would wait for the other. Jobs that come before it is there wait.
if (!isMainThread && workerData?.from && workerData.name) {
  import(workerData.from).then((module) => {
    parentPort.on('message', async (job) => parentPort.postMessage(await module[workerData.name](job, workerData.shared)));
  });
}
