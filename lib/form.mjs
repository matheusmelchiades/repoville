// Turns a repo's numbers into the shape of its building. Pure and deterministic: the same
// repo always gets the same building, and two similar repos still look different.
// Size is only visual. It is never a security score.
//
// Scales are logarithmic so a 10-star repo is still visible and a 400k-star one does not
// swallow the map. Everything stays inside the 16 x 16 lot (max footprint 12).

export function hash(s) {
  let h = 2166136261;
  for (const ch of String(s)) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  return h >>> 0;
}

// 0..1 position of v between lo and hi on a log scale.
export function logT(v, lo, hi) {
  const x = Math.log10(Math.max(v, 0) + 1), a = Math.log10(lo + 1), b = Math.log10(hi + 1);
  return Math.min(1, Math.max(0, (x - a) / (b - a)));
}

const lerp = (a, b, t) => a + (b - a) * t;
const pick = (list, h, salt) => list[(h >>> salt) % list.length];

// The language picks the material, so a street of Ruby repos reads differently from a street
// of Go repos. Unlisted languages fall back to a hash of the name.
export const TONE_BY_LANG = {
  ruby: 'terracotta', php: 'terracotta', elixir: 'terracotta',
  go: 'steel', rust: 'steel', 'c++': 'steel', c: 'steel', zig: 'steel',
  python: 'sand', r: 'sand', julia: 'sand', 'jupyter notebook': 'sand',
  typescript: 'light', javascript: 'light', html: 'light', css: 'light', vue: 'light', svelte: 'light',
  java: 'dark', kotlin: 'dark', scala: 'dark', 'c#': 'dark', swift: 'dark', dart: 'dark',
  shell: 'concrete', dockerfile: 'concrete', lua: 'concrete',
};

export const VARIANTS = {
  roof: ['flat', 'garden', 'solar', 'tank'],
  facade: ['bands', 'brise', 'cobogo', 'balcony'],
  crown: ['antenna', 'spire', 'crown', 'helipad'],
  layout: ['row', 'L', 'U', 'staggered'],
  // Tower silhouettes. The most common type needs the most variety.
  shape: ['box', 'slab', 'round', 'twist', 'stepped', 'twin', 'tapered'],
  // Facade rhythm: continuous glass ribbons, a vertical grid, or punched windows in a wall.
  rhythm: ['ribbon', 'grid', 'punched'],
  // Wall tones and glass tints, all inside the Concreto palette (no toy colours).
  tone: ['concrete', 'light', 'dark', 'sand', 'terracotta', 'steel'],
  glass: ['graphite', 'blue', 'bronze', 'green'],
};

export function form(b) {
  // b.language is optional; older buildings may lack it.
  const stars = b.stars || 0, forks = b.forks || 0, people = b.contributors || 1;
  const h = hash(b.name || '');
  const fame = Math.max(logT(stars, 0, 400000), logT(forks, 0, 80000)); // 0..1, how many people depend on it
  const team = logT(people, 1, 500); // 0..1
  const v = {
    roof: pick(VARIANTS.roof, h, 0),
    facade: pick(VARIANTS.facade, h, 3),
    crown: pick(VARIANTS.crown, h, 6),
    layout: pick(VARIANTS.layout, h, 9),
    turn: (h >>> 12) % 4, // quarter turns, so fronts don't all face the same way
    shape: pick(VARIANTS.shape, hash(h + 's'), 0),
    rhythm: pick(VARIANTS.rhythm, hash(h + 'r'), 0),
    tone: TONE_BY_LANG[(b.language || '').toLowerCase()] || pick(VARIANTS.tone, hash(h + 't'), 0),
    glass: pick(VARIANTS.glass, hash(h + 'g'), 0),
    storey: 2.4 + (hash(h + 'f') % 5) * 0.2, // 2.4..3.2 between floors
    seed: h,
  };
  const r = (x) => Math.round(x * 10) / 10;

  // Code size drives the building's size; popularity and team only nudge it.
  // Prefer `code` (KB of source from the languages breakdown: ~5 KB for a toy, ~1 GB for the
  // Linux kernel). Fall back to GitHub's `size`, which also counts history and binaries, and
  // to popularity alone for buildings stored before either existed.
  const S = b.code > 0 ? logT(b.code, 5, 1000000) : b.size > 0 ? logT(b.size, 20, 3000000) : null;
  const mix = (pop) => (S === null ? pop : 0.75 * S + 0.25 * pop);

  switch (b.kind) {
    case 'casa': {
      const t = mix(logT(stars, 0, 300));
      return { ...v, kind: 'casa', size: t, floors: 1 + (t > 0.45 ? 1 : 0) + (t > 0.75 ? 1 : 0), w: r(lerp(4, 11, t)), d: r(lerp(3.5, 9, t)), garage: t > 0.35 };
    }
    case 'sobrado': {
      const t = mix(Math.max(logT(stars, 0, 3000), team));
      return { ...v, kind: 'sobrado', size: t, floors: 2 + (t > 0.5 ? 1 : 0) + (t > 0.8 ? 1 : 0), w: r(lerp(5.5, 12, t)), d: r(lerp(4.5, 9, t)), cantilever: r(lerp(0.4, 2, ((h >>> 15) % 100) / 100)) };
    }
    case 'predio': {
      const t = mix(Math.max(team, logT(stars, 0, 5000)));
      return { ...v, kind: 'predio', size: t, floors: Math.round(lerp(3, 22, t)), w: r(lerp(5.5, 13, t)), d: r(lerp(4.5, 11, t)) };
    }
    case 'condominio': {
      const pk = b.packages || 0, t = mix(Math.max(logT(stars, 0, 5000), team));
      const blocks = Math.max(2, Math.min(6, pk ? Math.ceil(Math.log2(pk + 1)) + 1 : 2 + Math.round(t * 4)));
      const heights = Array.from({ length: blocks }, (_, i) => Math.max(1, Math.round(lerp(1, 9, t) * (0.6 + (((h >>> (i * 3)) % 8) / 8) * 0.6))));
      return { ...v, kind: 'condominio', size: t, blocks, heights, depth: r(lerp(5, 11, t)) };
    }
    case 'arranha':
    default: {
      // Every skyscraper already has 5k+ stars, so popularity counts from there.
      const t = mix(Math.max(logT(stars, 5000, 400000), logT(forks, 1000, 80000)));
      return { ...v, kind: 'arranha', size: t, floors: Math.round(lerp(10, 44, t)), w: r(lerp(5, 12, t)), setbacks: (h >>> 18) % 3, podium: r(lerp(7, 14.5, t)) };
    }
  }
}
