// All sound is synthesised with Web Audio.
export class Sound {
  start() {
    if (this.c) { this.c.resume(); return; }
    const c = this.c = new (window.AudioContext || window.webkitAudioContext)(); this.out = c.createGain(); this.out.gain.value = .5; const cp = c.createDynamicsCompressor(); this.out.connect(cp).connect(c.destination);
    const n = this.noise = c.createBuffer(1, c.sampleRate * 2, c.sampleRate), d = n.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    const src = () => { const s = c.createBufferSource(); s.buffer = n; s.loop = true; s.start(); return s; };
    this.rot = c.createGain(); this.rot.gain.value = 0; this.lp = c.createBiquadFilter(); this.lp.type = 'lowpass'; this.lp.frequency.value = 260; this.chop = c.createGain(); this.chop.gain.value = .5; this.lfo = c.createOscillator(); this.lfo.type = 'sawtooth'; const lg = c.createGain(); lg.gain.value = .5;
    this.lfo.connect(lg).connect(this.chop.gain); this.lfo.start(); src().connect(this.lp).connect(this.chop).connect(this.rot).connect(this.out);
    this.tur = c.createGain(); this.tur.gain.value = 0; this.tb = c.createBiquadFilter(); this.tb.type = 'bandpass'; this.tb.Q.value = 9; src().connect(this.tb).connect(this.tur).connect(this.out);
  }
  engine(rpm, load, speed, prop) { if (!this.c) return; const t = this.c.currentTime; this.rot.gain.setTargetAtTime(rpm * rpm * (.55 + .35 * load), t, .1); this.lfo.frequency.setTargetAtTime(prop ? 8 + rpm * 92 : 1 + rpm * 19, t, .1); this.lp.frequency.setTargetAtTime(prop ? 260 + 420 * load + speed * 2 : 160 + 130 * load + speed * 2.5, t, .1); this.tur.gain.setTargetAtTime(rpm * (prop ? .30 : .16), t, .1); this.tb.frequency.setTargetAtTime(prop ? 70 + rpm * 190 : 300 + rpm * 2700, t, .1); }
  mute(m) { if (this.c) this.out.gain.setTargetAtTime(m ? 0 : .5, this.c.currentTime, .05); }
  burst(vol, dur, f0, f1, type = 'lowpass') { if (!this.c || vol < .004) return; const c = this.c, t = c.currentTime, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(); s.buffer = this.noise; f.type = type; f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(f1, t + dur); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(.0008, t + dur); s.connect(f).connect(g).connect(this.out); s.start(t, Math.random()); s.stop(t + dur); }
  beep(f, dur = .07, vol = .12, type = 'square') { if (!this.c) return; const c = this.c, t = c.currentTime, o = c.createOscillator(), g = c.createGain(); o.type = type; o.frequency.value = f; g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(.001, t + dur); o.connect(g).connect(this.out); o.start(); o.stop(t + dur); }
  gun() { this.burst(.42, .09, 2600, 300); } boom(d) { const v = 1 / (1 + d / 260); this.burst(1.5 * v, 1.7, 900 * v + 160, 40); } hit() { this.burst(.5, .14, 1800, 200, 'bandpass'); } missile() { this.burst(.8, 1.3, 3200, 300, 'bandpass'); }
}
