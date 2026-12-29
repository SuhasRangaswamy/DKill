// Phone and tablet controls: an on-screen stick for throttle (collective) and torque pedals, the motion sensor
// for turning and forward / back, and buttons for the weapons. A second stick stands in when there is no sensor.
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

export class Touch {
  constructor(root, onButton) {
    this.root = root; this.fire = false; this.msl = false; this.move = { x: 0, y: 0 }; this.alt = { x: 0, y: 0 }; this.look = { x: 0, y: 0 };
    this.raw = null; this.zero = null; this.useTilt = true; this.sensorSeen = false; this.asked = 0;
    this.stick(root.querySelector('#stickL'), this.move); this.stick(root.querySelector('#stickR'), this.alt);
    root.querySelectorAll('[data-btn]').forEach(b => {
      const k = b.dataset.btn;
      b.addEventListener('pointerdown', e => { e.preventDefault(); try { b.setPointerCapture(e.pointerId); } catch { /* synthetic event */ } b.classList.add('on'); if (k === 'fire') this.fire = true; else if (k === 'msl') this.msl = true; else onButton(k); });
      for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) b.addEventListener(t, () => { b.classList.remove('on'); if (k === 'fire') this.fire = false; });
    });
    // drag on empty screen: aim or look around
    const pad = root.querySelector('#lookpad'); let id = null, x = 0, y = 0;
    pad.addEventListener('pointerdown', e => { id = e.pointerId; x = e.clientX; y = e.clientY; });
    pad.addEventListener('pointermove', e => { if (e.pointerId !== id) return; this.look.x += e.clientX - x; this.look.y += e.clientY - y; x = e.clientX; y = e.clientY; });
    for (const t of ['pointerup', 'pointercancel']) pad.addEventListener(t, e => { if (e.pointerId === id) id = null; });
    addEventListener('deviceorientation', e => {
      if (e.beta == null || e.gamma == null) return;
      this.sensorSeen = true; this.raw = tiltFrom(e.beta, e.gamma, screen.orientation?.angle ?? window.orientation ?? 0);
    });
  }
  stick(el, out) {
    const knob = el.querySelector('i'); let id = null;
    const set = e => { const r = el.getBoundingClientRect(), R = r.width / 2; let x = (e.clientX - r.left - R) / (R * .75), y = -(e.clientY - r.top - R) / (R * .75); const l = Math.hypot(x, y); if (l > 1) { x /= l; y /= l; } out.x = x; out.y = y; knob.style.transform = `translate(${x * R * .6}px, ${-y * R * .6}px)`; };
    const end = e => { if (e.pointerId !== id) return; id = null; out.x = out.y = 0; knob.style.transform = ''; };
    el.addEventListener('pointerdown', e => { e.preventDefault(); id = e.pointerId; try { el.setPointerCapture(id); } catch { /* synthetic event */ } set(e); });
    el.addEventListener('pointermove', e => { if (e.pointerId === id) set(e); });
    el.addEventListener('pointerup', end); el.addEventListener('pointercancel', end);
  }
  // Must be called from a tap: iOS only grants motion access then.
  async enable() {
    this.asked = performance.now();
    try { const D = window.DeviceOrientationEvent; if (D?.requestPermission) await D.requestPermission(); } catch { /* refused: the second stick takes over */ }
    this.recentre();
  }
  recentre() { this.zero = null; }
  release() { this.fire = this.msl = false; this.move.x = this.move.y = this.alt.x = this.alt.y = 0; this.root.querySelectorAll('i').forEach(i => { i.style.transform = ''; }); }
  get tilting() { return this.useTilt && this.sensorSeen; }
  // -1..1 forward and right, from the sensor or from the second stick
  attitude() {
    if (!this.tilting) return { fwd: dead(this.alt.y, .08), right: dead(this.alt.x, .08) };
    if (!this.raw) return { fwd: 0, right: 0 };
    if (!this.zero) this.zero = { ...this.raw };                              // however the phone is held now is level
    const d = v => Math.atan2(Math.sin(v), Math.cos(v));
    return { fwd: dead(clamp(d(this.raw.fwd - this.zero.fwd) / .42, -1, 1), .07), right: dead(clamp(d(this.raw.right - this.zero.right) / .5, -1, 1), .07) };
  }
  throttle() { return dead(this.move.y, .18); }
  pedals() { return dead(this.move.x, .18); }
}
