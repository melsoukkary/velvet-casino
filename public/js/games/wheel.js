import * as ui from '../ui.js';
import { $, $$, html } from '../ui.js';
import { sound } from '../sound.js';
import * as fx from '../fx.js';

const colorFor = (m) => (m === 0 ? '#3a1a2a' : m < 1.5 ? '#2b6cb8' : m < 2 ? '#d22a4c' : m < 3 ? '#1fa763' : m < 5 ? '#ef7a1a' : '#ffc93c');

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
      <div class="wheel-wrap lucky"><div class="rim">${Array.from({ length: 24 }, (_, i) => `<i style="--i:${i}"></i>`).join('')}</div><div class="pointer"></div><canvas width="600" height="600"></canvas><div class="wheel-center" id="center">?</div></div>
      <div class="pills" id="hist"></div></div>`));

    const canvas = $('canvas:not(.amb)', stage);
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
        const sh = g.createRadialGradient(0, 0, R * 0.6, 0, 0, R); sh.addColorStop(0, 'rgba(0,0,0,.5)'); sh.addColorStop(0.55, 'rgba(0,0,0,0)'); sh.addColorStop(0.92, 'rgba(255,255,255,.16)'); sh.addColorStop(1, 'rgba(0,0,0,.25)');
        g.fillStyle = sh; g.fill();
        g.strokeStyle = '#e8b64c'; g.lineWidth = 2.5; g.stroke();
        if (m > 0) { g.save(); g.rotate(i * a); g.fillStyle = m >= 5 ? '#2b1a00' : '#fff'; g.font = '800 23px system-ui'; g.textAlign = 'center'; g.fillText(m + 'x', 0, -R + 40); g.restore(); }
      });
      g.beginPath(); g.arc(0, 0, R * 0.64, 0, Math.PI * 2); const hub = g.createRadialGradient(0, -60, 10, 0, 0, R * 0.64); hub.addColorStop(0, '#5a1428'); hub.addColorStop(1, '#1a060d'); g.fillStyle = hub; g.fill();
      g.lineWidth = 10; g.strokeStyle = '#d9a441'; g.stroke(); g.lineWidth = 2; g.strokeStyle = '#fff0bd'; g.stroke();
      for (let i = 0; i < n; i++) { const t = i * a + a / 2 - Math.PI / 2; g.beginPath(); g.arc(Math.cos(t) * (R - 9), Math.sin(t) * (R - 9), 5, 0, Math.PI * 2); g.fillStyle = '#fff3c9'; g.fill(); }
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
        $('.rim', stage).classList.add('run');
        const n = TABLES[risk].length;
        const from = rot % 360;
        rot = 360 * 6 + (360 - res.segment * (360 / n)) + (Math.random() - 0.5) * (280 / n);
        const pointer = $('.pointer', stage);
        $('#center', stage).textContent = '…';
        $('#center', stage).style.color = '';
        await fx.spin(canvas, from, rot, 4200, { seg: 360 / n, onTick: () => { sound.tick(); fx.replay(pointer, 'flap', 90); } });
        $('.rim', stage).classList.remove('run');
        const c = $('#center', stage);
        fx.replay(c, 'slam', 500);
        if (res.multiplier > 1) fx.pop(c, { n: 34, speed: 480, color: colorFor(res.multiplier), r: 210, colors: [colorFor(res.multiplier), '#ffffff', '#f5c542'] });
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
