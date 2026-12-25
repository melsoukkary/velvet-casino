// Every illustration and icon on the site, drawn as SVG from a small set of shared parts
// (cards, chips, coins, dice, wheels). No image files, so the site stays tiny and sharp on any screen.

const TAU = Math.PI * 2;
const n1 = (v) => +v.toFixed(1);
const at = (x, y, r = 0, s = 1) => `transform="translate(${x} ${y})${r ? ` rotate(${r})` : ''}${s !== 1 ? ` scale(${s})` : ''}"`;

// Shared gradients. Added to the page once; every drawing refers to them.
const DEFS = `<svg width="0" height="0" style="position:absolute" aria-hidden="true"><defs>
  <linearGradient id="a-brass" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffeab3"/><stop offset=".45" stop-color="#e9b650"/><stop offset="1" stop-color="#95601b"/></linearGradient>
  <linearGradient id="a-ivory" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fffdf7"/><stop offset="1" stop-color="#e9dcc6"/></linearGradient>
  <linearGradient id="a-steel" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fbfdff"/><stop offset=".5" stop-color="#a9b5c4"/><stop offset="1" stop-color="#57616f"/></linearGradient>
  <linearGradient id="a-red" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#f2566b"/><stop offset="1" stop-color="#8d1430"/></linearGradient>
  <linearGradient id="a-ink" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#454052"/><stop offset="1" stop-color="#121018"/></linearGradient>
  <linearGradient id="a-fire" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff3b8"/><stop offset=".5" stop-color="#fb9a3c"/><stop offset="1" stop-color="#e03a2e" stop-opacity="0"/></linearGradient>
  <radialGradient id="a-ball" cx=".35" cy=".3" r=".8"><stop offset="0" stop-color="#fff"/><stop offset=".5" stop-color="#e5e0da"/><stop offset="1" stop-color="#8b7f7a"/></radialGradient>
  <radialGradient id="a-shine" cx=".33" cy=".26" r=".75"><stop offset="0" stop-color="#fff" stop-opacity=".75"/><stop offset=".4" stop-color="#fff" stop-opacity=".08"/><stop offset="1" stop-color="#000" stop-opacity=".4"/></radialGradient>
</defs></svg>`;
export function installArt() { if (!document.getElementById('a-brass')) document.body.insertAdjacentHTML('afterbegin', DEFS); }

// ----------------------------------- Gems -------------------------------------
// Every gem has its own colour and its own outline, so they can be told apart without colour too.
const round = (n, r = 44, turn = 0) => Array.from({ length: n }, (_, i) => { const a = (i / n) * Math.PI * 2 + turn; return [50 + Math.cos(a) * r, 50 + Math.sin(a) * r]; });
const LOOK = {
  ruby: { name: 'Ruby', c: [225, 29, 72], pts: round(6, 45, 0) },
  amber: { name: 'Amber', c: [245, 158, 11], pts: [[42, 8], [58, 8], [94, 76], [86, 90], [14, 90], [6, 76]] },
  emerald: { name: 'Emerald', c: [16, 185, 129], pts: [[32, 5], [68, 5], [84, 21], [84, 79], [68, 95], [32, 95], [16, 79], [16, 21]] },
  sapphire: { name: 'Sapphire', c: [37, 99, 235], pts: round(12, 43, Math.PI / 12) },
  amethyst: { name: 'Amethyst', c: [147, 51, 234], pts: [[50, 4], [90, 50], [50, 96], [10, 50]] },
  quartz: { name: 'Quartz', c: [186, 205, 224], pts: round(5, 46, -Math.PI / 2) },
};
const mix = (c, to, k) => `rgb(${c.map((v) => Math.round(v + (to - v) * k)).join(',')})`;
const shade = (c, k) => (k >= 0 ? mix(c, 255, k) : mix(c, 0, -k));
// Facets: one sloped face per edge (lit from the top left) around a flat table.
function gemSvg({ c, pts }) {
  const inner = pts.map(([x, y]) => [50 + (x - 50) * 0.56, 50 + (y - 50) * 0.56]);
  const P = (list) => list.map((p) => p.map((v) => v.toFixed(1)).join(',')).join(' ');
  const facets = pts.map((p, i) => {
    const j = (i + 1) % pts.length, q = pts[j];
    const nx = (p[0] + q[0]) / 2 - 50, ny = (p[1] + q[1]) / 2 - 50, len = Math.hypot(nx, ny) || 1;
    const light = (-nx * 0.5 - ny * 0.87) / len;
    return `<polygon points="${P([p, q, inner[j], inner[i]])}" fill="${shade(c, light * 0.45)}"/>`;
  }).join('');
  const glint = inner.map(([x, y]) => [50 + (x - 50) * 0.62 - 5, 50 + (y - 50) * 0.62 - 6]);
  return `<svg viewBox="0 0 100 100" aria-hidden="true"><polygon points="${P(pts)}" fill="${shade(c, -0.35)}"/>${facets}<polygon points="${P(inner)}" fill="${shade(c, 0.18)}"/><polygon points="${P(glint)}" fill="${shade(c, 0.5)}" opacity=".75"/><polygon points="${P(pts)}" fill="none" stroke="${shade(c, -0.5)}" stroke-width="2.5" stroke-linejoin="round"/></svg>`;
}


// ---------------------------------- Parts ------------------------------------
const SUIT = {
  h: ['#c81e3a', 'M0 11C-16 0-11-12-4-11-1.500-10.500 0-8 0-6.500 0-8 1.500-10.500 4-11 11-12 16 0 0 11Z'],
  d: ['#c81e3a', 'M0-12 8.500 0 0 12-8.500 0Z'],
  s: ['#1b1722', 'M0-12C4-5 11-1 11 4.500 11 9.500 4.500 10 1.800 6.500L4 12H-4L-1.800 6.500C-4.500 10-11 9.500-11 4.500-11-1-4-5 0-12Z'],
  c: ['#1b1722', 'M0-12A5.200 5.200 0 0 1 4.200-3.600 5.200 5.200 0 1 1 1.700 4.800L4 12H-4L-1.700 4.800A5.200 5.200 0 1 1-4.200-3.600 5.200 5.200 0 0 1 0-12Z'],
};
const suit = (k, x, y, s = 1, fill = null) => `<path ${at(x, y, 0, s)} fill="${fill || SUIT[k][0]}" d="${SUIT[k][1]}"/>`;
const text = (t, x, y, size, fill, extra = '') => `<text x="${x}" y="${y}" font-size="${size}" fill="${fill}" text-anchor="middle" font-weight="800" font-family="Georgia,'Times New Roman',serif" ${extra}>${t}</text>`;
const card = (x, y, r, rank, k, s = 1) => `<g ${at(x, y, r, s)}><rect x="-41" y="-57" width="88" height="122" rx="10" fill="#000" opacity=".28"/><rect x="-44" y="-62" width="88" height="124" rx="10" fill="url(#a-ivory)"/>${text(rank, -27, -32, 27, SUIT[k][0])}${suit(k, -27, -17, 0.75)}${suit(k, 6, 12, 2.5)}</g>`;
const back = (x, y, r, s = 1) => `<g ${at(x, y, r, s)}><rect x="-44" y="-62" width="88" height="124" rx="10" fill="url(#a-ivory)"/><rect x="-37" y="-55" width="74" height="110" rx="6" fill="#8f1d3a"/>${Array.from({ length: 5 }, (_, i) => `<path d="M0 ${-44 + i * 22}l10 11-10 11-10-11z" fill="none" stroke="#e9b650" stroke-width="1.800" transform="translate(0 ${-11})"/>`).join('')}<rect x="-31" y="-49" width="62" height="98" rx="4" fill="none" stroke="#e9b650" stroke-width="1.500"/></g>`;
const chip = (x, y, r, c) => `<g ${at(x, y)}><circle cx="2" cy="5" r="${r}" fill="#000" opacity=".3"/><circle r="${r}" fill="${c}"/><circle r="${r * 0.86}" fill="none" stroke="#fff6e4" stroke-width="${r * 0.27}" stroke-dasharray="${n1((r * 0.86 * TAU) / 16)}"/><circle r="${r * 0.62}" fill="${c}" stroke="#fff6e4" stroke-width="2"/>${suit('s', 0, 0, r * 0.026, '#fff6e4')}<circle r="${r}" fill="url(#a-shine)" opacity=".45"/></g>`;
const crown = (x, y, s, fill = 'url(#a-brass)') => `<g ${at(x, y, 0, s)}><path fill="${fill}" d="M-30 18-36-14-16 2 0-24 16 2 36-14 30 18Z"/><rect x="-30" y="21" width="60" height="8" rx="3" fill="${fill}"/><circle cx="-36" cy="-18" r="5" fill="${fill}"/><circle cy="-29" r="6" fill="${fill}"/><circle cx="36" cy="-18" r="5" fill="${fill}"/></g>`;
const coin = (x, y, r, metal = 'brass', sx = 1) => `<g transform="translate(${x} ${y}) scale(${sx} 1)"><circle cx="6" cy="5" r="${r}" fill="${metal === 'brass' ? '#6b430f' : '#3a434e'}"/><circle r="${r}" fill="url(#a-${metal})"/><circle r="${r * 0.8}" fill="none" stroke="${metal === 'brass' ? '#8a5917' : '#59636f'}" stroke-width="3"/>${crown(0, 0, r / 62, metal === 'brass' ? '#8a5917' : '#59636f')}<circle r="${r}" fill="url(#a-shine)" opacity=".5"/></g>`;
const PIP = { 1: [[2, 2]], 2: [[1, 1], [3, 3]], 3: [[1, 1], [2, 2], [3, 3]], 4: [[1, 1], [1, 3], [3, 1], [3, 3]], 5: [[1, 1], [1, 3], [2, 2], [3, 1], [3, 3]], 6: [[1, 1], [1, 2], [1, 3], [3, 1], [3, 2], [3, 3]] };
// An isometric die: three skewed faces around the front corner.
function die(x, y, s, [t, l, r], rot = 0) {
  const face = (n, m, fill) => `<g transform="matrix(${m.join(' ')})"><rect width="${s}" height="${s}" rx="${s * 0.13}" fill="${fill}"/>${PIP[n].map(([a, b]) => `<circle cx="${n1((a * s) / 4)}" cy="${n1((b * s) / 4)}" r="${s * (n === 1 ? 0.14 : 0.085)}" fill="${n === 1 || n === 4 ? '#c81e3a' : '#1b1722'}"/>`).join('')}</g>`;
  const c = 0.866 * s, h = s / 2;
  return `<g ${at(x, y, rot)}><path d="M0 ${-s}L${c} ${-h}V${h}L0 ${s}L${-c} ${h}V${-h}Z" fill="#cdbca3"/>${face(t, [0.866, 0.5, -0.866, 0.5, 0, -s], '#fffdf7')}${face(l, [0.866, 0.5, 0, 1, -c, -h], '#eadfcc')}${face(r, [0.866, -0.5, 0, 1, 0, 0], '#cfbfa6')}</g>`;
}
function pie(x, y, r, colors, hub = 0.3) {
  const n = colors.length;
  const p = (a) => `${n1(Math.sin(a) * r)} ${n1(-Math.cos(a) * r)}`;
  return `<g ${at(x, y)}><circle cy="8" r="${r + 10}" fill="#000" opacity=".3"/><circle r="${r + 10}" fill="url(#a-brass)"/><circle r="${r + 3}" fill="#3a1208"/>${colors.map((c, i) => `<path d="M0 0L${p((i / n) * TAU)}A${r} ${r} 0 0 1 ${p(((i + 1) / n) * TAU)}Z" fill="${c}" stroke="#e9b650" stroke-width="1.500"/>`).join('')}<circle r="${r * hub}" fill="url(#a-brass)"/><circle r="${r * hub * 0.55}" fill="#5a3310"/><circle r="${r}" fill="url(#a-shine)" opacity=".35"/></g>`;
}
const roul = (x, y, r) => pie(x, y, r, Array.from({ length: 25 }, (_, i) => (i === 0 ? '#1c7a45' : i % 2 ? '#b8213d' : '#1d1922')), 0.42);
const rocket = (x, y, r, s) => `<g ${at(x, y, r, s)}><path d="M-13 34Q0 96 13 34Z" fill="url(#a-fire)"/><path d="M-15 12-31 36-13 32ZM15 12 31 36 13 32Z" fill="url(#a-red)"/><path d="M0-52C20-30 20 8 13 34H-13C-20 8-20-30 0-52Z" fill="url(#a-ivory)"/><path d="M0-52C9-42 14-30 16-18H-16C-14-30-9-42 0-52Z" fill="url(#a-red)"/><circle cy="-2" r="8.500" fill="#2c6f8f" stroke="#e9b650" stroke-width="3.500"/></g>`;
const stars = (list) => list.map(([x, y, s]) => `<path ${at(x, y, 0, s)} d="M0-10 2-2 10 0 2 2 0 10-2 2-10 0-2-2Z" fill="#fff3cf"/>`).join('');
const gem = (id, x, y, s) => gemSvg(LOOK[id]).replace('<svg ', `<svg x="${x - s / 2}" y="${y - s / 2}" width="${s}" height="${s}" `);
const eye = (x, y, r, iris, dark) => `<g ${at(x, y, r)}><path d="M-62 0Q0-52 62 0 0 46-62 0Z" fill="#150a0c"/><circle r="31" fill="${iris}"/><circle r="31" fill="url(#a-shine)" opacity=".55"/><ellipse rx="7" ry="28" fill="${dark}"/><circle cx="-10" cy="-12" r="5" fill="#fff"/><path d="M-62 0Q0-52 62 0" fill="none" stroke="url(#a-brass)" stroke-width="6" stroke-linecap="round"/></g>`;

// ----------------------------- One scene per game -----------------------------
// [spotlight colour, edge colour, drawing]. The canvas is 300 x 300, the name sits below it.
const SCENES = {
  fish: ['#1a86a8', '#06263f', () => `<path d="M40 0 96 300H30ZM170 0 150 300H230Z" fill="#fff" opacity=".07"/><g transform="translate(152 128)"><path d="M86 0Q124-44 132-38 120 0 132 40 120 44 86 6Z" fill="#48596b"/><path d="M-118 10Q-96-44 -20-48 48-46 100 0 40 44-30 40-80 40-96 30Z" fill="#6f8598"/><path d="M-104 22Q-60 52 -20 40 50 40 100 0 30 18-30 16-80 18-104 22Z" fill="#e9f0f2"/><path d="M-12-46Q10-92 34-88 22-60 34-38Z" fill="#48596b"/><path d="M-20 26Q-6 66 24 70 14 44 18 28Z" fill="#48596b"/><circle cx="-74" cy="-10" r="6.500" fill="#0b1620"/><circle cx="-76" cy="-12" r="2" fill="#fff"/><path d="M-110 16Q-84 30-58 22L-64 31-72 26-78 34-86 28-92 34-98 26Z" fill="#fff"/><path d="M-44-12v22M-34-13v24M-24-13v24" stroke="#48596b" stroke-width="4" stroke-linecap="round"/></g><g transform="translate(74 218)"><path d="M28 0 50-16V16Z" fill="#f0862e"/><ellipse rx="32" ry="20" fill="#f0862e"/><path d="M-8-19Q-14 0-8 19M10-18Q4 0 10 18" stroke="#fff" stroke-width="7" fill="none"/><circle cx="-20" cy="-5" r="4" fill="#1b1722"/></g><path d="M272 262 206 196M206 196l4 22M206 196l22 4" stroke="url(#a-steel)" stroke-width="8" stroke-linecap="round"/>${[[226, 66, 8], [246, 46, 5], [44, 60, 7], [60, 40, 4], [128, 244, 6]].map(([x, y, r]) => `<circle cx="${x}" cy="${y}" r="${r}" fill="none" stroke="#bfeaf5" stroke-width="2.500" opacity=".8"/>`).join('')}`],
  penalty: ['#2f9152', '#0b2f1c', () => `<path d="M0 206H300V300H0Z" fill="#1c6b3a"/><path d="M30 206V44H270V206" fill="none" stroke="#fffaf0" stroke-width="10" stroke-linejoin="round"/><path d="${Array.from({ length: 10 }, (_, i) => `M${53 + i * 21.500} 50V206`).join('')}${Array.from({ length: 6 }, (_, i) => `M36 ${72 + i * 24}H264`).join('')}" stroke="#fff" stroke-width="1.500" opacity=".35"/><g stroke-linecap="round" stroke-linejoin="round" fill="none"><path d="M128 168 92 196M128 168 108 202" stroke="#1b1722" stroke-width="14"/><path d="M128 166 172 122" stroke="#e9b650" stroke-width="32"/><path d="M172 116 214 82M176 128 224 102" stroke="#e9b650" stroke-width="12"/></g><circle cx="194" cy="112" r="17" fill="#e2b08a"/><circle cx="218" cy="80" r="10" fill="#fffaf0"/><circle cx="229" cy="99" r="10" fill="#fffaf0"/><g transform="translate(92 226)"><circle cx="3" cy="6" r="40" fill="#000" opacity=".3"/><circle r="40" fill="#fffaf0"/><path d="M0-15 14-4 9 12H-9L-14-4Z" fill="#1b1722"/><path d="M0-15V-39M14-4 37-12M9 12 23 32M-9 12-23 32M-14-4-37-12" stroke="#1b1722" stroke-width="3.500"/><path d="M-12-38 0-31 12-38M38-12 33 2 39 10M24 32 10 34 0 40M-24 32-10 34 0 40M-38-12-33 2-39 10" stroke="#1b1722" stroke-width="3.500" fill="none"/><circle r="40" fill="url(#a-shine)" opacity=".5"/></g>`],
  chicken: ['#d99a2b', '#59300b', () => `<rect y="196" width="300" height="104" fill="#2b2a33"/><path d="M0 250H300" stroke="#f1d27a" stroke-width="7" stroke-dasharray="34 26"/><ellipse cx="148" cy="222" rx="70" ry="10" fill="#000" opacity=".4"/><path d="M128 196v26m-12 2h20M168 196v26m-12 2h20" stroke="#e58a1f" stroke-width="7" stroke-linecap="round" fill="none"/><path d="M60 118C50 190 92 208 146 208S232 186 226 128C224 84 206 58 180 58S142 82 136 108C112 128 84 122 60 118Z" fill="url(#a-ivory)"/><path d="M92 146Q128 188 170 146 150 182 122 180 100 172 92 146Z" fill="#d8c5a6"/><path d="M160 62Q154 36 172 46 176 24 188 42 206 32 202 64Z" fill="url(#a-red)"/><path d="M222 88 254 102 222 112Z" fill="#f0a02e"/><path d="M222 112Q236 136 222 138 212 132 214 112Z" fill="url(#a-red)"/><circle cx="198" cy="90" r="8" fill="#1b1722"/><circle cx="201" cy="87" r="2.800" fill="#fff"/>`],
  slots: ['#a3213f', '#30070f', () => `<rect x="36" y="50" width="214" height="178" rx="22" fill="url(#a-brass)"/><rect x="46" y="60" width="194" height="158" rx="15" fill="#4a0b1e"/>${[0, 1, 2].map((i) => `<rect x="${56 + i * 60}" y="84" width="54" height="112" rx="8" fill="url(#a-ivory)"/>${text('7', 83 + i * 60, 160, 62, '#c81e3a')}`).join('')}<path d="M48 140H238" stroke="#e9b650" stroke-width="2.500" opacity=".8"/>${Array.from({ length: 9 }, (_, i) => `<circle cx="${62 + i * 20.500}" cy="72" r="3.600" fill="#ffeab3"/>`).join('')}<path d="M250 150h14V92" stroke="url(#a-steel)" stroke-width="9" fill="none" stroke-linejoin="round"/><circle cx="264" cy="82" r="15" fill="url(#a-red)"/><circle cx="264" cy="82" r="15" fill="url(#a-shine)" opacity=".6"/>`],
  blackjack: ['#1f7a4d', '#08281a', () => `${card(112, 138, -13, 'A', 's', 1.15)}${card(184, 144, 11, 'K', 'h', 1.15)}${chip(230, 214, 31, '#b8213d')}${chip(70, 222, 25, '#1d1922')}`],
  roulette: ['#8d1b34', '#2b0710', () => `${roul(150, 148, 100)}<circle cx="212" cy="84" r="9" fill="url(#a-ball)"/>`],
  crash: ['#d0612a', '#3d1208', () => `<path d="M28 232Q150 226 226 92V232Z" fill="#ffd27a" opacity=".22"/><path d="M28 232Q150 226 222 100" fill="none" stroke="url(#a-brass)" stroke-width="9" stroke-linecap="round"/>${rocket(226, 84, 32, 1.15)}${stars([[70, 70, 1.1], [130, 112, 0.7], [270, 180, 0.8], [48, 140, 0.6]])}`],
  mines: ['#1d7f74', '#072b2b', () => `${gem('emerald', 232, 208, 60)}${gem('emerald', 66, 82, 50)}<path d="M186 88Q206 48 238 66" fill="none" stroke="#c9a37a" stroke-width="7" stroke-linecap="round"/><path ${at(242, 66, 12, 2.2)} d="M0-10 2-2 10 0 2 2 0 10-2 2-10 0-2-2Z" fill="#ffd27a"/><rect x="164" y="74" width="34" height="24" rx="5" transform="rotate(30 181 86)" fill="url(#a-steel)"/><circle cx="144" cy="156" r="72" fill="url(#a-ink)"/><circle cx="144" cy="156" r="72" fill="url(#a-shine)" opacity=".5"/>`],
  plinko: ['#b02a68', '#380a22', () => `${[0, 1, 2, 3, 4, 5].flatMap((r) => Array.from({ length: r + 2 }, (_, i) => `<circle cx="${150 + (i - (r + 1) / 2) * 38}" cy="${52 + r * 28}" r="5.500" fill="#ffe9d2"/>`)).join('')}${['#e9b650', '#d0612a', '#a3213f', '#57112a', '#a3213f', '#d0612a', '#e9b650'].map((c, i) => `<rect x="${20 + i * 37.500}" y="216" width="34" height="24" rx="6" fill="${c}"/>`).join('')}<path d="M152 24 130 66 168 94 150 124 186 150" fill="none" stroke="#ffb3d1" stroke-width="5" stroke-linecap="round" stroke-linejoin="round" opacity=".5"/><circle cx="188" cy="154" r="15" fill="url(#a-brass)"/><circle cx="188" cy="154" r="15" fill="url(#a-shine)" opacity=".6"/>`],
  pump: ['#c8476f', '#3f0f2a', () => `<path d="M150 186Q138 216 156 238T148 284" stroke="#f3dfd0" stroke-width="3" fill="none"/><path d="M150 30C206 30 224 78 216 116 208 154 176 180 150 184 124 180 92 154 84 116 76 78 94 30 150 30Z" fill="url(#a-red)"/><path d="M140 184h20l6 12h-32Z" fill="#8d1430"/><path d="M104 84Q108 54 132 46" stroke="#fff" stroke-width="11" stroke-linecap="round" fill="none" opacity=".7"/>${text('x10', 152, 130, 42, '#fff6e4')}${stars([[52, 70, 1], [250, 160, 1.1], [60, 190, 0.8]])}`],
  poker: ['#23509b', '#0a1a3a', () => `${[['10', -34], ['J', -17], ['Q', 0], ['K', 17], ['A', 34]].map(([r, a]) => `<g transform="rotate(${a} 150 290)">${card(150, 128, 0, r, 's', 1.02)}</g>`).join('')}`],
  scratch: ['#7c8ea3', '#232c3a', () => `<g transform="rotate(-8 150 145)"><rect x="44" y="58" width="212" height="176" rx="16" fill="url(#a-brass)"/><rect x="56" y="70" width="188" height="30" rx="6" fill="#8f1d3a"/>${text('LUCKY', 150, 93, 22, '#ffeab3', 'letter-spacing="5"')}<rect x="56" y="110" width="188" height="112" rx="8" fill="#fffaf0"/>${[0, 1, 2].map((i) => coin(88 + i * 62, 166, 25)).join('')}<path d="M56 110H244V222H180L206 188 160 200 186 160 128 178 148 138 92 158 104 124 56 140Z" fill="url(#a-steel)"/></g>`],
  baccarat: ['#a3762a', '#33200a', () => `${card(102, 166, -14, '9', 'd', 1.08)}${back(200, 166, 14, 1.08)}${crown(150, 70, 1.25)}`],
  dragontiger: ['#a82a2a', '#2e0a0a', () => `<path d="M300 0V300H0Z" fill="#c07a1c" opacity=".85"/>${[0, 1, 2, 3].map((i) => `<path d="M${300 - i * 10} ${120 + i * 44}Q${236 - i * 14} ${126 + i * 44} ${206 - i * 26} ${150 + i * 44} ${246 - i * 14} ${142 + i * 46} ${300 - i * 10} ${142 + i * 46}Z" fill="#2a1208" opacity=".85"/>`).join('')}${[0, 1, 2].map((i) => `<path d="M${20 + i * 40} ${190 - i * 60}q22-34 44 0-22 14-44 0Z" fill="#5c1016"/>`).join('')}<path d="M0 300 300 0" stroke="url(#a-brass)" stroke-width="7"/>${eye(96, 96, -18, '#3fae62', '#08150c')}${eye(206, 204, -18, '#f2b63a', '#1a0d05')}`],
  keno: ['#1c7c96', '#08293a', () => `${[[92, 92, 40, 7, '#c81e3a'], [196, 78, 36, 21, '#1c7a45'], [148, 152, 46, 8, '#e0952a'], [64, 190, 35, 33, '#23509b'], [232, 172, 39, 14, '#7d2a8f'], [160, 232, 31, 40, '#1d1922']].map(([x, y, r, n, c]) => `<circle cx="${x + 3}" cy="${y + 6}" r="${r}" fill="#000" opacity=".28"/><circle cx="${x}" cy="${y}" r="${r}" fill="${c}"/><circle cx="${x}" cy="${y}" r="${r * 0.56}" fill="#fffaf0"/>${text(n, x, n1(y + r * 0.23), n1(r * 0.68), '#1b1722')}<circle cx="${x}" cy="${y}" r="${r}" fill="url(#a-shine)" opacity=".5"/>`).join('')}`],
  hilo: ['#b02545', '#360a18', () => `${card(150, 146, -4, 'Q', 'h', 1.35)}<path d="M248 132 222 162H238V196H258V162H274Z" transform="translate(0 -56)" fill="#57c785" stroke="#0d3a24" stroke-width="3"/><path d="M52 196 26 166H42V132H62V166H78Z" transform="translate(0 20)" fill="#f2566b" stroke="#4a0b1e" stroke-width="3"/>`],
  tower: ['#5f8a35', '#1a2c10', () => `<ellipse cx="150" cy="240" rx="96" ry="14" fill="#000" opacity=".35"/>${[0, 1, 2, 3].map((i) => { const w = 128 - i * 14, y = 196 - i * 38; return `<rect x="${150 - w / 2}" y="${y}" width="${w}" height="40" fill="${i % 2 ? '#d8c9ae' : '#ebdfc9'}"/><path d="M${150 - w / 6} ${y}v40M${150 + w / 6} ${y}v40M${150 - w / 2} ${y}h${w}" stroke="#a89473" stroke-width="2.500" fill="none"/>`; }).join('')}<path d="M96 84V52h20v14h14V52h40v14h14V52h20v32Z" fill="#f6ecd8"/><path d="M132 236v-22a18 18 0 0 1 36 0v22Z" fill="#3b2a1a"/><path d="M150 54V14" stroke="url(#a-steel)" stroke-width="5"/><path d="M152 14 196 26 152 40Z" fill="url(#a-red)"/>`],
  limbo: ['#85407e', '#270f2b', () => `${[92, 72, 52, 32, 13].map((r, i) => `<circle cx="140" cy="154" r="${r}" fill="${i % 2 ? '#fffaf0' : 'url(#a-red)'}"/>`).join('')}<circle cx="140" cy="154" r="92" fill="url(#a-shine)" opacity=".4"/><path d="M142 152 236 58" stroke="url(#a-brass)" stroke-width="8" stroke-linecap="round"/><path d="M226 68 232 34 262 24 258 46 280 42 270 72Z" fill="#e9b650" stroke="#8a5917" stroke-width="2.500" stroke-linejoin="round"/>`],
  wheel: ['#1f8076', '#082b2b', () => `${pie(150, 158, 92, ['#b8213d', '#e9b650', '#1c7a45', '#fff3dc', '#23509b', '#e0752a', '#7d2a8f', '#e9b650', '#1c7a45', '#fff3dc'], 0.24)}<path d="M132 36h36L150 80Z" fill="url(#a-brass)" stroke="#5a3310" stroke-width="3"/>`],
  dice: ['#4a4fa3', '#141638', () => `${die(150, 138, 88, [5, 6, 3], -6)}<path d="M50 244H250" stroke="#b8213d" stroke-width="10" stroke-linecap="round"/><path d="M50 244H168" stroke="#57c785" stroke-width="10" stroke-linecap="round"/><circle cx="168" cy="244" r="11" fill="#fffaf0"/>`],
  coinflip: ['#b98a2c', '#3a2408', () => `<path d="M62 214Q80 100 150 74M238 214Q224 118 176 86" stroke="#ffeab3" stroke-width="3" stroke-dasharray="3 12" stroke-linecap="round" fill="none" opacity=".7"/>${coin(64, 210, 34, 'steel', 0.55)}${coin(236, 210, 34, 'brass', 0.4)}${coin(150, 122, 74)}${stars([[70, 70, 1], [244, 88, 0.9]])}`],
  pokerroom: ['#1e7448', '#0c1f2c', () => `<ellipse cx="150" cy="158" rx="134" ry="92" fill="#5b3112"/><ellipse cx="150" cy="154" rx="122" ry="80" fill="#17613b" stroke="#e9b650" stroke-width="2.500"/>${[['A', 'h'], ['K', 's'], ['Q', 'd']].map(([r, k], i) => card(98 + i * 52, 142, 0, r, k, 0.52)).join('')}${chip(114, 206, 17, '#b8213d')}${chip(150, 210, 17, '#1d1922')}${chip(186, 206, 17, '#23509b')}${[[40, 92], [150, 52], [260, 92], [28, 200], [272, 200]].map(([x, y], i) => `<circle cx="${x}" cy="${y}" r="20" fill="${['#e9b650', '#d8566b', '#5fa8c4', '#8fbf6a', '#c58be0'][i]}"/><circle cx="${x}" cy="${y - 4}" r="7.500" fill="#fffaf0"/><path d="M${x - 12} ${y + 14}a12 11 0 0 1 24 0Z" fill="#fffaf0"/>`).join('')}`],
  sports: ['#2d7fae', '#0c2a3f', () => `<circle cx="108" cy="116" r="66" fill="#d9752b"/><g fill="none" stroke="#3a1a08" stroke-width="4"><path d="M42 116H174M108 50V182M62 69Q104 116 62 163M154 69Q112 116 154 163"/></g><circle cx="108" cy="116" r="66" fill="url(#a-shine)" opacity=".55"/><g transform="translate(202 188) rotate(-34)"><path d="M-72 0Q0-70 72 0 0 70-72 0Z" fill="#7d3d1c"/><path d="M-52-17Q-44 0-52 17M52-17Q44 0 52 17" stroke="#fffaf0" stroke-width="6" fill="none"/><path d="M-24 0H24M-16-8V8M-5-8V8M6-8V8M17-8V8" stroke="#fffaf0" stroke-width="4" stroke-linecap="round"/><path d="M-72 0Q0-70 72 0 0 70-72 0Z" fill="url(#a-shine)" opacity=".4"/></g>`],
  horses: ['#8a6a2a', '#1f2c14', () => `<path d="M78 250C74 200 110 182 128 150 108 160 92 158 80 168 66 176 50 162 56 148 68 126 92 106 106 84 112 62 128 52 140 48L146 24 162 44C212 56 238 112 232 250Z" fill="#6f3d1c"/><path d="M162 44C212 56 238 112 232 250H196C212 170 196 96 150 66L146 24Z" fill="#2c1509"/><circle cx="130" cy="84" r="6.500" fill="#130805"/><circle cx="132" cy="82" r="2" fill="#fff"/><circle cx="70" cy="152" r="4" fill="#2c1509"/><path d="M92 116 112 152M112 70 160 118M112 152 152 112" stroke="url(#a-brass)" stroke-width="6" fill="none" stroke-linecap="round"/><circle cx="112" cy="150" r="6" fill="url(#a-brass)"/><g transform="translate(236 70)"><circle r="30" fill="url(#a-brass)"/><circle r="22" fill="#8f1d3a"/>${text('1', 0, 10, 29, '#ffeab3')}</g>`],
  livecrash: ['#c24f2a', '#2c0c1e', () => `${[['#5fa8c4', 250, 150], ['#8fbf6a', 190, 178]].map(([c, x, y]) => `<path d="M26 240Q${x * 0.55} 236 ${x} ${y}" fill="none" stroke="${c}" stroke-width="5" opacity=".7"/><circle cx="${x}" cy="${y}" r="13" fill="${c}"/><path d="M${x - 5} ${y}l4 4 7-8" stroke="#fff" stroke-width="3" fill="none"/>`).join('')}<path d="M26 240Q130 232 168 104" fill="none" stroke="url(#a-brass)" stroke-width="9" stroke-linecap="round"/>${rocket(172, 84, 18, 1.15)}${stars([[70, 80, 1.1], [246, 70, 0.9], [60, 160, 0.6]])}`],
  liveblackjack: ['#1f7a4d', '#0a2226', () => `<path d="M20 92H280C280 190 222 250 150 250S20 190 20 92Z" fill="#5b3112"/><path d="M32 92H268C268 182 214 238 150 238S32 182 32 92Z" fill="#17613b" stroke="#e9b650" stroke-width="2.500"/>${card(132, 84, -6, 'J', 'c', 0.72)}${back(178, 84, 7, 0.72)}${[[74, 148, 24], [150, 190, 0], [226, 148, -24]].map(([x, y, r], i) => card(x, y, r, ['A', '8', '10'][i], ['d', 's', 'h'][i], 0.52)).join('')}`],
  liveroulette: ['#8d1b34', '#1f0a22', () => `${roul(176, 170, 118)}<circle cx="246" cy="88" r="10" fill="url(#a-ball)"/>${chip(62, 92, 33, '#23509b')}${chip(50, 196, 26, '#e0952a')}`],
  lottery: ['#b98a2c', '#3a0b1c', () => `<g transform="rotate(10 150 150)"><path d="M34 84H266V128A20 20 0 0 0 266 168V212H34V168A20 20 0 0 0 34 128Z" fill="#8f1d3a"/></g><g transform="rotate(-9 150 145)"><path d="M4 92H70" stroke="none"/><path d="M28 80H272V126A20 20 0 0 0 272 166V212H28V166A20 20 0 0 0 28 126Z" fill="url(#a-brass)"/><path d="M42 94H258V118M42 198H258V174M42 94V118M42 198V174" fill="none" stroke="#8a5917" stroke-width="2.5"/><path d="M204 88V204" stroke="#6b430f" stroke-width="3" stroke-dasharray="5 7"/>${crown(122, 128, 0.9, '#7a1230')}${text('LOTTERY', 122, 184, 27, '#4a0b1e', 'letter-spacing="1"')}<g ${at(234, 146)}><path d="M0-20 5-6 20-6 8 3 12 18 0 9-12 18-8 3-20-6-5-6Z" fill="#7a1230"/></g></g>${stars([[46, 52, 1.1], [256, 60, 0.8], [264, 240, 0.9]])}`],
  // Three dice under a glass dome on a brass dish.
  sicbo: ['#7a2f8f', '#1e0b2a', () => `<ellipse cx="150" cy="226" rx="124" ry="30" fill="#000" opacity=".32"/><ellipse cx="150" cy="210" rx="126" ry="40" fill="url(#a-brass)"/><ellipse cx="150" cy="204" rx="110" ry="31" fill="#5a1630"/>${die(104, 168, 36, [4, 1, 6], -9)}${die(198, 164, 36, [6, 3, 2], 11)}${die(150, 116, 36, [5, 2, 1], 2)}<path d="M40 202A110 132 0 0 1 260 202" fill="#cfe8ff" fill-opacity=".1" stroke="#dff1ff" stroke-opacity=".55" stroke-width="3"/><path d="M70 150Q86 98 128 82" fill="none" stroke="#fff" stroke-opacity=".55" stroke-width="6" stroke-linecap="round"/>${stars([[250, 70, 1], [46, 84, 0.8]])}`],
  // A dartboard with one dart close to the bull.
  darts: ['#1f6f4a', '#0b1f1a', () => {
    const p = (r, a) => `${n1(150 + Math.sin(a) * r)} ${n1(152 - Math.cos(a) * r)}`;
    const seg = (r1, r2, i, fill) => { const a1 = ((i - 0.5) / 20) * TAU, a2 = ((i + 0.5) / 20) * TAU; return `<path d="M${p(r2, a1)}A${r2} ${r2} 0 0 1 ${p(r2, a2)}L${p(r1, a2)}A${r1} ${r1} 0 0 0 ${p(r1, a1)}Z" fill="${fill}"/>`; };
    const ring = (r1, r2, a, b) => Array.from({ length: 20 }, (_, i) => seg(r1, r2, i, i % 2 ? a : b)).join('');
    return `<circle cx="150" cy="158" r="124" fill="#000" opacity=".3"/><circle cx="150" cy="152" r="124" fill="url(#a-brass)"/><circle cx="150" cy="152" r="116" fill="#141018"/>${ring(14, 58, '#f2e6c8', '#1d1922')}${ring(58, 66, '#1c7a45', '#c81e3a')}${ring(66, 96, '#f2e6c8', '#1d1922')}${ring(96, 104, '#1c7a45', '#c81e3a')}<g fill="none" stroke="#cbbf9f" stroke-width="1.2" opacity=".8">${[14, 58, 66, 96, 104].map((r) => `<circle cx="150" cy="152" r="${r}"/>`).join('')}</g><circle cx="150" cy="152" r="14" fill="#1c7a45"/><circle cx="150" cy="152" r="6.5" fill="#c81e3a"/><circle cx="150" cy="152" r="104" fill="url(#a-shine)" opacity=".3"/><g transform="translate(162 140) rotate(-38)"><path d="M0 0 16-3.5V3.5Z" fill="url(#a-steel)"/><rect x="15" y="-6" width="40" height="12" rx="5" fill="url(#a-brass)"/><path d="M22-6v12M30-6v12M38-6v12" stroke="#8a5917" stroke-width="2"/><rect x="54" y="-2.5" width="40" height="5" fill="#2a2433"/><path d="M90 0 128-26 134-19 108 0 134 19 128 26Z" fill="url(#a-red)" stroke="#5a0d1f" stroke-width="2" stroke-linejoin="round"/></g>`;
  }],
  // Two cards with a spread between them, the third still face down.
  reddog: ['#a3242f', '#2a0b10', () => `${card(80, 156, -14, '4', 'h', 0.86)}${card(220, 156, 14, 'J', 's', 0.86)}${back(150, 128, 0, 0.86)}<path d="M100 236H200" stroke="url(#a-brass)" stroke-width="6" stroke-linecap="round"/><path d="M100 226v20M200 226v20" stroke="url(#a-brass)" stroke-width="6" stroke-linecap="round"/><g ${at(150, 262, 0, 0.42)} fill="#e9b650"><ellipse cy="10" rx="26" ry="21"/><ellipse cx="-30" cy="-16" rx="10" ry="13"/><ellipse cx="-11" cy="-32" rx="10" ry="13"/><ellipse cx="11" cy="-32" rx="10" ry="13"/><ellipse cx="30" cy="-16" rx="10" ry="13"/></g>`],
  duel: ['#a3762a', '#2b0d1c', () =>`${coin(98, 124, 62)}${coin(206, 178, 62, 'steel')}<path d="M172 40 124 148H152L118 258 196 124H164L204 40Z" fill="#fff3cf" stroke="#4a0b1e" stroke-width="7" stroke-linejoin="round" paint-order="stroke"/>`],
};

export function art(id) {
  const s = SCENES[id];
  return s ? `<svg viewBox="0 0 300 300" aria-hidden="true">${s[2]()}</svg>` : '';
}
export const artColors = (id) => (SCENES[id] ? `--a:${SCENES[id][0]};--b:${SCENES[id][1]}` : '');

// ----------------------------------- Icons ------------------------------------
const ICON = {
  lobby: '<rect x="3" y="3" width="7.500" height="7.500" rx="2"/><rect x="13.500" y="3" width="7.500" height="7.500" rx="2"/><rect x="3" y="13.500" width="7.500" height="7.500" rx="2"/><rect x="13.500" y="13.500" width="7.500" height="7.500" rx="2"/>',
  rewards: '<path d="M12 3l2.700 5.600 6.100.800-4.500 4.300 1.100 6.100L12 16.900 6.600 19.800l1.100-6.100L3.200 9.400l6.100-.800z"/>',
  friends: '<circle cx="9" cy="8" r="3.500"/><path d="M2.500 20c0-3.800 2.900-6 6.500-6s6.500 2.200 6.500 6M16 4.800a3.500 3.500 0 0 1 0 6.400M18 14.600c2.200.800 3.500 2.700 3.500 5.400"/>',
  shop: '<path d="M5 8h14l1 12.500H4zM8.500 8V7a3.500 3.500 0 0 1 7 0v1"/>',
  trophy: '<path d="M7 4h10v5a5 5 0 0 1-10 0zM7 5.500H3.500C3.500 9 5 10.500 7.500 10.800M17 5.500h3.500c0 3.500-1.500 5-4 5.300M12 14v3.500M8 20.500h8M9.500 17.500h5"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 20.500c0-4.200 3.600-6.500 8-6.500s8 2.300 8 6.500"/>',
  shield: '<path d="M12 3l8 3v6c0 4.800-3.300 7.800-8 9-4.700-1.200-8-4.200-8-9V6z"/>',
  gift: '<path d="M4 11h16v9.500H4zM3 7h18v4H3zM12 7v13.500M12 7C9 7 7 6 7 4.400S9.500 2.500 12 7c2.500-4.500 5-4.200 5-2.600S15 7 12 7z"/>',
  sound: '<path d="M4 9.500v5h3.500L12.500 19V5L7.500 9.500zM16 9a4.500 4.500 0 0 1 0 6M18.500 6.500a8 8 0 0 1 0 11"/>',
  mute: '<path d="M4 9.500v5h3.500L12.500 19V5L7.500 9.500zM16.500 9.500l5 5M21.500 9.500l-5 5"/>',
  motion: '<path d="M11 3.500l1.800 5.200L18 10.500l-5.200 1.800L11 17.500l-1.800-5.200L4 10.500l5.200-1.800zM18.500 15l.900 2.600 2.600.900-2.600.900-.900 2.600-.900-2.600-2.600-.900 2.600-.900z"/>',
  chart: '<path d="M4 20.5h16M6.5 17v-5M12 17V5M17.5 17V9"/>',
  medal: '<circle cx="12" cy="14.5" r="5.5"/><path d="M8.5 10 5.5 3.5h4L12 8l2.5-4.5h4L15.5 10"/>',
  clock: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>',
  sliders: '<path d="M4 7h9M18 7h2M4 17h2M11 17h9"/><circle cx="15.5" cy="7" r="2.5"/><circle cx="8.5" cy="17" r="2.5"/>',
  check: '<circle cx="12" cy="12" r="9"/><path d="M7.8 12.3l2.9 2.9 5.6-6"/>',
  warn: '<path d="M12 4 21 19.5H3zM12 10v4.5M12 17v.01"/>',
  mail: '<rect x="3" y="5.5" width="18" height="13" rx="2.5"/><path d="M4 7.5l8 6 8-6"/>',
  undo: '<path d="M8.5 5 4 9.5 8.5 14M4.5 9.5H14a5.5 5.5 0 0 1 0 11h-3"/>',
  lock: '<rect x="5" y="11" width="14" height="9.5" rx="2.5"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>',
  ban: '<circle cx="12" cy="12" r="9"/><path d="M5.7 5.7l12.6 12.6"/>',
  flame: '<path d="M12 3c.8 3.8 5.5 5.8 5.5 11a5.5 5.5 0 0 1-11 0c0-2.2 1-3.7 2.2-5 .3 1.6 1 2.4 1.8 2.8C10.3 8.5 10.6 5.5 12 3z"/>',
  back: '<path d="M14.500 5.500L8 12l6.500 6.500"/>',
  search: '<circle cx="10.500" cy="10.500" r="6.500"/><path d="M15.500 15.500L21 21"/>',
  chat: '<path d="M4.500 4.500h15A2 2 0 0 1 21.500 6.500v9a2 2 0 0 1-2 2h-8.500L6 21.200V17.500H4.500a2 2 0 0 1-2-2v-9a2 2 0 0 1 2-2z"/><path d="M7.500 9.500h9M7.500 12.800h5.500"/>',
  send: '<path d="M3.500 11.200 20.500 3.500l-6.800 17-3.100-7.200zM10.600 13.300 20.500 3.500"/>',
  rain: '<path d="M7 15a4 4 0 0 1-.400-8 5.500 5.500 0 0 1 10.600 1.500A3.300 3.300 0 0 1 17.300 15z"/><path d="M8 18.200 7 20.500M12 18.200l-1 2.300M16 18.200l-1 2.300"/>',
  share: '<circle cx="6" cy="12" r="2.500"/><circle cx="18" cy="5.800" r="2.500"/><circle cx="18" cy="18.200" r="2.500"/><path d="M8.200 10.800l7.600-3.700M8.200 13.200l7.600 3.700"/>',
  pin: '<path d="M9 3.500h6l-1 5.200 3.300 3.300H6.700L10 8.700zM12 12v8.500"/>',
  more: '<circle cx="5.500" cy="12" r="1.200"/><circle cx="12" cy="12" r="1.200"/><circle cx="18.500" cy="12" r="1.200"/>',
  close: '<path d="M6 6l12 12M18 6 6 18"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5.500M12 7.800v.010"/>',
  star: '<path d="M12 3l2.700 5.600 6.100.800-4.500 4.300 1.100 6.100L12 16.900 6.600 19.800l1.100-6.100L3.200 9.400l6.100-.800z"/>',
  dice: '<rect x="3.500" y="3.500" width="17" height="17" rx="4"/><path d="M8.500 8.500h.010M15.500 8.500h.010M12 12h.010M8.500 15.500h.010M15.500 15.500h.010" stroke-width="3"/>',
  scale: '<path d="M12 4v16.500M7 20.500h10M4.500 7.500h15M6.500 7.500 3.500 14a3 3 0 0 0 6 0zM17.500 7.500l-3 6.500a3 3 0 0 0 6 0z"/>',
  bell: '<path d="M6 16.500V11a6 6 0 0 1 12 0v5.500l1.600 2.200H4.400z"/><path d="M10 21.200a2.300 2.300 0 0 0 4 0"/>',
  eye: '<path d="M2.500 12S6 5.500 12 5.500 21.500 12 21.500 12 18 18.500 12 18.500 2.500 12 2.500 12z"/><circle cx="12" cy="12" r="3"/>',
  eyeoff: '<path d="M4 4l16 16M10.200 6a9.600 9.600 0 0 1 1.800-.200c6 0 9.500 6.200 9.500 6.200a17 17 0 0 1-2.600 3.300M6.600 7.600C3.900 9.400 2.500 12 2.500 12s3.500 6.500 9.500 6.500a9 9 0 0 0 4.400-1.100M9.900 10a3 3 0 0 0 4.100 4.100"/>',
  logout: '<path d="M14 4.500H6.500a2 2 0 0 0-2 2v11a2 2 0 0 0 2 2H14M10 12h10.500M17 8.500l3.500 3.500-3.500 3.500"/>',
  chevron: '<path d="M9.500 5.500 16 12l-6.500 6.500"/>',
  trend: '<path d="M3.500 17.500l6-6 4 4 7-8M15 7.500h5.500V13"/>',
  calendar: '<rect x="3.500" y="5" width="17" height="15.500" rx="2.500"/><path d="M3.500 9.500h17M8 3v4M16 3v4"/>',
  crown: '<path d="M3.500 8l4.500 4 4-6.500 4 6.500 4.500-4-1.800 10.500H5.300z"/>',
  target: '<circle cx="12" cy="12" r="8.500"/><circle cx="12" cy="12" r="4.500"/><circle cx="12" cy="12" r=".8"/>',
  adduser: '<circle cx="9.500" cy="8" r="3.500"/><path d="M3 20c0-3.800 2.900-6 6.500-6s6.500 2.200 6.500 6M18.500 8v6M15.500 11h6"/>',
  flag: '<path d="M5 21V4M5 4.500h11l-2 4 2 4H5"/>',
  up: '<path d="M6 14.500 12 8.500l6 6"/>',
  down: '<path d="M6 9.500l6 6 6-6"/>',
  filter: '<path d="M4 5h16l-6.200 7.300V19l-3.600-1.800v-4.900z"/>',
  // A snowflake: the Season Pass.
  pass: [0, 60, 120].map((a) => `<path transform="rotate(${a} 12 12)" d="M12 2.500v19M9.600 4.700 12 6.800l2.400-2.100M9.600 19.300 12 17.200l2.400 2.100"/>`).join(''),
};
export const icon = (name) => `<svg class="ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.800" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICON[name] || ''}</svg>`;
