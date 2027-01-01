// Decides what a visit starts with: a link, the Philippines, or the visitor's part of the world. Kept small, because
// every visitor loads it.

import { BOX, isOurs } from './country.js';
import { readJson } from './files.js';

const START = 'mobile-signal-map-start'; // 'ph' if a visitor from abroad has switched to the Philippines
const EARTH = [-125, -45, 150, 68]; // without a known time zone. A phone shows the center of it
const FAR = 4; // links with a lower zoom than this open the world map, wherever they're centered

/** The browser's time zone shows where most visitors are. It's never sent anywhere. */
const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
export const isManila = zone === 'Asia/Manila';
/** Whether one of these countries uses this time zone. False if the browser can't list the time zones of a country. */
export const livesIn = (countries) => countries.some((cc) => {
  const country = new Intl.Locale(`und-${cc}`);
  return (country.getTimeZones?.() ?? country.timeZones)?.includes(zone);
});

/** The page for the Philippines. Same files as the front page, with a title and preview image of its own for shared links. */
export const PH_PAGE = 'ph.html';

const remembersHome = () => { try { return localStorage.getItem(START) === 'ph'; } catch { return false; } };
/** Saves whether the next visit from abroad starts with the Philippines. */
export function rememberHome(ph) {
  try {
    if (ph) localStorage.setItem(START, 'ph');
    else localStorage.removeItem(START);
  } catch { /* applies to this visit only */ }
}

/**
 * Reads the URL, such as #network=smart&map=12/10.301/123.892&place=10.30086,123.89176. Instead of a position, it can have
 * the code of a place in the Philippines: town= or barangay=. Invalid positions are ignored.
 */
function readAddress() {
  const address = new URLSearchParams(location.hash.slice(1));
  const numbers = (name, between) => (address.get(name) ?? '').split(between).map(Number);
  const position = ([lat, lon]) => (Math.abs(lat) <= 85 && Math.abs(lon) <= 180 ? [lon, lat] : null);
  const [zoom, ...middle] = numbers('map', '/');
  const center = position(middle);
  const isFirst = history.state?.isFirst; // the page was reloaded before the map was moved: fit the first view again instead of treating this as a link, see remember() in app.js
  return { network: address.get('network'), view: zoom > 0 && center && !isFirst ? { zoom, center } : null, place: position(numbers('place', ',')), code: /^\d{10}$/.exec(address.get('town') ?? address.get('barangay'))?.[0] };
}
export const sent = readAddress();

/**
 * The URL only has this page while the Philippine map is shown. A small phone shows the whole country at a lower zoom
 * than FAR.
 */
export const isPhPage = location.pathname.endsWith(`/${PH_PAGE}`);
const beginsAtHome = isManila || remembersHome() || isPhPage;

/** Whether to start with the world map. A link takes priority over everything else. */
export const startsAbroad = sent.view ? !isPhPage && (!isOurs(sent.view.center) || sent.view.zoom < FAR) : sent.place ? !isOurs(sent.place) : !sent.code && !beginsAtHome;

/**
 * The first view without a link: { ph, isRegion, box }. That's the Philippines, the area where most people in the visitor's
 * time zone live, or the whole world. away: never the Philippines.
 */
export async function firstBox(away = false) {
  if (!away && beginsAtHome) return { ph: true, box: BOX };
  const region = (await readJson('data/world/zones.json').catch(() => ({})))[zone];
  const [west, south, east, north] = region ?? EARTH;
  return { ph: false, isRegion: Boolean(region), box: [[west, south], [east, north]] };
}
