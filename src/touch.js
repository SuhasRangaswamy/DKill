// Phone and tablet controls: a throttle (collective) slider, a yaw (torque pedal) slider, the motion sensor for
// turning and forward / back, and buttons for the weapons. An on-screen stick stands in when there is no sensor.
import { clamp } from './shared.js';

export const isTouch = new URLSearchParams(location.search).has('touch') || matchMedia('(pointer: coarse)').matches;
const dead = (v, d) => Math.abs(v) < d ? 0 : (v - Math.sign(v) * d) / (1 - d);

// Where the screen points, from gravity in screen coordinates. Returns how far it is tipped away and to the right.
export function tiltFrom(beta, gamma, screenAngle) {
  const b = beta * Math.PI / 180, g = gamma * Math.PI / 180, a = screenAngle * Math.PI / 180;
  const ux = -Math.cos(b) * Math.sin(g), uy = Math.sin(b), uz = Math.cos(b) * Math.cos(g);
  const sx = ux * Math.cos(a) - uy * Math.sin(a), sy = ux * Math.sin(a) + uy * Math.cos(a);
  return { fwd: Math.atan2(uz, sy), right: Math.atan2(-sx, Math.hypot(sy, uz)) };
}

// iPhones ignore "user-scalable=no", so two fingers on the controls could zoom the page and leave it stuck.
// Refuse every page gesture, and if the page is zoomed all the same (say, by a system gesture), put it back.
export const zoomed = () => isTouch && (window.visualViewport?.scale ?? 1) > 1.01;
export function noZoom(restored) {
  const stop = e => { if (e.cancelable) e.preventDefault(); }, opt = { passive: false, capture: true };
  for (const t of ['gesturestart', 'gesturechange', 'gestureend', 'dblclick']) document.addEventListener(t, stop, opt);
  // Menus still scroll with one finger. The controls listen to pointer events, which this does not affect.
  for (const t of ['touchstart', 'touchmove']) document.addEventListener(t, e => { if (e.touches.length > 1 || e.target.closest?.('#touch, canvas')) stop(e); }, opt);
  const vv = window.visualViewport, meta = document.querySelector('meta[name=viewport]'), base = meta.content; let was = false, timer = 0;
  const check = () => {
    if (!zoomed()) { clearTimeout(timer); timer = 0; if (was) { was = false; meta.content = base; restored(); } return; }
    was = true; if (timer) return;
    meta.content = base + ', minimum-scale=1'; timer = setTimeout(() => { meta.content = base; timer = 0; check(); }, 300);      // a changed viewport tag makes the browser apply scale 1 again
  };
  vv?.addEventListener('resize', check); check();
}

export class Touch {
  constructor(root, onButton) {
    this.root = root; this.fire = false; this.msl = false; this.alt = { x: 0, y: 0 }; this.look = { x: 0, y: 0 };
    this.raw = null; this.zero = null; this.useTilt = true; this.sensorSeen = false; this.asked = 0;
    this.thr = this.slider(root.querySelector('#thr'), true); this.yaw = this.slider(root.querySelector('#yaw'), false); this.stick(root.querySelector('#stickR'), this.alt);
    root.querySelectorAll('[data-btn]').forEach(b => {
      const k = b.dataset.btn;
      b.addEventListener('pointerdown', e => { e.preventDefault(); try { b.setPointerCapture(e.pointerId); } catch { /* synthetic event */ } b.classList.add('on'); if (k === 'fire') this.fire = true; else if (k === 'msl') this.msl = true; else onButton(k); });
      for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) b.addEventListener(t, () => { b.classList.remove('on'); if (k === 'fire') this.fire = false; });
    });
    // drag on empty screen: look around
    const pad = root.querySelector('#lookpad'); let id = null, x = 0, y = 0;
    pad.addEventListener('pointerdown', e => { id = e.pointerId; x = e.clientX; y = e.clientY; this.looking = true; });
    pad.addEventListener('pointermove', e => { if (e.pointerId !== id) return; this.look.x += e.clientX - x; this.look.y += e.clientY - y; x = e.clientX; y = e.clientY; });
    for (const t of ['pointerup', 'pointercancel']) pad.addEventListener(t, e => { if (e.pointerId === id) { id = null; this.looking = false; } });
    addEventListener('deviceorientation', e => {
      if (e.beta == null || e.gamma == null) return;
      this.sensorSeen = true; this.raw = tiltFrom(e.beta, e.gamma, screen.orientation?.angle ?? window.orientation ?? 0);
    });
  }
  // v runs from -1 to 1. What happens on release depends on the mode:
  //   spring  back to the centre        stay  stays where it is        lever  the same, and picking it up does not make it jump
  slider(el, vertical) {
    const s = { el, v: 0, id: null, mode: 'spring', moved: false, knob: el.querySelector('i') }; let p0 = 0, v0 = 0;
    const at = e => { const r = el.getBoundingClientRect(), k = vertical ? r.width : r.height; return vertical ? (r.bottom - k / 2 - e.clientY) / (r.height - k) * 2 - 1 : (e.clientX - r.left - k / 2) / (r.width - k) * 2 - 1; };
    const set = e => { s.v = clamp(s.mode === 'lever' ? v0 + at(e) - p0 : at(e), -1, 1); s.moved = true; };
    const end = e => { if (e.pointerId !== s.id) return; s.id = null; el.classList.add('used'); if (s.mode === 'spring') s.v = 0; };
    el.addEventListener('pointerdown', e => { e.preventDefault(); if (s.id !== null) return; s.id = e.pointerId; try { el.setPointerCapture(s.id); } catch { /* synthetic event */ } p0 = at(e); v0 = s.v; set(e); });
    el.addEventListener('pointermove', e => { if (e.pointerId === s.id) set(e); });
    for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) el.addEventListener(t, end);
    return s;
  }
  setThrottleMode(m) { const s = this.thr; if (s.mode === m) return; s.mode = m; s.v = 0; s.moved = false; s.id = null; }
  // The slider is the throttle itself (0..1). While nobody touches it, it shows what the game set.
  lever(coll) {
    this.setThrottleMode('lever'); const s = this.thr;
    if (s.moved) { s.moved = false; return (s.v + 1) / 2; }
    if (s.id === null) s.v = clamp(coll, 0, 1) * 2 - 1;
    return coll;
  }
  centreSliders() { for (const s of [this.thr, this.yaw]) { s.v = 0; s.id = null; s.moved = false; } }
  paint() {
    for (const s of [this.thr, this.yaw]) { s.el.style.setProperty('--v', ((s.v + 1) / 2).toFixed(3)); s.el.dataset.mode = s.mode; }
    this.thr.knob.textContent = this.thr.mode === 'lever' ? Math.round((this.thr.v + 1) * 50) + '%' : '';
  }
  stick(el, out) {
    const knob = el.querySelector('i'); let id = null;
    const set = e => { const r = el.getBoundingClientRect(), R = r.width / 2; let x = (e.clientX - r.left - R) / (R * .75), y = -(e.clientY - r.top - R) / (R * .75); const l = Math.hypot(x, y); if (l > 1) { x /= l; y /= l; } out.x = x; out.y = y; knob.style.transform = `translate(${x * R * .6}px, ${-y * R * .6}px)`; };
    const end = e => { if (e.pointerId !== id) return; id = null; el.classList.add('used'); out.x = out.y = 0; knob.style.transform = ''; };
    el.addEventListener('pointerdown', e => { e.preventDefault(); id = e.pointerId; try { el.setPointerCapture(id); } catch { /* synthetic event */ } set(e); });
    el.addEventListener('pointermove', e => { if (e.pointerId === id) set(e); });
    el.addEventListener('pointerup', end); el.addEventListener('pointercancel', end);
  }
  // Must be called from a tap: iOS only grants motion access then.
  async enable() {
    this.asked = performance.now();
    try { const D = window.DeviceOrientationEvent; if (D?.requestPermission) await D.requestPermission(); } catch { /* refused: the on-screen stick takes over */ }
    this.recentre();
  }
  recentre() { this.zero = null; }
  release() { this.fire = this.msl = false; this.alt.x = this.alt.y = 0; this.root.querySelector('#stickR i').style.transform = ''; this.yaw.v = 0; this.yaw.id = this.thr.id = null; if (this.thr.mode === 'spring') this.thr.v = 0; }
  get tilting() { return this.useTilt && this.sensorSeen; }
  // -1..1 forward and right, from the sensor or from the on-screen stick
  attitude() {
    if (!this.tilting) return { fwd: dead(this.alt.y, .08), right: dead(this.alt.x, .08) };
    if (!this.raw) return { fwd: 0, right: 0 };
    if (!this.zero) this.zero = { ...this.raw };                              // however the phone is held now is level
    const d = v => Math.atan2(Math.sin(v), Math.cos(v));
    return { fwd: dead(clamp(d(this.raw.fwd - this.zero.fwd) / .42, -1, 1), .07), right: dead(clamp(d(this.raw.right - this.zero.right) / .5, -1, 1), .07) };
  }
  throttle() { return dead(this.thr.v, .14); }
  pedals() { return dead(this.yaw.v, .12); }
}
