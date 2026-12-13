import * as ui from '../ui.js';
import { $, $$, html, fmt, sleep } from '../ui.js';
import { sound } from '../sound.js';
import * as fx from '../fx.js';
import { sprite } from '../sprites.js';

const GEM = sprite('emerald'), BOMB = sprite('bomb'), BLAST = sprite('blast');

export default {
  id: 'mines', name: 'Mines', icon: '💣', tag: 'STRATEGY',
  desc: 'Uncover gems, dodge the mines. Cash out whenever you like.',
  mount(view, ctx) {
    const { controls, stage, banner } = ui.gameShell(view, this);
    let playing = false;
    let busy = false;
    let curBet = 0;
    let revealed = [];

    const bet = ui.betControl('mines', ctx);
    controls.append(bet.el);
    const saved = Number(localStorage.getItem('vc_mines_count')) || 3;
    controls.append(html(`<div>
      <label class="field"><span>Mines</span><select class="input" id="count">${Array.from({ length: 24 }, (_, i) => `<option value="${i + 1}" ${i + 1 === saved ? 'selected' : ''}>${i + 1}</option>`).join('')}</select></label>
      <div class="info-line">Current multiplier <b id="cur">1.00x</b></div>
      <div class="info-line">Next gem <b id="next">–</b></div>
      <div class="info-line" style="margin-bottom:14px">Gems found <b id="gems">0</b></div>
      <button class="btn btn-primary btn-block" id="go">START GAME</button>
      <button class="btn btn-block" id="rand" style="margin-top:8px" disabled>Pick random tile</button></div>`));
    stage.append(html(`<div style="width:100%;display:flex;flex-direction:column;align-items:center">
      <div class="mines-grid">${Array.from({ length: 25 }, (_, i) => `<button class="tile" data-i="${i}" disabled aria-label="Tile ${i + 1}"></button>`).join('')}</div></div>`));

    const tiles = $$('.tile', stage);
    const go = $('#go', controls);
    const count = $('#count', controls);

    function setInfo(res) {
      $('#cur', controls).textContent = (res.mult || 1).toFixed(2) + 'x';
      $('#next', controls).textContent = res.next ? res.next.toFixed(2) + 'x' : '–';
      $('#gems', controls).textContent = (res.revealed || []).length;
    }
    function setPlaying(p) {
      playing = p;
      bet.disable(p);
      count.disabled = p;
      $('#rand', controls).disabled = !p;
      tiles.forEach((t) => { if (!t.classList.contains('gem')) t.disabled = !p; });
      updateGo();
    }
    function updateGo(mult) {
      if (!playing) { go.className = 'btn btn-primary btn-block'; go.textContent = 'START GAME'; go.disabled = false; return; }
      const m = mult ?? parseFloat($('#cur', controls).textContent);
      go.className = 'btn btn-green btn-block';
      go.textContent = revealed.length ? `CASH OUT ${fmt(curBet * m)}` : 'Pick a tile…';
      go.disabled = !revealed.length;
    }
    function resetBoard() {
      tiles.forEach((t) => { t.className = 'tile'; t.textContent = ''; t.disabled = true; });
    }
    function applyState(res) {
      resetBoard();
      revealed = res.revealed.slice();
      curBet = res.bet;
      revealed.forEach((i) => { tiles[i].classList.add('gem'); tiles[i].innerHTML = GEM; tiles[i].disabled = true; });
      setInfo(res);
      setPlaying(true);
      updateGo(res.mult);
    }
    // The rest of the board flips open in a wave from the last tile.
    function revealAll(res, hit) {
      const at = hit ?? res.revealed[res.revealed.length - 1] ?? 12;
      tiles.forEach((t, i) => {
        t.disabled = true;
        t.style.setProperty('--d', Math.round(120 + Math.hypot((i % 5) - (at % 5), Math.floor(i / 5) - Math.floor(at / 5)) * 70) + 'ms');
        if (i === hit) { t.className = 'tile bomb'; t.innerHTML = BLAST; }
        else if (res.mines.includes(i)) { if (!t.classList.contains('bomb')) { t.className = 'tile bomb ghost'; t.innerHTML = BOMB; } }
        else if (!res.revealed.includes(i)) { t.className = 'tile gem ghost'; t.innerHTML = GEM; }
      });
    }

    go.addEventListener('click', async () => {
      if (busy) return;
      busy = true;
      go.disabled = true;
      if (!playing) {
        localStorage.setItem('vc_mines_count', count.value);
        const res = await ctx.play('mines', 'start', { bet: bet.get(), mines: Number(count.value) }).catch(() => null);
        busy = false;
        if (!res) { go.disabled = false; return; }
        sound.click();
        applyState(res);
        return;
      }
      const res = await ctx.play('mines', 'cashout').catch(() => null);
      busy = false;
      if (!res) { updateGo(); return; }
      endRound(res);
    });

    function endRound(res, hit) {
      setPlaying(false);
      revealAll(res, hit);
      if (res.state === 'cashed') { sound.cashout(); ui.showBanner(banner, res, ctx.cur, `${res.revealed.length} gems`); }
      else { sound.boom(); fx.explode(tiles[hit]); fx.replay(stage, 'shake', 500); ui.showBanner(banner, res, ctx.cur, 'Boom!'); }
      ctx.settle(res, { effects: res.state === 'cashed' });
      setInfo({ mult: res.mult, revealed: res.revealed });
    }

    async function reveal(i) {
      if (!playing || busy || revealed.includes(i)) return;
      busy = true;
      tiles[i].disabled = true;
      const res = await ctx.play('mines', 'reveal', { tile: i }).catch(() => null);
      busy = false;
      if (!res) { tiles[i].disabled = false; return; }
      if (res.state === 'bust') { endRound(res, i); return; }
      revealed = res.revealed.slice();
      tiles[i].classList.add('gem');
      tiles[i].innerHTML = GEM;
      sound.gem();
      fx.pop(tiles[i], { n: 18, speed: 300, color: '#22c55e', colors: ['#a7f3d0', '#34d399', '#67e8f9', '#ffffff'] });
      if (res.state === 'cashed') { await sleep(250); endRound(res); return; }
      setInfo(res);
      updateGo(res.mult);
    }

    tiles.forEach((t, i) => t.addEventListener('click', () => reveal(i)));
    $('#rand', controls).addEventListener('click', () => {
      const free = tiles.map((_, i) => i).filter((i) => !revealed.includes(i));
      if (free.length) reveal(free[(Math.random() * free.length) | 0]);
    });

    // Resume an unfinished round.
    ctx.play('mines', 'state').then((res) => { if (res.state === 'playing') applyState(res); }).catch(() => {});
  },
};
