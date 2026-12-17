// Three.js city. Each repo is a Concreto building on a lot of a growing grid.
import * as THREE from 'three';
import { spiral, ringOf } from '../lib/layout.mjs';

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
    free: new THREE.MeshBasicMaterial({ color: '#858076', transparent: true, opacity: 0.22 }),
  };
  const cob = (() => { const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d'); g.fillStyle = '#2b3238'; g.fillRect(0, 0, 64, 64); g.fillStyle = '#d9d5ce'; for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) g.fillRect(i * 16 + 3, j * 16 + 3, 10, 10); const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.repeat.set(5, 2.2); return t; })();

  const B = (w, h, d, m, x, y, z, p) => { const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); o.position.set(x, y + h / 2, z); o.castShadow = o.receiveShadow = true; p.add(o); return o; };
  const band = (g, w, d, y, h, lit) => B(w - 0.3, h, d - 0.3, lit ? mat.lit : mat.glass, 0, y, 0, g);
  const tree = (g, x, z, s = 1) => { B(0.25, 1.4 * s, 0.25, mat.trunk, x, 0, z, g); const c = new THREE.Mesh(new THREE.IcosahedronGeometry(1.1 * s, 0), mat.tree); c.position.set(x, 2.2 * s, z); c.castShadow = true; g.add(c); };
  const gate = (g, x, z, w) => { for (let i = 0; i <= w / 0.35; i++) B(0.06, 1.5, 0.06, mat.frame, x - w / 2 + i * 0.35, 0, z, g); B(w, 0.08, 0.08, mat.frame, x, 1.45, z, g); };
  const wall = (g, w, d) => { B(w, 1.1, 0.25, mat.conc, 0, 0, d / 2, g); B(0.25, 1.1, d, mat.conc, -w / 2, 0, 0, g); B(0.25, 1.1, d, mat.conc, w / 2, 0, 0, g); B(w, 1.1, 0.25, mat.conc, 0, 0, -d / 2, g); };

  function build(kind, name, stars) {
    const g = new THREE.Group(), rnd = RAND(name); let top = 4;
    B(LOT, 0.2, LOT, mat.walk, 0, 0, 0, g);
    if (kind === 'casa') { B(8, 3, 6, mat.conc, -1, 0, -1, g); band(g, 8.4, 6.4, 0.6, 1.8, rnd() > 0.5).position.x = -1; B(10, 0.4, 7.6, mat.conc2, -1, 3, -1, g); B(1.6, 1, 1.4, mat.conc2, 1.5, 3.4, -2, g); B(4, 0.12, 4, mat.lawn, 4.5, 0.2, 3.5, g); tree(g, 5, 4); wall(g, LOT - 1, LOT - 1); gate(g, -1, 7.4, 3); top = 4.4; }
    if (kind === 'sobrado') { B(9, 3, 6, mat.conc, -1, 0, 0, g); band(g, 9.4, 6.4, 0.5, 2, rnd() > 0.4).position.x = -1; B(9.6, 3, 6.4, mat.conc2, 0, 3, -0.6, g); const pc = new THREE.Mesh(new THREE.PlaneGeometry(5, 2.2), new THREE.MeshStandardMaterial({ map: cob, roughness: 0.9 })); pc.position.set(-1.6, 4.5, 2.62); g.add(pc); band(g, 9.95, 6.8, 3.6, 1.8, rnd() > 0.3).position.set(1.6, 4.5, -0.6); for (let i = 0; i < 7; i++) B(0.12, 2.8, 0.7, mat.conc, 4.9, 3.1, -3.4 + i * 0.95, g); wall(g, LOT - 1, LOT - 1); gate(g, 1, 7.4, 3.6); tree(g, 5.5, 5); top = 6.4; }
    if (kind === 'predio') { for (const [x, z] of [[-3, -2.5], [3, -2.5], [-3, 2.5], [3, 2.5]]) B(0.5, 2.6, 0.5, mat.conc, x, 0, z, g); B(4, 2.4, 3, mat.glass, 0, 0, 0, g); const n = 4 + Math.floor(rnd() * 3); for (let k = 0; k < n; k++) { const y = 2.6 + k * 3; B(8, 0.6, 7, mat.conc, 0, y, 0, g); band(g, 8, 7, y + 0.6, 2.4, rnd() > 0.45); for (let i = 0; i < 8; i++) B(0.8, 2.4, 0.12, mat.conc2, -3.5 + i, y + 0.6, 3.6, g); } top = 2.6 + n * 3; B(8, 0.5, 7, mat.conc, 0, top, 0, g); B(2, 1.4, 1.6, mat.conc2, -2, top + 0.5, -2, g); top += 1; tree(g, -6, 5); tree(g, 6, -5); }
    if (kind === 'condominio') { for (const x of [-4.5, 0, 4.5]) { const h = 3 + Math.floor(rnd() * 2) * 3; B(3.8, h, 9, mat.conc, x, 0, -1, g); for (let y = 0.6; y < h - 0.4; y += 3) band(g, 4.2, 9.4, y, 1.9, rnd() > 0.4).position.x = x; top = Math.max(top, h); } B(2.4, 2.2, 2, mat.conc2, 4.5, 0, 5.6, g); wall(g, LOT - 1, LOT - 1); tree(g, -5.5, 5.5); tree(g, -2.5, 5.5); }
    if (kind === 'arranha') { B(12, 3, 12, mat.conc2, 0, 0, 0, g); band(g, 12, 12, 0.4, 2.2, true); const n = Math.min(22, 10 + Math.floor(Math.log10(Math.max(stars, 5000) / 5000 + 1) * 10)); for (let k = 0; k < n; k++) { const y = 3 + k * 2.4; B(6.6, 0.5, 6.6, mat.conc, 0, y, 0, g); band(g, 6.6, 6.6, y + 0.5, 1.9, rnd() > 0.4); } top = 3 + n * 2.4; B(5, 1.2, 5, mat.conc2, 0, top, 0, g); B(0.15, 5, 0.15, mat.frame, 0, top + 1.2, 0, g); const a = new THREE.Mesh(new THREE.SphereGeometry(0.3, 8, 6), M('#e2531f', { emissive: new THREE.Color('#e2531f'), emissiveIntensity: 0.6 })); a.position.set(0, top + 6.4, 0); g.add(a); top += 6; tree(g, -7, 7); tree(g, 7, 7); }
    g.userData.top = top; return g;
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
    const p = lotPos(b.lot), g = build(b.kind, b.name, b.stars); g.position.copy(p); world.add(g);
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
