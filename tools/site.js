// Puts the website together in build/site: our own files, the libraries it uses, and the data.
//   node tools/site.js                                 build it
//   node tools/site.js --serve                         build it and show it at http://127.0.0.1:8137, as it will be online
//   node tools/site.js --serve reports                 the same with the report form, and a pretend server that keeps the reports in memory
//   node tools/site.js --serve http://127.0.0.1:8080   the same with the report form and a real server
// A number after --serve is another port.

import { createHash } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { basename, dirname, extname, join, posix, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';
import { parseArea } from '../core/area.js';
import { isToken } from '../core/token.js';
import { howToGet, missingParts } from './get-data.js';
import { isStarted } from './lib/main.js';
import { ownNetworks } from './lib/networks.js';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const DATA = join(ROOT, 'data');
const PORT = 8137;

// Which files of each library the browser needs. The licence goes along, as every one of them asks.
const LIBRARIES = {
  'h3-js': { 'dist/browser/h3-js.es.js': 'h3-js.js', LICENSE: 'h3-js.LICENSE.txt', NOTICE: 'h3-js.NOTICE.txt' },
  'maplibre-gl': {
    'dist/maplibre-gl.mjs': 'maplibre-gl.mjs', 'dist/maplibre-gl-worker.mjs': 'maplibre-gl-worker.mjs',
    'dist/maplibre-gl.css': 'maplibre-gl.css', 'LICENSE.txt': 'maplibre-gl.LICENSE.txt',
  },
};

// Files that live elsewhere in this repository, and where they stand on the website.
const OTHERS = {
  LICENSE: 'LICENSE.txt',
  'brand/icon/favicon.svg': 'favicon.svg', 'brand/icon/favicon-32.png': 'favicon-32.png', 'brand/icon/apple-touch-icon.png': 'apple-touch-icon.png',
  'brand/icon/app-icon-192.png': 'app-icon-192.png', 'brand/icon/app-icon-512.png': 'app-icon-512.png', 'brand/icon/app-icon-maskable-512.png': 'app-icon-maskable-512.png',
  'brand/ookla/share.png': 'share/share.png', 'brand/ookla/world.png': 'share/world.png', 'brand/ookla/CREDIT.txt': 'share/CREDIT.txt',
};

/**
 * Builds the website into the folder out. settings go on top of site/config.json. Without withData the big files of data stay where they are, for
 * serveSite(), which reads them from there.
 */
export function buildSite({ out = join(ROOT, 'build/site'), data = DATA, settings = {}, withData = true } = {}) {
  if (!existsSync(data)) throw new Error(`There is no data in ${data}. Get it first: npm run get-data`);
  rmSync(out, { recursive: true, force: true });
  cpSync(join(ROOT, 'site'), out, { recursive: true, filter: (path) => basename(path) !== '.DS_Store' });
  if (withData) cpSync(data, join(out, 'data'), { recursive: true });
  // The lists in networks/ are no part of the made data, so they come from there.
  for (const { country } of ownNetworks()) {
    for (const [from, to] of [[`${country}.json`, 'networks.json'], [`home/${country}.json`, 'home.json']]) {
      if (existsSync(join(ROOT, 'networks', from))) write(out, `data/${country}/${to}`, readFileSync(join(ROOT, 'networks', from)));
    }
  }
  for (const [from, to] of Object.entries(OTHERS)) write(out, to, readFileSync(join(ROOT, from)));

  for (const file of readdirSync(join(ROOT, 'core'))) {
    const code = readFileSync(join(ROOT, 'core', file), 'utf8');
    write(out, `core/${file}`, code.replace("from 'h3-js'", "from '../vendor/h3-js.js'")); // a browser needs the path
  }
  for (const [library, files] of Object.entries(LIBRARIES)) {
    for (const [from, to] of Object.entries(files)) {
      const text = readFileSync(join(ROOT, 'node_modules', library, from), 'utf8')
        .replace(/\n\/\/# sourceMappingURL=\S+\s*$/, '\n'); // we do not ship the map files
      write(out, `vendor/${to}`, to.endsWith('.css') ? text.replace(/url\("data:[^"]*"\)/g, 'none') : text); // pictures of buttons that we do not have, most of the file
    }
  }

  rmSync(join(out, 'i18n'), { recursive: true });
  for (const [part, words] of Object.entries(cutWords())) write(out, `i18n/${part}.json`, JSON.stringify(words));
  const config = { ...readJson(out, 'config.json'), ...settings };
  write(out, 'config.json', JSON.stringify(config));

  const { website } = config;
  if (website) for (const page of ['index.html', 'ph.html']) write(out, page, readFileSync(join(out, page), 'utf8').replace('content="share/', `content="${website.replace(/\/*$/, '/')}share/`));

  // Every page may talk to our own server too, when there is one, and asks for its scripts all at once.
  for (const page of pagesOf(out)) {
    const text = readFileSync(join(out, page), 'utf8');
    const starts = [...text.matchAll(/<script type="module"[^>]* src="(.+?)">/g)].map(([, file]) => file);
    write(out, page, text
      .replace("connect-src 'self'", config.server ? `connect-src 'self' ${new URL(config.server).origin}` : '$&')
      .replace('</head>', `${[...new Set(starts.flatMap((start) => [start, ...importsOf(out, start)]))].map((file) => `  <link rel="modulepreload" href="${file}">\n`).join('')}</head>`));
  }
  finishSite(out, withData ? null : data);
  return out;
}

const pagesOf = (out) => readdirSync(out).filter((file) => file.endsWith('.html')).sort();

/** Nobody needs all words at once, so i18n/en.json becomes i18n/map.json, i18n/report.json and so on. Gives { map: {...}, report: {...}, ... }. */
export function cutWords() {
  const { common, ...parts } = readJson(ROOT, 'site/i18n/en.json');
  return Object.fromEntries(Object.entries(parts).map(([part, words]) => [part, { ...common, ...words }]));
}

const hash = (...content) => content.reduce((all, one) => all.update(one), createHash('sha256')).digest('hex').slice(0, 10);

/** What the files of a data folder have in them, in one short text. New results every week do not make the rest older: they are in the folders results/ and
 *  in index.json, which the website does not read. */
const hashData = (folder, read = (file) => readFileSync(join(folder, file))) => hash(...(existsSync(folder) ? filesIn(folder) : []).filter((file) => file !== 'index.json' && !/(^|\/)results\//.test(file)).flatMap((file) => [file, read(file)]));
/** The same for a folder that is only shown on this computer, by the sizes and times of its files: reading all of them takes seconds. */
const lookAtData = (folder) => hashData(folder, (file) => { const { size, mtimeMs } = statSync(join(folder, file)); return `${size} ${mtimeMs}`; });
const known = new Map(); // of the big folder: the tests build many websites from the same one

/** The last step: tells the service worker which files belong to this version. Call it again after a change in out. data: the folder with the data that is not in out,
 *  or null when all of it is there. */
export function finishSite(out, data = DATA) {
  const nameOf = (file) => (file === 'index.html' ? './' : file);
  const ours = filesIn(out).filter((file) => !/^(data|share)\//.test(file) && file !== 'sw.js' && extname(file) !== '.txt');
  const FILES = Object.fromEntries(ours.map((file) => [nameOf(file), hash(readFileSync(join(out, file)))]));
  const PAGES = Object.fromEntries(pagesOf(out).map((page) => {
    const links = [...readFileSync(join(out, page), 'utf8').matchAll(/<(?:link rel="(?:stylesheet|preload|modulepreload|prefetch)"|script)[^>]* (?:href|src)="([^":]+)"/g)].map(([, file]) => file);
    return [nameOf(page), [...new Set([nameOf(page), ...links])].filter((file) => FILES[file])];
  }));
  if (data && !known.has(data)) known.set(data, lookAtData(data));
  const lists = { DATA: hash(known.get(data) ?? '', hashData(join(out, 'data'))), FILES, PAGES };
  const code = readFileSync(join(ROOT, 'site/sw.js'), 'utf8');
  const head = { VERSION: hash(code, JSON.stringify(lists)), ...lists };
  write(out, 'sw.js', Object.entries(head).map(([name, value]) => `const ${name} = ${JSON.stringify(value)};\n`).join('') + code);
}

const filesIn = (folder) => readdirSync(folder, { recursive: true, withFileTypes: true }).filter((one) => one.isFile()).map((one) => relative(folder, join(one.parentPath, one.name)).replaceAll('\\', '/')).sort();

function write(out, file, content) {
  mkdirSync(dirname(join(out, file)), { recursive: true });
  writeFileSync(join(out, file), content);
}

// All files a script needs before it can start, one after the other.
function importsOf(out, file, found = new Set()) {
  for (const [, path] of readFileSync(join(out, file), 'utf8').matchAll(/^(?:import|export) .*from '(\..+)';$/gm)) {
    const next = posix.join(posix.dirname(file), path);
    if (found.has(next)) continue;
    found.add(next);
    importsOf(out, next, found);
  }
  return [...found];
}

const readJson = (...path) => JSON.parse(readFileSync(join(...path), 'utf8'));

const TYPES = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json',
  '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json', '.txt': 'text/plain; charset=utf-8', '.png': 'image/png', '.woff2': 'font/woff2',
};
const PACKED = new Set(['.html', '.css', '.js', '.mjs', '.json', '.svg', '.webmanifest', '.txt']); // as a real host does it

/** The file that an address asks for, with "/" on every system, and never one above the first folder. */
export const pathOf = (pathname) => posix.normalize(decodeURIComponent(pathname).replaceAll('\\', '/')) + (pathname.endsWith('/') ? 'index.html' : '');

/**
 * Serves the folder on this computer only, with a pretend version of our server next to it. What is not in it under data/ comes from the folder data. The
 * pretend server keeps the votes in memory, and log() shows exactly what a browser sent. The real rules are in server/, not here.
 */
export function serveSite({ dir, data = DATA, port = PORT, log = () => {}, votes = new Map() }) {
  const answers = {
    '/v1/votes'({ votes: sent }) {
      if (!sent?.length || !sent.every(({ token, area }) => isToken(token) && parseArea(area))) return [400, { error: 'not a vote' }];
      for (const vote of sent) votes.set(vote.token, vote);
      return [200, { saved: sent.length }];
    },
    '/v1/forget': ({ tokens }) => [200, { removed: tokens.filter((token) => votes.delete(token)).length }],
  };
  const isFile = (path) => statSync(path, { throwIfNoEntry: false })?.isFile();
  const kept = new Map(); // packed files, because packing them again for every visitor takes longer than all the rest
  const pack = (file, etag) => {
    if (kept.get(file)?.etag !== etag) kept.set(file, { etag, bytes: gzipSync(readFileSync(file)) });
    return kept.get(file).bytes;
  };
  const server = createServer(async (request, response) => {
    try {
      const { pathname } = new URL(`http://localhost${request.url}`);
      if (request.method === 'POST' && answers[pathname]) {
        const body = JSON.parse(Buffer.concat(await request.toArray()));
        const [status, answer] = answers[pathname](body);
        log(pathname, body, answer);
        return response.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(answer));
      }
      const path = pathOf(pathname);
      const file = [join(dir, path), path.startsWith('/data/') && join(data, path.slice('/data/'.length))].find((one) => one && isFile(one));
      if (!file) return response.writeHead(404).end('Not found');
      const { mtimeMs, size } = statSync(file);
      const etag = `"${mtimeMs}-${size}"`; // a browser that has the file asks if it is still the same
      if (request.headers['if-none-match'] === etag) return response.writeHead(304).end();
      const kind = extname(file);
      const packed = PACKED.has(kind);
      response.writeHead(200, { 'content-type': TYPES[kind] ?? 'application/octet-stream', 'cache-control': 'no-cache', etag, ...(packed && { 'content-encoding': 'gzip' }) });
      response.end(packed ? pack(file, etag) : readFileSync(file));
    } catch { // an address or a body that nobody can read
      response.writeHead(400).end('Bad request');
    }
  });
  return new Promise((resolve, reject) => server.once('error', reject).listen(port, '127.0.0.1', () => resolve({ server, votes })));
}

if (isStarted(import.meta.url)) {
  const [option, ...more] = process.argv.slice(2);
  const port = Number(more.find((one) => /^\d+$/.test(one)) ?? PORT);
  const reports = more.find((one) => /^(reports|https?:.*)$/.test(one));
  const address = `http://127.0.0.1:${port}`;
  const operator = { name: 'Nobody (only a test)', email: 'test@example.org' };
  const settings = reports ? { server: reports === 'reports' ? address : reports, operator } : {};
  const dir = buildSite(option === '--serve' ? { withData: false, settings } : {});
  console.log(`Built ${dir}`);
  const missing = missingParts(DATA);
  for (const id of missing) console.log(howToGet(id));
  if (option === '--serve') {
    await serveSite({ dir, port, log: (...what) => console.log(...what) }).catch((error) => {
      console.error(error.code === 'EADDRINUSE' ? `Another program uses ${address}. Try npm start -- ${port + 1}` : error);
      process.exit(1);
    });
    if (reports) console.log(`Reports go to ${settings.server}${reports === 'reports' ? ', and are forgotten when it stops' : ''}.`);
    console.log(`Open ${address}${missing.includes('world') ? '/ph.html' : ''}. After a change, load the page twice: first the browser shows what it has kept. Stop with Ctrl+C.`);
  }
}
