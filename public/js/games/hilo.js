import * as ui from '../ui.js';
import { $, html, fmt } from '../ui.js';
import { sound } from '../sound.js';
import * as fx from '../fx.js';

const pct = (p) => (p * 100).toFixed(1) + '%';

export default {
  id: 'hilo', name: 'Hi-Lo', icon: '🔼', tag: 'CARDS',
  desc: 'Guess if the next card is higher or lower. Build a streak, cash out.',
  mount(view, ctx) {
    const { controls, stage, banner } = ui.gameShell(view, this, { felt: true });
    let st = null; // current server state
    let busy = false;

    const bet = ui.betControl('hilo', ctx);
    controls.append(bet.el);
    controls.append(html(`<div>
      <button class="btn btn-primary btn-block" id="go">START</button>
      <div class="hilo-actions">
        <button class="btn btn-green" id="hi" disabled>▲ Higher or same<small id="hiInfo"></small></button>
        <button class="btn btn-red" id="lo" disabled>▼ Lower or same<small id="loInfo"></small></button>
      </div>
      <button class="btn btn-block" id="skip" disabled>⏭ Skip card</button>
      <div class="info-line" style="margin-top:12px">Current multiplier <b id="mult">1.00x</b></div>
      <p class="muted" style="font-size:.8rem">Aces are low, Kings are high. Skipping is free. Cash out after at least one correct guess.</p></div>`));
    stage.append(html(`<div style="width:100%;display:flex;flex-direction:column;align-items:center">
      <div class="cards" id="card" style="min-height:0"></div>
      <div class="hilo-trail" id="trail"></div></div>`));

    const go = $('#go', controls);
    const cardBox = $('#card', stage);
    function showCard(c) {
      cardBox.innerHTML = '';
      const el = ui.cardEl(c, { flip: true });
      el.classList.add('big-card');
      cardBox.append(el);
      sound.card();
    }
    // Only the newest card slides in; the ones already in the trail stay put.
    let trailLen = 0;
    function trail(history) {
      $('#trail', stage).innerHTML = '';
      const first = Math.max(0, history.length - 10);
      const grew = history.length > trailLen;
      trailLen = history.length;
      history.slice(-10).forEach((h, i) => {
        const el = html(`<div class="trail-item"></div>`);
        const c = ui.cardEl(h.card); c.classList.add('mini-card'); if (!grew || first + i < history.length - 1) c.classList.add('dealt'); el.append(c);
        el.append(html(`<span>${h.dir === 'higher' ? '▲' : h.dir === 'lower' ? '▼' : '⏭'}</span>`));
        $('#trail', stage).append(el);
      });
    }
    function setPlaying(res) {
      st = res;
      const playing = res && res.state === 'playing';
      bet.disable(playing);
      $('#hi', controls).disabled = !playing;
      $('#lo', controls).disabled = !playing;
      $('#skip', controls).disabled = !playing;
      if (playing) {
        const r = res.card.r;
        $('#hiInfo', controls).textContent = `${res.higher.toFixed(2)}x · ${pct((14 - r) / 13)}`;
        $('#loInfo', controls).textContent = `${res.lower.toFixed(2)}x · ${pct(r / 13)}`;
        $('#mult', controls).textContent = res.mult.toFixed(2) + 'x';
        const canCash = res.mult !== 1 || res.history.some((h) => h.dir !== 'skip');
        go.className = 'btn btn-primary btn-block';
        go.textContent = canCash ? `CASH OUT ${fmt(res.bet * res.mult)}` : 'Make a guess…';
        go.disabled = !canCash;
      } else {
        $('#hiInfo', controls).textContent = '';
        $('#loInfo', controls).textContent = '';
        go.textContent = 'START';
        go.disabled = false;
      }
    }

    async function act(action, body) {
      if (busy) return;
      busy = true;
      const res = await ctx.play('hilo', action, body).catch(() => null);
      busy = false;
      if (!res) { setPlaying(st); return; }
      if (action !== 'cashout') showCard(res.card); // cashing out keeps the same card
      trail(res.history || []);
      if (res.state === 'playing') {
        if (action === 'guess' && body.dir !== 'skip') { sound.gem(); fx.pop(cardBox, { n: 24, speed: 380, color: '#22c55e', r: 130, colors: ['#86efac', '#22c55e', '#ffffff'] }); }
        setPlaying(res);
        return;
      }
      ui.showBanner(banner, res, ctx.cur, res.state === 'bust' ? 'Wrong guess!' : 'Cashed out');
      if (res.state === 'bust') { sound.lose(); fx.replay(stage, 'shake', 500); }
      ctx.settle(res, { effects: res.state !== 'bust' });
      setPlaying(null);
      $('#mult', controls).textContent = res.state === 'cashed' ? res.mult.toFixed(2) + 'x' : '0.00x';
    }

    go.addEventListener('click', () => (st && st.state === 'playing' ? act('cashout') : act('start', { bet: bet.get() })));
    $('#hi', controls).addEventListener('click', () => act('guess', { dir: 'higher' }));
    $('#lo', controls).addEventListener('click', () => act('guess', { dir: 'lower' }));
    $('#skip', controls).addEventListener('click', () => act('guess', { dir: 'skip' }));
    const onKey = (e) => {
      if (e.target !== document.body) return;
      if (e.code === 'ArrowUp') $('#hi', controls).click();
      if (e.code === 'ArrowDown') $('#lo', controls).click();
      if (e.code === 'Space') { e.preventDefault(); if (!go.disabled) go.click(); }
    };
    document.addEventListener('keydown', onKey);

    cardBox.append(Object.assign(ui.cardEl(null), { className: 'card back big-card' }));
    ctx.play('hilo', 'state').then((res) => { if (res.state === 'playing') { showCard(res.card); trail(res.history); setPlaying(res); } }).catch(() => {});
    return () => document.removeEventListener('keydown', onKey);
  },
};
