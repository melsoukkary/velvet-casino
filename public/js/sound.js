// Synthesized sound effects with the Web Audio API: no audio files to download.
// Nothing ever plays before the player has clicked or tapped something on the page, and a master
// volume (60% unless they change it) keeps every effect gentle.
let ctx = null;
let enabled = localStorage.getItem('vc_sound') !== 'off';
const savedVol = localStorage.getItem('vc_volume');
let volume = savedVol !== null && Number.isFinite(Number(savedVol)) ? Math.min(1, Math.max(0, Number(savedVol))) : 0.6;
let master = null;

function ac() {
  if (navigator.userActivation && !navigator.userActivation.hasBeenActive) return null; // no autoplay
  if (!ctx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
  }
  if (ctx.state === 'suspended') ctx.resume();
  return ctx;
}

// Everything runs through one bus: a touch of room reverb, then a compressor so that a
// busy moment sounds full instead of distorted.
let bus = null;
function out(a) {
  if (bus) return bus;
  master = a.createGain();
  master.gain.value = volume;
  master.connect(a.destination);
  const comp = a.createDynamicsCompressor();
  comp.threshold.value = -16; comp.ratio.value = 5; comp.attack.value = 0.004; comp.release.value = 0.2;
  comp.connect(master);
  const len = Math.floor(a.sampleRate * 1.3), ir = a.createBuffer(2, len, a.sampleRate);
  for (let ch = 0; ch < 2; ch++) { const d = ir.getChannelData(ch); for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3.2); }
  const rev = a.createConvolver(); rev.buffer = ir;
  const wet = a.createGain(); wet.gain.value = 0.16;
  bus = a.createGain();
  bus.connect(comp); bus.connect(rev); rev.connect(wet); wet.connect(comp);
  return bus;
}

// A struck bell: a few partials that fade at different speeds.
function bell(freq, dur = 0.9, vol = 0.1, delay = 0) {
  [[1, 1, 1], [2.01, 0.5, 0.7], [3.02, 0.26, 0.45], [4.98, 0.12, 0.25]].forEach(([m, v, d]) => tone(freq * m, dur * d, { vol: vol * v, delay }));
}

function tone(freq, dur = 0.1, { type = 'sine', vol = 0.12, delay = 0, slide = 0 } = {}) {
  if (!enabled) return;
  const a = ac();
  if (!a) return;
  const t = a.currentTime + delay;
  const o = a.createOscillator();
  const g = a.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, t);
  if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(30, freq + slide), t + dur);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(vol, t + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(out(a));
  o.start(t);
  o.stop(t + dur + 0.02);
}

function noise(dur = 0.2, vol = 0.2, delay = 0) {
  if (!enabled) return;
  const a = ac();
  if (!a) return;
  const len = Math.floor(a.sampleRate * dur);
  const buf = a.createBuffer(1, len, a.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
  const src = a.createBufferSource();
  const g = a.createGain();
  g.gain.value = vol;
  src.buffer = buf;
  src.connect(g).connect(out(a));
  src.start(a.currentTime + delay);
}

export const sound = {
  get enabled() { return enabled; },
  toggle() {
    enabled = !enabled;
    localStorage.setItem('vc_sound', enabled ? 'on' : 'off');
    if (enabled) this.click();
    return enabled;
  },
  get volume() { return volume; },
  setVolume(v) {
    volume = Math.min(1, Math.max(0, Number(v) || 0));
    localStorage.setItem('vc_volume', String(volume));
    if (master && ctx) master.gain.setTargetAtTime(volume, ctx.currentTime, 0.03);
  },
  click: () => tone(660, 0.05, { type: 'triangle', vol: 0.08 }),
  chip: () => { tone(1400, 0.04, { type: 'square', vol: 0.04 }); tone(1800, 0.04, { type: 'square', vol: 0.03, delay: 0.03 }); },
  card: () => noise(0.06, 0.12),
  tick: () => tone(1200, 0.025, { type: 'square', vol: 0.03 }),
  peg: () => tone(900 + Math.random() * 600, 0.04, { type: 'sine', vol: 0.05 }),
  spin: () => tone(220, 0.35, { type: 'sawtooth', vol: 0.04, slide: 300 }),
  reelStop: () => { tone(150, 0.12, { vol: 0.2, slide: -70 }); noise(0.05, 0.16); tone(1250, 0.03, { type: 'triangle', vol: 0.03 }); },
  gem: () => { bell(988, 0.5, 0.07); bell(1319, 0.7, 0.08, 0.06); },
  count: (k) => tone(620 + k * 760, 0.05, { type: 'triangle', vol: 0.05 }), // pitch climbs with the counter
  tier: (t) => { noise(0.5, 0.16); tone(82, 0.6, { vol: 0.3, slide: -30 }); [0, 4, 7, 12].forEach((s, i) => bell(523 * Math.pow(2, (s + t * 2) / 12), 1.3, 0.09, i * 0.05)); },
  boom: () => { noise(0.7, 0.34); tone(110, 0.7, { vol: 0.4, slide: -75 }); tone(190, 0.25, { type: 'sawtooth', vol: 0.08, slide: -120 }); },
  lose: () => { tone(330, 0.15, { type: 'triangle' }); tone(247, 0.25, { type: 'triangle', delay: 0.14 }); },
  win: () => [523, 659, 784, 1047].forEach((f, i) => bell(f, 0.8, 0.09, i * 0.075)),
  bigWin: () => { tone(65, 0.9, { vol: 0.3, slide: -20 }); noise(0.6, 0.12); [523, 659, 784, 1047, 784, 1047, 1319, 1568].forEach((f, i) => bell(f, 1.2, 0.1, i * 0.09)); [262, 330, 392].forEach((f) => tone(f, 1.6, { type: 'triangle', vol: 0.05, delay: 0.7 })); },
  cashout: () => { noise(0.04, 0.1); bell(880, 0.6, 0.09); bell(1320, 0.9, 0.1, 0.08); bell(1760, 1, 0.06, 0.16); },
  coin: () => [1, 2, 3, 4, 5, 6].forEach((_, i) => tone(1600 - i * 80, 0.04, { type: 'square', vol: 0.03, delay: i * 0.05 })),
  hop: () => tone(520, 0.09, { type: 'triangle', vol: 0.09, slide: 380 }),
  honk: () => { tone(392, 0.18, { type: 'square', vol: 0.06 }); tone(330, 0.22, { type: 'square', vol: 0.06, delay: 0.16 }); },
  whoosh: () => noise(0.35, 0.18),
  pump: () => { noise(0.12, 0.08); tone(160, 0.14, { type: 'sine', vol: 0.06, slide: 120 }); },
  pop: () => { noise(0.25, 0.4); tone(90, 0.2, { type: 'square', vol: 0.12, slide: -40 }); },
  scratch: () => noise(0.05, 0.05),
  flip: () => { noise(0.05, 0.1); tone(700, 0.05, { type: 'triangle', vol: 0.05, delay: 0.03 }); },
  achievement: () => [784, 988, 1175, 1568].forEach((f, i) => bell(f, 1, 0.1, i * 0.1)),
};
