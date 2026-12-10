// Draws the rising crash curve. Shared by Live Crash.
export function makeGraph(canvas, K) {
  const g = canvas.getContext('2d');
  function resize() {
    const dpr = Math.min(2, devicePixelRatio || 1);
    canvas.width = canvas.clientWidth * dpr;
    canvas.height = canvas.clientHeight * dpr;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  function draw(elapsed, mult, color, icon = '🚀') {
    const W = canvas.clientWidth, H = canvas.clientHeight;
    g.clearRect(0, 0, W, H);
    const maxT = Math.max(10000, elapsed * 1.15);
    const maxM = Math.max(2, mult * 1.2);
    const X = (t) => 40 + (t / maxT) * (W - 60);
    const Y = (m) => H - 30 - ((m - 1) / (maxM - 1)) * (H - 60);
    g.strokeStyle = 'rgba(255,255,255,.06)'; g.lineWidth = 1;
    g.fillStyle = 'rgba(255,255,255,.35)'; g.font = '11px system-ui';
    const stepM = maxM > 20 ? 10 : maxM > 6 ? 2 : maxM > 3 ? 1 : 0.5;
    for (let m = 1; m <= maxM; m += stepM) { g.beginPath(); g.moveTo(40, Y(m)); g.lineTo(W - 20, Y(m)); g.stroke(); g.fillText(m.toFixed(1) + 'x', 4, Y(m) + 4); }
    if (elapsed <= 0) return;
    g.beginPath();
    g.moveTo(X(0), Y(1));
    for (let i = 1; i <= 60; i++) { const t = (elapsed * i) / 60; g.lineTo(X(t), Y(Math.exp(K * t))); }
    g.strokeStyle = color; g.lineWidth = 4; g.lineJoin = 'round'; g.stroke();
    g.lineTo(X(elapsed), Y(1)); g.closePath();
    const grad = g.createLinearGradient(0, 0, 0, H);
    grad.addColorStop(0, color + '55'); grad.addColorStop(1, color + '00');
    g.fillStyle = grad; g.fill();
    g.font = '26px system-ui'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(icon, X(elapsed), Y(Math.exp(K * elapsed)) - 4);
    g.textAlign = 'start'; g.textBaseline = 'alphabetic';
  }
  return { resize, draw };
}
