// Finding a place by its name or by a position. Both happen on the phone; nothing here talks to a server.

/** towns.json as a Map from code to { code, name, province, box, other }. */
export const readTowns = ({ provinces, towns }) =>
  new Map(towns.map(([code, name, province, box, other]) => [code, { code, name, province: provinces[province], box, other }]));

/** Where to look for the city or town of a place. Manila's barangays are numbered by district and share only five digits with it. */
export const townCodes = (code) => [7, 5].map((digits) => code.slice(0, digits).padEnd(10, '0'));

// Names

const SHORT = {
  sto: 'santo', sta: 'santa', nstra: 'nuestra', sra: 'senora', gen: 'general', pres: 'president', pob: 'poblacion', mt: 'mount',
  bgy: 'barangay', brgy: 'barangay',
};
const EXTRA = new Set(['barangay', 'city', 'of', 'lungsod', 'bayan', 'ng', 'sa']);
// Other names of provinces that many people still use. The first three are the old names in the PSA's list.
const OLD_PROVINCES = { Cotabato: 'North Cotabato', Samar: 'Western Samar', 'Davao de Oro': 'Compostela Valley', 'Metro Manila': 'NCR' };

/** The words of a text in lower case, without accents and dots. */
export const wordsOf = (text) => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);

/** With short forms written out: "Sto. Niño" and "santo nino" become the same. */
export const plain = (text) => wordsOf(text).map((word) => SHORT[word] ?? word).join(' ');

// A name with a hyphen or an apostrophe can also be typed without: "Lapulapu", "Tboli".
const spellings = (name) => (/[-']/.test(name) ? [name, name.replace(/[-']/g, '')] : [name]);

export const isCity = (name) => /\bCity\b/.test(name);

/** The words of a name that tell it from others: without "City of" and the like. */
export const bare = (text) => plain(text).split(' ').filter((word) => !EXTRA.has(word)).join(' ');

/** A list to search in. names is names.json, or null while it is not there yet. areas are the well-known names that are no city, town or barangay. */
export function makeList(towns, names, areas = []) {
  const list = areas.map((area) => {
    const { name, also, town: code, province: around } = area;
    const town = towns.get(code) ?? { code: '', name: '', province: around, other: [] }; // an island may have several towns
    const all = [name, ...also];
    return { name, area, town, names: all.map(bare), own: plain(all.join(' ')), around: plain([town.name, ...town.other].join(' ')), province: plain(town.province) };
  });
  const known = new Set(areas.map(({ name }) => name)); // the districts of Manila are other names of the city, but as areas they have a line of their own
  for (const town of towns.values()) {
    const all = [town.name, ...town.other.filter((one) => !known.has(one))].flatMap(spellings);
    const own = plain(all.join(' '));
    const around = plain([town.name, ...town.other].flatMap(spellings).join(' '));
    const provinces = [...spellings(town.province), OLD_PROVINCES[town.province] ?? ''].map(plain);
    const province = provinces.join(' ');
    list.push({ code: town.code, name: town.name, town, names: all.map(bare), own, around: own, province, provinces });
    for (const [code, name, old = ''] of names?.[town.code] ?? []) {
      const both = [name, old].flatMap(spellings);
      list.push({ code, name, old, town, names: both.map(bare).filter(Boolean), own: plain(both.join(' ')), around, province });
    }
  }
  return list;
}

/**
 * Places whose words start with the typed words, in any order. Best match first: the name itself, then names that begin
 * with it, then the rest. Words that say where it is do not count for that, so "san jose batangas" fits the town San Jose
 * best. Among equals, cities and well-known areas come before towns, and towns before barangays. After that, places where
 * fewer of the words are only in the province, and places that also have words like "city".
 *
 * Many small barangays have the name of a province far away. So for "laguna" the cities and towns of Laguna come before
 * them, and only a city with this very name, as for "cebu", stands above.
 */
export function search(list, typed) {
  const all = plain(typed).split(' ').filter(Boolean);
  const wanted = all.filter((word) => !EXTRA.has(word));
  if (!wanted.length) return [];
  const whole = all.join(' ');
  const named = all.filter((word) => word !== 'barangay'); // people write it in front of names that do not have it
  const has = (text, word) => ` ${text}`.includes(` ${word}`);
  const found = [];
  for (const place of list) {
    const { code, town, names, own, around, province, provinces } = place;
    const far = wanted.filter((word) => !has(own, word) && !has(around, word));
    if (!far.every((word) => has(province, word))) continue;
    const mine = wanted.filter((word) => has(own, word));
    const phrase = mine.join(' ');
    let rank = 4;
    if (names.includes(phrase)) rank = 0;
    else if (mine.length && names.some((name) => name.startsWith(phrase))) rank = 1;
    else if (mine.length === wanted.length) rank = 2;
    else if (mine.length) rank = 3;
    const kind = place.area || (code === town.code && isCity(town.name)) ? 0 : code === town.code ? 1 : 2;
    const city = named.every((word) => has(own, word)) ? 0 : 1;
    const group = rank + kind === 0 ? 0 : provinces?.includes(whole) ? 1 : 2;
    found.push([[group, rank, kind, far.length, city, names[0], town.name, province], place]);
  }
  return found.sort(([a], [b]) => compare(a, b)).map(([, place]) => place);
}

// The first difference decides. Much faster than localeCompare, and good enough for names that are mostly plain letters.
function compare(a, b) {
  const i = a.findIndex((value, at) => value !== b[at]);
  return i < 0 ? 0 : a[i] < b[i] ? -1 : 1;
}

// Positions

/** Kilometres between two positions, good enough for a few hundred. The short way around the world, also over the 180th meridian. */
export const kmBetween = ([x1, y1], [x2, y2]) => KM_PER_DEGREE * Math.hypot((x1 - x2 - 360 * Math.round((x1 - x2) / 360)) * Math.cos(((y1 + y2) * Math.PI) / 360), y1 - y2);

const COAST_KM = 0.5; // borders are drawn a little simpler than the coast, so a pier may lie just outside
const KM_PER_DEGREE = 111.2;

/** Towns whose box is around the position, or within half a kilometre of it. */
export function townsAround([lon, lat], towns) {
  const up = COAST_KM / KM_PER_DEGREE;
  const side = up / Math.cos((lat * Math.PI) / 180);
  return [...towns.values()].filter(({ box: [west, south, east, north] }) =>
    lon >= west - side && lon <= east + side && lat >= south - up && lat <= north + up);
}

/** The code of the barangay around a position, or of the nearest one within half a kilometre. files are town files. */
export function barangayAt(point, files) {
  let best = { km: COAST_KM, code: null };
  for (const { shapes } of files) {
    for (const { id, geometry } of shapes.features) {
      const km = distance(point, geometry);
      if (km < best.km) best = { km, code: id };
    }
  }
  return best.code;
}

/** Kilometres from a point to a shape; 0 inside it. Good enough for a few kilometres. */
export function distance([lon, lat], { type, coordinates }) {
  const east = KM_PER_DEGREE * Math.cos((lat * Math.PI) / 180);
  let nearest = Infinity;
  for (const rings of type === 'Polygon' ? [coordinates] : coordinates) {
    let inside = false;
    for (const ring of rings) {
      for (let i = 1; i < ring.length; i++) {
        // The point is at 0, 0, and x and y are kilometres from it.
        const [ax, ay] = [(ring[i - 1][0] - lon) * east, (ring[i - 1][1] - lat) * KM_PER_DEGREE];
        const [bx, by] = [(ring[i][0] - lon) * east, (ring[i][1] - lat) * KM_PER_DEGREE];
        if (ay > 0 !== by > 0 && ax - (ay * (bx - ax)) / (by - ay) > 0) inside = !inside;
        const length = (bx - ax) ** 2 + (by - ay) ** 2;
        const along = length ? Math.max(0, Math.min(1, -(ax * (bx - ax) + ay * (by - ay)) / length)) : 0;
        nearest = Math.min(nearest, Math.hypot(ax + along * (bx - ax), ay + along * (by - ay)));
      }
    }
    if (inside) return 0;
  }
  return nearest;
}
