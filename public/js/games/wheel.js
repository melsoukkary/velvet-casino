import * as ui from '../ui.js';
import { $, $$, html, sleep } from '../ui.js';
import { sound } from '../sound.js';

const colorFor = (m) => (m === 0 ? '#2a1a4a' : m < 1.5 ? '#6d28d9' : m < 2 ? '#8b5cf6' : m < 3 ? '#16a34a' : m < 5 ? '#ea580c' : '#f5c542');

export default {
  id: 'wheel', name: 'Lucky Wheel', icon: '🌀', tag: 'UP TO 29.4x',
  desc: 'Spin a 30-segment wheel. Pick your risk level.',
  mount(view, ctx) {
    const { controls, stage, banner } = ui.gameShell(view, this);
    const TABLES = ctx.config.games.wheel;
    let risk = localStorage.getItem('vc_wheel_risk') || 'medium';
    let busy = false;
    let rot = 0;

    const bet = ui.betControl('wheel', ctx);
    controls.append(bet.el);
    controls.append(html(`<div>
      <label class="field"><span>Risk</span><div class="seg" id="risk"><button data-r="low">Low</button><button data-r="medium">Medium</button><button data-r="high">High</button></div></label>
      <button class="btn btn-primary btn-block" id="spin">SPIN</button>
      <div class="legend" id="legend"></div></div>`));
    stage.append(html(`<div style="display:flex;flex-direction:column;align-items:center">
      <div class="wheel-wrap lucky"><div class="pointer"></div><canvas width="600" height="600"></canvas><div class="wheel-center" id="center">?</div></div>
      <div class="pills" id="hist"></div></div>`));

    const canvas = $('canvas', stage);
    const g = canvas.getContext('2d');
    function draw() {
      const segs = TABLES[risk];
      const n = segs.length, a = (Math.PI * 2) / n, R = 300;
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.clearRect(0, 0, 600, 600);
      g.translate(R, R);
      segs.forEach((m, i) => {
        const a0 = -Math.PI / 2 + i * a - a / 2;
        g.beginPath(); g.moveTo(0, 0); g.arc(0, 0, R, a0, a0 + a); g.closePath();
        g.fillStyle = colorFor(m); g.fill();
        g.strokeStyle = '#0d0716'; g.lineWidth = 3; g.stroke();
        if (m > 0) { g.save(); g.rotate(i * a); g.fillStyle = m >= 5 ? '#2b1a00' : '#fff'; g.font = 'bold 22px system-ui'; g.textAlign = 'center'; g.fillText(m + 'x', 0, -R + 40); g.restore(); }
      });
      g.beginPath(); g.arc(0, 0, R * 0.64, 0, Math.PI * 2); g.fillStyle = '#170c2a'; g.fill();
      const counts = {};
      segs.forEach((m) => (counts[m] = (counts[m] || 0) + 1));
      $('#legend', controls).innerHTML = Object.keys(counts).map(Number).sort((x, y) => y - x)
        .map((m) => `<span><i style="background:${colorFor(m)}"></i>${m}x <em>${counts[m]}/30</em></span>`).join('');
      $$('#risk button', controls).forEach((b) => b.classList.toggle('on', b.dataset.r === risk));
    }
    $('#risk', controls).addEventListener('click', (e) => {
      if (!e.target.dataset.r || busy) return;
      risk = e.target.dataset.r; localStorage.setItem('vc_wheel_risk', risk); sound.click(); draw();
    });
    draw();

    $('#spin', controls).addEventListener('click', async () => {
      if (busy) return;
      busy = true;
      $('#spin', controls).disabled = true;
      $$('#risk button', controls).forEach((b) => (b.disabled = true));
      const res = await ctx.play('wheel', 'spin', { bet: bet.get(), risk }).catch(() => null);
      if (res) {
        sound.spin();
        const n = TABLES[risk].length;
        rot = rot - (rot % 360) + 360 * 5 + (360 - res.segment * (360 / n)) + (Math.random() - 0.5) * (300 / n);
        canvas.style.transition = 'transform 3.6s cubic-bezier(.12,.7,.2,1)';
        canvas.style.transform = `rotate(${rot}deg)`;
        const ticker = setInterval(sound.tick, 110);
        await sleep(3700);
        clearInterval(ticker);
        const c = $('#center', stage);
        c.textContent = res.multiplier + 'x';
        c.style.color = res.multiplier > 0 ? colorFor(res.multiplier) : 'var(--muted)';
        ui.pill($('#hist', stage), res.multiplier + 'x', res.multiplier >= 1 ? 'g' : 'r', 14);
        ui.showBanner(banner, res, ctx.cur);
        ctx.settle(res);
      }
      busy = false;
      $('#spin', controls).disabled = false;
      $$('#risk button', controls).forEach((b) => (b.disabled = false));
    });
  },
};
