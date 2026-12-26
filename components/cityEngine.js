// Three.js city. Each repo is a Concreto building on a lot of a growing city plan.
import * as THREE from 'three';
import { LOT, lotAt, piecesFor, piecesUpTo } from '../lib/layout.mjs';
import { form } from '../lib/form.mjs';
import { modelPlan, ownerOf } from '../lib/villa.mjs';

const FREE_LOTS = 3;
const CHUNK = 120; // side of a chunk in metres (about 25 lots), the unit the GPU draws and culls
const PIECES = 16; // blocks, parks and plazas laid out at a time as the city grows
const FOG_NEAR = 180, FOG_FAR = 520;
const LABEL_MAX = 6, FREE_MAX = 3, LABEL_DIST = 260; // a few landmarks named at once, and how far they reach (tall buildings, further)
const APART = [90, 60]; // pixels of clear space around a label
const PIN = 16; // pixels between a label and the point of the building it names
const BUILD_MS = 5; // time per frame spent raising buildings
// Distance from the camera to a chunk. Details are kept as far as the fog lets them be seen
// and dropped a little further out, so going back and forth doesn't rebuild the same streets.
// Stand-ins reach further: at the corners of a wide view the fog starts later.
// Zoomed far out (the world view) the fog moves back with the camera: everything is still there,
// as stand-ins, and only what is near enough gets its details.
const DETAIL_IN = FOG_FAR, DETAIL_OUT = FOG_FAR + 100, STAND_IN = 1.35, STAND_OUT = 1.5; // stand-ins: times the fog's reach
const GROW_MAX = 24; // more newcomers than this at once appear without the animation

const RAND = (s) => { let h = 0; for (const ch of s) h = (h * 31 + ch.charCodeAt(0)) | 0; return () => (((h = (h * 1103515245 + 12345) | 0) >>> 16) & 32767) / 32767; };

export function createCity(container, labelsEl, { onSelect, avoid = () => [], onZoom = () => {} }) {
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
    walk: M('#cfcac1'),
    // Stand-ins take their colour from the instance, and light their floors at night like the lit glass.
    stand: M('#ffffff', { emissive: new THREE.Color('#e9a54b'), emissiveIntensity: 0 }),
    free: new THREE.MeshBasicMaterial({ color: '#858076', transparent: true, opacity: 0.22 }),
  };
  // Which floors of a stand-in are lit: bands of glass, 3 m apart, on or off as in the detailed
  // buildings. Further away floors get thinner than a pixel, so they light up in groups of 2, 4, 8...
  // and towers keep their pattern instead of flickering or turning into a plain block of light.
  shared.stand.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>
      varying vec2 vFloor; // height in metres, and side (1) or roof (0)
      flat varying float vOwn; // a number of the building's own`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
      #ifdef USE_INSTANCING
        vFloor = vec2((position.y + 0.5) * length(instanceMatrix[1].xyz), 1.0 - abs(normal.y));
        vOwn = floor(fract(dot(instanceMatrix[3].xz, vec2(0.1031, 0.0973))) * 1024.0);
      #else
        vFloor = vec2(0.0); vOwn = 0.0;
      #endif`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
      varying vec2 vFloor;
      flat varying float vOwn;
      float litFloors(float at, float blur, float own) {
        float y = fract(at), on = step(0.4 + 0.35 * fract(own * 0.37), fract(sin(floor(at) * 12.9898 + own * 0.7233) * 43758.5453));
        return on * smoothstep(0.2 - blur, 0.2 + blur, y) * (1.0 - smoothstep(0.9 - blur, 0.9 + blur, y));
      }`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
      {
        float at = vFloor.x / 3.0, blur = fwidth(at);
        float level = max(0.0, log2(max(blur, 1e-4) / 0.2)), k = exp2(floor(level));
        float lit = mix(litFloors(at / k, blur / k, vOwn), litFloors(at / k / 2.0, blur / k / 2.0, vOwn), fract(level));
        totalEmissiveRadiance *= vFloor.y * lit;
      }`);
  };
  // Flat ground layers. Each is pushed a little behind the one it lies under, so they never
  // flicker from afar and never cover a building.
  const flat = (day, night, depth) => ({ m: M(day, { polygonOffset: true, polygonOffsetFactor: depth, polygonOffsetUnits: depth * 4 }), day, night });
  const ground = {
    base: flat('#b9b4aa', '#2a2d30', 5), road: flat('#7a756c', '#1d2023', 4),
    pad: flat('#b9b4aa', '#2a2d30', 3), green: flat('#8d9a80', '#272e26', 3),
    lot: flat('#b9b4aa', '#2a2d30', 2), circle: flat('#7a756c', '#1d2023', 2), plaza: flat('#8d9a80', '#272e26', 1),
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
  let villa = null; // owners (lower case) of your villa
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

    const { x, z, angle } = spot(b); g.rotation.y = angle;
    return { top, ...bake(g, new THREE.Vector3(x, 0, z)) };
  }

  // Where a building stands: its lot, or its spot in the villa's model.
  const spot = (b) => b.place || lotAt(b.lot);

  // The plain volume of a building, shown until its details are ready.
  function massing(f) {
    if (f.kind === 'casa') return { w: f.w, d: f.d, h: f.floors * 3 + 0.4, x: -1, z: -1 };
    if (f.kind === 'sobrado') return { w: f.w + 0.6, d: f.d + 0.4, h: f.floors * 3 + 0.4, x: 0, z: 0.5 - f.cantilever / 2 };
    if (f.kind === 'predio') return { w: f.w, d: f.d, h: 3 + f.floors * 3, x: 0, z: 0 };
    if (f.kind === 'condominio') return { w: 12, d: (f.depth || 8.5) * 0.8, h: (f.heights.reduce((a, h) => a + h, 0) / f.blocks) * 3, x: 0, z: -1 };
    const slim = f.shape === 'twist' ? 0.8 : f.shape === 'tapered' ? 0.78 : 1;
    return { w: f.w * slim, d: f.w * (f.shape === 'slab' ? 0.5 : f.shape === 'twin' ? 0.44 : slim), h: 3 + f.floors * f.storey, x: 0, z: 0 };
  }

  // The same volume where it stands: what hides other buildings from view, and what gets tinted.
  function volume(l) {
    if (l.vol) return l.vol;
    const f = form(l), { x, z, w, d, h } = massing(f), { angle } = spot(l), c = Math.cos(angle), s = Math.sin(angle);
    const at = (x) => ({ x: l.p.x + x * c + z * s, z: l.p.z - x * s + z * c });
    l.pin = at(f.kind === 'arranha' && f.shape === 'twin' ? -f.w * 0.3 - 0.2 : x); // labels point at the taller twin, not at the gap
    return (l.vol = { ...at(x), w, d, h, angle, c, s });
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
  const gr = new THREE.Mesh(new THREE.PlaneGeometry(12000, 12000), ground.base.m); gr.rotation.x = -Math.PI / 2; gr.receiveShadow = true; world.add(gr);
  const lotPos = (i) => { const { x, z } = lotAt(i); return new THREE.Vector3(x, 0, z); };
  // Streets are what is left between the blocks: asphalt goes under everything, then the
  // blocks, the parks and the plazas on top.
  let laid = 0;
  const bounds = new THREE.Vector2(100, 100);
  function layout(n) {
    const want = Math.ceil((piecesFor(Math.max(0, n - 1)) + 3) / PIECES) * PIECES;
    if (want <= laid) return; laid = want;
    empty(streets);
    const tris = new Map(Object.values(ground).map((l) => [l, []])), groves = new Map();
    const fill = (layer, poly) => {
      const [a, b, c] = poly, up = (b.z - a.z) * (c.x - a.x) - (b.x - a.x) * (c.z - a.z) > 0, out = tris.get(layer);
      for (let i = 1; i < poly.length - 1; i++) for (const p of up ? [a, poly[i], poly[i + 1]] : [a, poly[i + 1], poly[i]]) out.push(p.x, 0.02, p.z);
    };
    const disc = (p, rad) => Array.from({ length: 40 }, (_, i) => ({ x: p.x + Math.sin(i * Math.PI / 20) * rad, z: p.z + Math.cos(i * Math.PI / 20) * rad }));
    const square = ({ x, z, angle }) => { const c = Math.cos(angle) * LOT / 2, q = Math.sin(angle) * LOT / 2; return [{ x: x + c + q, z: z + c - q }, { x: x + c - q, z: z - q - c }, { x: x - c - q, z: z + q - c }, { x: x - c + q, z: z + q + c }]; };
    let reach = 0;
    for (const p of piecesUpTo(laid)) {
      reach = Math.max(reach, Math.hypot(p.x, p.z));
      if (p.kind === 'plaza') { fill(ground.circle, disc(p, p.road)); fill(ground.plaza, disc(p, p.r)); }
      else { fill(ground.road, p.road); fill(p.green ? ground.green : ground.pad, p.pad); if (p.green) p.lots.forEach((l) => fill(ground.lot, square(l))); }
      if (!p.trees.length && !p.centre) continue;
      const key = Math.round(p.x / 240) + ',' + Math.round(p.z / 240); if (!groves.has(key)) groves.set(key, new THREE.Group());
      const g = groves.get(key); p.trees.forEach((t) => tree(g, t.x, t.z, t.s));
      if (p.centre) { const stone = paint(shared.solid, '#cac5bc'); B(9, 0.4, 9, stone, p.x, 0, p.z, g); B(5, 1, 5, stone, p.x, 0.4, p.z, g); B(1.6, 16, 1.6, stone, p.x, 1.4, p.z, g); }
    }
    for (const [layer, list] of tris) {
      if (!list.length) continue;
      const geo = new THREE.BufferGeometry(), up = new Int8Array(list.length); for (let i = 1; i < up.length; i += 3) up[i] = 127;
      geo.setAttribute('position', new THREE.Float32BufferAttribute(list, 3)); geo.setAttribute('normal', new THREE.BufferAttribute(up, 3, true));
      const mesh = new THREE.Mesh(geo, layer.m); mesh.receiveShadow = true; mesh.matrixAutoUpdate = false; streets.add(mesh);
    }
    const o = new THREE.Vector3(); for (const g of groves.values()) assemble([bake(g, o)], streets); // one mesh per area, so far trees are skipped
    bounds.set(reach + 60, reach + 60);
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
      m.rotation.set(-Math.PI / 2, 0, lotAt(next).angle); m.position.set(p.x, 0.05, p.z); world.add(m);
      const lab = mkLabel('+ free lot', 'free'); lab.tabIndex = -1; lab.style.display = 'none'; lab.onclick = () => onSelect(null, 'free');
      freeLots.push({ mesh: m, lab, p, top: 0.5 });
    }
    layout(next); changed();
  }

  // Buildings live in square chunks of the map, whatever the angle of their street. Near the camera a chunk is a few meshes
  // with all the details. While those are being made it is a stand-in: a plain box per
  // building, in two draw calls, so no street is ever empty. Beyond the fog it is nothing,
  // so memory depends on what can be seen and not on the size of the city.
  const chunks = new Map(), queue = new Set(), growing = new Set();
  function register(b) {
    const p = lotPos(b.lot), cx = Math.round(p.x / CHUNK), cz = Math.round(p.z / CHUNK), key = cx + ',' + cz;
    if (!chunks.has(key)) { const g = new THREE.Group(), stand = new THREE.Group(); world.add(g, stand); chunks.set(key, { g, stand, lots: [], stale: true, x: cx * CHUNK, z: cz * CHUNK }); }
    const l = { ...b, data: b, p, chunk: chunks.get(key), scale: 1, grow: null, placed: false, parts: null, box: null, top: 4 };
    lots.set(b.name, l); maxLot = Math.max(maxLot, b.lot); return l;
  }
  const raise = (l) => { if (!l.parts) Object.assign(l, build(l)); return l; };
  // stale: the chunk's meshes don't show all of its buildings
  function join(l) { l.chunk.lots.push(l); l.chunk.stale = true; clearStand(l.chunk); streamDue = true; }

  const clearStand = (c) => { c.stand.children.forEach((o) => { o.dispose(); }); c.stand.clear(); };
  const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _s = new THREE.Vector3(), _p = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0), _tone = new THREE.Color();
  const UNIT = new THREE.Box3(new THREE.Vector3(-0.5, -0.5, -0.5), new THREE.Vector3(0.5, 0.5, 0.5));
  function standIn(c) {
    const list = c.lots.filter((l) => !l.placed); if (!list.length) return;
    const [slabs, bodies] = [shared.walk, shared.stand].map((m) => { const o = new THREE.InstancedMesh(UNIT_BOX, m, list.length); o.castShadow = o.receiveShadow = true; c.stand.add(o); return o; });
    list.forEach((l, i) => {
      const f = form(l), v = massing(f), pal = paletteFor(f);
      slabs.setMatrixAt(i, _m.compose(_p.set(l.p.x, 0.1, l.p.z), _q.setFromAxisAngle(UP, lotAt(l.lot).angle), _s.set(LOT, 0.2, LOT)));
      _p.set(v.x, v.h / 2, v.z).applyQuaternion(_q).add(l.p);
      bodies.setMatrixAt(i, _m.compose(_p, _q, _s.set(v.w, v.h, v.d)));
      bodies.setColorAt(i, _tone.copy(pal.conc.c).lerp(pal.glass.c, 0.45));
      if (!l.box) { l.top = v.h; l.box = new THREE.Box3().copy(UNIT).applyMatrix4(_m); }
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
      const flat = Math.min(...eyes.map((e) => Math.hypot(Math.max(0, Math.abs(e.x - c.x) - CHUNK / 2), Math.max(0, Math.abs(e.z - c.z) - CHUNK / 2))));
      const d = Math.min(...eyes.map((e) => Math.hypot(Math.max(0, Math.abs(e.x - c.x) - CHUNK / 2), Math.max(0, Math.abs(e.z - c.z) - CHUNK / 2), e.y)));
      if (d > DETAIL_OUT && (c.g.children.length || queue.has(c))) { queue.delete(c); drop(c); }
      if (c.stale && d < DETAIL_IN) queue.add(c);
      if (flat > fogFar * STAND_OUT) clearStand(c); else if (c.stale && flat < fogFar * STAND_IN && !c.stand.children.length) standIn(c);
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
    if (villa && villa.has(ownerOf(b.name))) drawVilla();
  }
  let framed = false;
  function setRepos(list) {
    const fresh = list.filter((b) => !lots.has(b.name)); fresh.forEach((b) => join(register(b)));
    if (fresh.length || !freeLots.length) refreshFree();
    if (!framed && lots.size) { framed = true; target.set(0, 0, 0); dist = distGoal = Math.min(300, 80 + lotPos(maxLot).length() * 1.9); }
    if (villa) drawVilla(); }

  // ---------- camera ----------
  const target = new THREE.Vector3(0, 0, 0); let yaw = -0.75, pitch = 0.72, dist = 130, distGoal = 130, fly = null;
  const MIN_D = 14, MAX_D = 1100, NEAR_D = 320, WORLD_D = 420;
  let fogFar = FOG_FAR, far = false; // far: zoomed out to the world view
  const fogFor = (d) => Math.max(FOG_FAR, d * 1.6 + 180);
  const camUpdate = () => {
    const f = fogFor(dist); if (f !== fogFar) { fogFar = f; sc.fog.near = FOG_NEAR * f / FOG_FAR; sc.fog.far = f; cam.far = f + 5; cam.updateProjectionMatrix(); streamDue = true; }
    const nowFar = dist > WORLD_D; if (nowFar !== far) { far = nowFar; if (!model.on) { onZoom(far ? 'world' : 'near'); if (villa) drawVilla(); } }
    const cp = Math.cos(pitch); cam.position.set(target.x + dist * cp * Math.sin(yaw), target.y + dist * Math.sin(pitch), target.z + dist * cp * Math.cos(yaw)); cam.lookAt(target); };
  const pan = (a, b) => { const f = new THREE.Vector3(-Math.sin(yaw), 0, -Math.cos(yaw)), rg = new THREE.Vector3(Math.cos(yaw), 0, -Math.sin(yaw)); target.addScaledVector(rg, a).addScaledVector(f, -b); target.x = Math.max(-bounds.x, Math.min(bounds.x, target.x)); target.z = Math.max(-bounds.y, Math.min(bounds.y, target.z)); };
  const zoomTo = (d) => Math.min(MAX_D, Math.max(MIN_D, d));
  let clear = { top: 0, right: 0, bottom: 0, left: 0 }, focused = false, modelFramed = false; const shift = { x: 0, y: 0 };
  const land = () => { focused = modelFramed = false; if (fly) { distGoal = dist; fly = null; } }; // whoever takes the camera stops its flight where it is
  let drag = null, pointer = null; // pointer: where the mouse went since the last look under it
  // One finger turns, like the mouse. Two fingers hold the ground: spreading them zooms on what is
  // between them, moving them together moves the city. A label under a finger doesn't get in the way.
  const fingers = new Map(); let pinch = null;
  const grip = () => { const [a, b] = [...fingers.values()], rc = cv.getBoundingClientRect(); return { x: (a.x + b.x) / 2 - rc.left - rc.width / 2 - shift.x, y: (a.y + b.y) / 2 - rc.top - rc.height / 2 - shift.y, gap: Math.max(10, Math.hypot(a.x - b.x, a.y - b.y)) }; };
  const meters = () => 2 * dist * Math.tan(cam.fov * Math.PI / 360) / cv.clientHeight; // per pixel, around the target
  function pinchMove() {
    const g = grip(), m0 = meters(); dist = distGoal = zoomTo(dist * pinch.gap / g.gap);
    const m1 = meters(), slope = Math.max(0.35, Math.sin(pitch)); // the ground is seen at an angle, so up and down cover more of it
    pan(pinch.x * m0 - g.x * m1, (pinch.y * m0 - g.y * m1) / slope); pinch = g;
  }
  const down = (e) => {
    const label = e.currentTarget !== cv; if (label && e.pointerType !== 'touch') return;
    if (e.pointerType === 'touch') {
      if (e.isPrimary) { fingers.clear(); pinch = null; }
      fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (fingers.size > 1) { drag = null; land(); pinch = grip(); for (const id of fingers.keys()) cv.setPointerCapture(id); return; }
    }
    drag = { x: e.clientX, y: e.clientY, b: e.button, moved: 0, shift: e.shiftKey, label };
    if (!label) cv.setPointerCapture(e.pointerId); // a label keeps the finger until it moves, so it can still be tapped
  };
  const move = (e) => {
    const f = fingers.get(e.pointerId); if (f) { f.x = e.clientX; f.y = e.clientY; }
    if (pinch) { if (f) pinchMove(); return; }
    if (!drag) { pointer = e.pointerType === 'mouse' && e.currentTarget === cv ? e : null; return; }
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y; drag.moved += Math.abs(dx) + Math.abs(dy); drag.x = e.clientX; drag.y = e.clientY;
    if (drag.label) { if (drag.moved < 6) return; drag.label = false; cv.setPointerCapture(e.pointerId); }
    land();
    if (drag.b === 2 || drag.shift) pan(-dx * dist / 700, -dy * dist / 700); else { yaw -= dx * 0.005; pitch = Math.min(1.35, Math.max(0.18, pitch + dy * 0.004)); }
  };
  const up = (e) => {
    fingers.delete(e.pointerId);
    if (pinch) {
      pinch = fingers.size > 1 ? grip() : null;
      const [f] = fingers.values(); drag = pinch || !f ? null : { x: f.x, y: f.y, b: 0, moved: Infinity }; // the finger that stays goes on turning, and is not a tap
      return;
    }
    if (e.type === 'pointerup' && drag && !drag.label && drag.moved < 6) pick(e);
    drag = null;
  };
  const listening = new AbortController();
  for (const el of [cv, labelsEl]) for (const [type, fn] of [['pointerdown', down], ['pointermove', move], ['pointerup', up], ['pointercancel', up]]) el.addEventListener(type, fn, { signal: listening.signal });
  cv.addEventListener('pointerleave', () => { pointer = null; point(null); });
  cv.addEventListener('contextmenu', (e) => e.preventDefault());
  // Smooth zoom: the wheel (or trackpad pinch, which arrives as ctrl+wheel) moves a goal and
  // the camera eases toward it every frame. Delta is scaled, not just its sign, so trackpads glide.
  const wheel = (e) => {
    e.preventDefault();
    land();
    const px = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaMode === 2 ? e.deltaY * 400 : e.deltaY;
    const k = Math.max(-0.5, Math.min(0.5, px * (e.ctrlKey ? 0.01 : 0.0015)));
    distGoal = zoomTo(distGoal * Math.exp(k));
  };
  for (const el of [cv, labelsEl]) el.addEventListener('wheel', wheel, { passive: false }); // labels don't get in the way of zooming
  const keys = {};
  const kd = (e) => { if (/INPUT|TEXTAREA/.test(e.target.tagName)) return; keys[e.key.toLowerCase()] = 1; };
  const ku = (e) => { keys[e.key.toLowerCase()] = 0; };
  addEventListener('keydown', kd); addEventListener('keyup', ku);
  const ray = new THREE.Raycaster(), mv = new THREE.Vector2();
  // Box first, then the triangles of the buildings whose box was hit, nearest box first.
  const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3(), _hit = new THREE.Vector3();
  function under(e) {
    const rc = cv.getBoundingClientRect(); mv.set((e.clientX - rc.left) / rc.width * 2 - 1, -(e.clientY - rc.top) / rc.height * 2 + 1); ray.setFromCamera(mv, cam);
    const o = ray.ray.origin, boxes = [];
    for (const l of active().values()) if (l.box && ray.ray.intersectBox(l.box, _hit)) boxes.push([l.box.containsPoint(o) ? 0 : _hit.distanceTo(o), l]);
    boxes.sort((a, b) => a[0] - b[0]);
    let best = fogFar, name = null;
    for (const [d, l] of boxes) {
      if (d > best) break;
      if (!l.parts) { best = d; name = l.name; continue; } // still a stand-in: its box is all there is
      for (const { position: q } of l.parts.values()) for (let i = 0; i < q.length; i += 9) {
        if (!ray.ray.intersectTriangle(_a.fromArray(q, i), _b.fromArray(q, i + 3), _c.fromArray(q, i + 6), true, _hit)) continue;
        const t = _hit.distanceTo(o); if (t < best) { best = t; name = l.name; }
      }
    }
    return name && active().get(name);
  }
  const pick = (e) => { const l = under(e); select(l ? l.name : null, true); };
  // Bring a building whole into the part of the screen nothing covers, seen from the side where the
  // neighbours hide it least. Turns no more than it has to.
  function flyTo(L) {
    const b = volume(L), R = Math.hypot(b.w, b.d) / 2, to = new THREE.Vector3(b.x, L.top / 2, b.z), t = Math.tan(cam.fov * Math.PI / 360);
    const high = t * Math.max(0.2, (Hh - clear.top - clear.bottom) / Hh) * 0.86, wide = t * W / Hh * Math.max(0.2, (W - clear.left - clear.right) / W) * 0.8;
    const far = (p) => zoomTo(Math.max(34, (L.top / 2 * Math.cos(p) + R * Math.sin(p)) / high + L.top / 2 * Math.sin(p), R / wide + R));
    const solids = [...active().values()].filter((l) => l !== L && l.p.distanceTo(L.p) < NEAR_D); solids.forEach(volume);
    let best = Infinity, view = { yaw, pitch, d: 0 };
    for (const p of [Math.min(0.75, Math.max(0.4, pitch)), 0.6, 0.85, 1.05]) for (let k = -12; k < 12; k++) {
      const y = yaw + k * Math.PI / 12, d = far(p), side = R * 0.6; let cost = Math.abs(k) * 0.12 + Math.abs(p - 0.6);
      cam.position.set(to.x + d * Math.cos(p) * Math.sin(y), to.y + d * Math.sin(p), to.z + d * Math.cos(p) * Math.cos(y));
      for (const h of [0.1, 0.35, 0.6, 0.9]) for (const q of [-side, side]) if (hidden(to.x + q * Math.cos(y), L.top * h, to.z - q * Math.sin(y), L, solids)) cost += 1;
      if (cost < best) { best = cost; view = { yaw: y, pitch: p, d }; }
    }
    camUpdate(); focused = true;
    if (still) { target.copy(to); dist = distGoal = view.d; yaw = view.yaw; pitch = view.pitch; return; }
    fly = { from: target.clone(), to, d0: dist, d1: view.d, y0: yaw, y1: view.yaw, p0: pitch, p1: view.pitch, t: 0 };
  }
  // What covers the edges of the screen, in pixels. The middle of the view moves to what is left, and
  // the selected building is framed again unless someone has moved the camera since.
  function setClear(c) {
    if (['top', 'right', 'bottom', 'left'].every((k) => c[k] === clear[k])) return;
    clear = c; if (sel && focused) flyTo(sel); else if (model.on && !sel && modelFramed) flyModel();
  }
  function lens() { cam.setViewOffset(W, Hh, -shift.x, -shift.y, W, Hh); }
  let sel = null, hover = null;
  // The building under the mouse, or whose label is, is tinted and gets its label on top.
  function point(l) { if (l === hover) return; hover = l || null; cv.style.cursor = hover ? 'pointer' : ''; mark(hoverMark, hover); redraw = labelsDue = true; }
  const marker = (opacity) => {
    const g = new THREE.Group(), color = '#e2531f'; g.visible = false; sc.add(g);
    g.add(new THREE.Mesh(UNIT_BOX, new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false })), new THREE.LineSegments(new THREE.EdgesGeometry(UNIT_BOX), new THREE.LineBasicMaterial({ color })));
    return g;
  };
  const hoverMark = marker(0.3), selMark = marker(0.03);
  function mark(g, l) { g.visible = !!l; if (!l) return; const v = volume(l); g.position.set(v.x, v.h / 2 + 0.1, v.z); g.rotation.y = v.angle; g.scale.set(v.w + 1.2, v.h + 0.8, v.d + 1.2); }
  function select(name, doFly) { sel = name && active().get(name) || null; mark(selMark, sel); if (sel) { raise(sel); if (doFly) flyTo(sel); } changed(); onSelect(sel ? sel.name : null); }

  function setNight(night) {
    const bg = night ? '#101214' : '#e7e4de'; sc.background = new THREE.Color(bg); sc.fog = new THREE.Fog(bg, FOG_NEAR * fogFar / FOG_FAR, fogFar);
    hemi.intensity = night ? 0.5 : 1.9; sun.intensity = night ? 0.35 : 2.2; sun.color.set(night ? '#8fa3b5' : '#fff4e6');
    shared.lit.emissiveIntensity = shared.stand.emissiveIntensity = night ? 1.3 : 0;
    shared.wall.color.setScalar(night ? 0.55 : 1); shared.wall2.color.setScalar(night ? 0.5 : 1); shared.stand.color.setScalar(night ? 0.55 : 1);
    for (const l of Object.values(ground)) l.m.color.set(night ? l.night : l.day); shared.walk.color.set(night ? '#383b3e' : '#cfcac1');
    redraw = true;
  }
  setNight(false);

  // ---------- villa ----------
  // Your villa: the buildings of the owners you are (you and your orgs). In the world they stay on
  // their lots, wherever they landed, each marked in orange. The villa view is a scale model of
  // them round a square per owner, built apart from the city; no lot changes.
  const inVilla = (l) => !!villa && villa.has(ownerOf(l.name));
  const PAD = new THREE.PlaneGeometry(LOT + 3, LOT + 3).rotateX(-Math.PI / 2);
  const padMat = new THREE.MeshBasicMaterial({ color: '#e2531f', transparent: true, opacity: 0.45, depthWrite: false });
  let pads = null;
  function drawVilla() {
    if (pads) { world.remove(pads); pads.dispose(); pads = null; }
    const mine = [...lots.values()].filter(inVilla);
    if (mine.length) {
      pads = new THREE.InstancedMesh(PAD, padMat, mine.length); pads.renderOrder = 1;
      const k = far ? 3 : 1; // from far away a lot is a dot, so the marks grow
      mine.forEach((l, i) => { const { x, z, angle } = lotAt(l.lot); pads.setMatrixAt(i, _m.compose(_p.set(x, 0.3, z), _q.setFromAxisAngle(UP, angle), _s.set(k, 1, k))); });
      padMat.opacity = far ? 0.85 : 0.45;
      world.add(pads);
    }
    if (model.on) buildModel();
    labelsDue = true; changed();
  }
  function setVilla(owners) {
    const next = owners && owners.length ? new Set(owners.map((o) => o.toLowerCase())) : null;
    if ([...(next || [])].join() === [...(villa || [])].join()) return;
    villa = next; drawVilla();
    if (model.on && !model.lots.size) setModel(false);
  }

  const model = { on: false, g: new THREE.Group(), lots: new Map(), centre: new THREE.Vector3(), R: 0, discs: [], signs: [] };
  model.g.visible = false; sc.add(model.g);
  const active = () => (model.on ? model.lots : lots);
  function clearModel() {
    model.g.children.forEach((o) => { o.geometry?.dispose(); }); model.g.clear(); model.lots.clear();
    for (const o of model.signs) o.el.remove(); model.signs = [];
  }
  function buildModel() {
    clearModel();
    const mine = [...lots.values()].filter(inVilla).map((l) => l.data); if (!mine.length) return;
    const { spots, hoods, avenues, R } = modelPlan(mine);
    for (const b of mine) {
      const place = spots.get(b.name), ml = { ...b, place, p: new THREE.Vector3(place.x, 0, place.z), scale: 1, parts: null, box: null, top: 4, placed: true };
      model.lots.set(b.name, raise(ml));
    }
    assemble([...model.lots.values()], model.g);
    // The ground, with the World's own layers: each neighbourhood is a disc of pavement on a ring
    // of road, cut by ring roads and spokes, round a green square on a roundabout.
    const tris = new Map(), put = (layer, ...pts) => { if (!tris.has(layer)) tris.set(layer, []); for (const q of pts) tris.get(layer).push(q.x, 0.02, q.z); };
    const SEG = 72, at = (o, r, t) => ({ x: o.x + Math.cos(t) * r, z: o.z + Math.sin(t) * r });
    const ring = (layer, o, r0, r1) => { for (let i = 0; i < SEG; i++) { const t0 = i / SEG * 2 * Math.PI, t1 = (i + 1) / SEG * 2 * Math.PI, a = at(o, r0, t0), b = at(o, r1, t0), c = at(o, r1, t1), d = at(o, r0, t1); put(layer, a, c, b, a, d, c); } };
    // The unit vector across a line of points at one of them, and a road along the line. Both
    // sides of the road share their points from one piece to the next, so curves have no gaps.
    const across = (pts, i) => { const p = pts[Math.max(0, i - 1)], q = pts[Math.min(pts.length - 1, i + 1)], len = Math.hypot(q.x - p.x, q.z - p.z) || 1; return { x: -(q.z - p.z) / len, z: (q.x - p.x) / len }; };
    const strip = (layer, pts, w) => {
      const sides = pts.map((p, i) => { const n = across(pts, i); return [{ x: p.x + n.x * w / 2, z: p.z + n.z * w / 2 }, { x: p.x - n.x * w / 2, z: p.z - n.z * w / 2 }]; });
      // Wound to face up, like the rings: the other way round they are culled and never show.
      for (let i = 0; i + 1 < sides.length; i++) { const [a, b] = sides[i], [d, c] = sides[i + 1]; put(layer, a, c, b, a, d, c); }
    };
    const g = new THREE.Group();
    for (const a of avenues) {
      const pts = Array.from({ length: 25 }, (_, i) => { const t = i / 24, u = 1 - t; return { x: u * u * a.from.x + 2 * u * t * a.via.x + t * t * a.to.x, z: u * u * a.from.z + 2 * u * t * a.via.z + t * t * a.to.z }; });
      strip(ground.road, pts, 14);
      pts.forEach((p, i) => { if (i % 4 === 2) { const n = across(pts, i), side = i % 8 === 2 ? 11 : -11; tree(g, p.x + n.x * side, p.z + n.z * side, 0.8); } });
    }
    for (const h of hoods) {
      ring(ground.road, h, 0, h.R + h.road);
      ring(ground.pad, h, 0, h.R);
      for (const r of h.rings) ring(ground.circle, h, r.inner, r.outer);
      for (const t of h.spokes) strip(ground.circle, [at(h, h.plaza + h.road / 2, t), at(h, h.R + h.road, t)], h.road);
      ring(ground.circle, h, 0, h.plaza + h.road);
      ring(ground.plaza, h, 0, h.plaza);
      for (let k = 0; k < 6; k++) tree(g, h.x + Math.cos(k + 0.4) * (k % 2 ? 6 : 12), h.z + Math.sin(k + 0.4) * (k % 2 ? 6 : 12), 0.9);
    }
    for (const [layer, list] of tris) {
      const geo = new THREE.BufferGeometry(), up = new Int8Array(list.length); for (let i = 1; i < up.length; i += 3) up[i] = 127;
      geo.setAttribute('position', new THREE.Float32BufferAttribute(list, 3)); geo.setAttribute('normal', new THREE.BufferAttribute(up, 3, true));
      const mesh = new THREE.Mesh(geo, layer.m); mesh.receiveShadow = true; model.g.add(mesh);
    }
    const base = new THREE.Mesh(new THREE.PlaneGeometry(2 * R + 400, 2 * R + 400).rotateX(-Math.PI / 2), ground.base.m); base.receiveShadow = true; model.g.add(base);
    assemble([bake(g, new THREE.Vector3())], model.g);
    for (const h of hoods) {
      const own = mine.filter((b) => ownerOf(b.name) === h.owner), el = document.createElement('div');
      el.className = 'sign'; el.textContent = `${(own[0].displayName || own[0].name).split('/')[0]} · ${own.length}`; labelsEl.appendChild(el);
      model.signs.push({ el, x: h.x, z: h.z, r: h.R + h.road, w: el.offsetWidth, h: el.offsetHeight });
    }
    model.R = R; model.discs = hoods.map((o) => ({ x: o.x, z: o.z, r: o.R + o.road })); model.centre.set(0, 0, 0);
  }
  // Show the model (true) or the city (false). Returns false when the villa has no buildings.
  function setModel(on) {
    if (on) { buildModel(); if (!model.lots.size) return false; }
    else clearModel();
    select(null, false); point(null);
    model.on = on; model.g.visible = on; world.visible = !on;
    streamDue = true; changed();
    if (on) flyModel();
    else far = false; // back in the city, the zoom level is told again from the next frame
    return true;
  }
  // Frame the whole villa, every neighbourhood in the part of the screen the panels leave clear.
  // Until someone moves the camera, it frames it again when a panel opens or closes.
  function flyModel() {
    const p = 0.78, t = Math.tan(cam.fov * Math.PI / 360), discs = model.discs.length ? model.discs : [{ x: 0, z: 0, r: model.R }];
    const high = t * Math.max(0.3, (Hh - clear.top - clear.bottom) / Hh), wide = t * W / Hh * Math.max(0.3, (W - clear.left - clear.right) / W);
    // Turn so the villa's long side runs across a wide screen, or away from the camera on a tall one.
    let y = yaw;
    if (discs.length > 1) {
      let xx = 0, zz = 0, xz = 0; for (const o of discs) { xx += o.x * o.x; zz += o.z * o.z; xz += o.x * o.z; }
      const a = 0.5 * Math.atan2(2 * xz, xx - zz), ux = Math.cos(a), uz = Math.sin(a); // the long axis
      const wish = high > wide ? Math.atan2(-ux, -uz) : Math.atan2(-uz, ux);
      y = [wish, wish + Math.PI].reduce((m, c) => (Math.abs(Math.atan2(Math.sin(c - yaw), Math.cos(c - yaw))) < Math.abs(Math.atan2(Math.sin(m - yaw), Math.cos(m - yaw))) ? c : m));
      y = yaw + Math.atan2(Math.sin(y - yaw), Math.cos(y - yaw));
    }
    // The shortest distance from which the edge of every neighbourhood is on screen, clear of the panels.
    const probe = cam.clone(), pts = [], q = new THREE.Vector3(), m = 24;
    probe.setViewOffset(W, Hh, -(clear.left - clear.right) / 2, -(clear.top - clear.bottom) / 2, W, Hh); // where the view will settle
    for (const o of discs) for (let i = 0; i < 16; i++) pts.push(new THREE.Vector3(o.x + Math.cos(i / 8 * Math.PI) * (o.r + 6), 0, o.z + Math.sin(i / 8 * Math.PI) * (o.r + 6)));
    const fits = (d) => {
      const cp = Math.cos(p); probe.position.set(d * cp * Math.sin(y), d * Math.sin(p), d * cp * Math.cos(y)); probe.lookAt(0, 0, 0); probe.updateMatrixWorld(); probe.far = d * 4; probe.updateProjectionMatrix();
      return pts.every((v) => { q.copy(v).project(probe); const sx = (q.x + 1) / 2 * W, sy = (1 - q.y) / 2 * Hh; return q.z < 1 && sx > clear.left + m && sx < W - clear.right - m && sy > clear.top + m && sy < Hh - clear.bottom - m; });
    };
    let lo = 40, hi = MAX_D; if (fits(lo)) hi = lo; else for (let i = 0; i < 24; i++) { const mid = (lo + hi) / 2; if (fits(mid)) hi = mid; else lo = mid; }
    const d = hi;
    flyView(model.centre.clone(), d, p, y); modelFramed = true;
  }
  function flyView(to, d, p, y = yaw) {
    focused = false; camUpdate();
    if (still) { target.copy(to); dist = distGoal = d; pitch = p; yaw = y; return; }
    fly = { from: target.clone(), to, d0: dist, d1: d, y0: yaw, y1: y, p0: pitch, p1: p, t: 0 };
  }
  function flyWorld() {
    let R = 100; for (const l of lots.values()) R = Math.max(R, l.p.length());
    flyView(new THREE.Vector3(0, 0, 0), Math.min(MAX_D, Math.max(WORLD_D + 40, R * 1.5 + 120)), 1.1);
  }

  // ---------- loop ----------
  let W = 1, Hh = 1;
  const resize = () => { const w = W = container.clientWidth, h = Hh = container.clientHeight; redraw = labelsDue = true; r.setSize(w, h, false); lens(); if (sel && focused) flyTo(sel); };
  const ro = new ResizeObserver(resize); ro.observe(container); resize();
  const v = new THREE.Vector3(); let last = performance.now(), raf = 0, view = '', shadowAt = '';
  // Screen position of a point `y` metres up a building.
  const toScreen = (l, y) => { const p = l.pin || l.p; v.set(p.x, y, p.z).project(cam); return v.z < 1 ? { x: (v.x + 1) / 2 * W, y: (1 - v.y) / 2 * Hh } : null; };
  const place = (lab, l) => {
    const at = toScreen(l, l.pinY * (l.scale ?? 1)); lab.style.display = at ? '' : 'none';
    if (at) lab.style.transform = `translate(${at.x}px,${at.y - PIN}px) translate(-50%,-100%)`;
  };
  // Each neighbourhood's sign, with its owner and how many buildings: on its outer road, on the side
  // nearest the camera, where it covers no building of its own, or on the far side when a box on top
  // of the city, another sign or the edge of the screen is in the way. With no room, it hides.
  let covers = []; // the boxes on top of the city, read again whenever labels are chosen
  function placeSigns() {
    const boxes = [];
    for (const o of model.signs) {
      let at = null;
      for (const side of [1, -1]) {
        v.set(o.x + side * Math.sin(yaw) * o.r, 0, o.z + side * Math.cos(yaw) * o.r).project(cam);
        const x = (v.x + 1) / 2 * W, y = (1 - v.y) / 2 * Hh, box = [x - o.w / 2, y - o.h / 2, x + o.w / 2, y + o.h / 2];
        if (v.z >= 1 || box[0] < 0 || box[1] < 0 || box[2] > W || box[3] > Hh || [...covers, ...boxes].some((q) => box[0] < q[2] && box[2] > q[0] && box[1] < q[3] && box[3] > q[1])) continue;
        at = { x, y }; boxes.push(box); break;
      }
      o.el.style.visibility = at ? '' : 'hidden';
      if (at) o.el.style.transform = `translate(${at.x}px,${at.y}px) translate(-50%,-50%)`;
    }
    return boxes;
  }
  // Does any of these buildings stand between the camera and a point?
  function hidden(x, y, z, self, solids) {
    const o = cam.position, dx = x - o.x, dy = y - o.y, dz = z - o.z, flat = dx * dx + dz * dz || 1;
    for (const l of solids) {
      if (l === self) continue;
      const b = l.vol, ex = o.x - b.x, ez = o.z - b.z, reach = (b.w + b.d) / 2;
      const near = Math.max(0, Math.min(1, -(ex * dx + ez * dz) / flat)), mx = ex + dx * near, mz = ez + dz * near;
      if (mx * mx + mz * mz > reach * reach) continue; // the line of sight passes well clear of it
      let t0 = 0, t1 = 0.999;
      for (const [p, q, lo, hi] of [[ex * b.c - ez * b.s, dx * b.c - dz * b.s, -b.w / 2, b.w / 2], [ex * b.s + ez * b.c, dx * b.s + dz * b.c, -b.d / 2, b.d / 2], [o.y, dy, 0, b.h]]) {
        if (Math.abs(q) < 1e-9) { if (p < lo || p > hi) t1 = -1; continue; }
        const a = (lo - p) / q, c = (hi - p) / q; t0 = Math.max(t0, Math.min(a, c)); t1 = Math.min(t1, Math.max(a, c));
      }
      if (t0 < t1) return true;
    }
    return false;
  }
  // A label names what can be seen: its pin goes on the roof or, when that is hidden or off
  // screen, on the highest part of the building in plain view. Buildings with nothing to pin,
  // or whose label would cover another one, go without; pointing at them shows their name.
  // A building keeps its button while it is labelled; the buttons of those that leave are reused.
  const labels = new Map(), spare = [], HEIGHTS = [1, 0.85, 0.7, 0.55, 0.4, 0.25];
  function chooseLabels() {
    covers = avoid().map((q) => [q.left, q.top, q.right, q.bottom]);
    const near = [], solids = [], taken = [...covers, ...placeSigns()].map((q) => [...q, 6, 4]), keep = new Set();
    for (const l of active().values()) {
      const d = cam.position.distanceTo(l.p); if (l !== hover && l !== sel && (d > LABEL_DIST + l.top || (!l.box && !growing.has(l)))) continue;
      volume(l); solids.push(l);
      // Near and tall first. The ones already labelled have an edge, so labels don't flicker.
      near.push([l === hover ? -2 : l === sel ? -1 : (d / Math.sqrt(l.top)) * (labels.has(l) ? 0.7 : 1) * (inVilla(l) ? 0.3 : 1), l]);
    }
    near.sort((a, b) => a[0] - b[0]);
    const fits = (l, y, half, force) => {
      const at = toScreen(l, y); if (!at || at.x < 0 || at.x > W || at.y > Hh || at.y - PIN < 0) return false;
      const box = [at.x - half, at.y - PIN - 22, at.x + half, at.y, ...APART];
      if (!force && (box[0] < 0 || box[1] < 0 || box[2] > W || taken.some((q) => box[0] < q[2] + q[4] && box[2] > q[0] - q[4] && box[1] < q[3] + q[5] && box[3] > q[1] - q[5]))) return false;
      if (!force && hidden((l.pin || l.p).x, Math.min(y, l.vol ? l.vol.h : y), (l.pin || l.p).z, l, solids)) return false;
      taken.push(box); return true;
    };
    let named = 0, free = 0;
    for (const [, l] of near) {
      const force = l === hover || l === sel; if (!force && named >= LABEL_MAX) break;
      // The owner shows only on the building pointed at or selected. The font is monospaced.
      const full = l.displayName || l.name, half = (force ? full : full.split('/')[1]).length * 3.6 + 9;
      const pin = HEIGHTS.map((k) => (k === 1 ? l.top : l.vol.h * k));
      const y = pin.find((q) => fits(l, q, half, false)) ?? (force ? pin.find((q) => fits(l, q, half, true)) : undefined);
      if (y !== undefined) { l.pinY = y; keep.add(l); if (!force) named++; }
    }
    for (const [l, lab] of labels) if (!keep.has(l)) { labels.delete(l); lab.style.display = 'none'; spare.push(lab); }
    for (const l of keep) {
      let lab = labels.get(l);
      if (!lab) {
        lab = spare.pop() || mkLabel(''); labels.set(l, lab);
        const [owner, name] = (l.displayName || l.name).split('/'), o = document.createElement('span'); o.textContent = owner + '/'; lab.replaceChildren(o, name);
        lab.onclick = () => select(l.name, true); lab.onpointerenter = () => point(l); lab.onpointerleave = () => point(null);
      }
      lab.classList.toggle('sel', l === sel); lab.classList.toggle('hover', l === hover);
    }
    for (const f of freeLots) { f.pinY = f.top; f.shown = free < FREE_MAX && cam.position.distanceTo(f.p) < LABEL_DIST && fits(f, f.top, 45, false); if (f.shown) free++; else f.lab.style.display = 'none'; }
  }
  // The showcase: the camera cruises low over the streets, on a wide loop round the centre, looking
  // where it goes (for people who asked for less motion it stays where it starts).
  let cruise = null;
  const CRUISE = { d: 120, pitch: 0.42, speed: 14 };
  const cruiseAt = (a, R) => new THREE.Vector3(R * Math.cos(a), 0, R * Math.sin(a));
  // How high the cruise must fly so the camera never goes through a building, checked a few times a second.
  function clearance() {
    const cp = Math.cos(cruise.pitch), cx = target.x + CRUISE.d * cp * Math.sin(yaw), cz = target.z + CRUISE.d * cp * Math.cos(yaw);
    let need = CRUISE.pitch;
    for (const l of lots.values()) {
      for (const t of [0, 0.12, 0.25]) {
        const px = cx + (target.x - cx) * t, pz = cz + (target.z - cz) * t;
        if (Math.abs(l.p.x - px) > 16 || Math.abs(l.p.z - pz) > 16) continue;
        // Near the camera the line of sight is at height d·sin(pitch)·(1 - t): keep it 6 m over each roof.
        const h = volume(l).h * (l.scale ?? 1) + 6;
        need = Math.max(need, Math.asin(Math.min(0.95, h / (CRUISE.d * Math.max(0.15, 1 - t)))));
      }
    }
    return Math.min(0.95, need);
  }
  function setSpin(on) {
    if (!on) { cruise = null; return; }
    let far = 100; for (const l of lots.values()) far = Math.max(far, l.p.length());
    const R = Math.max(120, Math.min(600, far * 0.35)), a = Math.random() * Math.PI * 2;
    cruise = { a, R, pitch: CRUISE.pitch, at: 0 };
    const y = Math.PI - a; flyView(cruiseAt(a, R), CRUISE.d, CRUISE.pitch, yaw + Math.atan2(Math.sin(y - yaw), Math.cos(y - yaw)));
  }
  function loop(now) {
    const dt = Math.min(0.05, (now - last) / 1000); last = now;
    const sp = dist * 0.9 * dt;
    if (focused && ['w', 'a', 's', 'd', 'q', 'e', '+', '=', '-', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'].some((k) => keys[k])) land();
    if (keys['+'] || keys['=']) distGoal = Math.max(MIN_D, distGoal * Math.exp(-dt * 1.5)); if (keys['-']) distGoal = Math.min(MAX_D, distGoal * Math.exp(dt * 1.5));
    if (keys.w || keys.arrowup) pan(0, -sp); if (keys.s || keys.arrowdown) pan(0, sp); if (keys.a) pan(-sp, 0); if (keys.d) pan(sp, 0);
    if (keys.arrowleft || keys.q) yaw += dt * 1.2; if (keys.arrowright || keys.e) yaw -= dt * 1.2;
    if (cruise && !fly && !still && !drag) {
      cruise.a += dt * CRUISE.speed / cruise.R; target.copy(cruiseAt(cruise.a, cruise.R)); const y = Math.PI - cruise.a; yaw += Math.atan2(Math.sin(y - yaw), Math.cos(y - yaw));
      if (now - cruise.at > 200) { cruise.at = now; cruise.goal = clearance(); }
      // Rise quickly over a tower, come down slowly after it.
      const g = cruise.goal ?? CRUISE.pitch; cruise.pitch += (g - cruise.pitch) * (1 - Math.exp(-dt * (g > cruise.pitch ? 3 : 0.6))); pitch = cruise.pitch;
    }
    if (fly) { fly.t = Math.min(1, fly.t + dt * 1.1); const k = 1 - Math.pow(1 - fly.t, 3); target.lerpVectors(fly.from, fly.to, k); dist = fly.d0 + (fly.d1 - fly.d0) * k; yaw = fly.y0 + (fly.y1 - fly.y0) * k; pitch = fly.p0 + (fly.p1 - fly.p0) * k; if (fly.t >= 1) { distGoal = dist; fly = null; } }
    else if (Math.abs(distGoal - dist) > 0.01) dist += (distGoal - dist) * (still ? 1 : 1 - Math.exp(-dt * 9));
    for (const l of growing) {
      l.grow = Math.min(1, l.grow + dt * 0.45); l.scale = l.solo.scale.y = Math.max(0.01, 1 - Math.pow(1 - l.grow, 3)); redraw = r.shadowMap.needsUpdate = true;
      if (l.grow >= 1) { growing.delete(l); join(l); } // its own meshes go when the chunk is rebuilt
    }
    const sx = (clear.left - clear.right) / 2, sy = (clear.top - clear.bottom) / 2;
    if (shift.x !== sx || shift.y !== sy) { const k = still || Math.hypot(sx - shift.x, sy - shift.y) < 0.5 ? 1 : 1 - Math.exp(-dt * 6); shift.x += (sx - shift.x) * k; shift.y += (sy - shift.y) * k; lens(); }
    const seen = [target.x, target.y, target.z, yaw, pitch, dist, shift.x, shift.y].join();
    if (seen !== view) { view = seen; redraw = labelsDue = streamDue = true; camUpdate(); cam.updateMatrixWorld(); }
    if (streamDue && !model.on) stream();
    if (pointer && !drag && !fly) { const e = pointer; pointer = null; point(under(e)); }
    if (queue.size && !model.on) work();
    if (redraw) {
      sun.position.set(target.x - 50, 200, target.z + 40); sun.target.position.copy(target);
      const at = target.toArray().join(); if (at !== shadowAt) { shadowAt = at; r.shadowMap.needsUpdate = true; }
    }
    // While the camera moves, choose labels a few times a second and once more when it stops.
    const choose = labelsDue && (!redraw || now - labelsAt > 150);
    if (choose) { chooseLabels(); labelsAt = now; labelsDue = false; }
    if (choose || redraw) { placeSigns(); labels.forEach((lab, l) => place(lab, l)); freeLots.forEach((f) => { if (f.shown) place(f.lab, f); }); }
    if (redraw) { r.render(sc, cam); redraw = false; }
    raf = requestAnimationFrame(loop);
  }
  raf = requestAnimationFrame(loop);

  return {
    setRepos, add: (b) => add(b, true), select, setNight, setClear, setVilla, setModel, flyWorld,
    setSpin,
    dispose() { cancelAnimationFrame(raf); listening.abort(); labelsEl.removeEventListener('wheel', wheel); ro.disconnect(); removeEventListener('keydown', kd); removeEventListener('keyup', ku); r.dispose(); cv.remove(); labelsEl.innerHTML = ''; },
  };
}
