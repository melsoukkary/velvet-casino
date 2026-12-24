import * as ui from '../ui.js';
import { $, $$, html, fmt } from '../ui.js';
import { sound } from '../sound.js';
import * as fx from '../fx.js';

const R = 130; // board radius in SVG units: the double ring's outer edge
const C = 160; // centre
const NUMBERS = [20, 1, 18, 4, 13, 6, 10, 15, 2, 17, 3, 19, 7, 16, 8, 11, 14, 9, 12, 5];
const TAU = Math.PI * 2;
const n1 = (v) => +v.toFixed(2);
const pt = (r, a) => [n1(C + Math.sin(a) * r), n1(C - Math.cos(a) * r)];
const SWATCH = { bull: '#c81e3a', outer: '#1c7a45', treble: 'linear-gradient(90deg,#c81e3a 50%,#1c7a45 50%)', double: 'linear-gradient(90deg,#1c7a45 50%,#c81e3a 50%)', single: 'linear-gradient(90deg,#efe3c4 50%,#1d1922 50%)', miss: '#3a3442' };

// The board: 20 wedges, the zones drawn at the radii the server uses.
function board(zones) {
  const band = (id) => zones.find((z) => z.id === id).bands;
  const wedge = (r1, r2, i, fill) => {
    const a1 = ((i - 0.5) / 20) * TAU, a2 = ((i + 0.5) / 20) * TAU;
    const [x1, y1] = pt(r2, a1), [x2, y2] = pt(r2, a2), [x3, y3] = pt(r1, a2), [x4, y4] = pt(r1, a1);
    return `<path d="M${x1} ${y1}A${r2} ${r2} 0 0 1 ${x2} ${y2}L${x3} ${y3}A${r1} ${r1} 0 0 0 ${x4} ${y4}Z" fill="${fill}"/>`;
  };
  const ring = ([a, b], even, odd) => Array.from({ length: 20 }, (_, i) => wedge(a * R, b * R, i, i % 2 ? odd : even)).join('');
  const [bull] = band('bull'), [outer] = band('outer'), [treble] = band('treble'), [dbl] = band('double');
  const radii = [outer[0], outer[1], treble[0], treble[1], dbl[0], dbl[1]];
  return `<svg class="db-svg" viewBox="0 0 320 320" role="img" aria-label="Dartboard">
    <circle cx="${C}" cy="${C + 5}" r="${R * 1.17}" fill="#000" opacity=".35"/>
    <circle cx="${C}" cy="${C}" r="${R * 1.17}" fill="url(#a-brass)"/>
    <circle cx="${C}" cy="${C}" r="${R * 1.15}" fill="#16121b"/>
    ${NUMBERS.map((n, i) => { const [x, y] = pt(R * 1.075, (i / 20) * TAU); return `<text x="${x}" y="${y + 4}" class="db-num">${n}</text>`; }).join('')}
    ${band('single').map((b) => ring(b, '#1d1922', '#efe3c4')).join('')}
    ${ring(treble, '#c81e3a', '#1c7a45')}${ring(dbl, '#c81e3a', '#1c7a45')}
    <circle cx="${C}" cy="${C}" r="${outer[1] * R}" fill="#1c7a45"/><circle cx="${C}" cy="${C}" r="${bull[1] * R}" fill="#c81e3a"/>
    <g fill="none" stroke="#c9bf9f" stroke-width=".9" opacity=".85">${radii.map((r) => `<circle cx="${C}" cy="${C}" r="${n1(r * R)}"/>`).join('')}
      ${Array.from({ length: 20 }, (_, i) => { const a = ((i + 0.5) / 20) * TAU; const [x1, y1] = pt(outer[1] * R, a), [x2, y2] = pt(R, a); return `<path d="M${x1} ${y1}L${x2} ${y2}"/>`; }).join('')}</g>
    <circle cx="${C}" cy="${C}" r="${R}" fill="url(#a-shine)" opacity=".22"/>
    <g class="db-darts"></g>
  </svg>`;
}
// A dart with its tip at (0,0) and the flight towards the lower right, as if thrown from there.
const DART = `<g class="dart-body" transform="rotate(32)"><path d="M0 0 15-3V3Z" fill="url(#a-steel)"/><rect x="14" y="-5" width="34" height="10" rx="4.5" fill="url(#a-brass)"/><path d="M20-5v10M27-5v10M34-5v10" stroke="#8a5917" stroke-width="1.6"/><rect x="47" y="-2" width="34" height="4" fill="#2a2433"/><path d="M78 0 110-22 115-16 94 0 115 16 110 22Z" fill="url(#a-red)" stroke="#5a0d1f" stroke-width="1.6" stroke-linejoin="round"/></g>`;

export default {
  id: 'darts', name: 'Darts', icon: '🎯', tag: 'INSTANT',
  desc: 'One dart, one throw. Pick your risk: the bullseye pays up to 100x.',
  mount(view, ctx) {
    const P = ctx.config.games.darts;
    const rtp = ctx.config.games.rtp?.darts?.by || {};
    const { controls, stage, banner } = ui.gameShell(view, this);
    let risk = P.risks[localStorage.getItem('vc_darts_risk')] ? localStorage.getItem('vc_darts_risk') : 'medium';
    let busy = false;

    const bet = ui.betControl('darts', ctx);
    controls.append(bet.el);
    controls.append(html(`<div>
      <div class="field"><span>Risk</span><div class="seg db-risk">${Object.keys(P.risks).map((k) => `<button data-r="${k}">${k[0].toUpperCase() + k.slice(1)}</button>`).join('')}</div></div>
      <div class="info-line">Return to player <b id="rtp"></b></div>
      <button class="btn btn-primary btn-block" id="throw">THROW</button>
      <p class="muted" style="font-size:.8rem">Every throw lands somewhere on the board, or misses it. The ring it hits decides the payout. Higher risk: bigger hits, more throws that pay nothing.</p></div>`));
    stage.append(html(`<div class="db-wrap">
      <div class="db-board">${board(P.zones)}<div class="db-hit" id="hit"></div></div>
      <div class="db-legend panel"><h3>Payouts</h3><div id="legend"></div></div>
      <div class="pills" id="hist"></div></div>`));

    const svg = $('.db-svg', stage);
    const darts = $('.db-darts', stage);
    function legend(hit = null) {
      const t = P.risks[risk];
      const rows = P.zones.map((z) => ({ ...z, mult: t[z.id][0], p: t[z.id][1] })).sort((a, b) => b.mult - a.mult);
      $('#legend', stage).innerHTML = rows.map((z) => `<div class="db-row ${z.id === hit ? 'on' : ''} ${z.mult === 0 ? 'zero' : ''}" data-z="${z.id}">
        <i style="background:${SWATCH[z.id]}"></i><span class="grow">${z.name}</span><b>${z.mult ? z.mult + 'x' : '0x'}</b><small>${(z.p / 10).toFixed(1)}%</small></div>`).join('');
      $('#rtp', controls).textContent = rtp[risk] ? rtp[risk] + '%' : '';
      $$('.db-risk button', controls).forEach((b) => b.classList.toggle('on', b.dataset.r === risk));
    }
    $$('.db-risk button', controls).forEach((b) => b.addEventListener('click', () => {
      if (busy) return;
      risk = b.dataset.r;
      localStorage.setItem('vc_darts_risk', risk);
      sound.click();
      legend();
    }));

    async function throwDart() {
      if (busy) return;
      busy = true;
      $('#throw', controls).disabled = true;
      bet.disable(true);
      const res = await ctx.play('darts', 'throw', { bet: bet.get(), risk }).catch(() => null);
      if (!res) { busy = false; $('#throw', controls).disabled = false; bet.disable(false); return; }
      const a = (res.angle / 360) * TAU;
      const [x, y] = pt(res.r * R, a);
      // Older darts fade, and only the last few stay on the board.
      $$('.dart', darts).forEach((d) => d.classList.add('old'));
      while (darts.children.length > 3) darts.firstElementChild.remove();
      const g = document.createElementNS('http://www.w3.org/2000/svg', 'g');
      g.setAttribute('class', 'dart');
      g.setAttribute('transform', `translate(${x} ${y})`);
      g.innerHTML = `<circle class="dart-pulse" r="4"/><g class="dart-fly">${DART}</g>`;
      darts.append(g);
      sound.click();
      if (!fx.reduced()) {
        await $('.dart-fly', g).animate([
          { transform: 'translate(150px, 190px) scale(1.9)', opacity: 0 },
          { transform: 'translate(40px, 50px) scale(1.25)', opacity: 1, offset: 0.7 },
          { transform: 'translate(0, 0) scale(1)', opacity: 1 },
        ], { duration: 430, easing: 'cubic-bezier(.3,.6,.4,1)' }).finished.catch(() => {});
      }
      if (!g.isConnected) return; // left the game mid-throw
      g.classList.add('in');
      fx.replay($('.db-board', stage), 'thud', 260);
      const won = res.multiplier > 0;
      sound[won ? 'gem' : 'lose']();
      // The payout pops up where the dart landed.
      const box = svg.getBoundingClientRect();
      const hit = $('#hit', stage);
      hit.textContent = won ? res.multiplier + 'x' : res.zone === 'miss' ? 'Miss' : '0x';
      hit.className = 'db-hit show ' + (res.multiplier > 1 ? 'up' : won ? 'mid' : 'down');
      hit.style.left = ((x / 320) * box.width) + 'px';
      hit.style.top = ((y / 320) * box.height) + 'px';
      if (res.multiplier >= 5) fx.pop(hit, { n: 26 + Math.min(40, res.multiplier), speed: 420, colors: fx.GOLD });
      legend(res.zone);
      const name = P.zones.find((z) => z.id === res.zone).name;
      ui.pill($('#hist', stage), hit.textContent, res.multiplier > 1 ? 'g' : res.multiplier > 0 ? 'y' : 'r', 16);
      ui.showBanner(banner, res, ctx.cur, name);
      ctx.settle(res);
      busy = false;
      $('#throw', controls).disabled = false;
      bet.disable(false);
    }
    $('#throw', controls).addEventListener('click', throwDart);
    const onKey = (e) => { if (e.target === document.body && e.code === 'Space') { e.preventDefault(); throwDart(); } };
    document.addEventListener('keydown', onKey);
    legend();
    return () => document.removeEventListener('keydown', onKey);
  },
};
