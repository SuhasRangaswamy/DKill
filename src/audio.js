// All sound is synthesised with Web Audio.
export class Sound {
  start() {
    if (this.c) { this.c.resume(); return; }
    const c = this.c = new (window.AudioContext || window.webkitAudioContext)(); this.out = c.createGain(); this.out.gain.value = .5; const cp = c.createDynamicsCompressor(); this.out.connect(cp).connect(c.destination);
    const n = this.noise = c.createBuffer(1, c.sampleRate * 2, c.sampleRate), d = n.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    const src = () => { const s = c.createBufferSource(); s.buffer = n; s.loop = true; s.start(); return s; };
    this.rot = c.createGain(); this.rot.gain.value = 0; this.lp = c.createBiquadFilter(); this.lp.type = 'lowpass'; this.lp.frequency.value = 260; this.chop = c.createGain(); this.chop.gain.value = .5; this.lfo = c.createOscillator(); this.lfo.type = 'sawtooth'; const lg = this.lg = c.createGain(); lg.gain.value = .5;
    this.lfo.connect(lg).connect(this.chop.gain); this.lfo.start(); src().connect(this.lp).connect(this.chop).connect(this.rot).connect(this.out);
    this.tur = c.createGain(); this.tur.gain.value = 0; this.tb = c.createBiquadFilter(); this.tb.type = 'bandpass'; this.tb.Q.value = 9; src().connect(this.tb).connect(this.tur).connect(this.out);
    // the swish of the blades, chopped like the thump: small speakers cannot play the thump alone
    this.sw = c.createGain(); this.sw.gain.value = 0; this.sb = c.createBiquadFilter(); this.sb.type = 'bandpass'; this.sb.Q.value = .8; this.sb.frequency.value = 520; src().connect(this.sb).connect(this.sw).connect(this.chop);
  }
  // The A-10's gun: 65 shots a second run together into one deep, tearing growl. Built once as a loop of overlapping blasts.
  brrt() {
    if (this.gl) return; const c = this.c, R = c.sampleRate, N = R * 2, b = c.createBuffer(1, N, R), d = b.getChannelData(0), n = this.noise.getChannelData(0);
    for (let i = 0; i < 130; i++) {
      const at = Math.round((i + (Math.random() - .5) * .10) * R / 65), k = .8 + Math.random() * .4, o = Math.random() * R | 0, f = 118 + Math.random() * 16; let lp = 0, lo = 0;
      for (let j = 0; j < R * .05; j++) { const t = j / R, w = n[(o + j) % N] * .55 + n[(9000 + j) % N] * .85; lp += (w - lp) * .42; lo += (w - lo) * .06; d[(at + j + N) % N] += k * (lp * 3.4 * Math.exp(-t * 170) + lo * 3.2 * Math.exp(-t * 80) + Math.sin(6.283 * f * t * (1 - t * 5)) * .42 * Math.exp(-t * 75)); }
    }
    for (let j = 0; j < N; j++) d[j] = Math.tanh(d[j] * 1.5) * .8;
    const s = this.gs = c.createBufferSource(), low = c.createBiquadFilter(), top = c.createBiquadFilter(); s.buffer = b; s.loop = true; low.type = 'peaking'; low.frequency.value = 130; low.gain.value = 3; low.Q.value = .8; top.type = 'lowpass'; top.frequency.value = 5200; this.gl = c.createGain(); this.gl.gain.value = 0; s.connect(low).connect(top).connect(this.gl).connect(this.out); s.start();
  }
  gau(on) {
    if (!this.c || !on && !this.gun30) return; this.brrt(); const t = this.c.currentTime, g = this.gl.gain, r = this.gs.playbackRate;
    if (on && !this.gun30) { this.gunAt = t; g.cancelScheduledValues(t); g.setTargetAtTime(1.05, t, .018); r.cancelScheduledValues(t); r.setValueAtTime(.72, t); r.linearRampToValueAtTime(1, t + .28); }
    else if (!on) { g.cancelScheduledValues(t); g.setTargetAtTime(0, t, .03); r.cancelScheduledValues(t); r.setValueAtTime(1, t); r.linearRampToValueAtTime(.8, t + .15); const k = Math.min(1, .35 + (t - this.gunAt) * .5); this.burst(.75 * k, 2.4, 620, 45); this.burst(.22 * k, .5, 1700, 260, 'bandpass'); }          // the echo rolls on
    this.gun30 = on;
  }
  // Aeroplanes have an engine sound. Helicopters have the rotor only, and it is there at idle too.
  engine(rpm, load, speed, prop) { if (!this.c) return; const t = this.c.currentTime;
    this.lg.gain.setTargetAtTime(prop === 'jet' ? .04 : .5, t, .1); this.chop.gain.setTargetAtTime(prop === 'jet' ? .9 : .5, t, .1); this.tb.Q.setTargetAtTime(prop === 'jet' ? 22 : 9, t, .1);
    this.sw.gain.setTargetAtTime(prop ? 0 : .85 + .1 * load, t, .1);
    if (!prop) { this.rot.gain.setTargetAtTime(Math.min(1, rpm * 1.15) * (.95 + .15 * load), t, .1); this.lfo.frequency.setTargetAtTime(1 + rpm * 19, t, .1); this.lp.frequency.setTargetAtTime(240 + 80 * load + speed * 2.5, t, .1); this.sb.frequency.setTargetAtTime(380 + rpm * 180 + load * 120 + speed * 3, t, .1); this.tur.gain.setTargetAtTime(0, t, .1); return; }
    if (prop === 'jet') { this.rot.gain.setTargetAtTime(rpm * (.32 + .5 * load), t, .15); this.lfo.frequency.setTargetAtTime(22, t, .1); this.lp.frequency.setTargetAtTime(240 + 620 * load + speed * 3.2, t, .15); this.tur.gain.setTargetAtTime(rpm * .5, t, .15); this.tb.frequency.setTargetAtTime(500 + rpm * 1500 + load * 260, t, .2); return; }
    this.rot.gain.setTargetAtTime(rpm * rpm * (.55 + .35 * load), t, .1); this.lfo.frequency.setTargetAtTime(8 + rpm * 92, t, .1); this.lp.frequency.setTargetAtTime(260 + 420 * load + speed * 2, t, .1); this.tur.gain.setTargetAtTime(rpm * .30, t, .1); this.tb.frequency.setTargetAtTime(70 + rpm * 190, t, .1); }
  mute(m) { if (this.c) this.out.gain.setTargetAtTime(m ? 0 : .5, this.c.currentTime, .05); }
  burst(vol, dur, f0, f1, type = 'lowpass') { if (!this.c || vol < .004) return; const c = this.c, t = c.currentTime, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(); s.buffer = this.noise; f.type = type; f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(f1, t + dur); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(.0008, t + dur); s.connect(f).connect(g).connect(this.out); s.start(t, Math.random()); s.stop(t + dur); }
  beep(f, dur = .07, vol = .12, type = 'square') { if (!this.c) return; const c = this.c, t = c.currentTime, o = c.createOscillator(), g = c.createGain(); o.type = type; o.frequency.value = f; g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(.001, t + dur); o.connect(g).connect(this.out); o.start(); o.stop(t + dur); }
  gun() { this.burst(.42, .09, 2600, 300); } boom(d) { const v = 1 / (1 + d / 260); this.burst(1.5 * v, 1.7, 900 * v + 160, 40); } hit() { this.burst(.5, .14, 1800, 200, 'bandpass'); } missile() { this.burst(.8, 1.3, 3200, 300, 'bandpass'); }
}
