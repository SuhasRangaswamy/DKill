// Air bases: helipad, hangar, tower, fuel farm and a runway. Built in code, one per site the world generator levelled.
// Base frame: the helipad at the origin, the runway parallel to x with its centre line at z = RUNWAY.z. Take-off is towards +x.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { patch, wrapDelta } from './shared.js';

function padTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 1024; const g = c.getContext('2d');
  g.fillStyle = '#4b4d4e'; g.fillRect(0, 0, 1024, 1024);
  for (let i = 0; i < 9000; i++) { const v = 55 + Math.random() * 45 | 0; g.fillStyle = `rgba(${v},${v},${v},.28)`; g.fillRect(Math.random() * 1024, Math.random() * 1024, 2 + Math.random() * 7, 2 + Math.random() * 7); }
  g.strokeStyle = 'rgba(25,25,25,.6)'; g.lineWidth = 3; for (let i = 0; i <= 8; i++) { g.beginPath(); g.moveTo(i * 128, 0); g.lineTo(i * 128, 1024); g.moveTo(0, i * 128); g.lineTo(1024, i * 128); g.stroke(); }
  g.strokeStyle = '#d9b21c'; g.lineWidth = 22; g.beginPath(); g.arc(512, 512, 350, 0, 7); g.stroke();
  g.strokeStyle = '#e6e6e2'; g.lineWidth = 14; g.beginPath(); g.arc(512, 512, 488, 0, 7); g.stroke();
  g.fillStyle = '#e6e6e2'; g.fillRect(372, 330, 62, 364); g.fillRect(590, 330, 62, 364); g.fillRect(372, 481, 280, 62);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}

export const RUNWAY = { half: 550, wide: 19, z: -130, taxi: 7 };          // half length, half width, centre line, taxiway half width

function asphalt(w, h, metres, paint) {       // worn tarmac, w x h pixels, with markings drawn in metres (x along, y across)
  const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'), k = w / metres;
  g.fillStyle = '#55585a'; g.fillRect(0, 0, w, h);
  for (let i = 0; i < w * h / 26; i++) { const v = 52 + Math.random() * 62 | 0; g.fillStyle = `rgba(${v},${v},${v + 1},.30)`; const s = 1 + Math.random() * 2.6; g.fillRect(Math.random() * w, Math.random() * h, s, s); }
  for (let i = 0; i < 26; i++) { const v = Math.random() < .5 ? 46 : 112; g.fillStyle = `rgba(${v},${v},${v},.07)`; g.fillRect(Math.random() * w, Math.random() * h, w * .1 + Math.random() * w * .3, 4 + Math.random() * 26); }
  g.strokeStyle = 'rgba(22,22,22,.55)'; g.lineWidth = Math.max(1, k * .05);
  for (let y = 1; y < 6; y++) { g.beginPath(); g.moveTo(0, y * h / 6); g.lineTo(w, y * h / 6); g.stroke(); }
  g.save(); g.scale(k, h / (RUNWAY.wide * 2)); g.translate(0, RUNWAY.wide); paint(g); g.restore();
  // wear through the paint
  for (let i = 0; i < w * h / 120; i++) { g.fillStyle = 'rgba(84,87,89,.5)'; g.fillRect(Math.random() * w, Math.random() * h, 1 + Math.random() * 3, 1 + Math.random() * 2); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 16; t.wrapS = THREE.RepeatWrapping; return t;
}
const PAINT = '#d9d9d2', EDGE = RUNWAY.wide - 1.6, END = 180, TILE = 40;
const edges = (g, L) => { g.fillStyle = PAINT; for (const y of [-EDGE, EDGE - .9]) g.fillRect(0, y, L, .9); };
// Surfaces lying on the ground rise a little with distance, so the coarser far terrain never cuts through them.
const flat = (map, key, extra = {}) => patch(new THREE.MeshStandardMaterial({ map, roughness: .92, ...extra }), 'flat' + key, s => {
  s.vertexShader = s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n transformed.y += length((modelViewMatrix * vec4(position, 1.)).xyz) * .0011;');
});
function strip(x0, x1, z0, z1, step, u, flip) { // long flat piece cut every few metres; u = metres per texture repeat along x
  const n = Math.max(1, Math.round((x1 - x0) / step)), g = new THREE.PlaneGeometry(x1 - x0, z1 - z0, n, 2).rotateX(-Math.PI / 2); g.translate((x0 + x1) / 2, 0, (z0 + z1) / 2);
  const p = g.attributes.position, uv = g.attributes.uv; for (let i = 0; i < p.count; i++) uv.setXY(i, (flip ? x1 - p.getX(i) : p.getX(i) - x0) / u, flip ? 1 - (z1 - p.getZ(i)) / (z1 - z0) : (z1 - p.getZ(i)) / (z1 - z0)); return g;
}
function runwayKit() {
  const mid = asphalt(1024, 1024, TILE, g => { edges(g, TILE); g.fillRect(5, -.45, 30, .9); });
  const end = asphalt(2048, 512, END, g => {
    edges(g, END); g.fillRect(4, -EDGE, 1.2, EDGE * 2);
    for (let i = 0; i < 6; i++) for (const s of [1, -1]) g.fillRect(9, s * (2.7 + i * 2.7) - .9, 30, 1.8);         // threshold
    for (let x = 68; x < END; x += 50) g.fillRect(x, -.45, 30, .9);
    for (const s of [1, -1]) { for (let i = 0; i < 3; i++) g.fillRect(84, s * (5 + i * 2.6) - .8, 20, 1.6); g.fillRect(138, s * 8 - 2.6, 34, 5.2); }
    for (let i = 0; i < 160; i++) { g.fillStyle = 'rgba(16,16,16,.10)'; const y = (Math.random() < .5 ? -1 : 1) * (1.8 + Math.random() * 2.2); g.fillRect(70 + Math.random() * 60, y, 20 + Math.random() * 45, .28); }   // tyre rubber
  });
  const taxi = asphalt(512, 512, 14, () => {}); taxi.wrapT = THREE.RepeatWrapping;
  { const g = taxi.image.getContext('2d'); g.fillStyle = 'rgba(214,170,30,.85)'; g.fillRect(0, 250, 512, 9); }
  const H = RUNWAY.half, z0 = RUNWAY.z - RUNWAY.wide, z1 = RUNWAY.z + RUNWAY.wide, tz0 = z1 - 2, tz1 = -13;
  const t = strip(tz0, tz1, -RUNWAY.taxi, RUNWAY.taxi, 10, 14).rotateY(-Math.PI / 2);                             // runs from the runway to the helipad
  return [[strip(-H, -H + END, z0, z1, 12, END), flat(end, 'e')], [strip(H - END, H, z0, z1, 12, END, true), flat(end, 'e')], [strip(-H + END, H - END, z0, z1, 12, TILE), flat(mid, 'm')], [t, flat(taxi, 't')]];
}
function numberTexture(n) {
  const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d'); g.fillStyle = PAINT; g.font = '700 250px "Bahnschrift","Arial Narrow",sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(String(n).padStart(2, '0'), 128, 140, 230);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 16; return t;
}
export class Bases {
  constructor(scene, pads) {
    this.pads = pads; const names = ['ALPHA', 'BRAVO', 'CHARLIE', 'DELTA', 'ECHO', 'FOXTROT'];
    const parts = [], glow = [];
    const add = (geo, col, x, y, z, ry = 0, rx = 0, rz = 0, list = parts) => {
      const g = geo.index ? geo.toNonIndexed() : geo; g.deleteAttribute('uv'); g.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(1, 1, 1)));
      const c = new THREE.Color(col), n = g.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) c.toArray(a, i * 3); g.setAttribute('color', new THREE.BufferAttribute(a, 3)); list.push(g);
    };
    const box = (w, h, d) => new THREE.BoxGeometry(w, h, d), cyl = (a, b, h, n = 20) => new THREE.CylinderGeometry(a, b, h, n);
    add(cyl(15, 15.6, 4), 0x55585a, 0, -1.72, 0, 0, 0, 0);
    for (let i = 0; i < 20; i++) { const a = i / 20 * 6.2832; add(new THREE.SphereGeometry(.16, 8, 6), 0x46ff7a, Math.cos(a) * 14.6, .36, Math.sin(a) * 14.6, 0, 0, 0, glow); }
    // hangar
    add(new THREE.CylinderGeometry(11, 11, 30, 28, 1, true, 0, Math.PI), 0x6d7566, 44, 0, -20, Math.PI / 2, Math.PI / 2, 0); add(new THREE.CircleGeometry(11, 28, 0, Math.PI), 0x59604f, 44, 0, -35);
    for (let i = 0; i <= 5; i++) add(new THREE.TorusGeometry(11.08, .16, 6, 28, Math.PI), 0x4a5046, 44, 0, -35 + i * 6);
    add(box(24, .3, 32), 0x4c4e4f, 44, .02, -20); add(box(4, 2.2, 2.4), 0x4b5a3a, 40, 1.2, -26); add(box(2.4, 1.6, 2.4), 0x7b6a45, 49, .9, -30);
    // tower
    add(box(5, 15, 5), 0x9a9c98, -38, 7, -26); add(box(7.4, .5, 7.4), 0x55585a, -38, 14.8, -26); add(cyl(4.2, 3.6, 3.2, 8), 0x10181d, -38, 16.6, -26); add(cyl(4.7, 4.7, .5, 8), 0x9a9c98, -38, 18.4, -26); add(cyl(.06, .1, 7, 6), 0x303335, -38, 22, -26); add(new THREE.SphereGeometry(.28, 8, 6), 0xff2010, -38, 25.6, -26, 0, 0, 0, glow);
    // fuel tanks, crates, barriers
    for (const z of [10, 17]) { add(cyl(2.6, 2.6, 10, 24), 0xc2c4c0, -40, 2.9, z, 0, 0, Math.PI / 2); add(box(1, 1.4, 5), 0x55585a, -43, .5, z); add(box(1, 1.4, 5), 0x55585a, -37, .5, z); }
    for (let i = 0; i < 7; i++) add(box(2, 1.5 + (i % 3) * .4, 2), i & 1 ? 0x5d6440 : 0x7b6a45, 28 + (i % 4) * 2.4, .8, 24 + (i >> 2) * 2.5, i * .13);
    for (let i = 0; i < 14; i++) add(box(3.4, 1, .6), 0x8f918d, -26 + i * 4, .4, 42);
    add(cyl(.07, .1, 8, 8), 0xd8d8d8, 22, 4, -14); const sock = new THREE.CylinderGeometry(.25, .7, 3.6, 12, 1, true); add(sock, 0xe8590c, 23.9, 7.7, -13.4, -.42, 0, Math.PI / 2 - .12);
    // runway edge lights: white along the sides, green at the near threshold, red at the far end
    const lamp = (x, z, c) => add(new THREE.SphereGeometry(.17, 6, 4), c, x, -.02, RUNWAY.z + z, 0, 0, 0, glow);
    for (let x = -RUNWAY.half; x <= RUNWAY.half; x += 55) for (const z of [-RUNWAY.wide - 1.4, RUNWAY.wide + 1.4]) if (z < 0 || Math.abs(x) > 12) lamp(x, z, 0xfff0c8);
    for (let i = -4; i <= 4; i++) { lamp(-RUNWAY.half - 2, i * 4.2, 0x46ff7a); lamp(RUNWAY.half + 2, i * 4.2, 0xff3020); }
    const body = mergeGeometries(parts), lights = mergeGeometries(glow), mat = patch(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .78, side: THREE.DoubleSide }), 'base');
    const gm = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false }); gm.color.setScalar(7);
    const deck = patch(new THREE.MeshStandardMaterial({ map: padTexture(), roughness: .85 }), 'deck'), dg = new THREE.CircleGeometry(15, 64).rotateX(-Math.PI / 2);
    this.obstacles = [[44, -30, 11, 11], [44, -12, 11, 11], [-38, -26, 4.5, 19], [-40, 13, 7, 6], [22, -14, 1, 8]];
    const kit = runwayKit(), ng = new THREE.PlaneGeometry(10, 13).rotateX(-Math.PI / 2);
    pads.forEach((p, i) => {
      p.rot ||= 0; p.cos = Math.cos(p.rot); p.sin = Math.sin(p.rot); p.yaw = p.rot - Math.PI / 2;                 // p.yaw: heading for take-off
      p.name = names[i]; p.y += .3; p.home = { x: p.x, z: p.z }; const G = p.group = new THREE.Group(); G.position.set(p.x, p.y, p.z); G.rotation.y = p.rot;
      const a = new THREE.Mesh(body, mat), b = new THREE.Mesh(lights, gm), c = new THREE.Mesh(dg, deck); a.castShadow = a.receiveShadow = c.receiveShadow = true; c.position.y = .02 + .27; a.position.y = 0; G.add(a, b, c); scene.add(G);
      for (const [g, m] of kit) { const q = new THREE.Mesh(g, m); q.receiveShadow = true; q.position.y = -.24; G.add(q); }
      const hd = ((-p.yaw * 180 / Math.PI) % 360 + 360) % 360;
      [hd, (hd + 180) % 360].forEach((h, k) => {
        p.numbers = p.numbers || []; const n = Math.round(h / 10) || 36; p.numbers.push(n);
        const q = new THREE.Mesh(ng, flat(numberTexture(n), 'n', { transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
        q.receiveShadow = true; q.rotation.y = k ? Math.PI / 2 : -Math.PI / 2; q.position.set((k ? 1 : -1) * (RUNWAY.half - 52), -.225, RUNWAY.z); G.add(q);
      });
    });
  }
  // The world repeats, so each base is moved to the copy nearest the player.
  update(p) { for (const b of this.pads) { b.x = p.x + wrapDelta(b.home.x - p.x); b.z = p.z + wrapDelta(b.home.z - p.z); b.group.position.set(b.x, b.y, b.z); } }
  // World position in a base's own frame, and back.
  local(b, x, z) { const dx = x - b.x, dz = z - b.z; return [dx * b.cos - dz * b.sin, dx * b.sin + dz * b.cos]; }
  world(b, x, z, out) { return out.set(b.x + x * b.cos + z * b.sin, b.y, b.z - x * b.sin + z * b.cos); }
  onRunway(b, x, z, margin = 0) { const [u, v] = this.local(b, x, z); return Math.abs(u) < RUNWAY.half + margin && Math.abs(v - RUNWAY.z) < RUNWAY.wide + margin; }
  deck(x, z) {
    for (const b of this.pads) {
      const dx = x - b.x, dz = z - b.z, d2 = dx * dx + dz * dz; if (d2 < 225) return b.y + .29; if (d2 > 5e5) continue;
      const [u, v] = this.local(b, x, z); if (Math.abs(u) < RUNWAY.half && Math.abs(v - RUNWAY.z) < RUNWAY.wide || Math.abs(u) < RUNWAY.taxi && v < -12 && v > RUNWAY.z) return b.y - .24;
    }
    return -1e9;
  }
  hit(p, r) { for (const b of this.pads) { if (Math.abs(p.x - b.x) > 90 || Math.abs(p.z - b.z) > 90) continue; const [u, v] = this.local(b, p.x, p.z); for (const [x, z, R, h] of this.obstacles) if (Math.hypot(u - x, v - z) < R + r && p.y - 2 < b.y + h) return true; } return false; }
  nearest(p) { let m = null, d = 1e9; for (const b of this.pads) { const q = Math.hypot(b.x - p.x, b.z - p.z); if (q < d) { d = q; m = b; } } return { pad: m, dist: d }; }
}
