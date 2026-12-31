import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { U, WATER, WORLD, wrapDelta, clamp, lerp, damp, smoothstep } from './shared.js';
import { makeCloudNoise, makeGroundMaterials } from './textures.js';
import { Terrain } from './terrain.js';
import { Roads } from './roads.js';
import { BORE } from './roadplan.js';
import { Forest } from './trees.js';
import { Atmosphere } from './atmosphere.js';
import { Particles, SMOKE, FIRE, SPARK, DUST, FLASH } from './particles.js';
import { Heli, TYPES } from './heli.js';
import { Drone, droneLibrary, droneModel } from './drones.js';
import { Plane } from './plane.js';
import { Bases, RUNWAY } from './base.js';
import { Input } from './input.js';
import { Hud } from './hud.js';
import { Sound } from './audio.js';
import { Cockpit, EYE, TILT } from './cockpit.js';
import { MISSIONS, Campaign } from './missions.js';
import { Tank } from './tanks.js';
import { Range } from './targets.js';
import { lost, resume, unload, shrink } from './recover.js';
import { Outposts, Cargo, CARGO, canCarry } from './cargo.js';
import { Offshore } from './offshore.js';
import { Touch, isTouch, zoomed, noZoom } from './touch.js';

const $ = id => document.getElementById(id), V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), rr = a => (Math.random() - .5) * 2 * a;
const TIMES = [{ n: 'Morning', el: 17, az: 118, cover: .17 }, { n: 'Midday', el: 48, az: 160, cover: .13 }, { n: 'Golden hour', el: 13, az: 248, cover: .16 }, { n: 'Overcast', el: 33, az: 200, cover: .55 }];
const QUAL = { low: { px: .6, msaa: 0, steps: 26, trees: 1900, shadow: 1024, tex: 512 }, medium: { px: .8, msaa: 2, steps: 38, trees: 2700, shadow: 2048, tex: 1024 }, high: { px: 1, msaa: 4, steps: 56, trees: 3400, shadow: 2048, tex: 1024 }, ultra: { px: 1.25, msaa: 4, steps: 56, trees: 3400, shadow: 4096, tex: 1024 } };
const load = (k, d) => { try { return localStorage.getItem('dkill.' + k) ?? d; } catch { return d; } }, save = (k, v) => { try { localStorage.setItem('dkill.' + k, v); } catch { /* private window */ } };
const _a = V(), _b = V(), _c = V(), _v = V(), _q = new THREE.Quaternion(), _e = new THREE.Euler();

class Game {
  constructor() {
    this.canvas = $('view'); this.mode = load('mode', 'beginner'); this.type = load('heli', 'viper'); this.game = load('game', 'campaign'); if (!['campaign', 'free', 'school'].includes(this.game)) this.game = 'campaign'; this.mission = 0; this.pick = { cargo: load('cargo', 'medical'), dest: 0, spot: 0 }; if (!CARGO[this.pick.cargo]) this.pick.cargo = 'none'; this.hulks = []; if (!TYPES[this.type]) this.type = 'viper'; const q = load('quality', isTouch ? 'low' : 'medium'); this.quality = QUAL[q] ? q : 'medium'; this.adapt = load('adapt', 'off') === 'on'; this.cockpit = load('view', 'chase') === 'cockpit'; this.look = { x: 0, y: 0 }; this.head = { x: 0, y: 0 }; this.lookT = 9; this.eye = V(); this.time = 0;
    this.res = 1; this.drones = []; this.sites = []; this.bullets = []; this.bolts = []; this.missiles = []; this.wrecks = []; this.score = this.kills = 0; this.level = 1; this.lives = 3; this.lockT = 0; this.hurtK = 0; this.hitFlash = 0; this.playing = false; this.state = 'menu'; this.aim = { yaw: 0, pitch: -.08 }; this.camYaw = 0; this.menuT = 0;
  }
  async init() {
    this.marks = {}; const status = (t, p) => { this.marks[t] = Math.round(performance.now()); $('status').textContent = t; $('fill').style.width = p * 100 + '%'; }, breathe = () => new Promise(r => setTimeout(r, 30));
    const r = this.r = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: false, powerPreference: 'high-performance' }); r.toneMapping = THREE.NoToneMapping; r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFShadowMap; r.info.autoReset = false;
    this.canvas.addEventListener('webglcontextlost', () => lost(this, performance.now() - this.changed < 30000 ? this.before : null));
    const gl = r.getContext(); gl.getExtension('OES_texture_float_linear'); if (!gl.getExtension('EXT_color_buffer_float')) throw new Error('This graphics driver lacks floating-point textures, which the game needs.');
    // No choice made yet: a separate graphics card can fill the whole screen, so start there.
    const info = gl.getExtension('WEBGL_debug_renderer_info'), card = info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : ''; if (!isTouch && !load('quality', '') && /GeForce|RTX|GTX|Radeon.*RX|Apple M/i.test(card)) this.quality = 'high';
    status('Raising mountains', .03);
    const world = new Promise((ok, no) => { const w = new Worker(new URL('./worldgen.worker.js', import.meta.url), { type: 'module' }); w.onmessage = e => { if (e.data.progress) status(e.data.progress, e.data.p); else { ok(e.data); w.terminate(); } }; w.onerror = e => no(new Error('World generation failed: ' + e.message)); w.postMessage(0); });
    const L = this.loader = new GLTFLoader(), kinds = Object.keys(TYPES), models = Promise.all(kinds.map(k => L.loadAsync('assets/models/' + TYPES[k].file)));
    const [data, loaded] = await Promise.all([world, models]); this.gltf = Object.fromEntries(kinds.map((k, i) => [k, loaded[i]]));
    if (isTouch) await Promise.all(loaded.map(m => shrink(m)));
    status('Weathering rock and snow', .86); await breathe();
    U.uNoise3D.value = makeCloudNoise(r); r.getContext().finish(); this.marks.noise = Math.round(performance.now()); const Q = QUAL[this.quality], ground = makeGroundMaterials(r, Q.tex); r.getContext().finish(); this.marks.ground = Math.round(performance.now());
    const s = this.scene = new THREE.Scene(); this.camera = new THREE.PerspectiveCamera(62, 1, 1, 45000);
    this.terrain = new Terrain(r, s, data, ground); this.bases = new Bases(s, data.pads); this.roads = new Roads(s, data, this.terrain); this.outposts = new Outposts(s, this.terrain, this.bases, this.roads); this.cargo = new Cargo(this); this.sea = this.terrain.sea = new Offshore(s, this.terrain, this.bases, this.roads, L, isTouch); this.outposts.join(this.sea); this.sea.loaded = () => { this.once = 8; };
    status('Planting forests', .92); await breathe(); this.forest = new Forest(r, s, this.terrain);
    status('Filling the sky', .95); await breathe(); this.atmo = new Atmosphere(r); this.fx = new Particles();
    const sun = this.sun = new THREE.DirectionalLight(0xffffff, 1); sun.castShadow = true; sun.shadow.camera.near = 10; sun.shadow.camera.far = 1200; sun.shadow.bias = -.0004; sun.shadow.normalBias = .12; s.add(sun, sun.target);
    this.scene.environmentIntensity = 1; droneLibrary(); this.input = new Input(this.canvas); this.hud = new Hud($('hud')); this.snd = new Sound(); this.input.onUnlock = () => { if (this.state === 'play') this.pause(); };
    this.input.capture = load('mouse', 'free') === 'capture'; const sl = $('sens'), feel = v => { v = clamp(Math.round(+v / 10) * 10 || 100, 50, 150); this.input.sens = v / 100; sl.value = v; sl.style.setProperty('--at', v - 50 + '%'); $('sensnow').textContent = v + '%' + (v === 100 ? ' (normal)' : ''); return v; }; feel(load('sens', 100)); sl.oninput = () => save('sens', feel(sl.value)); $('pausebtn').onclick = e => { e.currentTarget.blur(); this.pause(); };
    this.cabin = new Cockpit(); if (isTouch) this.setupTouch();
    this.makeMap(); this.setHeli(this.type); this.applyQuality(); this.setTime(+load('time', 0) || 0); let rt = 0; addEventListener('resize', () => { if (!isTouch) { this.resize(); return; } clearTimeout(rt); rt = setTimeout(() => this.resize(), 200); });          // a phone's browser bars slide in and out in many small steps
     this.fillMenus(); this.wireMenu(); this.setupFull();
    console.info('DKill start-up (ms): ' + JSON.stringify(this.marks)); status('Ready', 1); if (this.lost) return; $('load').hidden = true; if (!resume(this)) this.show('menu'); this.last = performance.now(); r.setAnimationLoop(() => this.frame());
  }
  makeMap() {                                 // shaded relief for the minimap
    const n = 1024, c = document.createElement('canvas'); c.width = c.height = n; const g = c.getContext('2d'), im = g.createImageData(n, n), T = this.terrain;
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const o = j * 2 * 2048 + i * 2, h = T.h[o], at = o * 4, l = clamp(.72 + (T.attr[at] - 128) / 128 * -.55 + (T.attr[at + 1] - 128) / 128 * -.4, .25, 1.25), f = T.attr[at + 2] / 255, k = (j * n + i) * 4, sn = smoothstep(820, 1050, h); let q = h < WATER ? [22, 66, 84] : [lerp(lerp(96, 48, f), 235, sn) * l, lerp(lerp(104, 76, f), 240, sn) * l, lerp(lerp(72, 44, f), 246, sn) * l]; im.data.set([q[0], q[1], q[2], 255], k); }
    g.putImageData(im, 0, 0); this.roads.draw(g, n / 16384); this.mapImg = c;
  }
  // Interiors are fetched when an aircraft is first chosen, so the start-up is not held up by all three.
  loadCabin(type) {
    this.cabins ||= {}; if (!this.cabins[type]) this.cabins[type] = this.loader.loadAsync(`assets/models/${type}_cockpit.glb`).then(g => { this.cabin.models[type] = this.cabin.build(type, g, TYPES[type].fixed ? this.gltf[type] : null); this.once = 8; }).catch(e => { delete this.cabins[type]; console.error(e); });
    return this.cabins[type];
  }
  setHeli(type) { const old = this.heli; this.cargo.clear(); this.type = type; this.loadCabin(type); if (old) { this.scene.remove(old.group); if (isTouch && old.type !== type) { unload(this.gltf[old.type].scene); unload(this.cabin.models[old.type]); } } this.heli = TYPES[type].fixed ? new Plane(type, this.gltf[type], TYPES[type]) : new Heli(type, this.gltf[type]); this.input.clear(); this.scene.add(this.heli.group); this.respawn(true); }
  setTime(i) { this.timeI = (i + TIMES.length) % TIMES.length; const t = TIMES[this.timeI], el = t.el * Math.PI / 180, az = t.az * Math.PI / 180; U.uSunDir.value.set(Math.cos(el) * Math.sin(az), Math.sin(el), -Math.cos(el) * Math.cos(az)); U.uCover.value = t.cover; U.uCamPos.value.set(0, 300, 0); this.terrain.bakeSun(); this.atmo.relight(this.scene, this.sun); this.fx.u.uSunCol.value.copy(this.atmo.sunColor); this.atmo.finalPass.uniforms.uExp.value = [1.7, 1.2, 2.3, 1.9][this.timeI]; save('time', this.timeI); }
  applyQuality() { this.res = 1; this.asWait = 0; this.asBackoff = 10; this.asRaised = this.asOff = false; this.asFrom = null; this.autoReset(); const q = this.qual; this.forest.range = q.trees; this.atmo.cloudPass.uniforms.uSteps.value = q.steps; const s = this.sun.shadow; s.mapSize.set(q.shadow, q.shadow); s.map?.dispose(); s.map = null; this.sized = '';
    if (!isTouch || !this.last) { this.resize(); return; } this.atmo.free(); this.r.getContext().flush(); this.hold = true; clearTimeout(this.holdT); this.holdT = setTimeout(() => { this.hold = false; this.resize(); }, 250); }      // phones: let go of the old picture buffers before asking for new ones
  // Phones have less graphics memory: fewer samples per pixel and a smaller shadow map go unnoticed on a small, dense screen.
  get qual() { const q = QUAL[this.quality]; return isTouch ? { ...q, msaa: Math.min(q.msaa, 2), shadow: Math.min(q.shadow, 2048) } : q; }
  saveQuality(q) { this.quality = q; save('quality', q); }
  note(t) { for (const id of ['pausenote', 'menunote']) { $(id).textContent = t; $(id).hidden = !t; } }
  // Phones have small, dense screens, so they may use more of their pixels.
  resize() { if (zoomed() || this.hold || this.lost) return; const q = this.qual, dpr = devicePixelRatio || 1, d = q.px * Math.min(dpr, isTouch || q.px >= 1 ? 2 : 1.25), w = Math.max(320, Math.round(innerWidth * d * this.res)), h = Math.max(200, Math.round(innerHeight * d * this.res)), key = [w, h, q.msaa, innerWidth, innerHeight].join(); if (key === this.sized) return; this.sized = key; this.once = 8; this.r.setPixelRatio(1); this.r.setSize(w, h, false); this.atmo.setSize(w, h, q.msaa); this.camera.aspect = innerWidth / innerHeight; this.camera.updateProjectionMatrix(); this.hud.resize(); $('pixels').textContent = `Drawing ${w} × ${h} for a ${Math.round(innerWidth * dpr)} × ${Math.round(innerHeight * dpr)} window.`; }

  // Solid ground below a point. In a tunnel or under a bridge the answer depends on the height, by default the aircraft's.
  ground = (x, z, y = this.heli.pos.y) => { const q = this.roads.bore(x, z, y, 40); return q ? q.y + .06 : Math.max(this.terrain.surface(x, z), this.bases.deck(x, z), this.outposts.deck(x, z, y), this.roads.deck(x, z, y)); };
  // What beginner mode must stay above when moving: ground, tree tops, base buildings.
  floor = (x, z) => { const p = this.heli.pos, g = Math.max(this.range ? this.range.top(x, z) : -1e9, this.sea.top(x, z), this.roads.bore(p.x, p.z, p.y) ? this.ground(x, z) : Math.max(this.terrain.surface(x, z), this.bases.deck(x, z), this.outposts.deck(x, z)), this.roads.roof(x, z, p.y)), b = this.bases.nearest({ x, z }); return g + this.cargo.hang + (b.dist < 70 ? 24 : Math.max(this.terrain.attrAt(x, z, 2), this.terrain.attrAt(x + 9, z, 2), this.terrain.attrAt(x - 9, z, 2), this.terrain.attrAt(x, z + 9, 2), this.terrain.attrAt(x, z - 9, 2)) > 20 ? 25 : 9); };
  get byHand() { return this.mode === 'advanced' || !this.heli.fixed; }      // stick and throttle. Only a beginner's aeroplane is flown by pointing
  threat() { return 1 + Math.min(this.level, 12) * .08; }
  get free() { return this.game !== 'campaign'; }                       // free flight and flight school: no enemies, no weapons, no lives
  get armed() { return !this.free || this.game === 'free' && !!this.heli?.t.strike; }      // the A-10 has practice targets in free flight
  get endless() { return !this.free && !!MISSIONS[this.mission].endless; }
  // What the player should do now, for the screen, the map and the arrows.
  goal() { return !this.playing ? null : this.free ? this.range?.goal() || this.cargo.goal() : this.campaign?.goal() || null; }
  // Where a flight begins: the first base, or for logs the one nearest to the chosen deck.
  home() { const o = this.game === 'free' && !this.armed && CARGO[this.pick.cargo].hill && this.outposts.woods.list[this.pick.spot]; return o ? this.closest(o) : this.bases.pads[0]; }
  closest(o) { const d = b => Math.hypot(wrapDelta(o.home.x - b.home.x), wrapDelta(o.home.z - b.home.z)); return this.bases.pads.reduce((a, b) => d(b) < d(a) ? b : a); }
  respawn(first) {
    const h = this.heli, p = first ? this.home() : this.bases.nearest(h.pos).pad; h.t = TYPES[this.type]; const running = this.mode === 'beginner';
    const yaw = h.fixed ? p.yaw : p.rot - .6; if (h.fixed) this.bases.world(p, -RUNWAY.half + 45, RUNWAY.z, _a).y -= .2; else _a.set(p.x, p.y + .3, p.z);
    h.reset(_a, yaw, running); h.hold = null; h.safe = true; this.safeT = 6; h.group.visible = true; this.aim.yaw = this.camYaw = yaw; this.aim.pitch = h.fixed ? .12 : -.08; this.service = 0; this.input.coll = 0; this.input.touch?.centreSliders(); this.lock = null; this.lockT = 0; this.camSnap = true; this.boomT = 0; if (!first && this.school) { this.school.flew = false; this.hud.say('Take off again to go on with the lesson', '#ffc24b', 6); }
    if (!first && this.game === 'free') this.cargo.load(this.cargo.id, this.cargo.dest || this.outposts.list[0], !h.fixed);
  }
  // Takes everything of the last flight out of the world.
  wipe() {
    this.range?.clear(); this.range = null;
    for (const l of [this.drones, this.missiles, this.hulks]) for (const d of l) this.scene.remove(d.mesh); for (const o of this.cargo.gone || []) this.scene.remove(o); this.cargo.gone = []; this.cargo.clear(); this.campaign = this.school = null;
    this.drones = []; this.sites = []; this.missiles = []; this.bullets = []; this.bolts = []; this.wrecks = []; this.hulks = []; this.lock = null; this.lockT = 0;
  }
  start(resumed) {
    this.wipe(); this.hud.msgs = []; this.score = this.kills = 0; this.level = this.endless ? 1 : this.mission + 1; this.lives = 3; this.respawn(true); save('game', this.game); const fx = this.heli.fixed, tc = this.input.touch, beg = this.mode === 'beginner', free = this.free, school = this.game === 'school';
    if (school) this.cargo.load('none'); else if (this.armed && free) { this.cargo.load('none'); this.range = new Range(this); } else if (free) this.cargo.load(this.pick.cargo, this.outposts.list[this.pick.dest], true); else if (this.endless) for (let i = 0; i < 3; i++) this.newSite(i === 0); else this.campaign = new Campaign(this, this.mission);
    this.school = school ? new School(this.heli, beg) : null; if (resumed) return; this.play(); if (school) return;                         // the lesson says what to do
    if (!free) this.hud.say(MISSIONS[this.mission].name.toUpperCase(), '#eef4f1', 5);
    this.hud.say(fx && beg ? (tc ? 'Slide the throttle up to take off.' : 'Hold W to take off. Turn with A and D, climb and dive with R and F.') : beg ? (tc ? 'Slide the throttle up past the middle to lift off.' : 'Raise the collective with W to lift off. Fly with the arrow keys.' + (free ? '' : ' SPACE fires the gun, SHIFT a missile.')) : tc ? 'Tap START ENGINE, then add throttle.' : 'Cold start: press I for the engine, then raise the ' + (fx ? 'throttle' : 'collective') + ' with W.', '#ffc24b', 7);
  }
  play() { this.note(''); this.state = 'play'; this.autoReset(); this.playing = true; this.input.active = true; this.input.clear(); this.input.once.clear(); $('over').hidden = true; this.show(null); this.input.lock(); if (this.input.touch) this.goMobile(); this.snd.start(); this.snd.mute(false); this.canvas.focus(); }
  pause() { if (this.state !== 'play') return; this.state = 'pause'; this.pauseButton(); this.input.active = false; this.input.clear(); document.exitPointerLock?.(); this.snd.mute(true); this.syncMenu(); this.touchUi(); this.show('pause'); }
  // Menu pages. Controls and Graphics are shared: "Back" returns to the menu they were opened from.
  show(page, from) {
    document.querySelectorAll('.side').forEach(e => { e.hidden = e.id !== page; }); this.trail = from || []; if (!page) return; if (page === 'hangar') this.suit(); this.syncMenu();
    const e = $(page); e.scrollTop = 0; (e.querySelector('.go, .mode') || e.querySelector('.back')).focus({ preventScroll: true });
  }
  // The transport helicopter has no weapons: the campaign takes the Viper instead, and the other modes bring the player's own choice back.
  suit() { const want = load('heli', 'viper'); if (this.game === 'campaign') { if (this.heli.t.hauler) this.setHeli('viper'); } else if (TYPES[want]?.hauler && this.type !== want) this.setHeli(want); }
  back() { const page = this.trail.pop(), here = document.querySelector('.side:not([hidden])'); if (!page) return; this.show(page, this.trail); $(page).querySelector(here.id === 'hangar' && page === 'missions' ? `[data-mission="${this.mission}"]` : `[data-page=${here.id}]`)?.focus({ preventScroll: true }); }
  ended(title, text, next) { this.state = 'over'; this.playing = false; this.input.active = false; document.exitPointerLock?.(); this.snd.mute(true); $('overtitle').textContent = title; $('final').textContent = text; $('next').hidden = !next; $('again').textContent = next ? 'Fly it again' : this.game === 'school' ? 'Repeat the lessons' : 'Try again'; $('again').className = next ? 'plain' : 'go'; $('over').hidden = false; (next ? $('next') : $('again')).focus({ preventScroll: true }); }
  gameOver() {
    if (!this.endless) { this.missionEnd(false, 'You lost all three aircraft.'); return; }
    const best = Math.max(+load('best', 0), this.score); save('best', best); this.ended('MISSION OVER', `${this.score.toLocaleString()} points, ${this.kills} destroyed, threat level ${this.level}. Best: ${best.toLocaleString()}.`);
  }
  missionEnd(won, why) {
    const i = this.mission, name = MISSIONS[i].name; this.campaign = null; if (!won) { this.ended('MISSION FAILED', why); return; }
    this.score += 1000 + 500 * this.lives; const k = 'best.' + i, best = Math.max(+load(k, 0), this.score); save(k, best); save('open', Math.max(+load('open', 0), i + 1)); this.ended('MISSION COMPLETE', `${name}: ${this.score.toLocaleString()} points, ${this.kills} destroyed. Best: ${best.toLocaleString()}.`, i + 1 < MISSIONS.length);
  }
  schoolDone() { save(`school.${this.mode}.${this.heli.fixed ? 'plane' : 'heli'}`, 1); this.ended('LESSONS COMPLETE', `You can now fly ${this.heli.t.jet ? 'the A-10' : this.heli.fixed ? 'the Mustang' : 'the helicopters'} in ${this.mode} mode.`); }
  delivered(kg) { const n = +load('loads', 0) + 1, t = +load('tons', 0) + kg; save('loads', n); save('tons', t); }
  picked(dest) { this.pick.dest = this.outposts.list.indexOf(dest); }
  // The cargo, destination and mission lists, made from the data.
  fillMenus() {
    $('cargolist').innerHTML = Object.entries(CARGO).map(([k, c]) => `<button data-set="cargo:${k}"><b>${c.name}</b><span>${c.kg ? c.kg.toLocaleString('en-US') + ' kg. ' : ''}${c.note}</span></button>`).join('');
    const b = this.bases.pads[0], km = (o, q = b) => (Math.hypot(wrapDelta(o.home.x - q.home.x), wrapDelta(o.home.z - q.home.z)) / 1000).toFixed(1); $('destlist').innerHTML = this.outposts.list.map((o, i) => `<button data-set="dest:${i}"><b>${o.name}</b><span>${km(o)} km away, ${o.sea ? 'on the water' : Math.round(o.y * 3.281).toLocaleString('en-US') + ' ft up'}</span></button>`).join('');
    const mill = this.outposts.mill, way = o => (Math.hypot(wrapDelta(o.home.x - mill.home.x), wrapDelta(o.home.z - mill.home.z)) / 1000).toFixed(1); $('spotlist').innerHTML = this.outposts.woods.list.map((o, i) => `<button data-set="spot:${i}"><b>${o.name}</b><span>${Math.round(o.y * 3.281).toLocaleString('en-US')} ft up, ${km(o, this.closest(o))} km from ${this.closest(o).name}, ${way(o)} km from the sawmill</span></button>`).join('');
    $('missionlist').innerHTML = MISSIONS.map((m, i) => `<button data-mission="${i}"><i></i><b>${i + 1}. ${m.name}</b><span>${m.brief}</span></button>`).join('');
  }
  setMode(m) { this.mode = m; save('mode', m); const h = this.heli; if (this.state === 'pause') { this.input.coll = h.onGround ? 0 : h.fixed ? clamp(h.coll, 0, 1) : clamp(h.thrust / (9.81 * h.t.power), 0, 1); this.aim.yaw = h.yaw; this.aim.pitch = -.08; h.hold = null; if (m === 'beginner') h.engine = true; this.school = this.game === 'school' ? new School(h, m === 'beginner') : null; } else h.engine = m === 'beginner', h.rpm = h.engine ? (h.fixed ? .4 : 1) : 0; this.syncMenu(); }

  syncMenu() { document.querySelectorAll('[data-set]').forEach(b => { const [k, v] = b.dataset.set.split(':'); b.setAttribute('aria-pressed', String({ mode: this.mode, heli: this.type, cargo: this.pick.cargo, dest: this.pick.dest, spot: this.pick.spot, quality: this.quality, adapt: this.adapt ? 'on' : 'off', time: this.timeI, tilt: this.input.touch?.useTilt ? 'on' : 'off', mouse: this.input.capture ? 'capture' : 'free' }[k]) === v); }); const inp = isTouch ? 'touch' : 'desk', craft = TYPES[this.type].fixed ? 'plane' : 'heli'; document.body.dataset.craft = craft; document.querySelectorAll('[data-keys]').forEach(e => { e.hidden = e.dataset.keys !== this.mode || e.dataset.input !== inp || (e.dataset.craft || craft) !== craft; }); document.querySelectorAll('[data-input]:not([data-keys])').forEach(e => { e.hidden = e.dataset.input !== inp || (e.dataset.craft || craft) !== craft; }); 
    const type = TYPES[this.type], open = +load('open', 0), free = this.free; document.body.dataset.game = this.game; document.querySelectorAll('[data-game]').forEach(e => { if (e !== document.body) e.hidden = e.dataset.game !== this.game; });
    document.querySelectorAll('[data-set^="heli:"]').forEach(b => { b.disabled = !free && !!TYPES[b.dataset.set.slice(5)].hauler; }); document.querySelectorAll('[data-set^="cargo:"]').forEach(b => { b.disabled = !canCarry(type, b.dataset.set.slice(6)); }); if (!type.strike && !canCarry(type, this.pick.cargo)) { this.pick.cargo = 'medical'; this.syncMenu(); return; } $('destbox').hidden = this.pick.cargo === 'none'; const hill = !!CARGO[this.pick.cargo].hill; $('destname').textContent = hill ? 'Pick up at' : 'Deliver to'; $('destlist').hidden = hill; $('spotlist').hidden = !hill;
    $('cargonote').textContent = type.fixed ? 'The Mustang drops light loads as three parcels on parachutes.' : `The ${type.name.replace(/^(\S+) (.)(.*)/, (_, a, b, c) => a + ' ' + b + c.toLowerCase())} lifts up to ${type.sling.toLocaleString('en-US')} kg on a sling.`;
    document.querySelectorAll('[data-mission]').forEach(b => { const n = +b.dataset.mission, done = +load('best.' + n, 0), shut = n > open && !MISSIONS[n].endless; b.disabled = shut; b.classList.toggle('on', !shut && !done && !MISSIONS[n].endless); b.querySelector('i').textContent = MISSIONS[n].endless ? (+load('best', 0) ? 'Best ' + (+load('best', 0)).toLocaleString() : '') : done ? 'Done, best ' + done.toLocaleString() : shut ? 'Locked' : ''; });
    const school = this.game === 'school'; $('hangarlead').textContent = school ? 'Flight school' : free ? 'Free flight' : `Mission ${this.mission + 1}: ${MISSIONS[this.mission].name}`; $('go').textContent = school ? 'Start lessons' : free && !type.strike ? 'Next: cargo' : 'Take off'; $('cargonav').hidden = !free || school || !!type.strike; $('fly').textContent = this.state === 'pause' ? 'Load up and resume' : 'Take off';
    const doneN = MISSIONS.filter((q, n) => !q.endless && +load('best.' + n, 0)).length, loads = +load('loads', 0); const learned = ['beginner', 'advanced'].flatMap(a => ['heli', 'plane'].map(b => +load(`school.${a}.${b}`, 0))).filter(Boolean).length; $('schoolnow').textContent = learned ? `${learned} of 4 courses done` : 'New here? Start with this'; $('campnow').textContent = `${doneN} of ${MISSIONS.length - 1} missions done`; $('freenow').textContent = loads ? `${loads} deliver${loads > 1 ? 'ies' : 'y'}, ${(+load('tons', 0) / 1000).toFixed(1)} tonnes` : 'Nothing here shoots back';
    const pick = k => document.querySelector(`[data-set^="${k}:"][aria-pressed=true]`), name = k => { const b = pick(k); return b ? (b.querySelector('b') || b).textContent : ''; };
    const now = { controls: name('mode'), graphics: `${name('quality')}, ${name('time').toLowerCase()}`, heli: name('heli'), cargo: this.cargo?.k ? this.cargo.k.name : '' }; document.querySelectorAll('[data-now]').forEach(e => { e.textContent = now[e.dataset.now]; });
  }
  wireMenu() {
    document.querySelectorAll('[data-set]').forEach(b => b.addEventListener('click', () => { const [k, v] = b.dataset.set.split(':'); if (k === 'mode') this.setMode(v); if (k === 'heli') { save('heli', v); this.setHeli(v); } if (k === 'cargo') { this.pick.cargo = v; save('cargo', v); } if (k === 'dest') this.pick.dest = +v; if (k === 'spot') this.pick.spot = +v; if (k === 'quality' && v !== this.quality) { this.before = this.quality; this.changed = performance.now(); this.saveQuality(v); this.applyQuality(); } if (k === 'adapt') { this.adapt = v === 'on'; save('adapt', v); this.applyQuality(); } if (k === 'time') { this.setTime(+v); this.once = 8; } if (k === 'mouse') { this.input.capture = v === 'capture'; save('mouse', v); } if (k === 'tilt') { this.input.touch.useTilt = v === 'on'; save('tilt', v); if (v === 'on') this.input.touch.enable(); } this.syncMenu(); }));
    document.querySelectorAll('[data-page]').forEach(b => b.addEventListener('click', () => { if (b.dataset.start) this.game = b.dataset.start; this.show(b.dataset.page, [...this.trail, b.closest('.side').id]); }));
    document.querySelectorAll('[data-mission]').forEach(b => b.addEventListener('click', () => { this.mission = +b.dataset.mission; this.show('hangar', [...this.trail, 'missions']); }));
    document.querySelectorAll('.back').forEach(b => b.addEventListener('click', () => this.back())); addEventListener('keydown', e => { if (e.code === 'Escape' && this.state !== 'play') this.back(); });
    $('go').onclick = () => { if (this.game === 'free' && !this.heli.t.strike) this.show('cargo', [...this.trail, 'hangar']); else this.start(); }; $('fly').onclick = () => { if (this.state !== 'pause') { this.start(); return; } this.cargo.load(this.pick.cargo, this.outposts.list[this.pick.dest]); if (this.cargo.state === 'sling') this.hud.say(`Your load is waiting at ${this.cargo.base.name}`, '#ffc24b', 6); if (this.cargo.state === 'air' && !this.heli.onGround) this.hud.say('THREE PARCELS LOADED', '#8dffb0', 3); this.play(); };
    $('next').onclick = () => { this.mission++; $('over').hidden = true; this.start(); }; $('resume').onclick = () => this.play(); $('again').onclick = () => this.start(); $('quit').onclick = $('tomenu').onclick = () => { this.state = 'menu'; this.playing = false; $('over').hidden = true; this.show('menu'); this.wipe(); this.respawn(true); this.syncMenu(); };
    document.addEventListener('visibilitychange', () => { if (document.hidden) this.pause(); }); this.syncMenu();
  }

  // enemies
  newSite(near) {
    const P = this.heli.pos; let p = V(), ok = false;
    for (let k = 0; k < 40 && !ok; k++) { const a = Math.random() * 6.283, d = near ? 1300 + Math.random() * 500 : 1900 + Math.random() * 2200; p.set(P.x + Math.cos(a) * d, 0, P.z + Math.sin(a) * d); const g = this.terrain.surface(p.x, p.z); p.y = g + 70 + Math.random() * 70; ok = g < 1150 && !this.sea.near(p.x, p.z, 250) && this.bases.nearest(p).dist > 900 && this.sites.every(s => s.pos.distanceTo(p) > 1200); }
    const s = { pos: p, drones: [] }, L = this.level, add = (k, n) => { for (let i = 0; i < n; i++) s.drones.push(this.spawn(k, _a.set(p.x + rr(80), p.y + rr(15), p.z + rr(80)), s)); };
    if (L % 5 === 0 && !this.drones.some(d => d.kind === 'carrier')) { s.boss = true; p.y += 60; add('carrier', 1); add('scout', 2); }
    else { add('scout', 2 + Math.min(2, L >> 2)); if (L > 1) add('hunter', 1 + Math.min(3, L >> 2)); if (L > 1 || !near && this.sites.length === 2) add('wing', 1 + Math.min(2, L >> 2)); if (L > 2) add('kamikaze', 1 + Math.min(3, L >> 3)); }
    if (L > 1 && !s.boss && Math.random() < .6) for (let i = 0, n = 1 + Math.min(2, L >> 2); i < n; i++) for (let k = 0; k < 30; k++) { const x = p.x + rr(260), z = p.z + rr(260); if (this.terrain.height(x, z) < WATER + 3 || Math.abs(this.terrain.height(x + 9, z) - this.terrain.height(x - 9, z)) + Math.abs(this.terrain.height(x, z + 9) - this.terrain.height(x, z - 9)) > 6 || this.terrain.attrAt(x, z, 2) > 60) continue; s.drones.push(this.spawn(Math.random() < .35 ? 'flak' : 'tank', _a.set(x, this.terrain.surface(x, z) + 1.7, z), s)); break; }
    this.sites.push(s);
  }
  spawn(kind, p, site, path) { const d = kind === 'tank' || kind === 'flak' ? new Tank(kind, p, site, path) : new Drone(kind, p, site); this.drones.push(d); this.scene.add(d.mesh); if (!site) d.alert = true; return d; }
  killDrone(d, byPlayer) {
    const i = this.drones.indexOf(d); if (i < 0) return; this.drones.splice(i, 1); if (d.building) d.collapse(); else if (d.ground) this.hulk(d); else this.scene.remove(d.mesh); const k = d.kind === 'carrier' ? 4 : d.building ? (d.blast ? 3.4 : 2.4) : d.ground ? 1.9 : d.kind === 'hunter' || d.kind === 'wing' ? 1.6 : 1.1; this.fx.explosion(d.pos, k, d.vel); this.snd.boom(d.pos.distanceTo(this.heli.pos) / k);
    for (let n = 0; n < 4 * k; n++) this.wrecks.push({ p: d.pos.clone(), v: d.vel.clone().add(V(rr(22), Math.random() * 18, rr(22))), t: 0 });
    if (this.lock === d) { this.lock = null; this.lockT = 0; }
    if (byPlayer) { this.kills++; const s = Math.round(d.k.score * (this.mode === 'advanced' ? 1.5 : 1)); this.score += s; this.hud.say(`${d.k.name} ${d.building ? 'DESTROYED' : 'DOWN'}  +${s}`, '#8dffb0', 2); }
    if (d.building) this.range?.boom(d);
    const s = d.site; if (s) { s.drones = s.drones.filter(o => o !== d); if (!s.drones.length) { this.sites = this.sites.filter(o => o !== s); this.score += 500; if (s.practice) { this.range?.cleared(s); return; } if (!this.endless) { this.hud.say('AREA CLEAR  +500', '#ffc24b', 4); return; } this.level++; this.hud.say(`SWARM CLEARED  +500   THREAT ${this.level}`, '#ffc24b', 4); this.newSite(false); if (this.level % 5 === 0) this.hud.say('CARRIER DRONE DETECTED', '#ff5a45', 5); } }
  }
  // A destroyed tank stays where it was, black and burning.
  hulk(d) {
    this.burnt ||= new THREE.MeshStandardMaterial({ color: 0x14110f, roughness: 1 }); d.mesh.traverse(o => { if (!o.isMesh) return; if (o.material.isMeshBasicMaterial) o.visible = false; else o.material = this.burnt; }); const { turret, gun } = d.mesh.userData; turret.rotation.z = .12; turret.position.y -= .1; gun.rotation.x = -.16;
    this.hulks.push({ mesh: d.mesh, t: 0 }); if (this.hulks.length > 12) this.scene.remove(this.hulks.shift().mesh);
  }
  burn(dt) { for (const o of this.hulks) { o.t += dt; if (o.t > 70) continue; const p = o.mesh.position; if (p.distanceTo(this.heli.pos) > 4000) continue; if (o.t < 30 && Math.random() < dt * 22) this.fx.emit(FIRE, p.x + rr(1.1), p.y + 1.9, p.z + rr(1.1), rr(.6), 3, rr(.6), .7, .9, 1.9, 1, 1, 1, .9); if (Math.random() < dt * 9) this.fx.emit(SMOKE, p.x + rr(.8), p.y + 2.6, p.z + rr(.8), 1.4, 5.5, .8, 6, 1, 8, .05, .05, .05, .6); } }
  canSee(a, b) { const d = _c.subVectors(b, a), L = d.length(); d.divideScalar(L || 1); return this.terrain.raycast(a, d, L) >= L - 2; }
  enemyFire(d, dist, s = {}) {
    const o = (s.from || d.pos).clone(), sp = s.speed || 210, t = dist / sp, e = dist * (s.spread || .028) / this.threat() + 1.2, a = this.heli.pos.clone().addScaledVector(this.heli.vel, t * .85).add(V(rr(e), rr(e), rr(e))), v = a.sub(o).normalize(); if (s.big) { this.fx.emit(FLASH, o.x, o.y, o.z, 0, 0, 0, .12, 2.4, 4.5, 1, .7, .35, 1); for (let i = 0; i < 8; i++) this.fx.emit(SMOKE, o.x, o.y, o.z, v.x * 12 + rr(3), 1 + rr(2), v.z * 12 + rr(3), 1.4, .5, 3, .4, .38, .35, .5); this.snd.boom(dist * 1.4 + 120); }
    this.bolts.push({ p: o, v: v.multiplyScalar(sp), t: 0, big: s.big, dmg: s.dmg || (d.kind === 'carrier' ? 6 : 4.5) }); if (!s.big) this.snd.burst(.25 / (1 + dist / 200), .16, 1500, 500, 'bandpass');
  }
  hurt(n, from, why = 'Shot down') { const h = this.heli; if (h.dead || h.safe) return; h.hp -= n; this.hurtK = Math.min(1.4, this.hurtK + n / 22); h.shake = Math.min(1.2, h.shake + n / 25); this.snd.hit(); if (from) for (let i = 0; i < 12; i++) this.fx.emit(SPARK, h.pos.x + rr(1), h.pos.y + rr(1), h.pos.z + rr(1), h.vel.x + rr(14), h.vel.y + rr(14), h.vel.z + rr(14), .5, .07, .05, 1, .6, .2, 1); if (h.hp <= 0) this.crash(why); }
  crash(why) { const h = this.heli; if (h.dead) return; h.dead = true; h.hp = 0; h.group.visible = false; this.fx.explosion(h.pos, 2.6, h.vel); this.snd.boom(0); if (!this.free) this.lives--; this.hud.say(why.toUpperCase(), '#ff5a45', 4); this.boomT = 3.6; for (let n = 0; n < 9; n++) this.wrecks.push({ p: h.pos.clone(), v: h.vel.clone().multiplyScalar(.4).add(V(rr(20), 6 + Math.random() * 16, rr(20))), t: 0 }); }

  // weapons
  lead(d) { const s = d.pos.distanceTo(this.heli.pos) / (this.heli.t.mv || 850); return _b.copy(d.vel).sub(this.heli.vel).multiplyScalar(s).add(d.pos).clone(); }
  aimDir(out) { const { yaw, pitch } = this.aim; return out.set(-Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch)); }
  aimRay() { const h = this.heli; return { o: h.pos, d: h.fwd }; }
  weapons(dt) {
    const h = this.heli, I = this.input, ray = this.aimRay(); let best = null, bs = Math.cos(h.fixed ? .30 : .42);
    for (const d of this.drones) { const to = _b.subVectors(d.pos, ray.o), L = to.length(); if (L > 2400) continue; const c = to.dot(ray.d) / L + (d === this.lock ? .008 : 0); if (c > bs) { bs = c; best = d; } }
    if (best !== this.lock) { this.lock = best; this.lockT = 0; } h.aimAt = best;
    if (best && (this.losT = (this.losT || 0) - dt) <= 0) { this.losT = .2; this.los = this.canSee(h.pos, best.pos); }
    if (h.fixed) { this.lockT = best && this.los && best.pos.distanceTo(h.pos) < (h.t.reach || 1100) && this.lead(best).sub(h.pos).normalize().dot(h.fwd) > Math.cos(this.gunCone()) ? 1 : best ? .2 : 0; }
    else if (best && this.los) { const b = this.lockT; this.lockT = Math.min(1, this.lockT + dt / .8); if (b < 1 && this.lockT >= 1) this.snd.beep(1350, .16); else if (this.lockT < 1 && Math.floor(b * 5) !== Math.floor(this.lockT * 5)) this.snd.beep(820, .05, .06); } else this.lockT = 0;

    this.gunT = Math.max(0, (this.gunT || 0) - dt);
    if (I.firing() && h.ammo > 0) while (this.gunT <= 0) {
      this.gunT += 1 / h.t.rate; h.ammo--; const m = h.t.muzzles[h.ammo % h.t.muzzles.length], o = V(...m).applyQuaternion(h.q).add(h.pos), t = V();
      const L = best && this.los ? this.lead(best) : null, D = L ? L.distanceTo(o) : 0;
      if (h.fixed) t.copy(this.lockT >= 1 && L ? L : _b.copy(h.pos).addScaledVector(h.fwd, h.t.meet || 350));       // six guns set to meet 350 m ahead
      else if (L && D < 1300) t.copy(L); else t.copy(h.pos).addScaledVector(h.fwd, 900);     // chin turret is slaved to the locked target
      const sp = h.t.strike ? .0045 : .0035, v = t.sub(o).normalize().add(V(rr(sp), rr(sp), rr(sp))).multiplyScalar(h.t.mv || 850).add(h.vel); this.bullets.push({ p: o, v, t: 0, n: h.ammo }); this.fx.emit(FLASH, o.x, o.y, o.z, h.vel.x, h.vel.y, h.vel.z, .05, h.fixed ? .5 : 1.0, h.fixed ? .9 : 1.7, 1, .7, .35, .8); if (h.t.strike) this.gunSmoke(o, h); else if (!h.fixed || h.ammo % 5 === 0) this.snd.gun(); h.shake = Math.max(h.shake, h.t.strike ? .16 : .05); if (h.ammo <= 0) { this.hud.say('GUN EMPTY: LAND ' + (h.fixed ? 'ON A RUNWAY' : 'ON A HELIPAD') + ' TO REARM', '#ffc24b'); break; }
    }
    if (h.fixed) I.missile();                            // no missiles on this one: swallow the button
    else if (I.missile()) {
      if (!h.msl) this.hud.say('NO MISSILES: LAND ON A HELIPAD TO REARM', '#ffc24b'); else if (!best || this.lockT < 1) this.hud.say('NO LOCK: HOLD THE RETICLE ON A TARGET', '#ffc24b', 1.6);
      else { h.msl--; this.side = -(this.side || 1); const o = V(this.side * 2, -.8, -.5).applyQuaternion(h.q).add(h.pos), mesh = new THREE.Mesh(this.mslGeo ||= new THREE.CylinderGeometry(.07, .09, 2.4, 8).rotateX(Math.PI / 2), this.mslMat ||= new THREE.MeshStandardMaterial({ color: 0xd8dcd8, roughness: .5 })); this.scene.add(mesh); this.missiles.push({ p: o, v: h.vel.clone().addScaledVector(h.fwd, 40), d: best, t: 0, mesh }); this.snd.missile(); }
    }
  }
  // Thirty-millimetre propellant gas: a white cloud bursts from the muzzle, rolls back over the nose and hangs in the air behind.
  gunSmoke(o, h) {
    const fx = this.fx, V = h.vel, f = h.fwd, b = Math.random() / h.t.rate, x = o.x - V.x * b, y = o.y - V.y * b, z = o.z - V.z * b, dim = this.inside ? .4 : 1; this.brrt = true; h.spin = 1; h.vel.addScaledVector(f, -.03);
    for (let i = 0; i < 2; i++) { const k = .80 + Math.random() * .22, w = .92 + Math.random() * .12; fx.emit(SMOKE, x + rr(.3), y + rr(.3), z + rr(.3), V.x * k + f.x * 9 + rr(6), V.y * k + f.y * 9 + rr(6), V.z * k + f.z * 9 + rr(6), .35 + Math.random() * .4, .45, 2.6, w, w * 1.02, w * 1.07, .60 * dim); }      // the puff round the nose
    { const w = .90 + Math.random() * .12, k = .25 + Math.random() * .3; fx.emit(SMOKE, x + rr(.5), y + rr(.5), z + rr(.5), V.x * k + rr(3), V.y * k + rr(3), V.z * k + rr(3), 2.6 + Math.random() * 2.6, .9, 6.5, w, w * 1.02, w * 1.08, .34 * dim); }       // the trail
    fx.emit(FLASH, o.x + f.x * .8, o.y + f.y * .8, o.z + f.z * .8, V.x, V.y, V.z, .04, .5, .9, 1, .62, .28, .5);
  }
  gunCone() { return this.input.touch ? .11 : this.mode === 'beginner' ? .065 : .022; }
  projectiles(dt) {
    const str = [], fx = this.fx, h = this.heli, step = V();
    this.bullets = this.bullets.filter(b => {
      b.t += dt; b.v.y -= 9.8 * dt; const L = step.copy(b.v).multiplyScalar(dt).length(), dir = _a.copy(step).divideScalar(L); let hit = null, hd = L;
      for (const d of this.drones) { if (d.building) { const a = d.ray(b.p, dir, hd); if (a >= 0 && a < hd) { hd = a; hit = d; } continue; } const to = _b.subVectors(d.pos, b.p), a = clamp(to.dot(dir), 0, L), q = to.addScaledVector(dir, -a).length(); if (q < d.k.r * (this.mode === 'beginner' ? 1.35 : 1.05) && a < hd) { hd = a; hit = d; } }
      if (hit) { hit.hp -= h.t.dmg * (h.fixed && hit.ground && !hit.building ? .8 : hit.k.armour || 1); hit.alert = true; if (hit.site) hit.site.drones.forEach(o => { o.alert = true; }); this.hitFlash = .1; const p = _b.copy(b.p).addScaledVector(dir, hd); for (let i = 0; i < 6; i++) fx.emit(SPARK, p.x, p.y, p.z, hit.vel.x + rr(20), hit.vel.y + rr(20), hit.vel.z + rr(20), .4, .09, .05, 1, .7, .3, 1); if (h.t.strike) this.shellHit(p); if (hit.hp <= 0) this.killDrone(hit, true); return false; }
      const rig = this.sea.ray(b.p, dir, L); if (rig >= 0) { const p = _b.copy(b.p).addScaledVector(dir, rig); for (let i = 0; i < 6; i++) fx.emit(SPARK, p.x, p.y, p.z, rr(16), rr(16), rr(16), .4, .09, .05, 1, .7, .3, 1); return false; }
      b.p.add(step); const g = this.terrain.surface(b.p.x, b.p.z, b.p.y);
      if (b.p.y < g) { const wet = g <= WATER + .01, c = wet ? .55 : g > 950 ? .75 : .2; for (let i = 0; i < 4; i++) fx.emit(DUST, b.p.x, g + .3, b.p.z, rr(2), 4 + Math.random() * 7, rr(2), .9, .4, 2.4, c, c, c * .92, .6); if (h.t.strike) this.shellHit(b.p, g, c); return false; }
      if (b.n % 2 === 0) str.push({ a: b.p.clone().addScaledVector(dir, -16), b: b.p, w: .07, c: [16, 7, 1.6] }); return b.t < 2.2;
    });
    this.bolts = this.bolts.filter(b => { b.t += dt; b.p.addScaledVector(b.v, dt); str.push({ a: b.p.clone().addScaledVector(b.v, -.028), b: b.p, w: b.big ? .30 : .16, c: b.big ? [22, 9, 2] : [18, 1.6, .9] }); if (!h.dead && b.p.distanceTo(h.pos) < 3.1) { this.hurt(b.dmg, b.p); return false; } return b.t < 5 && b.p.y > this.terrain.surface(b.p.x, b.p.z, b.p.y); });
    this.missiles = this.missiles.filter(m => {
      m.t += dt; if (!this.drones.includes(m.d)) m.d = null; const s0 = m.v.length(), s = Math.min(270, s0 + 190 * dt), dir = m.v.clone().divideScalar(s0);
      if (m.d && m.t > .15) { const w = _b.copy(m.d.vel).multiplyScalar(m.d.pos.distanceTo(m.p) / Math.max(s, 60)).add(m.d.pos).sub(m.p).normalize(), an = Math.acos(clamp(w.dot(dir), -1, 1)); if (an > 1e-3) dir.lerp(w, Math.min(1, 3.2 * dt / an)).normalize(); }
      m.v.copy(dir).multiplyScalar(s); const n = Math.ceil(s * dt / 1.5); for (let i = 0; i < n; i++) { const k = i / n; fx.emit(SMOKE, m.p.x + m.v.x * dt * k, m.p.y + m.v.y * dt * k, m.p.z + m.v.z * dt * k, rr(1), rr(1), rr(1), 1.6 + Math.random(), .25, 2.1, .62, .62, .64, .5); } m.p.addScaledVector(m.v, dt); fx.emit(FLASH, m.p.x - dir.x * 1.4, m.p.y - dir.y * 1.4, m.p.z - dir.z * 1.4, m.v.x, m.v.y, m.v.z, .05, .8, 1.3, 1, .6, .25, 1);
      m.mesh.position.copy(m.p); m.mesh.lookAt(_a.copy(m.p).add(dir)); let boom = m.t > 9 || this.sea.hit(m.p, m.v, dt) || m.p.y < this.terrain.surface(m.p.x, m.p.z, m.p.y);
      if (m.d && m.d.pos.distanceTo(m.p) < m.d.k.r + s * dt) { const d = m.d; d.hp -= 160; this.hitFlash = .3; if (d.hp <= 0) this.killDrone(d, true); boom = true; }
      if (boom) { fx.explosion(m.p, .9); this.snd.boom(m.p.distanceTo(h.pos)); this.scene.remove(m.mesh); } return !boom;
    });
    this.wrecks = this.wrecks.filter(w => { w.t += dt; w.v.y -= 9.8 * dt; w.p.addScaledVector(w.v, dt); if (Math.random() < dt * 50) { fx.emit(FIRE, w.p.x, w.p.y, w.p.z, 0, 0, 0, .35, .5, .9, 1, 1, 1, .8); fx.emit(SMOKE, w.p.x, w.p.y, w.p.z, rr(1), rr(1), rr(1), 2, .4, 2.6, .07, .07, .07, .6); } return w.t < 4 && w.p.y > this.terrain.surface(w.p.x, w.p.z, w.p.y); });
    fx.streaks(str);
  }

  // High-explosive shells: a flash, a spray of sparks and a tall spurt of earth.
  shellHit(p, g, c) {
    const fx = this.fx, y = g ?? p.y; fx.emit(FLASH, p.x, y + .4, p.z, 0, 0, 0, .09, 1.4, 3, 1, .7, .35, .9); for (let i = 0; i < 4; i++) fx.emit(SPARK, p.x, y + .3, p.z, rr(20), 6 + Math.random() * 18, rr(20), .4 + Math.random() * .4, .08, .05, 1, .6, .25, 1);
    c ??= .32; fx.emit(DUST, p.x, y + .4, p.z, rr(2), 9 + Math.random() * 8, rr(2), 1.6 + Math.random(), .8, 4.8, c * 1.2, c * 1.08, c * .9, .6); if (Math.random() < .12) this.snd.burst(.5 / (1 + p.distanceTo(this.heli.pos) / 300), .35, 700, 70);
  }

  toggleEngine() { const h = this.heli; h.engine = !h.engine; this.hud.say(h.engine ? 'ENGINE START' : 'ENGINE OFF', '#ffc24b', 2); }
  toggleView() { this.cockpit = !this.cockpit; this.look.x = this.look.y = 0; save('view', this.cockpit ? 'cockpit' : 'chase'); this.hud.say(this.cockpit ? 'COCKPIT VIEW' : 'CHASE VIEW', '#eef4f1', 1.5); }
  setupTouch() {
    document.body.classList.add('touch'); noZoom(() => this.resize());
    const T = this.input.touch = new Touch($('touch'), k => { if (this.state !== 'play') return; if (k === 'view') this.toggleView(); if (k === 'pause') this.pause(); if (k === 'centre') { T.recentre(); this.aim.pitch = -.08; this.look.x = this.look.y = 0; this.hud.say('TILT CENTRED', '#eef4f1', 1.2); } if (k === 'engine') this.toggleEngine(); });
    T.useTilt = load('tilt', 'on') === 'on';
    $('hometip').hidden = !!document.documentElement.requestFullscreen || !!navigator.standalone;      // iPhones have no full-screen button
  }
  goMobile() {
    const T = this.input.touch; if (T.useTilt) T.enable();
    const el = document.documentElement;
    if (!document.fullscreenElement && el.requestFullscreen && load('full', 'on') === 'on') this.goFull();
  }
  // Full screen on or off. Where the browser allows it, Esc still pauses the game and holding Esc leaves full screen.
  goFull() { return document.documentElement.requestFullscreen({ navigationUI: 'hide' }).then(() => { if (isTouch) return screen.orientation?.lock?.('landscape'); return navigator.keyboard?.lock?.(['Escape']); }).catch(() => {}); }
  setupFull() {
    const b = $('fullbtn'); b.hidden = !document.documentElement.requestFullscreen || document.fullscreenEnabled === false; let asked = false;
    b.onclick = () => { b.blur(); if (this.state === 'play') this.canvas.focus(); const on = !document.fullscreenElement; save('full', on ? 'on' : 'off'); if (on) this.goFull(); else { asked = true; document.exitFullscreen().catch(() => { asked = false; }); } };
    document.addEventListener('fullscreenchange', () => {
      const on = !!document.fullscreenElement, t = on ? 'Exit full screen' : 'Full screen'; b.classList.toggle('on', on); b.title = t; b.setAttribute('aria-label', t); b.querySelector('span').textContent = t;
      if (!on) { navigator.keyboard?.unlock?.(); if (!asked && !isTouch) this.pause(); asked = false; }       // left with Esc: the player wanted out, so pause as Esc always does
    });
  }
  pauseButton() {                      // desktop; phones have their own in the touch controls
    const b = $('pausebtn'); b.hidden = this.state !== 'play' || !!this.input.touch;
    if (!b.hidden) b.style.left = 30 + 168 * clamp(Math.min(innerWidth / 1280, innerHeight / 720), .72, 1.25) + 'px';     // beside the minimap
    const f = $('fullbtn'), fly = this.state === 'play'; f.classList.toggle('fly', fly); f.classList.toggle('low', !fly && this.state !== 'menu'); if (fly && !b.hidden) f.style.left = parseFloat(b.style.left) + (this.pauseW ||= b.offsetWidth) + 8 + 'px'; else f.style.left = ''; f.style.visibility = fly && this.input.touch ? 'hidden' : '';
  }
  touchUi() {
    const T = this.input.touch; if (!T) return; const play = this.state === 'play'; $('touch').hidden = !play; document.body.classList.toggle('playing', play);
    if (!play) return;
    $('stickR').hidden = T.tilting; $('centre').hidden = !T.tilting; $('bmsl').hidden = !!this.heli.fixed || this.free; $('bfire').hidden = !this.armed && !(this.cargo.on || this.cargo.state === 'air'); this.hud.tools = $('tools').children.length * (Math.max(38, 42 * this.hud.u) + 8) - (T.tilting ? 0 : 50);
    const h = this.heli, set = (e, t) => { if (e.textContent !== t) e.textContent = t; }; $('engine').hidden = h.engine && (this.mode !== 'advanced' || !h.onGround); $('engine').classList.toggle('start', !h.engine); set($('engine'), h.engine ? 'ENGINE OFF' : 'START ENGINE');
    set($('bfire').firstChild, !this.armed ? (h.fixed ? 'DROP' : 'RELEASE') : 'FIRE'); set($('bfire').lastChild, !this.armed ? (h.fixed ? String(this.cargo.parcels) : '') : String(h.ammo)); $('bfire').classList.toggle('low', this.armed && h.ammo < h.t.gun * .1); set($('bmsl').lastChild, String(h.msl || 0)); $('bmsl').classList.toggle('low', !h.msl); $('bmsl').classList.toggle('locked', !!this.lock && this.lockT >= 1 && h.msl > 0);
    $('yaw').classList.toggle('off', this.input.ff > .5); T.paint();
    const [hi, lo] = this.byHand ? ['MAX', 'IDLE'] : ['FAST', 'SLOW']; $('thr').dataset.hi = hi; $('thr').dataset.lo = lo;
    if (T.useTilt && !T.sensorSeen && T.asked && performance.now() - T.asked > 2500 && !this.warnedTilt) { this.warnedTilt = true; this.hud.say('NO MOTION SENSOR: USE THE ON-SCREEN STICK', '#ffc24b', 5); }
  }
  // Keys are too coarse for fine aim: while the guns fire and nobody steers, the nose settles on the target ahead.
  settle(cmd) {
    const h = this.heli, I = this.input, d = this.lock; if (!this.armed || !d || !this.los) return; { const L = _b.subVectors(d.pos, h.pos).length(); cmd.strafe = !!d.ground && L > (h.t.strike ? 420 : 280) && L < (h.t.reach || 1100) && h.agl > 40 && _b.y / L > -.42 && _b.dot(h.fwd) / L > .955; }
    if (I.touch || cmd.slow || h.agl < 40 || !I.firing() || Math.abs(I.turn) > .1 || I.rise() || I.pad()) return;
    const to = this.lead(d).sub(h.pos), L = to.length(); if (L > (h.t.reach || 1100) - 50 || L < 60 || to.divideScalar(L).dot(h.fwd) < .955) return;
    cmd.yaw = this.aim.yaw = Math.atan2(-to.x, -to.z); cmd.pitch = this.aim.pitch = Math.asin(clamp(to.y, -.5, .6));
  }
  planeStep(dt) {
    const h = this.heli, I = this.input, active = this.state === 'play' && !h.dead; let cmd = null, ctl = null; h.sens = I.sens;
    if (!active && h.onGround) { h.animate(dt); if (h.engine) h.rpm = damp(h.rpm, .38, 1, dt); return; }
    if (this.mode === 'beginner' || !active) { cmd = active ? I.planeBeginner(this.aim, dt, h) : { yaw: h.yaw, pitch: .05, speed: 110 }; cmd.floor = this.floor; cmd.bases = this.bases; if (active) this.settle(cmd); if (active) cmd.tunnel = this.tunnelGuide(dt); }
    else { ctl = I.planeAdvanced(dt, h); if (I.hit('KeyI')) this.toggleEngine(); }
    const n = Math.max(1, Math.min(12, Math.ceil(dt * 120))); h.impact = 0; h.shake = damp(h.shake, 0, 3, dt); for (let i = 0; i < n; i++) { h.step(dt / n, ctl, this.ground, cmd); if (h.impact > 9 || h.strike) break; } if (!cmd) h.assist = h.gearDown && !h.onGround ? h.approach(this.bases) : null;
    h.animate(dt); if (!active) return; if (cmd) { I.shown = h.ctl; if (h.evading) this.aim.yaw = h.yaw; h.evading = false; }       // turned away from a mountain: stay on the new heading
    if (h.impact > 9 || h.strike) { this.crash(h.strike ? 'Propeller strike' : 'Crashed'); return; }
    if (h.impact > 4.2) { h.safe = false; this.hurt((h.impact - 4.2) * 11, null, 'Crashed'); this.hud.say('HARD LANDING', '#ffc24b', 2); if (h.dead) return; }
    if (h.pos.y - 1.4 < WATER && this.terrain.height(h.pos.x, h.pos.z) < WATER - .3) { this.crash('Lost in the water'); return; }
    if (h.agl < 26 && h.speed > 14) for (const x of [0, -(h.t.span || 4.4), h.t.span || 4.4]) { _b.set(x, 0, 0).applyQuaternion(h.q).add(h.pos); if (this.forest.hit(_b.x, _b.y, _b.z, 1.3)) { if (this.mode === 'advanced') { this.crash('Flew into the trees'); return; } h.safe = false; this.hurt(dt * 150, h.pos, 'Flew into the trees'); if (h.dead) return; } }
    if (this.bases.hit(h.pos, 3) || this.outposts.hit(h.pos, 3) || this.range?.hit(h.pos, 3)) { this.crash('Hit a building'); return; } if (this.structures(dt)) return;
    if (h.safe && !h.onGround && (this.safeT -= dt) <= 0) h.safe = false;
    // service: stop anywhere on the runway or by the helipad
    if (h.onGround && !this.service && h.speed < 1.5 && this.free && this.cargo.state === 'air' && this.cargo.parcels < 3) this.service = 1;
    const b = this.bases.nearest(h.pos).pad, home = h.onGround && h.speed < 1.5 && (this.bases.onRunway(b, h.pos.x, h.pos.z, 25) || Math.hypot(h.pos.x - b.x, h.pos.z - b.z) < 90);
    if (home && (h.hp < h.t.hp || h.ammo < h.t.gun && this.armed)) { h.hp = Math.min(h.t.hp, h.hp + 18 * dt); h.ammo = Math.min(h.t.gun, h.ammo + Math.ceil(h.t.gun * .2 * dt)); this.service = 1; this.hud.say(this.armed ? 'REPAIRING AND REARMING' : 'REPAIRING', '#8dffb0', .6); }
    else if (home && this.service && this.mode === 'beginner') {        // ground crew tow the aeroplane back to the start of the runway
      this.service = 0; const { hp, ammo } = h, p = this.bases.world(b, -RUNWAY.half + 45, RUNWAY.z, V()); p.y -= .2; h.reset(p, b.yaw, true); h.hp = hp; h.ammo = ammo; h.safe = true; this.safeT = 3; this.aim.yaw = b.yaw; this.aim.pitch = .12; this.camSnap = true; this.hud.say('READY: TOWED TO THE RUNWAY START', '#8dffb0', 4);
    } else if (home) this.service = 0;
    if (h.onGround && h.speed > 12 && !this.bases.onRunway(b, h.pos.x, h.pos.z) && Math.random() < dt * 40) this.fx.emit(DUST, h.pos.x + rr(2), h.pos.y - 1.6, h.pos.z + rr(2), rr(2), 1.5, rr(2), 1.5, .8, 4, .34, .30, .22, .35);
    if (h.hp < h.t.hp * .4 && Math.random() < dt * 60) this.fx.emit(SMOKE, h.pos.x + h.fwd.x * 2, h.pos.y + h.fwd.y * 2, h.pos.z + h.fwd.z * 2, h.vel.x * .3, 1, h.vel.z * .3, 2.6, .5, 3.4, .06, .06, .06, .6);
    if (this.school) this.school.update(dt, this);
  }
  // Beginner mode: the way through a tunnel the player is aiming at.
  tunnelGuide(dt) {
    const h = this.heli; if (h.onGround && h.speed < 3) return this.tun = null;
    const t = this.roads.guide(h.pos, this.aim.yaw, h.fixed ? 900 : 420, h.fixed ? .16 : .3); if (t && !this.tun) this.hud.say('TUNNEL AHEAD: HOLDING THE CENTRE LINE', '#8dffb0', 3); return this.tun = t;
  }
  // Tunnel walls, bridge decks, piers and towers, tested at the tips of the aircraft.
  structures(dt) {
    const h = this.heli; for (const [x, y, z] of h.t.tips ? h.t.tips : h.fixed ? [[0, 0, -3.4], [-5.6, 0, -.3], [5.6, 0, -.3], [0, 1.6, 5.8], [0, 0, 0]] : [[0, 0, -6], [-h.ro.R, h.ro.y - .25, 0], [h.ro.R, h.ro.y - .25, 0], [0, h.ro.y - .25, -h.ro.R], [0, h.ro.y - .65, 8], [0, h.ro.y + .15, 0]]) {
      const q = this.roads.hit(_b.set(x, y, z).applyQuaternion(h.q).add(h.pos)); if (this.sea.hit(_b, h.vel, dt)) { this.crash('Hit an offshore structure'); return true; } if (!q) continue;
      if (q.kind === 'bridge') { if (h.onGround && y < 1) continue; this.crash('Hit a bridge'); return true; }
      if (this.mode === 'advanced' || Math.abs(q.v) > 34 || q.s < 6 || q.s > q.t.L - 6) { this.crash('Hit the tunnel wall'); return true; }
      const c = Math.sign(q.v) * (Math.abs(q.v) > 12 ? 1 : .2), vx = h.vel.x * -q.t.uz + h.vel.z * q.t.ux, k = vx * c > 0 ? -vx * 1.4 : 0;      // beginner: scrape along and get pushed back
      h.vel.x += -q.t.uz * (k - c * 9 * dt); h.vel.z += q.t.ux * (k - c * 9 * dt); if (_b.y > q.y + BORE.wall && h.vel.y > 0) h.vel.y *= -.4; h.safe = false; this.hurt(dt * 45, _b, 'Hit the tunnel wall'); this.fx.emit(SPARK, _b.x, _b.y, _b.z, h.vel.x * .6 + rr(9), rr(9), h.vel.z * .6 + rr(9), .4, .1, .05, 1, .7, .3, 1); return h.dead;
    }
    return false;
  }
  heliStep(dt) {
    const h = this.heli, I = this.input, active = this.state === 'play' && !h.dead; let cmd = null, ctl = null;
    if (h.dead) { if (this.state === 'play' && (this.boomT -= dt) <= 0) { if (this.lives <= 0 && !this.free) this.gameOver(); else this.respawn(); } return; }
    if (h.fixed) { this.planeStep(dt); return; }
    if (!active) cmd = { climb: h.onGround ? -1 : 0, yaw: h.yaw };
    else {
      const auto = this.mode === 'beginner'; ctl = auto ? I.beginner(dt, h) : I.advanced(dt, h); if (I.hit('KeyI')) this.toggleEngine(); this.aim.yaw = h.yaw;
      if (auto && (I.hit('KeyA') || I.hit('KeyD')) && !this.told) { this.told = true; this.hud.say('PEDALS ARE AUTOMATIC: BANK WITH THE LEFT AND RIGHT ARROWS TO TURN', '#ffc24b', 5); }
    }
    if (this.state === 'menu' && !h.engine) { h.animate(dt); return; }
    const n = Math.max(1, Math.min(12, Math.ceil(dt * 120))), sd = dt / n; h.impact = 0; h.shake = damp(h.shake, 0, 3, dt); for (let i = 0; i < n; i++) h.step(sd, ctl, this.ground, cmd); if (ctl?.autoYaw) I.shown.yaw = h.pedal || 0; h.animate(dt); if (!active) return;
    // consequences
    if (h.impact > 9 || h.strike) { this.crash(h.strike ? 'Rotor strike' : 'Crashed'); return; } if (h.impact > 3.6) { h.safe = false; this.hurt((h.impact - 3.6) * 11, null, 'Crashed'); this.hud.say('HARD LANDING', '#ffc24b', 2); if (h.dead) return; }
    if (h.pos.y - 2.2 < WATER && this.terrain.height(h.pos.x, h.pos.z) < WATER - .3 && Math.max(this.bases.deck(h.pos.x, h.pos.z), this.outposts.deck(h.pos.x, h.pos.z)) < 0) { this.crash('Lost in the water'); return; }
    if (h.agl < 22) { const sp = h.vel.length(), cab = this.forest.hit(h.pos.x, h.pos.y, h.pos.z, 1.6), rot = !cab && this.forest.hit(h.pos.x + h.up.x * 2.4, h.pos.y + 2.4, h.pos.z + h.up.z * 2.4, h.ro.R > 8 ? 7.9 : 5.2); if (cab && sp > 14 && this.mode === 'advanced') { this.crash('Flew into the trees'); return; } if (cab || rot) { h.safe = false; this.hurt(dt * (cab ? 45 : 26), h.pos, 'Came down in the trees'); if (Math.random() < .5) this.fx.emit(DUST, h.pos.x + rr(4), h.pos.y + 1, h.pos.z + rr(4), rr(9), rr(5), rr(9), 1.4, .3, .8, .04, .09, .03, .9); if (h.dead) return; } }
    if (this.bases.hit(h.pos, 2.5) || this.outposts.hit(h.pos, 2.5)) { this.crash('Hit a building'); return; } if (this.structures(dt)) return;
    if (h.safe && (this.safeT -= dt) <= 0) h.safe = false;
    // helipad service
    const near = this.bases.nearest(h.pos); if (h.onGround && near.dist < 14 && h.speed < 1 && (h.hp < h.t.hp || !this.free && (h.ammo < h.t.gun || h.msl < h.t.msl))) { h.hp = Math.min(h.t.hp, h.hp + 16 * dt); h.ammo = Math.min(h.t.gun, h.ammo + Math.ceil(h.t.gun * .2 * dt)); this.rearm = (this.rearm || 0) + dt; if (this.rearm > .7 && h.msl < h.t.msl) { h.msl++; this.rearm = 0; this.snd.beep(620, .06); } this.hud.say(this.free ? 'REPAIRING' : 'REPAIRING AND REARMING', '#8dffb0', .6); }
    // rotor wash
    if (h.agl < 22 && h.rpm > .5) { const g = this.ground(h.pos.x, h.pos.z), wet = g <= WATER + .01, deck = near.dist < 16 || this.outposts.deck(h.pos.x, h.pos.z) > 0 || !!this.roads.bore(h.pos.x, h.pos.z, h.pos.y), c = wet ? [.6, .66, .7] : g > 900 ? [.85, .88, .94] : [.34, .30, .22], k = (1 - h.agl / 22) * h.load * h.rpm * (deck ? .25 : 1); let q = 60 * dt * k; while (q > Math.random()) { q--; const a = Math.random() * 6.283, R = 4 + Math.random() * 5, s = 9 + Math.random() * 13, x = h.pos.x + Math.cos(a) * R, z = h.pos.z + Math.sin(a) * R; this.fx.emit(DUST, x, this.ground(x, z) + .4, z, Math.cos(a) * s, 1 + Math.random() * 2, Math.sin(a) * s, 1.3 + Math.random() * 1.2, .9, 5, c[0], c[1], c[2], .32); } }
    if (h.hp < h.t.hp * .4 && Math.random() < dt * 30) this.fx.emit(SMOKE, h.pos.x + rr(.4), h.pos.y + 1.4, h.pos.z + rr(.4), h.vel.x * .3, 1, h.vel.z * .3, 2.6, .5, 3.4, .06, .06, .06, .6);
    if (this.school) this.school.update(dt, this);
  }
  // The mouse, or a finger on the empty screen, looks around the aircraft without steering it. Left alone, the view swings back ahead.
  lookAround(dt, inside) {
    const I = this.input, T = I.touch, L = this.look, h = this.heli, k = T ? .006 : .0045, x = T ? T.look.x : I.mx, y = T ? T.look.y : I.my; if (T) T.look.x = T.look.y = 0; I.mx = I.my = 0;
    L.x -= x * k; L.y = clamp(L.y - y * k * .8, inside ? -.9 : -1.25, .9); if (inside) L.x = clamp(L.x, -2.4, 2.4); else L.x = Math.atan2(Math.sin(L.x), Math.cos(L.x));
    this.lookT = x || y || T?.looking ? 0 : this.lookT + dt;
    if (this.lookT > (I.firing() ? .5 : 2.5) && !(h.onGround && h.speed < 2)) { L.x = damp(L.x, 0, 4, dt); L.y = damp(L.y, 0, 4, dt); }
  }
  cameraStep(dt) {
    const c = this.camera, h = this.heli;
    if (this.state === 'menu') { this.inside = false; if (h.arms) h.arms.visible = !this.free; h.body.visible = true; if (h.tailRotor) h.tailRotor.visible = h.tdisc.visible = true; this.menuT += dt; const a = this.menuT * .07 - .55; const far = 17 * (h.t.far || 1); c.position.set(h.pos.x + Math.cos(a) * far, h.pos.y + 2.2 + Math.sin(a * .6) * 1.2, h.pos.z + Math.sin(a) * far); c.position.y = Math.max(c.position.y, this.ground(c.position.x, c.position.z) + 1.4); _a.copy(h.pos); _a.y += .8; c.up.set(0, 1, 0); c.lookAt(_a); const w = this.canvas.width, k = this.canvas.height; c.setViewOffset(w, k, -.19 * w, 0, w, k); return; }      // makes room for the menu; three.js also takes the camera's aspect from these sizes and keeps it for the flight
    if (c.view?.enabled) c.clearViewOffset();
    if (this.input.hit('KeyV')) this.toggleView();
    let yaw, pitch; if (!this.byHand) { yaw = this.aim.yaw; pitch = this.aim.pitch; } else { let d = h.yaw - this.camYaw; d = Math.atan2(Math.sin(d), Math.cos(d)); this.camYaw += d * (1 - Math.exp(-5 * dt)); yaw = this.camYaw; pitch = clamp(Math.asin(clamp(h.fwd.y, -1, 1)) * .45, -.5, .5) - .10; pitch = this.camPitch = this.camSnap ? pitch : damp(this.camPitch ?? pitch, pitch, 3, dt); }
    const dir = _a.set(-Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch)); c.up.set(0, 1, 0);
    const inside = this.cockpit && !h.dead && !!this.cabin.models[h.type]; this.inside = inside; if (h.arms) h.arms.visible = !inside && !this.free; this.lookAround(dt, inside); const look = this.look, turned = inside ? 0 : smoothstep(0, .6, Math.hypot(look.x, look.y));
    h.body.visible = !inside; if (h.tailRotor) h.tailRotor.visible = h.tdisc.visible = !inside;
    if (inside) {
      // One head direction for the world and the cockpit. The aircraft carries the head; the pilot turns it from there.
      c.position.copy(EYE[h.type]).applyQuaternion(h.q).add(h.pos); this.eye.copy(c.position); const L = this.head;
      if (this.byHand) L.x = L.y = 0;
      else {                                                     // the head follows the aim, part of the way up and down so the panel stays in view
        const a = _b.copy(dir).applyQuaternion(_q.copy(h.q).invert()), k = h.fixed ? .45 : 1;
        L.x = damp(L.x, clamp(Math.atan2(-a.x, -a.z) * k, h.fixed ? -.75 : -1.5, h.fixed ? .75 : 1.5), 14, dt); L.y = damp(L.y, clamp(Math.asin(clamp(a.y, -1, 1)) * (h.fixed ? .45 : .6), -.45, .5), 14, dt);
      }
      c.quaternion.copy(h.q).multiply(_q.setFromEuler(_e.set(clamp(L.y + look.y, -1.2, 1.2) + TILT[h.type], clamp(L.x + look.x, -2.6, 2.6), 0, 'YXZ')));
    } else if (h.fixed && this.mode === 'advanced') {             // chase view that rolls with the aeroplane
      const w = _q.copy(h.q); this.chaseQ ||= new THREE.Quaternion(); if (this.camSnap) { this.chaseQ.copy(w); this.camSnap = false; } else this.chaseQ.slerp(w, 1 - Math.exp(-6 * dt));
      this.chaseQ2 = (this.chaseQ2 || new THREE.Quaternion()).copy(this.chaseQ).multiply(_q.setFromEuler(_e.set(look.y, look.x, 0, 'YXZ')));
      c.position.set(0, lerp(3.6, 1.2, turned), 17 * (h.t.far || 1) + Math.min(5, h.speed * .03)).applyQuaternion(this.chaseQ2).add(h.pos); c.quaternion.copy(this.chaseQ2).multiply(_q.setFromEuler(_e.set(-.06, 0, 0, 'YXZ')));
      const g = this.ground(c.position.x, c.position.z) + 1.4; if (c.position.y < g) c.position.y = g;
    } else {
      // further back with a load, to see it hang
      const sl = this.slingK = this.camSnap ? +this.cargo.on : damp(this.slingK || 0, +this.cargo.on, 1.5, dt), back = (h.fixed ? 17 : 20) * (h.t.far || 1) + Math.min(5, h.speed * .05) + 17 * sl, up = (h.fixed ? 4.2 : 6) + 3 * sl; this.eye.copy(h.pos).addScaledVector(dir, -back).y += up;
      // looking around swings the camera about the aircraft and brings the aircraft to the middle of the picture
      const p2 = clamp(pitch + look.y, -1.35, 1), y2 = yaw + look.x; dir.set(-Math.sin(y2) * Math.cos(p2), Math.sin(p2), -Math.cos(y2) * Math.cos(p2)); const want = _b.copy(h.pos).addScaledVector(dir, -back); want.y += lerp(up, 1, turned); const g = this.ground(want.x, want.z) + 1.6; if (want.y < g) want.y = g;
      this.camOff = this.camOff || V(); const off = want.sub(h.pos); if (this.camSnap) { this.camOff.copy(off); this.camSnap = false; } else this.camOff.lerp(off, 1 - Math.exp(-14 * dt)); c.position.copy(h.pos).add(this.camOff); _c.copy(c.position).addScaledVector(dir, back); _c.y -= 8 * sl; if (turned) _c.lerp(_v.copy(h.pos).setY(h.pos.y + 1 - 5 * sl), turned); c.lookAt(_c);
      if (this.byHand) c.rotateZ(Math.atan2(-V(1, 0, 0).applyQuaternion(h.q).y, 1) * -.25);
    }
    if (!inside) { this.roads.camera(c.position, h.pos); this.sea.camera(c.position, h.pos); }
    const s = h.shake * .02; if (s > 1e-4) { c.rotateX(rr(s)); c.rotateY(rr(s)); } const f = inside ? (c.aspect < 1.2 ? 82 : 72) : 62 + clamp(h.speed - 40, 0, 40) * .2; if (Math.abs(c.fov - f) > .05) { c.fov = damp(c.fov, f, inside ? 12 : 2, dt); c.updateProjectionMatrix(); }
  }
  frame() {
    const now = performance.now(), dt = Math.min(.05, (now - this.last) / 1000), ms = now - this.last; this.last = now; if (this.lost || this.hold) return; if (this.state === 'pause') { if (this.once > 0) { this.once--; this.render(); } return; }                  // paused: draw again only after a change if (this.input.touch && this.state === 'play' && innerHeight > innerWidth) return;   // held upright: wait
    this.autoScale(ms); this.tick(dt); this.render();
  }
  // Only if the player asks for it under Graphics: hold a playable frame rate on slow graphics chips by rendering fewer pixels.
  // Otherwise the resolution is the chosen quality and never changes by itself.
  autoScale(ms) {
    if (!this.adapt) return; if (this.state !== 'play' || document.hidden) { this.autoReset(); return; }
    ms = Math.min(ms, 100); if (this.asHold > 0) { this.asHold -= ms / 1000; return; }
    this.asT += ms / 1000; this.asN++; if (this.asT < 2.5) return;
    const avg = this.asT / this.asN * 1000; this.asT = this.asN = 0; this.asWait = Math.max(0, this.asWait - 2.5); let r = this.res;
    if (avg > 27) {
      if (this.asOff) return;
      if (this.res > .71) {
        if (!this.asFrom) this.asFrom = { res: this.res, ms: avg }; r = Math.max(.7, this.res - .1);
        if (this.asRaised) { this.asWait = this.asBackoff; this.asBackoff = Math.min(160, this.asWait * 2); }   // the last step up was too much
      } else if (this.asFrom && avg > this.asFrom.ms * .92) { r = this.asFrom.res; this.asOff = true; }          // fewer pixels did not help (a 30 Hz limit, or a slow processor): keep the sharp picture
      this.asRaised = false;
    } else {
      this.asFrom = null; const up = Math.min(1, this.res + .1);
      if (!this.asWait && this.res < 1 && avg * (up / this.res) ** 2 < 25.5) { r = up; this.asRaised = true; }    // go back up when the larger picture should still be fast enough
    }
    if (Math.abs(r - this.res) > .01) { this.res = r; this.resize(); }
  }
  // Start measuring afresh: frames drawn in a menu, or just after one, say nothing about the speed of the game.
  autoReset() { this.asT = this.asN = 0; this.asHold = 1.5; }
  tick(dt) {
    this.frameDt = dt; U.uTime.value += dt; this.time += dt; const I = this.input;
    if (this.state === 'play') { if (I.hit('Escape') || I.hit('KeyP')) { this.pause(); return; } if (I.hit('KeyT')) { this.setTime(this.timeI + 1); this.hud.say(TIMES[this.timeI].n, '#eef4f1', 2); } if (I.hit('KeyH')) { this.pause(); return; } }
    this.heliStep(dt); this.cameraStep(dt); this.camera.updateMatrixWorld();
    this.brrt = false; if (this.playing) { if (this.state === 'play') { if (!this.armed) { const f = I.firing(); if (f && !this.wasFire) this.cargo.act(); this.wasFire = f; I.missile(); this.cargo.update(dt); } else if (!this.heli.dead) this.weapons(dt); this.campaign?.update(dt); this.range?.update(dt); this.burn(dt); } for (const d of [...this.drones]) d.update(dt, this); if (this.endless) for (const s of this.sites) if (!s.boss && s.pos.distanceTo(this.heli.pos) > 6500) { s.drones.forEach(d => { this.scene.remove(d.mesh); }); this.drones = this.drones.filter(d => d.site !== s); this.sites = this.sites.filter(o => o !== s); this.newSite(false); break; } }
    this.snd.gau(this.brrt || !!this.snd.gun30 && this.armed && I.firing() && this.heli.ammo > 0 && !this.heli.dead && this.state === 'play'); this.projectiles(dt); this.hurtK = damp(this.hurtK, 0, 2.2, dt); this.hitFlash -= dt; const h = this.heli; this.snd.engine(h.dead ? 0 : h.rpm, clamp(h.fixed ? h.coll : h.load, 0, 1.6), h.speed || 0, h.t.jet ? 'jet' : h.fixed);
    this.fx.u.uSnowAmt.value = damp(this.fx.u.uSnowAmt.value, smoothstep(700, 1000, this.camera.position.y) * (1 - smoothstep(1700, 2000, this.camera.position.y)) * .9, .8, dt); this.fx.snow.visible = this.fx.u.uSnowAmt.value > .02; this.atmo.finalPass.uniforms.uHurt.value = this.hurtK;
  }
  render() {
    const c = this.camera, h = this.heli, s = this.sun; this.r.info.reset(); this.frustum ||= new THREE.Frustum(); this.frustum.setFromProjectionMatrix(this.pm = (this.pm || new THREE.Matrix4()).multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse));
    this.indoor = this.roads.dark(h.pos); this.scene.environmentIntensity = 1 - .65 * this.indoor;
    this.bases.update(h.pos); this.outposts.update(h.pos); this.roads.update(h.pos); this.terrain.update(c, this.frustum); this.forest.update(c.position, this.warm ? 3 : 200); this.warm = true;
    // the shadow map covers the area just ahead of the camera, snapped to texels so shadows do not crawl
    const R = 130, k = s.shadow.camera; if (k.right !== R) { k.left = k.bottom = -R; k.right = k.top = R; k.updateProjectionMatrix(); }
    const f = _a.set(0, 0, -1).applyQuaternion(c.quaternion); f.y = 0; f.normalize(); _b.copy(h.pos).addScaledVector(f, 70); _b.y = Math.min(_b.y, this.terrain.surface(_b.x, _b.z) + 60); const tx = 2 * R / s.shadow.mapSize.x, L = U.uSunDir.value; const X = _c.set(0, 1, 0).cross(L).normalize(), Y = L.clone().cross(X); const a = Math.round(_b.dot(X) / tx) * tx, b = Math.round(_b.dot(Y) / tx) * tx, d = _b.dot(L); s.target.position.set(0, 0, 0).addScaledVector(X, a).addScaledVector(Y, b).addScaledVector(L, d); s.position.copy(s.target.position).addScaledVector(L, 600);
    let over = null;
    if (this.inside && this.state !== 'menu') { this.cabin.update(this.frameDt || .016, this, c, this.atmo.finalPass.uniforms.uExp.value); over = this.cabin; }
    this.fx.flush(); this.atmo.render(this.scene, c, this.fx, over); this.hud.draw(this); this.touchUi(); this.pauseButton();
  }
}

// Advanced mode teaches the real procedure: start, lift to a hover, hold it, transition, approach, land.
class School {
  constructor(h, beginner) {
    this.i = 0; this.prog = 0; this.flew = false; this.craft = h.t.jet ? 'A-10' : 'Mustang'; if (beginner && h.fixed) { this.easy(); return; } if (h.fixed) { this.plane(h.t.jet); return; } const cw = h.ro.spin < 0;
    this.steps = [
      { name: 'START UP', text: ['Press I to start the engine. Keep the collective down (S).', 'Wait for the rotor to reach 100 %.'], ok: h => h.rpm > .97, hold: .3 },
      { name: 'LIFT OFF', text: ['Raise the collective slowly with W until the skids leave the ground.', cw ? 'Torque swings the nose left: hold it straight with right pedal (D).' : 'Torque swings the nose right: hold it straight with left pedal (A).'], ok: h => !h.onGround && h.agl > 1.5, hold: .5 },
      { name: 'HOVER', text: ['Hold 5 to 80 ft with little drift for 5 seconds. Tap the arrow keys for tiny cyclic inputs.', 'Stop drift by tilting against it, then level.'], ok: h => h.agl > 1.5 && h.agl < 25 && h.speed < 3.5, hold: 5 },
      { name: 'TRANSITION', text: ['Ease the cyclic forward (up arrow) and add a little collective.', 'Lift builds up from 10 to 45 kt (translational lift). Go past 60 kt.'], ok: h => h.speed > 31, hold: 1 },
      { name: 'APPROACH', text: ['Return towards a helipad (green marker). Cyclic back to slow down, collective down to descend.', 'Below 20 kt keep the descent under 1,000 fpm, or you sink into your own downwash.'], ok: (h, g) => g.bases.nearest(h.pos).dist < 120 && h.speed < 10, hold: .5, home: true },
      { name: 'LAND', text: ['Come to a hover over the pad, then lower the collective gently.', 'Touch down below 400 fpm without sideways drift, then collective fully down.'], ok: h => h.onGround && h.coll < .15, hold: 1, home: true },
    ];
    if (isTouch) [
      ['Tap START ENGINE. Leave the throttle slider at the bottom.', 'Wait for the rotor to reach 100%.'],
      ['Slide the throttle up a little at a time until the skids leave the ground.', 'Hold the nose straight with the yaw slider.'],
      ['Hold the phone level and stay at 5 to 80 ft for 5 seconds.', 'Tilt gently against any drift.'],
      ['Tilt the top of the phone away to fly forward and add throttle.', 'In forward flight the yaw slider switches off: tilt left or right to turn.'],
      ['Return to a helipad (green marker). Tilt back to slow down,', 'slide the throttle down to descend. Do not drop fast while slow.'],
      ['Hover over the pad and ease the throttle slider down.', 'Keep easing it down until the helicopter settles.'],
    ].forEach((t, i) => { this.steps[i].text = t; });
    if (!beginner) return; const t = isTouch;                                     // the same controls without the pedals, and the engine already runs
    this.steps.shift(); this.steps[0].text = t ? ['Slide the throttle up a little at a time until the skids leave the ground.', 'It stays where you leave it. The nose stays straight by itself.'] : ['Raise the collective slowly with W until the skids leave the ground. S lowers it.', 'It stays where you leave it. The nose stays straight by itself.'];
    this.steps[2].text[1] = t ? 'Go past 60 kt.' : this.steps[2].text[1];
    this.steps.splice(3, 0, { name: 'TURN', text: t ? ['Tilt left or right to bank, and the nose follows.', 'Turn through 90 degrees, then hold the phone level.'] : ['Bank with the left or right arrow, and the nose follows.', 'Turn through 90 degrees, then level with the other arrow.'], ok: (h, g, s) => { s.y0 ??= h.yaw; return !h.onGround && Math.abs(Math.atan2(Math.sin(h.yaw - s.y0), Math.cos(h.yaw - s.y0))) > 1.4; }, hold: .3 });
  }
  // Beginner aeroplanes: short, because the instructor does most of it.
  easy() {
    const t = isTouch, turned = (h, g, s) => { s.y0 ??= h.yaw; return !h.onGround && Math.abs(Math.atan2(Math.sin(h.yaw - s.y0), Math.cos(h.yaw - s.y0))) > 1.4; };
    this.steps = [
      { name: 'TAKE OFF', text: t ? ['Slide the throttle up and leave it there.', `The ${this.craft} keeps to the runway and lifts off by itself.`] : [`Hold W. The ${this.craft} keeps to the runway and lifts off by itself.`, 'Keep holding W to fly fast.'], ok: h => !h.onGround && h.agl > 18, hold: .5 },
      { name: 'CLIMB', text: t ? ['Tilt the top of the phone back, or pull the stick back, to climb.', 'Climb to 500 ft above the ground.'] : ['Hold R to climb. F dives.', 'Climb to 500 ft above the ground.'], ok: h => h.agl > 150, hold: .5 },
      { name: 'TURN', text: t ? ['Tilt the phone left or right, or move the stick sideways, to turn.', 'Turn through 90 degrees.'] : ['Hold A or D to turn. Let go and it flies straight on.', 'Turn through 90 degrees.'], ok: turned, hold: .3 },
      { name: 'APPROACH', text: t ? ['Fly towards a runway (green marker) and line up with it.', 'Then slide the throttle down: it finds the runway by itself.'] : ['Fly towards a runway (green marker) and line up with it.', 'Then hold S: it slows down and finds the runway by itself.'], ok: h => !!h.assist, hold: 1, home: true },
      { name: 'LAND', text: t ? ['Keep the throttle down. Wheels and flaps come out by themselves.', 'It lands and brakes to a stop.'] : ['Keep holding S. Wheels and flaps come out by themselves.', 'It lands and brakes to a stop.'], ok: (h, g) => h.onGround && h.speed < 3 && g.bases.nearest(h.pos).dist < 800, hold: .5, home: true },
    ];
  }
  plane(jet) {
    const t = isTouch; this.steps = [
      { name: 'START UP', text: t ? ['Tap START ENGINE. Leave the throttle slider at the bottom.', 'The brakes hold while the throttle is closed.'] : ['Press I to start the engine. Hold B for the brakes.', 'Look around: the instruments are live in the cockpit (V).'], ok: h => h.engine && h.rpm > .34, hold: 1 },
      { name: 'TAKE-OFF', text: t ? ['Slide the throttle to the top and steer with the yaw slider.', 'Past 100 kt tilt back gently and let it fly off.'] : [jet ? 'Throttle up smoothly with W. Steer with A and D.' : 'Throttle up smoothly with W. The propeller pulls left: hold right rudder (D).', 'Past 100 kt bring the stick back gently (down arrow) and let it fly off.'], ok: h => !h.onGround && h.agl > 18, hold: .5 },
      { name: 'CLEAN UP', text: t ? ['Gear and flaps move by themselves.', 'Climb gently to 500 ft.'] : ['Gear up with G, flaps up with R. Climb gently, never below 120 kt.', 'Pass 500 ft above the ground.'], ok: h => h.gearPos < .1 && h.agl > 150, hold: .5 },
      { name: 'TURN', text: ['Roll into a bank, then pull to bring the nose round.', 'Turn through 90 degrees. If it shudders you are pulling too hard: ease off.'], ok: (h, g, s) => { s.y0 ??= h.yaw; return Math.abs(Math.atan2(Math.sin(h.yaw - s.y0), Math.cos(h.yaw - s.y0))) > 1.5; }, hold: .3 },
      { name: 'APPROACH', text: t ? ['Fly back and line up with a runway (green marker).', 'Slide the throttle down to slow below 150 kt.'] : ['Line up with a runway (green marker). Throttle back below 160 kt.', 'Gear down (G), flaps down (R, twice). Fly through the green gates.'], ok: h => !!h.assist && h.gearPos > .9 && h.speed < 82 && h.agl < 260, hold: 1, home: true },
      { name: 'LAND', text: t ? ['Follow the gates at about 105 kt. Close the throttle over the runway,', 'then tilt back a little and let it settle.'] : ['Follow the gates at about 105 kt. Close the throttle over the runway end,', 'raise the nose and let it settle. Then hold B to stop.'], ok: (h, g) => h.onGround && h.speed < 3 && g.bases.nearest(h.pos).dist < 800, hold: .5, home: true },
    ];
  }
  update(dt, g) {
    const h = g.heli, s = this.steps[this.i]; if (!h.onGround && h.agl > 5) this.flew = true; const ok = (!s.home || this.flew) && s.ok(h, g, s);              // back at a base after a crash does not count as a landing
    this.t = ok ? (this.t || 0) + dt : 0; this.prog = clamp(this.t / s.hold, 0, 1); if (this.prog >= 1) { this.i++; this.t = this.prog = 0; g.snd.beep(990, .12); if (this.i >= this.steps.length) { this.i--; g.schoolDone(); } else g.hud.say(s.name + ' COMPLETE', '#8dffb0', 2); }
  }
}

const game = window.dkill = new Game();
game.init().catch(e => { console.error(e); $('status').textContent = e.message; $('fill').style.background = '#ff5a45'; });
