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
  const stars = b.stars || 0, forks = b.forks || 0, people = b.contributors || 1, kb = b.size || 0;
  const h = hash(b.name || '');
  const fame = Math.max(logT(stars, 0, 400000), logT(forks, 0, 80000)); // 0..1, how many people depend on it
  const team = logT(people, 1, 500); // 0..1
  const bulk = logT(kb, 50, 2000000); // 0..1, size of the code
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

  switch (b.kind) {
    case 'casa': {
      const t = Math.max(logT(stars, 0, 300), bulk * 0.6);
      return { ...v, kind: 'casa', floors: t > 0.55 ? 2 : 1, w: r(lerp(5.5, 9.5, t)), d: r(lerp(5, 8, t)), garage: t > 0.35 };
    }
    case 'sobrado': {
      const t = Math.max(logT(stars, 0, 3000), team * 0.8, bulk * 0.6);
      return { ...v, kind: 'sobrado', floors: t > 0.6 ? 3 : 2, w: r(lerp(7, 11, t)), d: r(lerp(5.5, 8, t)), cantilever: r(lerp(0.4, 2, ((h >>> 15) % 100) / 100)) };
    }
    case 'predio': {
      const t = Math.max(team, logT(stars, 0, 5000) * 0.9, bulk * 0.7);
      return { ...v, kind: 'predio', floors: Math.round(lerp(3, 15, t)), w: r(lerp(6.5, 11, t)), d: r(lerp(5.5, 9, t)) };
    }
    case 'condominio': {
      const pk = b.packages || 0;
      const blocks = Math.max(2, Math.min(6, pk ? Math.ceil(Math.log2(pk + 1)) + 1 : 2 + Math.round(bulk * 3)));
      const t = Math.max(logT(stars, 0, 5000), team);
      const heights = Array.from({ length: blocks }, (_, i) => Math.max(1, Math.round(lerp(1, 6, t) * (0.6 + (((h >>> (i * 3)) % 8) / 8) * 0.6))));
      return { ...v, kind: 'condominio', blocks, heights };
    }
    case 'arranha':
    default: {
      // Every skyscraper already has 5k+ stars, so scale from there or they all max out.
      const t = Math.max(logT(stars, 5000, 400000), logT(forks, 1000, 80000));
      const floors = Math.round(lerp(12, 36, t));
      return { ...v, kind: 'arranha', floors, w: r(lerp(6, 10, Math.max(team, bulk))), setbacks: (h >>> 18) % 3, podium: r(lerp(9, 12, bulk)) };
    }
  }
}
