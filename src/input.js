import { clamp, damp, smoothstep } from './shared.js';

// Keyboard, mouse and gamepad, turned into the two control schemes.
export class Input {
  constructor(canvas) {
    this.k = new Set(); this.once = new Set(); this.gun = this.msl = false; this.mx = this.my = 0; this.canvas = canvas; this.locked = false; this.capture = false; this.edge = 0;
    this.touch = null; this.ff = 0; this.shown = { pitch: 0, roll: 0, yaw: 0 }; this.stick = { x: 0, y: 0 }; this.trim = { x: 0, y: 0 }; this.coll = 0; this.ped = 0; this.active = false;
    addEventListener('keydown', e => { if (!this.active) return; if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Tab'].includes(e.code)) e.preventDefault(); if (!e.repeat) this.once.add(e.code); this.k.add(e.code); });
    addEventListener('keyup', e => this.k.delete(e.code)); addEventListener('blur', () => this.clear());
    canvas.addEventListener('mousedown', e => { if (!this.active || this.touch) return; if (!this.locked) this.lock(); if (e.button === 0) this.gun = true; if (e.button === 2) this.msl = true; if (e.button === 1) { this.once.add('KeyX'); e.preventDefault(); } this.drag = true; });
    addEventListener('mouseup', e => { if (e.button === 0) this.gun = false; this.drag = false; }); addEventListener('contextmenu', e => e.preventDefault());
    addEventListener('mousemove', e => { // A free pointer steers while it is over the game; resting it at the left or right edge keeps turning.
      const over = e.target === canvas; this.edge = 0;
      if (this.active && !this.touch && (this.locked || over)) { this.mx += e.movementX; this.my += e.movementY; const x = e.clientX / innerWidth; if (!this.locked) this.edge = x < .06 ? -1 + x / .06 : x > .94 ? (x - .94) / .06 : 0; } });
    document.addEventListener('mouseleave', () => { this.edge = 0; });
    document.addEventListener('pointerlockchange', () => { const was = this.locked; this.locked = document.pointerLockElement === canvas; if (was && !this.locked && this.onUnlock) this.onUnlock(); });
  }
  lock() { if (this.touch || !this.capture) return; try { const p = this.canvas.requestPointerLock(); if (p && p.catch) p.catch(() => {}); } catch { /* drag to aim instead */ } }
  clear() { this.k.clear(); this.gun = this.msl = false; this.edge = 0; this.touch?.release(); }
  // Phones: in forward flight the torque pedals do nothing, so the nose stays steady for shooting.
  forwardFlight(h) { const f = -(h.vel.x * Math.sin(h.yaw) + h.vel.z * Math.cos(h.yaw)); this.ff = this.touch ? smoothstep(9, 14, f) : 0; return this.ff; }
  touchBeginner(aim, dt, h) {
    const T = this.touch; T.setThrottleMode('spring'); const at = T.attitude(), ped = T.pedals() * (1 - this.forwardFlight(h));
    aim.yaw -= at.right * 1.25 * dt + ped * 1.3 * dt + T.look.x * .004;
    aim.pitch = clamp(aim.pitch - T.look.y * .004, -1.1, .75); T.look.x = T.look.y = 0;
    this.shown = { pitch: at.fwd, roll: at.right, yaw: ped };
    return { fwd: at.fwd * (at.fwd > 0 ? 62 : 20), side: 0, climb: T.throttle() * 13, yaw: aim.yaw };
  }
  // Advanced on a phone: tilt asks for an attitude and a stabiliser holds it, as a raw rate stick is unflyable by tilting.
  touchAdvanced(dt, h) {
    const T = this.touch, at = T.attitude(), ff = this.forwardFlight(h);
    this.coll = T.lever(this.coll);
    this.ped = damp(this.ped, T.pedals() * (1 - ff), 6, dt);
    const vf = -(h.vel.x * Math.sin(h.yaw) + h.vel.z * Math.cos(h.yaw)), vs = h.vel.x * Math.cos(h.yaw) - h.vel.z * Math.sin(h.yaw);
    let pitch = -at.fwd * .34, bank = at.right * .62;
    if (!h.onGround && h.speed < 9) {                                        // gentle drift damping in the hover when held level
      if (!at.fwd) pitch += clamp(vf * .025, -.1, .1); if (!at.right) bank -= clamp(vs * .03, -.1, .1);
    }
    const nowPitch = Math.asin(clamp(h.fwd.y, -1, 1)), nowBank = Math.atan2(-2 * (h.q.x * h.q.y + h.q.w * h.q.z), h.up.y), s = h.t.agility;
    this.stick.y = clamp(-(pitch - nowPitch) * 2.6 / (.85 * s), -1, 1); this.stick.x = clamp((bank - nowBank) * 2.6 / (1.25 * s), -1, 1);
    this.shown = { pitch: at.fwd, roll: at.right, yaw: this.ped };
    return { coll: this.coll, pitch: this.stick.y, roll: this.stick.x, yaw: this.ped, coordinate: ff };
  }
  // --- aeroplane. Beginner returns a direction and a speed for the instructor; advanced returns the raw controls.
  planeBeginner(aim, dt, h) {
    const T = this.touch, g = this.pad(); let go, slow, boost;
    if (T) {
      T.setThrottleMode('stay'); const at = T.attitude(), th = T.throttle(); go = th >= 0; slow = th < -.3; boost = th > .7;
      if (h.onGround) aim.yaw -= T.pedals() * .9 * dt; else aim.yaw = h.yaw - at.right * .95;
      aim.pitch = damp(aim.pitch, -at.fwd * .62, 5, dt); T.look.x = T.look.y = 0; this.ff = h.onGround ? 0 : 1;
      if (h.onGround && !h.speed) go = th > .2; else if (h.onGround) go = th > .2 || (this.rolling && th > -.3);
      this.rolling = h.onGround && go;
    } else {
      aim.yaw -= this.mx * .0021 + this.edge * 1.6 * dt + (this.ax('ArrowRight', 'ArrowLeft') + this.ax('KeyD', 'KeyA')) * 1.1 * dt + (g ? (g.rx + g.lx) * 1.6 * dt : 0);
      aim.pitch = clamp(aim.pitch - this.my * .0021 + this.ax('ArrowUp', 'ArrowDown') * .8 * dt - (g ? g.ry * 1.4 * dt : 0), -1.2, 1); this.mx = this.my = 0;
      go = this.k.has('KeyW') || this.k.has('Space') || (g && (g.a || g.ly < -.4)); slow = this.k.has('KeyS') || (g && g.ly > .4); boost = this.k.has('ShiftLeft') || this.k.has('ShiftRight') || (g && g.lb > .5);
    }
    return { yaw: aim.yaw, pitch: aim.pitch, go, slow, boost, speed: slow ? 58 : boost ? 170 : go ? 132 : 108 };
  }
  planeAdvanced(dt, h) {
    const T = this.touch;
    if (T) {
      const c = this.touchAdvanced(dt, h), at = T.attitude(), bank = h.bank, pitch = Math.asin(clamp(h.fwd.y, -1, 1)); this.ff = h.onGround ? 0 : 1;
      this.stick.y = clamp((pitch + at.fwd * .55) * 1.6, -1, 1); this.stick.x = clamp((at.right * 1.15 - bank) * 1.3, -1, 1); if (h.onGround) { this.stick.y = at.fwd; this.stick.x = 0; }
      const ped = h.onGround ? T.pedals() : 0; this.shown = { pitch: this.stick.y, roll: this.stick.x, yaw: ped }; return { coll: c.coll, pitch: this.stick.y - (Math.abs(bank) > .3 ? .12 * Math.abs(bank) : 0), roll: this.stick.x, yaw: ped, brake: 0, auto: true };
    }
    const c = this.advanced(dt, 1, h); this.coll = clamp(this.coll + this.ax('KeyW', 'KeyS') * .22 * dt, 0, 1);
    if (this.hit('KeyG') && !h.onGround) h.gearDown = !h.gearDown; if (this.hit('KeyR')) h.flap = h.flap > .9 ? 0 : h.flap + .5; this.msl = false;
    return { ...c, coll: this.coll, brake: this.k.has('KeyB') || (h.onGround && this.coll < .03 && this.k.has('KeyS')) ? 1 : 0 };
  }
  hit(c) { const h = this.once.has(c); this.once.delete(c); return h; }
  ax(p, n) { return (this.k.has(p) ? 1 : 0) - (this.k.has(n) ? 1 : 0); }
  pad() { const g = [...(navigator.getGamepads?.() || [])].find(p => p && p.connected); if (!g) return null; const z = v => Math.abs(v) < .12 ? 0 : (v - Math.sign(v) * .12) / .88, b = i => g.buttons[i]?.value || 0; return { lx: z(g.axes[0]), ly: z(g.axes[1]), rx: z(g.axes[2] || 0), ry: z(g.axes[3] || 0), lt: b(6), rt: b(7), lb: b(4), rb: b(5), a: b(0), b: b(1) }; }

  beginner(aim, dt, sens, h) {
    if (this.touch) return this.touchBeginner(aim, dt, h);
    const g = this.pad(), boost = this.k.has('ShiftLeft') || this.k.has('ShiftRight') || (g && g.lb > .5);
    aim.yaw -= this.mx * .0021 * sens + this.edge * 1.6 * dt + this.ax('ArrowRight', 'ArrowLeft') * 1.3 * dt + (g ? g.rx * 2 * dt : 0);
    aim.pitch = clamp(aim.pitch - this.my * .0021 * sens + this.ax('ArrowUp', 'ArrowDown') * .8 * dt - (g ? g.ry * 1.4 * dt : 0), -1.1, .75); this.mx = this.my = 0;
    const s = boost ? 78 : 46; this.shown = { pitch: this.ax('KeyW', 'KeyS'), roll: this.ax('KeyD', 'KeyA'), yaw: 0 }; return { fwd: clamp(this.ax('KeyW', 'KeyS') - (g ? g.ly : 0), -1, 1) * (this.k.has('KeyS') ? 26 : s), side: clamp(this.ax('KeyD', 'KeyA') + (g ? g.lx : 0), -1, 1) * 24, climb: clamp(this.ax('Space', 'KeyC') + (g ? g.a - g.b : 0), -1, 1) * 13, yaw: aim.yaw };
  }
  advanced(dt, sens, h) {
    if (this.touch) return this.touchAdvanced(dt, h);
    const g = this.pad(); if (this.hit('KeyX')) this.trim.x = this.trim.y = 0;
    // The mouse moves the stick and it stays put, as with force trim. Arrow keys push from there and spring back.
    this.trim.x = clamp(this.trim.x + this.mx * .0021 * sens, -1, 1); this.trim.y = clamp(this.trim.y - this.my * .0021 * sens, -1, 1); this.mx = this.my = 0;
    const kx = this.ax('ArrowRight', 'ArrowLeft') * .45 + (g ? g.rx : 0), ky = this.ax('ArrowUp', 'ArrowDown') * .45 - (g ? g.ry : 0);
    this.stick.x = damp(this.stick.x, clamp(this.trim.x + kx, -1, 1), 9, dt); this.stick.y = damp(this.stick.y, clamp(this.trim.y + ky, -1, 1), 9, dt);
    this.coll = clamp(this.coll + (this.ax('KeyW', 'KeyS') - (g ? g.ly : 0)) * .30 * dt, 0, 1);
    this.ped = damp(this.ped, clamp(this.ax('KeyD', 'KeyA') + (g ? g.lx : 0), -1, 1), 5, dt);
    this.shown = { pitch: this.stick.y, roll: this.stick.x, yaw: this.ped };
    return { coll: this.coll, pitch: this.stick.y, roll: this.stick.x, yaw: this.ped };
  }
  firing() { const g = this.pad(); return this.gun || this.touch?.fire || this.k.has('KeyF') || (g && g.rt > .4); }
  missile() { const g = this.pad(), p = g && g.lt > .5, e = p && !this.pl; this.pl = p; const m = this.msl || this.touch?.msl || this.hit('KeyG') || e; this.msl = false; if (this.touch) this.touch.msl = false; return m; }
}
