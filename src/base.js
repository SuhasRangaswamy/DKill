// Helipads: landing deck, hangar, tower, fuel farm. Built in code, one per site the world generator levelled.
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
    const body = mergeGeometries(parts), lights = mergeGeometries(glow), mat = patch(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .78, side: THREE.DoubleSide }), 'base');
    const gm = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false }); gm.color.setScalar(7);
    const deck = patch(new THREE.MeshStandardMaterial({ map: padTexture(), roughness: .85 }), 'deck'), dg = new THREE.CircleGeometry(15, 64).rotateX(-Math.PI / 2);
    this.obstacles = [[44, -30, 11, 11], [44, -12, 11, 11], [-38, -26, 4.5, 19], [-40, 13, 7, 6], [22, -14, 1, 8]];
    pads.forEach((p, i) => {
      p.name = names[i]; p.y += .3; p.home = { x: p.x, z: p.z }; const G = p.group = new THREE.Group(); G.position.set(p.x, p.y, p.z);
      const a = new THREE.Mesh(body, mat), b = new THREE.Mesh(lights, gm), c = new THREE.Mesh(dg, deck); a.castShadow = a.receiveShadow = c.receiveShadow = true; c.position.y = .02 + .27; a.position.y = 0; G.add(a, b, c); scene.add(G);
    });
  }
  // The world repeats, so each base is moved to the copy nearest the player.
  update(p) { for (const b of this.pads) { b.x = p.x + wrapDelta(b.home.x - p.x); b.z = p.z + wrapDelta(b.home.z - p.z); b.group.position.set(b.x, b.y, b.z); } }
  deck(x, z) { for (const b of this.pads) { const dx = x - b.x, dz = z - b.z; if (dx * dx + dz * dz < 225) return b.y + .29; } return -1e9; }
  hit(p, r) { for (const b of this.pads) { if (Math.abs(p.x - b.x) > 90 || Math.abs(p.z - b.z) > 90) continue; for (const [x, z, R, h] of this.obstacles) if (Math.hypot(p.x - b.x - x, p.z - b.z - z) < R + r && p.y - 2 < b.y + h) return true; } return false; }
  nearest(p) { let m = null, d = 1e9; for (const b of this.pads) { const q = Math.hypot(b.x - p.x, b.z - p.z); if (q < d) { d = q; m = b; } } return { pad: m, dist: d }; }
}
