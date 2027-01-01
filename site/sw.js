// Keeps what somebody has seen, so that the website opens again without internet. keep() in js/files.js starts it, a moment after a page is there.
//
// tools/site.js writes four things above this line. FILES has every file that we wrote or took from a library, with a hash of what is in it, PAGES has the
// files that each page needs, VERSION changes with any of them, and DATA with the files in data/.

const [OURS, SEEN] = ['mobile-signal-map-', 'mobile-signal-map-data-'];
const SITE = OURS + VERSION; // the website itself: all files in it are of one version
const COPIES = SEEN + DATA; // the data that somebody has seen
const STREETS = /^https:\/\/tiles\.openfreemap\.org\/(styles\/positron|planet)$/; // where the background map has its tiles. The browser keeps those by itself
const PATIENCE_MS = 4000; // with a weak signal, show the older copy after this
const SLOW_MS = 30_000; // and for this long after that, show every copy at once

const isSite = (name) => name.startsWith(OURS) && !name.startsWith(SEEN);
const address = (file) => new URL(file, registration.scope).href;

/** 'js/app.js' for a file of this website, './' for the first page, and null for one that is not ours. What comes behind ? or # does not matter. */
function fileOf(url) {
  const [path] = url.split(/[?#]/);
  if (!path.startsWith(registration.scope)) return null;
  const file = path.slice(registration.scope.length);
  return file === '' || file === 'index.html' ? './' : file;
}

// The website itself

async function isRight(file, answer) {
  const hash = await crypto.subtle.digest('SHA-256', await answer.clone().arrayBuffer());
  return answer.ok && Array.from(new Uint8Array(hash, 0, 5), (byte) => byte.toString(16).padStart(2, '0')).join('') === FILES[file];
}

/** Puts files into the copy of this version, and fails when the host has another version of one. What did not change since the last version is taken from there. */
async function keepSite(files) {
  const site = await caches.open(SITE);
  await Promise.all(files.map(async (file) => {
    if (await site.match(address(file))) return;
    const before = await caches.match(address(file));
    if (before && await isRight(file, before)) return site.put(address(file), before);
    for (const cache of ['force-cache', 'no-cache']) { // what the browser has already, or else what the host has now
      const answer = await fetch(address(file), { cache });
      if (await isRight(file, answer)) return site.put(address(file), answer);
    }
    throw new Error(`${file} is of another version`);
  }));
}

/** All files of these pages. The pages themselves come last: a page counts as kept when its own file is there. */
async function keepPages(pages, others = []) {
  await keepSite([...new Set([...pages.flatMap((page) => PAGES[page]), ...others])].filter((file) => !PAGES[file]));
  await keepSite(pages);
}

self.addEventListener('install', (event) => event.waitUntil((async () => {
  // A new version gets everything the last one had kept, before it takes over.
  const last = (await caches.keys()).filter((name) => isSite(name) && name !== SITE).at(-1);
  if (!last) return;
  const had = (await (await caches.open(last)).keys()).map(({ url }) => fileOf(url)).filter((file) => FILES[file]);
  await keepPages(had.filter((file) => PAGES[file]), had);
})()));

self.addEventListener('activate', (event) => event.waitUntil((async () => {
  await Promise.all((await caches.keys()).filter((name) => isSite(name) && name !== SITE).map((name) => caches.delete(name)));
  await clients.claim();
})()));

let swaps = 0; // if the new version cannot take over, the old one goes on

// Shown for the moment in which the new version takes over. That takes longer while this worker still waits for a file from the host.
const WAIT = `<!doctype html><link rel="icon" href="data:,"><script>
const again = () => location.reload();
navigator.serviceWorker.oncontrollerchange = again;
setTimeout(again, ${PATIENCE_MS});
navigator.serviceWorker.getRegistration().then((one) => one?.waiting || again());
</script>`;

/** A page we have kept gets all of its files from here, and any other page gets all of them from the host. So no page is ever put together from two versions. */
async function siteFile({ request, clientId }, file) {
  if (request.mode === 'navigate') {
    // A new version takes over when nobody looks at the old one any more. Loading a page again, or going to the next one, is such a moment, but the browser
    // does not see it by itself. A page that is hidden now stands in another tab.
    const open = registration.waiting ? await clients.matchAll({ type: 'window' }) : [];
    if (registration.waiting && open.length < 2 && open.every(({ visibilityState }) => visibilityState === 'visible') && ++swaps < 3) {
      registration.waiting.postMessage('take over');
      return new Response(WAIT, { headers: { 'content-type': 'text/html' } });
    }
    return await caches.match(address(file), { cacheName: SITE }) ?? fetch(request.url, { cache: 'no-cache' });
  }
  const page = fileOf((await clients.get(clientId))?.url ?? '');
  if (PAGES[page] && !await caches.match(address(page), { cacheName: SITE })) return fetch(request, { cache: 'no-cache' });
  const kept = await caches.match(address(file), { cacheName: SITE });
  if (kept) return kept;
  await keepSite([file]);
  return caches.match(address(file), { cacheName: SITE });
}

// The data

let slowUntil = 0; // a page needs several files, one after the other. Without this it would wait for each of them on a line that brings nothing

/** The newest file if we can get it soon, else the copy from last time. */
async function dataFile(event) {
  const { url } = event.request;
  const copy = await caches.match(url);
  const fresh = fetch(event.request).then((answer) => {
    // The page does not wait for the copy, and a phone with no room left goes without one.
    event.waitUntil(keepData(url, answer.clone()).catch(() => {}));
    return answer;
  });
  if (!copy) return fresh;
  event.waitUntil(fresh.catch(() => {}));
  if (Date.now() < slowUntil) return copy;
  let timer;
  const late = new Promise((resolve) => { timer = setTimeout(() => { slowUntil = Date.now() + SLOW_MS; resolve(copy); }, PATIENCE_MS); });
  const good = fresh.then((answer) => (answer.ok || answer.status === 404 ? answer : copy), () => copy); // 404: the file is gone. Any other error is the trouble of the host
  return Promise.race([good.finally(() => clearTimeout(timer)), late]);
}

async function keepData(url, answer) {
  if (answer.status === 404) return (await caches.open(COPIES)).delete(url);
  if (!answer.ok || registration.waiting || registration.installing) return; // a newer version is on its way, so this file may be newer than the other copies
  await (await caches.open(COPIES)).put(url, answer);
  // Copies of older data were good as long as there was nothing else.
  for (const name of await caches.keys()) if (name.startsWith(SEEN) && name !== COPIES) await caches.delete(name);
}

const isData = (url) => fileOf(url)?.startsWith('data/') || STREETS.test(url);

self.addEventListener('fetch', (event) => {
  const { url, method } = event.request;
  const file = fileOf(url);
  if (method !== 'GET') return;
  if (isData(url)) event.respondWith(dataFile(event));
  else if (FILES[file]) event.respondWith(siteFile(event, file));
});

/** Keeps these addresses: pages with all of their files, other files of ours, and data. */
async function keepAll(urls) {
  const files = [...new Set(urls.map(fileOf))].filter((file) => FILES[file]);
  await keepPages(files.filter((file) => PAGES[file]), files);
  await Promise.all([...new Set(urls)].filter(isData).map(async (url) => await caches.match(url) || keepData(url, await fetch(url, { cache: 'force-cache' }))));
}

self.addEventListener('message', (event) => {
  if (event.data === 'take over') return self.skipWaiting();
  event.waitUntil(keepAll(event.data).then(() => true, () => false).then((all) => event.ports[0].postMessage(all)));
});
