// Heads-up display on a 2D canvas.
import * as THREE from 'three';
import { wrapDelta, clamp } from './shared.js';
import { RUNWAY } from './base.js';
const v = new THREE.Vector3(), KT = 1.94384, FT = 3.28084, G = '#8dffb0', A = '#ffc24b', R = '#ff5a45', W = '#eef4f1', B = '#9fdcff';

export class Hud {
  constructor(c) { this.c = c; this.g = c.getContext('2d'); this.msgs = []; this.resize(); }
  resize() { this.s = Math.min(devicePixelRatio || 1, 2); this.w = innerWidth; this.h = innerHeight; this.c.width = this.w * this.s; this.c.height = this.h * this.s;
    // Touch screens: one unit scales everything, and the notch and rounded corners stay free.
    this.u = clamp(Math.min(this.h / 390, this.w / 800), .74, 1.2); const root = document.documentElement; root.style.setProperty('--u', this.u.toFixed(3));
    const p = getComputedStyle(document.getElementById('touch')), px = k => parseFloat(p['padding' + k]) || 0; this.edge = { l: Math.max(10, px('Left')), r: Math.max(10, px('Right')) };
  }
  say(t, col = W, dur = 3) { if (!t) return; this.msgs = this.msgs.filter(m => m.t !== t); this.msgs.push({ t, col, e: performance.now() + dur * 1000 }); if (this.msgs.length > 4) this.msgs.shift(); }
  text(t, x, y, col = W, size = 13, al = 'left', bold = 600) { const g = this.g; g.font = `${bold} ${size}px "Bahnschrift","DIN Alternate","Segoe UI",sans-serif`; g.textAlign = al; g.textBaseline = 'middle'; g.lineWidth = 3; g.strokeStyle = 'rgba(4,10,12,.62)'; g.lineJoin = 'round'; g.strokeText(t, x, y); g.fillStyle = col; g.fillText(t, x, y); }
  line(x0, y0, x1, y1, col = G, w = 1.6) { const g = this.g; g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.strokeStyle = 'rgba(4,10,12,.5)'; g.lineWidth = w + 2; g.stroke(); g.strokeStyle = col; g.lineWidth = w; g.stroke(); }
  panel(x, y, w, h) { const g = this.g; g.fillStyle = 'rgba(8,16,20,.46)'; g.beginPath(); g.roundRect(x, y, w, h, 6); g.fill(); }
  bar(x, y, w, h, f, col) { const g = this.g; g.fillStyle = 'rgba(255,255,255,.16)'; g.fillRect(x, y, w, h); g.fillStyle = col; g.fillRect(x, y, w * clamp(f, 0, 1), h); }
  project(p, cam) { v.copy(p).project(cam); const behind = v.z > 1; return { x: (v.x * .5 + .5) * this.w, y: (-v.y * .5 + .5) * this.h, behind }; }

  draw(game) {
    const g = this.g, H = game.heli, fx = H.fixed, W2 = this.w / 2, H2 = this.h / 2, w = this.w, h = this.h, adv = game.byHand, cam = game.camera, T = game.input.touch, S = T ? clamp(Math.min(w / 1100, h / 560), .62, 1.1) : clamp(Math.min(w / 1280, h / 720), .72, 1.25);
    g.setTransform(this.s, 0, 0, this.s, 0, 0); g.clearRect(0, 0, w, h); if (!game.playing) return; const free = !game.armed, goal = game.goal(); this.goal = goal;
    const near = game.bases.nearest(H.pos), roomy = !T || h >= 600;
    if (roomy) {                                                        // compass; a small phone has the minimap and the arrows instead
    const hd = ((-H.yaw * 180 / Math.PI) % 360 + 360) % 360, cw = T ? Math.min(230 * S, w * .2) : 230 * S; this.panel(W2 - cw, 12, cw * 2, 34);
    g.save(); g.beginPath(); g.rect(W2 - cw, 12, cw * 2, 34); g.clip();
    for (let a = -60; a <= 60; a++) { const d = Math.round(hd) + a; if (d % 10) continue; const x = W2 + (d - hd) * cw / 55, m = (d % 360 + 360) % 360; this.line(x, 38, x, d % 30 ? 43 : 46, W, 1.2); if (!(d % 30)) this.text({ 0: 'N', 90: 'E', 180: 'S', 270: 'W' }[m] || String(m).padStart(3, '0'), x, 25, m % 90 ? W : A, 12, 'center'); }
    const mark = (p, col) => { let b = Math.atan2(p.x - H.pos.x, -(p.z - H.pos.z)) * 180 / Math.PI - hd; b = ((b + 540) % 360 + 360) % 360 - 180; const x = W2 + clamp(b * cw / 55, -cw + 6, cw - 6); g.fillStyle = col; g.beginPath(); g.moveTo(x - 5, 46); g.lineTo(x + 5, 46); g.lineTo(x, 39); g.fill(); };
    for (const s of game.sites) mark(s.pos, R); mark(near.pad, G); if (goal) mark(goal.pos, goal.col); g.restore(); this.line(W2, 46, W2, 54, A, 2); }

    // targets
    let seen = 0;
    for (const d of game.drones) {
      const D = d.pos.distanceTo(H.pos); if (D > (d.ground ? 2200 : 3500)) continue; const p = this.project(d.pos, cam), lock = game.lock === d, col = lock ? (game.lockT >= 1 ? R : A) : 'rgba(255,120,95,.85)';
      if (!p.behind && p.x > 0 && p.x < w && p.y > 0 && p.y < h) {
        seen++; const s = clamp(d.k.r * h / D * 1.1, 9, 120); g.strokeStyle = col; g.lineWidth = lock ? 2.4 : 1.4; g.beginPath(); for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { g.moveTo(p.x + a * s, p.y + b * s * .55); g.lineTo(p.x + a * s, p.y + b * s); g.lineTo(p.x + a * s * .55, p.y + b * s); } g.stroke();
        if (lock || !T && !d.building) this.text(`${d.k.name}  ${D < 1000 ? Math.round(D / 10) * 10 + ' m' : (D / 1000).toFixed(1) + ' km'}`, p.x, p.y - (T ? Math.max(s + 10, 34) : s + 10), col, 11, 'center'); if (lock && d.building || !d.building && (d.hp < d.k.hp || d.kind === 'carrier')) this.bar(p.x - 22, p.y + s + 5, 44, 3, d.hp / d.k.hp, col);
        if (lock && D < 1300) { const L = this.project(game.lead(d), cam); if (!L.behind) { g.strokeStyle = A; g.lineWidth = 2; g.beginPath(); g.arc(L.x, L.y, 7, 0, 7); g.stroke(); this.line(p.x, p.y, L.x, L.y, 'rgba(255,194,75,.35)', 1); } }
        if (lock && game.lockT >= 1) { g.strokeStyle = R; g.lineWidth = 2; g.save(); g.translate(p.x, p.y); g.rotate(performance.now() / 900); g.strokeRect(-s - 6, -s - 6, s * 2 + 12, s * 2 + 12); g.restore(); }
      } else if (d.alert && D < 1500) { let a = Math.atan2(p.y - H2, p.x - W2); if (p.behind) a += Math.PI; const x = W2 + Math.cos(a) * Math.min(w, h) * .36, y = H2 + Math.sin(a) * Math.min(w, h) * .36; g.save(); g.translate(x, y); g.rotate(a); g.fillStyle = d.kind === 'kamikaze' ? R : 'rgba(255,120,95,.8)'; g.beginPath(); g.moveTo(12, 0); g.lineTo(-6, -8); g.lineTo(-6, 8); g.fill(); g.restore(); }
    }
    if (T) this.guides(game, near, cam, seen); else {
    if (!goal) for (const s of game.sites) if (s.pos.distanceTo(H.pos) > 1100) { const p = this.project(s.pos, cam); if (!p.behind) { this.text('◆', p.x, p.y, R, 15, 'center'); this.text((s.pos.distanceTo(H.pos) / 1000).toFixed(1) + ' km', p.x, p.y + 15, R, 11, 'center'); } }
    { const p = this.project(v.set(near.pad.x, near.pad.y + 14, near.pad.z).addScaledVector(v.clone().set(near.pad.sin, 0, near.pad.cos), fx ? RUNWAY.z : 0).clone(), cam); if (!p.behind && near.dist > 60 && !(goal && Math.hypot(goal.pos.x - near.pad.x, goal.pos.z - near.pad.z) < 160)) { this.text((fx ? 'RUNWAY ' : 'Ⓗ ') + near.pad.name + (fx ? '  ' + String(near.pad.numbers[0]).padStart(2, '0') + ' / ' + String(near.pad.numbers[1]).padStart(2, '0') : ''), p.x, p.y, G, 12, 'center'); this.text((near.dist / 1000).toFixed(1) + ' km', p.x, p.y + 14, G, 10, 'center'); } } }

    if (goal) this.target(game, goal, cam, T, S);
    if (game.game === 'free') for (const o of [...game.outposts.list, ...game.outposts.woods.list]) { const D = Math.hypot(o.x - H.pos.x, o.z - H.pos.z); if (D > (o.slope ? 2500 : 6000) || o.slope && o === game.cargo.base && !game.cargo.on || goal && Math.hypot(goal.pos.x - o.x, goal.pos.z - o.z) < 5 || T && D > 1500) continue; const p = this.project(v.set(o.x, o.y + 12, o.z).clone(), cam); if (!p.behind) { this.text(o.name, p.x, p.y, B, 11, 'center'); this.text((D / 1000).toFixed(1) + ' km', p.x, p.y + 13, B, 10, 'center'); } }

    // reticle
    let rx = W2, ry = H2; if (!adv) {               // where the pilot points
      const p = this.project(game.aimDir(v).multiplyScalar(3000).add(game.inside || fx ? cam.position : game.eye).clone(), cam); rx = p.behind ? -99 : p.x; ry = p.y;
      if (fx) { g.strokeStyle = 'rgba(238,244,241,.75)'; g.lineWidth = 1.6; g.beginPath(); g.arc(rx, ry, 9, 0, 7); g.stroke(); }
    }
    if (adv || fx) { const p = this.project(v.copy(H.pos).addScaledVector(H.fwd, 900).clone(), cam); if (p.behind) rx = -99; else { rx = p.x; ry = p.y; } }
    if (free) { if (!game.inside) { g.strokeStyle = 'rgba(238,244,241,.7)'; g.lineWidth = 1.6; g.beginPath(); g.arc(rx, ry, 5, 0, 7); g.stroke(); } } else if (fx) this.k14(game, rx, ry, S); else {
    g.strokeStyle = 'rgba(4,10,12,.5)'; g.lineWidth = 4; g.beginPath(); g.arc(rx, ry, 17, 0, 7); g.stroke(); g.strokeStyle = game.hitFlash > 0 ? R : G; g.lineWidth = 1.7; g.beginPath(); g.arc(rx, ry, 17, 0, 7); g.stroke(); for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) this.line(rx + a * 13, ry + b * 13, rx + a * 24, ry + b * 24, G); g.fillStyle = G; g.fillRect(rx - 1.5, ry - 1.5, 3, 3); }
    if (fx && H.assist) this.gates(game, cam);

    if (adv) this.flight(game, W2, H2, S, !T);
    const hp = H.hp / H.t.hp; if (T) this.phone(game, near, hp); else {
    // flight data
    const alt = Math.max(0, H.agl), kt = Math.round(H.speed * KT), fpm = Math.round(H.vel.y * FT * 60 / 50) * 50, bx = 18, by = T ? 26 + 128 * S : game.cockpit ? 198 * S : h - (fx ? 179 : 158) * S;
    this.panel(bx, by, 236 * S, (fx ? 161 : 140) * S); const row = (i, a, b, col = W) => { this.text(a, bx + 12 * S, by + (18 + i * 21) * S, 'rgba(238,244,241,.66)', 11 * S); this.text(b, bx + 108 * S, by + (18 + i * 21) * S, col, 14 * S, 'left', 700); };
    row(0, 'AIRSPEED', kt + ' kt', (fx ? H.stall > .2 || !H.onGround && H.speed < 50 : H.speed > 78) ? R : W); row(1, 'HEIGHT AGL', Math.round(alt * FT) + ' ft', alt < 12 && H.vel.y < -4 ? R : W); row(2, 'CLIMB', (fpm > 0 ? '+' : '') + fpm + ' fpm', H.vel.y < -6 && H.agl < 60 ? R : W);
    if (fx) { row(3, 'THROTTLE', Math.round(H.coll * 100) + ' %' + (H.brake > .5 && H.onGround ? '  BRAKE' : ''), H.coll > 1 ? A : W); row(6, 'GEAR / FLAPS', (H.gearPos > .99 ? 'DOWN' : H.gearPos < .01 ? 'UP' : 'MOVING') + ' / ' + (H.flapPos < .02 ? 'UP' : Math.round(H.flapPos * 100) + ' %'), H.gearPos > .01 && H.gearPos < .99 ? A : W); } else row(3, 'ROTOR', Math.round(H.rpm * 100) + ' %', H.rpm < .9 ? A : W); row(4, 'ALTITUDE', Math.round(H.pos.y * FT) + ' ft'); row(5, 'HOME ' + near.pad.name, (near.dist / 1000).toFixed(1) + ' km', G);
    // weapons and health
    const ex = w - 18 - 226 * S, ey = T || game.cockpit ? 40 + 26 * S : h - (free ? 50 : fx ? 84 : 112) * S; this.panel(ex, ey, 226 * S, (free ? 32 : fx ? 66 : 94) * S); this.text('AIRFRAME', ex + 12 * S, ey + 16 * S, 'rgba(238,244,241,.66)', 11 * S); this.bar(ex + 84 * S, ey + 12 * S, 130 * S, 8 * S, hp, hp > .5 ? G : hp > .25 ? A : R);
    if (!free) { this.text(T ? 'GUN' : 'GUN  SPACE', ex + 12 * S, ey + 42 * S, 'rgba(238,244,241,.66)', 11 * S); this.text(String(H.ammo), ex + 214 * S, ey + 42 * S, H.ammo < 100 ? R : W, 19 * S, 'right', 700);
    if (!fx) this.text(T ? 'MISSILE' : 'MISSILE  SHIFT', ex + 12 * S, ey + 70 * S, 'rgba(238,244,241,.66)', 11 * S); for (let i = 0; i < H.t.msl; i++) { g.fillStyle = i < H.msl ? W : 'rgba(255,255,255,.18)'; g.fillRect(ex + (210 - i * 11) * S, ey + 62 * S, 6 * S, 16 * S); } }
    // score
    if (free) { const C = game.cargo; if (C.count) this.text(`${C.count} DELIVERED   ${C.kg.toLocaleString('en-US')} kg`, w - 20, 28, W, 16 * S, 'right', 700); } else this.text(String(game.score).padStart(6, '0'), w - 20, 28, W, 25 * S, 'right', 700); if (!free) this.text((game.endless ? `THREAT ${game.level}    ` : '') + (game.free ? `DESTROYED ${game.kills}` : `KILLS ${game.kills}    LIVES ${game.lives}`), w - 20, 52, 'rgba(238,244,241,.8)', 12 * S, 'right');
    this.map(game, 18, 18, (T ? 60 : 84) * S);
    }
    // messages
    const now = performance.now(); this.msgs = this.msgs.filter(m => m.e > now); const top = T ? this.lesson(game, this.task(goal, T, S, roomy ? 62 : 8)) + 16 * this.u : (this.task(goal, T, S, 62), h * .24), ms = T ? this.msgs.slice(-2) : this.msgs, fs = T ? Math.max(12, 15 * this.u) : 18 * S;
    ms.forEach((m, i) => { g.globalAlpha = clamp((m.e - now) / 500, 0, 1); this.text(m.t, W2, top + i * (T ? fs * 1.4 : 26), m.col, fs, 'center', 700); g.globalAlpha = 1; });
    const warn = []; if (H.vrs > .35) warn.push('VORTEX RING STATE: CYCLIC FORWARD, LOWER COLLECTIVE'); if (H.guard) warn.push('TERRAIN: CLIMBING'); if (fx) { if (H.stall > .2) warn.push('STALL: LOWER THE NOSE'); if (!H.onGround && H.agl < 40 && H.gearPos < .9 && H.speed < 70 && H.vel.y < -1) warn.push('GEAR UP'); if (H.gearDown && H.speed > 90 && !H.onGround && adv) warn.push('GEAR IS DOWN'); } else if (H.rpm < .88 && !H.onGround) warn.push('LOW ROTOR RPM'); if (!fx && H.vel.y < -9 && H.agl < 70) warn.push('SINK RATE'); if (hp < .25) warn.push('CRITICAL DAMAGE: LAND TO REPAIR'); if (game.drones.some(d => d.kind === 'kamikaze' && d.alert && d.pos.distanceTo(H.pos) < 420)) warn.push('KAMIKAZE INBOUND');
    if (now % 700 < 480) (T ? warn.slice(0, 1) : warn).forEach((t, i) => this.text(t, W2, h * .70 + i * 22, R, T ? Math.max(12, 14 * this.u) : 15 * S, 'center', 700));
    if (game.school && !T) { const s = game.school, bw = Math.min(520, w - 40), y = h - 104; this.panel(W2 - bw / 2, y, bw, 78); this.text(`FLIGHT SCHOOL  ${s.i + 1}/${s.steps.length}   ${s.steps[s.i].name}`, W2, y + 17, A, 12, 'center', 700); s.steps[s.i].text.forEach((t, i) => this.text(t, W2, y + 38 + i * 19, W, 13, 'center')); if (s.prog > 0) this.bar(W2 - bw / 2, y + 75, bw, 3, s.prog, G); }
  }
  // The task in words, under the compass. Returns its lower edge.
  task(o, T, S, y) {
    if (!o) return y; const g = this.g, W2 = this.w / 2, a = T ? Math.max(12, 14 * this.u) : 15 * S, b = T ? Math.max(11, 12 * this.u) : 12.5 * S, title = (o.step ? o.step + '   ' : '') + o.title, more = [o.low, o.text].filter(Boolean)[0] || '', max = T ? 2 * Math.min(W2 - this.edge.l - 190 * this.u, W2 - this.edge.r - (this.tools || 140) - 8) : this.w * .5;
    g.font = `700 ${a}px "Bahnschrift","DIN Alternate","Segoe UI",sans-serif`; const f = Math.min(1, max / (g.measureText(title).width + 24)), w1 = g.measureText(title).width * f; g.font = `600 ${b}px "Bahnschrift","DIN Alternate","Segoe UI",sans-serif`; const f2 = Math.min(1, max / (g.measureText(more).width + 24)), bw = Math.max(w1, g.measureText(more).width * f2) + 28, bh = a * 1.5 + (more ? b * 1.5 : 0) + 4;
    this.panel(W2 - bw / 2, y, bw, bh); this.text(title, W2, y + 3 + a * .8, o.col, a * f, 'center', 700); if (more) this.text(more, W2, y + 3 + a * 1.5 + b * .65, W, b * f2, 'center'); return y + bh;
  }
  // Where the task is: a diamond in the world, or an arrow at the edge of the view; and where a parcel would land.
  target(game, o, cam, T, S) {
    const g = this.g, H = game.heli, D = o.pos.distanceTo(H.pos), W2 = this.w / 2, H2 = this.h / 2, p = this.project(o.pos.clone(), cam);
    if (o.ring) { const pts = []; for (let i = 0; i <= 24; i++) { const a = i / 24 * 6.283, q = this.project(v.set(o.ring.x + Math.cos(a) * (o.size || 14), o.ring.y + (o.size ? .2 : 1), o.ring.z + Math.sin(a) * (o.size || 14)).clone(), cam); if (q.behind) break; pts.push(q); } if (pts.length > 24) for (const [c, w] of [['rgba(4,10,12,.5)', 5], [Math.hypot(o.ring.x - o.pos.x, o.ring.z - o.pos.z) < (o.size ? 10 : 40) ? G : A, 2.4]]) { g.strokeStyle = c; g.lineWidth = w; g.beginPath(); pts.forEach((q, i) => i ? g.lineTo(q.x, q.y) : g.moveTo(q.x, q.y)); g.stroke(); } }
    if (T || D < Math.max(o.far || 0, 30)) return; const s = D < 1000 ? Math.round(D / 10) * 10 + ' m' : (D / 1000).toFixed(1) + ' km';
    if (!p.behind && p.x > 20 && p.x < this.w - 20 && p.y > 0 && p.y < this.h) { this.text('◆', p.x, p.y, o.col, 18, 'center'); this.text(s, p.x, p.y + 17, o.col, 12, 'center'); return; }
    let a = Math.atan2(p.y - H2, p.x - W2); if (p.behind) a += Math.PI; const k = Math.min(this.w, this.h) * .4, x = W2 + Math.cos(a) * k, y = H2 + Math.sin(a) * k; g.save(); g.translate(x, y); g.rotate(a); g.fillStyle = o.col; g.beginPath(); g.moveTo(14, 0); g.lineTo(-6, -9); g.lineTo(-6, 9); g.fill(); g.restore(); this.text(s, x - Math.cos(a) * 30, y - Math.sin(a) * 18, o.col, 12, 'center');
  }
  // ---- touch screens
  // Top left: map, speed, height, health and lives. Anything else shows only while it matters.
  phone(game, near, hp) {
    const g = this.g, H = game.heli, u = this.u, r = 40 * u, x = this.edge.l, tx = x + r * 2 + 12 * u, big = 18 * u, y = 8, alt = Math.round(Math.max(0, H.agl) * FT), kt = Math.round((H.speed || 0) * KT);
    this.map(game, x, y, r);
    const put = (t, unit, yy, col) => { this.text(t, tx, yy, col, big, 'left', 700); const q = g.measureText(t).width; this.text(unit, tx + q + 4, yy + 2 * u, 'rgba(238,244,241,.75)', Math.max(10, 11 * u)); };
    put(String(kt), 'kt', y + 12 * u, (H.fixed ? H.stall > .2 || !H.onGround && H.speed < 50 : H.speed > 78) ? R : W); put(String(alt), 'ft', y + 34 * u, H.vel.y < -6 && H.agl < 60 ? R : W);
    this.bar(tx, y + 50 * u, 76 * u, 6 * u, hp, hp > .5 ? G : hp > .25 ? A : R);
    if (!game.free) for (let i = 0; i < 3; i++) { g.fillStyle = i < game.lives ? W : 'rgba(255,255,255,.2)'; g.beginPath(); g.arc(tx + 4 * u + i * 13 * u, y + 66 * u, 3.6 * u, 0, 7); g.fill(); }
    const note = !H.fixed && H.rpm < .97 ? 'ROTOR ' + Math.round(H.rpm * 100) + '%' : H.fixed && !H.onGround && H.gearPos > .01 ? 'GEAR' : ''; if (note) this.text(note, tx + 44 * u, y + 66 * u, A, Math.max(10, 11 * u));
    if (game.armed) this.text(String(game.score).padStart(6, '0'), this.w - this.edge.r, y + Math.max(38, 42 * u) + 7 + 8 * u, W, Math.max(13, 16 * u), 'right', 700);
  }
  // Which way to the swarm, and to a base when one is needed: a marker in view, otherwise an arrow.
  guides(game, near, cam, seen) {
    const g = this.g, H = game.heli, u = this.u, w = this.w, h = this.h, fs = Math.max(11, 12 * u), W2 = w / 2, H2 = h / 2, km = d => (d / 1000).toFixed(1) + ' km';
    const show = (p, col, name, D, marker) => {
      const q = this.project(p, cam), into = !q.behind && q.x > 30 && q.x < w - 30 && q.y > 0 && q.y < h;
      if (into) { if (marker) { this.text(name, q.x, q.y, col, fs + 1, 'center'); this.text(km(D), q.x, q.y + fs + 2, col, fs, 'center'); } return; }
      let a = Math.atan2(q.y - H2, q.x - W2); if (q.behind) a += Math.PI; const k = h * .33, x = W2 + Math.cos(a) * k * 1.25, y = H2 + Math.sin(a) * k;
      g.save(); g.translate(x, y); g.rotate(a); g.fillStyle = col; g.beginPath(); g.moveTo(11, 0); g.lineTo(-5, -7); g.lineTo(-5, 7); g.fill(); g.restore(); this.text(km(D), x - Math.cos(a) * 26, y - Math.sin(a) * 16, col, fs, 'center');
    };
    let s = null, D = 1e9; for (const o of game.sites) { const d = o.pos.distanceTo(H.pos); if (d < D) { D = d; s = o; } }
    if (this.goal) { const o = this.goal, d = o.pos.distanceTo(H.pos); if (d > Math.max(60, o.far || 0)) show(o.pos, o.col, '◆', d, true); } else if (s && !seen && D > 700) show(s.pos, R, '◆', D, D > 3200);
    const hurt = H.hp < H.t.hp * .45 || game.armed && H.ammo < H.t.gun * .1, home = hurt || H.assist || game.school?.steps[game.school.i].home; if (near.dist > 60 && (home || near.dist < 1200 && !H.onGround)) {
      const p = v.set(near.pad.x, near.pad.y + 14, near.pad.z); if (H.fixed) { p.x += near.pad.sin * RUNWAY.z; p.z += near.pad.cos * RUNWAY.z; }
      const q = p.clone(), e = this.project(q, cam); if (home || !e.behind) { if (home || e.x > 0 && e.x < w) show(q, G, (H.fixed ? 'RUNWAY ' : 'Ⓗ ') + near.pad.name, near.dist, true); }
    }
  }
  // Flight school in the space between the corner groups. The text folds away and comes back now and then. Returns its lower edge.
  lesson(game, y) {
    const s = game.school; if (!s) return y; const g = this.g, u = this.u, W2 = this.w / 2, fs = Math.max(11.5, 13 * u), max = Math.min(560, 2 * Math.min(W2 - this.edge.l - 190 * u, W2 - this.edge.r - (this.tools || 140) - 12)), now = performance.now();
    if (this.step !== s.i || this.course !== s) { this.step = s.i; this.course = s; this.stepT = now; }
    const st = s.steps[s.i], open = (now - this.stepT) % 32000 < 16000, lines = []; g.font = `600 ${fs}px "Bahnschrift","DIN Alternate","Segoe UI",sans-serif`;
    if (open) { let l = ''; for (const q of st.text.join(' ').split(' ')) { const t = l ? l + ' ' + q : q; if (g.measureText(t).width > max - 20 && l) { lines.push(l); l = q; } else l = t; } lines.push(l); }
    const title = `${s.i + 1}/${s.steps.length}  ${st.name}`, bw = open ? Math.max(...lines.map(t => g.measureText(t).width), 120) + 20 : g.measureText(title).width + 28, bh = 20 + lines.length * fs * 1.3 + (open ? 5 : 2);
    this.panel(W2 - bw / 2, y, bw, bh); this.text(title, W2, y + 11, A, fs, 'center', 700); lines.forEach((t, i) => this.text(t, W2, y + 20 + (i + .6) * fs * 1.3, W, fs, 'center')); if (s.prog > 0) this.bar(W2 - bw / 2, y + bh - 3, bw, 3, s.prog, G); return y + bh;
  }
  // The Mustang's K-14 sight: a dot in a ring of diamonds that closes as the target gets nearer.
  k14(game, x, y, S) {
    if (game.heli.t.strike) { this.pipper(game, x, y, S); return; } const g = this.g, H = game.heli, t = game.lock, D = t ? t.pos.distanceTo(H.pos) : 350, r = clamp(5200 / D, 13, 46) * S, on = game.lockT >= 1, col = game.hitFlash > 0 || on ? R : A;
    for (const [c, w] of [['rgba(4,10,12,.5)', 3], [col, 0]]) { g.fillStyle = c; for (let i = 0; i < 6; i++) { const a = i * Math.PI / 3, q = 4.2 * S + w * .4, px = x + Math.sin(a) * r, py = y - Math.cos(a) * r; g.beginPath(); g.moveTo(px, py - q); g.lineTo(px + q * .7, py); g.lineTo(px, py + q); g.lineTo(px - q * .7, py); g.fill(); } g.beginPath(); g.arc(x, y, 2.2 + w * .5, 0, 7); g.fill(); }
  }
  // The A-10's gun cross: a ring that unwinds with the range to the target, and a dot where the shells go.
  pipper(game, x, y, S) {
    const g = this.g, H = game.heli, t = game.lock, D = t ? t.pos.distanceTo(H.pos) : 4000, on = game.lockT >= 1, col = game.hitFlash > 0 || on ? R : G, r = 24 * S;
    for (const [c, w] of [['rgba(4,10,12,.5)', 4], [col, 1.8]]) { g.strokeStyle = c; g.lineWidth = w; g.beginPath(); g.arc(x, y, r, 0, 7); g.stroke(); g.lineWidth = w * 2.2; g.beginPath(); g.arc(x, y, r - 4 * S, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * clamp(D / 3600, 0, 1)); g.stroke(); for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2, s = Math.sin(a), k = -Math.cos(a); this.line(x + s * r, y + k * r, x + s * (r + 8 * S), y + k * (r + 8 * S), c, w); } g.fillStyle = c; g.beginPath(); g.arc(x, y, 1.6 + w * .5, 0, 7); g.fill(); }
    if (t && D < 3600) this.text((D / 1000).toFixed(1) + ' km', x, y + r + 16 * S, col, 11 * S, 'center');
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
    for (let a = -40; a <= 40; a += 10) { if (!panel && a && this.h < 600) continue; const y = (pitch - a * Math.PI / 180) * k, l = a ? 34 * S : 130 * S; this.line(-l - 40 * S, y, -40 * S, y, a ? 'rgba(141,255,176,.6)' : G, a ? 1.2 : 2); this.line(40 * S, y, l + 40 * S, y, a ? 'rgba(141,255,176,.6)' : G, a ? 1.2 : 2); if (a) this.text(String(a), l + 52 * S, y, G, 10, 'center'); }
    g.restore(); }
    if (!panel) return;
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
    for (const p of game.bases.pads) dot(p, G, 4); if (game.game === 'free') { for (const o of game.outposts.list) dot(o, B, 3.5); for (const o of game.outposts.woods.list) dot(o, '#c99a5b', 3); } if (this.goal) { if (this.goal.area) { g.strokeStyle = 'rgba(255,90,69,.8)'; g.lineWidth = 1.5; g.beginPath(); g.arc(wrapDelta(this.goal.pos.x - H.pos.x) * k, wrapDelta(this.goal.pos.z - H.pos.z) * k, this.goal.area * k, 0, 7); g.stroke(); } dot(this.goal.pos, this.goal.col, 5); } for (const s of game.sites) dot(s.pos, 'rgba(255,90,69,.5)', 8); for (const d of game.drones) dot(d.pos, R, 2.5); g.restore();
    g.fillStyle = W; g.beginPath(); g.moveTo(cx, cy - 8); g.lineTo(cx + 5, cy + 6); g.lineTo(cx, cy + 3); g.lineTo(cx - 5, cy + 6); g.fill(); g.strokeStyle = 'rgba(238,244,241,.5)'; g.lineWidth = 1.5; g.beginPath(); g.arc(cx, cy, r, 0, 7); g.stroke();
  }
}
