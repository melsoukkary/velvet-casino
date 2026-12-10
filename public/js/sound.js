// Synthesized sound effects with the Web Audio API: no audio files to download.
let ctx = null;
let enabled = localStorage.getItem('vc_sound') !== 'off';

function ac() {
  if (!ctx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
  }
  if (ctx.state === 'suspended') ctx.resume();
  return ctx;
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
  o.connect(g).connect(a.destination);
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
  src.connect(g).connect(a.destination);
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
  click: () => tone(660, 0.05, { type: 'triangle', vol: 0.08 }),
  chip: () => { tone(1400, 0.04, { type: 'square', vol: 0.04 }); tone(1800, 0.04, { type: 'square', vol: 0.03, delay: 0.03 }); },
  card: () => noise(0.06, 0.12),
  tick: () => tone(1200, 0.025, { type: 'square', vol: 0.03 }),
  peg: () => tone(900 + Math.random() * 600, 0.04, { type: 'sine', vol: 0.05 }),
  spin: () => tone(220, 0.35, { type: 'sawtooth', vol: 0.04, slide: 300 }),
  reelStop: () => tone(180, 0.08, { type: 'square', vol: 0.06 }),
  gem: () => { tone(988, 0.08, { type: 'triangle' }); tone(1319, 0.12, { type: 'triangle', delay: 0.06 }); },
  boom: () => { noise(0.5, 0.35); tone(120, 0.5, { type: 'sawtooth', vol: 0.15, slide: -80 }); },
  lose: () => { tone(330, 0.15, { type: 'triangle' }); tone(247, 0.25, { type: 'triangle', delay: 0.14 }); },
  win: () => [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.16, { type: 'triangle', delay: i * 0.08 })),
  bigWin: () => [523, 659, 784, 1047, 784, 1047, 1319].forEach((f, i) => tone(f, 0.2, { type: 'triangle', vol: 0.14, delay: i * 0.09 })),
  cashout: () => { tone(880, 0.1, { type: 'triangle' }); tone(1320, 0.18, { type: 'triangle', delay: 0.08 }); },
  coin: () => [1, 2, 3, 4, 5, 6].forEach((_, i) => tone(1600 - i * 80, 0.04, { type: 'square', vol: 0.03, delay: i * 0.05 })),
  hop: () => tone(520, 0.09, { type: 'triangle', vol: 0.09, slide: 380 }),
  honk: () => { tone(392, 0.18, { type: 'square', vol: 0.06 }); tone(330, 0.22, { type: 'square', vol: 0.06, delay: 0.16 }); },
  whoosh: () => noise(0.35, 0.18),
  pump: () => { noise(0.12, 0.08); tone(160, 0.14, { type: 'sine', vol: 0.06, slide: 120 }); },
  pop: () => { noise(0.25, 0.4); tone(90, 0.2, { type: 'square', vol: 0.12, slide: -40 }); },
  scratch: () => noise(0.05, 0.05),
  flip: () => { noise(0.05, 0.1); tone(700, 0.05, { type: 'triangle', vol: 0.05, delay: 0.03 }); },
  achievement: () => [784, 988, 1175, 1568].forEach((f, i) => tone(f, 0.22, { type: 'sine', vol: 0.12, delay: i * 0.1 })),
};
