// The map page: sets up the map, the controls and the panel.
//
// There are two maps. The Philippine one has barangays and shows only that country. The world map has towns, and its files
// (world.js, towns.js, there.js) load when the map gets there. The center of the map decides which one is shown, see follow().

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
import { addWords, readWords, t } from './words.js';

const FAR = 9; // below this zoom, a click also zooms in
const CLOSER = 11; // to this zoom
const NETWORKS_FROM = 3.3; // below this zoom, the center of the world map is too vague to pick networks for the buttons
const ONE_REASON_FROM = 7; // below this zoom, gray on the map can have more than one reason
const AROUND_KM = [20, 120]; // the buttons have the networks within this many km of the center of the map, minimum and maximum
const NAMES_FROM = 3.6; // minimum zoom of the first view of the world. Below it, no town has a label
const COUNTRY_FROM = 2.4; // the same for the Philippines, however small the screen is
const COUNTRY_ROOM = 0.6; // the Philippine map stays until it's zoomed out this much further than the whole country needs
const LEAP_KM = 1500; // no flight above this distance, because it would load the map of every country on the way
const SHORE_KM = 2; // land without a barangay counts as Philippine this close to a town, for small islands that the borders don't have
const LEAST_ROOM = 160; // px of the map that a place needs next to the introduction
// Within this distance of the visitor's own location, the URL only has a rounded position of the map. On a phone, a large
// barangay can put the visitor at the edge of the map, far from its center. On the world map, the view can have the visitor
// and the nearest town in it, and the point halfway between them would reveal the location.
const HOME_KM = { ph: 100, world: 200 };
const SPEED = { mobile: 'speed', home: 'home' }; // the two sets of speeds, by their name in the URL
const BARANGAY_ZOOM = 12.8; // a barangay and the towns around it
const STREETS_ZOOM = 11.5; // the map has streets from this zoom, see inStrip()
const CHOSEN = 'mobile-signal-map-network'; // local storage key of the last selection
const REPORTS = 'mobile-signal-map-reports'; // and of the reports, see js/outbox.js
const GLANCE = 700; // ms to wait for the area to show, so the map moves only once
const FLIGHT = 1500; // ms. The colors only get sharper after the flight, so it shouldn't take long

const $ = (id) => document.getElementById(id);
const phone = matchMedia('(max-width: 479px), (max-width: 719px) and (min-height: 481px)'); // same as in page.css. A phone in landscape has room next to the panel, not above it

const state = {
  world: startsAbroad, // which map is shown
  wanted: SPEED.mobile, // what the visitor selected. Kept where it isn't available, and the map shows the speeds there
  network: 0, set: 'mobile', // what the map shows: index of the button, and the set of speeds
  hint: '', // text to show if there are no networks
  months: {}, place: null, own: null, shown: {}, because: '',
  aim: sent.view || sent.place || sent.code ? null : showFirst, // shows again what the page has put on the map, until the visitor moves it: showFirst, showPlace, or an area. See resized()
  size: [innerWidth, innerHeight], // window size when that was done
  camera: '', seesPlace: false, // where the map was after its last move, and whether the open place was visible there
  makesRoom: false, // the introduction is open, and the map shows its box or place next to it
  turn: 0, drawn: 0, followed: 0, // counters that go up when something starts, to ignore results that arrive too late
};
let map; // empty until the basemap has loaded, and for good if the browser can't draw it
let opening; // resolves when it's clear whether there's a map
let loaded; // resolves when the first tiles of the basemap are on the screen
const broken = []; // basemap tiles that failed to load
let home; // the first view, which the logo goes back to: { ph, box }
let layer; // the Philippine layer, once it has been on the map
let frame; // of the Philippine grids
let ours; // the Philippine networks
let networks = []; // the ones on the buttons
let world; // from world.js, once it's open

const takesReports = readConfig().then(isOpen, () => false);
const row = networkRow((i) => choose(i));

start();

// On a phone, the controls sit on top of the panel at any height, and the panel leaves room for them at any text size.
const parts = ['bar', 'legend', 'panel'];
function measure() {
  const credit = document.querySelector('.maplibregl-ctrl-attrib'); // of the basemap
  for (const [name, part] of [...parts.map((id) => [id, $(id)]), ['credit', credit]]) if (part) document.body.style.setProperty(`--${name}`, `${part.offsetHeight}px`);
  document.body.style.setProperty('--welcome', `${$('welcome')?.offsetHeight ?? 0}px`); // it isn't always there
}
const sizes = new ResizeObserver(measure);
parts.forEach((id) => sizes.observe($(id)));

async function start() {
  if (!await readWords('map', ...state.world ? ['world'] : [])) return refill($('loading'), $('no-words'));
  drawTitle();
  $('loading').querySelector('p').textContent = t('loading');
  if (!history.state) history.replaceState({ panel: false }, '');
  home = await firstBox();
  if (state.world && !canUnpack) return noMap('world.old'); // none of the world data can be read without unpacking it
  try {
    if (!state.world) await readOurs();
  } catch {
    return noMap('failed.signal');
  }
  state.wanted = sent.network ?? remembered() ?? SPEED.mobile; // new visitors see the speeds, because they're measured, recent, and available for most places
  if (state.wanted === SPEED.home) state.set = 'home';
  use(state.world ? [] : ours);
  if (state.world) state.hint = t('world.loading'); // follow() finds out which ones there are
  history.replaceState(history.state, '', page() + location.hash);
  drawBar();
  drawLegend();
  // A link to the whole country from a small phone. On this screen, the country would be small in the middle of the world.
  if (isPhPage && sent.view && !sent.place && !sent.code && isFar(sent.view.zoom)) [sent.view, state.aim] = [null, showFirst];
  if (isNew()) showWelcome(true);
  if (!canUnpack) noMap('failed.old');
  else opening = openMap().catch(() => noMap('failed.map'));
  // The files of a place are small. On a slow connection, they're there before the map.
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

/** Loads the data of the world map and its texts. */
async function readWorld() {
  [world] = await Promise.all([import('./world.js').then(({ openWorld }) => openWorld()), addWords('world')]);
}

/** Things that can wait: sending reports that the server doesn't have yet, and saving the page for offline use. */
async function afterwards() {
  let reports;
  try { reports = localStorage.getItem(REPORTS); } catch { /* then there are none */ }
  if (reports) import('./sending.js').then(({ outbox }) => outbox?.flush(), () => {});
  // Reports can also be made where there's no signal.
  keep('./', PH_PAGE, ...await takesReports ? ['report.html', 'i18n/report.json', `data/${COUNTRY}/networks.json`] : []);
}

// Map

/** Resolves to the map once its own layers are on it, or to nothing if that fails. */
async function openMap() {
  // Requested now, so all of it is there when the map is.
  const land = (state.world ? readWorld().then(() => true) : readGrid('land')).catch(() => null);
  const background = basemap();
  const dates = isSpeed() && speedAbout(state.set).catch(() => null); // the legend needs them for its final height, and the country is fitted above it
  (state.world ? readWorld().then(() => isSpeed() && world.prepare(state.set)) : readChoice()).catch(() => {});
  await new Promise((resolve) => requestAnimationFrame(() => setTimeout(resolve))); // the map library can keep a slow phone busy for a second, so show what's there first
  const [gl, style] = await Promise.all([import('../vendor/maplibre-gl.mjs'), background, dates]);
  gl.setWorkerUrl(new URL('../vendor/maplibre-gl-worker.mjs', import.meta.url).href); // the same URL as in index.html, which fetches it early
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
  opened.on('error', ({ sourceId, tile }) => sourceId === 'openmaptiles' && broken.push(tile ?? { state: 'errored' })); // without a tile, it's the list of all tiles that failed
  loaded = opened.once('load');
  await opened.once('style.load'); // not "load", because the colors don't need the tiles of the basemap
  if (!await land) { opened.remove(); return noMap('failed.signal'); }
  map = opened;
  if (isFirst()) showFirst({ animate: false }); // zoomed in more than the box needs, if the labels require it
  addPlace(map);
  drawMap(await land);
  return map;
}

/**
 * Adds the layers of this website: the land with the signal, and the speeds. land: the Philippine grid, or true if the
 * map starts with the world.
 */
function drawMap(land) {
  addSquares(map, above('background'));
  if (state.world) addWorld();
  else addLand(land);
  // A phone can take the WebGL context away from a page, for example while another app is open. When it's back, MapLibre draws
  // its own layers again, but not the custom ones.
  map.on('webglcontextrestored', () => map.once('style.load', async () => {
    loaded = map.once('idle');
    if (world) addWorld();
    if (layer) addLand(await readGrid('land'));
    showFace();
    drawChoice();
  }));
  showFace();
  drawChoice();
  drawLegend(); // its text depends on the zoom
  $('loading').remove();
  listen();
  follow();
  if (state.keys && document.activeElement === document.body) map.getCanvas().focus({ preventScroll: true });
}

/** The layer right after this one. */
function above(id) {
  const all = map.getLayersOrder(); // the style doesn't list the custom layers
  return all[all.indexOf(id) + 1];
}

function addLand(land) {
  layer = new StrengthLayer('strength', frame, land, ['land', 'signal-1', 'signal-2', 'dots'].map(color));
  map.addLayer(layer, above(map.getLayer('world') ? 'world' : 'background')); // below everything else
  // Until the water of the basemap has loaded, the squares would cover the sea. The website's own coast is less exact,
  // but it's there right away.
  map.addLayer(new StrengthLayer('sea', frame, land, [SEA]), above('speed'));
  if (map.getLayer('water')) loaded.then(() => map.getLayer('sea') && map.removeLayer('sea'));
}

function addWorld() {
  if (!map.getLayer('world')) world.addTo(map, above('background'), loaded);
}

function listen() {
  map.on('click', ({ lngLat }) => openPosition(lngLat.lng, lngLat.lat));
  map.getCanvas().addEventListener('keydown', ({ key }) => key === 'Enter' && openPosition(map.getCenter().lng, map.getCenter().lat));
  // When zoomed out, a color stands for a larger area than the point under the mouse.
  map.on('mousemove', ({ lngLat }) => point(map.getZoom() < FAR || isSpeed() ? null : lookAt(lngLat)));
  map.on('mouseout', () => point(null));
  map.on('dragstart', () => state.said?.passing && say('')); // it has been read by then, and it covers part of the map
  state.camera = cameraNow();
  map.on('moveend', ({ aim = null }) => { // null if the visitor moved it
    const camera = cameraNow();
    const isMoved = aim || camera !== state.camera; // otherwise only the window size has changed
    Object.assign(state, { camera, aim: isMoved ? aim : state.aim, seesPlace: Boolean(state.place) && isInSight(state.place, roomForPlace()) });
    const { box } = state.said ?? {};
    if (box && !aim && ![middle(), middle(true)].some((at) => isIn(boxAt(box, at[0]), at))) say(''); // that area isn't in view anymore
    remember();
    if (isMoved) follow();
    if (!isSpeed()) return;
    if (!state.world) drawChoice(); // world.js loads its files by itself
    drawLegend();
  });
  const pale = () => document.body.style.setProperty('--tint', tint(map.getZoom()));
  map.on('zoom', pale);
  pale();
  map.on('resize', resized);
}

const cameraNow = () => [map.getZoom(), ...map.getCenter().toArray()].map((one) => one.toFixed(6)).join();

/**
 * For a new window size, when a phone is rotated or the keyboard closes after a search. What the page has put on the map is
 * fitted again. If the visitor has moved the map, only an open place that was visible is kept in view.
 */
function resized() {
  const { place, aim, size: [width, height] } = state;
  if (innerWidth === width && innerHeight === height) return;
  if (document.activeElement === $('search') && innerWidth === width && innerHeight < height) return; // the keyboard opens. When it closes, everything is as before
  if (!place && !$('panel').hidden) return; // "About this map" covers the map, see shut()
  const how = map.isMoving() ? {} : { animate: false };
  if (!place || aim === showPlace) aim?.(how);
  else if (state.seesPlace && !isInSight(place, withAir(roomForPlace(), { top: 48, right: 24, bottom: 24, left: 24 }))) moveTo(place, false, null, how); // its label is above the pin
  state.size = [innerWidth, innerHeight];
}

const isFirst = () => state.aim === showFirst;

/** After the page itself has moved the map. */
const aimAt = (aim) => Object.assign(state, { aim, size: [innerWidth, innerHeight] });

// The two maps

/** The space on each side that's covered, as in covered(). Includes the introduction while the map makes room for it. */
function uncovered(shape, withKey) {
  const free = covered(shape, withKey);
  const welcome = state.makesRoom && $('welcome')?.getBoundingClientRect();
  if (welcome && phone.matches) free.bottom = Math.max(free.bottom, welcome.height);
  if (welcome && !phone.matches && innerWidth - welcome.right > 200) Object.assign(free, { bottom: 0, left: welcome.right }); // otherwise the map's content stays under it, until it closes
  return free;
}

/**
 * The center of the visible part of the map. On a wide screen, the legend only covers a corner, so it only counts with
 * withKey.
 */
function middle(withKey = false) {
  const { top, right, bottom, left } = uncovered(1, withKey);
  const { lng, lat } = map.unproject([(left + innerWidth - right) / 2, (top + innerHeight - bottom) / 2]).wrap();
  return [lng, lat];
}

/** The center of a box, also across the 180th meridian. */
function middleOf([[west, south], [east, north]]) {
  const lon = (west + east) / 2;
  return [lon - 360 * Math.round(lon / 360), (south + north) / 2];
}

/** Whether to show the world map, based on the center and the zoom. The first view keeps the map it was chosen for. */
function isAbroad() {
  if (isFirst()) return !home.ph;
  return (!isOurs(middle()) && !isOurs(middle(true))) || isFar(map.getZoom()); // the country itself is next to the legend
}

/** Whether the Philippines would be small on the screen at this zoom. */
function isFar(zoom) {
  const { top, right, bottom, left } = boxPadding(BOX);
  const [[west, south], [east, north]] = BOX.map((corner) => toMap(...corner));
  const needed = Math.log2(Math.min((innerWidth - left - right) / (east - west), (innerHeight - top - bottom) / (south - north)) / 512) || COUNTRY_FROM; // NaN if there's no room at all
  return zoom < Math.max(needed, COUNTRY_FROM) - COUNTRY_ROOM;
}

/** After every move: switches to the map that fits. On the world map, the buttons get the networks around the center. */
async function follow() {
  if (!map) return;
  const turn = ++state.followed;
  const toWorld = isAbroad();
  let around;
  try {
    if (toWorld !== state.world) await (toWorld ? readWorld() : Promise.all([readOurs(), readGrid('land')]));
    around = toWorld ? await networksAround() : { networks: ours };
  } catch {
    if (turn === state.followed && !await renew()) say(t('failed.map'), () => location.reload()); // some browsers don't request a script again after it failed
    return;
  }
  if (turn !== state.followed) return; // the map has been moved again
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
  const missing = before?.name ?? state.said?.missing; // the network that the visitor selected
  if (state.said?.missing && !isSpeed()) say(''); // it's available again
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

/** Shows the layers and labels of the current map, and hides those of the other. */
function showFace() {
  const visible = { world: state.world, strength: !state.world || (areOurs() && !isSpeed()), speed: !state.world, sea: !state.world };
  for (const [id, is] of Object.entries(visible)) if (map.getLayer(id)) map.setLayoutProperty(id, 'visibility', is ? 'visible' : 'none');
  map.setGlobalStateProperty(WORLD, state.world); // for the labels of towns, see basemap.js
}

/** The networks around the center of the world map: { networks, hint }. */
async function networksAround() {
  const zoom = map.getZoom();
  const isLow = $('legend').offsetHeight > innerHeight / 2; // a phone in landscape, where the legend covers half of the map instead of a corner
  const [lon, lat] = isFirst() ? middleOf(home.box) : middle(isLow); // on a wide screen, the first box is next to the legend, and the center of the map is west of it: in Israel for Jordan, and in Belgium for Germany
  if (zoom < NETWORKS_FROM) return { networks: [], hint: t('world.closer') };
  if (isFirst() && home.isRegion && livesIn(leftOut())) return { networks: [], hint: t('world.leftOut') }; // the center of the first box can be in another country: that of Kinshasa is in Congo-Brazzaville
  if (isOurs([lon, lat])) { // the Philippines, zoomed out
    if (!ours) await readOurs();
    return { networks: ours };
  }
  const side = Math.min(innerWidth, innerHeight) * (78.27 / 2 ** zoom) * Math.cos((lat * Math.PI) / 180); // of the map, in km: a pixel is 78 km at zoom 0
  const km = Math.min(AROUND_KM[1], Math.max(AROUND_KM[0], side / 18));
  try {
    const [here, found] = await Promise.all([world.networksAt(lon, lat), world.networksAt(lon, lat, km, Math.max(km, side / 3))]);
    if (here.why && (here.why === 'war' || await isLeftOut(lon, lat))) return { networks: [], hint: t('world.leftOut') }; // the nearest networks would be those of neighboring countries
    return { networks: found.networks, hint: found.networks.length ? '' : t('world.none') };
  } catch {
    return { networks: [], hint: t('world.failed') };
  }
}

/** Whether networks aren't shown in the country of a position. As in the panel, that's the country of the nearest town. */
async function isLeftOut(lon, lat) {
  const { townsAt } = await import('./towns.js');
  const { near } = await townsAt(lon, lat, world.townsExist);
  return leftOut().includes(near?.cc);
}

/** All countries where networks aren't shown. */
const leftOut = () => [...world.leftOut, ...world.untested];

/**
 * Puts networks on the buttons, and selects the visitor's choice if it's one of them, otherwise the speeds. Returns
 * false if they're the same as before.
 */
function use(list) {
  const isSame = areOurs(list) === areOurs() && list.length === networks.length && list.every(({ id }, i) => id === networks[i].id);
  networks = list;
  const at = networks.findIndex(({ id }) => id === state.wanted);
  state.network = at < 0 ? networks.length : at;
  return !isSame;
}

const areOurs = (list = networks) => Boolean(ours) && list === ours;

/**
 * The space on each side of the map that the controls and the panel cover. shape: width divided by height of what will be
 * shown. On a wide screen, the legend is at the lower left, and the content goes next to it or above it, wherever it gets
 * larger. withKey: false if the content may go under the legend.
 */
function covered(shape = 1, withKey = true) {
  const [panel, legend] = [$('panel'), $('legend')];
  const top = $('bar').querySelector('.networks').getBoundingClientRect().bottom;
  const [locate, credit] = ['.locate', '.maplibregl-ctrl-attrib'].map((one) => document.querySelector(one)?.offsetHeight ?? 0);
  if (phone.matches) return { top, right: 0, bottom: panel.offsetHeight + legend.offsetHeight + (panel.hidden ? Math.max(80, locate + credit + 16) : 0), left: 0 }; // without a panel, "My location" is above the legend, and it's taller with large text
  const left = panel.offsetWidth;
  const right = innerWidth - $('tools').getBoundingClientRect().left;
  if (!withKey) return { top, right, bottom: 0, left };
  const beside = { top, right, bottom: 0, left: left + (innerWidth - $('foot').getBoundingClientRect().right) + legend.offsetWidth };
  const above = { top, right, bottom: innerHeight - legend.getBoundingClientRect().top, left };
  const size = (free) => Math.min((innerWidth - free.left - free.right) / shape, innerHeight - free.top - free.bottom);
  return size(above) > size(beside) ? above : beside;
}

/** Adds a margin to the covered space: the same on every side, or { top, right, bottom, left }. */
const withAir = (free, air) => Object.fromEntries(Object.entries(free).map(([side, size]) => [side, size + (air[side] ?? air)]));

/** The padding that puts a box where the controls and the introduction leave room for it. */
function boxPadding([[west, south], [east, north]]) {
  const shape = ((east - west) * Math.cos(((north + south) * Math.PI) / 360)) / (north - south);
  return withAir(uncovered(shape), phone.matches ? 8 : 16);
}

/**
 * Shows the first view as large as there's room for, but not below COUNTRY_FROM and NAMES_FROM. how: map options to use
 * instead of the flight.
 */
function showFirst(how) {
  if (!map) return;
  const { box } = home;
  const padding = boxPadding(box);
  const center = middleOf(box);
  const camera = map.cameraForBounds(box, { padding }); // undefined if the introduction leaves no room at all
  const from = home.ph ? COUNTRY_FROM : home.isRegion ? NAMES_FROM : 0;
  const move = { ...flight(...center), ...how };
  if ((camera?.zoom ?? 0) >= from) map.fitBounds(box, { padding, ...move }, { aim: showFirst });
  else map.easeTo({ center, offset: [(padding.left - padding.right) / 2, (padding.top - padding.bottom) / 2], zoom: from, ...move }, { aim: showFirst }); // the center from cameraForBounds is only right for its own zoom
  aimAt(showFirst);
}

/** How the map moves to a place. */
const flight = (lon, lat) => (kmBetween(map.getCenter().toArray(), [lon, lat]) > LEAP_KM ? { animate: false } : { duration: FLIGHT });

/** Goes back to the first view. */
function showHome() {
  close();
  say('');
  showFirst();
}

/** Switches to the Philippines, for visitors from elsewhere. Their next visit starts there too. */
function showPhilippines() {
  if (!isManila) rememberHome(true);
  home = { ph: true, box: BOX };
  showHome();
  drawAway();
}

/** Switches to the rest of the world: the visitor's region, or all of it for visitors in the Philippines. */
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

/** The button that leads back to the first view, shown while the other map is open. */
function drawAway() {
  $('away').hidden = state.world !== home.ph;
  $('away').textContent = t(home.ph ? 'abroad.back' : 'abroad.region');
}

/** first: it opens by itself, over the first view or over the place of a link. */
function showWelcome(first = false) {
  const shared = first && (sent.place || sent.code);
  const makeRoom = (how) => first && isFirst() && !state.place && showFirst(how);
  state.makesRoom = Boolean(first && (isFirst() || shared));
  state.greet = openWelcome({ networks: ours, world: state.world, philippines: showPhilippines, shared, locate: findMe, closed: (byKeys) => {
    [state.greet, state.makesRoom] = [null, false];
    makeRoom();
    state.keys = byKeys && !map; // the keyboard focus then goes to the map once it's there
    if (byKeys) ($('panel').hidden ? map?.getCanvas() : $('panel').querySelector('h2'))?.focus({ preventScroll: true });
  } });
  sizes.observe($('welcome'));
  makeRoom();
  new ResizeObserver(() => $('welcome')?.open && makeRoom({ animate: false })).observe($('welcome')); // it gets taller if the font loads late or the text is enlarged
}

/** Shows why there's no map, and what still works. */
function noMap(words) {
  for (const one of [$('map'), $('foot'), row.element]) one.hidden = true; // the legend and the buttons do nothing without a map
  if (!$('bar').firstChild) refill($('bar'), h('div', { class: 'top card' }, brand()));
  $('loading').classList.add('failed');
  refill($('loading'), town('none'), h('p', {}, t(words)), !['failed.webgl', 'failed.old', 'world.old'].includes(words) && h('button', { type: 'button', class: 'button', onclick: () => location.reload() }, t('failed.reload')));
}

/**
 * The world map is on the front page. The Philippines have their own page next to it, so links show their title and
 * preview image.
 */
const page = () => (state.world ? './' : PH_PAGE) + location.search;

/** Writes the current state into the URL, so it can be shared. */
function remember() {
  const parts = [`network=${choiceId()}`];
  if (map && !(isFirst() && state.makesRoom)) { // the map is shifted while the introduction is open, which isn't worth sharing, and a reload does the same again
    const { lng, lat } = map.getCenter().wrap();
    const exact = state.own && kmBetween([lng, lat], state.own) < HOME_KM[state.world ? 'world' : 'ph'] ? 2 : 4; // the center of the map may be where the visitor is, so it's rounded to about a kilometer
    parts.push(`map=${map.getZoom().toFixed(1)}/${lat.toFixed(exact)}/${lng.toFixed(exact)}`);
  }
  const { centers, code, link } = state.place ?? {};
  if (centers) parts.push(`town=${code}`); // a position in its center would open the barangay there
  else if (link) parts.push(`place=${link[1].toFixed(5)},${link[0].toFixed(5)}`);
  history.replaceState({ ...history.state, isFirst: isFirst() && !state.place }, '', `${page()}#${parts.join('&')}`);
}

// An open panel has its own history entry, so the back button closes it. When going forward, the URL has the place.
addEventListener('popstate', ({ state: step }) => {
  if (step?.panel) return location.reload();
  if (!step) return; // see "hashchange"
  if (!$('panel').hidden) shut();
  remember();
});
// Another link was opened in this tab.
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

/** Updates everything that depends on which map is shown: the line below the name, the page title and the search. */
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
  if (found.town.cc !== undefined) return openTown(found.town); // from the world list
  const turn = ++state.turn;
  const place = await placeOf(found).catch(() => null);
  if (turn !== state.turn) return;
  if (place) openPlace(place);
  else say(noPlace(), () => openFound(found));
}

/** set: which speeds to show, if they're selected. because: a sentence with the reason, if it wasn't a click on a button. */
function choose(network, set = state.set, because = '') {
  Object.assign(state, { network, set, because });
  state.wanted = choiceId();
  row.choose(network);
  try { localStorage.setItem(CHOSEN, state.wanted); } catch { /* applies to this visit only */ }
  say(because);
  drawChoice();
  drawLegend();
  remember();
}

const isSpeed = () => state.network === networks.length;
const choiceId = () => (isSpeed() ? SPEED[state.set] : networks[state.network].id);

/**
 * Loads what the Philippine map needs for the selection: the squares of the country, or the grid of the network and
 * where mobile data works.
 */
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
  const isOver = state.world && areOurs(); // the Philippines, zoomed out: their networks are drawn on top of the world
  if (world && (!state.world || (isOver && !isSpeed()))) world.show(null); // stops it from loading more files
  if (isOver && !layer) {
    const land = await readGrid('land').catch(() => null);
    if (!isNow()) return;
    if (!land) return say(t('failed.signal'), drawChoice);
    addLand(land);
  }
  showFace();
  if (isSpeed()) {
    layer?.show(state.shown = {});
    const drawing = state.world ? world.show({ set: state.set }).then(() => isNow() && isSpeed() && drawLegend()) : drawSquares(map, state.set); // what gray means in the legend depends on the files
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
    clear(); // better empty than the map of another network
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

/** The selection from the last visit. */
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
  if (hadFocus) $('legend').querySelector(':checked').focus(); // the button was replaced with a new one
}

/** What no color means on the world map: too few tests, no published data, or both if the view has some of each. */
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

/** What the map of a network shows at a position, as a class name of the legend. */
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

/**
 * Shows a message over the map. again() is what "Try again" does. passing: it can be closed, and disappears when the map is
 * dragged. Otherwise it stays until the page replaces it.
 */
function say(words, again, passing = true) {
  state.said = { passing };
  refill($('message'), words && [h('span', {}, words),
    again && h('button', { type: 'button', class: 'again', onclick: () => { say(''); again(); } }, t('again')),
    passing && h('button', { type: 'button', class: 'icon', 'aria-label': t('close'), onclick: () => say('') }, icon('close'))]);
}

/** Why a place didn't open. The browser only reports being offline if there's no connection at all. */
const noPlace = () => t(navigator.onLine ? 'failed.place' : 'failed.offline');

function findMe() {
  const turn = ++state.turn;
  const answer = (then) => (position) => { if (turn === state.turn) then(position); }; // ignored if something else has been opened by then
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

/** own: it's the visitor's location. closer: fit the whole barangay, instead of only having the pin somewhere on the map. */
async function openPosition(lon, lat, { own = false, closer = own } = {}) {
  lon -= 360 * Math.round(lon / 360); // the map goes on past the 180th meridian
  if (!isNearUs(lon, lat)) return openAbroad(lon, lat, { own, closer });
  const turn = ++state.turn;
  state.search.empty();
  const place = await placeAt(lon, lat).catch(() => undefined);
  if (turn !== state.turn) return;
  if (place === undefined) return say(noPlace(), () => openPosition(lon, lat, { own, closer })); // null has another meaning: there's no barangay here
  // The URL is made for sharing, but the visitor's own location isn't. It has the center of the barangay instead.
  const link = own ? place && [place.lon, place.lat] : [lon, lat];
  if (place) return openPlace({ ...place, lon, lat, link }, { closer });
  const [wet, near] = await Promise.all([water(lon, lat), nearestTown(lon, lat).catch(() => undefined)]);
  if (turn !== state.turn) return;
  const isTheirs = wet === '' || !isOurs([lon, lat], true); // land, or a sea outside the Philippines
  if (near === null || (isTheirs && near?.km > SHORE_KM)) return openAbroad(lon, lat, { own, closer }); // null: all towns are too far away
  openPlace({ lon, lat, what: wet === 'ocean' ? 'sea' : wet ? 'water' : 'nameless', near, link }, { closer });
}

/** A position outside this area isn't in the Philippines, which is known without loading any of its files. */
const isNearUs = (lon, lat) => lon > 112 && lon < 131 && lat > 3 && lat < 23;

/** Opens a town from the world list. Philippine towns open with everything there is about them. */
async function openTown(found) {
  const turn = ++state.turn;
  const place = isNearUs(found.lon, found.lat) && await placeAt(found.lon, found.lat).catch(() => null);
  if (turn !== state.turn) return;
  if (place) openCode(place.townCode);
  else openAbroad(found.lon, found.lat, { found });
}

/**
 * Opens a place outside the Philippines: the nearest town, its networks, the speeds, and detected 5G. found: the town
 * picked in the search.
 */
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
  if (found) ({ lon, lat } = near); // positions in the search list are only exact to about 500 m, and the next square can have another speed
  const facts = there.askAbout(world, lon, lat, near);
  const isDry = own || isTown || await world.isInland(lon, lat) || (await facts.mobile, world.hasTests(lon, lat, 'mobile'));
  const isSea = !isDry && await water(lon, lat) === 'ocean';
  if (!isNow()) return;
  const words = there.thereWords(around, isSea);
  // The visitor's own location doesn't go into the URL. It has the center of the nearest town, or nothing.
  const link = own ? near && [near.lon, near.lat] : [lon, lat];
  state.place = { kind: isSea ? undefined : 'abroad', lon, lat, link, name: isTown ? words.name : '' };
  state.closer = closer || Boolean(found);
  say('');
  if (state.greet) state.greet(words.name, !isTown);
  const { sections, marked } = there.thereParts(facts, { near, world, about, code: config.code, isNow, isSea, openAbout });
  openPanel(heading(words.title, words.below, close), sections);
  if (isSea) return moveTo(state.place, state.closer);
  // The map moves to the place and the area of its speed. If the area takes too long, it moves twice.
  const mark = (area) => { if (isNow() && area) state.place.area = boxAt(area.box, lon); };
  const isQuick = await Promise.race([marked.then((area) => { mark(area); return true; }), new Promise((resolve) => setTimeout(resolve, GLANCE))]);
  if (!isNow()) return;
  const to = moveTo(state.place, state.closer);
  if (isQuick) return;
  mark(await marked);
  if (isNow() && state.place.area) moveTo(state.place, state.closer, to);
}

/** The class of the water on the basemap at a position, '' on land, or undefined if the basemap isn't there to check. */
async function water(lon, lat) {
  await opening;
  if (!map?.getLayer('water')) return undefined;
  const at = map.project([lon, lat]);
  const { clientWidth, clientHeight } = map.getCanvas();
  if (at.x < 0 || at.y < 0 || at.x > clientWidth || at.y > clientHeight) map.jumpTo({ center: [lon, lat], zoom: Math.max(map.getZoom(), FAR) });
  const patience = new Promise((resolve) => setTimeout(resolve, 5000)); // the basemap may be slow
  await Promise.race([patience, loaded.then(() => map.areTilesLoaded() || map.once('idle'))]);
  if (!map.areTilesLoaded()) return undefined;
  const found = map.queryRenderedFeatures(map.project([lon, lat]), { layers: ['water'] })[0]?.properties.class;
  return found ?? (broken.some((tile) => tile.state === 'errored') ? undefined : ''); // no water in a tile that failed doesn't mean land. Failed tiles can still load later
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
  // Every section appears as soon as its data has loaded.
  const isNow = () => turn === state.turn;
  const part = (first, read, draw) => comingPart(first, read, isNow, draw);
  const reported = reports && part(null, reportsAt(place).catch(async (error) => { await renew(); throw error; }), (found) => (found === undefined ? failed(t('reports.title'), t('reports.failed')) : found));
  const signal = part(waiting(t('signal.title'), t('signal.waiting')), readSignal(), (data) => {
    if (!data) return failed(t('signal.title'), t(canUnpack ? 'failed.signal' : 'failed.oldSignal'));
    return place.centers ? sharePart(place.centers.map(([x, y]) => signalAt(data, x, y)), ours, data.works, frame.until) : signalPart(signalAt(data, lon, lat), ours, data.works, frame.until);
  });
  const speed = (set) => kind && part(waiting(t(`speed.title.${set}`), t('speed.waiting')), Promise.all([speedOf(place, set), speedAbout(set)]),
    ([speed, about] = []) => speedPart(speed, about, place, set));
  const fiveg = kind && part(waiting(t('fiveg.title'), t('fiveg.waiting')), readFiveg(),
    (facts) => (facts ? fivegPart(facts, place, ours) : failed(t('fiveg.title'), t('fiveg.failed'))));
  const around = { province: place.province, town: kind === 'barangay' ? place.town : name };
  const companies = kind && part(null, readHome(), (home) => (home ? companiesPart(homeProviders(home, { province: place.province, town: place.officialTown }), around, home.checked) : failed(t('provider.title'), t('provider.failed'))));
  openPanel(heading(words.title, words.below, close, reports && reportLink(place.code)), placeParts({ reported, signal, mobile: speed('mobile'), fiveg, home: speed('home'), companies, last: lastPart(openAbout) }));
  moveTo(place, closer);
}

/** The reports at a place, or null if there's no result. Its scripts are only loaded if reports are open. */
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

/**
 * Opens a part of a city, an island with several towns, a region or a country. The map goes there, and the visitor picks
 * the exact place.
 */
async function openArea({ name, area: { box, cc } }) {
  close();
  const { turn } = state;
  say(t('area', { name }));
  await opening; // the search can be faster than the map
  if (turn !== state.turn) return;
  if (!map) return say(t(`noMap.${cc === undefined ? 'ours' : 'abroad'}`, { name }));
  const show = (how) => { map.fitBounds([box.slice(0, 2), box.slice(2)], { padding: withAir(covered(), 8), duration: FLIGHT, ...how }, { aim: show }); aimAt(show); };
  show();
  state.said.box = box; // the message is only right there. Set last, because the end of an earlier move can still arrive
}

/** Opens a SIM brand or a home internet provider from the search. */
async function openProvider(found) {
  const showWifi = () => { close(); choose(networks.length, 'home'); };
  if (found.kind === 'speeds') return showWifi();
  if (found.kind === 'elsewhere') return say(t('world.search.elsewhere', found));
  const words = providerWords(found);
  if (found.network) {
    if (state.world) { // a Philippine network, selected on the world map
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
  measure(); // now, because the map is fitted into the remaining space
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
  if (state.said?.isSearching) say(''); // the location isn't needed anymore
  state.place = null;
  if ($('panel').contains(document.activeElement)) map?.getCanvas().focus();
  $('panel').hidden = true;
  document.body.classList.remove('open', 'reading');
  state.search.empty();
  unmark();
  if (map) resized();
}

/** Removes the pin and the outlines. */
const unmark = () => map && drawPlace(map, []);

/** The part of the map for an open place. If the introduction would cover it and there's room next to that, it goes there. */
function roomForPlace() {
  const [free, beside, welcome] = [covered(), uncovered(), $('welcome')?.getBoundingClientRect()];
  const [x, y] = [(free.left + innerWidth - free.right) / 2, (free.top + innerHeight - free.bottom) / 2];
  const isHidden = welcome && x - LEAST_ROOM / 2 < welcome.right && y + LEAST_ROOM / 2 > welcome.top;
  return isHidden && innerHeight - beside.top - beside.bottom > LEAST_ROOM ? beside : free;
}

/**
 * For phones: the camera for an open place that would have no streets with the usual padding, for easeTo(). The map above the
 * panel is only a low strip, so the place gets all of it, except for the map credits. Its edges can be cut off if that
 * brings the streets, or the small speed squares for a large place, but never the pin and its label.
 * whole: the box of the place. padding: what is covered, plus the usual margin.
 */
function inStrip(whole, pin, free, padding, to) {
  const strip = withAir(free, { top: 8, right: 8, bottom: 28, left: 8 });
  const [usual, closest] = [padding, strip].map((room) => map.cameraForBounds(whole, { padding: room })?.zoom); // undefined if there's no room at all
  if (usual >= STREETS_ZOOM) return null;
  const zoom = Math.min(to, Math.max(closest ?? 0, closest < STREETS_ZOOM - 0.5 ? FAR : STREETS_ZOOM));
  const offset = [['left', 'right', innerWidth], ['top', 'bottom', innerHeight]].map(([before, after, size], i) => {
    const [first, last, at] = [...whole, pin].map((one) => toMap(...one)[i] * 512 * 2 ** zoom);
    const middle = at - (first + last) / 2 + (strip[before] + size - strip[after]) / 2; // where the pin is if the place is centered
    return Math.max(padding[before], Math.min(size - padding[after], middle)) - size / 2;
  });
  return { center: pin, zoom, offset };
}

/**
 * Shows the place in the part of the map that the panel leaves free. area: a square to mark, outside the Philippines. to: the
 * zoom to go to, or null to keep it. how: as for showFirst. Returns `to`.
 */
function moveTo({ kind, name, lon, lat, shape, shapes, box, area }, closer, to = closer ? BARANGAY_ZOOM : kind && map?.getZoom() < FAR ? CLOSER : null, how = {}) {
  if (!map) return to;
  drawPlace(map, shapes ?? [{ type: 'Point', coordinates: [lon, lat] }, shape, area && ringOf(area)].filter(Boolean), { part: Boolean(shapes), name: ['barangay', 'abroad'].includes(kind) ? name : '' });
  const free = roomForPlace();
  const padding = withAir(free, name && ['barangay', 'abroad'].includes(kind) ? { top: 52, right: 48, bottom: 36, left: 48 } : area ? { top: 20, right: 48, bottom: 36, left: 48 } : 16); // the label of a barangay is above its pin, which can be at the edge. Below it, on a phone, are the map credits
  const offset = [(padding.left - padding.right) / 2, (padding.top - padding.bottom) / 2];
  const whole = area ? [[Math.min(area[0], lon), Math.min(area[1], lat)], [Math.max(area[2], lon), Math.max(area[3], lat)]] : closer && (box ? [box.slice(0, 2), box.slice(2)] : shape && around(shape));
  const isThere = !area || whole.flat().every((edge, i) => edge === area[i]); // the area can also be that of the nearest tests, far from the place
  const close = to && whole && isThere && phone.matches && inStrip(whole, [lon, lat], free, padding, to);
  const isSeen = isInSight({ lon, lat }, { top: padding.top + 40, right: 90, bottom: padding.bottom + 40, left: padding.left + 90 }); // the label needs more room at the sides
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

/** Shows the open place again. */
const showPlace = (how) => state.place && moveTo(state.place, state.closer, undefined, how);

/** Whether the pin of a place is inside the map, with this much space on each side. */
function isInSight({ lon, lat }, { top, right, bottom, left }) {
  const { x, y } = map.project([lon, lat]);
  return x > left && x < innerWidth - right && y > top && y < innerHeight - bottom;
}

/** A box, moved to the same side of the 180th meridian as the place. */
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
  if (key === 'Escape' && target.tagName !== 'INPUT' && !$('welcome') && !$('panel').hidden) close(); // with the introduction open, Escape only closes that
});
