// What the security game adds around one building: the pieces of its protections, the outline of
// the lot, the beacon and the intruder. Only its owner sees it. Coordinates are the lot's own:
// the gate is at z = 7.5 and the street beyond it.
import * as THREE from 'three';

const STREET = [-9.5, 15], DOOR = [1, 10.6], INSIDE = [[1, 6.6], [6.4, 6.2], [6.4, 0]];
const PATHS = {
  arrive: [STREET, DOOR],
  enter: [DOOR, ...INSIDE],
  leave: [DOOR, STREET],
  escape: [...[...INSIDE].reverse(), DOOR, STREET],
  replay: [STREET, DOOR, ...INSIDE],
};
const SPEED = 4.5, EDGE = 7.8, REST = 1.6; // metres a second; half a lot; seconds between two replays

export function createSecurityLayer(still) {
  const group = new THREE.Group(); group.visible = false;
  const solid = (color) => new THREE.MeshStandardMaterial({ color, roughness: 0.85 }), glow = (color, o) => new THREE.MeshBasicMaterial({ color, ...o });
  const mat = {
    dark: solid('#1f2224'), stone: solid('#dcd8d0'), steel: solid('#5a6b7a'), guard: solid('#e7e4de'),
    thief: new THREE.MeshStandardMaterial({ color: '#e2531f', roughness: 0.8, emissive: '#e2531f', emissiveIntensity: 0.35 }),
    ring: glow('#e2531f', { side: THREE.DoubleSide }), eye: glow('#4fb394'), light: glow('#f2b35c'),
    ghost: glow('#e2531f', { transparent: true, opacity: 0.4, depthWrite: false }),
    cone: glow('#e2531f', { transparent: true, opacity: 0.22, depthWrite: false, side: THREE.DoubleSide }),
    edge: glow('#e2531f'), beacon: glow('#e2531f'), trail: glow('#e2531f'),
  };
  const box = (p, w, h, d, m, x, y, z) => { const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); o.position.set(x, y + h / 2, z); o.castShadow = m.isMeshStandardMaterial; p.add(o); return o; };
  const part = () => { const g = new THREE.Group(); g.visible = false; group.add(g); return g; };

  function person(m) {
    const g = new THREE.Group(), legs = [-0.23, 0.23].map((x) => { const hip = new THREE.Group(); hip.position.set(x, 1.1, 0); box(hip, 0.3, 1.1, 0.34, mat.dark, 0, -1.1, 0); g.add(hip); return hip; });
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.5, 1.2, 6), m); body.position.y = 1.68; body.castShadow = true; g.add(body);
    for (const x of [-0.58, 0.58]) box(g, 0.2, 1.1, 0.24, m, x, 1.12, 0.08);
    const head = new THREE.Mesh(new THREE.IcosahedronGeometry(0.38, 1), m); head.position.y = 2.6; head.castShadow = true; g.add(head);
    box(g, 0.4, 0.18, 0.12, mat.dark, 0, 2.5, 0.31);
    return { g, legs };
  }

  // ---------- pieces, one per protection ----------
  const pieces = {
    camera(g) { box(g, 0.16, 3.4, 0.16, mat.dark, 7, 0.2, 7); const o = new THREE.Group(); o.position.set(7, 3.7, 7); o.rotation.y = -0.6; box(o, 0.5, 0.45, 1.1, mat.stone, 0, -0.2, 0.3); const e = new THREE.Mesh(new THREE.SphereGeometry(0.17, 10, 8), mat.eye); e.position.set(0, 0.03, 0.9); o.add(e); g.add(o); },
    gate(g) { box(g, 4, 1.8, 0.24, mat.steel, 1, 0.2, 7.75); for (let i = 0; i < 4; i++) box(g, 0.08, 1.8, 0.1, mat.dark, -0.5 + i, 0.2, 7.9); },
    intercom(g) { box(g, 0.7, 1.7, 0.5, mat.dark, -1.8, 0.2, 8.1); box(g, 0.4, 0.3, 0.06, mat.eye, -1.8, 1.25, 8.36); },
    patrol(g) { const { g: p } = person(mat.guard); p.position.set(-4.6, 0.2, 9.2); p.rotation.y = -0.5; box(p, 0.16, 0.16, 0.5, mat.light, 0.58, 1.1, 0.4); g.add(p); },
  };
  const built = {}, ghosts = {};
  for (const [id, make] of Object.entries(pieces)) {
    make(built[id] = part()); make(ghosts[id] = part());
    ghosts[id].traverse((o) => { if (o.isMesh) { o.material = mat.ghost; o.castShadow = false; } });
  }
  // What the camera sees once someone is out there.
  const cone = part(); { const shape = new THREE.CircleGeometry(12, 16, Math.PI + 0.1, 0.8), o = new THREE.Mesh(shape, mat.cone); o.rotation.x = Math.PI / 2; o.position.set(7, 0.34, 7.4); cone.add(o); }

  // ---------- outline and beacon ----------
  const edge = part(); for (const s of [-1, 1]) { box(edge, EDGE * 2 + 0.35, 0.08, 0.35, mat.edge, 0, 0.24, s * EDGE); box(edge, 0.35, 0.08, EDGE * 2 - 0.35, mat.edge, s * EDGE, 0.24, 0); }
  const works = part(); for (const s of [-1, 1]) for (let i = -4; i <= 4; i++) { box(works, 1, 0.08, 0.35, mat.edge, i * 1.85, 0.24, s * EDGE); box(works, 0.35, 0.08, 1, mat.edge, s * EDGE, 0.24, i * 1.85); }
  const beacon = part(); box(beacon, 0.16, 4, 0.16, mat.beacon, 0, 0, 0); { const d = new THREE.Mesh(new THREE.OctahedronGeometry(0.9), mat.beacon); d.position.y = 4.8; beacon.add(d); }

  // ---------- the intruder ----------
  const thief = person(mat.thief); thief.g.visible = false; group.add(thief.g);
  const ring = new THREE.Mesh(new THREE.RingGeometry(1, 1.22, 40), mat.ring); ring.rotation.x = -Math.PI / 2; ring.position.y = 0.12; thief.g.add(ring);
  const trail = part();
  { const p = PATHS.replay; for (let i = 0; i < p.length - 1; i++) { const [a, b] = [p[i], p[i + 1]], L = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.floor(L / 1.5); for (let k = 0; k < n; k++) { const t = (k + 0.5) / n, o = box(trail, 0.26, 0.06, 0.8, mat.trail, a[0] + (b[0] - a[0]) * t, 0.26, a[1] + (b[1] - a[1]) * t); o.rotation.y = Math.atan2(b[0] - a[0], b[1] - a[1]); } } }

  let walk = null, act = null; // walk: { path, name, length, at, rest }
  const length = (p) => p.reduce((s, q, i) => (i ? s + Math.hypot(q[0] - p[i - 1][0], q[1] - p[i - 1][1]) : 0), 0);
  function stand(path, at) {
    let i = 1; while (i < path.length - 1) { const L = Math.hypot(path[i][0] - path[i - 1][0], path[i][1] - path[i - 1][1]); if (at <= L) break; at -= L; i++; }
    const [a, b] = [path[i - 1], path[i]], L = Math.hypot(b[0] - a[0], b[1] - a[1]), t = Math.min(1, at / L);
    thief.g.position.set(a[0] + (b[0] - a[0]) * t, 0.2, a[1] + (b[1] - a[1]) * t); thief.g.rotation.y = Math.atan2(b[0] - a[0], b[1] - a[1]);
  }
  const pose = (a) => { thief.legs[0].rotation.x = a; thief.legs[1].rotation.x = -a; };
  function send(name) {
    if (name === act) return; act = name;
    if (!name) { walk = null; thief.g.visible = false; return; }
    const path = PATHS[name]; walk = { name, path, length: length(path), at: 0, rest: 0 };
    thief.g.visible = true; pose(0); stand(path, 0);
    if (still) { stand(path, walk.length); if (name === 'leave' || name === 'escape') thief.g.visible = false; walk = null; }
  }

  return {
    group,
    /** { have, next, outline: color | null, works, thief: 'arrive' | 'enter' | 'leave' | 'escape' | 'replay' | null, top } or null to hide everything */
    set(v) {
      group.visible = !!v; if (!v) { send(null); return; }
      for (const id of Object.keys(pieces)) { built[id].visible = v.have.includes(id); ghosts[id].visible = v.next === id; }
      edge.visible = !!v.outline && !v.works; works.visible = !!v.outline && v.works;
      if (v.outline) mat.edge.color.set(v.outline);
      const alarm = v.thief === 'arrive' || v.thief === 'enter';
      beacon.visible = alarm; beacon.position.set(0, v.top + 0.6, 0);
      cone.visible = alarm && built.camera.visible; mat.eye.color.set(alarm ? '#e2531f' : '#4fb394');
      trail.visible = v.thief === 'replay';
      send(v.thief);
    },
    /** Moves the intruder. True while something moved. */
    tick(dt) {
      if (!walk) return false;
      if (walk.at >= walk.length) {
        if (walk.name !== 'replay') { if (walk.name === 'leave' || walk.name === 'escape') thief.g.visible = false; pose(0); walk = null; return true; }
        walk.rest += dt; if (walk.rest < REST) return false; walk.rest = 0; walk.at = 0;
      }
      walk.at = Math.min(walk.length, walk.at + SPEED * dt); stand(walk.path, walk.at); pose(walk.at < walk.length ? Math.sin(walk.at * 2.6) * 0.6 : 0);
      return true;
    },
    dispose() { group.traverse((o) => { if (o.isMesh) o.geometry.dispose(); }); Object.values(mat).forEach((m) => m.dispose()); },
  };
}
