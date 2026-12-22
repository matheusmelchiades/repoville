// Your villa's outline on the ground: the convex hull of its lots.

/** Convex hull of points {x, z}, counter-clockwise. */
export function hull(points) {
  const P = [...points].sort((a, b) => a.x - b.x || a.z - b.z);
  if (P.length < 3) return P;
  const cross = (o, a, b) => (a.x - o.x) * (b.z - o.z) - (a.z - o.z) * (b.x - o.x);
  const lo = [], up = [];
  for (const p of P) { while (lo.length >= 2 && cross(lo[lo.length - 2], lo[lo.length - 1], p) <= 0) lo.pop(); lo.push(p); }
  for (const p of P.reverse()) { while (up.length >= 2 && cross(up[up.length - 2], up[up.length - 1], p) <= 0) up.pop(); up.push(p); }
  return lo.slice(0, -1).concat(up.slice(0, -1));
}
