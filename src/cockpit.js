// First-person view. The interiors are modelled in Blender (assets/src/cockpits) in the same metres as the aircraft, after photographs:
//   AH-1Z: the pilot sits in the rear seat behind a deep hood with two large displays and one small one; side-stick controls.
//   UH-1Y: side by side, pilot on the right; two large displays each, two small ones in the middle, keyboards, pedestal, overhead panel.
//   AS350: pilot on the right, wide black panel under a curved hood, large map on the left, engine displays in the middle, radio console, green roof windows.
//   P-51D: K-14 gunsight above a black panel of round gauges, green tub, throttle quadrant on the left.
// Drawn in its own pass with a short near plane, on top of the finished world image, through the same eye and the same head
// direction as the world, so the window frames and the sight stay where they belong.
import * as THREE from 'three';
import { U, clamp, patch } from './shared.js';
import { propDisc } from './plane.js';

// The eye, right / up / back from the aircraft's origin, and how far below it the Blender model's zero lies.
export const EYE = { viper: new THREE.Vector3(0, .455, -1.50), venom: new THREE.Vector3(.55, -.125, -2.28), as350: new THREE.Vector3(.40, -.17, -1.58), mustang: new THREE.Vector3(0, .775, .87), a10: new THREE.Vector3(0, .98, -3.59) };
const DROP = { viper: -2, venom: -2, as350: -2, mustang: 0, a10: 0 };
export const TILT = { viper: -.15, venom: -.17, as350: -.25, mustang: -.13, a10: -.20 };             // the head rests a little below the horizon, so the panel shows

// Screens: each is a small canvas redrawn from the live flight data.
const G = '#7dffa6', W = '#e8f2ee', A = '#ffc24b', R = '#ff5a45', C = '#63d7ff';
function text(g, t, x, y, col = G, s = 18, al = 'center') { g.fillStyle = col; g.font = `600 ${s}px "Bahnschrift","Segoe UI",sans-serif`; g.textAlign = al; g.textBaseline = 'middle'; g.fillText(t, x, y); }
function line(g, x0, y0, x1, y1, col = G, w = 2) { g.strokeStyle = col; g.lineWidth = w; g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.stroke(); }
const PAGES = {
  flight(g, w, h, s) {                          // attitude, speed, height, heading
    const cx = w / 2, cy = h * .46, k = h * .62;
    g.save(); g.translate(cx, cy); g.rotate(-s.roll); const y = s.pitch * k;
    g.fillStyle = '#1b5d8f'; g.fillRect(-w, -h * 2 + y, w * 2, h * 2); g.fillStyle = '#6e4a24'; g.fillRect(-w, y, w * 2, h * 2); line(g, -w, y, w, y, W, 2);
    for (let a = -30; a <= 30; a += 10) if (a) { const q = y - a * Math.PI / 180 * k; line(g, -w * .14, q, w * .14, q, W, 1.5); text(g, String(a), w * .2, q, W, 12); }
    g.restore();
    line(g, cx - w * .24, cy, cx - w * .08, cy, A, 4); line(g, cx + w * .08, cy, cx + w * .24, cy, A, 4); g.fillStyle = A; g.fillRect(cx - 3, cy - 3, 6, 6);
    g.fillStyle = 'rgba(0,0,0,.6)'; g.fillRect(4, cy - 17, w * .24, 34); g.fillRect(w - w * .27 - 4, cy - 17, w * .27, 34);
    text(g, Math.round(s.speed * 1.944), 4 + w * .12, cy, W, 22); text(g, Math.round(s.agl * 3.281), w - 4 - w * .135, cy, W, 22); text(g, 'KT', 4 + w * .12, cy + 30, C, 13); text(g, 'FT AGL', w - 4 - w * .135, cy + 30, C, 13);
    text(g, String(s.heading).padStart(3, '0') + '°', cx, 20, W, 22); const v = clamp(s.vs / 12, -1, 1); line(g, w - 6, cy, w - 6, cy - v * h * .3, v < -.6 ? R : G, 5);
  },
  map(g, w, h, s) {
    const k = w / 3600, W8 = 16384 * k; g.save(); g.translate(w / 2, h * .58); g.rotate(s.yaw);
    if (s.map) for (const a of [-1, 0, 1]) for (const b of [-1, 0, 1]) g.drawImage(s.map, -s.mx * k + a * W8, -s.mz * k + b * W8, W8, W8);
    for (const d of s.dots) { g.fillStyle = d.c; g.beginPath(); g.arc(d.x * k, d.z * k, d.r, 0, 7); g.fill(); }
    g.restore(); g.fillStyle = W; g.beginPath(); g.moveTo(w / 2, h * .58 - 12); g.lineTo(w / 2 + 8, h * .58 + 9); g.lineTo(w / 2 - 8, h * .58 + 9); g.fill();
    g.strokeStyle = 'rgba(125,255,166,.6)'; g.lineWidth = 1.5; for (const q of [.22, .44]) { g.beginPath(); g.arc(w / 2, h * .58, w * q, 0, 7); g.stroke(); }
    text(g, 'NAV', 8, 16, C, 15, 'left'); text(g, s.home, w - 8, 16, G, 15, 'right');
  },
  engine(g, w, h, s) {
    text(g, 'ENG / DRIVE', w / 2, 18, C, 16);
    if (s.jet) text(g, 'TF34', w / 2, 36, W, 12); const tape = (x, v, label, col) => { g.strokeStyle = 'rgba(232,242,238,.5)'; g.strokeRect(x, 40, w * .13, h - 92); g.fillStyle = col; const q = clamp(v, 0, 1) * (h - 92); g.fillRect(x + 2, 40 + h - 92 - q, w * .13 - 4, q); text(g, Math.round(v * 100), x + w * .065, h - 36, W, 16); text(g, label, x + w * .065, h - 16, C, 12); };
    tape(w * .08, s.rpm, s.jet ? 'FAN' : 'NR', s.rpm < .9 ? A : G); tape(w * .31, s.engine ? .25 + .75 * s.coll : 0, s.jet ? 'ITT' : 'TRQ', s.coll > .9 ? R : G); tape(w * .54, s.coll, s.jet ? 'THR' : 'COLL', G); tape(w * .77, s.hp, 'AIRF', s.hp > .5 ? G : s.hp > .25 ? A : R);
  },
  weapons(g, w, h, s) {
    text(g, 'STORES', w / 2, 18, C, 16); text(g, 'GUN', 14, 56, W, 16, 'left'); text(g, s.ammo, w - 14, 56, s.ammo < 100 ? R : G, 30, 'right');
    if (s.mslMax) text(g, 'MSL', 14, 100, W, 16, 'left'); for (let i = 0; i < s.mslMax; i++) { g.fillStyle = i < s.msl ? G : 'rgba(255,255,255,.14)'; g.fillRect(w - 24 - i * 18, 88, 11, 26); }
    text(g, s.lock >= 1 ? 'LOCKED' : s.lock > 0 ? 'ACQUIRING' : 'NO TARGET', w / 2, h * .66, s.lock >= 1 ? R : s.lock > 0 ? A : '#6d7f79', 28);
    text(g, s.target, w / 2, h * .82, W, 16);
  },
  horizon(g, w, h, s) {
    g.save(); g.translate(w / 2, h / 2); g.rotate(-s.roll); const y = s.pitch * h; g.fillStyle = '#1b5d8f'; g.fillRect(-w, -h * 2 + y, w * 2, h * 2); g.fillStyle = '#6e4a24'; g.fillRect(-w, y, w * 2, h * 2); line(g, -w, y, w, y, W, 2); g.restore();
    line(g, w * .25, h / 2, w * .75, h / 2, A, 4); text(g, 'STBY', w / 2, h - 14, W, 14);
  },
  // AS350: engine limits (arc: power used, box: rotor and gas generator), round dials, radio sets
  fli(g, w, h, s) {
    const cx = w * .56, cy = h * .62, r = h * .46, Y = '#e8e23c', at = v => (-120 + v * 200) * DEG, p = s.engine ? .12 + .88 * s.coll : 0; text(g, 'FLI', 26, 20, W, 17); g.lineWidth = 5;
    for (const [a, b, c] of [[0, .85, Y], [.85, .95, A], [.95, 1, R]]) { g.strokeStyle = c; g.beginPath(); g.arc(cx, cy, r, at(a) - Math.PI / 2, at(b) - Math.PI / 2); g.stroke(); }
    for (let i = 0; i <= 10; i++) { const q = at(i / 10), S = Math.sin(q), K = -Math.cos(q); line(g, cx + S * r * .86, cy + K * r * .86, cx + S * r, cy + K * r, Y, 2); if (i % 2 === 0) text(g, i, cx + S * r * .7, cy + K * r * .7, W, 16); }
    line(g, cx, cy, cx + Math.sin(at(p)) * r * .9, cy - Math.cos(at(p)) * r * .9, W, 5); text(g, (p * 10).toFixed(1), cx + 8, cy + 38, p > .95 ? R : W, 30);
    text(g, 'NG', 24, h * .42, C, 15); text(g, Math.round(s.engine * (68 + 30 * s.coll)), 24, h * .53, W, 21); text(g, 'NR', 24, h * .70, C, 15); text(g, Math.round(s.rpm * 394), 26, h * .81, s.rpm < .9 ? A : W, 21);
  },
  gps(g, w, h, s) { radio(g, w, h, [['DTK', String(s.heading).padStart(3, '0') + '°', 'GS', Math.round(s.speed * 1.944) + ' kt'], [s.home, '', '', '']]); },
  com(g, w, h, s) { radio(g, w, h, [['COM', s.home.split(' ')[0], '', s.home.split(' ')[1] + ' km']]); },
  nav(g, w, h, s) { radio(g, w, h, [['NAV', String(s.heading).padStart(3, '0') + '°', '', Math.round(s.alt * 3.281) + ' ft']]); },
  asi(g, w, h, s) { const L = s.fixed ? [0, 100, 200, 300, 400] : [0, 30, 60, 90, 120, 150]; dial(g, w, h, 'KNOTS', L, L[L.length - 1], 300, s.speed * 1.944, 180); },
  hsi(g, w, h, s) {                             // compass card that turns under a fixed mark, with a needle to the nearest base
    const cx = w / 2, cy = h / 2, r = w * .46; g.fillStyle = '#030404'; g.beginPath(); g.arc(cx, cy, r, 0, 7); g.fill(); g.save(); g.translate(cx, cy); g.rotate(-s.heading * DEG);
    for (let i = 0; i < 36; i++) { g.save(); g.rotate(i * 10 * DEG); line(g, 0, -r, 0, -r * (i % 3 ? .92 : .86), W, i % 3 ? 2 : 4); if (i % 3 === 0) text(g, { 0: 'N', 9: 'E', 18: 'S', 27: 'W' }[i] || i, 0, -r * .70, i % 9 ? W : A, 26); g.restore(); }
    g.rotate(s.bearing); line(g, 0, r * .5, 0, -r * .5, G, 5); g.fillStyle = G; g.beginPath(); g.moveTo(0, -r * .6); g.lineTo(12, -r * .4); g.lineTo(-12, -r * .4); g.fill(); g.restore(); line(g, cx, cy - r, cx, cy - r * .8, A, 6);
  },
  alt(g, w, h, s) { const f = Math.max(0, s.alt * 3.281); dial(g, w, h, 'ALT', [0, 1, 2, 3, 4, 5, 6, 7, 8, 9], 10, 360, f % 1000 / 100, 0, f % 10000 / 1000); text(g, Math.round(f), w / 2, h * .72, W, 24); },
  vsi(g, w, h, s) { dial(g, w, h, 'FT/MIN x1000', [-2, -1, 0, 1, 2], 2, 320, clamp(s.vs * .19685, -2, 2), -90, null, -2); },
  p51,
};
function radio(g, w, h, rows) { g.fillStyle = '#0c7a45'; g.fillRect(0, 0, w, h); const k = h / rows.length; rows.forEach(([a, b, c, d], i) => { const y = k * (i + .5), s = Math.min(30, k * .55); text(g, a, 10, y, '#eafff2', s, 'left'); if (b) text(g, b, w * .28, y, '#eafff2', s, 'left'); if (c) text(g, c, w * .60, y, '#eafff2', s, 'left'); if (d) text(g, d, w - 10, y, '#eafff2', s, 'right'); }); }
// Round instrument: values L spread over `sweep` degrees from `low` to `top`; rest is where the middle of the scale points.
function dial(g, w, h, name, L, top, sweep, v, rest = null, small = null, low = 0) {
  const cx = w / 2, cy = h / 2, r = w * .47, a0 = sweep === 360 ? 0 : (rest ?? 180) - sweep / 2, at = q => (a0 + (q - low) / (top - low) * sweep) * DEG;
  g.fillStyle = '#0a0b0b'; g.fillRect(0, 0, w, h); g.fillStyle = '#030404'; g.beginPath(); g.arc(cx, cy, r, 0, 7); g.fill(); g.strokeStyle = '#4a4f50'; g.lineWidth = 4; g.stroke();
  const n = (L.length - (sweep === 360 ? 0 : 1)) * 5; for (let i = 0; i <= n; i++) { const q = at(low + (top - low) * i / n), S = Math.sin(q), K = -Math.cos(q), b = i % 5 ? .88 : .80; line(g, cx + S * r * b, cy + K * r * b, cx + S * r * .96, cy + K * r * .96, W, i % 5 ? 2 : 4); }
  for (const q of L) text(g, Math.abs(q), cx + Math.sin(at(q)) * r * .62, cy - Math.cos(at(q)) * r * .62, W, 26); text(g, name, cx, cy - r * .26, '#aab4b0', 14);
  const hand = (q, len, wd) => line(g, cx - Math.sin(q) * r * .15, cy + Math.cos(q) * r * .15, cx + Math.sin(q) * r * len, cy - Math.cos(q) * r * len, '#fff', wd);
  if (small != null) hand(at(small), .5, 9); hand(at(clamp(v, low, top)), .84, 5); g.fillStyle = '#222'; g.beginPath(); g.arc(cx, cy, 9, 0, 7); g.fill();
}


// --- P-51D instrument panel. Positions in metres from the panel centre, as in build_cockpits.py.
const PW = .60, PH = .385, INK = '#efe6c8', DEG = Math.PI / 180;
// name: x, y, radius, [first angle, last angle] clockwise from 12 o'clock, [first value, last value], labels
const DIALS = {
  compass: [-.168, .120, .046], clock: [-.089, .121, .031], suction: [.083, .121, .033, [-140, 140], [0, 10], [0, 2, 4, 6, 8, 10], 'SUCTION'],
  manifold: [.162, .121, .046, [-150, 150], [10, 75], [10, 20, 30, 40, 50, 60, 70], 'MANIFOLD'], airspeed: [-.232, .001, .045, [-170, 165], [0, 700], [50, 100, 150, 200, 300, 400, 500, 600, 700], 'M.P.H.'],
  gyro: [-.108, .004, .043], horizon: [.018, .000, .051], coolant: [.146, .034, .031, [-140, 140], [0, 150], [0, 50, 100, 150], 'COOLANT'], rpm: [.234, .001, .045, [-150, 150], [0, 45], [0, 5, 10, 15, 20, 25, 30, 35, 40, 45], 'R.P.M.'],
  carb: [.146, -.047, .031, [-140, 140], [-70, 150], [-50, 0, 50, 100, 150], 'CARB AIR'], altimeter: [-.233, -.106, .045, [0, 360], [0, 10], [0, 1, 2, 3, 4, 5, 6, 7, 8, 9], 'ALTITUDE'],
  turn: [-.111, -.137, .043], climb: [.017, -.137, .043, [-90 - 160, -90 + 160], [-6, 6], [-6, -4, -2, 0, 2, 4, 6], 'CLIMB'], oxygen: [.131, -.137, .040, [-140, 140], [0, 500], [0, 100, 200, 300, 400, 500], 'OXYGEN'], engine: [.230, -.107, .045],
};
let dialFace = null;
function faces(w, h) {                          // the parts of the panel that never change, drawn once
  const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d', { willReadFrequently: true }), k = w / PW; g.fillStyle = '#17191a'; g.fillRect(0, 0, w, h);
  for (let i = 0; i < 2600; i++) { g.fillStyle = `rgba(${Math.random() < .5 ? '255,255,255' : '0,0,0'},.05)`; g.fillRect(Math.random() * w, Math.random() * h, 2, 2); }
  const P = (x, y) => [w / 2 + x * k, h / 2 - y * k];
  for (const n in DIALS) {
    const [x, y, r, A, V, L, name] = DIALS[n], [cx, cy] = P(x, y), R = r * k; g.fillStyle = '#060707'; g.beginPath(); g.arc(cx, cy, R, 0, 7); g.fill();
    if (!A) continue; const at = v => (A[0] + (v - V[0]) / (V[1] - V[0]) * (A[1] - A[0])) * DEG, tick = (v, a, b, wd, col = INK) => { const q = at(v), s = Math.sin(q), co = -Math.cos(q); line(g, cx + s * R * a, cy + co * R * a, cx + s * R * b, cy + co * R * b, col, wd); };
    const minor = (V[1] - V[0]) / (n === 'altimeter' ? 50 : n === 'airspeed' ? 35 : n === 'rpm' ? 45 : 24); for (let v = V[0]; v <= V[1] + 1e-6; v += minor) tick(v, .84, .93, 1.4);
    for (const v of L) { tick(v, .76, .94, 3); const q = at(v); text(g, n === 'climb' ? Math.abs(v) : v, cx + Math.sin(q) * R * .58, cy - Math.cos(q) * R * .58, INK, R * (n === 'altimeter' ? .30 : .20)); }
    const arc = (a, b, col) => { g.strokeStyle = col; g.lineWidth = R * .07; g.beginPath(); g.arc(cx, cy, R * .95, at(a) - Math.PI / 2, at(b) - Math.PI / 2); g.stroke(); };
    if (n === 'manifold') { arc(26, 36, '#2f9a4a'); arc(60, 62, '#c33'); } if (n === 'coolant') { arc(100, 110, '#2f9a4a'); arc(120, 122, '#c33'); } if (n === 'rpm') { arc(16, 24, '#2f9a4a'); arc(30, 30.8, '#c33'); } if (n === 'airspeed') { arc(100, 165, '#c9b040'); arc(505, 512, '#c33'); }
    if (name) text(g, name, cx, cy + R * (n === 'climb' ? -.24 : .34), INK, R * .15);
  }
  const [ex, ey] = P(.230, -.107), R = .045 * k; line(g, ex - R * .9, ey, ex + R * .9, ey, '#555', 2); line(g, ex, ey, ex, ey + R * .92, '#555', 2);
  text(g, 'OIL °C', ex, ey - R * .24, INK, R * .15); text(g, 'OIL', ex - R * .46, ey + R * .3, INK, R * .15); text(g, 'FUEL', ex + R * .46, ey + R * .3, INK, R * .15);
  g.strokeStyle = INK; g.lineWidth = 2; for (const [q, a, b] of [[0, 200, 340], [-.46, 110, 250], [.46, -70, 70]]) { g.beginPath(); g.arc(ex + q * R * (q ? 1.05 : 0), ey + (q ? R * .42 : 0), R * (q ? .36 : .78), a * DEG, b * DEG); g.stroke(); }
  return c;
}
function p51(g, w, h, s) {
  dialFace ||= faces(w, h); g.drawImage(dialFace, 0, 0); const k = w / PW, spot = n => { const [x, y, r] = DIALS[n]; return [w / 2 + x * k, h / 2 - y * k, r * k]; };
  const hand = (cx, cy, R, a, len = .78, wd = .07, col = '#f6f1de') => { g.save(); g.translate(cx, cy); g.rotate(a); g.fillStyle = col; g.beginPath(); g.moveTo(-R * wd, R * .18); g.lineTo(-R * wd * .7, -R * len * .75); g.lineTo(0, -R * len); g.lineTo(R * wd * .7, -R * len * .75); g.lineTo(R * wd, R * .18); g.fill(); g.restore(); };
  const cap = (cx, cy, R) => { g.fillStyle = '#1b1c1d'; g.beginPath(); g.arc(cx, cy, R * .12, 0, 7); g.fill(); };
  const dial = (n, v) => { const [cx, cy, R] = spot(n), A = DIALS[n][3], V = DIALS[n][4]; hand(cx, cy, R, (A[0] + (clamp(v, V[0], V[1]) - V[0]) / (V[1] - V[0]) * (A[1] - A[0])) * DEG); cap(cx, cy, R); };
  dial('airspeed', s.speed * 2.237); dial('manifold', 14 + s.coll * 47 * s.engine + (1 - s.engine) * 15); dial('rpm', s.rpm * 30); dial('climb', s.vs * .19685); dial('suction', s.rpm > .2 ? 4.2 : 0); dial('coolant', 20 + s.warm * 85); dial('carb', 18 + s.warm * 12); dial('oxygen', 400);
  { const [x, y, R] = spot('altimeter'), f = Math.max(0, s.alt * 3.281); hand(x, y, R, f / 10000 * 2 * Math.PI, .48, .10); hand(x, y, R, f / 1000 * 2 * Math.PI, .82, .06); cap(x, y, R); }
  { const [x, y, R] = spot('clock'), d = new Date(); g.strokeStyle = INK; for (let i = 0; i < 12; i++) { const a = i * 30 * DEG; line(g, x + Math.sin(a) * R * .78, y - Math.cos(a) * R * .78, x + Math.sin(a) * R * .92, y - Math.cos(a) * R * .92, INK, i % 3 ? 1.5 : 3); } hand(x, y, R, (d.getHours() % 12 + d.getMinutes() / 60) * 30 * DEG, .5, .08); hand(x, y, R, d.getMinutes() * 6 * DEG, .8, .05); }
  const card = (n, a, marks) => { const [x, y, R] = spot(n); g.save(); g.translate(x, y); g.rotate(a); for (let i = 0; i < 36; i++) { const q = i * 10 * DEG; line(g, Math.sin(q) * R * (i % 3 ? .82 : .74), -Math.cos(q) * R * (i % 3 ? .82 : .74), Math.sin(q) * R * .92, -Math.cos(q) * R * .92, INK, i % 3 ? 1.3 : 2.6); if (i % 3 === 0) { g.save(); g.rotate(q); text(g, marks[i] || i, 0, -R * .58, INK, R * .24); g.restore(); } } g.restore(); return [x, y, R]; };
  { const [x, y, R] = card('compass', 0, { 0: 'N', 9: 'E', 18: 'S', 27: 'W' }); hand(x, y, R, s.heading * DEG, .84, .05); hand(x, y, R, s.heading * DEG + Math.PI, .7, .05); cap(x, y, R); }
  { const [x, y, R] = card('gyro', -s.heading * DEG, { 0: 'N', 9: 'E', 18: 'S', 27: 'W' }); line(g, x, y - R * .95, x, y - R * .45, '#f3c24b', 3); }
  { const [x, y, R] = spot('horizon'); g.save(); g.beginPath(); g.arc(x, y, R * .93, 0, 7); g.clip(); g.translate(x, y); g.rotate(-s.roll); const q = clamp(s.pitch * R * 1.5, -R * .7, R * .7); g.fillStyle = '#20262a'; g.fillRect(-R * 2, -R * 2, R * 4, R * 2 + q); g.fillStyle = '#050606'; g.fillRect(-R * 2, q, R * 4, R * 2); line(g, -R, q, R, q, INK, 4); for (const a of [-60, -30, 0, 30, 60]) line(g, Math.sin(a * DEG) * R * .8, -Math.cos(a * DEG) * R * .8, Math.sin(a * DEG) * R * .92, -Math.cos(a * DEG) * R * .92, INK, 3); g.restore(); line(g, x - R * .42, y, x - R * .12, y, '#f3c24b', 4); line(g, x + R * .12, y, x + R * .42, y, '#f3c24b', 4); line(g, x, y - R * .93, x, y - R * .74, '#f3c24b', 3); }
  { const [x, y, R] = spot('turn'); text(g, 'L', x - R * .6, y - R * .45, INK, R * .24); text(g, 'R', x + R * .6, y - R * .45, INK, R * .24); g.strokeStyle = INK; g.lineWidth = 2; g.beginPath(); g.moveTo(x - R * .55, y + R * .34); g.quadraticCurveTo(x, y + R * .62, x + R * .55, y + R * .34); g.moveTo(x - R * .55, y + R * .56); g.quadraticCurveTo(x, y + R * .84, x + R * .55, y + R * .56); g.stroke(); const b = clamp(s.slip * 4, -1, 1); g.fillStyle = '#f6f1de'; g.beginPath(); g.arc(x + b * R * .45, y + R * (.59 - b * b * .12), R * .1, 0, 7); g.fill(); hand(x, y + R * .1, R, clamp(s.turn * 4, -.9, .9), .85, .07); }
  { const [x, y, R] = spot('engine'); hand(x, y, R, (-70 + s.warm * 70) * DEG, .66, .05); hand(x - R * .48, y + R * .42, R * .5, (-20 - s.rpm * 80) * DEG, .7, .1); hand(x + R * .48, y + R * .42, R * .5, 60 * DEG, .7, .1); }
}

export class Cockpit {
  constructor() {
    this.scene = new THREE.Scene(); this.camera = new THREE.PerspectiveCamera(72, 1, .03, 60);
    this.sun = new THREE.DirectionalLight(0xffffff, 3); this.sun.castShadow = true; const s = this.sun.shadow; s.mapSize.set(1024, 1024); s.bias = -.0006; s.normalBias = .006; const k = s.camera; k.left = k.bottom = -2.2; k.right = k.top = 2.2; k.near = .5; k.far = 12;
    this.hemi = new THREE.HemisphereLight(0xbcd4ff, 0x4a4438, 1.1); this.scene.add(this.sun, this.sun.target, this.hemi); this.scene.environmentIntensity = .75;
    this.models = {}; this.t = 0;
  }
  // gltf: the interior; plane: for aeroplanes also the outside model, as nose and wings are in view.
  build(type, gltf, plane) {
    const group = new THREE.Group(), model = gltf.scene; model.rotation.y = Math.PI / 2; model.position.y = DROP[type]; group.add(model);
    const screens = [], base = {}, n = {};
    model.traverse(o => {
      if (o.name) n[o.name] = o; if (!o.isMesh) return; const m = o.material; o.castShadow = o.receiveShadow = true; o.frustumCulled = false;
      if (m.name.startsWith('sightglass')) { o.castShadow = false; m.depthWrite = false; m.side = THREE.DoubleSide; } else m.side = THREE.DoubleSide;
    });
    for (const k in n) if (k.startsWith('scr_')) {
      const page = k.slice(4).replace('map2', 'map'), o = n[k], c = document.createElement('canvas'); const b = new THREE.Box3().setFromObject(o.isMesh ? o : o.children[0]);
      if (page === 'p51') { c.width = 960; c.height = 616; } else { c.width = 384; c.height = Math.round(384 * (b.max.y - b.min.y) / (b.max.z - b.min.z || 1)); if (!(c.height > (type === 'as350' ? 60 : 200) && c.height < 500)) c.height = 320; }
      const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8; tex.flipY = false;
      // glass displays glow by themselves; painted gauges are lit by the sun like the rest of the panel
      const mat = page === 'p51' ? new THREE.MeshStandardMaterial({ map: tex, roughness: .55, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: .12 }) : new THREE.MeshBasicMaterial({ map: tex, toneMapped: false });
      o.traverse(q => { if (q.isMesh) { q.material = mat; q.receiveShadow = page === 'p51'; } }); screens.push({ c, g: c.getContext('2d', { willReadFrequently: true }), tex, mat, page });   // kept in main memory: reading it back from the GPU costs 20 ms
    }
    for (const k of ['stick', 'stick2', 'collective', 'pedal_L', 'pedal_R']) if (n[k]) base[k] = n[k].position.clone();
    const u = group.userData = { screens, n, base };
    if (plane) {
      const out = plane.scene.clone(true); out.rotation.y = Math.PI / 2;
      for (const k of ['tub', 'gear_L', 'gear_R', 'gear_T', 'doors', 'blades', 'gun']) { const o = out.getObjectByName(k); o?.parent.remove(o); }
      const drop = []; out.traverse(o => { if (!o.isMesh) return; o.frustumCulled = false; o.castShadow = o.receiveShadow = true; if (o.material.name === 'canopy_glass') drop.push(o); }); drop.forEach(o => o.parent.remove(o));
      if (type === 'mustang') { for (const k of ['flap_L', 'flap_R']) { const o = out.getObjectByName(k); o.parent.remove(o); } u.disc = propDisc(); u.disc.position.set(3, 0, 0); out.add(u.disc); } group.add(out);
    }
    this.scene.add(group); return group;
  }

  update(dt, game, mainCamera, exposure) {
    const h = game.heli, M = this.models[h.type]; if (!M) return;
    for (const k in this.models) this.models[k].visible = k === h.type;
    // Drawn around the origin: single-precision numbers far from it would make the needles shiver.
    M.quaternion.copy(h.q); M.position.copy(EYE[h.type]).applyQuaternion(h.q).negate();
    const c = this.camera; c.position.set(0, 0, 0); c.quaternion.copy(mainCamera.quaternion); if (c.aspect !== mainCamera.aspect || c.fov !== mainCamera.fov) { c.aspect = mainCamera.aspect; c.fov = mainCamera.fov; c.updateProjectionMatrix(); }
    this.scene.environment = game.scene.environment;
    this.sun.color.copy(game.sun.color); const dim = 1 - (game.indoor || 0); this.sun.intensity = U.uSunE.value * .42 * dim; this.scene.environmentIntensity = .14 + .61 * dim; this.hemi.intensity = .5 + .6 * dim; this.hemi.color.setRGB(1 - .5 * dim, .72 - .06 * dim, .42 + .58 * dim); this.sun.position.copy(U.uSunDir.value).multiplyScalar(6); this.sun.target.position.set(0, 0, 0);
    const { n, base, screens, disc } = M.userData, ctl = game.input.shown, p51 = h.fixed;
    // model axes: x forward, y up, z right
    for (const k of ['stick', 'stick2']) if (n[k]) { n[k].rotation.set(ctl.roll * .2, 0, -ctl.pitch * .2); }
    if (n.collective) n.collective.rotation.z = p51 ? .45 - h.coll * .95 : (h.type === 'viper' ? .12 : .30) * h.coll;
    if (n.pedal_L) { n.pedal_L.position.x = base.pedal_L.x - ctl.yaw * .06; n.pedal_R.position.x = base.pedal_R.x + ctl.yaw * .06; }
    if (disc) { disc.material.uniforms.k.value = h.disc.material.uniforms.k.value; disc.material.uniforms.ph.value = h.disc.material.uniforms.ph.value; }
    this.warm = clamp((this.warm ?? .8) + (h.engine ? dt : -dt) / 40, 0, 1);
    this.t -= dt; if (this.t > 0 && this.last === h.type) return; this.t = .066; this.last = h.type;
    const right = new THREE.Vector3(1, 0, 0).applyQuaternion(h.q), near = game.bases.nearest(h.pos), dots = [];
    const dot = (p, col, r) => { const x = p.x - h.pos.x, z = p.z - h.pos.z; dots.push({ x: x - 16384 * Math.round(x / 16384), z: z - 16384 * Math.round(z / 16384), c: col, r }); };
    for (const b of game.bases.pads) dot(b, G, 6); for (const d of game.drones) dot(d.pos, R, 4); for (const o of game.outposts.list) dot(o, C, 4); const goal = game.goal(); if (goal) dot(goal.pos, A, 7);
    const s = {
      pitch: Math.asin(clamp(h.fwd.y, -1, 1)), roll: Math.atan2(-right.y, h.up.y), speed: h.speed || 0, agl: Math.max(0, h.agl), alt: h.pos.y, vs: h.vel.y, yaw: h.yaw, turn: -h.w.y, slip: -h.vel.dot(right) / Math.max(20, h.speed || 0), warm: this.warm,
      heading: Math.round((-h.yaw * 180 / Math.PI + 720) % 360), map: game.mapImg, mx: ((h.pos.x % 16384) + 16384) % 16384, mz: ((h.pos.z % 16384) + 16384) % 16384, dots,
      home: near.pad.name + ' ' + (near.dist / 1000).toFixed(1) + ' km', rpm: h.rpm, coll: h.coll, engine: h.engine ? 1 : 0, hp: h.hp / h.t.hp, ammo: h.ammo, msl: h.msl, mslMax: h.t.msl, fixed: h.fixed, jet: h.t.jet, bearing: Math.atan2(near.pad.x - h.pos.x, -(near.pad.z - h.pos.z)),
      lock: game.lock ? game.lockT : 0, target: game.lock ? `${game.lock.k.name}  ${Math.round(game.lock.pos.distanceTo(h.pos))} m` : '',
    };
    for (const sc of screens) {
      const { g, c: cv } = sc; g.fillStyle = '#04100d'; g.fillRect(0, 0, cv.width, cv.height);
      if (sc.page === 'p51') PAGES.p51(g, cv.width, cv.height, s); else { const z = cv.width / 256; g.save(); g.scale(z, z); PAGES[sc.page](g, 256, cv.height / z, s); g.restore(); sc.mat.color.setScalar(1.35 / exposure); }
      sc.tex.needsUpdate = true;
    }
  }
}
