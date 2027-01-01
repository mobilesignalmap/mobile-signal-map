// Where a visit begins: what the address asks for, or else the Philippines or the part of the world where the reader is. Small, because every visitor loads it.

import { BOX, isOurs } from './country.js';
import { readJson } from './files.js';

const START = 'mobile-signal-map-start'; // 'ph' once somebody abroad has asked for the Philippines
const EARTH = [-125, -45, 150, 68]; // for a browser that does not say its time zone. A phone shows the middle of it
const FAR = 4; // a link to a map from farther away than this shows the world, wherever its middle is

/** The time zone of the browser says where most readers are. It stays here: nobody is told. */
const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
export const isManila = zone === 'Asia/Manila';
/** Whether that is the time zone of one of these countries. A browser that does not know which zones a country has says no. */
export const livesIn = (countries) => countries.some((cc) => {
  const country = new Intl.Locale(`und-${cc}`);
  return (country.getTimeZones?.() ?? country.timeZones)?.includes(zone);
});

/** The page of the Philippines. Its files are the same as those of the front page, but it has a title and a picture of its own, for whoever gets a link to it. */
export const PH_PAGE = 'ph.html';

const remembersHome = () => { try { return localStorage.getItem(START) === 'ph'; } catch { return false; } };
/** For the next visit of somebody abroad: begin with the Philippines, or not. */
export function rememberHome(ph) {
  try {
    if (ph) localStorage.setItem(START, 'ph');
    else localStorage.removeItem(START);
  } catch { /* only for this visit then */ }
}

/** #network=smart&map=12/10.301/123.892&place=10.30086,123.89176: what the map showed for whoever made the link, and the place they sent. In place of a position
 *  it can be the code of a place in the Philippines, town= or barangay=. A position that is not on Earth is left out. */
function readAddress() {
  const address = new URLSearchParams(location.hash.slice(1));
  const numbers = (name, between) => (address.get(name) ?? '').split(between).map(Number);
  const position = ([lat, lon]) => (Math.abs(lat) <= 85 && Math.abs(lon) <= 180 ? [lon, lat] : null);
  const [zoom, ...middle] = numbers('map', '/');
  const center = position(middle);
  const isFirst = history.state?.isFirst; // a reload before anybody has moved the map: it fits the first box again, and does not take its place for that of a link. See remember() in app.js
  return { network: address.get('network'), view: zoom > 0 && center && !isFirst ? { zoom, center } : null, place: position(numbers('place', ',')), code: /^\d{10}$/.exec(address.get('town') ?? address.get('barangay'))?.[0] };
}
export const sent = readAddress();

/** The page writes this address only while the map has the face of the Philippines: a small phone shows the whole country from farther away than FAR. */
export const isPhPage = location.pathname.endsWith(`/${PH_PAGE}`);
const beginsAtHome = isManila || remembersHome() || isPhPage;

/** Whether the first thing on the map is the world. A link comes before all else, because somebody sent it on purpose. */
export const startsAbroad = sent.view ? !isPhPage && (!isOurs(sent.view.center) || sent.view.zoom < FAR) : sent.place ? !isOurs(sent.place) : !sent.code && !beginsAtHome;

/** The map without a link: { ph, isRegion, box }. The Philippines, or the box around most people of the reader's time zone, or else the whole world. away: not the Philippines in any
 *  case. */
export async function firstBox(away = false) {
  if (!away && beginsAtHome) return { ph: true, box: BOX };
  const region = (await readJson('data/world/zones.json').catch(() => ({})))[zone];
  const [west, south, east, north] = region ?? EARTH;
  return { ph: false, isRegion: Boolean(region), box: [[west, south], [east, north]] };
}
