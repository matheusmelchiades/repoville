export const ownerOf = (name) => String(name).split('/')[0].toLowerCase();

// The villa view is a scale model: your buildings, side by side, on a small plan of their own.
// The real lots never change; these spots exist only in that view.
const CELL = 22; // a 16 m lot and a narrow street
/**
 * Spots for the model of a villa. buildings: { name, stars? }[]. Each owner (you, each org) gets
 * its own block, the biggest repo in its middle; the blocks stand in a row.
 * Returns { spots: Map name -> { x, z, angle }, blocks: { owner, x, z, w, d }[] }, centred on 0, 0.
 */
export function modelPlan(buildings) {
  const owners = new Map();
  for (const b of buildings) { const o = ownerOf(b.name); if (!owners.has(o)) owners.set(o, []); owners.get(o).push(b); }
  const spots = new Map(), blocks = [];
  let x0 = 0;
  for (const [owner, list] of owners) {
    list.sort((a, b) => (b.stars || 0) - (a.stars || 0) || (a.name < b.name ? -1 : 1));
    const side = Math.ceil(Math.sqrt(list.length)), cells = [];
    for (let i = 0; i < side; i++) for (let j = 0; j < side; j++) cells.push([i - (side - 1) / 2, j - (side - 1) / 2]);
    cells.sort((a, b) => Math.hypot(...a) - Math.hypot(...b) || a[1] - b[1] || a[0] - b[0]);
    const w = side * CELL;
    list.forEach((b, k) => spots.set(b.name, { x: x0 + w / 2 + cells[k][0] * CELL, z: cells[k][1] * CELL, angle: 0 }));
    blocks.push({ owner, x: x0 + w / 2, z: 0, w, d: w });
    x0 += w + 2 * CELL;
  }
  const shift = (x0 - 2 * CELL) / 2;
  for (const s of spots.values()) s.x -= shift;
  for (const b of blocks) b.x -= shift;
  return { spots, blocks };
}
