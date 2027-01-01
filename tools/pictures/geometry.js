// Shapes for the small town images in brand.js: the blocks between the streets, and the part of each block inside a circle, as SVG paths
// with real arcs.

const n = (v) => +v.toFixed(3);

/** Keeps the side of the polygon where a*x + b*y <= c. */
const cut = (poly, a, b, c) => poly.flatMap((p, i) => {
  const q = poly[(i + 1) % poly.length];
  const [u, v] = [a * p[0] + b * p[1] - c, a * q[0] + b * q[1] - c];
  const mid = [p[0] + ((q[0] - p[0]) * u) / (u - v), p[1] + ((q[1] - p[1]) * u) / (u - v)];
  return u <= 0 ? (v > 0 ? [p, mid] : [p]) : v <= 0 && u !== v ? [mid] : [];
});
export const square = (x, y, size) => [[x, y], [x + size, y], [x + size, y + size], [x, y + size]];

/** Cuts the streets out of the polygons. A street is [x1, y1, x2, y2, width, only]. If `only` is a point, the street only cuts the polygons
 *  on that point's side of the first street. */
export function between(streets, polygons) {
  let all = polygons;
  const [fx, fy, gx, gy] = streets[0];
  const side = ([x, y]) => Math.sign((gx - fx) * (y - fy) - (gy - fy) * (x - fx));
  const middle = (p) => [0, 1].map((i) => p.reduce((s, q) => s + q[i], 0) / p.length);
  for (const [x1, y1, x2, y2, w, only] of streets) {
    const l = Math.hypot(x2 - x1, y2 - y1);
    const [a, b] = [(y2 - y1) / l, -(x2 - x1) / l];
    const c = a * x1 + b * y1;
    all = all.flatMap((poly) => (only && side(middle(poly)) !== side(only) ? [poly] : [cut(poly, a, b, c - w / 2), cut(poly, -a, -b, -c - w / 2)]));
  }
  const area = (p) => Math.abs(p.reduce((s, [x, y], i) => s + x * p[(i + 1) % p.length][1] - p[(i + 1) % p.length][0] * y, 0)) / 2;
  return all.filter((p) => p.length > 2 && area(p) > 0.1);
}

export const whole = (poly) => `M${poly.map((p) => p.map(n).join(' ')).join('L')}Z`;

/** The part of a convex polygon inside the circle. */
export function inside(poly, [cx, cy, r]) {
  const steps = []; // points on the outline, and whether an arc leads to the next one
  poly.forEach((p, i) => {
    const q = poly[(i + 1) % poly.length];
    const d = [q[0] - p[0], q[1] - p[1]], f = [p[0] - cx, p[1] - cy];
    const [A, B, C] = [d[0] ** 2 + d[1] ** 2, 2 * (f[0] * d[0] + f[1] * d[1]), f[0] ** 2 + f[1] ** 2 - r * r];
    const root = B * B - 4 * A * C;
    if (C <= 0) steps.push({ at: p, out: false });
    if (root <= 0) return;
    const [s, t] = [(-B - Math.sqrt(root)) / (2 * A), (-B + Math.sqrt(root)) / (2 * A)];
    if (s > 0 && s < 1) steps.push({ at: [p[0] + d[0] * s, p[1] + d[1] * s], out: false });
    if (t > 0 && t < 1) steps.push({ at: [p[0] + d[0] * t, p[1] + d[1] * t], out: true });
  });
  if (!steps.length) return poly.every(([x, y]) => Math.hypot(x - cx, y - cy) <= r) ? whole(poly) : '';
  let d = `M${steps[0].at.map(n).join(' ')}`;
  steps.forEach(({ at, out }, i) => {
    const next = steps[(i + 1) % steps.length].at;
    if (!out) d += i === steps.length - 1 ? '' : `L${next.map(n).join(' ')}`;
    else {
      const turn = (Math.atan2(next[1] - cy, next[0] - cx) - Math.atan2(at[1] - cy, at[0] - cx) + 4 * Math.PI) % (2 * Math.PI);
      d += `A${n(r)} ${n(r)} 0 ${turn > Math.PI ? 1 : 0} 1 ${next.map(n).join(' ')}`;
    }
  });
  return `${d}Z`;
}
