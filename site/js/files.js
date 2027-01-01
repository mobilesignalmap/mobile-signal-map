// The files of this website. Paths are relative, so it works in any folder of any host. Each file is read once.

const PATIENCE_MS = 20_000; // for the first byte; a slow file may take longer

const asked = new Map();

/** What load() gives, asked for only once under this name. */
export function once(name, load) {
  if (!asked.has(name)) {
    const file = load();
    file.catch(() => asked.delete(name)); // so that the next try asks again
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

/** Browsers from before 2023 may not unpack the grids. They get the search and the panel, without the map. */
export const canUnpack = 'DecompressionStream' in globalThis;

const unpacked = async (path) => new Response((await answer(path)).body.pipeThrough(new DecompressionStream('gzip')));

/** For a file that is there only when somebody tested or reported: null when the server has none. A broken line is still an error. */
export const orNone = (file) => file.catch((error) => { if (error.status === 404) return null; throw error; });

export const readJson = (path) => once(path, async () => (path.endsWith('.gz') ? await unpacked(path) : await answer(path)).json());

/** The bytes of a packed file, without keeping them. */
export const readPacked = async (path) => new Uint8Array(await (await unpacked(path)).arrayBuffer());

export const readBytes = (path) => once(path, () => readPacked(path));

/** What whoever publishes this website has filled in. */
export const readConfig = () => readJson('config.json');

/** Can we take reports? Only with a server and with somebody who is responsible for them. */
export const isOpen = ({ server, operator }) => Boolean(server && operator?.name && operator.email);

/** For a file of ours that does not come although there is internet. This page may be a copy of an older version, and the host has only the new one. Then no
 *  second try helps, but loading the page again does. before() runs first. Gives true when the page is on its way out. */
export async function renew(before = () => {}) {
  const registration = await navigator.serviceWorker?.getRegistration().catch(() => null);
  if (!registration?.waiting || Date.now() - (history.state?.renewed ?? 0) < 60_000) return false; // the old version stays while it is open in another tab
  before();
  history.replaceState({ ...history.state, renewed: Date.now() }, '');
  location.reload();
  return true;
}

/** Asks sw.js for copies of this page and of every file it has read so far, for a visit without internet. more: other pages and files that somebody may need
 *  next. Gives true when all of them are kept. */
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
    // On a first visit a file can still be on its way now. It is not in this list, and sw.js sees only what begins after it came. So tell it when that file is here.
    if (isFirst) {
      new PerformanceObserver((list) => {
        const late = list.getEntries().map(({ name }) => name).filter((name) => !seen.includes(name));
        if (late.length) ask(late);
      }).observe({ type: 'resource' });
    }
    return await ask([location.href, ...seen, ...more.map((file) => new URL(file, document.baseURI).href)]);
  } catch { // this browser cannot do it, or it has no room for us
    return false;
  }
}
