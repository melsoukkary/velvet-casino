// Small charts drawn as SVG from real numbers: a running-total line, a progress ring and bars.
import { esc, fmt } from './ui.js';

// A line of running totals with the zero line marked. `values` are the totals after each step.
// Returns markup plus the point positions (in % of the box) for hover read-outs.
export function lineChart(values, { w = 600, h = 190, pad = 10, label = '' } = {}) {
  if (values.length < 2) return { svg: '', points: [] };
  const min = Math.min(0, ...values), max = Math.max(0, ...values);
  const span = max - min || 1;
  const x = (i) => pad + (i / (values.length - 1)) * (w - pad * 2);
  const y = (v) => pad + (1 - (v - min) / span) * (h - pad * 2);
  const pts = values.map((v, i) => [x(i), y(v)]);
  const line = pts.map(([a, b]) => `${a.toFixed(1)},${b.toFixed(1)}`).join(' ');
  const zero = y(0).toFixed(1);
  const tone = values[values.length - 1] >= 0 ? 'up' : 'down';
  const id = 'lc' + Math.random().toString(36).slice(2, 8);
  const svg = `<svg class="lc ${tone}" viewBox="0 0 ${w} ${h}" preserveAspectRatio="none" role="img" aria-label="${esc(label)}">
    <defs><linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="currentColor" stop-opacity=".34"/><stop offset="1" stop-color="currentColor" stop-opacity="0"/></linearGradient></defs>
    <line class="lc-zero" x1="${pad}" x2="${w - pad}" y1="${zero}" y2="${zero}" vector-effect="non-scaling-stroke"/>
    <path class="lc-area" d="M${pts[0][0].toFixed(1)},${zero} L${line.replace(/ /g, ' L')} L${pts[pts.length - 1][0].toFixed(1)},${zero} Z" fill="url(#${id})"/>
    <polyline class="lc-line" points="${line}" fill="none" vector-effect="non-scaling-stroke"/></svg>`;
  return { svg, points: pts.map(([a, b]) => [(a / w) * 100, (b / h) * 100]) };
}

// A ring that fills to `part` (0 to 1) with a label in the middle.
export function ring(part, { size = 132, stroke = 12, big = '', small = '', tone = '' } = {}) {
  const r = (size - stroke) / 2, c = 2 * Math.PI * r, k = Math.max(0, Math.min(1, part));
  return `<div class="ring ${tone}" style="width:${size}px;height:${size}px"><svg viewBox="0 0 ${size} ${size}" aria-hidden="true">
    <circle class="ring-bg" cx="${size / 2}" cy="${size / 2}" r="${r}" stroke-width="${stroke}"/>
    <circle class="ring-fg" cx="${size / 2}" cy="${size / 2}" r="${r}" stroke-width="${stroke}" stroke-dasharray="${c.toFixed(2)}" style="--c:${c.toFixed(2)};stroke-dashoffset:${(c * (1 - k)).toFixed(2)}" transform="rotate(-90 ${size / 2} ${size / 2})"/></svg>
    <div class="ring-tx"><b>${big}</b>${small ? `<small>${small}</small>` : ''}</div></div>`;
}

// Horizontal bars. rows: [{ label (html), value, note (html), tone }]
export function bars(rows) {
  const max = Math.max(1, ...rows.map((r) => r.value));
  return `<div class="hbars">${rows.map((r, i) => `<div class="hbar" style="--i:${i}"><span class="hb-l">${r.label}</span>
    <span class="hb-t"><i style="width:${((r.value / max) * 100).toFixed(1)}%"></i></span><span class="hb-v">${fmt(r.value)}${r.note ? ` <small class="${r.tone || ''}">${r.note}</small>` : ''}</span></div>`).join('')}</div>`;
}
