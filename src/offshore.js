// The support ship and the rigs on the lakes: where they stand, their helidecks, and what is solid.
// The models come from assets/src/offshore. Each is fetched when the player first comes near.
// Model frame: x forward, y up, z to the right, the water at y = 0.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { WORLD, WATER, patch, wrapDelta } from './shared.js';

// deck: centre x and z of the helideck, its height, and the distance from the centre to a flat side.
// base: how far from a base it should be
const SITES = [
  { name: 'Supply Ship Osprey', file: 'support_ship', deck: [41.5, 0, 16.7, 13], base: 1600 },
  { name: 'Longleg Jack-up Rig', file: 'jackup_rig', deck: [41.5, 7, 15.6, 11], base: 2000 },
  { name: 'Deepwell Drilling Rig', file: 'drilling_rig', deck: [36, 10, 25.6, 14.5], base: 2400 },
  { name: 'Stormhaven Platforms', file: 'platform_complex', deck: [70, -3, 35.6, 11], base: 2900 },
];
const CELL = 1.5, WIDE = 6, MARGIN = 14, NEAR = 7000, SEEN = 6000, FAR = 9000, v = new THREE.Vector3(), w = new THREE.Vector3();

export class Offshore {
  constructor(scene, terrain, bases, roads, loader, small) {
    this.scene = scene; this.loader = loader; this.small = small; this.list = []; this.wait = 0;
    const T = terrain, wet = (x, z, R) => { for (let r = R; r > 20; r -= 50) for (let a = 0; a < 16; a++) if (T.height(x + Math.cos(a * .3927) * r, z + Math.sin(a * .3927) * r) > WATER - 4) return false; return true; };
    const pts = []; for (let z = 0; z < WORLD; z += 128) for (let x = 0; x < WORLD; x += 128) if (T.height(x, z) < WATER - 8 && wet(x, z, 160) && this.clear(x, z, bases, roads)) pts.push([x, z, Math.min(...bases.pads.map(b => Math.hypot(wrapDelta(b.home.x - x), wrapDelta(b.home.z - z))))]);
    for (const S of SITES) {
      let best = null, bs = 1e9; for (const [x, z, d] of pts) { const s = Math.abs(d - S.base); if (s < bs && this.list.every(o => Math.hypot(wrapDelta(o.mid.x - x), wrapDelta(o.mid.z - z)) > 1900)) { bs = s; best = [x, z]; } }
      if (best) this.list.push(this.place(S, ...best, bases));
    }
  }
  // Away from bases, from bridges, and from the way in and out of every runway.
  clear(x, z, bases, roads) {
    for (const b of bases.pads) { const dx = wrapDelta(x - b.home.x), dz = wrapDelta(z - b.home.z), along = Math.abs(dx * b.cos - dz * b.sin), side = Math.abs(dx * b.sin + dz * b.cos + 130); if (Math.hypot(dx, dz) < 1300 || along < 4500 && side < 420 + along * .06) return false; }
    for (const b of roads.bridges) { const dx = wrapDelta(x - b.x), dz = wrapDelta(z - b.z), s = Math.min(b.L, Math.max(0, dx * b.ux + dz * b.uz)); if (Math.hypot(dx - b.ux * s, dz - b.uz * s) < 420) return false; }
    return true;
  }
  // The helideck points to the nearest base, so the way there from it is open.
  place(S, x, z, bases) {
    let dx = 0, dz = 0, d = 1e9; for (const b of bases.pads) { const u = wrapDelta(b.home.x - x), q = wrapDelta(b.home.z - z), l = Math.hypot(u, q); if (l < d) { d = l; dx = u; dz = q; } }
    const [a, b, h, r] = S.deck, rot = Math.atan2(-dz, dx) + Math.atan2(b, a), cos = Math.cos(rot), sin = Math.sin(rot), off = { x: a * cos + b * sin, z: -a * sin + b * cos };
    return { name: S.name, kind: 'sea', sea: true, S, rot, cos, sin, off, r, x: x + off.x, y: WATER + h, z: z + off.z, home: { x: x + off.x, z: z + off.z }, mid: { x, z }, ob: [] };
  }
  update(p) {
    let next = null, nd = NEAR; this.wait -= 1; for (const o of this.list) {
      o.x = p.x + wrapDelta(o.home.x - p.x); o.z = p.z + wrapDelta(o.home.z - p.z); const d = Math.hypot(o.x - p.x, o.z - p.z);
      if (o.mesh) { o.mesh.position.set(o.x - o.off.x, WATER, o.z - o.off.z); o.mesh.visible = d < SEEN; if (this.small && d > FAR && o.sent) { o.sent = false; o.mesh.geometry.dispose(); } else if (d < SEEN) o.sent = true; }
      else if (d < nd) { nd = d; next = o; }
    }
    if (next && !this.busy && this.wait <= 0) this.load(next);
  }
  async load(o) {
    this.busy = true; try {
      const g = await this.loader.loadAsync(`assets/models/${o.S.file}.glb`), parts = []; g.scene.updateMatrixWorld(true);
      g.scene.traverse(m => { if (!m.isMesh) return; const q = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone(); q.deleteAttribute('uv'); q.applyMatrix4(m.matrixWorld); parts.push(q); m.geometry.dispose(); });
      const G = mergeGeometries(parts); o.vox = this.solid(G.attributes.position, o.S.deck);
      // the undersides cast the shadows: a lit deck then never shadows itself
      this.mat ||= patch(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .6, side: THREE.DoubleSide, shadowSide: THREE.BackSide }), 'offshore');
      const m = new THREE.Mesh(G, this.mat); m.rotation.y = o.rot; m.castShadow = m.receiveShadow = true; m.visible = false; this.scene.add(m); o.mesh = m; this.loaded?.();
    } catch (e) { console.error(e); this.wait = 900; }                 // no connection: try again later
    this.busy = false;
  }
  // Marks every small cube that holds a piece of the model, and keeps a rough map of the heights for flying over it.
  solid(P, [dx, dz, dy, dr]) {
    const A = P.array, n = P.count, lo = [1e9, -1, 1e9], hi = [-1e9, -1e9, -1e9]; for (let i = 0; i < n * 3; i++) { const k = i % 3; if (k !== 1 && A[i] < lo[k]) lo[k] = A[i]; if (A[i] > hi[k]) hi[k] = A[i]; }
    const [nx, ny, nz] = [0, 1, 2].map(k => Math.ceil((hi[k] - lo[k]) / CELL) + 1), bits = new Uint8Array(nx * ny * nz), top = new Float32Array(nx * nz).fill(-1e9);
    for (let i = 0; i < n * 3; i += 9) {
      const ax = A[i], ay = A[i + 1], az = A[i + 2], ux = A[i + 3] - ax, uy = A[i + 4] - ay, uz = A[i + 5] - az, vx = A[i + 6] - ax, vy = A[i + 7] - ay, vz = A[i + 8] - az;
      const m = Math.max(1, Math.ceil(Math.max(Math.hypot(ux, uy, uz), Math.hypot(vx, vy, vz), Math.hypot(ux - vx, uy - vy, uz - vz)) / 1.2)), q = 1 / m;
      for (let a = 0; a <= m; a++) for (let b = 0; b <= m - a; b++) {
        const x = ax + (ux * a + vx * b) * q, y = ay + (uy * a + vy * b) * q, z = az + (uz * a + vz * b) * q; if (y < lo[1]) continue;
        if (y > dy - .6 && y < dy + 2 && Math.hypot(x - dx, z - dz) < dr + 3) continue;                       // the helideck itself, its net and lamps: landing there is allowed
        const i0 = (x - lo[0]) / CELL | 0, k0 = (z - lo[2]) / CELL | 0; bits[(((y - lo[1]) / CELL | 0) * nz + k0) * nx + i0] = 1; if (y > top[k0 * nx + i0]) top[k0 * nx + i0] = y;
      }
    }
    const mx = Math.ceil((nx * CELL + 2 * MARGIN) / WIDE), mz = Math.ceil((nz * CELL + 2 * MARGIN) / WIDE), over = new Float32Array(mx * mz).fill(-1e9), R = MARGIN + WIDE / 2;
    for (let k = 0; k < nz; k++) for (let i = 0; i < nx; i++) { const h = top[k * nx + i]; if (h < -1e8) continue; const x = i * CELL + MARGIN, z = k * CELL + MARGIN; for (let c = Math.max(0, (z - R) / WIDE | 0); c < mz && c * WIDE < z + R; c++) for (let a = Math.max(0, (x - R) / WIDE | 0); a < mx && a * WIDE < x + R; a++) if (h > over[c * mx + a]) over[c * mx + a] = h; }
    return { lo, nx, ny, nz, bits, over, mx, mz, reach: Math.hypot(Math.max(-lo[0], hi[0]), Math.max(-lo[2], hi[2])) + MARGIN, high: hi[1] };
  }
  // Into the frame of a model.
  local(o, x, z) { const u = x - o.x + o.off.x, q = z - o.z + o.off.z; return [u * o.cos - q * o.sin, u * o.sin + q * o.cos]; }
  near(x, z, more = 0) { for (const o of this.list) if (o.vox) { const u = x - o.x + o.off.x, q = z - o.z + o.off.z, R = o.vox.reach + more; if (u * u + q * q < R * R) return o; } return null; }
  // Height of a helideck, for anything above it. It holds even before the model has arrived, for a flight that goes on there after a reload.
  deck(x, z, y = 1e9) { for (const o of this.list) if ((x - o.x) ** 2 + (z - o.z) ** 2 < (o.r + .6) ** 2 && y > o.y - 3) return o.y; return -1e9; }
  // The highest thing around a point, for autopilots.
  top(x, z) {
    const o = this.near(x, z); if (!o) return -1e9; if ((x - o.x) ** 2 + (z - o.z) ** 2 < o.r * o.r) return o.y;
    const V = o.vox, [u, q] = this.local(o, x, z), i = Math.floor((u - V.lo[0] + MARGIN) / WIDE), k = Math.floor((q - V.lo[2] + MARGIN) / WIDE); return i < 0 || k < 0 || i >= V.mx || k >= V.mz ? -1e9 : WATER + V.over[k * V.mx + i];
  }
  inside(o, x, y, z) {
    const V = o.vox, [u, q] = this.local(o, x, z), i = Math.floor((u - V.lo[0]) / CELL), j = Math.floor((y - WATER - V.lo[1]) / CELL), k = Math.floor((q - V.lo[2]) / CELL);
    return i >= 0 && j >= 0 && k >= 0 && i < V.nx && j < V.ny && k < V.nz && V.bits[(j * V.nz + k) * V.nx + i] === 1;
  }
  // How far along a straight line of length L something solid is met, or -1.
  ray(p, dir, L) {
    const o = this.near(p.x, p.z, L); if (!o || Math.min(p.y, p.y + dir.y * L) > WATER + o.vox.high) return -1;
    for (let t = 0; ; t += .9) { const s = Math.min(t, L); if (this.inside(o, p.x + dir.x * s, p.y + dir.y * s, p.z + dir.z * s)) return s; if (t >= L) return -1; }
  }
  // Keeps the outside camera from ending up behind a wall.
  camera(c, p) { const d = v.subVectors(c, p), L = d.length(); if (L < 4) return; const t = this.ray(p, d.divideScalar(L), L); if (t > 3) c.copy(p).addScaledVector(d, Math.max(6, t - 1.5)); }
  // Did a point that moves at this speed touch anything during the last step?
  hit(p, vel, dt) { if (!this.near(p.x, p.z, 10)) return false; const L = vel.length() * dt; return this.ray(w.copy(p).addScaledVector(vel, -dt), v.copy(vel).multiplyScalar(L ? dt / L : 0), L) >= 0; }
}
