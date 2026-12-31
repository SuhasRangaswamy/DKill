import { clamp, damp, lerp, smoothstep } from './shared.js';

// Keyboard and gamepad, turned into the two control schemes. The mouse only looks around (see lookAround in main.js).
export class Input {
  constructor(canvas) {
    this.k = new Set(); this.once = new Set(); this.msl = false; this.mx = this.my = 0; this.canvas = canvas; this.locked = false; this.capture = false; this.turn = 0; this.run = 0;
    this.touch = null; this.ff = 0; this.shown = { pitch: 0, roll: 0, yaw: 0 }; this.stick = { x: 0, y: 0 }; this.coll = 0; this.ped = 0; this.active = false; this.sens = 1;
    addEventListener('keydown', e => { if (!this.active) return; if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Tab'].includes(e.code)) e.preventDefault(); if (!e.repeat) this.once.add(e.code); this.k.add(e.code); });
    addEventListener('keyup', e => this.k.delete(e.code)); addEventListener('blur', () => this.clear());
    canvas.addEventListener('mousedown', () => { if (this.active && !this.touch && !this.locked) this.lock(); }); addEventListener('contextmenu', e => e.preventDefault());
    addEventListener('mousemove', e => { if (this.active && !this.touch && (this.locked || e.target === canvas)) { this.mx += clamp(e.movementX, -150, 150); this.my += clamp(e.movementY, -150, 150); } });
    document.addEventListener('pointerlockchange', () => { const was = this.locked; this.locked = document.pointerLockElement === canvas; if (was && !this.locked && this.onUnlock) this.onUnlock(); });
  }
  lock() { if (this.touch || !this.capture) return; try { const p = this.canvas.requestPointerLock(); if (p && p.catch) p.catch(() => {}); } catch { /* drag to aim instead */ } }
  clear() { this.k.clear(); this.msl = false; this.mx = this.my = 0; this.turn = this.run = 0; this.touch?.release(); }
  // The player's sensitivity (.5 to 1.5) bends the response: small movements do less or more, all the way over is always everything.
  curve(v) { return Math.sign(v) * Math.abs(v) ** (1 / this.sens); }
  lean() { const a = this.touch.attitude(); return { fwd: this.curve(a.fwd), right: this.curve(a.right) }; }
  // Phones: in forward flight the torque pedals do nothing, so the nose stays steady for shooting.
  forwardFlight(h) { const f = -(h.vel.x * Math.sin(h.yaw) + h.vel.z * Math.cos(h.yaw)); this.ff = this.touch ? smoothstep(9, 14, f) : 0; return this.ff; }
  // Helicopters on a phone: tilt asks for an attitude and a stabiliser holds it, as a raw rate stick is unflyable by tilting.
  touchAdvanced(dt, h) {
    const T = this.touch, at = this.lean(), ff = this.forwardFlight(h);
    this.coll = T.lever(this.coll);
    this.ped = damp(this.ped, T.pedals() * (1 - ff), 6, dt);
    const vf = -(h.vel.x * Math.sin(h.yaw) + h.vel.z * Math.cos(h.yaw)), vs = h.vel.x * Math.cos(h.yaw) - h.vel.z * Math.sin(h.yaw);
    let pitch = -at.fwd * .34, bank = at.right * .62;
    if (!h.onGround && h.speed < 9) {                                        // gentle drift damping in the hover when held level
      if (!at.fwd) pitch += clamp(vf * .025, -.1, .1); if (!at.right) bank -= clamp(vs * .03, -.1, .1);
    }
    this.ask = h.onGround || !this.ask ? { p: pitch, b: bank } : { p: damp(this.ask.p, pitch, 4.5, dt), b: damp(this.ask.b, bank, 6, dt) }; pitch = this.ask.p; bank = this.ask.b;      // takes the edge off quick tilts
    const nowPitch = Math.asin(clamp(h.fwd.y, -1, 1)), nowBank = Math.atan2(-2 * (h.q.x * h.q.y + h.q.w * h.q.z), h.up.y), s = h.t.agility;
    this.stick.y = clamp(-(pitch - nowPitch) * 2.6 / (.85 * s), -1, 1); this.stick.x = clamp((bank - nowBank) * 2.6 / (1.25 * s), -1, 1);
    this.shown = { pitch: at.fwd, roll: at.right, yaw: this.ped };
    return { coll: this.coll, pitch: this.stick.y, roll: this.stick.x, yaw: this.ped, coordinate: ff };
  }
  // --- aeroplane. Beginner returns a direction and a speed for the instructor; advanced returns the raw controls.
  planeBeginner(aim, dt, h) {
    const T = this.touch, g = this.pad(); let go, slow, boost, roll = 0;
    if (T) {
      T.setThrottleMode('stay'); const at = this.lean(), th = T.throttle(); go = th >= 0; slow = th < -.3; boost = th > .7;
      if (h.onGround) aim.yaw -= T.pedals() * .9 * dt; else aim.yaw = h.yaw - at.right * .95; if (!h.onGround && Math.abs(at.right) > .92) roll = Math.sign(at.right);      // tilted all the way: roll right over
      aim.pitch = damp(aim.pitch, -at.fwd * .62, 5, dt); this.ff = h.onGround ? 0 : 1;
      if (h.onGround && !h.speed) go = th > .2; else if (h.onGround) go = th > .2 || (this.rolling && th > -.3);
      this.rolling = h.onGround && go;
    } else {
      const turn = this.steer(dt), nose = this.rise(); this.run = this.k.has('KeyW') && !h.onGround ? this.run + dt : 0;
      if (h.onGround) aim.yaw -= turn * .9 * dt; else if (Math.abs(turn) > .02) aim.yaw = h.yaw - turn * .95;      // let go and it flies straight on
      if (g) { aim.yaw -= (g.rx + g.lx) * 1.6 * dt; aim.pitch = clamp(aim.pitch - g.ry * 1.4 * dt + nose * .8 * dt, -1.2, 1); } else aim.pitch = damp(aim.pitch, nose * .6, 3.5, dt);
      go = this.k.has('KeyW') || (g && (g.a || g.ly < -.4)); slow = this.k.has('KeyS') || (g && g.ly > .4); boost = this.run > 4 || (g && g.lb > .5);
    }
    return { yaw: aim.yaw, pitch: aim.pitch, roll, go, slow, boost, speed: slow ? 58 : boost ? 170 : go ? 132 : 108 };
  }
  planeAdvanced(dt, h) {
    const T = this.touch;
    if (T) {
      const c = this.touchAdvanced(dt, h), at = this.lean(), bank = h.bank, pitch = Math.asin(clamp(h.fwd.y, -1, 1)); this.ff = h.onGround ? 0 : 1;
      // Tilt sets the bank. The last part of the tilt is the whole stick: the plane keeps rolling, right over if held.
      const off = at.right * 1.3 - bank, gain = 1.3 / Math.max(1, this.sens), full = smoothstep(.84, .96, Math.abs(at.right));
      this.stick.y = clamp((pitch + at.fwd * .55) * 1.6, -1, 1) * clamp(h.up.y * 2.5, -1, 1); this.stick.x = lerp(clamp(Math.atan2(Math.sin(off), Math.cos(off)) * gain, -1, 1), Math.sign(at.right), full); if (h.onGround) { this.stick.y = at.fwd; this.stick.x = 0; }
      const ped = h.onGround ? T.pedals() : 0; this.shown = { pitch: this.stick.y, roll: this.stick.x, yaw: ped }; return { coll: c.coll, pitch: this.stick.y - (Math.abs(bank) > .3 && h.up.y > 0 ? .12 * Math.abs(bank) : 0), roll: this.stick.x, yaw: ped, brake: 0, auto: true };
    }
    const c = this.advanced(dt, h); this.coll = clamp(this.coll + this.ax('KeyW', 'KeyS') * .22 * dt, 0, 1);
    if (this.hit('KeyG') && !h.onGround) h.gearDown = !h.gearDown; if (this.hit('KeyR')) h.flap = h.flap > .9 ? 0 : h.flap + .5; this.msl = false;
    return { ...c, coll: this.coll, brake: this.k.has('KeyB') || (h.onGround && this.coll < .03 && this.k.has('KeyS')) ? 1 : 0 };
  }
  hit(c) { const h = this.once.has(c); this.once.delete(c); return h; }
  ax(p, n) { return (this.k.has(p) ? 1 : 0) - (this.k.has(n) ? 1 : 0); }
  pad() { const g = [...(navigator.getGamepads?.() || [])].find(p => p && p.connected); if (!g) return null; const z = v => Math.abs(v) < .12 ? 0 : (v - Math.sign(v) * .12) / .88, b = i => g.buttons[i]?.value || 0; return { lx: z(g.axes[0]), ly: z(g.axes[1]), rx: z(g.axes[2] || 0), ry: z(g.axes[3] || 0), lt: b(6), rt: b(7), lb: b(4), rb: b(5), a: b(0), b: b(1) }; }

  // Beginner helicopters have the advanced controls, but the pedals work by themselves (see autoYaw in heli.js).
  beginner(dt, h) { const c = this.advanced(dt, h); this.ped = 0; this.ff = this.touch ? 1 : 0; return { ...c, yaw: 0, coordinate: 0, autoYaw: true }; }
  steer(dt) { return this.turn = damp(this.turn, clamp(this.ax('KeyD', 'KeyA') + this.ax('ArrowRight', 'ArrowLeft'), -1, 1), 7, dt); }
  rise() { return clamp(this.ax('KeyR', 'KeyF') + this.ax('ArrowUp', 'ArrowDown'), -1, 1); }
  advanced(dt, h) {
    if (this.touch) return this.touchAdvanced(dt, h);
    // The arrow keys ease the stick over and it springs back when released, so a tap is a small correction.
    this.held = this.ax('ArrowRight', 'ArrowLeft') ? (this.held || 0) + dt : 0;          // planes: a held key goes on to the full stick
    const g = this.pad(), S = this.sens, kr = this.ax('ArrowRight', 'ArrowLeft'), kx = kr * (h.fixed ? lerp(Math.min(1, .7 * S), 1, clamp((this.held - .25) * 2, 0, 1)) : .6 * S) + (g ? this.curve(g.rx) : 0), ky = this.ax('ArrowUp', 'ArrowDown') * (h.fixed ? .6 : .6 * S) - (g ? this.curve(g.ry) : 0), ease = (a, b) => damp(a, clamp(b, -1, 1), Math.abs(b) > Math.abs(a) && !g ? 2.6 * S : g ? 10 : 7, dt);
    this.stick.x = ease(this.stick.x, kx); this.stick.y = ease(this.stick.y, ky);
    this.coll = clamp(this.coll + (this.ax('KeyW', 'KeyS') - (g ? g.ly : 0)) * .30 * dt, 0, 1);
    this.ped = damp(this.ped, clamp(this.ax('KeyD', 'KeyA') + (g ? g.lx : 0), -1, 1), 5, dt);
    this.shown = { pitch: this.stick.y, roll: this.stick.x, yaw: this.ped };
    return { coll: this.coll, pitch: this.stick.y, roll: this.stick.x, yaw: this.ped, keep: true };
  }
  firing() { const g = this.pad(); return this.touch?.fire || this.k.has('Space') || (g && g.rt > .4); }
  missile() { const g = this.pad(), p = g && g.lt > .5, e = p && !this.pl; this.pl = p; const l = this.hit('ShiftLeft'), r = this.hit('ShiftRight'), m = this.msl || this.touch?.msl || l || r || e; this.msl = false; if (this.touch) this.touch.msl = false; return m; }
}
