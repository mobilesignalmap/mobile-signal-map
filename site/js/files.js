// Loads the files of this website, each of them once. Paths are relative, so it works in any folder on any host.

const PATIENCE_MS = 20_000; // until the first byte. A large file can take longer

const asked = new Map();

/** The result of load(), which is called only once per name unless it fails. */
export function once(name, load) {
  if (!asked.has(name)) {
    const file = load();
    file.catch(() => asked.delete(name)); // the next call tries again
    asked.set(name, file);
  }
  return asked.get(name);
}

async function answer(path) {
  const patience = new AbortController();
  const timer = setTimeout(() => patience.abort(), PATIENCE_MS);
  const response = await fetch(path, { signal: patience.signal }).finally(() => clearTimeout(timer));
  if (!response.ok) throw Object.assign(new Error(`${path} answered ${response.status}`), { status: response.status });
  return response;
}

/** Browsers from before 2023 may not be able to unpack the grids. They get the search and the panel, without the map. */
export const canUnpack = 'DecompressionStream' in globalThis;

const unpacked = async (path) => new Response((await answer(path)).body.pipeThrough(new DecompressionStream('gzip')));

/** For files that only exist where there are tests or reports: null on a 404. Other errors are still thrown. */
export const orNone = (file) => file.catch((error) => { if (error.status === 404) return null; throw error; });

export const readJson = (path) => once(path, async () => (path.endsWith('.gz') ? await unpacked(path) : await answer(path)).json());

/** The content of a gzipped file. It isn't kept in memory. */
export const readPacked = async (path) => new Uint8Array(await (await unpacked(path)).arrayBuffer());

export const readBytes = (path) => once(path, () => readPacked(path));

/** The settings of this copy of the website. */
export const readConfig = () => readJson('config.json');

/** Whether the website accepts reports. That takes a server, and an operator with a name and an email address. */
export const isOpen = ({ server, operator }) => Boolean(server && operator?.name && operator.email);

/**
 * For a file that doesn't load although there's a connection. This page may be a saved copy of an older version, while the
 * host only has the files of the new one. Trying again doesn't help then, but reloading the page does.
 * before() runs first. Resolves to true if the page is reloading.
 */
export async function renew(before = () => {}) {
  const registration = await navigator.serviceWorker?.getRegistration().catch(() => null);
  if (!registration?.waiting || Date.now() - (history.state?.renewed ?? 0) < 60_000) return false; // at most once a minute, because the old version stays as long as it's open in another tab
  before();
  history.replaceState({ ...history.state, renewed: Date.now() }, '');
  location.reload();
  return true;
}

/**
 * Asks sw.js to save this page and every file it has read so far, for offline use. more: other pages and files that may be
 * needed next. Resolves to true if all of them were saved.
 */
export async function keep(...more) {
  try {
    const isFirst = !navigator.serviceWorker.controller;
    await navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' });
    const { active } = await navigator.serviceWorker.ready;
    const ask = (urls) => new Promise((resolve) => {
      const { port1, port2 } = new MessageChannel();
      port1.onmessage = ({ data }) => resolve(data);
      active.postMessage(urls, [port2]);
    });
    const seen = performance.getEntriesByType('resource').map(({ name }) => name);
    // On a first visit, some files may still be loading. They aren't in this list, and sw.js only sees requests that
    // start after it's active. Report them once they're here.
    if (isFirst) {
      new PerformanceObserver((list) => {
        const late = list.getEntries().map(({ name }) => name).filter((name) => !seen.includes(name));
        if (late.length) ask(late);
      }).observe({ type: 'resource' });
    }
    return await ask([location.href, ...seen, ...more.map((file) => new URL(file, document.baseURI).href)]);
  } catch { // not supported, or the storage is full
    return false;
  }
}
