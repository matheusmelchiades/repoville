// Three.js city. Each repo is a Concreto building on a lot of a growing grid.
import * as THREE from 'three';
import { spiral, ringOf } from '../lib/layout.mjs';
import { form } from '../lib/form.mjs';

const PITCH = 24, LOT = 16, FREE_LOTS = 3;
const CHUNK = 5; // lots per side of a chunk, the unit the GPU draws and culls
const FOG_NEAR = 180, FOG_FAR = 520;
const LABEL_MAX = 80, LABEL_DIST = 260; // labels on screen at once, nearest first
const BUILD_MS = 5; // time per frame spent raising buildings
// Distance from the camera to a chunk. Details are kept as far as the fog lets them be seen
// and dropped a little further out, so going back and forth doesn't rebuild the same streets.
// Stand-ins reach further: at the corners of a wide view the fog starts later.
const DETAIL_IN = FOG_FAR, DETAIL_OUT = FOG_FAR + 100, STAND_IN = FOG_FAR * 1.35, STAND_OUT = FOG_FAR * 1.5;
const GROW_MAX = 24; // more newcomers than this at once appear without the animation

const RAND = (s) => { let h = 0; for (const ch of s) h = (h * 31 + ch.charCodeAt(0)) | 0; return () => (((h = (h * 1103515245 + 12345) | 0) >>> 16) & 32767) / 32767; };

export function createCity(container, labelsEl, { onSelect }) {
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const r = new THREE.WebGLRenderer({ antialias: true });
  r.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
  r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFSoftShadowMap;
  r.shadowMap.autoUpdate = false; // redrawn only when the sun's area or the buildings change
  const cv = r.domElement; cv.tabIndex = 0;
  cv.setAttribute('aria-label', 'RepoVille city in 3D. WASD to move, Q and E to turn.');
  container.appendChild(cv);

  // Past the fog everything has the background colour, so the camera doesn't look further.
  const sc = new THREE.Scene(), cam = new THREE.PerspectiveCamera(42, 1, 0.5, FOG_FAR + 5);
  const hemi = new THREE.HemisphereLight(0xffffff, 0x9a958c, 1.9); sc.add(hemi);
  const sun = new THREE.DirectionalLight(0xfff4e6, 2.2); sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048); Object.assign(sun.shadow.camera, { left: -130, right: 130, top: 130, bottom: -130, far: 420 });
  sc.add(sun, sun.target);

  const M = (c, o = {}) => new THREE.MeshStandardMaterial(Object.assign({ color: c, roughness: 0.92, metalness: 0 }, o));
  // Few real materials, shared by the whole city. Everything that only differs in colour uses
  // the same material and carries its colour in the vertices.
  const VC = { vertexColors: true };
  const shared = {
    wall: M('#ffffff', VC), wall2: M('#ffffff', VC), solid: M('#ffffff', VC),
    glass: M('#ffffff', { ...VC, roughness: 0.25, metalness: 0.35 }),
    lit: M('#ffffff', { ...VC, roughness: 0.3, metalness: 0.2, emissive: new THREE.Color('#e9a54b'), emissiveIntensity: 0 }),
    beacon: M('#e2531f', { emissive: new THREE.Color('#e2531f'), emissiveIntensity: 0.6 }),
    ground: M('#b9b4aa'), walk: M('#cfcac1'), street: M('#7a756c'),
    stand: M('#ffffff'), // stand-ins take their colour from the instance
    free: new THREE.MeshBasicMaterial({ color: '#858076', transparent: true, opacity: 0.22 }),
  };
  // A paint is what a part is made of: a shared material, plus a colour when it is per vertex.
  const paint = (m, c) => ({ m, c: c ? new THREE.Color(c) : null });
  const mat = {
    walk: paint(shared.walk), beacon: paint(shared.beacon),
    lawn: paint(shared.solid, '#7f8d72'), tree: paint(shared.solid, '#4b5a45'), trunk: paint(shared.solid, '#5a4a3a'), frame: paint(shared.solid, '#1f2224'),
  };
  const cob = (() => { const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d'); g.fillStyle = '#2b3238'; g.fillRect(0, 0, 64, 64); g.fillStyle = '#d9d5ce'; for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) g.fillRect(i * 16 + 3, j * 16 + 3, 10, 10); const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.repeat.set(5, 2.2); return t; })();

  // Parts are plain meshes used as scaffolding: bake() turns them into vertices.
  const UNIT_BOX = new THREE.BoxGeometry(1, 1, 1).toNonIndexed(), UNIT_CYL = new THREE.CylinderGeometry(0.5, 0.5, 1, 18).toNonIndexed(), LEAVES = new THREE.IcosahedronGeometry(1, 0);
  const B = (w, h, d, m, x, y, z, p) => { const o = new THREE.Mesh(UNIT_BOX, m); o.scale.set(w, h, d); o.position.set(x, y + h / 2, z); p.add(o); return o; };
  const tree = (g, x, z, s = 1) => { B(0.25, 1.4 * s, 0.25, mat.trunk, x, 0, z, g); const c = new THREE.Mesh(LEAVES, mat.tree); c.scale.setScalar(1.1 * s); c.position.set(x, 2.2 * s, z); g.add(c); };
  const gate = (g, x, z, w) => { for (let i = 0; i <= w / 0.35; i++) B(0.06, 1.5, 0.06, mat.frame, x - w / 2 + i * 0.35, 0, z, g); B(w, 0.08, 0.08, mat.frame, x, 1.45, z, g); };
  const wall = (g, w, d) => { B(w, 1.1, 0.25, P.conc, 0, 0, d / 2, g); B(0.25, 1.1, d, P.conc, -w / 2, 0, 0, g); B(0.25, 1.1, d, P.conc, w / 2, 0, 0, g); B(w, 1.1, 0.25, P.conc, 0, 0, -d / 2, g); };

  // Buildings are generated from form(repo): the type sets the architecture, the repo's
  // numbers set its size, and a hash of its name picks the variants. Each building is then
  // baked to vertices and merged with its neighbours, so a city of thousands stays light.
  shared.cob = new THREE.MeshStandardMaterial({ map: cob, roughness: 0.9 }); mat.cob = paint(shared.cob);
  // Wall tones and glass tints from the Concreto palette. form() picks one of each per repo
  // (by language when it can). P is the palette of the building being built.
  const TONES = { concrete: ['#bdb8ae', '#cac5bc'], light: ['#dcd8d0', '#e9e6e0'], dark: ['#8f8b84', '#a29d95'], sand: ['#cbb99d', '#d8cab2'], terracotta: ['#b88b74', '#c8a08b'], steel: ['#9aa1a6', '#b2b7bb'] };
  const GLASS = { graphite: '#2b3238', blue: '#2b3c4b', bronze: '#3f362c', green: '#2e3d37' };
  const palettes = new Map();
  const paletteFor = (f) => {
    const key = f.tone + '|' + f.glass;
    if (!palettes.has(key)) {
      const [a, b2] = TONES[f.tone] || TONES.concrete, g = GLASS[f.glass] || GLASS.graphite;
      palettes.set(key, { conc: paint(shared.wall, a), conc2: paint(shared.wall2, b2), glass: paint(shared.glass, g), lit: paint(shared.lit, g) });
    }
    return palettes.get(key);
  };
  let P = null;
  const fin = (g, x, z, h, y = 0) => B(0.14, h, 0.6, P.conc, x, y, z, g);

  function roof(g, w, d, y, kind, rnd, x = 0, z = 0) {
    B(w + 0.3, 0.4, d + 0.3, P.conc2, x, y, z, g); y += 0.4;
    if (kind === 'garden') { B(w - 0.8, 0.2, d - 0.8, mat.lawn, x, y, z, g); tree(g, x + w * 0.25, z - d * 0.2, 0.45); }
    if (kind === 'solar') { const n = Math.max(2, Math.floor(w / 2.2)); for (let i = 0; i < n; i++) { const p = B(1.7, 0.08, d * 0.55, mat.frame, x - w / 2 + 1.2 + i * 2.1, y + 0.3, z, g); p.rotation.x = -0.35; } }
    if (kind === 'tank') B(1.8, 1.4, 1.5, P.conc2, x - w / 2 + 1.4, y, z - d / 2 + 1.2, g);
    if (kind === 'flat' && rnd() > 0.5) B(1.4, 1, 1.2, P.conc2, x + w / 2 - 1.2, y, z + d / 2 - 1.1, g);
    return y + (kind === 'tank' ? 1.4 : 0.3);
  }

  // One floor of facade: glass, optionally lit at night, dressed by the variant.
  function floor(g, f, w, d, y, h, rnd, x = 0, z = 0) {
    const gl = rnd() > 0.45 ? P.lit : P.glass;
    if (f.rhythm === 'punched') { B(w - 0.25, h, d - 0.25, P.conc, x, y, z, g); B(w * 0.72, h * 0.6, d - 0.1, gl, x, y + h * 0.2, z, g); }
    else B(w - 0.3, h, d - 0.3, gl, x, y, z, g);
    if (f.facade === 'balcony') { B(w * 0.7, 0.18, 1, P.conc, x, y, z + d / 2 + 0.3, g); B(w * 0.7, 0.9, 0.05, mat.frame, x, y + 0.18, z + d / 2 + 0.78, g); }
    if (f.facade === 'cobogo' && rnd() > 0.4) { const p = new THREE.Mesh(new THREE.PlaneGeometry(w * 0.45, h * 0.9), mat.cob); p.position.set(x - w * 0.2, y + h / 2, z + d / 2 - 0.1); g.add(p); }
  }
  // Vertical sun fins running the full height of a block (one mesh each, not one per floor).
  function brise(g, w, d, y, h, x = 0, z = 0) { const n = Math.max(3, Math.floor(w / 1.1)); for (let i = 0; i < n; i++) fin(g, x - w / 2 + 0.5 + i * ((w - 1) / (n - 1)), z + d / 2 + 0.2, h, y); }

  function build(b) {
    const f = form(b), g = new THREE.Group(), body = new THREE.Group(), rnd = RAND(b.name); let top = 4;
    P = paletteFor(f);
    B(LOT, 0.2, LOT, mat.walk, 0, 0, 0, g);
    g.add(body);
    const H = 3; // storey height

    if (f.kind === 'casa') {
      const w = f.w, d = f.d, x = -1, z = -1;
      for (let k = 0; k < f.floors; k++) { B(w, H, d, P.conc, x, k * H, z, body); floor(body, f, w + 0.4, d + 0.4, k * H + 0.6, 1.8, rnd, x, z); }
      if (f.garage) { B(3.4, 2.6, 4.2, P.conc2, x + w / 2 + 1.7, 0, z + d / 2 - 2.1, body); B(2.8, 2, 0.1, mat.frame, x + w / 2 + 1.7, 0, z + d / 2, body); }
      top = roof(body, w, d, f.floors * H, f.roof, rnd, x, z);
      B(3.5, 0.12, 3.5, mat.lawn, 4.5, 0.2, 4.5, body); tree(body, 5, 4.5);
      wall(body, LOT - 1, LOT - 1); gate(body, -1, 7.4, 3);
    }

    if (f.kind === 'sobrado') {
      const w = f.w, d = f.d, cz = f.cantilever;
      B(w, H, d, P.conc, -0.5, 0, 0.5, body); floor(body, f, w + 0.4, d + 0.4, 0.6, 2, rnd, -0.5, 0.5);
      for (let k = 1; k < f.floors; k++) { B(w + 0.6, H, d + 0.4, P.conc2, 0, k * H, 0.5 - cz, body); floor(body, f, w + 1, d + 0.8, k * H + 0.6, 1.8, rnd, 0, 0.5 - cz); }
      if (f.facade === 'brise') brise(body, w, d + 0.4 - 2 * cz, H, (f.floors - 1) * H, 0, 0.5 - cz);
      top = roof(body, w + 0.6, d + 0.4, f.floors * H, f.roof, rnd, 0, 0.5 - cz);
      wall(body, LOT - 1, LOT - 1); gate(body, 1, 7.4, 3.6); tree(body, 5.5, 5.5);
    }

    if (f.kind === 'predio') {
      const w = f.w, d = f.d;
      for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) B(0.5, 2.6, 0.5, P.conc, sx * (w / 2 - 0.6), 0, sz * (d / 2 - 0.6), body);
      B(w * 0.5, 2.4, d * 0.45, P.glass, 0, 0, 0, body);
      for (let k = 0; k < f.floors; k++) { const y = 2.6 + k * H; B(w, 0.6, d, P.conc, 0, y, 0, body); floor(body, f, w, d, y + 0.6, 2.4, rnd); }
      top = 2.6 + f.floors * H;
      if (f.facade === 'brise') brise(body, w, d, 2.6, f.floors * H);
      top = roof(body, w, d, top, f.roof, rnd);
      B(2, 1.4, 1.6, P.conc2, -w / 4, top - 0.3, -d / 4, body); top += 1.1;
      tree(body, -6.2, 6); tree(body, 6.2, -6); if (w < 9) tree(body, 6, 6, 0.8);
    }

    if (f.kind === 'condominio') {
      const n = f.blocks, bw = Math.min(3.8, 12 / n + 0.4), bd = f.depth || 8.5;
      const spots = [];
      for (let i = 0; i < n; i++) {
        const t = n === 1 ? 0 : i / (n - 1), x = -6 + bw / 2 + t * (12 - bw);
        if (f.layout === 'row') spots.push([x, -1, 0]);
        else if (f.layout === 'staggered') spots.push([x, i % 2 ? 0.5 : -2.5, 0]);
        else if (f.layout === 'L') spots.push(i < Math.ceil(n / 2) ? [-6 + bw / 2 + i * (bw + 0.6), -3.5, 0] : [3.8, -3.5 + (i - Math.ceil(n / 2) + 1) * 4.2, 1]);
        else spots.push(i === 0 ? [-4.6, 0, 1] : i === n - 1 ? [4.6, 0, 1] : [-4.6 + bw + 0.4 + ((i - 1) / Math.max(1, n - 3)) * (9.2 - 2 * bw - 0.8), -4.2, 0]);
      }
      spots.forEach(([x, z, side], i) => {
        const h = f.heights[i] * H, w = side ? bd * 0.75 : bw, d = side ? bw : bd * (f.layout === 'U' ? 0.55 : 1);
        B(w, h, d, i % 2 ? P.conc2 : P.conc, x, 0, z, body);
        for (let y = 0.6; y < h - 0.4; y += H) floor(body, { facade: f.facade === 'balcony' ? 'bands' : f.facade }, w + 0.4, d + 0.4, y, 1.9, rnd, x, z);
        top = Math.max(top, roof(body, w, d, h, i === 0 ? f.roof : 'flat', rnd, x, z));
      });
      B(2.4, 2.2, 2, P.conc2, 5, 0, 6, body); wall(body, LOT - 1, LOT - 1); tree(body, -5.5, 6); tree(body, -2.5, 6);
    }

    if (f.kind === 'arranha') {
      const p = f.podium, fh = f.storey, n = f.floors, W = f.w;
      B(p, 3, p, P.conc2, 0, 0, 0, body); B(p - 0.3, 2.2, p - 0.3, P.glass, 0, 0.4, 0, body);
      // Footprint of floor k: a list of [w, d, x, z, rotation, round].
      const twinTop = Math.round(n * 0.78);
      const plan = (k) => {
        const t = k / n;
        if (f.shape === 'slab') return [[W, W * 0.5, 0, 0, 0, false]];
        if (f.shape === 'round') return [[W * 0.95, W * 0.95, 0, 0, 0, true]];
        if (f.shape === 'twist') return [[W * 0.8, W * 0.8, 0, 0, k * 0.05, false]];
        if (f.shape === 'stepped') { const s = [0.35, 0.6, 0.82].filter((c) => t >= c).length; return [[W - s * 1.5, W - s * 1.5, 0, 0, 0, false]]; }
        if (f.shape === 'tapered') { const w = W * (1 - 0.45 * t); return [[w, w, 0, 0, 0, false]]; }
        if (f.shape === 'twin') { const w = W * 0.44, gap = W * 0.3 + 0.2; return k < twinTop ? [[w, w, -gap, 0, 0, false], [w, w, gap, 0, 0, false]] : [[w, w, -gap, 0, 0, false]]; }
        const s = f.setbacks && t > 0.55 ? (f.setbacks === 2 && t > 0.78 ? 2 : 1) : 0; const w = Math.max(3.5, W - s * 1.6);
        return [[w, w, 0, 0, 0, false]];
      };
      const box = (w, h, d, m, x, y, z, rot, round) => {
        if (round) { const c = new THREE.Mesh(UNIT_CYL, m); c.scale.set(w, h, w); c.position.set(x, y + h / 2, z); body.add(c); return c; }
        const o = B(w, h, d, m, x, y, z, body); o.rotation.y = rot; return o;
      };
      let y = 3, last = plan(0);
      const runs = []; // straight runs of identical footprint, for full-height mullions
      for (let k = 0; k < n; k++) {
        const fp = plan(k), key = JSON.stringify(fp);
        if (!runs.length || runs[runs.length - 1].key !== key) runs.push({ key, fp, y0: y, y1: y }); 
        for (const [w, d, x, z, rot, round] of fp) {
          const glass = rnd() > 0.42 ? P.lit : P.glass;
          if (f.rhythm === 'punched') {
            box(w, fh, d, P.conc, x, y, z, rot, round);
            box(w * (round ? 1.02 : 0.78), fh * 0.42, d * (round ? 1.02 : 1) + 0.06, glass, x, y + fh * 0.32, z, rot, round);
          } else {
            box(w, 0.4, d, P.conc, x, y, z, rot, round);
            box(w - (f.rhythm === 'grid' ? 0.1 : 0.3), fh - 0.4, d - (f.rhythm === 'grid' ? 0.1 : 0.3), glass, x, y + 0.4, z, rot, round);
          }
        }
        y += fh; runs[runs.length - 1].y1 = y; last = fp;
      }
      // Grid facades: one full-height mullion per bay for each straight run (cheap, and reads as a curtain wall).
      if (f.rhythm === 'grid' || f.facade === 'brise') for (const r of runs) for (const [w, d, x, z, rot, round] of r.fp) {
        if (rot) continue;
        const h = r.y1 - r.y0, m = f.rhythm === 'grid' ? mat.frame : P.conc, t = f.rhythm === 'grid' ? 0.08 : 0.16;
        if (round) { for (let i = 0; i < 16; i++) { const a = (i / 16) * Math.PI * 2; B(t, h, t, m, x + Math.cos(a) * (w / 2 + 0.02), r.y0, z + Math.sin(a) * (w / 2 + 0.02), body); } continue; }
        const nx = Math.max(3, Math.round(w / 1.3)), nz = Math.max(2, Math.round(d / 1.3));
        for (let i = 0; i <= nx; i++) for (const s of [-1, 1]) B(t, h, 0.3, m, x - w / 2 + (i * w) / nx, r.y0, z + s * (d / 2 + 0.05), body);
        for (let i = 1; i < nz; i++) for (const s of [-1, 1]) B(0.3, h, t, m, x + s * (w / 2 + 0.05), r.y0, z - d / 2 + (i * d) / nz, body);
      }
      if (f.shape === 'twin') { const [[w, , x1], [, , x2]] = plan(0); B(x2 - x1 - w, 1.6, 2, P.conc2, 0, 3 + Math.round(twinTop * 0.6) * fh, 0, body); }
      // Crown on the main (first) tower.
      const [cw, cd, cx, cz, crot, cround] = last[0];
      const crown = crot && f.crown === 'crown' ? 'antenna' : f.crown; // a frame crown can't follow a twisted top
      top = y; box(cw * 0.75, 1.2, cd * 0.75, P.conc2, cx, top, cz, crot, cround); top += 1.2;
      const beacon = () => { const a = new THREE.Mesh(new THREE.SphereGeometry(0.3, 8, 6), mat.beacon); a.position.set(cx, top + 0.3, cz); body.add(a); };
      if (crown === 'antenna') { B(0.15, 5, 0.15, mat.frame, cx, top, cz, body); top += 5; beacon(); }
      if (crown === 'spire') { const c = new THREE.Mesh(new THREE.ConeGeometry(Math.min(cw, cd) * 0.32, 6, cround ? 12 : 4), P.conc2); c.position.set(cx, top + 3, cz); c.rotation.y = Math.PI / 4 + crot; body.add(c); top += 6; beacon(); }
      if (crown === 'crown') { if (cround) { const ring = new THREE.Mesh(new THREE.CylinderGeometry(cw / 2, cw / 2, 2.4, 18, 1, true), mat.frame); ring.position.set(cx, top + 1.2, cz); body.add(ring); } else for (const [a, b2] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const o = B(a ? 0.3 : cw, 2.4, b2 ? 0.3 : cd, mat.frame, cx + a * (cw / 2 - 0.15), top, cz + b2 * (cd / 2 - 0.15), body); o.rotation.y = crot; } top += 2.4; }
      if (crown === 'helipad') { const h = new THREE.Mesh(new THREE.CylinderGeometry(Math.min(cw, cd) * 0.42, Math.min(cw, cd) * 0.42, 0.2, 16), mat.frame); h.position.set(cx, top + 0.1, cz); body.add(h); B(0.3, 0.05, Math.min(cw, cd) * 0.35, mat.beacon, cx, top + 0.2, cz, body); top += 0.4; }
      tree(body, -7, 7); tree(body, 7, 7);
    }

    body.rotation.y = f.turn * Math.PI / 2;
    return { top, ...bake(g, lotPos(b.lot)) };
  }

  // The plain volume of a building, shown until its details are ready.
  function massing(f) {
    if (f.kind === 'casa') return { w: f.w, d: f.d, h: f.floors * 3 + 0.4, x: -1, z: -1 };
    if (f.kind === 'sobrado') return { w: f.w + 0.6, d: f.d + 0.4, h: f.floors * 3 + 0.4, x: 0, z: 0.5 - f.cantilever / 2 };
    if (f.kind === 'predio') return { w: f.w, d: f.d, h: 3 + f.floors * 3, x: 0, z: 0 };
    if (f.kind === 'condominio') return { w: 12, d: (f.depth || 8.5) * 0.8, h: (f.heights.reduce((a, h) => a + h, 0) / f.blocks) * 3, x: 0, z: -1 };
    const slim = f.shape === 'twist' ? 0.8 : f.shape === 'tapered' ? 0.78 : 1;
    return { w: f.w * slim, d: f.w * (f.shape === 'slab' ? 0.5 : f.shape === 'twin' ? 0.44 : slim), h: 3 + f.floors * f.storey, x: 0, z: 0 };
  }

  // Turn scaffolding into vertices in world coordinates: one part per shared material, and the
  // box around them all. Colours are 16-bit because the dark tones need it.
  const _n = new THREE.Vector3(), _nm = new THREE.Matrix3();
  function bake(g, at) {
    g.updateMatrixWorld(true);
    const groups = new Map(), parts = new Map(), box = new THREE.Box3();
    g.traverse((o) => { if (o.isMesh) { if (o.geometry.index) o.geometry = o.geometry.toNonIndexed(); const l = groups.get(o.material.m); if (l) l.push(o); else groups.set(o.material.m, [o]); } });
    for (const [m, list] of groups) {
      const count = list.reduce((a, o) => a + o.geometry.attributes.position.count, 0);
      const part = { position: new Float32Array(count * 3), normal: new Int8Array(count * 4) };
      if (m.vertexColors) part.color = new Uint16Array(count * 4);
      if (m.map) part.uv = new Float32Array(count * 2);
      let i = 0;
      for (const o of list) {
        const src = o.geometry.attributes, p = src.position.array, n = src.normal.array, e = o.matrixWorld.elements, c = o.material.c;
        _nm.getNormalMatrix(o.matrixWorld);
        if (part.uv) part.uv.set(src.uv.array, i * 2);
        for (let k = 0; k < src.position.count; k++, i++) {
          const x = p[k * 3], y = p[k * 3 + 1], z = p[k * 3 + 2];
          part.position[i * 3] = e[0] * x + e[4] * y + e[8] * z + e[12] + at.x;
          part.position[i * 3 + 1] = e[1] * x + e[5] * y + e[9] * z + e[13] + at.y;
          part.position[i * 3 + 2] = e[2] * x + e[6] * y + e[10] * z + e[14] + at.z;
          _n.set(n[k * 3], n[k * 3 + 1], n[k * 3 + 2]).applyMatrix3(_nm).normalize();
          part.normal[i * 4] = Math.round(_n.x * 127); part.normal[i * 4 + 1] = Math.round(_n.y * 127); part.normal[i * 4 + 2] = Math.round(_n.z * 127);
          if (c) { part.color[i * 4] = Math.round(c.r * 65535); part.color[i * 4 + 1] = Math.round(c.g * 65535); part.color[i * 4 + 2] = Math.round(c.b * 65535); part.color[i * 4 + 3] = 65535; }
        }
      }
      for (let k = 0; k < part.position.length; k += 3) box.expandByPoint(_n.set(part.position[k], part.position[k + 1], part.position[k + 2]));
      parts.set(m, part);
    }
    return { parts, box };
  }

  // One mesh per material out of many buildings' parts. Each building's arrays become views
  // into the merged ones, so the city is kept in memory once.
  const SIZES = { position: 3, normal: 4, color: 4, uv: 2 };
  function assemble(buildings, into) {
    const groups = new Map();
    for (const b of buildings) for (const [m, part] of b.parts) { const l = groups.get(m); if (l) l.push(part); else groups.set(m, [part]); }
    for (const [m, list] of groups) {
      const geo = new THREE.BufferGeometry();
      for (const k of Object.keys(list[0])) {
        const all = new list[0][k].constructor(list.reduce((a, p) => a + p[k].length, 0)); let i = 0;
        for (const p of list) { all.set(p[k], i); p[k] = all.subarray(i, i += p[k].length); }
        geo.setAttribute(k, new THREE.BufferAttribute(all, SIZES[k], k === 'normal' || k === 'color'));
      }
      const mesh = new THREE.Mesh(geo, m); mesh.castShadow = mesh.receiveShadow = !m.map; mesh.matrixAutoUpdate = false; into.add(mesh);
    }
  }
  const empty = (g) => { g.children.forEach((o) => o.geometry.dispose()); g.clear(); };

  // ---------- grid ----------
  // Nothing moves on its own, so a frame is drawn only when something changed.
  let redraw = true, labelsDue = true, labelsAt = 0;
  const changed = () => { redraw = true; r.shadowMap.needsUpdate = true; labelsDue = true; };
  const world = new THREE.Group(); sc.add(world);
  const streets = new THREE.Group(); world.add(streets);
  const gr = new THREE.Mesh(new THREE.PlaneGeometry(4000, 4000), shared.ground); gr.rotation.x = -Math.PI / 2; gr.receiveShadow = true; world.add(gr);
  // Lots fill a square spiral from the centre; streets run between every lot.
  const lotPos = (i) => { const [x, z] = spiral(i); return new THREE.Vector3(x * PITCH, 0, z * PITCH); };
  let ring = -1;
  const bounds = new THREE.Vector2(100, 100);
  function layout(n) {
    const want = Math.max(1, ringOf(Math.max(0, n - 1)));
    if (want === ring) return; ring = want;
    empty(streets);
    const roads = new THREE.Group(), trees = new THREE.Group(), road = paint(shared.street);
    const half = (ring + 0.5) * PITCH, len = 2 * half + 40;
    const plane = (w, h, x, z, y) => { const s = new THREE.Mesh(new THREE.PlaneGeometry(w, h), road); s.rotation.x = -Math.PI / 2; s.position.set(x, y, z); roads.add(s); };
    for (let i = -ring; i <= ring + 1; i++) { const c = (i - 0.5) * PITCH; plane(PITCH - LOT, len, c, 0, 0.02); plane(len, PITCH - LOT, 0, c, 0.025); }
    for (let k = 0; k < (2 * ring + 1) * 10; k++) { const rr = RAND('t' + k), along = (rr() * 2 - 1) * half, line = (Math.floor(rr() * (2 * ring + 2)) - ring - 0.5) * PITCH + (rr() > 0.5 ? 2.2 : -2.2); if (rr() > 0.5) tree(trees, line, along, 0.8); else tree(trees, along, line, 0.8); }
    const o = new THREE.Vector3(); assemble([bake(roads, o), bake(trees, o)], streets);
    bounds.set(half + 20, half + 20);
  }

  // ---------- labels ----------
  const mkLabel = (text, cls) => { const d = document.createElement('button'); d.type = 'button'; d.className = 'lb ' + (cls || ''); d.textContent = text; labelsEl.appendChild(d); return d; };

  const lots = new Map(); // name -> lot
  const freeLots = [], freeGeo = new THREE.PlaneGeometry(LOT, LOT);
  let maxLot = -1;
  function refreshFree() {
    freeLots.forEach((f) => { world.remove(f.mesh); f.lab.remove(); }); freeLots.length = 0;
    let next = maxLot + 1;
    for (let k = 0; k < FREE_LOTS; k++, next++) {
      const p = lotPos(next), m = new THREE.Mesh(freeGeo, shared.free);
      m.rotation.x = -Math.PI / 2; m.position.set(p.x, 0.05, p.z); world.add(m);
      const lab = mkLabel('+ free lot', 'free'); lab.tabIndex = -1; lab.onclick = () => onSelect(null, 'free');
      freeLots.push({ mesh: m, lab, p, top: 0.5 });
    }
    layout(next); changed();
  }

  // Buildings live in chunks of CHUNK x CHUNK lots. Near the camera a chunk is a few meshes
  // with all the details. While those are being made it is a stand-in: a plain box per
  // building, in two draw calls, so no street is ever empty. Beyond the fog it is nothing,
  // so memory depends on what can be seen and not on the size of the city.
  const chunks = new Map(), queue = new Set(), growing = new Set();
  function register(b) {
    const p = lotPos(b.lot), cx = Math.round(p.x / PITCH / CHUNK), cz = Math.round(p.z / PITCH / CHUNK), key = cx + ',' + cz;
    if (!chunks.has(key)) { const g = new THREE.Group(), stand = new THREE.Group(); world.add(g, stand); chunks.set(key, { g, stand, lots: [], stale: true, x: cx * CHUNK * PITCH, z: cz * CHUNK * PITCH }); }
    const l = { ...b, p, chunk: chunks.get(key), scale: 1, grow: null, placed: false, parts: null, box: null, top: 4 };
    lots.set(b.name, l); maxLot = Math.max(maxLot, b.lot); return l;
  }
  const raise = (l) => { if (!l.parts) Object.assign(l, build(l)); return l; };
  // stale: the chunk's meshes don't show all of its buildings
  function join(l) { l.chunk.lots.push(l); l.chunk.stale = true; clearStand(l.chunk); streamDue = true; }

  const clearStand = (c) => { c.stand.children.forEach((o) => { o.dispose(); }); c.stand.clear(); };
  const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _s = new THREE.Vector3(), _p = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0), _tone = new THREE.Color();
  function standIn(c) {
    const list = c.lots.filter((l) => !l.placed); if (!list.length) return;
    const [slabs, bodies] = [shared.walk, shared.stand].map((m) => { const o = new THREE.InstancedMesh(UNIT_BOX, m, list.length); o.castShadow = o.receiveShadow = true; c.stand.add(o); return o; });
    list.forEach((l, i) => {
      const f = form(l), v = massing(f), pal = paletteFor(f);
      slabs.setMatrixAt(i, _m.compose(_p.set(l.p.x, 0.1, l.p.z), _q.identity(), _s.set(LOT, 0.2, LOT)));
      _q.setFromAxisAngle(UP, f.turn * Math.PI / 2); _p.set(v.x, v.h / 2, v.z).applyQuaternion(_q).add(l.p);
      bodies.setMatrixAt(i, _m.compose(_p, _q, _s.set(v.w, v.h, v.d)));
      bodies.setColorAt(i, _tone.copy(pal.conc.c).lerp(pal.glass.c, 0.45));
      if (!l.box) { l.top = v.h; l.box = new THREE.Box3().setFromCenterAndSize(_p, f.turn % 2 ? _s.set(v.d, v.h, v.w) : _s); }
    });
    changed();
  }
  function drop(c) { empty(c.g); c.stale = true; for (const l of c.lots) { l.parts = null; l.placed = false; } changed(); }

  // Decide what each chunk should be, from where the camera is and where it is flying to.
  let streamDue = true;
  function stream() {
    streamDue = false;
    const eyes = fly ? [cam.position, fly.to] : [cam.position];
    for (const c of chunks.values()) {
      const d = Math.min(...eyes.map((e) => Math.hypot(Math.max(0, Math.abs(e.x - c.x) - CHUNK * PITCH / 2), Math.max(0, Math.abs(e.z - c.z) - CHUNK * PITCH / 2))));
      if (d > DETAIL_OUT && (c.g.children.length || queue.has(c))) { queue.delete(c); drop(c); }
      if (c.stale && d < DETAIL_IN) queue.add(c);
      if (d > STAND_OUT) clearStand(c); else if (c.stale && d < STAND_IN && !c.stand.children.length) standIn(c);
    }
  }
  // Give queued chunks their details a little per frame, starting where the camera is looking
  // (or flying to), so a big city never freezes the page.
  function work() {
    const end = performance.now() + BUILD_MS, at = fly ? fly.to : target, far = (c) => (c.x - at.x) ** 2 + (c.z - at.z) ** 2;
    while (queue.size) {
      const c = [...queue].reduce((a, b) => (far(b) < far(a) ? b : a));
      for (const l of c.lots) { if (l.parts) continue; if (performance.now() > end) return; raise(l); }
      empty(c.g); assemble(c.lots, c.g); clearStand(c); c.stale = false; queue.delete(c);
      c.lots.forEach((l) => { l.placed = true; if (l.solo) { empty(l.solo); world.remove(l.solo); l.solo = null; } });
      changed();
      if (performance.now() > end) return;
    }
  }

  function add(b) {
    if (lots.has(b.name)) return;
    const l = register(b);
    if (still || growing.size >= GROW_MAX) join(l);
    else { raise(l); l.grow = 0; l.scale = 0.01; l.placed = true; l.solo = new THREE.Group(); l.solo.scale.y = l.scale; assemble([l], l.solo); world.add(l.solo); growing.add(l); }
    refreshFree();
  }
  let framed = false;
  function setRepos(list) {
    const fresh = list.filter((b) => !lots.has(b.name)); fresh.forEach((b) => join(register(b)));
    if (fresh.length || !freeLots.length) refreshFree();
    if (!framed && lots.size) { framed = true; const r = ringOf(maxLot + FREE_LOTS); target.set(0, 0, 0); dist = distGoal = Math.min(MAX_D - 20, 80 + r * 45); } }

  // ---------- camera ----------
  const target = new THREE.Vector3(0, 0, 0); let yaw = -0.75, pitch = 0.72, dist = 130, distGoal = 130, fly = null;
  const MIN_D = 14, MAX_D = 320;
  const camUpdate = () => { const cp = Math.cos(pitch); cam.position.set(target.x + dist * cp * Math.sin(yaw), target.y + dist * Math.sin(pitch), target.z + dist * cp * Math.cos(yaw)); cam.lookAt(target); };
  const pan = (a, b) => { const f = new THREE.Vector3(-Math.sin(yaw), 0, -Math.cos(yaw)), rg = new THREE.Vector3(Math.cos(yaw), 0, -Math.sin(yaw)); target.addScaledVector(rg, a).addScaledVector(f, -b); target.x = Math.max(-bounds.x, Math.min(bounds.x, target.x)); target.z = Math.max(-bounds.y, Math.min(bounds.y, target.z)); };
  let drag = null;
  cv.addEventListener('pointerdown', (e) => { drag = { x: e.clientX, y: e.clientY, b: e.button, moved: 0, shift: e.shiftKey }; cv.setPointerCapture(e.pointerId); });
  cv.addEventListener('pointermove', (e) => { if (!drag) return; const dx = e.clientX - drag.x, dy = e.clientY - drag.y; drag.moved += Math.abs(dx) + Math.abs(dy); drag.x = e.clientX; drag.y = e.clientY; fly = null; if (drag.b === 2 || drag.shift) pan(-dx * dist / 700, -dy * dist / 700); else { yaw -= dx * 0.005; pitch = Math.min(1.35, Math.max(0.18, pitch + dy * 0.004)); } });
  cv.addEventListener('pointerup', (e) => { if (drag && drag.moved < 6) pick(e); drag = null; });
  cv.addEventListener('contextmenu', (e) => e.preventDefault());
  // Smooth zoom: the wheel (or trackpad pinch, which arrives as ctrl+wheel) moves a goal and
  // the camera eases toward it every frame. Delta is scaled, not just its sign, so trackpads glide.
  cv.addEventListener('wheel', (e) => {
    e.preventDefault();
    if (fly) { distGoal = dist; fly = null; }
    const px = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaMode === 2 ? e.deltaY * 400 : e.deltaY;
    const k = Math.max(-0.5, Math.min(0.5, px * (e.ctrlKey ? 0.01 : 0.0015)));
    distGoal = Math.min(MAX_D, Math.max(MIN_D, distGoal * Math.exp(k)));
  }, { passive: false });
  const keys = {};
  const kd = (e) => { if (/INPUT|TEXTAREA/.test(e.target.tagName)) return; keys[e.key.toLowerCase()] = 1; };
  const ku = (e) => { keys[e.key.toLowerCase()] = 0; };
  addEventListener('keydown', kd); addEventListener('keyup', ku);
  const ray = new THREE.Raycaster(), mv = new THREE.Vector2();
  // Box first, then the triangles of the buildings whose box was hit, nearest box first.
  const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3(), _hit = new THREE.Vector3();
  function pick(e) {
    const rc = cv.getBoundingClientRect(); mv.set((e.clientX - rc.left) / rc.width * 2 - 1, -(e.clientY - rc.top) / rc.height * 2 + 1); ray.setFromCamera(mv, cam);
    const o = ray.ray.origin, boxes = [];
    for (const l of lots.values()) if (l.box && ray.ray.intersectBox(l.box, _hit)) boxes.push([l.box.containsPoint(o) ? 0 : _hit.distanceTo(o), l]);
    boxes.sort((a, b) => a[0] - b[0]);
    let best = FOG_FAR, name = null;
    for (const [d, l] of boxes) {
      if (d > best) break;
      if (!l.parts) { best = d; name = l.name; continue; } // still a stand-in: its box is all there is
      for (const { position: q } of l.parts.values()) for (let i = 0; i < q.length; i += 9) {
        if (!ray.ray.intersectTriangle(_a.fromArray(q, i), _b.fromArray(q, i + 3), _c.fromArray(q, i + 6), true, _hit)) continue;
        const t = _hit.distanceTo(o); if (t < best) { best = t; name = l.name; }
      }
    }
    select(name, true);
  }
  function flyTo(L) { const d = Math.max(52, L.top * 2.6), to = new THREE.Vector3(L.p.x, Math.min(L.top * 0.45, 14), L.p.z); if (innerWidth > 720) to.addScaledVector(new THREE.Vector3(Math.cos(yaw), 0, -Math.sin(yaw)), d * 0.22); if (still) { target.copy(to); dist = distGoal = d; return; } fly = { from: target.clone(), to, d0: dist, d1: d, t: 0 }; }
  let sel = null;
  function select(name, doFly) { sel = name && lots.get(name) || null; if (sel) { raise(sel); if (doFly) flyTo(sel); } changed(); onSelect(sel ? sel.name : null); }

  function setNight(night) {
    const bg = night ? '#101214' : '#e7e4de'; sc.background = new THREE.Color(bg); sc.fog = new THREE.Fog(bg, FOG_NEAR, FOG_FAR);
    hemi.intensity = night ? 0.5 : 1.9; sun.intensity = night ? 0.35 : 2.2; sun.color.set(night ? '#8fa3b5' : '#fff4e6');
    shared.lit.emissiveIntensity = night ? 1.3 : 0;
    shared.wall.color.setScalar(night ? 0.55 : 1); shared.wall2.color.setScalar(night ? 0.5 : 1); shared.stand.color.setScalar(night ? 0.55 : 1);
    shared.ground.color.set(night ? '#2a2d30' : '#b9b4aa'); shared.street.color.set(night ? '#1d2023' : '#7a756c'); shared.walk.color.set(night ? '#383b3e' : '#cfcac1');
    redraw = true;
  }
  setNight(false);

  // ---------- loop ----------
  let W = 1, Hh = 1;
  const resize = () => { const w = W = container.clientWidth, h = Hh = container.clientHeight; redraw = labelsDue = true; r.setSize(w, h, false); cam.aspect = w / h; cam.updateProjectionMatrix(); };
  const ro = new ResizeObserver(resize); ro.observe(container); resize();
  const v = new THREE.Vector3(); let last = performance.now(), raf = 0, view = '', shadowAt = '';
  const project = (l) => { v.set(l.p.x, l.top * (l.scale ?? 1) + 2.2, l.p.z).project(cam); return v.z < 1 && Math.abs(v.x) < 1.1 && Math.abs(v.y) < 1.1; };
  const place = (lab, l) => {
    const d = cam.position.distanceTo(l.p), vis = project(l) && d < LABEL_DIST; lab.style.display = vis ? '' : 'none';
    if (vis) { lab.style.transform = `translate(${(v.x + 1) / 2 * W}px,${(1 - v.y) / 2 * Hh}px) translate(-50%,-100%)`; lab.style.opacity = String(Math.max(0.2, Math.min(1, (LABEL_DIST - d) / 90))); }
  };
  // The nearest buildings in view get a label. A building keeps its button while it stays
  // chosen; the buttons of those that leave are reused.
  const labels = new Map(), spare = [];
  function chooseLabels() {
    const near = [];
    for (const l of lots.values()) { if (!l.box) continue; const d = cam.position.distanceToSquared(l.p); if (d < LABEL_DIST * LABEL_DIST && project(l)) near.push([l === sel ? -1 : d, l]); }
    near.sort((a, b) => a[0] - b[0]); near.length = Math.min(near.length, LABEL_MAX);
    const keep = new Set(near.map((n) => n[1]));
    for (const [l, lab] of labels) if (!keep.has(l)) { labels.delete(l); lab.style.display = 'none'; lab.classList.remove('sel'); spare.push(lab); }
    let z = keep.size; // where labels overlap, the nearest is on top
    for (const l of keep) {
      let lab = labels.get(l);
      if (!lab) { lab = spare.pop() || mkLabel(''); lab.textContent = l.displayName || l.name; lab.onclick = () => select(l.name, true); labels.set(l, lab); }
      lab.classList.toggle('sel', l === sel); lab.style.zIndex = String(z--);
    }
  }
  function loop(now) {
    const dt = Math.min(0.05, (now - last) / 1000); last = now;
    const sp = dist * 0.9 * dt;
    if (keys['+'] || keys['=']) distGoal = Math.max(MIN_D, distGoal * Math.exp(-dt * 1.5)); if (keys['-']) distGoal = Math.min(MAX_D, distGoal * Math.exp(dt * 1.5));
    if (keys.w || keys.arrowup) pan(0, -sp); if (keys.s || keys.arrowdown) pan(0, sp); if (keys.a) pan(-sp, 0); if (keys.d) pan(sp, 0);
    if (keys.arrowleft || keys.q) yaw += dt * 1.2; if (keys.arrowright || keys.e) yaw -= dt * 1.2;
    if (fly) { fly.t = Math.min(1, fly.t + dt * 1.1); const k = 1 - Math.pow(1 - fly.t, 3); target.lerpVectors(fly.from, fly.to, k); dist = fly.d0 + (fly.d1 - fly.d0) * k; if (fly.t >= 1) { distGoal = dist; fly = null; } }
    else if (Math.abs(distGoal - dist) > 0.01) dist += (distGoal - dist) * (still ? 1 : 1 - Math.exp(-dt * 9));
    for (const l of growing) {
      l.grow = Math.min(1, l.grow + dt * 0.45); l.scale = l.solo.scale.y = Math.max(0.01, 1 - Math.pow(1 - l.grow, 3)); redraw = r.shadowMap.needsUpdate = true;
      if (l.grow >= 1) { growing.delete(l); join(l); } // its own meshes go when the chunk is rebuilt
    }
    const seen = [target.x, target.y, target.z, yaw, pitch, dist].join();
    if (seen !== view) { view = seen; redraw = labelsDue = streamDue = true; camUpdate(); cam.updateMatrixWorld(); }
    if (streamDue) stream();
    if (queue.size) work();
    if (redraw) {
      sun.position.set(target.x - 50, 200, target.z + 40); sun.target.position.copy(target);
      const at = target.toArray().join(); if (at !== shadowAt) { shadowAt = at; r.shadowMap.needsUpdate = true; }
    }
    // While the camera moves, choose labels a few times a second and once more when it stops.
    const choose = labelsDue && (!redraw || now - labelsAt > 150);
    if (choose) { chooseLabels(); labelsAt = now; labelsDue = false; }
    if (choose || redraw) labels.forEach((lab, l) => place(lab, l));
    if (redraw) { freeLots.forEach((f) => place(f.lab, f)); r.render(sc, cam); redraw = false; }
    raf = requestAnimationFrame(loop);
  }
  raf = requestAnimationFrame(loop);

  return {
    setRepos, add: (b) => add(b, true), select, setNight,
    dispose() { cancelAnimationFrame(raf); ro.disconnect(); removeEventListener('keydown', kd); removeEventListener('keyup', ku); r.dispose(); cv.remove(); labelsEl.innerHTML = ''; },
  };
}
