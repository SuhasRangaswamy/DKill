// Helicopter model and flight dynamics. Body axes: right +X, up +Y, nose -Z. Forces are per unit of mass (m/s^2).
import * as THREE from 'three';
import { U, patch, clamp, smoothstep, damp } from './shared.js';

const G = 9.81, SKID = -2.0;
export const TYPES = {
  viper: { file: 'viper.glb', name: 'AH-1Z VIPER', role: 'Attack', hp: 100, gun: 750, msl: 8, mass: 7200, sling: 1800, agility: 1.15, power: 2.05, drag: 1, muzzles: [[0, -1.35, -6.2]], rate: 11, dmg: 9, desc: 'Fast and nimble. Chin 20 mm cannon, 8 guided missiles.' },
  venom: { file: 'venom.glb', name: 'UH-1Y VENOM', role: 'Utility', hp: 160, gun: 1600, msl: 4, mass: 7000, sling: 3000, agility: .92, power: 1.95, drag: 1.25, muzzles: [[1.75, -.9, -1.6], [-1.75, -.9, -1.6]], rate: 20, dmg: 5.5, desc: 'Tough and steady. Twin door miniguns, 4 guided missiles.' },
  // rotor: radius, hub above the origin, blades, way it turns (-1: clockwise from above, as on French helicopters)
  as350: { file: 'as350.glb', name: 'AS350 ECUREUIL', role: 'Light', metric: true, hp: 85, gun: 500, msl: 4, mass: 2100, sling: 1400, agility: 1.25, power: 2.2, drag: 1.15, muzzles: [[-1.42, -1.26, -2.45]], rate: 13, dmg: 8, rotor: { R: 5.35, y: 1.0, n: 3, spin: -1, tail: .93 },
    skids: [[-1.12, -2, -1.9], [1.12, -2, -1.9], [-1.12, -2, 1.7], [1.12, -2, 1.7]], hard: [[0, -.75, -3.3], [0, -1.1, 7.3], [0, -1.35, 0]], desc: 'Light and agile. Gun pod and 4 guided missiles in the campaign.' },
  // hauler: carries cargo only, so it has no weapons and no place in the campaign. ahead: where a load lies in front of it, tips: points tested against structures
  mi17: { file: 'mi17.glb', name: 'Mi-17', role: 'Transport', metric: true, hauler: true, hp: 220, gun: 0, msl: 0, mass: 11000, sling: 4000, agility: .75, power: 1.8, drag: 1.7, muzzles: [], rate: 1, dmg: 0, far: 1.4, ahead: 9.2, rotor: { R: 10.65, y: 2.45, n: 5, spin: -1, tail: 1.95 },
    skids: [[-.8, -2, -2.78], [.8, -2, -2.78], [-2.25, -2, 1.5], [2.25, -2, 1.5]], hard: [[0, -.7, -5.2], [0, -.15, 11.3], [0, -1.4, 0]], tips: [[0, -.4, -5.4], [-10.65, 2.2, 0], [10.65, 2.2, 0], [0, 2.2, -10.65], [0, 1.6, 13], [0, 2.7, 0]], desc: 'Big and steady. Carries 4,000 kg. No weapons.' },
  mustang: { file: 'mustang.glb', name: 'P-51D MUSTANG', role: 'Fighter', fixed: true, hp: 110, gun: 1880, msl: 0, muzzles: [2.20, 2.42, 2.64].flatMap(x => [[-x, -.31, -.75], [x, -.31, -.75]]), rate: 72, dmg: 3.4, desc: 'Fast. Six .50 calibre guns, no missiles. Needs a runway.' },
  // strike: has ground targets in free flight. mv: shell speed, reach: how far the sight ranges, meet: where the shells cross the line of sight, far: camera distance
  a10: { file: 'a10.glb', name: 'A-10 THUNDERBOLT', role: 'Attack', fixed: true, jet: true, strike: true, hp: 240, gun: 1174, msl: 0, muzzles: [[0, -.575, -8.1]], rate: 65, dmg: 15, mv: 1000, reach: 1600, meet: 1100, far: 1.35, span: 7.4, tips: [[0, -.3, -7.8], [-8.6, .1, -.2], [8.6, .1, -.2], [0, 2.3, 6.6], [0, 0, 0]], desc: 'Tough tank killer. 30 mm seven-barrel gun. Needs a runway.' },
};
const SKIDS = [[-1.3, SKID, -2.2], [1.3, SKID, -2.2], [-1.3, SKID, 1.7], [1.3, SKID, 1.7]].map(a => new THREE.Vector3(...a));
const HARD = [[0, -.7, -4.7], [0, .2, 8.8], [0, -1.2, 0]].map(a => new THREE.Vector3(...a));
const ROTOR = { R: 7, y: 2.45, n: 4, spin: 1 };
const INERTIA = new THREE.Vector3(5, 4.5, 1.6);
const v1 = new THREE.Vector3(), v2 = new THREE.Vector3(), v3 = new THREE.Vector3(), v4 = new THREE.Vector3(), qi = new THREE.Quaternion(), qd = new THREE.Quaternion();

export class Heli {
  constructor(type, gltf) {
    this.t = TYPES[type]; this.type = type;
    this.group = new THREE.Group();
    const t = this.t, M = t.metric, ro = this.ro = t.rotor || ROTOR, vec = a => new THREE.Vector3(...a); this.skids = t.skids?.map(vec) || SKIDS; this.hard = t.hard?.map(vec) || HARD;
    const model = gltf.scene.clone(true); model.scale.setScalar(M ? 1 : 1 / .0165); model.rotation.y = Math.PI / 2; model.position.y = M ? SKID : 4.36 + SKID; this.arms = model.getObjectByName('weapons');
    model.traverse(o => { if (!o.isMesh) return; o.castShadow = o.receiveShadow = true; o.material = patch(o.material.clone(), 'heli'); if (o.material.transparent) { o.castShadow = false; o.material.envMapIntensity = 1.6; } });
    this.body = model.getObjectByName('body'); this.group.add(model); this.mainRotor = model.getObjectByName('main_rotor'); this.tailRotor = model.getObjectByName('tail_rotor');
    const blur = (r) => new THREE.Mesh(new THREE.CircleGeometry(r, 48), new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide, toneMapped: false, uniforms: { ...U, k: { value: 0 }, ph: { value: 0 }, R: { value: r }, n: { value: ro.n } },
      vertexShader: 'varying vec2 q; uniform float R; void main(){ q = position.xy/R; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }',
      fragmentShader: 'varying vec2 q; uniform float k, ph, n; void main(){ float r = length(q), a = atan(q.y,q.x); float s = .55+.45*cos(a*n+ph); gl_FragColor = vec4(vec3(.05,.055,.06), k*(.10+.16*s*s)*smoothstep(.08,.2,r)*smoothstep(1.,.985,r)); }',
    }));
    this.disc = blur(M ? ro.R : .122); this.disc.rotation.x = -Math.PI / 2; this.disc.position.copy(this.mainRotor.position); this.disc.position.y -= M ? .03 : .003; model.add(this.disc);
    this.tdisc = blur(M ? ro.tail : .0225); this.tdisc.position.copy(this.tailRotor.position); model.add(this.tdisc);
    this.pos = new THREE.Vector3(); this.vel = new THREE.Vector3(); this.q = new THREE.Quaternion(); this.w = new THREE.Vector3();
    this.up = new THREE.Vector3(); this.fwd = new THREE.Vector3(); this.rot = 0; this.reset(this.pos, 0, false);
  }
  reset(p, yaw, running) {
    this.pos.copy(p); this.pos.y -= SKID; this.vel.set(0, 0, 0); this.w.set(0, 0, 0); this.q.setFromAxisAngle(v1.set(0, 1, 0), yaw);
    this.rpm = running ? 1 : 0; this.engine = running; this.coll = 0; this.hp = this.t.hp; this.ammo = this.t.gun; this.msl = this.t.msl;
    this.onGround = true; this.vrs = 0; this.shake = 0; this.dead = false; this.impact = 0; this.agl = 0; this.load = 1; this.etl = 0; this.thrust = 0; this.keepP = this.keepB = null; this.axes();
  }
  axes() { this.up.set(0, 1, 0).applyQuaternion(this.q); this.fwd.set(0, 0, -1).applyQuaternion(this.q); this.yaw = Math.atan2(-this.fwd.x, -this.fwd.z); }

  // Nobody at the controls (in the menu, or when the flight is over): a flight computer holds the hover.
  autopilot(cmd) {
    const sy = Math.sin(this.yaw), cy = Math.cos(this.yaw);
    let climb = cmd.climb;
    if (!climb && !this.onGround) { if (this.hold == null) this.hold = this.pos.y + this.vel.y * .6; climb = clamp((this.hold - this.pos.y) * .8, -6, 6); } else this.hold = null;
    if (climb < 0) climb = Math.max(climb, -Math.max(1.1, this.agl * .55));          // flare before touchdown
    const f = clamp(.9 * (sy * this.vel.x + cy * this.vel.z), -5, 5), s = clamp(-.9 * (cy * this.vel.x - sy * this.vel.z), -5, 5), ax = -sy * f + cy * s, az = -cy * f - sy * s, up = clamp(2.2 * (climb - this.vel.y), -6, 9);
    const dr = this.dragAccel, a = v1.set(ax - dr.x, up, az - dr.z);
    a.y += G; if (this.lift) a.sub(this.lift);                                          // carry the sling load too
    const h = Math.hypot(a.x, a.z), lim = a.y * .52; if (h > lim) { a.x *= lim / h; a.z *= lim / h; }
    if (this.onGround && cmd.climb <= 0) return { thrust: 1.5, x: 0, y: 0, z: 0 };
    const thrust = clamp(a.dot(this.up), 0, G * this.t.power) * this.rpm * this.rpm;
    const e = v2.crossVectors(this.up, a.normalize()).applyQuaternion(qi.copy(this.q).invert());
    let dy = cmd.yaw - this.yaw; dy = Math.atan2(Math.sin(dy), Math.cos(dy));
    return { thrust, x: clamp(e.x * 3.2, -1.2, 1.2), z: clamp(e.z * 3.2, -1.6, 1.6), y: clamp(dy * 2.4, -1.5, 1.5) };
  }

  step(dt, c, ground, cmd) {
    const g = this.t; this.axes();
    const low = ground(this.pos.x, this.pos.z); this.agl = this.pos.y + SKID - low;
    const vb = v3.copy(this.vel).applyQuaternion(qi.copy(this.q).invert()), hs = Math.hypot(this.vel.x, this.vel.z), V = this.vel.length();
    this.speed = hs;
    // rotor speed: engine drives it, collective loads it, descending air can keep it turning (autorotation)
    if (this.engine) this.rpm += clamp(1 - this.rpm, -.2, .13) * dt * (this.rpm > .97 ? 2 : 1);
    else this.rpm += (Math.max(0, -this.vel.y) * .016 * (1 - this.coll) * this.rpm - (.035 + .16 * this.coll) * this.rpm) * dt;
    this.rpm = clamp(this.rpm, 0, 1.06); if (this.engine && this.rpm > .985) this.rpm = damp(this.rpm, 1, 1, dt);
    const R2 = this.rpm * this.rpm;
    // airframe drag (body axes), back to world
    const D = v4.set(-vb.x * (.018 + .0016 * V), -vb.y * (.01 + .0008 * V), -vb.z * (.007 + .00034 * V * g.drag)).applyQuaternion(this.q);
    this.dragAccel = (this.dragAccel || new THREE.Vector3()).copy(D);

    let thrust, rx, ry, rz;
    this.etl = smoothstep(3, 24, hs);                                                // lift gained from forward speed, over a wide range
    if (cmd) { const f = this.autopilot(cmd); D.copy(this.dragAccel); thrust = f.thrust; rx = f.x; ry = f.y; rz = f.z; this.coll = damp(this.coll, thrust / (G * g.power), 4, dt); this.vrs = 0; }
    else {
      const coll = c.coll, ge = 1 + .17 * Math.exp(-Math.max(0, this.agl) / 4.5) * (1 - this.etl);
      const vrs = this.vel.y < -5.2 && hs < 9 && coll > .2 && this.agl > 6 && this.engine ? 1 : 0; this.vrs = damp(this.vrs, vrs, vrs ? .9 : 2.5, dt);
      thrust = (G * g.power * coll * (1 + .16 * this.etl) * ge * (1 - .5 * this.vrs) - .66 * this.vel.y) * R2; thrust = clamp(thrust, -4, G * 2.7);
      this.coll = coll;
      const s = g.agility, stall = smoothstep(78, 95, V);
      rx = -c.pitch * .85 * s + Math.max(0, -vb.z) * .0015 + stall * .35;         // flap-back: the nose rises with speed
      rz = -c.roll * 1.25 * s + stall * .5;                                        // retreating blade stall rolls left
      const grip = this.onGround ? smoothstep(.55, .95, this.load) : 1;               // skids hold the heading until light
      ry = (-c.yaw * 1.0 * s - (coll - .47) * this.ro.spin * R2 * (1 - .45 * this.etl)) * grip - vb.x * .012 * smoothstep(4, 25, V);   // rotor torque, weathervaning
      if (c.autoYaw) {                                                           // beginner: the pedals cancel the torque, hold the nose in the hover and follow the bank
        const bank = Math.atan2(-v1.set(1, 0, 0).applyQuaternion(this.q).y, this.up.y), free = .05 * (1 - this.etl), b = Math.abs(bank) < free ? 0 : bank - Math.sign(bank) * free, own = -(coll - .47) * this.ro.spin * R2 * (1 - .45 * this.etl);
        ry = (-G * Math.tan(clamp(b, -.9, .9)) / Math.max(V, 12) - vb.x * .06 * this.etl) * grip; this.pedal = clamp((own - ry) / s, -1, 1);
      }
      // Stability system, as on the real aircraft: with the stick centred it keeps the attitude, and it levels small leftovers for the hover.
      if (c.keep && !this.onGround && !stall && this.vrs < .2) {
        const p = Math.asin(clamp(this.fwd.y, -1, 1)), b = Math.atan2(-v1.set(1, 0, 0).applyQuaternion(this.q).y, this.up.y);
        if (Math.abs(c.pitch) > .05) this.keepP = null; else if (this.keepP == null) { if (Math.abs(this.w.x) < .03) this.keepP = Math.abs(p) < .035 ? 0 : p; } else rx += clamp((this.keepP - p) * 1.6, -.2, .2);
        if (Math.abs(c.roll) > .05) this.keepB = null; else if (this.keepB == null) { if (Math.abs(this.w.z) < .03) this.keepB = Math.abs(b) < .06 ? 0 : b; } else rz += clamp((b - this.keepB) * 1.6, -.2, .2);
      } else this.keepP = this.keepB = null;
      if (c.coordinate) {                                                        // phone: turn co-ordination replaces the pedals
        const bank = Math.atan2(-v1.set(1, 0, 0).applyQuaternion(this.q).y, this.up.y);
        ry += (-G * Math.tan(clamp(bank, -.9, .9)) / Math.max(V, 12) - vb.x * .06 - ry) * c.coordinate;
      }
      const n = this.vrs * .5 + stall * .3;
      if (n > .02) { rx += (Math.random() - .5) * n * 1.6; rz += (Math.random() - .5) * n * 1.6; }
      this.shake = Math.max(this.shake, n * .5, (1 - Math.abs(this.etl * 2 - 1)) * .012);       // the shudder of the transition is felt, but no longer moves the controls
      if (!c.autoYaw) D.addScaledVector(v1.set(1, 0, 0).applyQuaternion(this.q), .45 * this.ro.spin * coll * R2 * (1 - this.etl));    // tail-rotor drift to the right
    }
    this.load = thrust / G; this.thrust = thrust;
    const K = (cmd ? 6.5 : 3.6) * R2;                                                // the flight computer's damping keeps it from swinging past
    this.w.x += (rx - this.w.x) * Math.min(1, K * dt); this.w.z += (rz - this.w.z) * Math.min(1, K * dt); this.w.y += (ry * R2 - this.w.y) * Math.min(1, (2.4 * R2 + .1) * dt);
    this.vel.addScaledVector(D, dt).addScaledVector(this.up, thrust * dt); this.vel.y -= G * dt; if (this.sling) this.vel.addScaledVector(this.sling, dt);

    // contact: skids on springs with friction, plus nose, tail and belly
    let touching = 0; const T = v1.set(0, 0, 0), wW = this.w.clone().applyQuaternion(this.q);
    const contact = (pt, k, c2, mu, hard) => {
      const r = v2.copy(pt).applyQuaternion(this.q), gx = this.pos.x + r.x, gz = this.pos.z + r.z, pen = ground(gx, gz) - (this.pos.y + r.y);
      if (pen <= 0) return;
      const vp = wW.clone().cross(r).add(this.vel);
      if (-vp.y > 2) this.impact = Math.max(this.impact, -vp.y * (hard ? 1.6 : 1)); if (hard) this.impact = Math.max(this.impact, V * .8);
      const N = clamp(k * pen - c2 * vp.y, 0, 90), vt = Math.hypot(vp.x, vp.z), f = vt > 1e-4 ? Math.min(mu * N, vt * 7) / vt : 0;
      const F = new THREE.Vector3(-vp.x * f, N, -vp.z * f); this.vel.addScaledVector(F, dt); T.add(r.clone().cross(F));
      if (!hard) touching++;
    };
    for (const p of this.skids) contact(p, 31, 3.4, .75, false);
    for (const p of this.hard) contact(p, 60, 8, .5, true);
    if (touching || T.lengthSq()) { T.applyQuaternion(qi.copy(this.q).invert()); this.w.x += T.x / INERTIA.x * dt; this.w.y += T.y / INERTIA.y * dt; this.w.z += T.z / INERTIA.z * dt; }
    this.onGround = touching >= 2;
    if (cmd && this.onGround && cmd.climb <= 0) { this.w.multiplyScalar(Math.exp(-4 * dt)); this.vel.x *= Math.exp(-3 * dt); this.vel.z *= Math.exp(-3 * dt); }

    this.pos.addScaledVector(this.vel, dt);
    const wl = this.w.length(); if (wl > 1e-6) this.q.multiply(qd.setFromAxisAngle(v2.copy(this.w).divideScalar(wl), wl * dt)).normalize();
    // rotor strike
    this.strike = false; const hub = v2.set(0, this.ro.y, 0).applyQuaternion(this.q).add(this.pos);
    if (this.rpm > .2 && this.pos.y - low < 14) for (let a = 0; a < 8; a++) {
      const t = v4.set(Math.cos(a * .7854) * this.ro.R, 0, Math.sin(a * .7854) * this.ro.R).applyQuaternion(this.q).add(hub); if (t.y < ground(t.x, t.z)) this.strike = true;
    }
  }
  animate(dt) {
    this.group.position.copy(this.pos); this.group.quaternion.copy(this.q);
    this.rot += this.rpm * dt * 31; this.mainRotor.rotation.y = this.rot * this.ro.spin; this.tailRotor.rotation.z = this.rot * 3.1;
    const k = smoothstep(.35, .85, this.rpm);
    this.disc.material.uniforms.k.value = this.tdisc.material.uniforms.k.value = k; this.disc.material.uniforms.ph.value = this.rot * this.ro.n * this.ro.spin;
  }
}
