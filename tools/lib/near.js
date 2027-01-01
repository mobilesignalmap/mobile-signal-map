// Finds the points around a place quickly: they are sorted into boxes of latitude and longitude.

const KM_PER_DEGREE = 111.32;

/** Distance in km, exact enough for the few km we need. */
export function kilometres(lat1, lon1, lat2, lon2) {
  const x = (lon2 - lon1) * Math.cos(((lat1 + lat2) / 2) * (Math.PI / 180));
  return KM_PER_DEGREE * Math.hypot(x, lat2 - lat1);
}

/** Gives a function (lat, lon) => the points up to `reach` km away, each with its distance in `km`. */
export function around(points, reach) {
  const boxes = new Map();
  const high = reach / KM_PER_DEGREE;
  const rowOf = (lat) => Math.floor(lat / high);
  const wide = (row) => high / Math.cos(Math.min(85, Math.abs(row * high) + 2 * high) * (Math.PI / 180));
  const key = (row, column) => row * 1e6 + column;
  for (const point of points) {
    for (const row of [rowOf(point.lat) - 1, rowOf(point.lat), rowOf(point.lat) + 1]) {
      const box = key(row, Math.floor(point.lon / wide(row)));
      if (!boxes.has(box)) boxes.set(box, []);
      boxes.get(box).push(point);
    }
  }
  return (lat, lon) => {
    const row = rowOf(lat);
    const column = Math.floor(lon / wide(row));
    const found = [];
    for (const box of [column - 1, column, column + 1]) {
      for (const point of boxes.get(key(row, box)) ?? []) {
        const km = kilometres(lat, lon, point.lat, point.lon);
        if (km <= reach) found.push({ ...point, km });
      }
    }
    return found;
  };
}
