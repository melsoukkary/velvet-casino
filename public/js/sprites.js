// Game pieces, drawn as SVG: slot symbols, gems, bombs, cars, the chicken, horses, the rocket,
// coins and a full deck of cards. They replace emoji, which look different on every device.
// sprite(name) gives markup for the page; spriteCanvas(name, px) gives a bitmap for canvas games.

const grad = (id, stops, xy = 'x1="0" y1="0" x2="0" y2="1"') => `<linearGradient id="${id}" ${xy}>${stops.map(([o, c]) => `<stop offset="${o}" stop-color="${c}"/>`).join('')}</linearGradient>`;
const ball = (id, stops, at = 'cx=".36" cy=".28" r=".82"') => `<radialGradient id="${id}" ${at}>${stops.map(([o, c]) => `<stop offset="${o}" stop-color="${c}"/>`).join('')}</radialGradient>`;

const DEFS = [
  ball('s-cherry', [[0, '#ff9aa8'], [0.28, '#f0304f'], [0.7, '#b20d31'], [1, '#5f0418']]),
  ball('s-lemon', [[0, '#fffbd0'], [0.35, '#ffe14a'], [0.78, '#eeb010'], [1, '#a96c05']]),
  ball('s-orange', [[0, '#ffe0a6'], [0.32, '#ffa22e'], [0.75, '#ee6c08'], [1, '#9a3a02']]),
  ball('s-grape', [[0, '#e3c0ff'], [0.35, '#9b4de0'], [0.8, '#5a1c9c'], [1, '#2d0a57']]),
  ball('s-emerald', [[0, '#d5ffe9'], [0.4, '#2fd58c'], [1, '#04603a']]),
  ball('s-iron', [[0, '#9ba3b5'], [0.3, '#4a5063'], [0.75, '#1d202b'], [1, '#08090d']]),
  ball('s-goldb', [[0, '#fffbe0'], [0.35, '#ffd766'], [0.75, '#d3901f'], [1, '#7d4a09']]),
  grad('s-gold', [[0, '#fff6cf'], [0.3, '#ffd766'], [0.55, '#d99a2b'], [0.75, '#ffe08a'], [1, '#9a5f12']]),
  grad('s-gold2', [[0, '#b8761b'], [0.5, '#ffe9a8'], [1, '#8a5210']], 'x1="0" y1="0" x2="1" y2="1"'),
  grad('s-red', [[0, '#ff7d86'], [0.45, '#e11d3f'], [1, '#85062a']]),
  grad('s-leaf', [[0, '#8fe07a'], [1, '#1f7a35']], 'x1="0" y1="0" x2="1" y2="1"'),
  grad('s-steel', [[0, '#ffffff'], [0.45, '#b7c2d0'], [1, '#596475']]),
  grad('s-ivory', [[0, '#ffffff'], [1, '#e5d5ba']]),
  grad('s-glass', [[0, '#c9ecff'], [1, '#2c5d80']]),
  grad('s-flame', [[0, '#fffbe0'], [0.3, '#ffd24a'], [0.65, '#ff7a1f'], [1, '#e0281f00']]),
  ball('s-blast', [[0, '#ffffff'], [0.25, '#fff0a0'], [0.55, '#ffa126'], [0.85, '#e8371c'], [1, '#7c0f10']], 'cx=".5" cy=".5" r=".5"'),
].join('');
export function installSprites() {
  if (!document.getElementById('s-gold')) document.body.insertAdjacentHTML('afterbegin', `<svg width="0" height="0" style="position:absolute" aria-hidden="true"><defs>${DEFS}</defs></svg>`);
}

const TAU = Math.PI * 2;
const n1 = (v) => +v.toFixed(1);
const shadow = (rx = 26, y = 92) => `<ellipse cx="50" cy="${y}" rx="${rx}" ry="5" fill="#000" opacity=".22"/>`;
const gloss = (d, o = 0.75) => `<path d="${d}" fill="#fff" opacity="${o}"/>`;

// A brilliant-cut stone seen from the side: crown facets on top, pavilion below.
const stone = (c) => `<path d="M26 20H74L95 43 50 92 5 43Z" fill="${c[3]}"/>
  <path d="M26 20 5 43H29Z" fill="${c[1]}"/><path d="M26 20 29 43 50 20Z" fill="${c[0]}"/><path d="M50 20 29 43H71Z" fill="${c[1]}"/><path d="M50 20 71 43 74 20Z" fill="${c[2]}"/><path d="M74 20 71 43H95Z" fill="${c[3]}"/>
  <path d="M5 43H29L50 92Z" fill="${c[2]}"/><path d="M29 43H71L50 92Z" fill="${c[1]}"/><path d="M41 43H59L50 92Z" fill="${c[0]}" opacity=".7"/><path d="M71 43H95L50 92Z" fill="${c[4]}"/>
  <path d="M26 20H74L95 43 50 92 5 43Z" fill="none" stroke="${c[4]}" stroke-width="2.500" stroke-linejoin="round"/><path d="M30 23H48L31 39Z" fill="#fff" opacity=".7"/>
  <path d="M80 8l2 6 6 2-6 2-2 6-2-6-6-2 6-2z" fill="#fff"/>`;

// Cars are drawn from above, nose pointing down the road (towards +y).
const car = (body, dark, extra = '', { w = 46, h = 84, cabin = true } = {}) => {
  const x = 50 - w / 2, y = 50 - h / 2;
  return `<rect x="${x + 3}" y="${y + 4}" width="${w}" height="${h}" rx="15" fill="#000" opacity=".35"/>
  ${[[x - 3, y + 13], [x + w - 4, y + 13], [x - 3, y + h - 28], [x + w - 4, y + h - 28]].map(([a, b]) => `<rect x="${a}" y="${b}" width="7" height="16" rx="3" fill="#0c0d12"/>`).join('')}
  <rect x="${x}" y="${y}" width="${w}" height="${h}" rx="14" fill="${dark}"/><rect x="${x + 3}" y="${y + 2}" width="${w - 6}" height="${h - 5}" rx="12" fill="${body}"/>
  ${cabin ? `<path d="M${x + 7} ${y + 24}q${w / 2 - 7}-9 ${w - 14} 0l-3 11h${-(w - 20)}z" fill="url(#s-glass)"/><path d="M${x + 7} ${y + h - 21}q${w / 2 - 7} 11 ${w - 14} 0l-3-13h${-(w - 20)}z" fill="url(#s-glass)"/><rect x="${x + 9}" y="${y + 35}" width="${w - 18}" height="${h - 69}" rx="4" fill="${dark}" opacity=".35"/>` : ''}
  <path d="M${x + 6} ${y + h - 5}h9M${x + w - 15} ${y + h - 5}h9" stroke="#fff6c9" stroke-width="5" stroke-linecap="round"/><path d="M${x + 7} ${y + 4}h7M${x + w - 14} ${y + 4}h7" stroke="#ff3b3b" stroke-width="4" stroke-linecap="round"/>
  <path d="M${x + 7} ${y + 12}V${y + h - 22}" stroke="#fff" stroke-width="2.500" opacity=".45" stroke-linecap="round"/>${extra}`;
};

const crownShape = (fill, s = 1, y = 50) => `<g transform="translate(50 ${y}) scale(${s})"><path d="M-28 16-33-14-14 1 0-23 14 1 33-14 28 16Z" fill="${fill}"/><rect x="-28" y="19" width="56" height="8" rx="3" fill="${fill}"/><circle cx="-33" cy="-18" r="5" fill="${fill}"/><circle cy="-28" r="6" fill="${fill}"/><circle cx="33" cy="-18" r="5" fill="${fill}"/></g>`;
const starShape = (r, r2, n = 5, cx = 50, cy = 50, turn = -Math.PI / 2) => `M${Array.from({ length: n * 2 }, (_, i) => { const a = turn + (i / (n * 2)) * TAU, k = i % 2 ? r2 : r; return `${n1(cx + Math.cos(a) * k)} ${n1(cy + Math.sin(a) * k)}`; }).join('L')}Z`;
const coinFace = (metal, dark, mark) => `<circle cx="50" cy="50" r="49" fill="${dark}"/><circle cx="50" cy="50" r="47" fill="url(#${metal})"/>
  <circle cx="50" cy="50" r="44" fill="none" stroke="${dark}" stroke-width="3" stroke-dasharray="1.500 3.100" opacity=".6"/><circle cx="50" cy="50" r="38" fill="none" stroke="${dark}" stroke-width="1.500" opacity=".8"/><circle cx="50" cy="51" r="38" fill="none" stroke="#fff" stroke-width="1" opacity=".7"/>
  <g transform="translate(0 1.500)">${mark('#ffffffb0')}</g>${mark(dark)}<path d="M14 36A40 40 0 0 1 62 11L30 78A40 40 0 0 1 14 36Z" fill="#fff" opacity=".2"/>`;

const ART = {
  cherry: () => `${shadow(30)}<path d="M33 62Q36 30 62 12M67 64Q70 34 62 12" fill="none" stroke="#3f7a2a" stroke-width="5" stroke-linecap="round"/><path d="M62 13Q82-2 96 16 80 30 62 13Z" fill="url(#s-leaf)"/><path d="M64 13Q80 10 92 16" stroke="#17602a" stroke-width="1.800" fill="none"/>
    <circle cx="69" cy="70" r="22" fill="url(#s-cherry)"/><circle cx="31" cy="67" r="23" fill="url(#s-cherry)"/>${gloss('M17 60Q20 48 31 48 24 53 23 62 20 66 17 60Z')}${gloss('M56 63Q59 52 69 52 62 57 61 65 58 68 56 63Z')}`,
  lemon: () => `${shadow(32)}<g transform="rotate(-24 50 50)"><path d="M5 50Q10 42 17 40 28 18 52 18 76 19 86 40 94 42 96 50 94 58 86 60 76 81 52 82 28 82 17 60 9 58 5 50Z" fill="url(#s-lemon)"/>${gloss('M26 42Q34 26 52 25 38 33 34 46 28 52 26 42Z')}<path d="M60 70q8-2 13-9M50 73h3" stroke="#c98a08" stroke-width="2.500" stroke-linecap="round" fill="none" opacity=".6"/></g><path d="M74 25Q80 4 98 8 94 27 74 25Z" fill="url(#s-leaf)"/>`,
  orange: () => `${shadow(30)}<circle cx="50" cy="55" r="36" fill="url(#s-orange)"/>${[[60, 44], [68, 56], [58, 66], [44, 72], [72, 70], [34, 62], [52, 84]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="1.700" fill="#a84300" opacity=".55"/>`).join('')}<path d="M50 22v-8" stroke="#5b3c1a" stroke-width="5" stroke-linecap="round"/><path d="M51 19Q62 0 84 7 78 26 51 19Z" fill="url(#s-leaf)"/>${gloss('M22 50Q26 30 44 26 32 36 30 52 25 60 22 50Z')}`,
  grape: () => `${shadow(24)}<path d="M50 22Q50 12 58 5" stroke="#5b3c1a" stroke-width="5" stroke-linecap="round" fill="none"/><path d="M52 20Q62 2 88 10 84 32 52 20Z" fill="url(#s-leaf)"/>${[[30, 32], [50, 30], [70, 32], [22, 47], [41, 47], [60, 47], [78, 47], [32, 62], [50, 62], [68, 62], [41, 76], [59, 76], [50, 88]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="11.500" fill="url(#s-grape)"/><circle cx="${x - 4}" cy="${y - 4}" r="2.600" fill="#fff" opacity=".75"/>`).join('')}`,
  bell: () => `${shadow(28, 94)}<circle cx="50" cy="13" r="6" fill="none" stroke="url(#s-gold)" stroke-width="5"/><circle cx="50" cy="82" r="10" fill="url(#s-goldb)"/><path d="M50 16C72 16 76 34 78 52 79 64 85 68 90 73 91 78 88 80 84 80H16C12 80 9 78 10 73 15 68 21 64 22 52 24 34 28 16 50 16Z" fill="url(#s-gold2)"/><path d="M11 73H89" stroke="#8a5210" stroke-width="3"/><path d="M24 58H76" stroke="#8a5210" stroke-width="2" opacity=".55"/>${gloss('M31 52Q31 28 46 22 38 34 39 56 32 64 31 52Z', 0.8)}`,
  diamond: () => `${shadow(18, 95)}${stone(['#f2fdff', '#a5ecff', '#5bc9f2', '#2a94d6', '#12558f'])}`,
  emerald: () => `${shadow(18, 95)}${stone(['#eafff3', '#8df5c2', '#3fd894', '#14a566', '#066340'])}`,
  seven: () => `${shadow(26, 94)}<path d="M16 12H86V30Q62 54 56 90H30Q36 56 58 34H34Q30 34 28 42H16Z" fill="url(#s-gold)" stroke="#7d4a09" stroke-width="2" stroke-linejoin="round"/><path d="M21 17H81V28Q57 52 51 85H36Q42 53 66 29H32Q26 29 24 37H21Z" fill="url(#s-red)"/>${gloss('M24 19H77V22H24Z', 0.65)}`,
  star: () => `${shadow(24, 94)}<path d="${starShape(47, 21, 5, 50, 52)}" fill="url(#s-gold2)" stroke="#8a5210" stroke-width="2.500" stroke-linejoin="round"/><path d="${starShape(35, 16, 5, 50, 52)}" fill="url(#s-goldb)"/>${gloss('M46 20 50 10 54 22 47 34 30 38Z', 0.6)}`,
  bomb: () => `${shadow(28)}<path d="M68 28Q74 12 88 17" fill="none" stroke="#d8b48a" stroke-width="5" stroke-linecap="round"/><path d="${starShape(12, 4.500, 6, 89, 17)}" fill="#ffd24a"/><circle cx="89" cy="17" r="4" fill="#fff"/><rect x="57" y="23" width="20" height="14" rx="4" transform="rotate(38 67 30)" fill="url(#s-steel)"/><circle cx="46" cy="58" r="33" fill="url(#s-iron)"/>${gloss('M22 52Q24 34 42 31 31 40 30 54 25 62 22 52Z', 0.5)}<path d="M62 84Q76 76 78 60" stroke="#ff8a3d" stroke-width="2.500" opacity=".5" fill="none" stroke-linecap="round"/>`,
  blast: () => `<path d="${starShape(50, 25, 11)}" fill="#7c0f10"/><path d="${starShape(46, 24, 11)}" fill="url(#s-blast)"/><path d="${starShape(27, 14, 9, 50, 50, 0.3)}" fill="#fff6c4"/><circle cx="50" cy="50" r="10" fill="#fff"/>`,
  skull: () => `<path d="M50 10C76 10 86 28 85 48 84 60 76 64 74 68L72 86H28L26 68C24 64 16 60 15 48 14 28 24 10 50 10Z" fill="url(#s-ivory)"/><ellipse cx="33" cy="48" rx="11" ry="12" fill="#2a1018"/><ellipse cx="67" cy="48" rx="11" ry="12" fill="#2a1018"/><circle cx="35" cy="49" r="3.500" fill="#ff4b4b"/><circle cx="65" cy="49" r="3.500" fill="#ff4b4b"/><path d="M50 58 43 69H57Z" fill="#2a1018"/><path d="M40 76V86M50 76V86M60 76V86" stroke="#2a1018" stroke-width="3"/>`,
  rocket: () => `<path d="M35 72Q50 120 65 72Z" fill="url(#s-flame)"/><path d="M31 48 12 74 33 70ZM69 48 88 74 67 70Z" fill="url(#s-red)"/><path d="M50 2C73 24 73 54 64 76H36C27 54 27 24 50 2Z" fill="url(#s-steel)"/><path d="M50 2C73 24 73 54 64 76H56C62 54 62 24 50 2Z" fill="#3d4859" opacity=".35"/><path d="M50 2C59 11 65 20 67 30H33C35 20 41 11 50 2Z" fill="url(#s-red)"/><circle cx="50" cy="44" r="10.500" fill="url(#s-gold)"/><circle cx="50" cy="44" r="7" fill="url(#s-glass)"/><circle cx="47.500" cy="41.500" r="2" fill="#fff"/><path d="M36 68H64" stroke="url(#s-gold)" stroke-width="5"/><path d="M45 70V80H55V70Z" fill="#313a48"/>`,
  // Side view, facing right.
  hen: () => `<g class="hen-legs" stroke="#f0942a" stroke-width="4.500" stroke-linecap="round" fill="none"><path d="M42 76V92M36 93H48"/><path d="M57 76V92M51 93H63"/></g><path class="hen-tail" d="M14 40Q2 28 8 20 18 24 21 33 18 18 27 14 33 24 31 42Z" fill="#f3e6cd"/><path d="M13 42C10 70 28 80 48 80S82 72 80 44C79 24 72 12 61 12S46 24 43 36C34 46 24 46 13 42Z" fill="url(#s-ivory)"/><path class="hen-wing" d="M25 52Q40 72 58 52 52 70 39 70 28 66 25 52Z" fill="#d5bf98"/><path d="M52 15Q48 3 57 7 59-3 65 6 73 0 71 14Z" fill="url(#s-red)"/><path d="M78 28 94 35 78 40Z" fill="#f7a52c"/><path d="M78 40Q84 50 78 52 73 48 74 40Z" fill="url(#s-red)"/><circle cx="68" cy="27" r="6.500" fill="#fff"/><circle cx="69.500" cy="27" r="3.800" fill="#1b1722"/><circle cx="71" cy="25.500" r="1.300" fill="#fff"/>`,
  car0: () => car('#e5334b', '#8d0f28'),
  car1: () => car('#ffc93c', '#a87205', '<rect x="39" y="44" width="22" height="10" rx="3" fill="#1b1722"/><path d="M43 49h14" stroke="#ffe9a8" stroke-width="3" stroke-dasharray="3 2"/>'),
  car2: () => car('#3f8cff', '#123f8f'),
  car3: () => car('#fff7ea', '#9aa5b5', '<path d="M27 36H73V66H27Z" fill="#1f2f4f"/><rect x="36" y="45" width="28" height="9" rx="4" fill="#111"/><rect x="37" y="46" width="13" height="7" rx="3" fill="#ff3347"/><rect x="50" y="46" width="13" height="7" rx="3" fill="#3f8cff"/>', { cabin: true }),
  car4: () => car('#21b573', '#0a6039'),
  car5: () => car('#f08a24', '#8a4205', `<rect x="28" y="6" width="44" height="60" rx="4" fill="#f6ead4"/><path d="M28 18H72M28 30H72M28 42H72M28 54H72" stroke="#cdb994" stroke-width="2"/><path d="M33 74Q50 69 67 74L64 83H36Z" fill="url(#s-glass)"/>`, { w: 48, h: 92, cabin: false }),
  car6: () => car('#a05cf0', '#4a1c86', '<path d="M44 9V91M56 9V91" stroke="#fff" stroke-width="5"/>', { w: 44 }),
  coinH: () => coinFace('s-gold', '#8a5210', (c) => crownShape(c, 0.78, 52)),
  coinT: () => coinFace('s-steel', '#4b5566', (c) => `<path d="${starShape(28, 12)}" fill="${c}"/>`),
  ballgold: () => `<circle cx="50" cy="50" r="48" fill="url(#s-goldb)"/><ellipse cx="36" cy="28" rx="15" ry="9" transform="rotate(-32 36 28)" fill="#fff" opacity=".85"/>`,
};

const VB = '0 0 100 100';
export const sprite = (name, cls = '') => `<svg class="spr ${cls}" viewBox="${VB}" aria-hidden="true">${ART[name]()}</svg>`;

// The same drawing as an image address: cheap to repeat many times (slot reels).
const urls = new Map();
export function spriteUrl(name, px = 160) {
  if (!urls.has(name)) urls.set(name, 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="${VB}" width="${px}" height="${px}"><defs>${DEFS}</defs>${ART[name]()}</svg>`));
  return urls.get(name);
}

// Bitmap version for canvas games. It fills itself in a moment after the call (SVG decoding is async).
const bitmaps = new Map();
export function spriteCanvas(name, px = 128) {
  const key = name + px;
  if (bitmaps.has(key)) return bitmaps.get(key);
  const c = document.createElement('canvas');
  c.width = c.height = px;
  const img = new Image();
  img.onload = () => { c.getContext('2d').drawImage(img, 0, 0, px, px); c.ready = true; };
  img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="${VB}" width="${px}" height="${px}"><defs>${DEFS}</defs>${ART[name]()}</svg>`);
  bitmaps.set(key, c);
  return c;
}

// Scratch-card symbols arrive from the server as emoji; everything else keeps its own text.
const EMOJI = { '💎': 'diamond', '7️⃣': 'seven', '🍒': 'cherry', '🍋': 'lemon', '⭐': 'star' };
export const symbol = (e) => (EMOJI[e] ? sprite(EMOJI[e]) : e);

// Horse and jockey, facing right. The legs are separate groups so CSS can make them gallop.
export const horse = (silk, coat = '#7a4522') => `<svg class="horse" viewBox="0 0 120 84" aria-hidden="true">
  <g fill="#3b2010"><path class="leg l1" d="M33 48 41 48 38 63 41 79H35L31 63Z"/><path class="leg l2" d="M82 48 90 47 89 62 93 78H87L82 63Z"/></g>
  <path class="h-tail" d="M27 33Q8 30 5 52 14 44 22 46 20 40 30 40Z" fill="#23120a"/>
  <g fill="${coat}"><path class="leg l3" d="M27 46 39 48 33 63 35 79H28L26 63Z"/><path class="leg l4" d="M75 48 86 48 82 63 86 79H79L76 63Z"/></g>
  <path d="M26 34Q34 26 50 30 66 33 78 28 88 16 97 10L101 4 103 11Q110 18 117 27 116 33 109 31 103 27 99 28 93 38 88 48 82 55 66 53 48 52 36 54 24 50 26 34Z" fill="${coat}"/>
  <path d="M78 28Q86 14 98 8L97 16Q88 24 84 33Z" fill="#23120a"/><circle cx="105" cy="18" r="1.800" fill="#140a05"/><path d="M28 34Q36 28 50 32 66 35 78 30" stroke="#fff" stroke-width="2" opacity=".25" fill="none"/>
  <path d="M46 31H68L66 41H49Z" fill="${silk}"/><path d="M101 25 70 26" stroke="#1b1008" stroke-width="1.800"/>
  <path d="M55 33 64 24 60 16 70 14 78 25 72 27 68 23 64 36Z" fill="#fffaf0"/><path d="M56 22Q52 6 66 6 75 8 72 19L80 25 78 28 66 22 62 27Z" fill="${silk}"/><circle cx="74" cy="7" r="5" fill="#e2b08a"/><path d="M67 7Q68-1 76 0 82 2 82 6L67 8Z" fill="${silk}"/><path d="M60 10Q62 18 70 19" stroke="#fff" stroke-width="2" opacity=".5" fill="none"/></svg>`;

// ----------------------------------- Cards ------------------------------------
const PIP = [
  'M0-12C4-5 11-1 11 4.500 11 9.500 4.500 10 1.800 6.500L4 12H-4L-1.800 6.500C-4.500 10-11 9.500-11 4.500-11-1-4-5 0-12Z',
  'M0 11C-16 0-11-12-4-11-1.500-10.500 0-8 0-6.500 0-8 1.500-10.500 4-11 11-12 16 0 0 11Z',
  'M0-12 8.500 0 0 12-8.500 0Z',
  'M0-12A5.200 5.200 0 0 1 4.200-3.600 5.200 5.200 0 1 1 1.700 4.800L4 12H-4L-1.700 4.800A5.200 5.200 0 1 1-4.200-3.600 5.200 5.200 0 0 1 0-12Z',
];
const INK = ['#1b1722', '#c8102e', '#c8102e', '#1b1722'];
// Where the pips sit on a real card: [x, y] in a 100 x 140 card.
const L = 33, M = 50, R = 67, T = 31, B = 109, C = 70;
const SPOTS = {
  2: [[M, T], [M, B]], 3: [[M, T], [M, C], [M, B]], 4: [[L, T], [R, T], [L, B], [R, B]], 5: [[L, T], [R, T], [M, C], [L, B], [R, B]],
  6: [[L, T], [R, T], [L, C], [R, C], [L, B], [R, B]], 7: [[L, T], [R, T], [M, 50], [L, C], [R, C], [L, B], [R, B]],
  8: [[L, T], [R, T], [M, 50], [L, C], [R, C], [M, 90], [L, B], [R, B]],
  9: [[L, T], [R, T], [L, 57], [R, 57], [M, C], [L, 83], [R, 83], [L, B], [R, B]],
  10: [[L, T], [R, T], [M, 44], [L, 57], [R, 57], [L, 83], [R, 83], [M, 96], [L, B], [R, B]],
};
const pipAt = (s, x, y, k, flip) => `<path d="${PIP[s]}" fill="${INK[s]}" transform="translate(${x} ${y}) scale(${flip ? -k : k})"/>`;

// One half of a court card; the other half is the same drawing turned upside down.
function court(r, s) {
  const red = s === 1 || s === 2;
  const main = red ? '#c8102e' : '#24457e', alt = red ? '#24457e' : '#b3122f', gold = '#e8b23a', ink = '#1d1420';
  const hair = { 11: '#d99a3a', 12: '#7a3d1a', 13: '#8b8078' }[r];
  const robe = `<path d="M20 70V63Q24 50 41 47L50 56 59 47Q76 50 80 63V70Z" fill="${main}" stroke="${ink}" stroke-width="1"/><path d="M41 47 50 70 59 47 50 53Z" fill="${gold}" stroke="${ink}" stroke-width=".8"/><path d="M24 70 32 52 38 49 34 70ZM76 70 68 52 62 49 66 70Z" fill="${alt}"/><path d="M33 53v17M67 53v17" stroke="${gold}" stroke-width="1.800" stroke-dasharray="2 2"/>`;
  const face = `<path d="M41 27H59V38Q58 48 50 49 42 48 41 38Z" fill="#fbe3c8" stroke="${ink}" stroke-width=".9"/><path d="M44 34h4M52 34h4" stroke="${ink}" stroke-width="1.500" stroke-linecap="round"/><path d="M50 35v5h-1.500" stroke="${ink}" stroke-width=".8" fill="none"/><path d="M47.500 43.500q2.500 1.600 5 0" stroke="#b3122f" stroke-width="1.500" fill="none" stroke-linecap="round"/>`;
  if (r === 13) return `${robe}<path d="M37 27H42V40Q38 46 35 43ZM63 27H58V40Q62 46 65 43Z" fill="${hair}"/>${face}<path d="M41 40Q44 43 50 42 56 43 59 40 60 56 50 59 40 56 41 40Z" fill="${hair}" stroke="${ink}" stroke-width=".7"/><path d="M47.500 45.500h5" stroke="#b3122f" stroke-width="1.600"/><path d="M36 28 33 12 42 19 50 8 58 19 67 12 64 28Z" fill="${gold}" stroke="${ink}" stroke-width="1"/><path d="M36 26H64" stroke="${main}" stroke-width="3"/><path d="M50 12v7M46.500 15h7" stroke="${ink}" stroke-width="1.200"/><path d="M79 70V22M74 30h10" stroke="${gold}" stroke-width="3.500"/><path d="M79 12 82 24H76Z" fill="${alt}"/>`;
  if (r === 12) return `${robe}<path d="M36 26Q31 44 36 56L43 48V28ZM64 26Q69 44 64 56L57 48V28Z" fill="${hair}"/>${face}<path d="M41 30Q45 24 50 27 55 24 59 30V25H41Z" fill="${hair}"/><path d="M37 25Q36 14 43 17 46 9 50 13 54 9 57 17 64 14 63 25 50 20 37 25Z" fill="${gold}" stroke="${ink}" stroke-width="1"/><circle cx="50" cy="17" r="2" fill="${alt}"/><path d="M42 49Q50 55 58 49" stroke="#fff" stroke-width="2" stroke-dasharray=".1 2.800" stroke-linecap="round" fill="none"/><path d="M77 66Q80 50 78 44" stroke="#2c7a3d" stroke-width="2" fill="none"/>${[0, 1, 2, 3, 4].map((i) => `<circle cx="${n1(78 + Math.cos(i * 1.257) * 4)}" cy="${n1(40 + Math.sin(i * 1.257) * 4)}" r="3.200" fill="${alt}"/>`).join('')}<circle cx="78" cy="40" r="2.400" fill="${gold}"/>`;
  return `${robe}<path d="M36 28Q34 42 38 47L43 43V28ZM64 28Q66 42 62 47L57 43V28Z" fill="${hair}"/>${face}<path d="M35 28Q34 15 50 15 68 15 66 28Z" fill="${main}" stroke="${ink}" stroke-width="1"/><path d="M34 28H67" stroke="${gold}" stroke-width="3.500"/><path d="M62 18Q78 8 82 20 72 18 64 24Z" fill="${alt}" stroke="${ink}" stroke-width=".7"/><path d="M22 70V20" stroke="${gold}" stroke-width="3"/><path d="M22 10Q32 18 28 30L22 26 16 30Q12 18 22 10Z" fill="#aab4c2" stroke="${ink}" stroke-width=".8"/>`;
}
const faces = new Map();
export function cardFace(r, s) {
  const key = r * 10 + s;
  if (faces.has(key)) return faces.get(key);
  let body;
  if (r === 1) body = `${s === 0 ? `<circle cx="50" cy="70" r="31" fill="none" stroke="#b9842f" stroke-width="1"/><circle cx="50" cy="70" r="28" fill="none" stroke="#b9842f" stroke-width="2" stroke-dasharray=".1 4.400" stroke-linecap="round"/>` : ''}${pipAt(s, 50, 70, 1.95)}`;
  else if (r > 10) {
    const half = court(r, s);
    body = `<rect x="17" y="13" width="66" height="114" rx="3" fill="#fffdf5" stroke="#b9842f" stroke-width="1"/><g>${half}</g><g transform="rotate(180 50 70)">${half}</g><path d="M18 70H82" stroke="#e8b23a" stroke-width="2"/>${pipAt(s, 26, 23, 0.5)}${pipAt(s, 74, 117, 0.5, true)}`;
  } else body = SPOTS[r].map(([x, y]) => pipAt(s, x, y, 0.82, y > 70)).join('');
  const svg = `<svg class="face" viewBox="0 0 100 140" aria-hidden="true">${body}</svg>`;
  faces.set(key, svg);
  return svg;
}
export const suitPip = (s) => `<svg viewBox="-13 -13 26 26" aria-hidden="true"><path d="${PIP[s]}" fill="${INK[s]}"/></svg>`;

// A coin with real thickness: two faces and a stack of discs between them for the milled edge.
export const coin3d = `${Array.from({ length: 9 }, (_, i) => `<div class="edge" style="transform:translateZ(${i * 2 - 8}px)"></div>`).join('')}<div class="face heads">${sprite('coinH')}</div><div class="face tails">${sprite('coinT')}</div>`;
