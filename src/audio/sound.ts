/** All sound is synthesised, so there is nothing to download. */
let ctx: AudioContext | null = null, out: GainNode | null = null, noise: AudioBuffer | null = null, bed: { stop(): void } | null = null, on = true, timer = 0;
function ready(): AudioContext | null {
  if (!on) return null;
  if (!ctx) {
    ctx = new AudioContext(); out = ctx.createGain(); out.gain.value = 0.5; out.connect(ctx.destination);
    noise = ctx.createBuffer(1, ctx.sampleRate * 3, ctx.sampleRate); const d = noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  if (ctx.state === 'suspended') void ctx.resume(); return ctx;
}
function hiss(o: { at?: number; dur: number; f: number; q: number; gain: number; to?: number; type?: BiquadFilterType }) {
  const c = ready(); if (!c) return; const t = c.currentTime + (o.at ?? 0), s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
  s.buffer = noise; f.type = o.type ?? 'bandpass'; f.frequency.setValueAtTime(o.f, t); if (o.to) f.frequency.exponentialRampToValueAtTime(o.to, t + o.dur); f.Q.value = o.q;
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(o.gain, t + Math.min(0.012, o.dur / 4)); g.gain.exponentialRampToValueAtTime(0.0001, t + o.dur); s.connect(f).connect(g).connect(out!); s.start(t, Math.random() * 2); s.stop(t + o.dur + 0.05);
}
function tone(at: number, f0: number, f1: number, dur: number, gain: number, type: OscillatorType = 'sine') {
  const c = ready(); if (!c) return; const t = c.currentTime + at, s = c.createOscillator(), g = c.createGain(); s.type = type; s.frequency.setValueAtTime(f0, t); s.frequency.exponentialRampToValueAtTime(f1, t + dur);
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(gain, t + dur * 0.2); g.gain.exponentialRampToValueAtTime(0.0001, t + dur); s.connect(g).connect(out!); s.start(t); s.stop(t + dur + 0.05);
}
export const sound = {
  set(v: boolean) { on = v; if (!v) { bed?.stop(); bed = null; clearTimeout(timer); void ctx?.suspend(); } },
  snip() { hiss({ dur: 0.035, f: 4200, q: 2, gain: 0.5 }); hiss({ at: 0.055, dur: 0.05, f: 2600, q: 3, gain: 0.6 }); tone(0.055, 1900, 1100, 0.05, 0.08, 'triangle'); },
  pinch() { hiss({ dur: 0.03, f: 3200, q: 2, gain: 0.25 }); },
  crack() { for (let i = 0; i < 4; i++) hiss({ at: i * 0.045 + Math.random() * 0.02, dur: 0.03, f: 900 + Math.random() * 900, q: 4, gain: 0.8 }); },
  wire() { for (let i = 0; i < 5; i++) tone(i * 0.06, 1250 + i * 60, 1000, 0.05, 0.03, 'triangle'); hiss({ dur: 0.32, f: 1500, q: 5, gain: 0.08 }); },
  strip() { hiss({ dur: 0.45, f: 1400, to: 500, q: 1.4, gain: 0.5 }); },
  soil() { for (let i = 0; i < 7; i++) hiss({ at: i * 0.07, dur: 0.09, f: 700 + Math.random() * 500, q: 1, gain: 0.35 }); },
  water() { hiss({ dur: 2.3, f: 2400, to: 1700, q: 0.6, gain: 0.14 }); for (let i = 0; i < 34; i++) { const f = 700 + Math.random() * 1500; tone(Math.random() * 2.2, f, f * 1.5, 0.05, 0.02); } },
  chime() { tone(0, 523, 522, 1.6, 0.09); tone(0.12, 784, 783, 1.8, 0.06); tone(0.3, 1046, 1045, 2, 0.04); },
  ambient(kind: 'garden' | 'quiet') {
    bed?.stop(); bed = null; clearTimeout(timer); const c = ready(); if (!c || kind === 'quiet') return;
    const s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(), l = c.createOscillator(), lg = c.createGain(); s.buffer = noise; s.loop = true; f.type = 'lowpass'; f.frequency.value = 420; g.gain.value = 0.035; l.frequency.value = 0.09; lg.gain.value = 0.018; l.connect(lg).connect(g.gain); s.connect(f).connect(g).connect(out!); s.start(); l.start();
    bed = { stop() { s.stop(); l.stop(); } };
    const bird = () => { if (!document.hidden) { const b = 2300 + Math.random() * 1700, n = 2 + Math.floor(Math.random() * 4); for (let i = 0; i < n; i++) tone(i * (0.12 + Math.random() * 0.05), b * (1 + Math.random() * 0.12), b * (0.85 + Math.random() * 0.35), 0.09, 0.012 + Math.random() * 0.012); } timer = window.setTimeout(bird, 5000 + Math.random() * 14000); };
    timer = window.setTimeout(bird, 3000);
  },
};
