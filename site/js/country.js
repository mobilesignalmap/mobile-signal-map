// The country that this website knows best. Its files are in data/<code>/, and its name is among the words of the page. The map has two faces: this country, and
// the world. start.js says with which one a visit begins, and app.js turns from one to the other.
export const COUNTRY = 'ph';

/** What the map shows first: west and south, then east and north. */
export const BOX = [[116.9, 4.6], [126.7, 20.9]];

/** A line around the country and its sea. Sabah lies between Palawan and Tawi-Tawi. It says only which face the map has, and is no border. */
export const AROUND = { type: 'Polygon', coordinates: [[[114, 21.5], [114, 7.6], [117.6, 7.6], [118.4, 6], [119.4, 4.3], [127.5, 4.3], [127.5, 21.5], [114, 21.5]]] };

/** Whether a position lies inside of that line. sea: count the West Philippine Sea beyond it too, up to the farthest islands of Kalayaan. */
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
