// Puts the page together: the map, the controls on it and the panel with the answer.
//
// The map has two faces. In the Philippines it knows every barangay, and only that country is on it. In the world it knows towns, and all that is needed for it comes
// when the map gets there (world.js, towns.js, there.js). The middle of the map decides which face it has: see follow().

import { basemap, SEA, WORLD } from './basemap.js';
import { BOX, COUNTRY, isOurs } from './country.js';
import { color, h, icon, refill } from './dom.js';
import { canUnpack, isOpen, keep, orNone, readConfig, readJson, renew } from './files.js';
import { readFiveg } from './fiveg.js';
import { StrengthLayer, tint } from './layer.js';
import { networkKey, speedKey } from './legend.js';
import { comingPart, companiesPart, companyPart, failed, fivegPart, heading, lastPart, placeParts, placeWords, reportLink, sharePart, signalPart, speedPart, waiting } from './panel.js';
import { logo, town } from './pictures.js';
import { addPlace, drawPlace } from './pin.js';
import { nearestTown, placeAt, placeOf, placeWith } from './place.js';
import { kmBetween } from './places.js';
import { toMap } from './projection.js';
import { homeProviders, providerWords, readHome } from './providers.js';
import { networkRow } from './row.js';
import { searchField } from './search.js';
import { speedAbout, speedOf } from './speed.js';
import { STEPS, WORLD_STEPS } from './speeds.js';
import { addSquares, drawSquares, readFar } from './squares.js';
import { PH_PAGE, firstBox, isManila, isPhPage, livesIn, rememberHome, sent, startsAbroad } from './start.js';
import { HERE, levelAt, readFrame, readGrid, readSignal, readWorks, signalAt, worksAt } from './strength.js';
import { isNew, openWelcome } from './welcome.js';
import { addWords, monthName, readWords, t } from './words.js';

const FAR = 9; // below this zoom a tap also goes closer
const CLOSER = 11; // to here
const NETWORKS_FROM = 3.3; // from farther away than this zoom, the middle of the world says nothing about the networks of the reader
const ONE_REASON_FROM = 7; // from farther away than this, the grey on the map can have more than one reason
const AROUND_KM = [20, 120]; // the networks on the buttons are those of the middle of the map, so many kilometres around it, at the least and at the most
const NAMES_FROM = 3.6; // the first picture of the world is not from farther away than this, else no town on it has a name
const COUNTRY_FROM = 2.4; // nor the Philippines from farther away than this, however little room a small phone has
const COUNTRY_ROOM = 0.6; // the map keeps the face of the Philippines until it is this much farther away than the whole country needs
const LEAP_KM = 1500; // farther than this nobody flies: it would load the map of every country on the way
const SHORE_KM = 2; // land without a barangay this near to a town is ours: a small island that our borders do not have
const LEAST_ROOM = 160; // pixels of the map that a place needs beside the introduction
const HOME_KM = { ph: 100, world: 200 }; // this near to the reader's own position the address does not say exactly what the map shows. A phone shows a large barangay with the reader at the edge of the map, and the middle is far away then. Abroad the map can show the reader and the nearest town: the middle between the two would give the position away
const SPEED = { mobile: 'speed', home: 'home' }; // the choice next to the networks has two halves. These are their names in the address of the page
const BARANGAY_ZOOM = 12.8; // the barangay with the towns around it
const STREETS_ZOOM = 11.5; // from here on the map has streets: see inStrip()
const CHOSEN = 'mobile-signal-map-network'; // where the browser keeps the last choice
const REPORTS = 'mobile-signal-map-reports'; // and where js/outbox.js keeps the reports
const GLANCE = 700; // milliseconds that the map waits for the area it has to show, so that it moves only once
const FLIGHT = 1500; // milliseconds to a place. The colours get finer when the map is there, so it should not take long

const $ = (id) => document.getElementById(id);
const phone = matchMedia('(max-width: 479px), (max-width: 719px) and (min-height: 481px)'); // as in page.css. A phone on its side has room beside the panel, not above it

const state = {
  world: startsAbroad, // the face of the map
  wanted: SPEED.mobile, // what the reader has chosen, also while the map is where we cannot show it: there it shows the speed
  network: 0, set: 'mobile', // what the map shows: the place of a button, and which half of the speed
  hint: '', // words in place of the networks
  months: {}, place: null, own: null, shown: {}, because: '',
  aim: sent.view || sent.place || sent.code ? null : showFirst, // shows again what the page has put on the map, for as long as nobody moves it: showFirst, showPlace, or a country. See resized()
  size: [innerWidth, innerHeight], // of the window for which that was done
  camera: '', seesPlace: false, // where the map was after its last move, and whether the open place was in sight there
  makesRoom: false, // the introduction is open, and the map shows its box or place beside it
  turn: 0, drawn: 0, followed: 0, // each counts how often something has begun, so that an answer that comes too late can see it
};
let map; // empty until the background is there, and for good in a browser that cannot draw it
let opening; // resolves when it is clear if there is a map
let loaded; // resolves when the first tiles of the background are on the screen
const broken = []; // tiles of the background that did not arrive
let home; // what the map shows first, and again after a tap on the logo: { ph, box }
let layer; // the Philippines, once they were on the map
let frame; // of the grids of the Philippines
let ours; // the networks of the Philippines
let networks = []; // those on the buttons
let world; // what world.js gives, once it is open

const takesReports = readConfig().then(isOpen, () => false);
const row = networkRow((i) => choose(i));

start();

// On a phone the controls stand on the sheet, whatever its height, and the sheet leaves room for them, however large the letters are.
const parts = ['bar', 'legend', 'panel'];
function measure() {
  const credit = document.querySelector('.maplibregl-ctrl-attrib'); // of the background map
  for (const [name, part] of [...parts.map((id) => [id, $(id)]), ['credit', credit]]) if (part) document.body.style.setProperty(`--${name}`, `${part.offsetHeight}px`);
  document.body.style.setProperty('--welcome', `${$('welcome')?.offsetHeight ?? 0}px`); // it comes and goes
}
const sizes = new ResizeObserver(measure);
parts.forEach((id) => sizes.observe($(id)));

async function start() {
  if (!await readWords('map', ...state.world ? ['world'] : [])) return refill($('loading'), $('no-words'));
  drawTitle();
  $('loading').querySelector('p').textContent = t('loading');
  if (!history.state) history.replaceState({ panel: false }, '');
  home = await firstBox();
  if (state.world && !canUnpack) return noMap('world.old'); // nothing about the world is there without unpacking it
  try {
    if (!state.world) await readOurs();
  } catch {
    return noMap('failed.signal');
  }
  state.wanted = sent.network ?? remembered() ?? SPEED.mobile; // a new visitor sees the speed: it is measured, recent, and there for most places
  if (state.wanted === SPEED.home) state.set = 'home';
  use(state.world ? [] : ours);
  if (state.world) state.hint = t('world.loading'); // follow() finds out which ones there are
  history.replaceState(history.state, '', page() + location.hash);
  drawBar();
  drawLegend();
  // Somebody sent the whole country from a small phone, and here it would be small in the middle of the world.
  if (isPhPage && sent.view && !sent.place && !sent.code && isFar(sent.view.zoom)) [sent.view, state.aim] = [null, showFirst];
  if (isNew()) showWelcome(true);
  if (!canUnpack) noMap('failed.old');
  else opening = openMap().catch(() => noMap('failed.map'));
  // The files of a place are small: on a slow line the answer is there before the map.
  if (sent.place) openPosition(...sent.place, { closer: !sent.view });
  else if (sent.code) openCode(sent.code);
  if (history.state.about) { // see renew()
    history.replaceState({ ...history.state, about: false }, '');
    openAbout();
  }
  if (await opening && state.place) moveTo(state.place, state.closer);
  setTimeout(afterwards, 2000);
}

async function readOurs() {
  frame = await readFrame();
  ours = frame.networks;
}

/** Everything about the world, and its words. */
async function readWorld() {
  [world] = await Promise.all([import('./world.js').then(({ openWorld }) => openWorld()), addWords('world')]);
}

/** What nobody should have to wait for: reports from here that the server does not have yet, and copies of what is on the screen for a visit without internet. */
async function afterwards() {
  let reports;
  try { reports = localStorage.getItem(REPORTS); } catch { /* then there are none */ }
  if (reports) import('./sending.js').then(({ outbox }) => outbox?.flush(), () => {});
  // Somebody may want to report from where there is no signal.
  keep('./', PH_PAGE, ...await takesReports ? ['report.html', 'i18n/report.json', `data/${COUNTRY}/networks.json`] : []);
}

// Map

/** Gives the map once it has our colours, or nothing. */
async function openMap() {
  // Asked for now, so that all of it is there when the map is.
  const land = (state.world ? readWorld().then(() => true) : readGrid('land')).catch(() => null);
  const background = basemap();
  const dates = isSpeed() && speedAbout(state.set).catch(() => null); // with them the key has its height, and the country goes above it
  (state.world ? readWorld().then(() => isSpeed() && world.prepare(state.set)) : readChoice()).catch(() => {});
  await new Promise((resolve) => requestAnimationFrame(() => setTimeout(resolve))); // on a slow phone the map library works for a second: first show what is there
  const [gl, style] = await Promise.all([import('../vendor/maplibre-gl.mjs'), background, dates]);
  gl.setWorkerUrl(new URL('../vendor/maplibre-gl-worker.mjs', import.meta.url).href); // the address that index.html asks for early
  const view = sent.view ?? (sent.place ? { center: sent.place, zoom: BARANGAY_ZOOM } : { bounds: sent.code ? BOX : home.box, fitBoundsOptions: { padding: boxPadding(sent.code ? BOX : home.box) } });
  const options = {
    container: 'map', style, ...view,
    minZoom: 1, maxZoom: 16, maxCanvasSize: [8192, 8192], dragRotate: false, pitchWithRotate: false, touchPitch: false, attributionControl: { compact: false }, locale: { 'Map.Title': t('map') },
  };
  let opened;
  try {
    opened = new gl.Map(options);
  } catch {
    return noMap('failed.webgl');
  }
  sizes.observe(opened.getContainer().querySelector('.maplibregl-ctrl-attrib'));
  opened.touchZoomRotate.disableRotation();
  opened.keyboard.disableRotation();
  opened.on('error', ({ sourceId, tile }) => sourceId === 'openmaptiles' && broken.push(tile ?? { state: 'errored' })); // without a tile it is the list of all tiles
  loaded = opened.once('load');
  await opened.once('style.load'); // not 'load': the colours need not wait for the tiles of the background
  if (!await land) { opened.remove(); return noMap('failed.signal'); }
  map = opened;
  if (isFirst()) showFirst({ animate: false }); // closer than it would fit, where that is needed for the names
  addPlace(map);
  drawMap(await land);
  return map;
}

/** What is ours on the map: the land with the signal, and the speeds. land: the grid of the Philippines, or true when the map begins with the world. */
function drawMap(land) {
  addSquares(map, above('background'));
  if (state.world) addWorld();
  else addLand(land);
  // A phone can take the graphics chip away from a page, for example while another app is open. When it gives the chip back, the map library draws again
  // what it knows, but not our own layers.
  map.on('webglcontextrestored', () => map.once('style.load', async () => {
    loaded = map.once('idle');
    if (world) addWorld();
    if (layer) addLand(await readGrid('land'));
    showFace();
    drawChoice();
  }));
  showFace();
  drawChoice();
  drawLegend(); // its words depend on how close the map is
  $('loading').remove();
  listen();
  follow();
  if (state.keys && document.activeElement === document.body) map.getCanvas().focus({ preventScroll: true });
}

/** The layer that comes right after this one. */
function above(id) {
  const all = map.getLayersOrder(); // the style does not name our own layers
  return all[all.indexOf(id) + 1];
}

function addLand(land) {
  layer = new StrengthLayer('strength', frame, land, ['land', 'signal-1', 'signal-2', 'dots'].map(color));
  map.addLayer(layer, above(map.getLayer('world') ? 'world' : 'background')); // under all else
  // Until the water of the background is there, the squares would lie on the sea. Our own coast is less exact, but it is there at once.
  map.addLayer(new StrengthLayer('sea', frame, land, [SEA]), above('speed'));
  if (map.getLayer('water')) loaded.then(() => map.getLayer('sea') && map.removeLayer('sea'));
}

function addWorld() {
  if (!map.getLayer('world')) world.addTo(map, above('background'), loaded);
}

function listen() {
  map.on('click', ({ lngLat }) => openPosition(lngLat.lng, lngLat.lat));
  map.getCanvas().addEventListener('keydown', ({ key }) => key === 'Enter' && openPosition(map.getCenter().lng, map.getCenter().lat));
  // From farther away a colour stands for a wider area than the point under the mouse.
  map.on('mousemove', ({ lngLat }) => point(map.getZoom() < FAR || isSpeed() ? null : lookAt(lngLat)));
  map.on('mouseout', () => point(null));
  map.on('dragstart', () => state.said?.passing && say('')); // a message has been read by then, and it covers a part of the map
  state.camera = cameraNow();
  map.on('moveend', ({ aim = null }) => { // empty when somebody else has moved it
    const camera = cameraNow();
    const isMoved = aim || camera !== state.camera; // else only the window has another size
    Object.assign(state, { camera, aim: isMoved ? aim : state.aim, seesPlace: Boolean(state.place) && isInSight(state.place, roomForPlace()) });
    const { box } = state.said ?? {};
    if (box && !aim && ![middle(), middle(true)].some((at) => isIn(boxAt(box, at[0]), at))) say(''); // that country is not here
    remember();
    if (isMoved) follow();
    if (!isSpeed()) return;
    if (!state.world) drawChoice(); // world.js looks for its files by itself
    drawLegend();
  });
  const pale = () => document.body.style.setProperty('--tint', tint(map.getZoom()));
  map.on('zoom', pale);
  pale();
  map.on('resize', resized);
}

const cameraNow = () => [map.getZoom(), ...map.getCenter().toArray()].map((one) => one.toFixed(6)).join();

/** The window has another size: somebody turned the phone, or the keyboard goes after a search. Nobody asked for another place, so what the page has put on the map gets as large as there is
 *  room for it now. Where somebody has moved the map, only an open place that was in sight stays there. */
function resized() {
  const { place, aim, size: [width, height] } = state;
  if (innerWidth === width && innerHeight === height) return;
  if (document.activeElement === $('search') && innerWidth === width && innerHeight < height) return; // the keyboard comes. When it goes, all is as before
  if (!place && !$('panel').hidden) return; // the words about the map cover it: see shut()
  const how = map.isMoving() ? {} : { animate: false };
  if (!place || aim === showPlace) aim?.(how);
  else if (state.seesPlace && !isInSight(place, withAir(roomForPlace(), { top: 48, right: 24, bottom: 24, left: 24 }))) moveTo(place, false, null, how); // its name stands above the pin
  state.size = [innerWidth, innerHeight];
}

const isFirst = () => state.aim === showFirst;

/** After a move of our own. */
const aimAt = (aim) => Object.assign(state, { aim, size: [innerWidth, innerHeight] });

// The two faces

/** The part of the map that nothing covers, as covered() gives it, also when the introduction lies on it and the map makes room for that. */
function uncovered(shape, withKey) {
  const free = covered(shape, withKey);
  const welcome = state.makesRoom && $('welcome')?.getBoundingClientRect();
  if (welcome && phone.matches) free.bottom = Math.max(free.bottom, welcome.height);
  if (welcome && !phone.matches && innerWidth - welcome.right > 200) Object.assign(free, { bottom: 0, left: welcome.right }); // else it goes under it, and is there when it closes
  return free;
}

/** The middle of what one can see of the map. On a wide screen the key covers only a corner of it, so there it counts only withKey. */
function middle(withKey = false) {
  const { top, right, bottom, left } = uncovered(1, withKey);
  const { lng, lat } = map.unproject([(left + innerWidth - right) / 2, (top + innerHeight - bottom) / 2]).wrap();
  return [lng, lat];
}

/** The middle of a box, also of one that goes over the 180th meridian. */
function middleOf([[west, south], [east, north]]) {
  const lon = (west + east) / 2;
  return [lon - 360 * Math.round(lon / 360), (south + north) / 2];
}

/** Does the map show the world? That depends on its middle, and on how much there is around it. The first box has the face for which it was chosen. */
function isAbroad() {
  if (isFirst()) return !home.ph;
  return (!isOurs(middle()) && !isOurs(middle(true))) || isFar(map.getZoom()); // the country itself lies beside the key
}

/** Whether the Philippines would be small on the screen at this zoom. */
function isFar(zoom) {
  const { top, right, bottom, left } = boxPadding(BOX);
  const [[west, south], [east, north]] = BOX.map((corner) => toMap(...corner));
  const needed = Math.log2(Math.min((innerWidth - left - right) / (east - west), (innerHeight - top - bottom) / (south - north)) / 512) || COUNTRY_FROM; // not a number where there is no room at all
  return zoom < Math.max(needed, COUNTRY_FROM) - COUNTRY_ROOM;
}

/** After every move: the map gets the face that fits, and in the world the buttons get the networks around its middle. */
async function follow() {
  if (!map) return;
  const turn = ++state.followed;
  const toWorld = isAbroad();
  let around;
  try {
    if (toWorld !== state.world) await (toWorld ? readWorld() : Promise.all([readOurs(), readGrid('land')]));
    around = toWorld ? await networksAround() : { networks: ours };
  } catch {
    if (turn === state.followed && !await renew()) say(t('failed.map'), () => location.reload()); // some browsers do not ask again for a script that did not come
    return;
  }
  if (turn !== state.followed) return; // the map has moved on
  const turned = toWorld !== state.world;
  if (turned) await turnTo(toWorld);
  const before = isSpeed() ? null : networks[state.network];
  const { hint = '' } = around;
  if (!use(around.networks) && !turned && hint === state.hint) return;
  state.hint = hint;
  drawRow();
  drawChoice();
  drawLegend();
  remember();
  const missing = before?.name ?? state.said?.missing; // the network that the reader has chosen
  if (state.said?.missing && !isSpeed()) say(''); // it is there again
  if (missing && isSpeed() && $('panel').hidden) {
    say(t(map.getZoom() < NETWORKS_FROM ? 'world.farther' : 'world.gone', { network: missing }));
    state.said.missing = missing;
  }
}

async function turnTo(toWorld) {
  state.world = toWorld;
  if (toWorld) addWorld();
  else if (!layer) addLand(await readGrid('land'));
  showFace();
  drawName();
}

/** Shows the layers and the names of one face, and hides those of the other. */
function showFace() {
  const visible = { world: state.world, strength: !state.world || (areOurs() && !isSpeed()), speed: !state.world, sea: !state.world };
  for (const [id, is] of Object.entries(visible)) if (map.getLayer(id)) map.setLayoutProperty(id, 'visibility', is ? 'visible' : 'none');
  map.setGlobalStateProperty(WORLD, state.world); // the names of towns: see basemap.js
}

/** The networks around the middle of the world map: { networks, hint }. */
async function networksAround() {
  const zoom = map.getZoom();
  const isLow = $('legend').offsetHeight > innerHeight / 2; // a phone on its side: there the key is no corner of the map, but half of it
  const [lon, lat] = isFirst() ? middleOf(home.box) : middle(isLow); // on a wide screen the first box stands beside the key, and the middle of the map is west of it: for Jordan in Israel, and for Germany in Belgium
  if (zoom < NETWORKS_FROM) return { networks: [], hint: t('world.closer') };
  if (isFirst() && home.isRegion && livesIn(leftOut())) return { networks: [], hint: t('world.leftOut') }; // the middle of the first box can lie in another country: that of Kinshasa is in Congo-Brazzaville
  if (isOurs([lon, lat])) { // the Philippines from far away
    if (!ours) await readOurs();
    return { networks: ours };
  }
  const side = Math.min(innerWidth, innerHeight) * (78.27 / 2 ** zoom) * Math.cos((lat * Math.PI) / 180); // of the map, in km: at zoom 0 a pixel has 78
  const km = Math.min(AROUND_KM[1], Math.max(AROUND_KM[0], side / 18));
  try {
    const [here, found] = await Promise.all([world.networksAt(lon, lat), world.networksAt(lon, lat, km, Math.max(km, side / 3))]);
    if (here.why && (here.why === 'war' || await isLeftOut(lon, lat))) return { networks: [], hint: t('world.leftOut') }; // the nearest networks would be those of its neighbours
    return { networks: found.networks, hint: found.networks.length ? '' : t('world.none') };
  } catch {
    return { networks: [], hint: t('world.failed') };
  }
}

/** Whether we show no networks in the country of a position. As in the panel, that is the country of the nearest town. */
async function isLeftOut(lon, lat) {
  const { townsAt } = await import('./towns.js');
  const { near } = await townsAt(lon, lat, world.townsExist);
  return leftOut().includes(near?.cc);
}

/** All countries where we show no networks. */
const leftOut = () => [...world.leftOut, ...world.untested];

/** Puts networks on the buttons. What the reader has chosen counts wherever it is among them; elsewhere the map shows the speed. Gives false when they are the same as before. */
function use(list) {
  const isSame = areOurs(list) === areOurs() && list.length === networks.length && list.every(({ id }, i) => id === networks[i].id);
  networks = list;
  const at = networks.findIndex(({ id }) => id === state.wanted);
  state.network = at < 0 ? networks.length : at;
  return !isSame;
}

const areOurs = (list = networks) => Boolean(ours) && list === ours;

/** The space on each side of the map that the controls and the panel cover. shape: how wide the thing to show is for its height. On a wide screen the key
 *  lies at the lower left: then the thing goes beside the key or above it, wherever it gets larger. withKey: false when it need not make room for the key there. */
function covered(shape = 1, withKey = true) {
  const [panel, legend] = [$('panel'), $('legend')];
  const top = $('bar').querySelector('.networks').getBoundingClientRect().bottom;
  const [locate, credit] = ['.locate', '.maplibregl-ctrl-attrib'].map((one) => document.querySelector(one)?.offsetHeight ?? 0);
  if (phone.matches) return { top, right: 0, bottom: panel.offsetHeight + legend.offsetHeight + (panel.hidden ? Math.max(80, locate + credit + 16) : 0), left: 0 }; // without a panel, "My location" stands above the key. With large letters it is higher
  const left = panel.offsetWidth;
  const right = innerWidth - $('tools').getBoundingClientRect().left;
  if (!withKey) return { top, right, bottom: 0, left };
  const beside = { top, right, bottom: 0, left: left + (innerWidth - $('foot').getBoundingClientRect().right) + legend.offsetWidth };
  const above = { top, right, bottom: innerHeight - legend.getBoundingClientRect().top, left };
  const size = (free) => Math.min((innerWidth - free.left - free.right) / shape, innerHeight - free.top - free.bottom);
  return size(above) > size(beside) ? above : beside;
}

/** Room around a thing, beside what is covered: the same on every side, or { top, right, bottom, left }. */
const withAir = (free, air) => Object.fromEntries(Object.entries(free).map(([side, size]) => [side, size + (air[side] ?? air)]));

/** A box goes where the controls and the introduction leave room for it. */
function boxPadding([[west, south], [east, north]]) {
  const shape = ((east - west) * Math.cos(((north + south) * Math.PI) / 360)) / (north - south);
  return withAir(uncovered(shape), phone.matches ? 8 : 16);
}

/** Shows the first box as large as there is room for it, and never too small to see something: see COUNTRY_FROM and NAMES_FROM. how: options for the map, in place of a flight. */
function showFirst(how) {
  if (!map) return;
  const { box } = home;
  const padding = boxPadding(box);
  const center = middleOf(box);
  const camera = map.cameraForBounds(box, { padding }); // nothing where the introduction leaves no room at all
  const from = home.ph ? COUNTRY_FROM : home.isRegion ? NAMES_FROM : 0;
  const move = { ...flight(...center), ...how };
  if ((camera?.zoom ?? 0) >= from) map.fitBounds(box, { padding, ...move }, { aim: showFirst });
  else map.easeTo({ center, offset: [(padding.left - padding.right) / 2, (padding.top - padding.bottom) / 2], zoom: from, ...move }, { aim: showFirst }); // the centre that cameraForBounds gives is right only for its own zoom
  aimAt(showFirst);
}

/** How the map gets to a place. */
const flight = (lon, lat) => (kmBetween(map.getCenter().toArray(), [lon, lat]) > LEAP_KM ? { animate: false } : { duration: FLIGHT });

/** What the map showed first. */
function showHome() {
  close();
  say('');
  showFirst();
}

/** The Philippines, for somebody who is somewhere else. The next visit begins there too. */
function showPhilippines() {
  if (!isManila) rememberHome(true);
  home = { ph: true, box: BOX };
  showHome();
  drawAway();
}

/** The rest of the world: the reader's own part of it, or all of it for somebody in the Philippines. */
async function showWorld() {
  close();
  say('');
  if (isManila) {
    map?.easeTo({ center: [map.getCenter().lng, 18], zoom: 2, duration: FLIGHT });
    return aimAt(null);
  }
  rememberHome(false);
  home = await firstBox(true);
  showFirst();
  drawAway();
}

/** The way back, while the map shows another part of the world than at first. */
function drawAway() {
  $('away').hidden = state.world !== home.ph;
  $('away').textContent = t(home.ph ? 'abroad.back' : 'abroad.region');
}

/** first: it opens by itself, over the map of the country or over a place that somebody has sent. */
function showWelcome(first = false) {
  const shared = first && (sent.place || sent.code);
  const makeRoom = (how) => first && isFirst() && !state.place && showFirst(how);
  state.makesRoom = Boolean(first && (isFirst() || shared));
  state.greet = openWelcome({ networks: ours, world: state.world, philippines: showPhilippines, shared, locate: findMe, closed: (byKeys) => {
    [state.greet, state.makesRoom] = [null, false];
    makeRoom();
    state.keys = byKeys && !map; // then the keyboard goes on at the map as soon as it is there
    if (byKeys) ($('panel').hidden ? map?.getCanvas() : $('panel').querySelector('h2'))?.focus({ preventScroll: true });
  } });
  sizes.observe($('welcome'));
  makeRoom();
  new ResizeObserver(() => $('welcome')?.open && makeRoom({ animate: false })).observe($('welcome')); // it gets higher when our font comes late, or when the letters get larger
}

/** Says in the place of the map why there is none, and what still works. */
function noMap(words) {
  for (const one of [$('map'), $('foot'), row.element]) one.hidden = true; // the key and the buttons do nothing without a map
  if (!$('bar').firstChild) refill($('bar'), h('div', { class: 'top card' }, brand()));
  $('loading').classList.add('failed');
  refill($('loading'), town('none'), h('p', {}, t(words)), !['failed.webgl', 'failed.old', 'world.old'].includes(words) && h('button', { type: 'button', class: 'button', onclick: () => location.reload() }, t('failed.reload')));
}

/** The world is on the front page. The Philippines have a page of their own beside it, so that a link from there brings their title and their picture. */
const page = () => (state.world ? './' : PH_PAGE) + location.search;

/** Writes into the address what the page shows, so that it can be shared. */
function remember() {
  const parts = [`network=${choiceId()}`];
  if (map && !(isFirst() && state.makesRoom)) { // beside the introduction the map stands as nobody would send it, and after a reload the page puts it there again
    const { lng, lat } = map.getCenter().wrap();
    const exact = state.own && kmBetween([lng, lat], state.own) < HOME_KM[state.world ? 'world' : 'ph'] ? 2 : 4; // the middle of the map may be where the reader is: about a kilometre is enough then
    parts.push(`map=${map.getZoom().toFixed(1)}/${lat.toFixed(exact)}/${lng.toFixed(exact)}`);
  }
  const { centers, code, link } = state.place ?? {};
  if (centers) parts.push(`town=${code}`); // its middle would open the barangay there
  else if (link) parts.push(`place=${link[1].toFixed(5)},${link[0].toFixed(5)}`);
  history.replaceState({ ...history.state, isFirst: isFirst() && !state.place }, '', `${page()}#${parts.join('&')}`);
}

// An open panel is a step of its own in the history, so that Back closes it. With Forward, the address says which place it was.
addEventListener('popstate', ({ state: step }) => {
  if (step?.panel) return location.reload();
  if (!step) return; // see "hashchange"
  if (!$('panel').hidden) shut();
  remember();
});
// Somebody opened another link in this tab.
addEventListener('hashchange', () => { if (!history.state) location.reload(); });

// Controls

const faceName = () => t(state.world ? 'world.face' : 'country');
const brand = (onclick) => h('h1', {}, h('a', { class: 'brand', href: './', 'aria-label': t(home.ph ? 'home' : 'abroad.home'), onclick }, logo(), h('span', {}, t('name'), h('small', { id: 'face' }, faceName()))));

function drawBar() {
  state.search = searchField(openFound, { locate: findMe, philippines: showPhilippines, world: showWorld });
  const locate = h('button', { type: 'button', class: 'card locate', onclick: findMe }, icon('locate'), h('span', {}, t('locate.button')));
  const zoom = ['in', 'out'].map((way) => h('button', { type: 'button', class: 'icon', 'aria-label': t(`zoom.${way}`), title: t(`zoom.${way}`), onclick: () => (way === 'in' ? map?.zoomIn() : map?.zoomOut()) }, icon(way)));
  refill($('bar'),
    h('div', { class: 'top card' }, brand((event) => { event.preventDefault(); showHome(); }), state.search.element),
    h('div', { class: 'choices' }, row.element, locate, h('button', { type: 'button', id: 'away', class: 'card locate', hidden: true, onclick: showHome })),
    h('p', { id: 'message', role: 'status' }));
  refill($('tools'), h('div', { class: 'card zoom' }, zoom));
  drawRow();
  drawName();
}

const drawRow = () => row.draw([...networks, { id: SPEED.mobile, name: t('speedChoice') }], state.network, networks.length ? '' : state.hint);

const drawTitle = () => { document.title = t(state.world ? 'world.title' : 'title'); };

/** The word under the name, the title of the page and the search say which face the map has. */
function drawName() {
  $('face').textContent = faceName();
  drawTitle();
  $('bar').querySelector('.brand').setAttribute('aria-label', t(home.ph ? 'home' : 'abroad.home'));
  state.search.turnTo(state.world);
  drawAway();
}

async function openFound(found) {
  if (found.kind) return openProvider(found);
  if (found.area) return openArea(found);
  if (found.town.cc !== undefined) return openTown(found.town); // it is from the list of the world
  const turn = ++state.turn;
  const place = await placeOf(found).catch(() => null);
  if (turn !== state.turn) return;
  if (place) openPlace(place);
  else say(noPlace(), () => openFound(found));
}

/** set: which half of the speed, when that is chosen. because: the sentence that says why, when the reader did not press the button. */
function choose(network, set = state.set, because = '') {
  Object.assign(state, { network, set, because });
  state.wanted = choiceId();
  row.choose(network);
  try { localStorage.setItem(CHOSEN, state.wanted); } catch { /* the choice is only for this visit then */ }
  say(because);
  drawChoice();
  drawLegend();
  remember();
}

const isSpeed = () => state.network === networks.length;
const choiceId = () => (isSpeed() ? SPEED[state.set] : networks[state.network].id);

/** What the map of the Philippines needs for the choice: the squares of the country, or the grid of the network and where mobile internet works. */
async function readChoice() {
  if (isSpeed()) return Promise.all([speedAbout(state.set), readFar(state.set)]);
  const { id, few } = networks[state.network];
  const [grid, works] = await Promise.all([readGrid(id), readWorks()]);
  return { grid, works, oneColor: few };
}

async function drawChoice() {
  if (!map?.getSource('speed')) return;
  const turn = ++state.drawn;
  const isNow = () => turn === state.drawn;
  const isOver = state.world && areOurs(); // the Philippines from far away: their networks lie over the world
  if (world && (!state.world || (isOver && !isSpeed()))) world.show(null); // so it asks for no more files
  if (isOver && !layer) {
    const land = await readGrid('land').catch(() => null);
    if (!isNow()) return;
    if (!land) return say(t('failed.signal'), drawChoice);
    addLand(land);
  }
  showFace();
  if (isSpeed()) {
    layer?.show(state.shown = {});
    const drawing = state.world ? world.show({ set: state.set }).then(() => isNow() && isSpeed() && drawLegend()) : drawSquares(map, state.set); // the key says what grey means, and the files know it
    return drawing.catch(() => isNow() && say(t('failed.speed'), drawChoice));
  }
  drawSquares(map, null);
  const { because } = state;
  const { id, name: network } = networks[state.network];
  const isTheirs = state.world && !isOver;
  const clear = () => { layer?.show(state.shown = {}); };
  let isLate = false;
  const slow = setTimeout(() => {
    if (!isNow()) return;
    clear(); // better nothing than the map of another network
    say(`${because} ${t('legend.loading', { network })}`.trim(), null, false);
    isLate = true;
  }, 300);
  const read = isTheirs ? world.show({ network: id }).then(() => ({})) : readChoice();
  const choice = await read.catch(() => null);
  clearTimeout(slow);
  if (!isNow()) return;
  if (choice && !isTheirs) layer.show(state.shown = choice);
  else clear();
  if (!choice) say(t('failed.signal'), drawChoice);
  else if (because) say(`${because} ${t('provider.shown', { network })}`);
  else if (isLate) say('');
}

/** What the reader chose last time. */
function remembered() {
  try { return localStorage.getItem(CHOSEN); } catch { return null; }
}

function drawLegend() {
  const { set, months } = state;
  const isWorld = state.world;
  if (!isSpeed()) return refill($('legend'), networkKey(networks[state.network], { until: areOurs() ? frame.until : world.until, isOurs: areOurs(), openAbout }));
  if (!months[set]) speedAbout(set).then((about) => { months[set] = about.months; drawLegend(); }, () => {});
  const hadFocus = $('legend').contains(document.activeElement) && document.activeElement.name === 'set';
  refill($('legend'), speedKey({
    set, months: months[set], ends: (isWorld ? WORLD_STEPS : STEPS)[set], isClose: map?.getZoom() >= FAR, grey: isWorld ? greyWords() : t('legend.noTests'), openAbout,
    choose: (one) => choose(networks.length, one),
  }));
  if (hadFocus) $('legend').querySelector(':checked').focus(); // it is a new button in the same place
}

/** What a place without a colour means in the world: too few tests, or that nobody gives any out there, or both where the view has some of each. */
function greyWords() {
  if (!map || !world || map.getZoom() < ONE_REASON_FROM) return t('world.grey.far');
  const { clientWidth, clientHeight } = map.getCanvas();
  const corners = [0.2, 0.8].flatMap((x) => [0.2, 0.8].map((y) => map.unproject([x * clientWidth, y * clientHeight]).wrap().toArray()));
  const [first, ...others] = [middle(), ...corners].map((at) => world.withheldNow(...at, state.set) ?? 'few');
  return t(`world.grey.${others.every((one) => one === first) ? first : 'far'}`);
}

/** With a mouse, the legend shows the level under it. */
function point(look) {
  if ($('legend').dataset.at !== (look ?? '')) $('legend').dataset.at = look ?? '';
}

/** What the map of the network shows at a position, as the key calls it. */
function lookAt({ lng, lat }) {
  if (state.world && !areOurs()) {
    const level = world.levelNow(lng, lat, networks[state.network].id);
    return level === null ? null : level ? `signal-${level}` : 'none';
  }
  const { grid, works, oneColor } = state.shown;
  if (!grid) return null;
  const level = levelAt(frame, grid, lng, lat);
  if (level) return `signal-${oneColor ? 1 : level}`;
  return works && worksAt(works, lng, lat) === HERE ? 'works' : 'none';
}

/** A message over the map. again() is what "Try again" does. passing: it goes away when it is closed or the map is moved; else when the page has its answer. */
function say(words, again, passing = true) {
  state.said = { passing };
  refill($('message'), words && [h('span', {}, words),
    again && h('button', { type: 'button', class: 'again', onclick: () => { say(''); again(); } }, t('again')),
    passing && h('button', { type: 'button', class: 'icon', 'aria-label': t('close'), onclick: () => say('') }, icon('close'))]);
}

/** Why a place did not open. The browser knows it only when there is no connection at all. */
const noPlace = () => t(navigator.onLine ? 'failed.place' : 'failed.offline');

function findMe() {
  const turn = ++state.turn;
  const answer = (then) => (position) => { if (turn === state.turn) then(position); }; // it may come when the reader has long opened something else
  const refused = answer(() => say(t('locate.refused')));
  if (!navigator.geolocation) return refused();
  say(t('locate.busy'), null, false);
  state.said.isSearching = true;
  navigator.geolocation.getCurrentPosition(answer(({ coords: { longitude, latitude } }) => {
    state.own = [longitude, latitude];
    say('');
    openPosition(longitude, latitude, { own: true });
  }), refused, { timeout: 15_000, maximumAge: 60_000 });
}

// Panel

/** own: it is where the reader is. closer: the whole barangay in the middle, and not only the pin somewhere on the map. */
async function openPosition(lon, lat, { own = false, closer = own } = {}) {
  lon -= 360 * Math.round(lon / 360); // the map goes on beyond the 180th meridian
  if (!isNearUs(lon, lat)) return openAbroad(lon, lat, { own, closer });
  const turn = ++state.turn;
  state.search.empty();
  const place = await placeAt(lon, lat).catch(() => undefined);
  if (turn !== state.turn) return;
  if (place === undefined) return say(noPlace(), () => openPosition(lon, lat, { own, closer })); // null is another answer: there is no barangay
  // The address of the page is made to be shared. The reader's own position is not: there it names only the middle of the barangay.
  const link = own ? place && [place.lon, place.lat] : [lon, lat];
  if (place) return openPlace({ ...place, lon, lat, link }, { closer });
  const [wet, near] = await Promise.all([water(lon, lat), nearestTown(lon, lat).catch(() => undefined)]);
  if (turn !== state.turn) return;
  const isTheirs = wet === '' || !isOurs([lon, lat], true); // land, or a sea that is not ours
  if (near === null || (isTheirs && near?.km > SHORE_KM)) return openAbroad(lon, lat, { own, closer }); // null: all towns are far away
  openPlace({ lon, lat, what: wet === 'ocean' ? 'sea' : wet ? 'water' : 'nameless', near, link }, { closer });
}

/** Farther out than this, no file about the Philippines is needed to know that a place is not there. */
const isNearUs = (lon, lat) => lon > 112 && lon < 131 && lat > 3 && lat < 23;

/** Somebody searched a town of the world. One of ours opens with everything we know about it. */
async function openTown(found) {
  const turn = ++state.turn;
  const place = isNearUs(found.lon, found.lat) && await placeAt(found.lon, found.lat).catch(() => null);
  if (turn !== state.turn) return;
  if (place) openCode(place.townCode);
  else openAbroad(found.lon, found.lat, { found });
}

/** A place outside of the Philippines: the nearest town, its networks, the speeds, and what phones showed of 5G. found: the town that somebody searched. */
async function openAbroad(lon, lat, { own = false, closer = own, found = null } = {}) {
  const turn = ++state.turn;
  const isNow = () => turn === state.turn;
  const again = () => openAbroad(lon, lat, { own, closer, found });
  state.search.empty();
  let there, towns, around, about, config;
  try {
    [there, towns] = await Promise.all([import('./there.js'), import('./towns.js'), readWorld()]);
    around = await towns.townsAt(lon, lat, world.townsExist, found);
    [about, config] = await Promise.all([speedAbout('mobile').catch(() => null), readConfig().catch(() => ({}))]);
  } catch {
    return isNow() && !await renew() && say(noPlace(), world ? again : () => location.reload()); // as in follow()
  }
  const { near, isTown } = around;
  if (found) ({ lon, lat } = near); // the list for the search has a town only to about 500 m, and the speed there can be that of the next square
  const facts = there.askAbout(world, lon, lat, near);
  const isDry = own || isTown || await world.isInland(lon, lat) || (await facts.mobile, world.hasTests(lon, lat, 'mobile'));
  const isSea = !isDry && await water(lon, lat) === 'ocean';
  if (!isNow()) return;
  const words = there.thereWords(around, isSea);
  // The reader's own position is only for the reader. The address names the middle of the town, or nothing.
  const link = own ? near && [near.lon, near.lat] : [lon, lat];
  state.place = { kind: isSea ? undefined : 'abroad', lon, lat, link, name: isTown ? words.name : '' };
  state.closer = closer || Boolean(found);
  say('');
  if (state.greet) state.greet(words.name, !isTown);
  const { sections, marked } = there.thereParts(facts, { near, world, about, code: config.code, isNow, isSea, openAbout });
  openPanel(heading(words.title, words.below, close), sections);
  if (isSea) return moveTo(state.place, state.closer);
  // The map goes to the place with the area that the speed belongs to. When that takes long, it goes twice.
  const mark = (area) => { if (isNow() && area) state.place.area = boxAt(area.box, lon); };
  const isQuick = await Promise.race([marked.then((area) => { mark(area); return true; }), new Promise((resolve) => setTimeout(resolve, GLANCE))]);
  if (!isNow()) return;
  const to = moveTo(state.place, state.closer);
  if (isQuick) return;
  mark(await marked);
  if (isNow() && state.place.area) moveTo(state.place, state.closer, to);
}

/** The kind of water on the background map at a position, '' on land, or undefined when the background is not there to tell. */
async function water(lon, lat) {
  await opening;
  if (!map?.getLayer('water')) return undefined;
  const at = map.project([lon, lat]);
  const { clientWidth, clientHeight } = map.getCanvas();
  if (at.x < 0 || at.y < 0 || at.x > clientWidth || at.y > clientHeight) map.jumpTo({ center: [lon, lat], zoom: Math.max(map.getZoom(), FAR) });
  const patience = new Promise((resolve) => setTimeout(resolve, 5000)); // the background may be slow
  await Promise.race([patience, loaded.then(() => map.areTilesLoaded() || map.once('idle'))]);
  if (!map.areTilesLoaded()) return undefined;
  const found = map.queryRenderedFeatures(map.project([lon, lat]), { layers: ['water'] })[0]?.properties.class;
  return found ?? (broken.some((tile) => tile.state === 'errored') ? undefined : ''); // no water in a tile that did not arrive is not land. A tile can still come later
}

async function openPlace(place, { closer = true } = {}) {
  const turn = ++state.turn;
  if (!ours) await readOurs().catch(() => {});
  if (turn !== state.turn) return;
  if (!ours) return say(noPlace(), () => openPlace(place, { closer }));
  state.place = { link: [place.lon, place.lat], ...place };
  state.closer = closer;
  say('');
  const { lon, lat, kind, name, near } = place;
  const reports = kind && await takesReports;
  if (turn !== state.turn) return;
  const words = kind ? placeWords(place) : { title: t(place.what), below: near && t('nearest', { town: near.town, km: Math.max(1, Math.round(near.km)) }) };
  if (kind && state.greet) state.greet(name);
  // Every part comes as soon as its data does.
  const isNow = () => turn === state.turn;
  const part = (first, read, draw) => comingPart(first, read, isNow, draw);
  const reported = reports && part(null, reportsAt(place).catch(async (error) => { await renew(); throw error; }), (found) => (found === undefined ? failed(t('reports.title'), t('reports.failed')) : found));
  const signal = part(waiting(t('signal.title'), t('signal.waiting')), readSignal(), (data) => {
    if (!data) return failed(t('signal.title'), t(canUnpack ? 'failed.signal' : 'failed.oldSignal'));
    return place.centers ? sharePart(place.centers.map(([x, y]) => signalAt(data, x, y)), ours, data.works) : signalPart(signalAt(data, lon, lat), ours, data.works);
  });
  const speed = (set) => kind && part(waiting(t(`speed.title.${set}`), t('speed.waiting')), Promise.all([speedOf(place, set), speedAbout(set)]),
    ([speed, about] = []) => speedPart(speed, about, place, set));
  const fiveg = kind && part(waiting(t('fiveg.title'), t('fiveg.waiting')), readFiveg(),
    (facts) => (facts ? fivegPart(facts, place, ours) : failed(t('fiveg.title'), t('fiveg.failed'))));
  const around = { province: place.province, town: kind === 'barangay' ? place.town : name };
  const companies = kind && part(null, readHome(), (home) => (home ? companiesPart(homeProviders(home, { province: place.province, town: place.officialTown }), around, home.checked) : failed(t('provider.title'), t('provider.failed'))));
  openPanel(heading(words.title, words.below, close, reports && reportLink(place.code)), placeParts({ reported, signal, mobile: speed('mobile'), fiveg, home: speed('home'), companies, last: lastPart(t('source', { until: monthName(frame.until) }), openAbout) }));
  moveTo(place, closer);
}

/** What people and phones reported at a place, or null when there is no answer. Its scripts come only where reports are open. */
async function reportsAt({ code, townCode }) {
  const [{ reported }, file] = await Promise.all([import('./answer.js'), orNone(readJson(`data/${COUNTRY}/results/${townCode}.json`)), addWords('answers')]);
  return reported(file, code, ours);
}

async function openCode(code) {
  const turn = ++state.turn;
  const place = await placeWith(code).catch(() => null);
  if (turn !== state.turn) return;
  if (place) openPlace(place);
  else say(noPlace(), () => openCode(code));
}

/** Somebody searched a part of a city, an island with several towns, a region or a country: the map goes there, and the reader says where exactly. */
async function openArea({ name, area: { box, cc } }) {
  close();
  const { turn } = state;
  const words = cc === undefined ? 'area' : 'areaAbroad';
  say(t(words, { name }));
  await opening; // the search can be faster than the map
  if (turn !== state.turn) return;
  if (!map) return say(t(`noMap.${words}`, { name }));
  const show = (how) => { map.fitBounds([box.slice(0, 2), box.slice(2)], { padding: withAir(covered(), 8), duration: FLIGHT, ...how }, { aim: show }); aimAt(show); };
  show();
  state.said.box = box; // the words are true only there. Not before: the end of another move can still come
}

/** Somebody searched the name on a SIM card, or a company for home internet. */
async function openProvider(found) {
  const showWifi = () => { close(); choose(networks.length, 'home'); };
  if (found.kind === 'speeds') return showWifi();
  if (found.kind === 'elsewhere') return say(t('world.search.elsewhere', found));
  const words = providerWords(found);
  if (found.network) {
    if (state.world) { // the reader is somewhere else, and this is a network of the Philippines
      state.wanted = found.network;
      return showPhilippines();
    }
    return choose(networks.findIndex(({ id }) => id === found.network), state.set, found.kind === 'network' ? '' : words);
  }
  if (found.kind === 'ended') return say(words);
  const turn = ++state.turn;
  const home = await readHome().catch(() => null);
  if (turn !== state.turn) return;
  if (!home) return say(t('failed.companies'), () => openProvider(found));
  say('');
  state.place = null;
  unmark();
  openPanel(heading(found.name, words, close), companyPart(home.providers.find(({ name }) => name === found.name), home.checked, showWifi));
}

async function openAbout() {
  const turn = ++state.turn;
  const open = await takesReports;
  const files = await Promise.all([import('./about.js'), speedAbout('mobile'), readJson('data/ookla/works/works.json'), readConfig(), open && import('./answer.js'), addWords('about'), open && addWords('answers'), state.world ? readWorld() : readOurs()]).catch(() => null);
  if (turn !== state.turn) return;
  if (!files) return await renew(() => history.replaceState({ ...history.state, about: true }, '')) || say(t('failed.about'), openAbout);
  say('');
  state.place = null;
  unmark();
  const [{ aboutPart }, speeds, tests, config, answers] = files;
  openPanel(heading(t('about.title'), null, close), aboutPart({ until: (frame ?? world).until, world: state.world ? world : null, speeds, tests, config, answers, showWelcome: () => { close(); showWelcome(); } }));
  document.body.classList.add('reading');
}

function openPanel(...content) {
  const panel = $('panel');
  refill(panel, content);
  panel.hidden = false;
  panel.scrollTop = 0;
  panel.querySelector('h2').focus({ preventScroll: true });
  document.body.classList.remove('reading');
  document.body.classList.add('open');
  measure(); // now, because the map goes into the room that is left
  if (!history.state?.panel) history.pushState({ panel: true }, ''); // see "popstate"
  remember();
}

function close() {
  shut();
  if (history.state?.panel) history.back();
  else remember();
}

function shut() {
  ++state.turn;
  if (state.said?.isSearching) say(''); // nobody waits for the location any more
  state.place = null;
  if ($('panel').contains(document.activeElement)) map?.getCanvas().focus();
  $('panel').hidden = true;
  document.body.classList.remove('open', 'reading');
  state.search.empty();
  unmark();
  if (map) resized();
}

/** No place is open any more. */
const unmark = () => map && drawPlace(map, []);

/** The part of the map for an open place. When it would lie under the introduction, and there is room beside that, it goes there. */
function roomForPlace() {
  const [free, beside, welcome] = [covered(), uncovered(), $('welcome')?.getBoundingClientRect()];
  const [x, y] = [(free.left + innerWidth - free.right) / 2, (free.top + innerHeight - free.bottom) / 2];
  const isHidden = welcome && x - LEAST_ROOM / 2 < welcome.right && y + LEAST_ROOM / 2 > welcome.top;
  return isHidden && innerHeight - beside.top - beside.bottom > LEAST_ROOM ? beside : free;
}

/** How a phone shows an open place that would have no streets in the usual way, for easeTo(). Above the panel there is only a low strip of the map, so the place gets all of it, with no
 *  room around it but for the credits of the map. It loses something at its edges where that brings the streets, or for a large one the small squares of the speeds, but never the pin
 *  with its plate. whole: its box. padding: what is covered, with the usual room. */
function inStrip(whole, pin, free, padding, to) {
  const strip = withAir(free, { top: 8, right: 8, bottom: 28, left: 8 });
  const [usual, closest] = [padding, strip].map((room) => map.cameraForBounds(whole, { padding: room })?.zoom); // nothing where there is no room at all
  if (usual >= STREETS_ZOOM) return null;
  const zoom = Math.min(to, Math.max(closest ?? 0, closest < STREETS_ZOOM - 0.5 ? FAR : STREETS_ZOOM));
  const offset = [['left', 'right', innerWidth], ['top', 'bottom', innerHeight]].map(([before, after, size], i) => {
    const [first, last, at] = [...whole, pin].map((one) => toMap(...one)[i] * 512 * 2 ** zoom);
    const middle = at - (first + last) / 2 + (strip[before] + size - strip[after]) / 2; // here the pin is when the place is in the middle
    return Math.max(padding[before], Math.min(size - padding[after], middle)) - size / 2;
  });
  return { center: pin, zoom, offset };
}

/** Shows the place in the part of the map that the panel leaves free. area: a square to mark, abroad. to: how close to go, or null to stay. how: as for showFirst. Gives `to` back. */
function moveTo({ kind, name, lon, lat, shape, shapes, box, area }, closer, to = closer ? BARANGAY_ZOOM : kind && map?.getZoom() < FAR ? CLOSER : null, how = {}) {
  if (!map) return to;
  drawPlace(map, shapes ?? [{ type: 'Point', coordinates: [lon, lat] }, shape, area && ringOf(area)].filter(Boolean), { part: Boolean(shapes), name: ['barangay', 'abroad'].includes(kind) ? name : '' });
  const free = roomForPlace();
  const padding = withAir(free, name && ['barangay', 'abroad'].includes(kind) ? { top: 52, right: 48, bottom: 36, left: 48 } : area ? { top: 20, right: 48, bottom: 36, left: 48 } : 16); // the plate with the name of a barangay stands above its pin, which may lie at the edge. Below, on a phone, are the credits of the map
  const offset = [(padding.left - padding.right) / 2, (padding.top - padding.bottom) / 2];
  const whole = area ? [[Math.min(area[0], lon), Math.min(area[1], lat)], [Math.max(area[2], lon), Math.max(area[3], lat)]] : closer && (box ? [box.slice(0, 2), box.slice(2)] : shape && around(shape));
  const isThere = !area || whole.flat().every((edge, i) => edge === area[i]); // the area can also be that of the nearest tests, far from the place
  const close = to && whole && isThere && phone.matches && inStrip(whole, [lon, lat], free, padding, to);
  const isSeen = isInSight({ lon, lat }, { top: padding.top + 40, right: 90, bottom: padding.bottom + 40, left: padding.left + 90 }); // the plate needs more room at the sides
  const [move, own] = [{ ...flight(lon, lat), ...how }, { aim: showPlace }];
  if (close) map.easeTo({ ...close, ...move }, own);
  else if (to && whole) map.fitBounds(whole, { padding, maxZoom: to, ...move }, own);
  else if (to) map.easeTo({ center: [lon, lat], zoom: Math.max(map.getZoom(), to), offset, ...move }, own);
  else if (!isSeen) map.easeTo({ center: [lon, lat], offset, ...how }, own);
  if (to || !isSeen) aimAt(showPlace);
  state.seesPlace = true;
  remember();
  return to;
}

/** The open place once more. */
const showPlace = (how) => state.place && moveTo(state.place, state.closer, undefined, how);

/** Whether the pin of a place is in the part of the map that this leaves on each side. */
function isInSight({ lon, lat }, { top, right, bottom, left }) {
  const { x, y } = map.project([lon, lat]);
  return x > left && x < innerWidth - right && y > top && y < innerHeight - bottom;
}

/** A box on that side of the 180th meridian on which the place is. */
const boxAt = ([west, south, east, north], lon) => {
  const turn = 360 * Math.round((lon - (west + east) / 2) / 360);
  return [west + turn, south, east + turn, north];
};

const isIn = ([west, south, east, north], [lon, lat]) => lon > west && lon < east && lat > south && lat < north;

const ringOf = ([west, south, east, north]) => ({ type: 'Polygon', coordinates: [[[west, south], [east, south], [east, north], [west, north], [west, south]]] });

function around({ type, coordinates }) {
  const points = (type === 'Polygon' ? [coordinates] : coordinates).flat(2);
  const [x, y] = [0, 1].map((i) => points.map((one) => one[i]));
  return [[Math.min(...x), Math.min(...y)], [Math.max(...x), Math.max(...y)]];
}

addEventListener('keydown', ({ key, target }) => {
  if (key === 'Escape' && target.tagName !== 'INPUT' && !$('welcome') && !$('panel').hidden) close(); // the first one closes only the introduction
});
