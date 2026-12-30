// Phones may throw away everything on the graphics chip when memory runs short or the game was in the background.
// Much of the world is made there once at start-up, so the picture would stay black. Instead the flight is written down,
// the page loads again (the world comes from the browser's store, so this is quick), and the flight goes on from the pause menu.
import * as THREE from 'three';
import { TYPES } from './heli.js';

const KEY = 'dkill.resume', LOG = 'dkill.lost', STEPS = ['low', 'medium', 'high', 'ultra'], FIELDS = ['hp', 'ammo', 'msl', 'engine', 'rpm', 'coll', 'onGround', 'gearDown', 'gearPos', 'flap', 'flapPos', 'load', 'agl', 'etl', 'speed', 'air', 'alpha'];
const get = k => { try { return JSON.parse(sessionStorage.getItem(k)); } catch { return null; } }, put = (k, v) => { try { sessionStorage.setItem(k, JSON.stringify(v)); } catch { /* no storage: start from the menu */ } };

function snapshot(g) {
  const h = g.heli, c = g.cargo, m = g.campaign, s = { game: g.game, type: g.type, mode: g.mode, mission: g.mission, pick: g.pick, cockpit: g.cockpit, score: g.score, kills: g.kills, level: g.level, lives: g.lives };
  if (!h.dead) { s.heli = { pos: h.pos.toArray(), q: h.q.toArray(), vel: h.vel.toArray() }; for (const f of FIELDS) if (h[f] !== undefined) s.heli[f] = h[f]; }
  if (m?.t) s.campaign = { n: m.n, left: (m.site?.drones || []).map(d => ({ k: d.kind, hp: d.hp, at: d.path?.at })) };
  if (c?.state && c.state !== 'none') s.cargo = { id: c.id, dest: g.outposts.list.indexOf(c.dest), on: c.on, p: c.p?.toArray(), v: c.v?.toArray(), yaw: c.yaw, parcels: c.parcels };
  if (g.school) s.school = { i: g.school.i, flew: g.school.flew };
  return s;
}
// Called when the graphics are lost. raised: the quality before a change made moments ago, if any.
export function lost(g, raised) {
  if (g.lost) return; g.lost = true; const now = Date.now(), log = (get(LOG) || []).filter(t => now - t < 180000); if (!document.hidden) log.push(now); put(LOG, log);       // losing the picture in the background is normal
  if (g.playing && g.heli && (g.state === 'play' || g.state === 'pause')) { try { put(KEY, { ...snapshot(g), at: now }); } catch (e) { console.error(e); } }
  const i = STEPS.indexOf(g.quality), to = raised && STEPS.indexOf(raised) < i ? raised : log.length > 1 && i > 0 ? STEPS[i - 1] : null; if (to) { g.saveQuality(to); put('dkill.lowered', to); }
  g.snd?.mute(true); if (g.input) g.input.active = false; document.getElementById('touch').hidden = true; document.getElementById('hud').hidden = true; for (const e of document.querySelectorAll('.side, #over')) e.hidden = true;
  const load = document.getElementById('load'), st = document.getElementById('status'); load.hidden = false; document.getElementById('fill').style.width = '5%';
  if (log.length > 4) { st.textContent = 'This device keeps running out of graphics memory. Close other tabs and apps, then reload the page.'; return; }
  st.textContent = 'Restoring the picture'; const go = () => { if (!document.hidden) setTimeout(() => location.reload(), 400); }; if (document.hidden) document.addEventListener('visibilitychange', go); else go();
}
// After loading: puts the flight back and stops at the pause menu. Returns false when there is nothing to restore.
export function resume(g) {
  const s = get(KEY), low = get('dkill.lowered'); try { sessionStorage.removeItem(KEY); sessionStorage.removeItem('dkill.lowered'); } catch { /* none */ }
  const note = 'The device ran out of graphics memory, so the game reloaded.' + (low ? ` Graphics are now set to ${low}.` : '');
  if (!s || Date.now() - s.at > 1800000 || !TYPES[s.type]) { if (low) g.note(note); return false; }
  Object.assign(g, { game: s.game, mode: s.mode, mission: s.mission, pick: s.pick, cockpit: s.cockpit }); g.setHeli(s.type); g.start(true); Object.assign(g, { score: s.score, kills: s.kills, level: s.level, lives: s.lives });
  const h = g.heli, m = g.campaign, clear = l => { for (const d of l) g.scene.remove(d.mesh); g.drones = g.drones.filter(d => !l.includes(d)); };
  if (m && s.campaign) {
    while (m.n < s.campaign.n && m.t) { if (m.t.do !== 'go' && m.site) { clear(m.site.drones); m.site.drones = []; } m.next(); }
    if (m.site) { const want = [...s.campaign.left], keep = [], gone = []; for (const d of m.site.drones) { const i = want.findIndex(w => w.k === d.kind); if (i < 0) gone.push(d); else { const w = want.splice(i, 1)[0]; d.hp = w.hp; if (d.path && w.at !== undefined) d.path.at = w.at; keep.push(d); } } clear(gone); m.site.drones = keep; }
  }
  if (g.endless && s.level > 1) { clear([...g.drones]); g.sites = []; for (let i = 0; i < 3; i++) g.newSite(i === 0); }
  if (s.heli) { const { pos, q, vel, ...rest } = s.heli; h.pos.fromArray(pos); h.q.fromArray(q); h.vel.fromArray(vel); h.w.set(0, 0, 0); Object.assign(h, rest); h.axes(); g.input.coll = h.coll; g.aim.yaw = g.camYaw = h.yaw; g.aim.pitch = 0; }
  if (s.cargo && g.game === 'free') {
    const c = g.cargo, to = g.outposts.list[s.cargo.dest] || g.outposts.list[0]; c.load(s.cargo.id, to, false);
    if (c.state === 'sling' && s.cargo.p) { c.p.fromArray(s.cargo.p); c.v.fromArray(s.cargo.v); c.yaw = s.cargo.yaw; c.on = s.cargo.on; c.draw(); } if (c.state === 'air') { c.parcels = s.cargo.parcels; c.hang3(); }
  }
  if (g.school && s.school) { g.school.i = Math.min(s.school.i, g.school.steps.length - 1); g.school.flew = s.school.flew; }
  g.hud.msgs = []; g.playing = true; g.state = 'play'; g.tick(1 / 60); g.pause(); g.note(note); return true;
}
// Gives the graphics memory of a model back; it is sent again when next drawn.
export function unload(root) { root?.traverse(o => { if (!o.isMesh) return; o.geometry.dispose(); for (const m of [o.material].flat()) for (const k of ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'emissiveMap', 'aoMap']) m[k]?.dispose(); }); }
// Phones: pictures larger than this are halved before they reach the graphics chip.
export async function shrink(gltf, max = 2048) {
  const seen = new Set(), jobs = []; gltf.scene.traverse(o => { for (const m of [o.material].flat()) for (const k in m || {}) { const t = m[k]; if (t?.isTexture && !seen.has(t.source)) { seen.add(t.source); const im = t.image; if (im && Math.max(im.width, im.height) > max) jobs.push([t, im]); } } });
  for (const [t, im] of jobs) { const f = max / Math.max(im.width, im.height); try { t.source.data = await createImageBitmap(im, { resizeWidth: Math.round(im.width * f), resizeHeight: Math.round(im.height * f), resizeQuality: 'high', premultiplyAlpha: 'none', colorSpaceConversion: 'none' }); t.source.needsUpdate = true; t.needsUpdate = true; im.close?.(); } catch (e) { console.warn('Texture kept at full size', e); } }
}
