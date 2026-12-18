// Three.js city. Each repo is a Concreto building on a lot of a growing grid.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { spiral, ringOf } from '../lib/layout.mjs';
import { form } from '../lib/form.mjs';

const PITCH = 24, LOT = 16, FREE_LOTS = 3;

const RAND = (s) => { let h = 0; for (const ch of s) h = (h * 31 + ch.charCodeAt(0)) | 0; return () => (((h = (h * 1103515245 + 12345) | 0) >>> 16) & 32767) / 32767; };

export function createCity(container, labelsEl, { onSelect }) {
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const r = new THREE.WebGLRenderer({ antialias: true });
  r.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
  r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFSoftShadowMap;
  const cv = r.domElement; cv.tabIndex = 0;
  cv.setAttribute('aria-label', 'RepoVille city in 3D. WASD to move, Q and E to turn.');
  container.appendChild(cv);

  const sc = new THREE.Scene(), cam = new THREE.PerspectiveCamera(42, 1, 0.5, 1200);
  const hemi = new THREE.HemisphereLight(0xffffff, 0x9a958c, 1.9); sc.add(hemi);
  const sun = new THREE.DirectionalLight(0xfff4e6, 2.2); sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048); Object.assign(sun.shadow.camera, { left: -130, right: 130, top: 130, bottom: -130, far: 420 });
  sc.add(sun, sun.target);

  const M = (c, o = {}) => new THREE.MeshStandardMaterial(Object.assign({ color: c, roughness: 0.92, metalness: 0 }, o));
  const mat = {
    conc: M('#bdb8ae'), conc2: M('#cac5bc'), glass: M('#2b3238', { roughness: 0.25, metalness: 0.35 }),
    lit: M('#2b3238', { roughness: 0.3, metalness: 0.2, emissive: new THREE.Color('#e9a54b'), emissiveIntensity: 0 }),
    ground: M('#b9b4aa'), walk: M('#cfcac1'), street: M('#7a756c'), lawn: M('#7f8d72'), tree: M('#4b5a45'), trunk: M('#5a4a3a'), frame: M('#1f2224'),
    beacon: M('#e2531f', { emissive: new THREE.Color('#e2531f'), emissiveIntensity: 0.6 }),
    free: new THREE.MeshBasicMaterial({ color: '#858076', transparent: true, opacity: 0.22 }),
  };
  const cob = (() => { const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d'); g.fillStyle = '#2b3238'; g.fillRect(0, 0, 64, 64); g.fillStyle = '#d9d5ce'; for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) g.fillRect(i * 16 + 3, j * 16 + 3, 10, 10); const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.repeat.set(5, 2.2); return t; })();

  const B = (w, h, d, m, x, y, z, p) => { const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); o.position.set(x, y + h / 2, z); o.castShadow = o.receiveShadow = true; p.add(o); return o; };
  const band = (g, w, d, y, h, lit) => B(w - 0.3, h, d - 0.3, lit ? mat.lit : mat.glass, 0, y, 0, g);
  const tree = (g, x, z, s = 1) => { B(0.25, 1.4 * s, 0.25, mat.trunk, x, 0, z, g); const c = new THREE.Mesh(new THREE.IcosahedronGeometry(1.1 * s, 0), mat.tree); c.position.set(x, 2.2 * s, z); c.castShadow = true; g.add(c); };
  const gate = (g, x, z, w) => { for (let i = 0; i <= w / 0.35; i++) B(0.06, 1.5, 0.06, mat.frame, x - w / 2 + i * 0.35, 0, z, g); B(w, 0.08, 0.08, mat.frame, x, 1.45, z, g); };
  const wall = (g, w, d) => { B(w, 1.1, 0.25, mat.conc, 0, 0, d / 2, g); B(0.25, 1.1, d, mat.conc, -w / 2, 0, 0, g); B(0.25, 1.1, d, mat.conc, w / 2, 0, 0, g); B(w, 1.1, 0.25, mat.conc, 0, 0, -d / 2, g); };

  // Buildings are generated from form(repo): the type sets the architecture, the repo's
  // numbers set its size, and a hash of its name picks the variants. Each building is then
  // merged into one mesh per material, so a city of hundreds stays light for the GPU.
  mat.cob = new THREE.MeshStandardMaterial({ map: cob, roughness: 0.9 });
  const fin = (g, x, z, h, y = 0) => B(0.14, h, 0.6, mat.conc, x, y, z, g);

  function roof(g, w, d, y, kind, rnd, x = 0, z = 0) {
    B(w + 0.3, 0.4, d + 0.3, mat.conc2, x, y, z, g); y += 0.4;
    if (kind === 'garden') { B(w - 0.8, 0.2, d - 0.8, mat.lawn, x, y, z, g); tree(g, x + w * 0.25, z - d * 0.2, 0.45); }
    if (kind === 'solar') { const n = Math.max(2, Math.floor(w / 2.2)); for (let i = 0; i < n; i++) { const p = B(1.7, 0.08, d * 0.55, mat.frame, x - w / 2 + 1.2 + i * 2.1, y + 0.3, z, g); p.rotation.x = -0.35; } }
    if (kind === 'tank') B(1.8, 1.4, 1.5, mat.conc2, x - w / 2 + 1.4, y, z - d / 2 + 1.2, g);
    if (kind === 'flat' && rnd() > 0.5) B(1.4, 1, 1.2, mat.conc2, x + w / 2 - 1.2, y, z + d / 2 - 1.1, g);
    return y + (kind === 'tank' ? 1.4 : 0.3);
  }

  // One floor of facade: glass, optionally lit at night, dressed by the variant.
  function floor(g, f, w, d, y, h, rnd, x = 0, z = 0) {
    B(w - 0.3, h, d - 0.3, rnd() > 0.45 ? mat.lit : mat.glass, x, y, z, g);
    if (f.facade === 'balcony') { B(w * 0.7, 0.18, 1, mat.conc, x, y, z + d / 2 + 0.3, g); B(w * 0.7, 0.9, 0.05, mat.frame, x, y + 0.18, z + d / 2 + 0.78, g); }
    if (f.facade === 'cobogo' && rnd() > 0.4) { const p = new THREE.Mesh(new THREE.PlaneGeometry(w * 0.45, h * 0.9), mat.cob); p.position.set(x - w * 0.2, y + h / 2, z + d / 2 - 0.1); g.add(p); }
  }
  // Vertical sun fins running the full height of a block (one mesh each, not one per floor).
  function brise(g, w, d, y, h, x = 0, z = 0) { const n = Math.max(3, Math.floor(w / 1.1)); for (let i = 0; i < n; i++) fin(g, x - w / 2 + 0.5 + i * ((w - 1) / (n - 1)), z + d / 2 + 0.2, h, y); }

  function build(b) {
    const f = form(b), g = new THREE.Group(), body = new THREE.Group(), rnd = RAND(b.name); let top = 4;
    B(LOT, 0.2, LOT, mat.walk, 0, 0, 0, g);
    g.add(body);
    const H = 3; // storey height

    if (f.kind === 'casa') {
      const w = f.w, d = f.d, x = -1, z = -1;
      for (let k = 0; k < f.floors; k++) { B(w, H, d, mat.conc, x, k * H, z, body); floor(body, f, w + 0.4, d + 0.4, k * H + 0.6, 1.8, rnd, x, z); }
      if (f.garage) { B(3.4, 2.6, 4.2, mat.conc2, x + w / 2 + 1.7, 0, z + d / 2 - 2.1, body); B(2.8, 2, 0.1, mat.frame, x + w / 2 + 1.7, 0, z + d / 2, body); }
      top = roof(body, w, d, f.floors * H, f.roof, rnd, x, z);
      B(3.5, 0.12, 3.5, mat.lawn, 4.5, 0.2, 4.5, body); tree(body, 5, 4.5);
      wall(body, LOT - 1, LOT - 1); gate(body, -1, 7.4, 3);
    }

    if (f.kind === 'sobrado') {
      const w = f.w, d = f.d, cz = f.cantilever;
      B(w, H, d, mat.conc, -0.5, 0, 0.5, body); floor(body, f, w + 0.4, d + 0.4, 0.6, 2, rnd, -0.5, 0.5);
      for (let k = 1; k < f.floors; k++) { B(w + 0.6, H, d + 0.4, mat.conc2, 0, k * H, 0.5 - cz, body); floor(body, f, w + 1, d + 0.8, k * H + 0.6, 1.8, rnd, 0, 0.5 - cz); }
      if (f.facade === 'brise') brise(body, w, d + 0.4 - 2 * cz, H, (f.floors - 1) * H, 0, 0.5 - cz);
      top = roof(body, w + 0.6, d + 0.4, f.floors * H, f.roof, rnd, 0, 0.5 - cz);
      wall(body, LOT - 1, LOT - 1); gate(body, 1, 7.4, 3.6); tree(body, 5.5, 5.5);
    }

    if (f.kind === 'predio') {
      const w = f.w, d = f.d;
      for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) B(0.5, 2.6, 0.5, mat.conc, sx * (w / 2 - 0.6), 0, sz * (d / 2 - 0.6), body);
      B(w * 0.5, 2.4, d * 0.45, mat.glass, 0, 0, 0, body);
      for (let k = 0; k < f.floors; k++) { const y = 2.6 + k * H; B(w, 0.6, d, mat.conc, 0, y, 0, body); floor(body, f, w, d, y + 0.6, 2.4, rnd); }
      top = 2.6 + f.floors * H;
      if (f.facade === 'brise') brise(body, w, d, 2.6, f.floors * H);
      top = roof(body, w, d, top, f.roof, rnd);
      B(2, 1.4, 1.6, mat.conc2, -w / 4, top - 0.3, -d / 4, body); top += 1.1;
      tree(body, -6.2, 6); tree(body, 6.2, -6); if (w < 9) tree(body, 6, 6, 0.8);
    }

    if (f.kind === 'condominio') {
      const n = f.blocks, bw = Math.min(3.8, 12 / n + 0.4), bd = 8.5;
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
        B(w, h, d, i % 2 ? mat.conc2 : mat.conc, x, 0, z, body);
        for (let y = 0.6; y < h - 0.4; y += H) floor(body, { facade: f.facade === 'balcony' ? 'bands' : f.facade }, w + 0.4, d + 0.4, y, 1.9, rnd, x, z);
        top = Math.max(top, roof(body, w, d, h, i === 0 ? f.roof : 'flat', rnd, x, z));
      });
      B(2.4, 2.2, 2, mat.conc2, 5, 0, 6, body); wall(body, LOT - 1, LOT - 1); tree(body, -5.5, 6); tree(body, -2.5, 6);
    }

    if (f.kind === 'arranha') {
      const p = f.podium, fh = 2.4;
      B(p, 3, p, mat.conc2, 0, 0, 0, body); B(p - 0.3, 2.2, p - 0.3, mat.glass, 0, 0.4, 0, body);
      const cuts = [0.55, 0.78].slice(0, f.setbacks);
      let w = f.w, y = 3;
      for (let k = 0; k < f.floors; k++) {
        if (cuts.length && k === Math.round(f.floors * cuts[0])) { cuts.shift(); B(w + 0.4, 0.5, w + 0.4, mat.conc, 0, y, 0, body); y += 0.5; w = Math.max(3.5, w - 1.6); }
        B(w, 0.5, w, mat.conc, 0, y, 0, body); B(w - 0.3, fh - 0.5, w - 0.3, rnd() > 0.4 ? mat.lit : mat.glass, 0, y + 0.5, 0, body); y += fh;
      }
      if (f.facade === 'brise') for (const s of [-1, 1]) { const n = Math.max(3, Math.floor(w / 1.4)); for (let i = 0; i < n; i++) { B(0.14, y - 3, 0.5, mat.conc, -w / 2 + 0.5 + i * ((w - 1) / (n - 1)), 3, s * (w / 2 + 0.15), body); } }
      top = y; B(w * 0.75, 1.2, w * 0.75, mat.conc2, 0, top, 0, body); top += 1.2;
      const beacon = () => { const a = new THREE.Mesh(new THREE.SphereGeometry(0.3, 8, 6), mat.beacon); a.position.set(0, top + 0.3, 0); body.add(a); };
      if (f.crown === 'antenna') { B(0.15, 5, 0.15, mat.frame, 0, top, 0, body); top += 5; beacon(); }
      if (f.crown === 'spire') { const c = new THREE.Mesh(new THREE.ConeGeometry(w * 0.3, 6, 4), mat.conc2); c.position.set(0, top + 3, 0); c.rotation.y = Math.PI / 4; c.castShadow = true; body.add(c); top += 6; beacon(); }
      if (f.crown === 'crown') { for (const [a, b2] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) B(a ? 0.3 : w, 2.4, b2 ? 0.3 : w, mat.frame, a * (w / 2 - 0.15), top, b2 * (w / 2 - 0.15), body); top += 2.4; }
      if (f.crown === 'helipad') { const h = new THREE.Mesh(new THREE.CylinderGeometry(w * 0.42, w * 0.42, 0.2, 16), mat.frame); h.position.set(0, top + 0.1, 0); body.add(h); B(0.3, 0.05, w * 0.35, mat.beacon, 0, top + 0.2, 0, body); top += 0.4; }
      tree(body, -7, 7); tree(body, 7, 7);
    }

    body.rotation.y = f.turn * Math.PI / 2;
    merge(g);
    g.userData.top = top; return g;
  }

  // Collapse a building into one mesh per material: hundreds of boxes become a handful of draws.
  function merge(g) {
    g.updateMatrixWorld(true);
    const buckets = new Map();
    g.traverse((o) => { if (!o.isMesh) return; const geo = (o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone()).applyMatrix4(o.matrixWorld); geo.deleteAttribute('uv'); if (o.material.map) return; (buckets.get(o.material) || buckets.set(o.material, []).get(o.material)).push(geo); });
    const keep = []; g.traverse((o) => { if (o.isMesh && o.material.map) keep.push(o); });
    keep.forEach((o) => { o.updateMatrixWorld(true); o.matrix.copy(o.matrixWorld); o.matrixAutoUpdate = false; });
    g.clear(); g.position.set(0, 0, 0); g.rotation.set(0, 0, 0);
    for (const [m, list] of buckets) { const mesh = new THREE.Mesh(mergeGeometries(list), m); mesh.castShadow = mesh.receiveShadow = true; g.add(mesh); }
    keep.forEach((o) => g.add(o));
  }

  // ---------- grid ----------
  const world = new THREE.Group(); sc.add(world);
  const streets = new THREE.Group(); world.add(streets);
  const gr = new THREE.Mesh(new THREE.PlaneGeometry(4000, 4000), mat.ground); gr.rotation.x = -Math.PI / 2; gr.receiveShadow = true; world.add(gr);
  // Lots fill a square spiral from the centre; streets run between every lot.
  const lotPos = (i) => { const [x, z] = spiral(i); return new THREE.Vector3(x * PITCH, 0, z * PITCH); };
  let ring = -1;
  const bounds = new THREE.Vector2(100, 100);
  function layout(n) {
    const want = Math.max(1, ringOf(Math.max(0, n - 1)));
    if (want === ring) return; ring = want;
    streets.clear();
    const half = (ring + 0.5) * PITCH, len = 2 * half + 40;
    const plane = (w, h, x, z, y) => { const s = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat.street); s.rotation.x = -Math.PI / 2; s.position.set(x, y, z); s.receiveShadow = true; streets.add(s); };
    for (let i = -ring; i <= ring + 1; i++) { const c = (i - 0.5) * PITCH; plane(PITCH - LOT, len, c, 0, 0.02); plane(len, PITCH - LOT, 0, c, 0.025); }
    for (let k = 0; k < (2 * ring + 1) * 10; k++) { const rr = RAND('t' + k), along = (rr() * 2 - 1) * half, line = (Math.floor(rr() * (2 * ring + 2)) - ring - 0.5) * PITCH + (rr() > 0.5 ? 2.2 : -2.2); if (rr() > 0.5) tree(streets, line, along, 0.8); else tree(streets, along, line, 0.8); }
    bounds.set(half + 20, half + 20);
  }

  // ---------- labels ----------
  const mkLabel = (text, cls) => { const d = document.createElement('button'); d.type = 'button'; d.className = 'lb ' + (cls || ''); d.textContent = text; labelsEl.appendChild(d); return d; };

  const lots = new Map(); // name -> lot
  const freeLots = [];
  const clickables = [];
  function refreshFree() {
    freeLots.forEach((f) => { world.remove(f.mesh); f.lab.remove(); }); freeLots.length = 0;
    const used = new Set([...lots.values()].map((l) => l.lot));
    let next = used.size ? Math.max(...used) + 1 : 0;
    for (let k = 0; k < FREE_LOTS; k++, next++) {
      const p = lotPos(next), m = new THREE.Mesh(new THREE.PlaneGeometry(LOT, LOT), mat.free);
      m.rotation.x = -Math.PI / 2; m.position.set(p.x, 0.05, p.z); world.add(m);
      const lab = mkLabel('+ free lot', 'free'); lab.tabIndex = -1; lab.onclick = () => onSelect(null, 'free');
      freeLots.push({ mesh: m, lab, p, top: 0.5 });
    }
    layout(next);
  }

  function add(b, grow) {
    if (lots.has(b.name)) return;
    const p = lotPos(b.lot), g = build(b); g.position.copy(p); world.add(g);
    g.traverse((o) => { if (o.isMesh) o.userData.name = b.name; });
    const lab = mkLabel(b.displayName || b.name); lab.onclick = () => select(b.name, true);
    lots.set(b.name, { ...b, g, p, top: g.userData.top, lab, grow: grow && !still ? 0 : null });
    if (grow && !still) g.scale.y = 0.01;
    clickables.push(g); refreshFree();
  }
  let framed = false;
  function setRepos(list) { list.forEach((b) => add(b, false)); refreshFree();
    if (!framed && lots.size) { framed = true; const n = Math.max(...[...lots.values()].map((l) => l.lot)) + 1 + FREE_LOTS, r = ringOf(n - 1); target.set(0, 0, 0); dist = distGoal = Math.min(MAX_D - 20, 80 + r * 45); } }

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
  function pick(e) { const rc = cv.getBoundingClientRect(); mv.set((e.clientX - rc.left) / rc.width * 2 - 1, -(e.clientY - rc.top) / rc.height * 2 + 1); ray.setFromCamera(mv, cam); const h = ray.intersectObjects(clickables, true)[0]; select(h ? h.object.userData.name : null, true); }
  function flyTo(L) { const d = Math.max(52, L.top * 2.6), to = new THREE.Vector3(L.p.x, Math.min(L.top * 0.45, 14), L.p.z); if (innerWidth > 720) to.addScaledVector(new THREE.Vector3(Math.cos(yaw), 0, -Math.sin(yaw)), d * 0.22); if (still) { target.copy(to); dist = distGoal = d; return; } fly = { from: target.clone(), to, d0: dist, d1: d, t: 0 }; }
  let sel = null;
  function select(name, doFly) { lots.forEach((l) => l.lab.classList.remove('sel')); sel = name && lots.get(name) || null; if (sel) { sel.lab.classList.add('sel'); if (doFly) flyTo(sel); } onSelect(sel ? sel.name : null); }

  function setNight(night) {
    const bg = night ? '#101214' : '#e7e4de'; sc.background = new THREE.Color(bg); sc.fog = new THREE.Fog(bg, 180, 520);
    hemi.intensity = night ? 0.5 : 1.9; sun.intensity = night ? 0.35 : 2.2; sun.color.set(night ? '#8fa3b5' : '#fff4e6');
    mat.lit.emissiveIntensity = night ? 1.3 : 0;
    mat.conc.color.set(night ? '#6b6862' : '#bdb8ae'); mat.conc2.color.set(night ? '#5e5b56' : '#cac5bc');
    mat.ground.color.set(night ? '#2a2d30' : '#b9b4aa'); mat.street.color.set(night ? '#1d2023' : '#7a756c'); mat.walk.color.set(night ? '#383b3e' : '#cfcac1');
  }
  setNight(false);

  // ---------- loop ----------
  const resize = () => { const w = container.clientWidth, h = container.clientHeight; r.setSize(w, h, false); cam.aspect = w / h; cam.updateProjectionMatrix(); };
  const ro = new ResizeObserver(resize); ro.observe(container); resize();
  const v = new THREE.Vector3(); let last = performance.now(), raf = 0;
  const place = (lab, p, top, scaleY) => { v.set(p.x, top * scaleY + 2.2, p.z).project(cam); const d = cam.position.distanceTo(p), vis = v.z < 1 && d < 260; lab.style.display = vis ? '' : 'none'; if (vis) { lab.style.transform = `translate(${(v.x + 1) / 2 * container.clientWidth}px,${(1 - v.y) / 2 * container.clientHeight}px) translate(-50%,-100%)`; lab.style.opacity = String(Math.max(0.2, Math.min(1, (260 - d) / 90))); } };
  function loop(now) {
    const dt = Math.min(0.05, (now - last) / 1000); last = now;
    const sp = dist * 0.9 * dt;
    if (keys['+'] || keys['=']) distGoal = Math.max(MIN_D, distGoal * Math.exp(-dt * 1.5)); if (keys['-']) distGoal = Math.min(MAX_D, distGoal * Math.exp(dt * 1.5));
    if (keys.w || keys.arrowup) pan(0, -sp); if (keys.s || keys.arrowdown) pan(0, sp); if (keys.a) pan(-sp, 0); if (keys.d) pan(sp, 0);
    if (keys.arrowleft || keys.q) yaw += dt * 1.2; if (keys.arrowright || keys.e) yaw -= dt * 1.2;
    if (fly) { fly.t = Math.min(1, fly.t + dt * 1.1); const k = 1 - Math.pow(1 - fly.t, 3); target.lerpVectors(fly.from, fly.to, k); dist = fly.d0 + (fly.d1 - fly.d0) * k; if (fly.t >= 1) { distGoal = dist; fly = null; } }
    else if (Math.abs(distGoal - dist) > 0.01) dist += (distGoal - dist) * (still ? 1 : 1 - Math.exp(-dt * 9));
    camUpdate(); sun.position.set(target.x - 50, 200, target.z + 40); sun.target.position.copy(target);
    lots.forEach((l) => { if (l.grow != null) { l.grow = Math.min(1, l.grow + dt * 0.45); l.g.scale.y = Math.max(0.01, 1 - Math.pow(1 - l.grow, 3)); if (l.grow >= 1) l.grow = null; } place(l.lab, l.p, l.top, l.g.scale.y); });
    freeLots.forEach((f) => place(f.lab, f.p, f.top, 1));
    r.render(sc, cam); raf = requestAnimationFrame(loop);
  }
  raf = requestAnimationFrame(loop);

  return {
    setRepos, add: (b) => add(b, true), select, setNight,
    dispose() { cancelAnimationFrame(raf); ro.disconnect(); removeEventListener('keydown', kd); removeEventListener('keyup', ku); r.dispose(); cv.remove(); labelsEl.innerHTML = ''; },
  };
}
