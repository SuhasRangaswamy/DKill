// Heads-up display on a 2D canvas.
import * as THREE from 'three';
import { wrapDelta, clamp } from './shared.js';
import { RUNWAY } from './base.js';
const v = new THREE.Vector3(), KT = 1.94384, FT = 3.28084, G = '#8dffb0', A = '#ffc24b', R = '#ff5a45', W = '#eef4f1';

export class Hud {
  constructor(c) { this.c = c; this.g = c.getContext('2d'); this.msgs = []; this.resize(); }
  resize() { this.s = Math.min(devicePixelRatio || 1, 2); this.w = innerWidth; this.h = innerHeight; this.c.width = this.w * this.s; this.c.height = this.h * this.s; }
  say(t, col = W, dur = 3) { this.msgs = this.msgs.filter(m => m.t !== t); this.msgs.push({ t, col, e: performance.now() + dur * 1000 }); if (this.msgs.length > 4) this.msgs.shift(); }
  text(t, x, y, col = W, size = 13, al = 'left', bold = 600) { const g = this.g; g.font = `${bold} ${size}px "Bahnschrift","DIN Alternate","Segoe UI",sans-serif`; g.textAlign = al; g.textBaseline = 'middle'; g.lineWidth = 3; g.strokeStyle = 'rgba(4,10,12,.62)'; g.lineJoin = 'round'; g.strokeText(t, x, y); g.fillStyle = col; g.fillText(t, x, y); }
  line(x0, y0, x1, y1, col = G, w = 1.6) { const g = this.g; g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.strokeStyle = 'rgba(4,10,12,.5)'; g.lineWidth = w + 2; g.stroke(); g.strokeStyle = col; g.lineWidth = w; g.stroke(); }
  panel(x, y, w, h) { const g = this.g; g.fillStyle = 'rgba(8,16,20,.46)'; g.beginPath(); g.roundRect(x, y, w, h, 6); g.fill(); }
  bar(x, y, w, h, f, col) { const g = this.g; g.fillStyle = 'rgba(255,255,255,.16)'; g.fillRect(x, y, w, h); g.fillStyle = col; g.fillRect(x, y, w * clamp(f, 0, 1), h); }
  project(p, cam) { v.copy(p).project(cam); const behind = v.z > 1; return { x: (v.x * .5 + .5) * this.w, y: (-v.y * .5 + .5) * this.h, behind }; }

  draw(game) {
    const g = this.g, H = game.heli, fx = H.fixed, W2 = this.w / 2, H2 = this.h / 2, w = this.w, h = this.h, adv = game.mode === 'advanced', cam = game.camera, T = game.input.touch, S = T ? clamp(Math.min(w / 1100, h / 560), .62, 1.1) : clamp(Math.min(w / 1280, h / 720), .72, 1.25);
    g.setTransform(this.s, 0, 0, this.s, 0, 0); g.clearRect(0, 0, w, h); if (!game.playing) return;
    // compass
    const hd = ((-H.yaw * 180 / Math.PI) % 360 + 360) % 360, cw = T ? Math.min(230 * S, w * .2) : 230 * S; this.panel(W2 - cw, 12, cw * 2, 34);
    g.save(); g.beginPath(); g.rect(W2 - cw, 12, cw * 2, 34); g.clip();
    for (let a = -60; a <= 60; a++) { const d = Math.round(hd) + a; if (d % 10) continue; const x = W2 + (d - hd) * cw / 55, m = (d % 360 + 360) % 360; this.line(x, 38, x, d % 30 ? 43 : 46, W, 1.2); if (!(d % 30)) this.text({ 0: 'N', 90: 'E', 180: 'S', 270: 'W' }[m] || String(m).padStart(3, '0'), x, 25, m % 90 ? W : A, 12, 'center'); }
    const mark = (p, col) => { let b = Math.atan2(p.x - H.pos.x, -(p.z - H.pos.z)) * 180 / Math.PI - hd; b = ((b + 540) % 360 + 360) % 360 - 180; const x = W2 + clamp(b * cw / 55, -cw + 6, cw - 6); g.fillStyle = col; g.beginPath(); g.moveTo(x - 5, 46); g.lineTo(x + 5, 46); g.lineTo(x, 39); g.fill(); };
    for (const s of game.sites) mark(s.pos, R); const near = game.bases.nearest(H.pos); mark(near.pad, G); g.restore(); this.line(W2, 46, W2, 54, A, 2);

    // targets
    for (const d of game.drones) {
      const D = d.pos.distanceTo(H.pos); if (D > 3500) continue; const p = this.project(d.pos, cam), lock = game.lock === d, col = lock ? (game.lockT >= 1 ? R : A) : 'rgba(255,120,95,.85)';
      if (!p.behind && p.x > 0 && p.x < w && p.y > 0 && p.y < h) {
        const s = clamp(d.k.r * h / D * 1.1, 9, 120); g.strokeStyle = col; g.lineWidth = lock ? 2.4 : 1.4; g.beginPath(); for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { g.moveTo(p.x + a * s, p.y + b * s * .55); g.lineTo(p.x + a * s, p.y + b * s); g.lineTo(p.x + a * s * .55, p.y + b * s); } g.stroke();
        this.text(`${d.k.name}  ${D < 1000 ? Math.round(D / 10) * 10 + ' m' : (D / 1000).toFixed(1) + ' km'}`, p.x, p.y - s - 10, col, 11, 'center'); if (d.hp < d.k.hp || d.kind === 'carrier') this.bar(p.x - 22, p.y + s + 5, 44, 3, d.hp / d.k.hp, col);
        if (lock && D < 1300) { const L = this.project(game.lead(d), cam); if (!L.behind) { g.strokeStyle = A; g.lineWidth = 2; g.beginPath(); g.arc(L.x, L.y, 7, 0, 7); g.stroke(); this.line(p.x, p.y, L.x, L.y, 'rgba(255,194,75,.35)', 1); } }
        if (lock && game.lockT >= 1) { g.strokeStyle = R; g.lineWidth = 2; g.save(); g.translate(p.x, p.y); g.rotate(performance.now() / 900); g.strokeRect(-s - 6, -s - 6, s * 2 + 12, s * 2 + 12); g.restore(); }
      } else if (d.alert && D < 1500) { let a = Math.atan2(p.y - H2, p.x - W2); if (p.behind) a += Math.PI; const x = W2 + Math.cos(a) * Math.min(w, h) * .36, y = H2 + Math.sin(a) * Math.min(w, h) * .36; g.save(); g.translate(x, y); g.rotate(a); g.fillStyle = d.kind === 'kamikaze' ? R : 'rgba(255,120,95,.8)'; g.beginPath(); g.moveTo(12, 0); g.lineTo(-6, -8); g.lineTo(-6, 8); g.fill(); g.restore(); }
    }
    for (const s of game.sites) if (s.pos.distanceTo(H.pos) > 1100) { const p = this.project(s.pos, cam); if (!p.behind) { this.text('◆', p.x, p.y, R, 15, 'center'); this.text((s.pos.distanceTo(H.pos) / 1000).toFixed(1) + ' km', p.x, p.y + 15, R, 11, 'center'); } }
    { const p = this.project(v.set(near.pad.x, near.pad.y + 14, near.pad.z).addScaledVector(v.clone().set(near.pad.sin, 0, near.pad.cos), fx ? RUNWAY.z : 0).clone(), cam); if (!p.behind && near.dist > 60) { this.text((fx ? 'RUNWAY ' : 'Ⓗ ') + near.pad.name + (fx ? '  ' + String(near.pad.numbers[0]).padStart(2, '0') + ' / ' + String(near.pad.numbers[1]).padStart(2, '0') : ''), p.x, p.y, G, 12, 'center'); this.text((near.dist / 1000).toFixed(1) + ' km', p.x, p.y + 14, G, 10, 'center'); } }

    // reticle
    let rx = W2, ry = H2; if (!adv && (fx || game.inside)) {               // where the pilot points
      const p = this.project(game.aimDir(v).multiplyScalar(3000).add(cam.position).clone(), cam); rx = p.behind ? -99 : p.x; ry = p.y;
      if (fx) { g.strokeStyle = 'rgba(238,244,241,.75)'; g.lineWidth = 1.6; g.beginPath(); g.arc(rx, ry, 9, 0, 7); g.stroke(); }
    }
    if (adv || fx) { const p = this.project(v.copy(H.pos).addScaledVector(H.fwd, 900).clone(), cam); if (p.behind) rx = -99; else { rx = p.x; ry = p.y; } }
    if (fx) this.k14(game, rx, ry, S); else {
    g.strokeStyle = 'rgba(4,10,12,.5)'; g.lineWidth = 4; g.beginPath(); g.arc(rx, ry, 17, 0, 7); g.stroke(); g.strokeStyle = game.hitFlash > 0 ? R : G; g.lineWidth = 1.7; g.beginPath(); g.arc(rx, ry, 17, 0, 7); g.stroke(); for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) this.line(rx + a * 13, ry + b * 13, rx + a * 24, ry + b * 24, G); g.fillStyle = G; g.fillRect(rx - 1.5, ry - 1.5, 3, 3); }
    if (fx && H.assist) this.gates(game, cam);

    if (adv) this.flight(game, W2, H2, S, !T);
    // flight data
    const alt = Math.max(0, H.agl), kt = Math.round(H.speed * KT), fpm = Math.round(H.vel.y * FT * 60 / 50) * 50, bx = 18, by = T ? 26 + 128 * S : game.cockpit ? 198 * S : h - (fx ? 179 : 158) * S;
    this.panel(bx, by, 236 * S, (fx ? 161 : 140) * S); const row = (i, a, b, col = W) => { this.text(a, bx + 12 * S, by + (18 + i * 21) * S, 'rgba(238,244,241,.66)', 11 * S); this.text(b, bx + 108 * S, by + (18 + i * 21) * S, col, 14 * S, 'left', 700); };
    row(0, 'AIRSPEED', kt + ' kt', (fx ? H.stall > .2 || !H.onGround && H.speed < 50 : H.speed > 78) ? R : W); row(1, 'HEIGHT AGL', Math.round(alt * FT) + ' ft', alt < 12 && H.vel.y < -4 ? R : W); row(2, 'CLIMB', (fpm > 0 ? '+' : '') + fpm + ' fpm', H.vel.y < -6 && H.agl < 60 ? R : W);
    if (fx) { row(3, 'THROTTLE', Math.round(H.coll * 100) + ' %' + (H.brake > .5 && H.onGround ? '  BRAKE' : ''), H.coll > 1 ? A : W); row(6, 'GEAR / FLAPS', (H.gearPos > .99 ? 'DOWN' : H.gearPos < .01 ? 'UP' : 'MOVING') + ' / ' + (H.flapPos < .02 ? 'UP' : Math.round(H.flapPos * 100) + ' %'), H.gearPos > .01 && H.gearPos < .99 ? A : W); } else row(3, 'ROTOR', Math.round(H.rpm * 100) + ' %', H.rpm < .9 ? A : W); row(4, 'ALTITUDE', Math.round(H.pos.y * FT) + ' ft'); row(5, 'HOME ' + near.pad.name, (near.dist / 1000).toFixed(1) + ' km', G);
    // weapons and health
    const ex = w - 18 - 226 * S, ey = T || game.cockpit ? 40 + 26 * S : h - (fx ? 84 : 112) * S; this.panel(ex, ey, 226 * S, (fx ? 66 : 94) * S); const hp = H.hp / H.t.hp; this.text('AIRFRAME', ex + 12 * S, ey + 16 * S, 'rgba(238,244,241,.66)', 11 * S); this.bar(ex + 84 * S, ey + 12 * S, 130 * S, 8 * S, hp, hp > .5 ? G : hp > .25 ? A : R);
    this.text(T ? 'GUN' : adv ? 'GUN  F / LMB' : 'GUN  LMB', ex + 12 * S, ey + 42 * S, 'rgba(238,244,241,.66)', 11 * S); this.text(String(H.ammo), ex + 214 * S, ey + 42 * S, H.ammo < 100 ? R : W, 19 * S, 'right', 700);
    if (!fx) this.text(T ? 'MISSILE' : 'MISSILE  RMB', ex + 12 * S, ey + 70 * S, 'rgba(238,244,241,.66)', 11 * S); for (let i = 0; i < H.t.msl; i++) { g.fillStyle = i < H.msl ? W : 'rgba(255,255,255,.18)'; g.fillRect(ex + (210 - i * 11) * S, ey + 62 * S, 6 * S, 16 * S); }
    // score
    this.text(String(game.score).padStart(6, '0'), w - 20, 28, W, 25 * S, 'right', 700); this.text(`THREAT ${game.level}    KILLS ${game.kills}    LIVES ${game.lives}`, w - 20, 52, 'rgba(238,244,241,.8)', 12 * S, 'right');
    this.map(game, 18, 18, (T ? 60 : 84) * S);
    // messages
    const now = performance.now(); this.msgs = this.msgs.filter(m => m.e > now); this.msgs.forEach((m, i) => { g.globalAlpha = clamp((m.e - now) / 500, 0, 1); this.text(m.t, W2, h * (T && game.school ? .42 : .24) + i * 26, m.col, 18 * S, 'center', 700); g.globalAlpha = 1; });
    const warn = []; if (H.vrs > .35) warn.push('VORTEX RING STATE: CYCLIC FORWARD, LOWER COLLECTIVE'); if (H.guard) warn.push('TERRAIN: CLIMBING'); if (fx) { if (H.stall > .2) warn.push('STALL: LOWER THE NOSE'); if (!H.onGround && H.agl < 40 && H.gearPos < .9 && H.speed < 70 && H.vel.y < -1) warn.push('GEAR UP'); if (H.gearDown && H.speed > 90 && !H.onGround && adv) warn.push('GEAR IS DOWN'); } else if (H.rpm < .88 && !H.onGround) warn.push('LOW ROTOR RPM'); if (!fx && H.vel.y < -9 && H.agl < 70) warn.push('SINK RATE'); if (hp < .25) warn.push('CRITICAL DAMAGE: LAND TO REPAIR'); if (game.drones.some(d => d.kind === 'kamikaze' && d.alert && d.pos.distanceTo(H.pos) < 420)) warn.push('KAMIKAZE INBOUND');
    if (now % 700 < 480) warn.forEach((t, i) => this.text(t, W2, h * .70 + i * 22, R, 15 * S, 'center', 700));
    if (game.school) { const s = game.school, bw = Math.min(520, T ? w * .56 : w - 40), y = T ? 56 : h - 104; this.panel(W2 - bw / 2, y, bw, 78); this.text(`FLIGHT SCHOOL  ${s.i + 1}/${s.steps.length}   ${s.steps[s.i].name}`, W2, y + 17, A, 12, 'center', 700); s.steps[s.i].text.forEach((t, i) => this.text(t, W2, y + 38 + i * 19, W, T ? 11 : 13, 'center')); if (s.prog > 0) this.bar(W2 - bw / 2, y + 75, bw, 3, s.prog, G); }
  }
  // The Mustang's K-14 sight: a dot in a ring of diamonds that closes as the target gets nearer.
  k14(game, x, y, S) {
    const g = this.g, H = game.heli, t = game.lock, D = t ? t.pos.distanceTo(H.pos) : 350, r = clamp(5200 / D, 13, 46) * S, on = game.lockT >= 1, col = game.hitFlash > 0 || on ? R : A;
    for (const [c, w] of [['rgba(4,10,12,.5)', 3], [col, 0]]) { g.fillStyle = c; for (let i = 0; i < 6; i++) { const a = i * Math.PI / 3, q = 4.2 * S + w * .4, px = x + Math.sin(a) * r, py = y - Math.cos(a) * r; g.beginPath(); g.moveTo(px, py - q); g.lineTo(px + q * .7, py); g.lineTo(px, py + q); g.lineTo(px - q * .7, py); g.fill(); } g.beginPath(); g.arc(x, y, 2.2 + w * .5, 0, 7); g.fill(); }
  }
  // Gates hanging on the approach path to the runway.
  gates(game, cam) {
    const g = this.g, a = game.heli.assist, u = a.yaw === a.b.yaw ? 1 : -1, V3 = v.clone();
    for (let d = 300; d < 3600; d += 330) {
      if (d > a.togo - 60) break; const x = u * (-RUNWAY.half + 130 - d), y = d * .062 + 4, p = [[-22, -9], [22, -9], [22, 11], [-22, 11]].map(([s, q]) => { game.bases.world(a.b, x, RUNWAY.z + s, V3); V3.y += y + q; return this.project(V3, cam); });
      if (p.some(q => q.behind)) continue; g.beginPath(); p.forEach((q, i) => i ? g.lineTo(q.x, q.y) : g.moveTo(q.x, q.y)); g.closePath(); g.strokeStyle = 'rgba(4,10,12,.4)'; g.lineWidth = 3.5; g.stroke(); g.strokeStyle = 'rgba(141,255,176,.85)'; g.lineWidth = 1.6; g.stroke();
    }
  }
  flight(game, X, Y, S, panel) {                                        // attitude ladder and control positions
    const g = this.g, H = game.heli, pitch = Math.asin(clamp(H.fwd.y, -1, 1)), right = v.set(1, 0, 0).applyQuaternion(H.q), roll = Math.atan2(-right.y, H.up.y), k = 330 * S;
    if (!game.inside) {                                                 // the cockpit has its own attitude display
    g.save(); g.translate(X, Y); g.beginPath(); g.rect(-200 * S, -150 * S, 400 * S, 300 * S); g.clip(); g.rotate(-roll);
    for (let a = -40; a <= 40; a += 10) { const y = (pitch - a * Math.PI / 180) * k, l = a ? 34 * S : 130 * S; this.line(-l - 40 * S, y, -40 * S, y, a ? 'rgba(141,255,176,.6)' : G, a ? 1.2 : 2); this.line(40 * S, y, l + 40 * S, y, a ? 'rgba(141,255,176,.6)' : G, a ? 1.2 : 2); if (a) this.text(String(a), l + 52 * S, y, G, 10, 'center'); }
    g.restore(); }
    if (!panel) { if (!H.engine) this.text('ENGINE OFF: TAP ENGINE', X, Y - 74 * S, A, 16 * S, 'center', 700); return; }
    // hover vector: where the helicopter is drifting, seen from above
    const i = game.input, cx = X + 250 * S, cy = this.h - 178 - 62 * S, r = 34 * S, sy = Math.sin(H.yaw), cyw = Math.cos(H.yaw), vf = -H.vel.x * sy - H.vel.z * cyw, vs = H.vel.x * cyw - H.vel.z * sy;
    const px = H.fixed; this.panel(cx - 64 * S, cy - 50 * S, (px ? 110 : 210) * S, 112 * S); g.strokeStyle = 'rgba(238,244,241,.5)'; g.lineWidth = 1; g.strokeRect(cx - r, cy - r, r * 2, r * 2); this.line(cx - r, cy, cx + r, cy, 'rgba(238,244,241,.25)', 1); this.line(cx, cy - r, cx, cy + r, 'rgba(238,244,241,.25)', 1);
    g.fillStyle = A; g.beginPath(); g.arc(cx + i.stick.x * r, cy - i.stick.y * r, 5 * S, 0, 7); g.fill(); this.text(px ? 'STICK' : 'CYCLIC', cx, cy + r + 13 * S, 'rgba(238,244,241,.66)', 10 * S, 'center');
    g.fillStyle = 'rgba(255,255,255,.16)'; g.fillRect(cx - 54 * S, cy - r, 9 * S, r * 2); g.fillStyle = H.coll > .9 ? R : G; g.fillRect(cx - 54 * S, cy + r - r * 2 * H.coll, 9 * S, r * 2 * H.coll); if (!px) this.line(cx - 58 * S, cy + r - r * 2 * (1 / H.t.power), cx - 41 * S, cy + r - r * 2 * (1 / H.t.power), A, 1.5); this.text(px ? 'THR' : 'COL', cx - 50 * S, cy + r + 13 * S, 'rgba(238,244,241,.66)', 10 * S, 'center');
    if (!px) { const hx = cx + 90 * S, m = clamp(Math.hypot(vf, vs), 0, 12), an = Math.atan2(vs, vf); g.strokeStyle = 'rgba(238,244,241,.4)'; for (const q of [1, .5]) { g.beginPath(); g.arc(hx, cy, r * q, 0, 7); g.stroke(); } this.line(hx, cy, hx + Math.sin(an) * m / 12 * r, cy - Math.cos(an) * m / 12 * r, m < 1.5 ? G : A, 3); this.text('DRIFT', hx, cy + r + 13 * S, 'rgba(238,244,241,.66)', 10 * S, 'center'); }
    g.fillStyle = A; g.fillRect(cx + i.ped * r - 4, cy + r - 3, 8, 5); if (!H.engine) this.text('ENGINE OFF: PRESS I', X, Y - 74 * S, A, 16 * S, 'center', 700);
  }
  map(game, x, y, r) {
    const g = this.g, H = game.heli, cx = x + r, cy = y + r, R0 = 3400; g.save(); g.beginPath(); g.arc(cx, cy, r, 0, 7); g.clip(); g.fillStyle = 'rgba(8,16,20,.6)'; g.fillRect(x, y, r * 2, r * 2);
    g.translate(cx, cy); g.rotate(H.yaw); const k = r / R0, W8 = 16384 * k; g.globalAlpha = .72; const ox = -(((H.pos.x % 16384) + 16384) % 16384) * k, oz = -(((H.pos.z % 16384) + 16384) % 16384) * k; for (const a of [-1, 0, 1]) for (const b of [-1, 0, 1]) g.drawImage(game.mapImg, ox + a * W8, oz + b * W8, W8, W8); g.globalAlpha = 1;
    const dot = (p, col, s) => { let dx = wrapDelta(p.x - H.pos.x), dz = wrapDelta(p.z - H.pos.z); const q = Math.hypot(dx, dz); if (q > R0 * .93) { dx *= R0 * .93 / q; dz *= R0 * .93 / q; } g.fillStyle = col; g.beginPath(); g.arc(dx * k, dz * k, s, 0, 7); g.fill(); };
    for (const p of game.bases.pads) dot(p, G, 4); for (const s of game.sites) dot(s.pos, 'rgba(255,90,69,.5)', 8); for (const d of game.drones) dot(d.pos, R, 2.5); g.restore();
    g.fillStyle = W; g.beginPath(); g.moveTo(cx, cy - 8); g.lineTo(cx + 5, cy + 6); g.lineTo(cx, cy + 3); g.lineTo(cx - 5, cy + 6); g.fill(); g.strokeStyle = 'rgba(238,244,241,.5)'; g.lineWidth = 1.5; g.beginPath(); g.arc(cx, cy, r, 0, 7); g.stroke();
  }
}
