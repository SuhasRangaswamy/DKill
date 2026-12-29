// First-person cockpits, modelled in code in real metres with the pilot's eye at the origin (nose is -Z).
// Layout follows published descriptions and photos:
//   AH-1Z: tandem, pilot in the rear seat, two large displays and one small dual-function display per seat,
//          narrow framed canopy, gunner ahead.
//   UH-1Y: side by side, pilot on the right, two large displays per pilot, two small ones in the middle,
//          keypad, switch-covered centre pedestal and overhead console.
// Drawn in its own pass with a short near plane, on top of the finished world image.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { U, clamp } from './shared.js';

export const EYE = { viper: new THREE.Vector3(0, .78, -1.85), venom: new THREE.Vector3(.55, .62, -2.35) };

const FRAME = 0x262a2d, PANEL = 0x141618, BLACK = 0x0a0b0c, KNOB = 0x53585c, SKIN = 0x8f989c, SEAT = 0x3b4034, CUSHION = 0x4d6150,
  SUIT = 0x55573f, GLOVE = 0x1d1c19, HELMET = 0x6b705c, VISOR = 0x07090b, RED = 0xa82a18, YELLOW = 0xc79a1a, GRIP = 0x151515;

class Parts {
  constructor() { this.list = []; this.seed = 3; }
  rnd() { return (this.seed = (this.seed * 16807) % 2147483647) / 2147483647; }
  add(geo, color, p = [0, 0, 0], r = [0, 0, 0]) {
    const g = geo.index ? geo.toNonIndexed() : geo; g.deleteAttribute('uv');
    g.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(...p), new THREE.Quaternion().setFromEuler(new THREE.Euler(...r)), new THREE.Vector3(1, 1, 1)));
    const c = new THREE.Color(color), n = g.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) c.toArray(a, i * 3);
    g.setAttribute('color', new THREE.BufferAttribute(a, 3)); this.list.push(g); return this;
  }
  box(w, h, d, c, p, r) { return this.add(new THREE.BoxGeometry(w, h, d), c, p, r); }
  ball(R, c, p) { return this.add(new THREE.SphereGeometry(R, 16, 12), c, p); }
  cyl(r, h, c, p, rot) { return this.add(new THREE.CylinderGeometry(r, r, h, 12), c, p, rot); }
  rod(a, b, r, c) {
    const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), d = B.clone().sub(A), L = d.length();
    const e = new THREE.Euler().setFromQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.divideScalar(L)));
    return this.add(new THREE.CylinderGeometry(r, r, L, 8), c, A.add(B).multiplyScalar(.5).toArray(), [e.x, e.y, e.z]);
  }
  path(points, r, c) { for (let i = 1; i < points.length; i++) { this.rod(points[i - 1], points[i], r, c); this.ball(r, c, points[i]); } return this; }
  // rows of switches and knobs on a flat surface at height y
  switches(x, y, z, w, d, nx, nz) {
    for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
      const px = x - w / 2 + (i + .5) * w / nx, pz = z - d / 2 + (j + .5) * d / nz, k = this.rnd();
      if (k < .5) this.cyl(.007, .018, KNOB, [px, y + .009, pz]); else if (k < .9) this.box(.018, .01, .012, k < .86 ? 0x8d9396 : RED, [px, y + .005, pz]);
      else this.cyl(.013, .012, BLACK, [px, y + .006, pz]);
    }
    return this;
  }
  mesh(mat) { return new THREE.Mesh(mergeGeometries(this.list), mat); }
}

function seat(P0, x, z, cushion, dy = 0) {
  const P = new Parts();
  P.box(.46, .09, .44, cushion, [x, -.93, z]).box(.48, .80, .09, SEAT, [x, -.54, z + .27], [-.12, 0, 0]).box(.36, .60, .04, cushion, [x, -.57, z + .215], [-.12, 0, 0])
    .box(.26, .18, .09, SEAT, [x, -.03, z + .33]);
  for (const s of [-1, 1]) P.box(.05, .70, .14, FRAME, [x + s * .25, -.57, z + .26], [-.12, 0, 0]).box(.05, .12, .46, FRAME, [x + s * .25, -.93, z]);
  for (const g of P.list) { g.translate(0, dy, 0); P0.list.push(g); }
}
function crew(P0, x, z, dy = 0) {               // a crew member seen from behind or beside
  const P = new Parts();
  P.ball(.14, HELMET, [x, -.13, z]).box(.2, .07, .06, VISOR, [x, -.13, z - .12]).box(.42, .42, .24, SUIT, [x, -.47, z + .03]).box(.5, .13, .2, SUIT, [x, -.33, z + .03]);
  for (const s of [-1, 1]) P.rod([x + s * .23, -.34, z], [x + s * .22, -.66, z - .12], .055, SUIT).rod([x + s * .22, -.66, z - .12], [x + s * .06, -.62, z - .4], .045, SUIT);
  for (const g of P.list) { g.translate(0, dy, 0); P0.list.push(g); }
}
function legs(P, x) {
  for (const s of [-1, 1]) P.rod([x + s * .1, -.86, .02], [x + s * .17, -.73, -.40], .072, SUIT).rod([x + s * .17, -.73, -.40], [x + s * .15, -1.12, -.66], .055, SUIT);
}

// Screens: each is a small canvas redrawn from the live flight data.
const G = '#7dffa6', W = '#e8f2ee', A = '#ffc24b', R = '#ff5a45', C = '#63d7ff';
function text(g, t, x, y, col = G, s = 18, al = 'center') { g.fillStyle = col; g.font = `600 ${s}px "Bahnschrift","Segoe UI",sans-serif`; g.textAlign = al; g.textBaseline = 'middle'; g.fillText(t, x, y); }
function line(g, x0, y0, x1, y1, col = G, w = 2) { g.strokeStyle = col; g.lineWidth = w; g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.stroke(); }
const PAGES = {
  flight(g, w, h, s) {                          // attitude, speed, height, heading
    const cx = w / 2, cy = h * .46, k = h * .9;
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
    const tape = (x, v, label, col) => { g.strokeStyle = 'rgba(232,242,238,.5)'; g.strokeRect(x, 40, w * .13, h - 92); g.fillStyle = col; const q = clamp(v, 0, 1) * (h - 92); g.fillRect(x + 2, 40 + h - 92 - q, w * .13 - 4, q); text(g, Math.round(v * 100), x + w * .065, h - 36, W, 16); text(g, label, x + w * .065, h - 16, C, 12); };
    tape(w * .08, s.rpm, 'NR', s.rpm < .9 ? A : G); tape(w * .31, s.engine ? .25 + .75 * s.coll : 0, 'TRQ', s.coll > .9 ? R : G); tape(w * .54, s.coll, 'COLL', G); tape(w * .77, s.hp, 'AIRF', s.hp > .5 ? G : s.hp > .25 ? A : R);
  },
  weapons(g, w, h, s) {
    text(g, 'STORES', w / 2, 18, C, 16); text(g, 'GUN', 14, 56, W, 16, 'left'); text(g, s.ammo, w - 14, 56, s.ammo < 100 ? R : G, 30, 'right');
    text(g, 'MSL', 14, 100, W, 16, 'left'); for (let i = 0; i < s.mslMax; i++) { g.fillStyle = i < s.msl ? G : 'rgba(255,255,255,.14)'; g.fillRect(w - 24 - i * 18, 88, 11, 26); }
    text(g, s.lock >= 1 ? 'LOCKED' : s.lock > 0 ? 'ACQUIRING' : 'NO TARGET', w / 2, h * .66, s.lock >= 1 ? R : s.lock > 0 ? A : '#6d7f79', 28);
    text(g, s.target, w / 2, h * .82, W, 16);
  },
  horizon(g, w, h, s) {
    g.save(); g.translate(w / 2, h / 2); g.rotate(-s.roll); const y = s.pitch * h; g.fillStyle = '#1b5d8f'; g.fillRect(-w, -h * 2 + y, w * 2, h * 2); g.fillStyle = '#6e4a24'; g.fillRect(-w, y, w * 2, h * 2); line(g, -w, y, w, y, W, 2); g.restore();
    line(g, w * .25, h / 2, w * .75, h / 2, A, 4); text(g, 'STBY', w / 2, h - 14, W, 14);
  },
  altimeter(g, w, h, s) {
    text(g, 'ALT FT', w / 2, h * .2, C, 16); text(g, Math.round(s.alt * 3.281), w / 2, h * .46, W, 34); text(g, (s.vs >= 0 ? '+' : '') + Math.round(s.vs * 196.85 / 50) * 50 + ' FPM', w / 2, h * .74, G, 17);
  },
};

export class Cockpit {
  constructor() {
    this.scene = new THREE.Scene(); this.camera = new THREE.PerspectiveCamera(75, 1, .03, 30);
    this.sun = new THREE.DirectionalLight(0xffffff, 3); this.hemi = new THREE.HemisphereLight(0xbcd4ff, 0x4a4438, 1.2);
    this.scene.add(this.sun, this.sun.target, this.hemi); this.scene.environmentIntensity = .7;
    this.mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .72, metalness: .15 });
    this.models = {}; this.t = 0;
  }
  screen(group, page, x, y, z, w, h, tilt) {
    const c = document.createElement('canvas'); c.width = 256; c.height = Math.round(256 * h / w);
    const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
    const face = new THREE.Group(); face.position.set(x, y, z); face.rotation.x = tilt;
    const mat = new THREE.MeshBasicMaterial({ map: tex, toneMapped: false }); face.add(new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat));
    const B = new Parts(), t = .022;                                                     // bezel with its ring of buttons
    B.box(w + t * 2, t, .012, BLACK, [0, h / 2 + t / 2, .002]).box(w + t * 2, t, .012, BLACK, [0, -h / 2 - t / 2, .002]).box(t, h, .012, BLACK, [-w / 2 - t / 2, 0, .002]).box(t, h, .012, BLACK, [w / 2 + t / 2, 0, .002]);
    const n = w > .12 ? 5 : 3;
    for (let i = 0; i < n; i++) { const q = (i + .5) / n - .5; for (const s of [-1, 1]) B.box(.016, .011, .008, KNOB, [q * w, s * (h / 2 + t / 2), .011]).box(.011, .016, .008, KNOB, [s * (w / 2 + t / 2), q * h, .011]); }
    face.add(B.mesh(this.mat)); group.add(face);
    return { c, g: c.getContext('2d'), tex, mat, page };
  }
  // Cyclic, collective and pedals move with the flight controls.
  controls(group, x) {
    const cyc = new THREE.Group(); cyc.position.set(x, -1.1, -.42);
    const C1 = new Parts(); C1.path([[0, 0, 0], [0, .24, -.02], [0, .40, .05]], .018, FRAME).box(.045, .12, .05, GRIP, [0, .46, .06], [.3, 0, 0]).ball(.018, RED, [0, .525, .075]).ball(.05, GLOVE, [.012, .455, .085]).rod([.02, .45, .11], [.19, .36, .34], .042, SUIT); cyc.add(C1.mesh(this.mat));
    const col = new THREE.Group(); col.position.set(x - .34, -.98, .12);
    const C2 = new Parts(); C2.rod([0, 0, 0], [0, .06, -.46], .018, FRAME).box(.055, .06, .13, GRIP, [0, .068, -.50]).ball(.015, YELLOW, [0, .105, -.53]).ball(.05, GLOVE, [0, .085, -.46]).rod([0, .1, -.42], [.02, .2, -.12], .042, SUIT); col.add(C2.mesh(this.mat));
    const ped = [-1, 1].map(s => { const p = new THREE.Group(); p.position.set(x + s * .15, -1.16, -.70); const Q = new Parts(); Q.box(.12, .17, .02, KNOB, [0, 0, 0], [-.5, 0, 0]).rod([0, -.05, -.01], [0, -.16, -.12], .012, FRAME).box(.11, .07, .2, GLOVE, [0, -.02, .09]); p.add(Q.mesh(this.mat)); group.add(p); return p; });
    group.add(cyc, col); return { cyc, col, ped };
  }
  build(type) {
    const group = new THREE.Group(), P = new Parts(), screens = [], tilt = -.32;
    const S = (page, x, y, z, w, h) => screens.push(this.screen(group, page, x, y, z, w, h, tilt));
    if (type === 'viper') {
      // instrument panel, hood and sight mount
      P.box(.78, .42, .08, PANEL, [0, -.55, -.86], [tilt, 0, 0]).box(.82, .035, .1, BLACK, [0, -.325, -.86]).box(.16, .035, .08, FRAME, [0, -.295, -.87]).box(.05, .025, .02, BLACK, [0, -.268, -.87]);
      S('flight', -.17, -.49, -.78, .22, .24); S('map', .17, -.49, -.78, .22, .24); S('weapons', 0, -.685, -.715, .12, .105);
      P.switches(-.31, -.71, -.70, .1, .05, 3, 1).switches(.31, -.71, -.70, .1, .05, 3, 1);
      // side consoles and walls
      for (const s of [-1, 1]) {
        P.box(.2, .12, 1.05, FRAME, [s * .43, -.80, -.2]).box(.17, .012, .9, PANEL, [s * .43, -.735, -.2]).switches(s * .43, -.73, -.2, .13, .8, 3, 11);
        P.box(.04, .82, 1.6, FRAME, [s * .55, -.73, -.15]).path([[s * .54, -.30, .45], [s * .52, -.29, -.45], [s * .42, -.28, -1.02]], .028, FRAME);
        P.path([[s * .42, -.28, -1.02], [s * .27, .27, -.82], [s * .33, .40, .05], [s * .54, -.30, .2]], .018, FRAME).rod([s * .27, .27, -.82], [s * .31, .33, -.4], .012, BLACK);
      }
      P.rod([-.27, .27, -.82], [.27, .27, -.82], .024, FRAME).rod([-.33, .40, .05], [.33, .40, .05], .026, FRAME).box(.09, .035, .02, 0x9fb4c0, [0, .252, -.80]).rod([-.12, .26, -.82], [.12, .26, -.82], .008, BLACK);
      // gunner's station ahead
      seat(P, 0, -1.62, SEAT, -.24); crew(P, 0, -1.66, -.2);
      P.box(.66, .26, .1, PANEL, [0, -.62, -2.22], [-.3, 0, 0]).box(.68, .04, .2, BLACK, [0, -.50, -2.2]).box(.2, .1, .16, FRAME, [0, -.47, -2.25]);
      for (const s of [-1, 1]) { P.path([[s * .40, -.33, -1.05], [s * .33, -.40, -2.45]], .03, FRAME).path([[s * .33, -.40, -2.45], [s * .19, -.02, -2.15], [s * .24, .12, -1.35], [s * .41, -.31, -1.15]], .017, FRAME); P.box(.04, .7, 1.7, FRAME, [s * .44, -.76, -1.8], [0, s * -.05, 0]); }
      P.rod([-.19, -.02, -2.15], [.19, -.02, -2.15], .017, FRAME).rod([-.24, .12, -1.35], [.24, .12, -1.35], .019, FRAME);
      // nose deck and sensor turret hood outside
      P.box(.56, .12, .55, SKIN, [0, -.58, -2.68], [.12, 0, 0]).box(.4, .16, .3, SKIN, [0, -.66, -3.0]).rod([.22, -.55, -2.7], [.22, -.05, -2.95], .012, BLACK);
      seat(P, 0, -.02, SEAT); legs(P, 0);
      P.box(1.1, .05, 2.6, PANEL, [0, -1.23, -1.0]).box(1.0, 1.0, .06, FRAME, [0, -.95, .48]).box(.16, .16, .05, YELLOW, [.42, -.45, .4]);
      group.userData = this.controls(group, 0);
    } else {
      const X = -.55;                                                                     // centre line, the pilot sits on the right
      P.box(1.62, .40, .08, PANEL, [X, -.56, -.93], [tilt, 0, 0]).box(1.72, .045, .12, BLACK, [X, -.345, -.91]).box(1.5, .035, .08, BLACK, [X, -.315, -.93]);
      S('flight', -.115, -.50, -.85, .185, .235); S('map', .115, -.50, -.85, .185, .235);
      S('engine', X * 2 - .115, -.50, -.85, .185, .235); S('weapons', X * 2 + .115, -.50, -.85, .185, .235);
      S('horizon', X - .08, -.49, -.855, .12, .12); S('altimeter', X + .08, -.49, -.855, .12, .12);
      for (let i = 0; i < 9; i++) for (let j = 0; j < 3; j++) P.box(.024, .02, .012, j === 0 && i % 4 === 0 ? 0x9aa0a3 : KNOB, [X - .128 + i * .032, -.605 - j * .028, -.80 + j * .008], [tilt, 0, 0]);
      // centre pedestal and overhead console
      P.box(.36, .32, .78, FRAME, [X, -.95, -.42]).box(.34, .012, .76, PANEL, [X, -.785, -.42]).switches(X, -.78, -.42, .29, .68, 6, 12).box(.14, .014, .1, 0x1f4d3a, [X, -.775, -.66]);
      P.box(.44, .06, .62, PANEL, [X, .50, -.28], [.1, 0, 0]).switches(X, .435, -.28, .36, .5, 7, 9);
      for (let i = 0; i < 4; i++) P.rod([X - .1 + i * .065, .46, -.55], [X - .1 + i * .065, .38, -.52], .009, i < 2 ? RED : YELLOW);
      // windscreen frame: centre post, side pillars, header, door frames
      P.path([[X, -.30, -1.12], [X, .50, -.66]], .028, FRAME).rod([X - .9, .50, -.62], [X + .9, .50, -.62], .04, FRAME);
      for (const s of [-1, 1]) {
        const x = X + s * .94;
        P.path([[X, -.30, -1.12], [x - s * .08, -.30, -1.04], [x, -.32, -.72]], .03, FRAME).path([[x - s * .08, -.30, -1.04], [x - s * .12, .50, -.62], [x - s * .1, .56, .4]], .034, FRAME);
        P.path([[x, -.32, -.72], [x + s * .02, -.34, .34]], .035, FRAME).rod([x + s * .02, -.34, .34], [x - s * .1, .52, .36], .034, FRAME).box(.05, .62, 1.0, FRAME, [x + s * .03, -.68, -.2]);
        P.rod([x - s * .34, -.30, -1.10], [x - s * .56, -.07, -.96], .008, BLACK).box(.1, .06, .05, YELLOW, [x - s * .01, -.2, .28]);
      }
      P.box(.34, .03, .05, BLACK, [X, .28, -.77]).box(.3, .05, .012, 0x9fb4c0, [X, .28, -.75]);
      P.box(1.9, .05, .9, SKIN, [X, .565, -.15]).box(.5, .14, .06, FRAME, [X, .54, -.62]);
      // nose outside
      P.box(1.0, .12, .55, SKIN, [X, -.60, -1.33], [.2, 0, 0]).box(.62, .14, .35, SKIN, [X, -.71, -1.68], [.3, 0, 0]);
      seat(P, 0, -.02, CUSHION); seat(P, X * 2, -.02, CUSHION); crew(P, X * 2, -.08); legs(P, 0); legs(P, X * 2);
      P.box(1.9, .05, 1.9, PANEL, [X, -1.23, -.15]).box(1.9, .5, .06, FRAME, [X, -1.0, .62]);
      group.userData = this.controls(group, 0);
    }
    group.add(P.mesh(this.mat)); group.userData.screens = screens; this.scene.add(group);
    return group;
  }

  update(dt, game, mainCamera, exposure, look) {
    const h = game.heli;
    const M = this.models[h.type] || (this.models[h.type] = this.build(h.type));
    for (const k in this.models) this.models[k].visible = k === h.type;
    M.quaternion.copy(h.q); M.position.copy(EYE[h.type]).applyQuaternion(h.q).add(h.pos);
    const c = this.camera; c.position.copy(mainCamera.position); c.quaternion.copy(look || mainCamera.quaternion); if (c.aspect !== mainCamera.aspect || c.fov !== mainCamera.fov) { c.aspect = mainCamera.aspect; c.fov = mainCamera.fov; c.updateProjectionMatrix(); }
    this.scene.environment = game.scene.environment;
    this.sun.color.copy(game.sun.color); this.sun.intensity = U.uSunE.value * .45; this.sun.position.copy(M.position).addScaledVector(U.uSunDir.value, 5); this.sun.target.position.copy(M.position);
    const u = M.userData, I = game.input, ctl = I.shown;
    u.cyc.rotation.set(-ctl.pitch * .22, 0, -ctl.roll * .22); u.col.rotation.x = h.coll * .42; u.ped[0].position.z = -.70 + ctl.yaw * .07; u.ped[1].position.z = -.70 - ctl.yaw * .07;
    this.t -= dt; if (this.t > 0 && this.last === h.type) return; this.t = .066; this.last = h.type;
    const right = new THREE.Vector3(1, 0, 0).applyQuaternion(h.q), near = game.bases.nearest(h.pos), dots = [];
    const dot = (p, col, r) => { const x = p.x - h.pos.x, z = p.z - h.pos.z; dots.push({ x: x - 16384 * Math.round(x / 16384), z: z - 16384 * Math.round(z / 16384), c: col, r }); };
    for (const b of game.bases.pads) dot(b, G, 6); for (const d of game.drones) dot(d.pos, R, 4);
    const s = {
      pitch: Math.asin(clamp(h.fwd.y, -1, 1)), roll: Math.atan2(-right.y, h.up.y), speed: h.speed || 0, agl: Math.max(0, h.agl), alt: h.pos.y, vs: h.vel.y, yaw: h.yaw,
      heading: Math.round((-h.yaw * 180 / Math.PI + 720) % 360), map: game.mapImg, mx: ((h.pos.x % 16384) + 16384) % 16384, mz: ((h.pos.z % 16384) + 16384) % 16384, dots,
      home: near.pad.name + ' ' + (near.dist / 1000).toFixed(1) + ' km', rpm: h.rpm, coll: h.coll, engine: h.engine, hp: h.hp / h.t.hp, ammo: h.ammo, msl: h.msl, mslMax: h.t.msl,
      lock: game.lock ? game.lockT : 0, target: game.lock ? `${game.lock.k.name}  ${Math.round(game.lock.pos.distanceTo(h.pos))} m` : '',
    };
    for (const sc of u.screens) {
      const { g, c: cv } = sc; g.fillStyle = '#04100d'; g.fillRect(0, 0, cv.width, cv.height); PAGES[sc.page](g, cv.width, cv.height, s);
      sc.tex.needsUpdate = true; sc.mat.color.setScalar(1.5 / exposure);
    }
  }
}
