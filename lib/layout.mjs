// Lot n -> grid cell on a square spiral around the centre, so the city grows as a
// compact block instead of a long strip. Lot 0 is (0, 0); ring k holds 8k lots.
export function ringOf(n) {
  return n <= 0 ? 0 : Math.ceil((Math.sqrt(n + 1) - 1) / 2);
}

export function spiral(n) {
  if (n <= 0) return [0, 0];
  const k = ringOf(n);
  let t = n - (2 * k - 1) ** 2; // 0 .. 8k-1 along the ring
  const side = 2 * k;
  if (t < side) return [k, -k + 1 + t]; // up the east side
  t -= side;
  if (t < side) return [k - 1 - t, k]; // west along the north side
  t -= side;
  if (t < side) return [-k, k - 1 - t]; // down the west side
  t -= side;
  return [-k + 1 + t, -k]; // east along the south side
}
