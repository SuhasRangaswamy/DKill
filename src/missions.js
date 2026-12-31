// The campaign: a list of missions, each a chain of tasks. A task is done when its test passes; the next one then starts.
import * as THREE from 'three';
import { WATER, clamp } from './shared.js';
import { Tank, convoyRoad, flat } from './tanks.js';
import { RUNWAY } from './base.js';

// go: fly to the area. kill: destroy everything there. stop: destroy a convoy before it reaches a base. home: land at any base.
const HOME = { do: 'home' };
export const MISSIONS = [
  { name: 'First Contact', brief: 'Scout drones are watching the valley. Fly out and shoot them down.', tasks: [{ do: 'go', at: [1500, 2100], foes: { scout: 3 } }, { do: 'kill' }, HOME] },
  { name: 'Steel in the Grass', brief: 'Robot tanks have dug in on open ground. Destroy them from the air.', tasks: [{ do: 'go', ground: true, at: [1700, 2600], foes: { tank: 3 } }, { do: 'kill' }, HOME] },
  { name: 'Silent Wings', brief: 'Fast flying wings are hunting over the mountains. Clear the sky.', tasks: [{ do: 'go', at: [2000, 2900], foes: { wing: 2, scout: 2 } }, { do: 'kill' }, HOME] },
  { name: 'The Convoy', brief: 'An armoured column is driving to one of our bases. Stop it on the road.', tasks: [{ do: 'stop', foes: ['tank', 'flak', 'tank', 'tank', 'flak'] }, HOME] },
  { name: 'Two Fronts', brief: 'Clear a drone swarm first, then the tanks that came in behind it.', tasks: [{ do: 'go', at: [1600, 2400], foes: { hunter: 2, scout: 2, kamikaze: 1 } }, { do: 'kill' }, { do: 'go', ground: true, at: [2200, 3300], foes: { tank: 3, flak: 1, hunter: 1 } }, { do: 'kill' }, HOME] },
  { name: 'Iron Ring', brief: 'Flak tanks guard a strongpoint. Go in low and use the ridges as cover.', tasks: [{ do: 'go', ground: true, at: [2300, 3500], foes: { flak: 3, tank: 3, hunter: 2, wing: 1 } }, { do: 'kill' }, HOME] },
  { name: 'Mothership', brief: 'The carrier drone is here, with an escort in the air and on the ground.', tasks: [{ do: 'go', ground: true, at: [2400, 3500], foes: { carrier: 1, wing: 2, scout: 2, flak: 2 } }, { do: 'kill' }, HOME] },
  { name: 'Endless Swarms', brief: 'No end, only a score. Every swarm you clear brings a harder one.', endless: true },
];
const seeded = s => () => { s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
const R = '#ff5a45', G = '#8dffb0', A = '#ffc24b', AREA = 650;

// Somewhere the right distance from the last place, away from bases, and flat and open when tanks need it.
export function openGround(game, from, [lo, hi], ground, rnd, away = []) {
  const T = game.terrain, p = new THREE.Vector3(); let best = null, bs = 1e9;
  for (let k = 0; k < 700; k++) {
    const a = rnd() * 6.283, d = lo + rnd() * (hi - lo), x = from.x + Math.cos(a) * d, z = from.z + Math.sin(a) * d, h = T.height(x, z); if (h > (ground ? 620 : 900) || game.bases.nearest({ x, z }).dist < 1100 || game.sea.near(x, z, 250) || away.some(o => Math.hypot(o.x - x, o.z - z) < 1200) || ground && h < WATER + 4) continue;
    let s = 0; if (ground) for (let i = 0; i < 9; i++) { const u = x + (i % 3 - 1) * 60, v = z + (Math.floor(i / 3) - 1) * 60; s += Math.max(0, flat(T, u, v) - .08) * 6 + T.attrAt(u, v, 2) / 255 + (T.height(u, v) < WATER + 3 ? 2 : 0); }
    if (s < bs) { bs = s; best = p.set(x, Math.max(h, WATER), z).clone(); } if (bs < .15) break;
  }
  return best || p.set(from.x + lo, 200, from.z);
}

export class Campaign {
  constructor(game, i) { this.g = game; this.i = i; this.m = MISSIONS[i]; this.rnd = seeded(977 * (i + 3)); this.n = -1; this.from = game.heli.pos.clone(); this.next(); }
  spot(range, ground) { return openGround(this.g, this.from, range, ground, this.rnd); }
  place(kind, site, i) {
    const g = this.g, T = g.terrain, c = site.pos, r = this.rnd, v = new THREE.Vector3();
    if (kind !== 'tank' && kind !== 'flak') { v.set(c.x + (r() - .5) * 200, 0, c.z + (r() - .5) * 200); v.y = T.surface(v.x, v.z) + (kind === 'carrier' ? 170 : 75 + r() * 45); return g.spawn(kind, v, site); }
    let best = null, bs = 1e9; for (let k = 0; k < 60; k++) { const a = r() * 6.283, d = 20 + r() * 150, x = c.x + Math.cos(a) * d, z = c.z + Math.sin(a) * d, s = flat(T, x, z) * 4 + T.attrAt(x, z, 2) / 90 + (T.height(x, z) < WATER + 2 ? 9 : 0) + site.drones.filter(o => o.ground && Math.hypot(o.pos.x - x, o.pos.z - z) < 28).length * 3; if (s < bs) { bs = s; best = [x, z]; } }
    return g.spawn(kind, v.set(best[0], T.surface(...best) + 1.75, best[1]), site);
  }
  next() {
    const g = this.g, t = this.t = this.m.tasks[++this.n]; if (!t) { g.missionEnd(true); return; } this.time = 0;
    if (t.do === 'go') {
      const p = this.spot(t.at, t.ground), s = this.site = { pos: p, drones: [], boss: true, ground: t.ground }; if (!t.ground) p.y += 90; let i = 0;
      for (const k in t.foes) for (let q = 0; q < t.foes[k]; q++) s.drones.push(this.place(k, s, i++)); g.sites = [s]; this.from.copy(p);
    } else if (t.do === 'stop') {
      const c = convoyRoad(g.roads.roads, g.bases), s = this.site = { pos: new THREE.Vector3(), drones: [], boss: true, ground: true }; this.convoy = c;
      t.foes.forEach((k, i) => { const e = c.pts[0]; s.drones.push(g.spawn(k, new THREE.Vector3(...e), s, { pts: c.pts, step: 4, at: 150 - i * 32 })); }); g.sites = [s];
    }
    if (this.n) g.hud.say(this.words()[0], A, 5);
  }
  left() { return this.site ? this.site.drones.length : 0; }
  convoyLeft() { let m = 0; for (const d of this.site.drones) m = Math.max(m, d.path.at); return Math.max(0, this.convoy.pts.length * 4 - m); }
  update(dt) {
    const g = this.g, h = g.heli, t = this.t; if (!t || h.dead) return; this.time += dt;
    if (t.do === 'go') { if (Math.hypot(h.pos.x - this.site.pos.x, h.pos.z - this.site.pos.z) < AREA || !this.left()) { g.snd.beep(880, .12); this.next(); } }
    else if (t.do === 'kill') { if (!this.left()) this.next(); }
    else if (t.do === 'stop') {
      if (!this.left()) { this.next(); return; } const s = this.site, d = s.drones[0]; s.pos.copy(d.pos); if (s.drones.some(d => d.arrived)) g.missionEnd(false, `The convoy reached ${this.convoy.base.name}.`);
    } else if (t.do === 'home' && h.onGround && h.speed < 1.5 && this.time > .5) { const b = g.bases.nearest(h.pos); if (h.fixed ? g.bases.onRunway(b.pad, h.pos.x, h.pos.z, 25) : b.dist < 15) this.next(); }
  }
  words() {                                                               // [what to do, detail]
    const t = this.t, g = this.g, n = this.left(), of = `${n} left`, b = g.bases.nearest(g.heli.pos).pad;
    if (!t) return ['', '']; if (t.do === 'go') return ['FLY TO THE TARGET AREA', '']; if (t.do === 'kill') return [this.site.drones.every(d => d.ground) ? 'DESTROY THE TANKS' : 'CLEAR THE AREA', of];
    if (t.do === 'stop') return [`STOP THE CONVOY BEFORE ${this.convoy.base.name}`, `${of}, ${(this.convoyLeft() / 1000).toFixed(1)} km from the base`]; return ['RETURN TO A BASE AND LAND', b.name];
  }
  goal() {
    const t = this.t, h = this.g.heli; if (!t) return null; const [title, text] = this.words(); let pos = null, col = R;
    if (t.do === 'home') { const b = this.g.bases.nearest(h.pos).pad; pos = new THREE.Vector3(b.x, b.y + 14, b.z); if (h.fixed) { pos.x += b.sin * RUNWAY.z; pos.z += b.cos * RUNWAY.z; } col = G; } else pos = this.site.pos;
    return { step: `${this.n + 1}/${this.m.tasks.length}`, title, text, pos, col, area: t.do === 'go' ? AREA : 0, far: t.do === 'go' ? 0 : 900 };
  }
}
