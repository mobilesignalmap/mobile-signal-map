// The country with its own detailed map. Its files are in data/<code>/, and its name is in the page texts. start.js decides
// whether a visit starts with this country or the world, and app.js switches between them.
export const COUNTRY = 'ph';

/** First view: [west, south], [east, north]. */
export const BOX = [[116.9, 4.6], [126.7, 20.9]];

/**
 * Outline of the country and its sea, without Sabah between Palawan and Tawi-Tawi. It decides which map is shown and
 * isn't a border.
 */
export const AROUND = { type: 'Polygon', coordinates: [[[114, 21.5], [114, 7.6], [117.6, 7.6], [118.4, 6], [119.4, 4.3], [127.5, 4.3], [127.5, 21.5], [114, 21.5]]] };

/**
 * Whether a position is inside the outline. sea: also count everything west of it at 7.6 to 21.5° N, for the West
 * Philippine Sea and Kalayaan.
 */
export function isOurs([lon, lat], sea = false) {
  if (sea && lon < 114 && lat > 7.6 && lat < 21.5) return true;
  const [ring] = AROUND.coordinates;
  let inside = false;
  for (let i = 1; i < ring.length; i++) {
    const [[ax, ay], [bx, by]] = [ring[i - 1], ring[i]];
    if (ay > lat !== by > lat && lon < ax + ((lat - ay) * (bx - ax)) / (by - ay)) inside = !inside;
  }
  return inside;
}
