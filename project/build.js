// Geometry and materials: tower, surroundings and the furnished floor plate.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { W, D, TERR, units, toXZ, layout } from './plan.js';

export const FH = 3.2;
let seed = 7;
export const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const range = (a, b) => a + rnd() * (b - a);

function canvasTex(w, h, draw, repeat = true) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}
const woodTex = () => canvasTex(1024, 1024, (g, w, h) => {
  const rows = 8, rh = h / rows;
  for (let r = 0; r < rows; r++) {
    let x = -rnd() * 300;
    while (x < w) {
      const len = range(300, 520), l = range(33, 45);
      g.fillStyle = `hsl(${range(24, 30)} ${range(28, 36)}% ${l + 6}%)`; g.fillRect(x, r * rh, len, rh);
      for (let i = 0; i < 26; i++) {
        g.strokeStyle = `hsla(20 45% ${l - range(6, 16)}% / .28)`; g.beginPath();
        const y = r * rh + rnd() * rh; g.moveTo(x, y); g.bezierCurveTo(x + len * .3, y + range(-5, 5), x + len * .6, y + range(-5, 5), x + len, y); g.stroke();
      }
      g.fillStyle = 'rgba(30,14,6,.55)'; g.fillRect(x, r * rh, 2, rh); x += len;
    }
    g.fillStyle = 'rgba(30,14,6,.55)'; g.fillRect(0, r * rh, w, 2);
  }
});
const weaveTex = (a, b) => canvasTex(256, 256, (g, w, h) => {
  g.fillStyle = a; g.fillRect(0, 0, w, h);
  for (let i = 0; i < 9000; i++) { g.fillStyle = rnd() > .5 ? b : 'rgba(255,255,255,.16)'; g.globalAlpha = range(.1, .45); g.fillRect(rnd() * w, rnd() * h, range(2, 6), 1.4); }
});
const stoneTex = () => canvasTex(512, 512, (g, w, h) => {
  g.fillStyle = '#e9e5dc'; g.fillRect(0, 0, w, h);
  for (let i = 0; i < 26; i++) {
    g.strokeStyle = `rgba(120,110,98,${range(.05, .2)})`; g.lineWidth = range(.6, 3); g.beginPath();
    let x = rnd() * w, y = rnd() * h; g.moveTo(x, y);
    for (let k = 0; k < 7; k++) g.lineTo(x += range(-20, 90), y += range(-50, 70)); g.stroke();
  }
});

export function makeMaterials() {
  const s = (color, roughness = .8, o = {}) => new THREE.MeshStandardMaterial({ color, roughness, ...o });
  return {
    cream: s('#efe8d9', .85), white: s('#fbf7ee', .7), khaki: s('#bab28d', .85), trim: s('#fffaf0', .6), sand: s('#c4a47c', .8),
    glass: s('#56707a', .12, { metalness: .55 }), pane: s('#cfe3e6', .05, { transparent: true, opacity: .1, depthWrite: false }),
    rail: s('#cfe0de', .08, { transparent: true, opacity: .28, depthWrite: false }),
    wall: s('#f1ebdf', .92), ceiling: s('#fbf8f2', .95), wood: s('#ffffff', .42, { map: woodTex() }), deck: s('#9a7a58', .7),
    oak: s('#ab8a66', .55), walnut: s('#5b3a26', .45), stone: s('#ffffff', .25, { map: stoneTex() }), tile: s('#c9cfca', .35),
    sofa: s('#ffffff', .95, { map: weaveTex('#8d9290', '#5f6564') }), cloud: s('#ffffff', 1, { map: weaveTex('#eee5d3', '#cfc1a8') }),
    clay: s('#a85f42', .85), rug: s('#ffffff', 1, { map: weaveTex('#dccfb6', '#a8977a') }), linen: s('#f6f2ea', .95), throw: s('#2f5a58', .95),
    bronze: s('#a8744a', .3, { metalness: .85 }), dark: s('#24211e', .5), leaf: s('#58794a', .7, { side: THREE.DoubleSide }), pot: s('#d8cdbb', .8),
    curtain: s('#cdb692', .95), water: s('#2c9fc0', .06, { metalness: .1 }), lamp: s('#fff1d6', .6, { emissive: '#ffc983', emissiveIntensity: 0 }),
    art: s('#1f6463', .8), screen: s('#101214', .15), lobby: s('#bdb3a2', .4),
  };
}

// Collects simple solids by material, then merges each material into one mesh.
class Bld {
  constructor() { this.g = {}; }
  add(m, geo, x, y, z, ry = 0) {
    if (geo.index) geo = geo.toNonIndexed();
    if (ry) geo.rotateY(ry);
    geo.translate(x, y, z);
    const p = geo.attributes.position, n = geo.attributes.normal, uv = geo.attributes.uv;
    for (let i = 0; i < p.count; i++)
      Math.abs(n.getY(i)) > .5 ? uv.setXY(i, p.getX(i) * .42, p.getZ(i) * .42) : uv.setXY(i, (p.getX(i) + p.getZ(i)) * .42, p.getY(i) * .42);
    (this.g[m] ??= []).push(geo);
  }
  // y is the underside of the box
  box(m, x, y, z, w, h, d, r = 0, ry = 0) {
    r = Math.min(r, w / 2.05, h / 2.05, d / 2.05);
    this.add(m, r > .004 ? new RoundedBoxGeometry(w, h, d, 3, r) : new THREE.BoxGeometry(w, h, d), x, y + h / 2, z, ry);
  }
  cyl(m, x, y, z, r, h, r2 = r, seg = 24) { this.add(m, new THREE.CylinderGeometry(r2, r, h, seg), x, y + h / 2, z); }
  ball(m, x, y, z, r, sy = 1, det = 1) { const g = new THREE.IcosahedronGeometry(r, det); g.scale(1, sy, 1); this.add(m, g, x, y, z); }
  merged() { return Object.entries(this.g).map(([m, l]) => [m, mergeGeometries(l)]); }
  group(mats, cast = true) {
    const o = new THREE.Group();
    for (const [m, g] of this.merged()) {
      const e = new THREE.Mesh(g, mats[m]); const see = mats[m].transparent || m === 'lamp';
      e.castShadow = cast && !see; e.receiveShadow = !see; o.add(e);
    }
    return o;
  }
}

/* ---------- tower: DwellHunt's own design. Curved white floors that move in and out like a wave, planted edges, bronze fins. ---------- */
const longBays = [], sideBays = [];
{ const a = W / 2 - TERR, n = 10; for (let i = 0; i < n; i++) longBays.push(-a + (i + .5) * 2 * a / n);
  const b = D / 2 - TERR, m = 6; for (let i = 0; i < m; i++) sideBays.push(-b + (i + .5) * 2 * b / m); }
const EX = W / 2 + 2.6, EZ = D / 2 + 2.6, ER = 6.2;
/** How far the edge of floor f reaches, along x and z. Never less than the homes need. */
export const wave = f => [1.035 + .05 * Math.sin(f * .3), 1.045 + .06 * Math.sin(f * .3 + 2.1)];
const curve = (S, x, z, r) => { const s = new S(); s.absarc(x - r, z - r, r, 0, Math.PI / 2); s.absarc(-x + r, z - r, r, Math.PI / 2, Math.PI); s.absarc(-x + r, -z + r, r, Math.PI, Math.PI * 1.5); s.absarc(x - r, -z + r, r, Math.PI * 1.5, Math.PI * 2); s.closePath(); return s; };
// a rounded slab of height h, or only its rim when t (the rim's thickness) is given
function slab(x, z, r, h, t = 0) {
  const s = curve(THREE.Shape, x, z, r); if (t) s.holes.push(curve(THREE.Path, x - t, z - t, r - t));
  const g = new THREE.ExtrudeGeometry(s, { depth: h, bevelEnabled: false, curveSegments: 10 }); g.rotateX(-Math.PI / 2); return g;
}
// the curved edge of one floor: slab, bronze line, glass rail and planting. odd: which places are planted
function edge(b, odd) {
  b.add('trim', slab(EX, EZ, ER, .4), 0, -.24, 0); b.add('sand', slab(EX - .12, EZ - .12, ER - .12, .1), 0, -.34, 0);
  b.add('rail', slab(EX - .15, EZ - .15, ER - .15, .95, .05), 0, .16, 0); b.add('trim', slab(EX - .12, EZ - .12, ER - .12, .06, .11), 0, 1.1, 0);
  const plant = (x, z, w, d) => { b.box('pot', x, .14, z, w, .5, d); const n = Math.round(Math.max(w, d) / .95); for (let i = 0; i < n; i++) { const q = (i + .5) / n - .5; b.ball('leaf', x + (w > d ? q * w : 0), .85 + (i % 3) * .1, z + (w > d ? 0 : q * d), .52 + (i % 2) * .14, .8); } };
  for (const s of [-1, 1]) {
    plant((odd ? -7.2 : 6.6) * s, s * (EZ - .95), 6.4, .8); plant((odd ? 6 : -9) * s, s * (EZ - .95), 2.8, .8); plant(s * (EX - .95), (odd ? 3 : -3.4) * s, .8, 4.6);
  }
}

function floorGeometry(odd) {
  const b = new Bld(), X = W / 2, Z = D / 2, a = X - TERR, c = Z - TERR, bw = 2 * a / 10, sw = 2 * c / 6;
  b.box('glass', 0, .16, 0, 2 * a - .3, FH - .5, D - .7); b.box('glass', 0, .16, 0, W - .7, FH - .5, 2 * c - .3);
  for (const s of [-1, 1]) {
    longBays.forEach((x, i) => {
      if (i % 5 === (odd ? 1 : 3)) b.box('sand', x * s, .16, s * (Z - .16), bw, FH - .5, .3);
      else b.box('trim', x * s, .16, s * (Z - .28), .07, FH - .5, .1);
      b.box('bronze', (x - bw / 2) * s, .16, s * (Z - .02), .1, FH - .5, .62);
    });
    b.box('bronze', a * s, .16, s * (Z - .02), .1, FH - .5, .62);
    sideBays.forEach((z, i) => {
      if (i % 3 === (odd ? 0 : 1)) b.box('sand', s * (X - .16), .16, z * s, .3, FH - .5, sw); else b.box('trim', s * (X - .28), .16, z * s, .1, FH - .5, .07);
      b.box('bronze', s * (X - .02), .16, (z - sw / 2) * s, .62, FH - .5, .1);
    });
    b.box('bronze', s * (X - .02), .16, c * s, .62, FH - .5, .1);
    for (const t of [-1, 1]) b.cyl('trim', s * (X - .45), .1, t * (Z - .45), .26, FH - .4, .26, 14);   // corner terraces: one round column
  }
  const e = new Bld(); edge(e, odd);
  return [...b.merged().map(p => [...p, false]), ...e.merged().map(p => [...p, true])];
}

// Lit window panes for the whole tower, a random share of them, shown at night.
function litWindows(first, last) {
  const list = [];
  for (let f = first; f <= last; f++) for (const s of [-1, 1]) {
    longBays.forEach(x => rnd() < .5 && list.push([f, x, s * (D / 2 - .33), s > 0 ? 0 : Math.PI, 2.2]));
    sideBays.forEach(z => rnd() < .5 && list.push([f, s * (W / 2 - .33), z, s * Math.PI / 2, 2.2]));
  }
  return list;
}

export function makeTower(mats, first, last) {
  const g = new THREE.Group(), n = last - first + 1, layers = [];
  for (const odd of [0, 1]) for (const [m, geo, rim] of floorGeometry(odd)) {
    const e = new THREE.InstancedMesh(geo, mats[m], n); e.castShadow = e.receiveShadow = !mats[m].transparent; e.frustumCulled = false; layers.push({ e, odd, rim }); g.add(e);
  }
  const lits = litWindows(first, last);
  const litMat = new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false, toneMapped: false });
  const lit = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 2.4), litMat, lits.length); lit.frustumCulled = false;
  const col = new THREE.Color(); lits.forEach((l, i) => lit.setColorAt(i, col.setHSL(range(.07, .12), .8, range(.42, .68)))); g.add(lit);

  const glowMat = new THREE.MeshBasicMaterial({ color: '#ffd592', transparent: true, opacity: 0, depthWrite: false, toneMapped: false });
  const glow = new THREE.Mesh(new THREE.BoxGeometry(W - .62, FH - .5, D - 2 * TERR - .1), glowMat);
  const glow2 = new THREE.Mesh(new THREE.BoxGeometry(W - 2 * TERR - .1, FH - .5, D - .62), glowMat); g.add(glow, glow2);

  // lower floors: two curved garden levels on round columns, and a pool with a curved edge
  const p = new Bld(), base = (first - 1) * FH, tree = (x, y, z, r) => { p.cyl('walnut', x, y, z, .16, r * 1.3); p.ball('leaf', x, y + r * 1.7, z, r, .85, 2); };
  p.add('sand', slab(EX + 6, EZ + 6, 11, 4.4), 0, 0, 0); p.add('trim', slab(EX + 7, EZ + 7, 12, .6), 0, 4.4, 0); p.add('rail', slab(EX + 6.8, EZ + 6.8, 11.8, 1, .06), 0, 5, 0);
  p.add('glass', slab(EX + .5, EZ + .5, 6.5, base - 10.6), 0, 5, 0); p.add('trim', slab(EX + 2.6, EZ + 2.6, 8.6, .55), 0, base - 5.6, 0); p.add('glass', slab(EX - 3.4, EZ - 3.4, 3, 4.8), 0, base - 5.1, 0);
  const round = (x, z, n, f) => { for (let i = 0; i < n; i++) { const a = (i + .5) / n * Math.PI * 2, c = Math.cos(a), s = Math.sin(a), q = 1 / (Math.abs(c) ** 4 + Math.abs(s) ** 4) ** .25; f(x * c * q, z * s * q, i); } };
  round(EX + .9, EZ + .9, 26, (x, z) => p.cyl('trim', x, base - 5.1, z, .34, 4.9, .34, 14)); round(EX + 5.2, EZ + 5.2, 34, (x, z) => p.box('bronze', x, .6, z + Math.sign(z) * .5, .14, 3.5, .5));
  round(EX + 4.6, EZ + 4.6, 22, (x, z, i) => i % 4 ? p.ball('leaf', x, 5.7, z, 1 + (i % 3) * .25, .75) : tree(x, 5, z, 1.7));
  const px = -14, pz = 42;
  p.add('sand', slab(24, 19, 12, 4.4), px, 0, pz); p.add('deck', slab(24.6, 19.6, 12.6, .5), px, 4.4, pz); p.add('rail', slab(24.4, 19.4, 12.4, 1, .06), px, 4.9, pz);
  p.add('trim', slab(14.8, 7.4, 7.2, .12), px - 4, 4.9, pz + 1); p.add('water', slab(14, 6.6, 6.5, .2), px - 4, 4.9, pz + 1); p.add('trim', slab(4.4, 4.4, 4.3, .12), px + 17, 4.9, pz + 2); p.add('water', slab(3.8, 3.8, 3.7, .2), px + 17, 4.9, pz + 2);
  for (let i = 0; i < 9; i++) { p.box('white', px - 15 + i * 2.8, 5, pz + 11.4, .9, .3, 2.1, .1); if (i % 2) tree(px - 15 + i * 2.8, 4.9, pz + 15.4, 1.5); }
  g.add(p.group(mats));

  // top: a glass room under a wide curved roof, with trees around it
  const c = new Bld(), topTree = (x, z, r) => { c.cyl('walnut', x, .5, z, .16, r * 1.3); c.ball('leaf', x, .5 + r * 1.7, z, r, .85, 2); };
  c.add('trim', slab(EX, EZ, ER, .5), 0, 0, 0); c.add('bronze', slab(EX - .12, EZ - .12, ER - .12, .1), 0, -.1, 0); c.add('rail', slab(EX - .2, EZ - .2, ER - .2, 1.1, .05), 0, .5, 0);
  c.add('glass', slab(12.5, 7.4, 5, 4.9), 0, .5, 0); c.add('trim', slab(17, 11, 8, .5), 0, 5.4, 0); c.add('bronze', slab(16.8, 10.8, 7.8, .12), 0, 5.28, 0);
  for (let i = 0; i < 13; i++) for (const s of [-1, 1]) c.box('bronze', -9 + i * 1.5, .5, s * 7.6, .1, 4.9, .5);
  c.add('sand', slab(7, 4.6, 3.4, 4.6), 0, 5.9, 0); c.add('trim', slab(8.4, 6, 4.8, .4), 0, 10.5, 0);
  for (const s of [-1, 1]) { for (const x of [-15.4, -8, 0, 8.4, 15.2]) topTree(x, s * (EZ - 2.6), 1.35 + Math.abs(x) % 2 * .25); topTree(s * (EX - 2.4), 0, 1.6); topTree(s * (EX - 3), 5, 1.2); }
  const crown = c.group(mats); g.add(crown);

  const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), P = new THREE.Vector3(), S = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
  let key = '';
  // sel: floor in focus, bulge: how far it pushes out, hole: floor taken out, rise: how many floors are built
  function update({ sel, bulge, hole, rise, night, glowK }) {
    litMat.opacity = night * .95; lit.visible = night > .02;
    glowMat.opacity = glowK * (hole ? .5 : .8); glow.visible = glow2.visible = glowK > .01;
    const f0 = Math.round(sel); glow.position.y = glow2.position.y = (hole || f0) * FH - FH + FH / 2;
    const sg = 1 + .112 * bulge; glow.scale.set(sg, 1, sg); glow2.scale.copy(glow.scale);
    const k = [sel.toFixed(3), bulge.toFixed(3), hole, rise.toFixed(3)].join(); if (k === key) return; key = k;
    const sc = [], ys = [];
    for (let i = 0; i < n; i++) {
      const f = first + i, d = f - sel, b = 1 + bulge * .11 * Math.exp(-d * d / 2.2), r = Math.min(1, Math.max(0, (rise - f + 1) / 3)), e = 1 - (1 - r) ** 3, [wx, wz] = wave(f);
      sc[i] = f === hole || r <= 0 ? 0 : b; ys[i] = (f - 1) * FH + (1 - e) * 46; P.set(0, ys[i], 0); Q.identity();
      for (const l of layers) { const v = f % 2 === l.odd ? sc[i] : 0; l.e.setMatrixAt(i, M.compose(P, Q, S.set(l.rim ? v * wx : v, v ? 1 : 0, l.rim ? v * wz : v))); }
    }
    layers.forEach(l => l.e.instanceMatrix.needsUpdate = true);
    lits.forEach((l, i) => { const j = l[0] - first, s = sc[j]; M.compose(P.set(l[1] * s, ys[j] + 1.42, l[2] * s), Q.setFromAxisAngle(up, l[3]), S.set(s * l[4], s ? 1 : 0, 1)); lit.setMatrixAt(i, M); });
    lit.instanceMatrix.needsUpdate = true;
    const r = Math.min(1, Math.max(0, (rise - last) / 3)); crown.visible = r > 0; crown.position.y = last * FH + (1 - r) ** 3 * 46;
  }
  return { group: g, update };
}

/* ---------- surroundings: wetland canopy, houses, the Diyawanna Oya, Colombo on the horizon ---------- */
export function makeCity(mats) {
  const g = new THREE.Group();
  const ground = new THREE.Mesh(new THREE.CircleGeometry(4200, 64), new THREE.MeshStandardMaterial({ color: '#465c38', roughness: 1 }));
  ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; g.add(ground);

  const pts = [[70, -120], [150, -190], [300, -230], [420, -330], [620, -350], [820, -260], [760, -120], [560, -60], [430, 40], [470, 210], [380, 380], [230, 400], [260, 240], [280, 90], [190, -20], [90, -40]].map(p => new THREE.Vector2(p[0], -p[1]));
  const shore = new THREE.SplineCurve([...pts, pts[0]]).getPoints(140);
  const lake = new THREE.Mesh(new THREE.ShapeGeometry(new THREE.Shape(shore)), new THREE.MeshStandardMaterial({ color: '#2f6f86', roughness: .09, metalness: .35 }));
  lake.rotation.x = -Math.PI / 2; lake.position.y = .4; g.add(lake);
  const inLake = (x, z, y = -z) => { let c = false; for (let i = 0, j = shore.length - 1; i < shore.length; j = i++) { const a = shore[i], b = shore[j]; if ((a.y > y) !== (b.y > y) && x < (b.x - a.x) * (y - a.y) / (b.y - a.y) + a.x) c = !c; } return c; };
  const road = (x, z) => Math.abs(z - 92 - x * .12) < 9 || Math.abs(x + 95 - z * .2) < 7;
  const site = (x, z) => Math.abs(x) < 46 && z > -28 && z < 66;
  const spot = R => { for (;;) { const a = rnd() * Math.PI * 2, r = 34 + R * rnd() ** .72, x = Math.cos(a) * r, z = Math.sin(a) * r; if (!inLake(x, z) && !site(x, z) && !road(x, z)) return [x, z, r]; } };
  const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), P = new THREE.Vector3(), S = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0), C = new THREE.Color();
  const put = (m, i, x, y, z, a, b, c, ry) => m.setMatrixAt(i, M.compose(P.set(x, y, z), Q.setFromAxisAngle(up, ry), S.set(a, b, c)));

  const asphalt = new THREE.MeshStandardMaterial({ color: '#8d8a83', roughness: 1 });
  for (const [x, z, l, ry] of [[0, 92, 2600, -Math.atan(.12)], [-95, 0, 2600, Math.PI / 2 - Math.atan(.2)]]) { const r = new THREE.Mesh(new THREE.PlaneGeometry(l, 9), asphalt); r.rotation.set(-Math.PI / 2, 0, ry); r.position.set(x, .3, z); r.receiveShadow = true; g.add(r); }

  // canopy: rounder crowns near the tower, simpler ones further out
  const crownGeo = det => {
    const geo = new THREE.IcosahedronGeometry(1, det), cp = geo.attributes.position, seen = {};
    for (let i = 0; i < cp.count; i++) { const k = [cp.getX(i), cp.getY(i), cp.getZ(i)].map(v => v.toFixed(3)).join(), s = seen[k] ??= range(.86, 1.12); cp.setXYZ(i, cp.getX(i) * s, cp.getY(i) * s, cp.getZ(i) * s); }
    geo.computeVertexNormals(); return geo;
  };
  const treeMat = new THREE.MeshStandardMaterial({ roughness: 1, flatShading: true }), spots = Array.from({ length: 5200 }, () => spot(1250));
  for (const near of [true, false]) {
    const own = spots.filter(q => q[2] < 330 === near), trees = new THREE.InstancedMesh(crownGeo(near ? 2 : 1), treeMat, own.length);
    own.forEach(([x, z, r], i) => { const s = range(3, 6.6) * (1 + r / 800); put(trees, i, x, s * .55, z, s, s * range(.7, 1.05), s, rnd() * 6); trees.setColorAt(i, C.setHSL(range(.22, .31), range(.28, .44), range(.14, .28))); });
    trees.receiveShadow = true; trees.frustumCulled = false; g.add(trees);
  }

  const H = 760, body = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({ roughness: .95 }), H), roofGeo = new THREE.ConeGeometry(.76, 1, 4); roofGeo.rotateY(Math.PI / 4);
  const roof = new THREE.InstancedMesh(roofGeo, new THREE.MeshStandardMaterial({ roughness: .95, flatShading: true }), H), dots = [];
  for (let i = 0; i < H; i++) {
    const [x, z] = spot(1300), w = range(9, 17), d = range(8, 13), tall = rnd() < .16, h = tall ? range(12, 26) : range(6, 9), ry = rnd() * 3;
    put(body, i, x, h / 2, z, w, h, d, ry); body.setColorAt(i, C.setHSL(range(.08, .13), range(.1, .35), range(.72, .9)));
    put(roof, i, x, h + (tall ? .2 : 1.5), z, w * .98, tall ? .4 : 3.2, d * .98, ry); roof.setColorAt(i, tall ? C.set('#cfc8ba') : C.setHSL(range(.02, .06), range(.35, .55), range(.32, .48)));
    for (let k = 0; k < 3; k++) dots.push(x + range(-8, 8), range(4, h + 2), z + range(-8, 8));
  }
  body.receiveShadow = roof.receiveShadow = true; body.frustumCulled = roof.frustumCulled = false; g.add(body, roof);

  // skyline to the west and a few neighbours
  const winTex = canvasTex(64, 128, (c, w, h) => { c.fillStyle = '#000'; c.fillRect(0, 0, w, h); for (let y = 3; y < h; y += 6) for (let x = 3; x < w; x += 6) if (rnd() < .42) { c.fillStyle = `hsl(${range(28, 48)} 90% ${range(45, 75)}%)`; c.fillRect(x, y, 3, 3); } });
  const far = new THREE.MeshStandardMaterial({ color: '#cfd3d2', roughness: .6, emissive: '#ffffff', emissiveMap: winTex, emissiveIntensity: 0 });
  const tw = [];
  for (let i = 0; i < 90; i++) { const a = Math.PI * range(.93, 1.42), r = range(1250, 1900); tw.push([Math.cos(a) * r, Math.sin(a) * r, range(24, 48), range(70, 230)]); }
  for (let i = 0; i < 26; i++) { const a = rnd() * 6.28, r = range(520, 1500), x = Math.cos(a) * r, z = Math.sin(a) * r; if (!inLake(x, z)) tw.push([x, z, range(20, 34), range(45, 120)]); }
  const towers = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), far, tw.length); tw.forEach((t, i) => { put(towers, i, t[0], t[3] / 2, t[1], t[2], t[3], t[2] * .8, i); towers.setColorAt(i, C.setHSL(.1, .08, range(.6, .92))); }); towers.frustumCulled = false; g.add(towers);
  const lotus = new Bld(); lotus.cyl('white', 0, 0, 0, 11, 235, 7); lotus.cyl('art', 0, 232, 0, 7, 16, 25); lotus.cyl('khaki', 0, 248, 0, 25, 14, 20); lotus.cyl('white', 0, 262, 0, 2.4, 84, .6);
  const lt = lotus.group(mats, false); lt.position.set(-1340, 0, -640); g.add(lt);

  const dotGeo = new THREE.BufferGeometry(); dotGeo.setAttribute('position', new THREE.Float32BufferAttribute(dots, 3));
  const dotMat = new THREE.PointsMaterial({ color: '#ffc27a', size: 3.4, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending }); g.add(new THREE.Points(dotGeo, dotMat));

  // low morning mist
  const puff = canvasTex(256, 256, (c, w) => { for (let i = 0; i < 26; i++) { const x = range(70, 186), y = range(95, 161), r = range(26, 66), q = c.createRadialGradient(x, y, 0, x, y, r); q.addColorStop(0, 'rgba(255,255,255,.17)'); q.addColorStop(1, 'rgba(255,255,255,0)'); c.fillStyle = q; c.fillRect(0, 0, w, w); } }, false);
  const mist = [];
  for (let i = 0; i < 34; i++) { const a = rnd() * 6.28, r = range(55, 420), m = new THREE.Sprite(new THREE.SpriteMaterial({ map: puff, transparent: true, depthWrite: false, opacity: .8 })); m.position.set(Math.cos(a) * r, range(8, 34), Math.sin(a) * r); const s = range(110, 230); m.scale.set(s * 1.7, s * .55, 1); m.userData = { a, r, y: m.position.y, v: range(.003, .012) }; g.add(m); mist.push(m); }
  return { group: g, mist, setNight(k) { far.emissiveIntensity = k * 1.1; dotMat.opacity = k * .9; } };
}

/* ---------- furnished floor plate ---------- */
export function makePlate(mats) {
  const plate = new THREE.Group(), shell = new Bld(), walls = new Bld(), fit = new Bld(), roof = new Bld();
  const T = TERR, CH = 2.75;
  shell.box('cream', 0, -.42, 0, W + .3, .4, D + .3);
  shell.box('lobby', 1, -.02, 0, 10, .03, 8);
  // lifts and stairs
  for (let i = 0; i < 3; i++) { const x = -2.6 + i * 2.6; for (const s of [-1, 1]) walls.box('wall', x + s * 1.25, 0, -2.7, .12, CH, 2.4); walls.box('wall', x, 0, -3.9, 2.5, CH, .12); fit.box('bronze', x, .02, -1.55, 1.5, 2.2, .06); fit.box('dark', x, .01, -2.7, 2.2, .04, 2.2); }
  for (let i = 0; i < 9; i++) fit.box('pot', -.6 + i * .32, 0, 3.1, .32, .16 * (i + 1), 1.4);
  walls.box('wall', .8, 0, 2.25, 3.6, CH, .12);

  for (const id in units) {
    const L = layout(id), { U, K } = L, q = units[id];
    const at = (u, v) => toXZ(id, u, v);
    // rect in home coordinates; everything is axis aligned so mirroring only moves centres
    const B = (b, m, u0, v0, u1, v1, y, h, r = 0) => { const [x, z] = at((u0 + u1) / 2, (v0 + v1) / 2); b.box(m, x, y, z, Math.abs(u1 - u0), h, Math.abs(v1 - v0), r); };
    const O = (m, u, v, w, d, y, h, r = 0) => B(fit, m, u - w / 2, v - d / 2, u + w / 2, v + d / 2, y, h, r);
    const Y = (m, u, v, y, r, h, r2, s) => { const [x, z] = at(u, v); fit.cyl(m, x, y, z, r, h, r2, s); };
    const ball = (m, u, v, y, r, sy) => { const [x, z] = at(u, v); fit.ball(m, x, y, z, r, sy); };
    const plant = (u, v, s = 1, y = 0) => {
      const [x, z] = at(u, v); Y('pot', u, v, y, .17 * s, .4 * s, .22 * s);
      for (let i = 0; i < 26; i++) {
        const t = i / 26, len = (1.05 - t * .35) * s, lean = .16 + t * .95, a = i * 2.4, g = new THREE.PlaneGeometry(.17 * s, len, 2, 6), p = g.attributes.position;
        for (let j = 0; j < p.count; j++) { const k = p.getY(j) / len + .5, wd = Math.sin(Math.PI * Math.min(1, k * .92 + .08)) ** .8, b = lean * (.35 + k * .9); p.setXYZ(j, p.getX(j) * wd, k * len * Math.cos(b), k * len * Math.sin(b) + Math.abs(p.getX(j)) * .25 * wd); }
        g.computeVertexNormals(); fit.add('leaf', g, x, y + .36 * s, z, a);
      }
    };
    const armchair = (m, u, v, fu) => { O(m, u, v, .84, .86, .1, .34, .12); O(m, u, v, .7, .62, .36, .14, .07); O(m, u - fu * .34, v, .24, .86, .2, .6, .11); for (const e of [-1, 1]) O(m, u, v + e * .36, .8, .2, .2, .42, .09); O('walnut', u, v, .55, .55, 0, .1); };
    const chair = (m, u, v, fu, fv, w = .5) => { O(m, u, v, w, w, .4, .1, .04); O(m, u - fu * w * .46, v - fv * w * .46, fu ? .07 : w, fv ? .07 : w, .48, .42, .03); for (const a of [-1, 1]) for (const b of [-1, 1]) O('walnut', u + a * w * .4, v + b * w * .4, .04, .04, 0, .4); };

    // floors
    B(shell, 'wood', T, .1, U, 8, -.02, .02); B(shell, 'wood', .1, T, T, 8, -.02, .02); B(shell, 'wood', .1, 8, K, 12, -.02, .02);
    B(shell, 'deck', 0, 0, T, T, -.02, .02);
    L.baths.forEach(b => B(shell, 'tile', b.u0, b.v0, b.u1, b.v1, 0, .015));
    // partitions
    for (const [a, b, c, d] of L.walls) { const h = .07; B(walls, 'wall', Math.min(a, c) - h, Math.min(b, d) - h, Math.max(a, c) + h, Math.max(b, d) + h, 0, CH); }
    // outside walls with windows
    const win = (len0, len1, n, put) => { const s = (len1 - len0) / n; for (let i = 0; i < n; i++) { const a = len0 + i * s, e = a + s, p = .28; put(a, a + p, 0, CH, 'wall'); put(e - p, e, 0, CH, 'wall'); put(a + p, e - p, 0, .45, 'wall'); put(a + p, e - p, 2.45, .3, 'wall'); put(a + p, e - p, .45, 2, 'pane'); put((a + e) / 2 - .03, (a + e) / 2 + .03, .45, 2, 'trim'); } };
    win(T, 7, 1, (a, b, y, h, m) => B(walls, m, a, .02, b, m === 'pane' ? .06 : m === 'trim' ? .12 : .24, y, h));
    L.beds.slice(0, 3).forEach(r => win(r.u0, r.u1, 1, (a, b, y, h, m) => B(walls, m, a, .02, b, m === 'pane' ? .06 : m === 'trim' ? .12 : .24, y, h)));
    win(T, 12, 3, (a, b, y, h, m) => B(walls, m, .02, a, m === 'pane' ? .06 : m === 'trim' ? .12 : .24, b, y, h));
    // terrace: sliding glass, railing, planting
    B(walls, 'pane', T - .03, 0, T, T, 0, 2.45); B(walls, 'pane', 0, T - .03, T, T, 0, 2.45);
    for (const t of [0, 1.13, 2.26, T]) { B(walls, 'trim', T - .06, t - .035, T + .02, t + .035, 0, 2.45); B(walls, 'trim', t - .035, T - .06, t + .035, T + .02, 0, 2.45); }
    B(walls, 'wall', T - .1, 0, T + .06, T, 2.45, .3); B(walls, 'wall', 0, T - .1, T, T + .06, 2.45, .3);
    B(fit, 'rail', 0, .02, T, .06, 0, 1.1); B(fit, 'rail', .02, 0, .06, T, 0, 1.1); B(fit, 'trim', 0, 0, T, .08, 1.1, .05); B(fit, 'trim', 0, 0, .08, T, 1.1, .05); B(walls, 'cream', 0, 0, .3, .3, 0, CH);
    plant(.62, 2.7, 1.1); plant(2.9, .5, .9); plant(.65, .75, 1.25); chair('clay', 1.5, 1.9, 0, -1, .62); chair('clay', 2.5, 1.9, 0, -1, .62); Y('walnut', 2, 1.35, 0, .22, .45);

    // living
    O('rug', 3.3, 5.5, 3.5, 3, .005, .025); 
    O('sofa', .95, 5.6, 1.05, 3, .1, .34, .1); O('sofa', .55, 5.6, .32, 3, .3, .6, .12); for (const e of [-1, 1]) O('sofa', .95, 5.6 + e * 1.42, 1.05, .26, .15, .52, .1);
    for (const e of [-1, 1]) { O('sofa', 1.08, 5.6 + e * .63, .84, 1.22, .42, .17, .08); O(e < 0 ? 'clay' : 'throw', .82, 5.6 + e * 1.0, .2, .46, .58, .42, .1); }
    O('cloud', 3.0, 3.98, 1.25, .72, .06, .38, .14);
    Y('walnut', 3.0, 5.7, .34, .62, .06, .62, 40); Y('walnut', 3.0, 5.7, 0, .3, .34, .1); Y('stone', 3.75, 6.2, .26, .42, .05, .42, 40); Y('bronze', 3.75, 6.2, 0, .24, .26, .05); Y('throw', 2.85, 5.6, .4, .12, .07, .2); Y('pot', 3.2, 5.9, .4, .06, .2, .09); plant(3.2, 5.9, .3, .62);
    armchair('clay', 5.25, 4.35, -1);
    O('oak', 6.72, 2.5, .4, 2.6, .16, .36, .03); O('screen', 6.88, 2.5, .05, 1.75, .85, 1); Y('pot', 6.7, 3.5, .52, .07, .24, .11); O('lamp', 6.7, 1.45, .14, .14, .52, .28, .06);
    Y('bronze', .55, 7.35, 0, .16, .03); Y('bronze', .55, 7.35, 0, .015, 1.5); Y('lamp', .55, 7.35, 1.45, .22, .3, .15); plant(6.3, .75, 1.25);
    for (const [a, b] of [[3.55, 3.95], [6.45, 6.85]]) for (let t = a; t < b; t += .09) Y('curtain', t, .36, .03, .05, 2.6, .045, 8);
    // dining
    const du = L.four ? 6.3 : 6.4, dv = 9.6;
    O('walnut', du, dv, 2.1, 1, .72, .05, .02); O('walnut', du - .7, dv, .08, .7, 0, .72); O('walnut', du + .7, dv, .08, .7, 0, .72);
    for (const k of [-.68, 0, .68]) { chair('cloud', du + k, dv - .78, 0, 1, .46); chair('cloud', du + k, dv + .78, 0, -1, .46); }
    Y('throw', du, dv, .77, .1, .06, .19); for (const k of [-.55, 0, .55]) { Y('bronze', du + k, dv, 1.95, .008, .8); ball('lamp', du + k, dv, 1.85, .13); }
    // kitchen: along the party wall and the side window, or a galley where the fourth bedroom takes the corner
    const ku0 = L.four ? 4.2 : .7, ku1 = L.four ? 8.6 : 4.8;
    B(fit, 'oak', ku0, 11.3, ku1, 11.9, .08, .8); B(fit, 'stone', ku0 - .02, 11.26, ku1 + .02, 11.92, .88, .05); B(fit, 'white', ku0, 11.52, ku1, 11.92, 1.5, .8); O('dark', ku0 + 1.2, 11.58, .7, .45, .93, .015); B(fit, 'dark', ku1 + .02, 11.2, ku1 + .8, 11.92, 0, 2.05, .02);
    if (!L.four) { B(fit, 'oak', .28, 8.5, .86, 11.3, .08, .8); B(fit, 'stone', .26, 8.48, .9, 11.3, .88, .05); O('dark', .58, 9.7, .42, .6, .92, .02); B(fit, 'stone', 1.95, 8.9, 2.85, 10.6, .88, .06); B(fit, 'walnut', 2.05, 9, 2.6, 10.5, 0, .88); for (const t of [9.3, 10.2]) { Y('clay', 3.2, t, .62, .18, .06); Y('bronze', 3.2, t, 0, .12, .62, .02); } }
    // bedrooms
    L.beds.forEach((r, i) => {
      const wall = r.u1 - .1, c = r.side ? 10 : 2.35, side = r.side, len = 2.1, w = i === 2 ? 1.9 : 1.6;
      O('rug', wall - 1.3, c, 1.9, w + .9, .005, .02);
      O('walnut', wall - .05, c, .1, w + 1.1, .1, 1.05, .03); O('walnut', wall - 1.1, c, len, w, .1, .2, .03); O('linen', wall - 1.12, c, len - .1, w - .06, .28, .26, .1); O(['throw', 'clay', 'cloud', 'throw'][i], wall - 1.66, c, 1, w + .02, .33, .235, .08);
      for (const e of [-1, 1]) { O('linen', wall - .38, c + e * w * .24, .42, w * .4, .5, .16, .08); O('oak', wall - .25, c + e * (w / 2 + .3), .42, .42, .1, .4, .03); Y('lamp', wall - .25, c + e * (w / 2 + .3), .58, .11, .2, .08); }
      if (!side) { B(fit, 'oak', r.u0 + 1.3, 4.4, r.u1 - .1, 4.9, 0, 2.2, .01); for (let t = r.u0 + .32; t < r.u0 + .6; t += .09) { Y('curtain', t, .36, .03, .05, 2.6, .045, 8); Y('curtain', r.u1 - (t - r.u0), .36, .03, .05, 2.6, .045, 8); } }
      B(fit, 'art', r.u1 - .11, c - .5, r.u1 - .08, c + .5, 1.45, .7);
    });
    // bathrooms
    L.baths.forEach(b => { const m = (b.v0 + b.v1) / 2; B(fit, 'white', b.u0 + .2, b.v1 - .85, b.u0 + 1.75, b.v1 - .12, 0, .5, .16); O('oak', b.u1 - .32, m + .25, .45, .8, .4, .4, .03); O('stone', b.u1 - .32, m + .25, .5, .85, .8, .06, .02); O('white', b.u1 - .35, b.v0 + .35, .55, .36, 0, .4, .1); });
    O('art', 7.09, 7.99, .02, .02, 0, .02);
  }
  // ceiling, only shown when standing inside
  roof.box('ceiling', 0, CH, 0, W + .3, .3, D + .3);
  for (const id in units) for (const [u, v] of [[4.2, 4.6], [6, 4.6], [2, 6.8], [4.4, 6.8], [6.2, 6.8], [9, 2.5], [13, 2.5], [17, 2.5], [3, 9.6], [8, 11]]) { const [x, z] = toXZ(id, u, v); roof.cyl('lamp', x, CH - .02, z, .07, .03, .07, 12); }

  // the curved edge around this floor, the same one the tower shows
  const ring = new Bld(); edge(ring, 0); const rim = ring.group(mats); rim.position.y = -.24;
  const parts = { rim, shell: shell.group(mats), walls: walls.group(mats), fit: fit.group(mats), roof: roof.group(mats) };
  plate.add(parts.rim, parts.shell, parts.walls, parts.fit, parts.roof); parts.roof.visible = false;

  // outline and veil that pick out one home in the plan
  const marks = {};
  for (const id in units) {
    const { U, K } = layout(id), c = [[0, 0], [U, 0], [U, 8], [K, 8], [K, 12], [0, 12]].map(p => toXZ(id, ...p));
    const sh = new THREE.Shape(c.map(p => new THREE.Vector2(p[0], -p[1])));
    const veil = new THREE.Mesh(new THREE.ShapeGeometry(sh), new THREE.MeshBasicMaterial({ color: '#efe6d6', transparent: true, opacity: .5, depthWrite: false, side: THREE.DoubleSide })); veil.rotation.x = -Math.PI / 2; veil.position.y = 2.1; veil.userData.id = id;
    const ln = new Bld(); c.forEach((p, i) => { const n = c[(i + 1) % c.length]; ln.box('lamp', (p[0] + n[0]) / 2, 0, (p[1] + n[1]) / 2, Math.abs(p[0] - n[0]) + .16, .09, Math.abs(p[1] - n[1]) + .16); });
    const line = new THREE.Mesh(mergeGeometries(ln.g.lamp), new THREE.MeshBasicMaterial({ color: '#ffb45e', transparent: true, toneMapped: false }));
    plate.add(veil, line); marks[id] = { veil, line };
  }
  return { group: plate, parts, marks };
}
