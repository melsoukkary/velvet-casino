// Draws the rising crash curve: starfield, glowing line, rocket with a flame trail, explosion.
// Shared by Crash and Live Crash. Call draw() every frame; it keeps its own clock.
import { reduced } from './fx.js';

const TAU = Math.PI * 2;
const COLORS = { run: '#f5c542', crash: '#ef4444', cash: '#22c55e' };

export function makeGraph(canvas, K) {
  const g = canvas.getContext('2d');
  const stars = Array.from({ length: 70 }, () => ({ x: Math.random(), y: Math.random(), z: 0.25 + Math.random() * 0.75 }));
  let W = 0, H = 0;
  let parts = [];
  let last = performance.now();
  let lastPhase = '';
  let phaseAt = 0;
  let emit = 0;

  function resize() {
    const dpr = Math.min(2, devicePixelRatio || 1);
    W = canvas.clientWidth; H = canvas.clientHeight;
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  // phase: 'idle' | 'run' | 'crash' | 'cash'. mult = value at the tip of the curve.
  function draw(phase, mult = 1) {
    const now = performance.now();
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    if (canvas.clientWidth !== W || canvas.clientHeight !== H) resize();
    if (!W || !H) return;
    const calm = reduced();
    if (phase !== lastPhase) { lastPhase = phase; phaseAt = now; if (phase === 'idle' || phase === 'run') parts = []; }
    const since = (now - phaseAt) / 1000;
    const elapsed = phase === 'idle' ? 0 : Math.max(0, Math.log(Math.max(1, mult)) / K);
    const speed = calm || phase === 'crash' ? 0 : phase === 'run' ? 0.06 + Math.min(0.9, Math.log(Math.max(1, mult)) * 0.22) : 0.015;

    g.save();
    if (phase === 'crash' && since < 0.45 && !calm) { const p = (1 - since / 0.45) * 12; g.translate((Math.random() - 0.5) * p, (Math.random() - 0.5) * p); }
    g.clearRect(-20, -20, W + 40, H + 40);

    // Stars drift down-left faster as the multiplier climbs, stretching into streaks.
    g.strokeStyle = '#fff'; g.lineCap = 'round';
    for (const s of stars) {
      s.x -= speed * s.z * dt * 0.8; s.y += speed * s.z * dt * 0.5;
      if (s.x < 0) { s.x += 1; s.y = Math.random(); }
      if (s.y > 1) { s.y -= 1; s.x = Math.random(); }
      const len = speed * s.z * 26;
      g.globalAlpha = 0.12 + s.z * 0.38; g.lineWidth = s.z * 1.7;
      g.beginPath(); g.moveTo(s.x * W, s.y * H); g.lineTo(s.x * W + len + 0.1, s.y * H - len * 0.62); g.stroke();
    }
    g.globalAlpha = 1;

    const maxT = Math.max(10000, elapsed * 1.15);
    const maxM = Math.max(2, mult * 1.2);
    const X = (t) => 44 + (t / maxT) * (W - 84);
    const Y = (m) => H - 30 - ((m - 1) / (maxM - 1)) * (H - 70);
    g.strokeStyle = 'rgba(255,255,255,.07)'; g.lineWidth = 1;
    g.fillStyle = 'rgba(255,255,255,.4)'; g.font = '11px system-ui';
    // A "nice" step keeps the grid readable at any multiplier.
    const raw = (maxM - 1) / 5, pow = Math.pow(10, Math.floor(Math.log10(raw)));
    const stepM = [1, 2, 5, 10].map((k) => k * pow).find((v) => v >= raw);
    for (let i = 0, m = 1; m <= maxM && i < 12; i++, m = 1 + i * stepM) { g.beginPath(); g.moveTo(44, Y(m)); g.lineTo(W - 20, Y(m)); g.stroke(); g.fillText((stepM < 1 ? m.toFixed(1) : Math.round(m)) + 'x', 6, Y(m) + 4); }

    if (phase !== 'idle') {
      const color = COLORS[phase];
      const tx = X(elapsed), ty = Y(mult);
      g.beginPath(); g.moveTo(X(0), Y(1));
      for (let i = 1; i <= 70; i++) { const t = (elapsed * i) / 70; g.lineTo(X(t), Y(Math.exp(K * t))); }
      // Cheap glow: wide translucent strokes under the bright line.
      g.lineJoin = 'round'; g.lineCap = 'round'; g.strokeStyle = color;
      g.globalAlpha = 0.12; g.lineWidth = 18; g.stroke();
      g.globalAlpha = 0.25; g.lineWidth = 9; g.stroke();
      g.globalAlpha = 1; g.lineWidth = 4; g.stroke();
      g.lineTo(tx, Y(1)); g.closePath();
      const grad = g.createLinearGradient(0, ty, 0, H);
      grad.addColorStop(0, color + '55'); grad.addColorStop(1, color + '00');
      g.fillStyle = grad; g.fill();

      // Direction of travel at the tip.
      const dy = Y(Math.exp(K * (elapsed + 100))) - ty, dx = X(elapsed + 100) - tx;
      const ang = Math.atan2(dy, dx);
      if (phase === 'run' && !calm) {
        emit += dt * 90;
        while (emit > 1) {
          emit--;
          const a = ang + Math.PI + (Math.random() - 0.5) * 0.7, v = 60 + Math.random() * 130;
          parts.push({ x: tx - Math.cos(ang) * 12, y: ty - Math.sin(ang) * 12, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: 0.5, max: 0.5, r: 2 + Math.random() * 4, hue: 48 - Math.random() * 34 });
        }
      }
      if (phase === 'crash' && since < 0.1 && !parts.boom && !calm) {
        for (let i = 0; i < 70; i++) { const a = Math.random() * TAU, v = 60 + Math.random() * 420; const l = 0.5 + Math.random() * 0.8; parts.push({ x: tx, y: ty, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: l, max: l, r: 2 + Math.random() * 6, hue: Math.random() * 48 }); }
        parts.boom = true;
      }
      const boom = parts.boom;
      for (const p of parts) {
        p.life -= dt; if (p.life <= 0) continue;
        p.vx *= Math.exp(-2.2 * dt); p.vy = p.vy * Math.exp(-2.2 * dt) + 60 * dt;
        p.x += p.vx * dt; p.y += p.vy * dt;
        const k = p.life / p.max;
        g.globalAlpha = k; g.fillStyle = `hsl(${p.hue} 100% ${45 + k * 30}%)`;
        g.beginPath(); g.arc(p.x, p.y, p.r * k + 0.4, 0, TAU); g.fill();
      }
      g.globalAlpha = 1;
      parts = parts.filter((p) => p.life > 0);
      parts.boom = boom;

      if (phase === 'crash') {
        if (since < 0.6 && !calm) { g.globalAlpha = 1 - since / 0.6; g.strokeStyle = '#fde68a'; g.lineWidth = 8 * (1 - since / 0.6); g.beginPath(); g.arc(tx, ty, 20 + since * 190, 0, TAU); g.stroke(); g.globalAlpha = 1; }
      } else {
        g.save();
        // The rocket emoji points up and to the right, so turn it to follow the curve.
        g.translate(tx, ty); g.rotate(ang + Math.PI / 4 + (phase === 'run' && !calm ? Math.sin(now / 60) * 0.05 : 0));
        g.font = '34px system-ui'; g.textAlign = 'center'; g.textBaseline = 'middle';
        g.fillText('🚀', 0, 0);
        g.restore();
      }
    }
    g.restore();
  }
  return { resize, draw };
}
