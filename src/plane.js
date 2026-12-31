// Aeroplanes (P-51D Mustang, A-10): models and flight dynamics. Same body axes and units as heli.js: right +X, up +Y, nose -Z, forces per unit of mass.
// Real figures behind the Mustang's numbers: 4,500 kg, 21.65 m2 of wing, about 1,500 hp, stall near 95 kt clean and 80 kt with full flaps.
import * as THREE from 'three';
import { U, patch, clamp, lerp, smoothstep, damp, wrapDelta } from './shared.js';
import { RUNWAY } from './base.js';

const G = 9.81, STALL = .27;
const v = () => new THREE.Vector3(), V3 = a => new THREE.Vector3(...a);
// wheel: lowest point; sit, tilt: how it stands; main, third: wheels (third is a tail wheel or a nose wheel); hard: parts that must not touch; drag, push: engine and airframe; roll: rolling speed; flap: angle
const SPEC = {
  mustang: { wheel: -1.943, sit: 1.85, tilt: .214, main: [[-1.78, -1.943, -.6], [1.78, -1.943, -.6]], third: [0, -.96, 3.92], hard: [[-5.6, 0, .6], [5.6, 0, .6], [0, -1.12, 1.4], [0, .1, 5.9], [0, -.6, -2.6]], prop: [0, -1.7, -3], inertia: [3, 5, 2.2], drag: .021, push: V => Math.min(4.9, 205 / Math.max(V, 1)), swing: 1, roll: 2.55, flap: .82 },
  a10: { wheel: -2.45, sit: 2.36, tilt: 0, main: [[-2.6, -2.45, .5], [2.6, -2.45, .5]], third: [.34, -2.43, -4.9], nose: true, hard: [[-8.7, .1, -.6], [8.7, .1, -.6], [0, -.95, 0], [0, 0, 8.1], [0, -.9, -6.6]], inertia: [9, 14, 9], drag: .036, push: V => 4.9 * (1 - V / 700), swing: 0, roll: 2.1, flap: .5 },
};
for (const k in SPEC) { const s = SPEC[k]; for (const n of ['main', 'hard']) s[n] = s[n].map(V3); for (const n of ['third', 'prop', 'inertia']) if (s[n]) s[n] = V3(s[n]); }
const v1 = v(), v2 = v(), v3 = v(), v4 = v(), right = v(), lift = v(), air = v(), qi = new THREE.Quaternion(), qd = new THREE.Quaternion(), ax = v();
const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));

export class Plane {
  constructor(type, gltf, t) {
    this.t = t; this.type = type; this.fixed = true; this.s = SPEC[type]; this.group = new THREE.Group();
    const model = gltf.scene.clone(true); model.rotation.y = Math.PI / 2;
    model.traverse(o => { if (!o.isMesh) return; o.castShadow = o.receiveShadow = true; o.material = patch(o.material.clone(), 'plane'); if (o.material.transparent) { o.castShadow = false; o.material.envMapIntensity = 1.6; o.material.depthWrite = false; } });
    const n = k => model.getObjectByName(k); this.group.add(model); this.body = model; this.prop = n('prop'); this.blades = n('blades'); this.fans = [n('fan_L'), n('fan_R')].filter(Boolean); this.gun = n('gun'); this.spin = 0; this.brk = 0;
    this.gear = { L: n('gear_L'), R: n('gear_R'), T: n('gear_T'), doors: n('doors') }; this.flapNodes = []; this.brkNodes = []; model.traverse(o => { if (o.name.startsWith('flap_')) this.flapNodes.push({ o, q: o.quaternion.clone() }); if (/^brk_..$/.test(o.name)) this.brkNodes.push({ o, q: o.quaternion.clone(), up: o.name.endsWith('U') ? -1 : 1 }); });
    if (this.prop) { this.disc = propDisc(); this.disc.position.copy(this.prop.position); model.add(this.disc); }
    for (const k of ['pos', 'vel', 'w', 'up', 'fwd']) this[k] = v();
    this.q = new THREE.Quaternion(); this.rot = 0; this.ctl = { pitch: 0, roll: 0, yaw: 0 }; this.reset(this.pos, 0, false);
  }
  reset(p, yaw, running) {
    this.pos.copy(p); this.pos.y += this.s.sit; this.vel.set(0, 0, 0); this.w.set(0, 0, 0);
    this.q.setFromAxisAngle(ax.set(0, 1, 0), yaw).multiply(qd.setFromAxisAngle(ax.set(1, 0, 0), this.s.tilt));            // the Mustang sits on its tail wheel
    this.rpm = running ? .4 : 0; this.engine = running; this.coll = 0; this.hp = this.t.hp; this.ammo = this.t.gun; this.msl = 0; this.gearDown = true; this.gearPos = 1; this.flap = 0; this.flapPos = 0; this.brake = 0;
    this.onGround = true; this.vrs = 0; this.shake = 0; this.dead = false; this.impact = 0; this.agl = 0; this.load = 1; this.thrust = 0; this.speed = 0; this.air = 0; this.alpha = 0; this.stall = 0; this.assist = null; this.guard = false; this.sens ??= 1; this.axes();
  }
  axes() { this.up.set(0, 1, 0).applyQuaternion(this.q); this.fwd.set(0, 0, -1).applyQuaternion(this.q); this.yaw = Math.atan2(-this.fwd.x, -this.fwd.z); right.set(1, 0, 0).applyQuaternion(this.q); }
  get bank() { return Math.atan2(-v4.set(1, 0, 0).applyQuaternion(this.q).y, this.up.y); }          // right wing down is positive

  // Approach path to the runway end ahead. Returns the guidance when the plane is set up to land there.
  approach(bases) {
    const b = bases.nearest(this.pos).pad, [x, z] = bases.local(b, this.pos.x, this.pos.z), y = this.pos.y - b.y;
    let best = null;
    for (const s of [1, -1]) {                         // landing towards +x or -x
      const yaw = s > 0 ? b.yaw : b.yaw + Math.PI, togo = s > 0 ? -RUNWAY.half + 130 - x : x - RUNWAY.half + 130, side = (z - RUNWAY.z) * s, err = wrap(yaw - this.yaw);
      if (togo < -850 || togo > 5000 || Math.abs(side) > 60 + Math.max(0, togo) * .45 || Math.abs(err) > .8) continue;
      best = { b, yaw, togo, side, err, y, path: Math.max(0, togo) * .062 + 2 };
    }
    return best;
  }

  // Can it climb over what lies ahead? If not, try out turns of different sizes and take the one that stays clearest of the ground.
  escape(cmd, dt, V) {
    this.evadeT = Math.max(0, (this.evadeT || 0) - dt); if ((this.escT = (this.escT || 0) - dt) > 0) return this.evadeT > 0; this.escT = .2;
    const climb = lerp(5, 15, smoothstep(60, 100, V)), zoom = Math.max(0, V * V - 4200) / 28, w0 = -G * Math.tan(clamp(this.bank, -1.2, 1.2)) / Math.max(V, 40), W = .17;
    const clear = turn => {
      let x = this.pos.x, z = this.pos.z, k = this.yaw, w = w0, left = turn, m = 1e9;
      for (let t = .5; t <= 15; t += .5) { const goal = Math.abs(left) < .04 ? 0 : Math.sign(left) * W; w += clamp(goal - w, -.07, .07); const a = w * .5; k += a; left -= a; x -= Math.sin(k) * V * .5; z -= Math.cos(k) * V * .5; m = Math.min(m, this.pos.y + climb * t + Math.min(zoom, 9 * t) * .8 - cmd.floor(x, z)); if (m < -400) break; }
      return m;
    };
    const ahead = clear(0); if (ahead > (this.evadeT ? 25 : 0)) { this.evadeT = 0; return false; }
    let best = -1e9; const old = this.evadeT > 0 ? this.way : null; for (const a of [.4, .8, 1.3, 1.9, 2.6, 3.2]) for (const e of [a, -a]) { const v = Math.min(clear(e), 60) - a * 6 + (old !== null && Math.abs(wrap(this.yaw + e - old)) < .5 ? 12 : 0) + (old !== null && Math.sign(e) === this.side ? 6 : 0); if (v > best) { best = v; this.pick = e; } }
    if (best < ahead + 5) return false; this.way = this.yaw + this.pick; this.side = Math.sign(this.pick); this.evadeT = 1; return true;
  }
  // Beginner mode: the pilot points, this flies there. It moves the same controls the advanced pilot has.
  instructor(cmd, dt) {
    const V = this.air, bank = this.bank, pitch = Math.asin(clamp(this.fwd.y, -1, 1)), path = V > 5 ? Math.asin(clamp(this.vel.y / V, -1, 1)) : 0;
    this.airbrake = 0; let yawT = cmd.yaw, pitchT = cmd.pitch, speed = cmd.speed, rudder = 0;
    const ap = cmd.slow && !this.onGround ? this.approach(cmd.bases) : null; this.assist = ap;
    const easy = cmd.slow && !this.evadeT;
    this.gearDown = this.onGround || easy && this.agl < 400 || this.agl < 6 && this.gearDown;
    this.flap = this.onGround ? (cmd.go ? .4 : 0) : V < (easy ? 100 : 82) && (easy || this.agl < 60) ? (easy ? 1 : .4) : 0;
    this.guard = false; this.brake = 0;
    if (this.onGround && V < 75 && !(cmd.go && V > 52)) {
      // take-off run: keep to the centre line; when slow, turn towards where the pilot looks
      const b = cmd.bases.nearest(this.pos).pad, [, z] = cmd.bases.local(b, this.pos.x, this.pos.z);
      for (const s of [0, Math.PI]) if (cmd.bases.onRunway(b, this.pos.x, this.pos.z, 4) && Math.abs(wrap(b.yaw + s - this.yaw)) < .5 && Math.abs(wrap(cmd.yaw - this.yaw)) < .7) yawT = b.yaw + s + clamp((z - RUNWAY.z) * (s ? -1 : 1) * .02, -.15, .15);
      const e = wrap(yawT - this.yaw); rudder = clamp(-e * 2.4 + this.w.y * .7, -1, 1);
      const taxi = Math.abs(e) > .3; this.coll = damp(this.coll, cmd.go ? (taxi ? clamp((7 - V) * .12, 0, .45) : 1) : 0, 2, dt); this.brake = !cmd.go ? 1 : taxi && V > 9 ? .6 : 0;
      this.ctl = { pitch: V > 25 && cmd.go ? .12 : this.s.nose ? .1 : -.3, roll: clamp(bank * -1.5, -1, 1), yaw: rudder };
      return { n: null, pitch: this.ctl.pitch, roll: this.ctl.roll, yaw: rudder };
    }
    if (this.onGround || this.agl < 25 && !cmd.slow) pitchT = Math.max(pitchT, .11);
    const tn = this.onGround || ap && ap.togo < 2500 ? null : cmd.tunnel;
    // look along the flight path and pull up early
    if (!tn) if (!ap || ap.togo > 800) {
      // Samples along the curve being flown. "zoom" is the height that speed can still be traded for.
      let steep = -9, soon = -9; const rate = -G * Math.tan(clamp(bank, -1.25, 1.25)) / Math.max(V, 40);
      const over = (a, t) => { const d = V * t, k = this.yaw + a + clamp(a ? 0 : rate * t * .5, -1.2, 1.2); return cmd.floor(this.pos.x - Math.sin(k) * d, this.pos.z - Math.cos(k) * d) - this.pos.y; };
      for (const t of [.35, .7, 1.2, 1.8, 2.5, 3.3, 4.2, 5.4, 6.8, 8.5, 11]) {
        const d = V * t, h = over(0, t), need = h + (ap ? -4 : cmd.strafe ? -3 : 12 + V * .1) + Math.max(0, -this.vel.y) * (ap || cmd.strafe ? .5 : 1.3);
        steep = Math.max(steep, Math.atan2(need, d) - (ap ? 0 : clamp((t - 1.2) * .035, 0, .24))); if (t < 3) soon = steep; if (ap && d > ap.togo - 500 || cmd.strafe && t > 1.1) break;                     // diving on a ground target: only the next second counts
      }
      if (ap) this.hill = steep; else if (steep + .06 > pitchT && !this.onGround && this.agl > 4) { pitchT = Math.min(.95, steep + .06); this.guard = steep > .12; if (this.guard) speed = 180; }
      if (ap || this.onGround) this.evadeT = 0; this.evading = !ap && !this.onGround && !cmd.strafe && this.escape(cmd, dt, V); if (this.evading) { yawT = this.yaw + clamp(wrap(this.way - this.yaw), -1.3, 1.3); this.guard = true; speed = 180; pitchT = Math.min(pitchT, Math.max(soon + .06, lerp(.04, .22, smoothstep(58, 100, V)))); }      // a turn needs speed: climb only as much as the next seconds ask for
    }
    if (ap) {
      yawT = ap.yaw + clamp(ap.side * (ap.togo > 900 ? .0022 : .006), -.5, .5); const want = ap.togo > -60 && this.agl > 9 ? -.062 + clamp((ap.path - ap.y) * .004, -.09, .10) : -Math.max(.5, this.agl * .16) / Math.max(V, 30);
      pitchT = want + (pitch - path); if (ap.togo > 800) pitchT = Math.max(pitchT, Math.min(.5, this.hill + .03 + pitch - path)); speed = ap.togo > 1500 ? 66 : 53; if (this.agl < 6) speed = 0;
    }
    if (tn) { yawT = tn.yaw + clamp(Math.atan2(tn.side, tn.d > 0 ? clamp(tn.d * .5, 90, 400) : 90), -.45, .45); pitchT = Math.atan(tn.g) + clamp(Math.atan2(tn.y - this.pos.y, Math.max(110, tn.d)), -.3, .3) + (pitch - path); speed = clamp(speed, 75, 110); this.gearDown = false; this.flap = 0; }      // fly down the middle of the tunnel
    this.airbrake = cmd.slow && V > speed + 4 ? 1 : 0;                                              // propeller in fine pitch
    pitchT = Math.min(pitchT, lerp(.02, 1, smoothstep(46, 95, V)));                                // never climb into a stall
    const dy = wrap(yawT - this.yaw), dp = pitchT - pitch, low = this.onGround ? .1 : clamp(this.agl / 50, .3, 1);
    // bank no further than the lift available at this speed can carry, with some kept for climbing
    const lifts = .00295 * V * V * (.25 + 5 * (STALL - .045) + .5 * this.flapPos) / G, most = Math.min(1.32 * low, Math.acos(clamp((1.12 + clamp((pitchT - path) * V * .12, 0, 1.6)) / Math.max(lifts, 1), .2, 1)));
    const bankT = clamp(-Math.atan(clamp(dy * 1.5, -1.1, 1.1) * V / G), -most, most), cb = Math.max(.24, Math.cos(bank));
    const spin = cmd.roll && !ap && !tn && !this.guard && this.agl > 120 && V > 65, over = spin || this.up.y < 0;                // a full roll, or on the way back from one
    const n = over ? clamp(this.up.y * (1 + dp * V * 1.2 / G), -1.5, 3) : clamp(Math.cos(pitch) / cb + dp * V * 1.9 / G * Math.max(.35, Math.cos(bank)), -1.6, 6.8);
    const roll = spin ? cmd.roll : clamp(wrap(bankT - bank) * 1.7 / Math.max(1, this.sens) + this.w.z * .18, -1, 1);
    this.coll = damp(this.coll, clamp((speed - V) * .09 + .42 + pitchT * 1.2, 0, cmd.boost || this.guard ? 1.3 : 1), 2.5, dt);
    rudder = clamp(-dy * 2, -.35, .35) * smoothstep(.35, .05, Math.abs(dy)); this.ctl = { pitch: clamp(-(n - 1) / 5, -1, 1), roll, yaw: rudder };
    return { n, roll, yaw: rudder, soft: true };
  }

  step(dt, c, ground, cmd) {
    this.axes(); const low = ground(this.pos.x, this.pos.z); this.agl = this.pos.y + this.s.wheel - low;
    const V = this.air = this.vel.length(); this.speed = V; const vb = v3.copy(this.vel).applyQuaternion(qi.copy(this.q).invert());
    const alpha = V > 6 ? Math.atan2(-vb.y, Math.max(1, -vb.z)) : 0, beta = V > 6 ? clamp(vb.x / V, -.6, .6) : 0; this.alpha = alpha;
    let s; if (cmd) s = this.instructor(cmd, dt);
    else { this.coll = c.coll; this.brake = c.brake; this.ctl = { pitch: c.pitch, roll: c.roll, yaw: c.yaw }; s = { n: null, pitch: c.pitch, roll: c.roll, yaw: c.yaw }; if (c.auto) { this.gearDown = this.onGround || this.agl < 250 && V < 82; this.flap = V < 80 ? (this.gearDown && !this.onGround ? .8 : .35) : 0; if (this.onGround && c.coll < .04) this.brake = 1; } }
    this.gearPos = clamp(this.gearPos + (this.gearDown ? dt : -dt) / 3.2, 0, 1); this.flapPos += clamp(this.flap - this.flapPos, -dt * .4, dt * .4);
    // engine and propeller
    const idle = .38, want = this.engine ? lerp(idle, 1, clamp(this.coll * 1.4, 0, 1)) : clamp(V / 160, 0, .5) * (V > 30 ? 1 : 0); this.rpm = damp(this.rpm, want, this.engine ? 1.1 : .5, dt);
    const T = this.engine ? this.coll * this.s.push(V) * smoothstep(.2, .55, this.rpm) : -.25 * smoothstep(20, 80, V);
    // wing
    const Q = .00295 * V * V, near = 1 + .12 * Math.exp(-Math.max(0, this.agl) / 3), max = 1.45 + .5 * this.flapPos;
    let CL = (.25 + 5 * alpha + .5 * this.flapPos) * near; const a = Math.abs(alpha); this.stall = damp(this.stall, V > 20 && !this.onGround ? smoothstep(STALL - .025, STALL + .05, a) : 0, 10, dt);
    CL = clamp(CL, -1.1, max) * (1 - .42 * smoothstep(STALL, STALL + .16, a));
    const CD = this.s.drag + .055 * CL * CL + .028 * this.gearPos + .055 * this.flapPos + 1.1 * smoothstep(STALL - .03, 1.2, a) + .5 * beta * beta + (cmd && this.airbrake ? .055 : 0); const L = Q * CL * (this.onGround ? 1 - .7 * this.brake : 1); this.load = L / G; this.thrust = T;
    const F = v4.set(0, -G, 0).addScaledVector(this.fwd, T);
    if (V > 1) { air.copy(this.vel).divideScalar(V); lift.crossVectors(right, air).normalize(); F.addScaledVector(lift, L).addScaledVector(air, -Q * CD).addScaledVector(right, -Q * beta * 1.15); }
    // stick -> turn rates
    const auth = smoothstep(9, 42, V), aMax = s.soft ? STALL - .045 : STALL + .035, n = s.n ?? this.up.y - s.pitch * (s.pitch < 0 ? 6.2 : 3.4);
    const aT = clamp((n * G / Math.max(Q, .5) / near - .25 - .5 * this.flapPos) / 5, -.2, aMax);
    let rx = (L - G * this.up.y) / Math.max(V, 14) + 3.4 * (aT - alpha), ry = G * right.y / Math.max(V, 20) - 2.4 * beta - s.yaw * .34, rz = -s.roll * this.s.roll * (cmd && (this.guard || this.assist || cmd.tunnel) ? Math.max(1, this.sens) : this.sens) * smoothstep(12, 70, V) + beta * .25;
    if (this.onGround) { rx = (s.n == null ? -s.pitch * .75 : clamp(n - 1, -.4, 1) * .5) * auth; ry = -s.yaw * .45 * auth - 1.4 * beta; }
    if (!cmd && this.engine) { const swing = this.s.swing * clamp(this.coll, 0, 1) * (1 - smoothstep(20, 75, V)); ry += .13 * swing * smoothstep(3, 14, V); if (!this.onGround) rz += .25 * swing; }     // propeller torque pulls left
    if (this.stall > .05) { const k = this.stall * .9; rx += (Math.random() - .5) * k * 2 - .5 * this.stall; rz += (Math.random() - .5) * k * 5 + Math.sign(beta || .1) * this.stall * .7; this.shake = Math.max(this.shake, this.stall * .8); }
    const K = Math.min(1, 6.5 * auth * dt); this.w.x += (rx - this.w.x) * K; this.w.y += (ry - this.w.y) * K; this.w.z += (rz - this.w.z) * K;
    // undercarriage: sprung wheels that roll forwards and grip sideways
    const wW = v1.copy(this.w).applyQuaternion(this.q), M = v2.set(0, 0, 0); let down = 0;
    const roll = new THREE.Vector3(this.fwd.x, 0, this.fwd.z).normalize(), side = new THREE.Vector3(-roll.z, 0, roll.x);
    const touch = (pt, k, d, fr, fs, hard) => {
      const r = pt.clone().applyQuaternion(this.q), pen = ground(this.pos.x + r.x, this.pos.z + r.z) - (this.pos.y + r.y); if (pen <= 0) return 0;
      const vp = wW.clone().cross(r).add(this.vel); if (-vp.y > 2) this.impact = Math.max(this.impact, -vp.y * (hard ? 1.6 : 1.15)); if (hard) this.impact = Math.max(this.impact, V * .6);
      const N = clamp(k * pen - d * vp.y, 0, 90), a1 = vp.dot(roll), a2 = vp.dot(side), P = new THREE.Vector3(0, N, 0).addScaledVector(roll, -clamp(a1 * 6, -fr * N, fr * N)).addScaledVector(side, -clamp(a2 * 8, -fs * N, fs * N));
      F.add(P); M.add(r.cross(P)); return N;
    };
    if (this.gearPos > .85) {
      const b = .018 + .12 * this.brake; for (const p of this.s.main) if (touch(p, 46, 6.5, b, .75)) down++;
      const tail = touch(this.s.third, 16, 3.2, .02, this.s.nose ? .08 : V < 22 ? .25 : .6); if (tail && V < 22) { const yr = -s.yaw * clamp(V / 7, 0, .75); this.w.y += (yr - this.w.y) * Math.min(1, 6 * dt); }
    }
    // Most of the braking acts at the centre of gravity and ignores wheel load, so it bites from touchdown and cannot tip the nose over.
    if (down) F.addScaledVector(roll, -clamp(this.vel.dot(roll) * 5, -6.5, 6.5) * this.brake * Math.min(1, down / 2));
    for (const p of this.s.hard) touch(p, 60, 8, .5, .5, true);
    this.strike = false; if (this.s.prop) { const p = this.s.prop.clone().applyQuaternion(this.q).add(this.pos); if (this.rpm > .2 && this.up.y > 0 && p.y < ground(p.x, p.z)) this.strike = true; }
    M.applyQuaternion(qi.copy(this.q).invert()); const I3 = this.s.inertia; this.w.x += M.x / I3.x * dt; this.w.y += M.y / I3.y * dt; this.w.z += M.z / I3.z * dt; this.onGround = down > 0;
    if (down) { this.w.z *= Math.exp(-2.5 * dt); if (V < 25) this.w.x *= Math.exp(-1.5 * dt); }
    this.vel.addScaledVector(F, dt); if (this.onGround && this.brake > .5 && V < .4) { this.vel.x *= .9; this.vel.z *= .9; }
    this.pos.addScaledVector(this.vel, dt); const wl = this.w.length(); if (wl > 1e-6) this.q.multiply(qd.setFromAxisAngle(ax.copy(this.w).divideScalar(wl), wl * dt)).normalize();
  }
  animate(dt) {
    this.group.position.copy(this.pos); this.group.quaternion.copy(this.q); this.rot += this.rpm * dt * 60;
    if (this.prop) { this.prop.rotation.x = this.blades.rotation.x = this.rot; const k = smoothstep(.12, .34, this.rpm); this.disc.material.uniforms.k.value = k; this.disc.material.uniforms.ph.value = this.rot * .23; this.blades.visible = k < .8; }
    for (const f of this.fans) f.rotation.x = this.rot * .7; if (this.gun) { this.spin = Math.max(0, this.spin - dt * 1.6); this.gun.rotation.x += this.spin * dt * 40; }
    const g = this.gear, f = 1 - this.gearPos, e = f * f * (3 - 2 * f), out = this.gearPos > .01; g.T.visible = out;
    if (this.s.nose) { if (g.doors) g.doors.visible = out; g.L.rotation.z = g.R.rotation.z = e * 1.5; g.T.rotation.z = e * 1.5; }                       // all three fold forwards; the main wheels stay half in view
    else { g.L.visible = g.R.visible = g.doors.visible = out; g.L.rotation.x = -e * 1.5; g.R.rotation.x = e * 1.5; g.T.rotation.z = e * 1.35; }
    for (const { o, q } of this.flapNodes) o.quaternion.copy(q).multiply(qd.setFromAxisAngle(ax.set(0, 0, 1), this.flapPos * this.s.flap));
    if (this.brkNodes.length) { this.brk = damp(this.brk, this.airbrake || this.onGround && this.brake > .5 && this.speed > 4 ? 1 : 0, 4, dt); for (const { o, q, up } of this.brkNodes) o.quaternion.copy(q).multiply(qd.setFromAxisAngle(ax.set(0, 0, 1), up * this.brk * .8)); }
  }
}
export function propDisc() {
  const m = new THREE.Mesh(new THREE.CircleGeometry(1.7, 48), new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, toneMapped: false, uniforms: { k: { value: 0 }, ph: { value: 0 } },
    vertexShader: 'varying vec2 q; void main(){ q = position.xy/1.7; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.); }',
    fragmentShader: 'varying vec2 q; uniform float k, ph; void main(){ float r = length(q), a = atan(q.y,q.x), s = .5+.5*cos(a*4.+ph); vec3 c = mix(vec3(.03), vec3(.55,.42,.05), smoothstep(.945,.955,r)*.3); gl_FragColor = vec4(c, k*(.05+.13*s*s*s)*smoothstep(.12,.24,r)*smoothstep(1.,.985,r)); }',
  }));
  m.rotation.y = Math.PI / 2; return m;
}
