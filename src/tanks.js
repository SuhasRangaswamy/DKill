// Robot tanks: models built in code, and how they drive, aim and fire. They share the drones' interface, so guns,
// missiles, the sight and the map treat them alike.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { WATER, clamp, wrapDelta } from './shared.js';
import { KIND, Kit, droneLibrary } from './drones.js';

const OLIVE = 0x4d5338, DUN = 0x6b6446, DARK = 0x15171a, STEEL = 0x6d7276, RUBBER = 0x1b1c1c, RIDE = 1.75;      // RIDE: height of the aiming point above the ground
function side(k, pts, w, col, x = 0) {                       // extrudes an outline (z, y), centred on x
  const s = new THREE.Shape(); pts.forEach(([z, y], i) => i ? s.lineTo(z, y) : s.moveTo(z, y)); s.closePath();
  const g = new THREE.ExtrudeGeometry(s, { depth: w, bevelEnabled: true, bevelSize: .04, bevelThickness: .04, bevelSegments: 1 }); g.translate(0, 0, -w / 2); g.rotateY(-Math.PI / 2); return k.add(g, col, [x, 0, 0]);
}
function chassis(k, col) {
  side(k, [[-3.5, .95], [-2.5, .45], [2.9, .45], [3.3, 1.0], [3.3, 1.62], [-1.5, 1.62], [-3.5, 1.15]], 2.1, col);
  for (const x of [-1.42, 1.42]) {
    side(k, [[-3.35, .75], [-2.9, .12], [-2.6, 0], [2.6, 0], [2.95, .15], [3.3, .72], [3.1, 1.02], [-3.1, 1.02]], .60, RUBBER, x); k.box(.72, .10, 6.6, col, [x, 1.16, 0]); k.box(.06, .48, 5.6, col, [x + Math.sign(x) * .37, .90, .1]);
    for (let i = 0; i < 6; i++) { const z = -2.25 + i * .9; k.cyl(.36, .36, .10, STEEL, [x + Math.sign(x) * .32, .40, z], [0, 0, Math.PI / 2], 14); k.cyl(.13, .13, .14, DARK, [x + Math.sign(x) * .33, .40, z], [0, 0, Math.PI / 2], 8); }
    k.cyl(.27, .27, .12, STEEL, [x + Math.sign(x) * .32, .74, -3.0], [0, 0, Math.PI / 2], 12); k.cyl(.27, .27, .12, STEEL, [x + Math.sign(x) * .32, .74, 2.98], [0, 0, Math.PI / 2], 12);
    k.light(.07, 0xff1505, [x, 1.3, 3.34]); k.box(.5, .3, .9, DUN, [x, 1.36, 2.4]);
  }
  for (let i = 0; i < 5; i++) k.box(1.5, .05, .12, DARK, [0, 1.70, 1.9 + i * .26]); k.box(1.9, .10, .05, DARK, [0, 1.40, -2.62], [.35, 0, 0]);
}
const BUILD = {
  tank: {
    hull: k => chassis(k, OLIVE),
    turret(k) {
      side(k, [[-1.75, .22], [-1.55, .02], [1.7, .02], [1.9, .35], [1.5, .80], [-.7, .80]], 1.9, OLIVE); for (const x of [-1.05, 1.05]) side(k, [[-1.2, .15], [1.5, .08], [1.6, .45], [1.2, .66], [-.6, .66]], .45, OLIVE, x);
      k.cyl(.36, .40, .20, DUN, [.42, .92, .45]); k.box(.34, .34, .36, DARK, [-.5, 1.0, -.2]); k.light(.10, 0xff2205, [-.5, 1.0, -.41]); k.box(1.7, .40, .5, DUN, [0, .42, 2.05]); k.rod([.8, .8, 1.4], [.9, 2.5, 1.7], .02, .01, DARK);
      for (const x of [-1.2, 1.2]) for (let i = 0; i < 3; i++) k.cyl(.06, .06, .34, DARK, [x, .62, -.75 + i * .17], [-.8, 0, -Math.sign(x) * .5], 8); k.box(.05, .02, .9, 0xb8430c, [0, .85, .9]);
    },
    gun(k) { k.box(.62, .46, .5, OLIVE, [0, 0, -.1]); k.cyl(.10, .12, 3.2, OLIVE, [0, 0, -1.8], [Math.PI / 2, 0, 0]); k.cyl(.17, .17, .7, OLIVE, [0, 0, -2.4], [Math.PI / 2, 0, 0]); k.cyl(.09, .10, 1.5, OLIVE, [0, 0, -3.9], [Math.PI / 2, 0, 0]); k.cyl(.14, .14, .36, DARK, [0, 0, -4.7], [Math.PI / 2, 0, 0]); },
    pivot: [0, .42, -1.45], muzzle: 4.9, top: 1.68,
  },
  flak: {
    hull: k => chassis(k, DUN),
    turret(k) {
      side(k, [[-1.3, .02], [1.5, .02], [1.5, 1.05], [.9, 1.35], [-.9, 1.2], [-1.4, .55]], 1.7, DUN); k.cyl(.07, .07, .7, STEEL, [0, 1.65, .7]); k.box(1.7, .55, .12, STEEL, [0, 2.1, .65], [-.25, 0, 0]); k.box(1.5, .4, .06, DARK, [0, 2.1, .57], [-.25, 0, 0]);
      k.cyl(.42, .42, .16, STEEL, [0, .85, -1.38], [Math.PI / 2 - .2, 0, 0], 18); k.light(.10, 0xff2205, [0, .85, -1.52]); k.light(.06, 0xff1505, [.8, 1.3, 1.2]);
    },
    gun(k) { for (const x of [-1.22, 1.22]) { k.box(.42, .52, 1.3, DUN, [x, 0, 0]); k.cyl(.055, .065, 2.5, DARK, [x, .05, -1.85], [Math.PI / 2, 0, 0]); k.cyl(.09, .09, .3, STEEL, [x, .05, -3.0], [Math.PI / 2, 0, 0]); } },
    pivot: [0, .62, -.2], muzzle: 3.2, top: 1.68,
  },
};
let lib = null;
export function tankModel(kind) {
  const { mat, glowMat } = droneLibrary().scout; lib ||= {};
  const L = lib[kind] ||= Object.fromEntries(['hull', 'turret', 'gun'].map(p => { const k = new Kit(); BUILD[kind][p](k); return [p, { body: mergeGeometries(k.g), glow: k.glow.length ? mergeGeometries(k.glow) : null }]; }));
  const part = p => { const g = new THREE.Group(), m = new THREE.Mesh(L[p].body, mat); m.castShadow = m.receiveShadow = true; g.add(m); if (L[p].glow) g.add(new THREE.Mesh(L[p].glow, glowMat)); return g; };
  const root = part('hull'), turret = part('turret'), gun = part('gun'), B = BUILD[kind]; turret.position.y = B.top; gun.position.set(...B.pivot); turret.add(gun); root.add(turret); root.userData = { turret, gun, muzzle: B.muzzle }; return root;
}

const n = new THREE.Vector3(), f = new THREE.Vector3(), r = new THREE.Vector3(), to = new THREE.Vector3(), aim = new THREE.Vector3(), m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), qi = new THREE.Quaternion();
export const flat = (T, x, z, d = 6) => Math.max(Math.abs(T.height(x + d, z) - T.height(x - d, z)), Math.abs(T.height(x, z + d) - T.height(x, z - d))) / (2 * d);
export class Tank {
  // path: optional road to follow, as { pts: [[x, y, z], ...], at: metres already covered, step: metres between points }
  constructor(kind, pos, site, path) {
    this.kind = kind; this.k = KIND[kind]; this.hp = this.k.hp; this.pos = pos.clone(); this.vel = new THREE.Vector3(); this.site = site; this.ground = true; this.mesh = tankModel(kind); this.alert = false; this.path = path; this.home = pos.clone();
    this.yaw = Math.random() * 6.28; this.turretYaw = 0; this.pitch = 0; this.cool = 2 + Math.random() * 3; this.burst = 0; this.speed = 0; this.goal = null; this.wait = Math.random() * 4; this.recoil = 0; this.place = null;
  }
  update(dt, game) {
    const T = game.terrain, P = game.heli, k = this.k, live = !P.dead && !P.safe && !this.tame; let x = this.pos.x, z = this.pos.z, y;
    if (this.path) {                                                      // convoy: along the road at a steady pace
      const c = this.path, L = c.pts.length - 1; c.at += k.speed * dt; const u = clamp(c.at / c.step, 0, L - .001), i = Math.floor(u), a = c.pts[i], b = c.pts[i + 1], t = u - i; this.arrived = u >= L - .01; x = a[0] + (b[0] - a[0]) * t; y = a[1] + (b[1] - a[1]) * t; z = a[2] + (b[2] - a[2]) * t;
      const w = Math.atan2(-(b[0] - a[0]), -(b[2] - a[2])); if (!this.set) { this.yaw = w; this.set = true; } this.yaw += Math.atan2(Math.sin(w - this.yaw), Math.cos(w - this.yaw)) * Math.min(1, 3 * dt); this.speed = this.arrived ? 0 : k.speed; n.set(0, 1, 0); this.climb = Math.atan2(b[1] - a[1], Math.hypot(b[0] - a[0], b[2] - a[2]));
    } else {                                                              // roam near the post, on ground a tank can cross
      if (!this.goal && (this.wait -= dt) <= 0) for (let i = 0; i < 6 && !this.goal; i++) { const a = Math.random() * 6.28, R = 25 + Math.random() * 75, gx = this.home.x + Math.cos(a) * R, gz = this.home.z + Math.sin(a) * R; if (flat(T, gx, gz) < .3 && T.height(gx, gz) > WATER + 2 && T.attrAt(gx, gz, 2) < 40) this.goal = [gx, gz]; }
      let v = 0; if (this.goal) {
        const w = Math.atan2(-(this.goal[0] - x), -(this.goal[1] - z)), d = Math.atan2(Math.sin(w - this.yaw), Math.cos(w - this.yaw)); this.yaw += clamp(d, -.7 * dt, .7 * dt); v = Math.abs(d) < .5 ? k.speed * (this.alert ? 1 : .55) : 0;
        const ax = x - Math.sin(this.yaw) * 7, az = z - Math.cos(this.yaw) * 7; if (Math.hypot(this.goal[0] - x, this.goal[1] - z) < 6 || v && (flat(T, ax, az) > .42 || T.height(ax, az) < WATER + 1)) { this.goal = null; this.wait = 1 + Math.random() * 5; v = 0; }
      }
      this.speed += clamp(v - this.speed, -5 * dt, 3 * dt); x -= Math.sin(this.yaw) * this.speed * dt; z -= Math.cos(this.yaw) * this.speed * dt; y = T.surface(x, z); T.normal(x, z, n);
    }
    this.vel.set(-Math.sin(this.yaw) * this.speed, 0, -Math.cos(this.yaw) * this.speed); this.pos.set(x, y + RIDE, z);
    f.set(-Math.sin(this.yaw), this.path ? Math.tan(this.climb) : 0, -Math.cos(this.yaw)); if (this.path) n.set(0, 1, 0); f.addScaledVector(n, -f.dot(n) * (this.path ? 0 : 1)).normalize(); r.crossVectors(f, n).normalize(); n.crossVectors(r, f); m4.makeBasis(r, n, f.negate()); q.setFromRotationMatrix(m4); this.mesh.quaternion.slerp(q, this.place ? 1 - Math.exp(-6 * dt) : 1); this.place = true; this.mesh.position.set(x, y, z);

    // turret: turns at its own pace, and fires only when it points at the target
    const dist = to.subVectors(P.pos, this.pos).length(), near = dist < k.range * 1.35; if (!this.alert && live && dist < k.range) { this.alert = true; this.site?.drones.forEach(d => { d.alert = true; }); }
    const { turret, gun, muzzle } = this.mesh.userData; let wy = 0, wp = 0;
    if (this.alert && live && near) { aim.copy(P.vel).multiplyScalar(dist / k.shot * .8).add(to); aim.y -= 1; aim.applyQuaternion(qi.copy(this.mesh.quaternion).invert()); wy = Math.atan2(-aim.x, -aim.z); wp = Math.atan2(aim.y, Math.hypot(aim.x, aim.z)); }
    const dy = Math.atan2(Math.sin(wy - this.turretYaw), Math.cos(wy - this.turretYaw)); this.turretYaw += clamp(dy, -k.turn * dt, k.turn * dt); wp = clamp(wp, -.12, k.elev); this.pitch += clamp(wp - this.pitch, -.6 * dt, .6 * dt); turret.rotation.y = this.turretYaw; gun.rotation.x = this.pitch; this.recoil = Math.max(0, this.recoil - dt * 1.6); gun.position.z = BUILD[this.kind].pivot[2] + this.recoil;
    if (this.speed > 3 && dist < 900 && Math.random() < dt * 9) game.fx.emit(3, x + Math.sin(this.yaw) * 3 + (Math.random() - .5) * 3, y + .4, z + Math.cos(this.yaw) * 3, 0, 1.2, 0, 1.8, .8, 3.4, .36, .31, .23, .3);
    this.cool -= dt; if (!this.alert || !live || dist > k.range || this.cool > 0 || Math.abs(dy) > .09 || Math.abs(wp - this.pitch) > .09) return;
    if (this.burst <= 0) this.burst = k.burst; this.burst--; this.cool = this.burst > 0 ? .13 : (k.cool + Math.random() * 1.2) / game.threat();
    if (!game.canSee(aim.copy(this.pos).setY(this.pos.y + 1.4), P.pos)) return;
    f.set(k.burst > 1 ? (this.burst & 1 ? 1.22 : -1.22) : 0, .05, -muzzle); gun.updateWorldMatrix(true, false); f.applyMatrix4(gun.matrixWorld); this.recoil = k.burst > 1 ? .08 : .45;
    game.enemyFire(this, dist, { from: f, speed: k.shot, dmg: k.dmg, spread: k.spread, big: k.burst === 1 });
  }
}
// A stretch of road that leads to a base without a tunnel on the way: the longest there is, up to max metres.
export function convoyRoad(roads, bases, max = 3000) {
  let best = null;
  for (const R of roads) {
    const N = R.x.length; for (const e of [1, -1]) {
      const at = i => e > 0 ? i : N - 1 - i, b = bases.pads.find(p => Math.hypot(wrapDelta(R.x[at(0)] - p.x), wrapDelta(R.z[at(0)] - p.z)) < 120); if (!b) continue;
      let c = 0; while (c < N - 1 && c * 4 < max && R.k[at(c)] !== 2) c++; if (best && best.n >= c) continue;
      const ox = b.x + wrapDelta(R.x[at(0)] - b.x) - R.x[at(0)], oz = b.z + wrapDelta(R.z[at(0)] - b.z) - R.z[at(0)], pts = []; for (let i = c - 1; i >= 0; i--) pts.push([R.x[at(i)] + ox, R.y[at(i)] + .15, R.z[at(i)] + oz]); best = { n: c, pts, base: b };
    }
  }
  return best;
}
