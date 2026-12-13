import * as ui from '../ui.js';
import { $, $$, html, esc, fmt } from '../ui.js';
import { sound } from '../sound.js';
import * as fx from '../fx.js';
import { coin3d, sprite } from '../sprites.js';
import { live, liveState } from '../live.js';
import { attachEmotes } from '../emotes.js';

export default {
  id: 'duel', name: 'Coin Flip Duels', icon: '⚔️', tag: 'PVP', live: true,
  desc: 'Challenge other players to a coin flip. Winner takes the pot.',
  mount(view, ctx) {
    const { controls, stage, banner } = ui.gameShell(view, this);
    const me = ctx.me().username;
    let side = 'heads';
    let busy = false;
    let rot = 0;
    let alive = true;

    const bet = ui.betControl('duel', ctx);
    controls.append(bet.el);
    controls.append(html(`<div>
      <label class="field"><span>Your side</span></label>
      <div class="side-pick"><button data-s="heads" class="on">${sprite('coinH')} Heads</button><button data-s="tails">${sprite('coinT')} Tails</button></div>
      <button class="btn btn-primary btn-block" id="create">CREATE OPEN DUEL</button>
      <a class="btn btn-purple btn-block" href="#/friends" style="margin-top:8px">👥 Challenge a friend</a>
      <p class="muted" style="font-size:.8rem">Your bet is held until someone joins. The winner gets 1.96× their bet (the pot minus 2%).
        Nobody around? Use "Play the House" on your own duel, or cancel it for a full refund. Open duels expire after 30 minutes.</p></div>`));
    stage.append(html(`<div style="width:100%">
      <div class="duel-arena" id="arena">
        <div class="duelist" id="dl"><div class="av">❔</div><b>—</b><small></small></div>
        <div class="coin-scene" style="margin:0"><div class="coin3d small" id="coin">${coin3d}</div></div>
        <div class="duelist" id="dr"><div class="av">❔</div><b>—</b><small></small></div>
      </div>
      <div class="section-title" style="margin-top:6px"><h3 style="margin:0">Open duels</h3><span class="muted" id="count"></span></div>
      <div class="duel-list" id="open"></div>
      <h3 style="margin-top:18px">Recent results</h3>
      <div class="duel-recent" id="recent"></div></div>`));

    $$('.side-pick button', controls).forEach((b) => b.addEventListener('click', () => {
      side = b.dataset.s; sound.click();
      $$('.side-pick button', controls).forEach((x) => x.classList.toggle('on', x === b));
    }));

    function renderOpen() {
      const open = liveState.duels.open || [];
      $('#count', stage).textContent = `${open.length} open`;
      // Challenges sent to me first, then everything else.
      const forMe = (d) => d.to && d.to.toLowerCase() === me.toLowerCase();
      const sorted = [...open].sort((a, b) => forMe(b) - forMe(a));
      ui.swapList($('#open', stage), sorted.length ? sorted.map((d) => `<div class="duel-card ${d.username === me ? 'mine' : ''} ${forMe(d) ? 'for-me' : ''}" data-key="${d.id}">
          <span class="av wav ${ui.frameClass(d.frame)}">${esc(d.avatar)}</span>
          <div class="grow">${ui.who(d, { avatar: false, level: true })}
            ${d.to ? `<span class="private-tag">🔒 ${forMe(d) ? 'Challenge for you' : `For ${esc(d.to)}`}</span>` : ''}
            <br><small class="muted">picked ${d.side === 'heads' ? '👑 Heads' : '⭐ Tails'} · ${ui.timeAgo(d.created)}</small></div>
          <b class="gold">${fmt(d.bet)} ${esc(ctx.cur)}</b>
          ${d.username === me
            ? `<button class="btn btn-sm" data-house="${d.id}">🏦 Play the House</button><button class="btn btn-sm btn-red" data-cancel="${d.id}">Cancel</button>`
            : forMe(d)
              ? `<button class="btn btn-sm btn-primary" data-join="${d.id}">Accept · ${d.side === 'heads' ? '⭐' : '👑'}</button><button class="btn btn-sm" data-decline="${d.id}">Decline</button>`
              : `<button class="btn btn-sm btn-primary" data-join="${d.id}">Join · ${d.side === 'heads' ? '⭐' : '👑'}</button>`}
        </div>`).join('') : '<p class="muted">No open duels. Create one!</p>');
    }
    function renderRecent() {
      const rec = liveState.duels.recent || [];
      $('#recent', stage).innerHTML = rec.length ? rec.map((r) => `<div class="duel-res">
          <span class="${r.winner === r.creator.username ? 'duel-winner' : ''}">${ui.who(r.creator)}</span>
          <span class="muted">vs</span>
          <span class="${r.winner === r.joiner.username ? 'duel-winner' : ''}">${ui.who(r.joiner)}</span>
          <span class="muted">${r.result === 'heads' ? '👑' : '⭐'} · ${fmt(r.bet)} ${esc(ctx.cur)}</span></div>`).join('') : '<p class="muted">No duels played yet.</p>';
    }
    const renderAll = () => { renderOpen(); renderRecent(); };

    async function animate(d) {
      const setSide = (id, p) => { const el = $(id, stage); $('.av', el).textContent = p.avatar; $('b', el).textContent = p.username; $('small', el).textContent = p.side === 'heads' ? '👑 Heads' : '⭐ Tails'; el.classList.remove('won', 'lost'); };
      setSide('#dl', d.creator);
      setSide('#dr', d.joiner);
      sound.coin();
      const coin = $('#coin', stage);
      const from = rot % 360;
      rot = 360 * 6 + (d.result === 'tails' ? 180 : 0);
      fx.replay(coin.closest('.coin-scene'), 'toss', 1600);
      await fx.tween(1500, (e) => { coin.style.transform = `rotateX(${Math.sin(e * Math.PI) * 28}deg) rotateY(${from + (rot - from) * e}deg)`; }, (k) => 1 - Math.pow(1 - k, 1.7));
      if (!alive) return;
      fx.pop(coin, { n: 20, speed: 330, color: '#f5c542', angle: -Math.PI / 2, spread: 3.4 });
      $('#dl', stage).classList.add(d.winner === d.creator.username ? 'won' : 'lost');
      $('#dr', stage).classList.add(d.winner === d.joiner.username ? 'won' : 'lost');
    }

    $('#create', controls).addEventListener('click', async () => {
      if (busy) return;
      busy = true;
      try { await ctx.live('duel', 'create', { bet: bet.get(), side }); sound.chip(); ui.toast('Duel created. Waiting for a challenger…', { icon: '⚔️' }); } catch { /* toast */ }
      busy = false;
    });
    $('#open', stage).addEventListener('click', async (e) => {
      const b = e.target.closest('button');
      if (!b || busy) return;
      busy = true;
      b.disabled = true;
      try {
        if (b.dataset.join) await ctx.live('duel', 'join', { id: b.dataset.join });
        if (b.dataset.house) await ctx.live('duel', 'house', { id: b.dataset.house });
        if (b.dataset.cancel) { await ctx.live('duel', 'cancel', { id: b.dataset.cancel }); ui.toast('Duel cancelled, bet refunded.', { icon: '↩️' }); }
        if (b.dataset.decline) { await ctx.live('duel', 'decline', { id: b.dataset.decline }); ui.toast('Challenge declined.', { icon: '↩️' }); }
      } catch { b.disabled = false; }
      busy = false;
    });

    // Results involving me arrive as 'settle' (balance is handled by the app); every result animates in the arena.
    let pendingSettle = null;
    const offs = [
      live.on('duels', async (msg) => {
        if (msg.ev === 'result') {
          const involved = msg.duel.creator.username === me || msg.duel.joiner.username === me;
          renderAll();
          if (involved || !$('#arena', stage).dataset.busy) {
            $('#arena', stage).dataset.busy = '1';
            await animate(msg.duel);
            delete $('#arena', stage).dataset.busy;
            if (involved && pendingSettle) { ui.showBanner(banner, pendingSettle, ctx.cur, msg.duel.result.toUpperCase()); ui.celebrate(pendingSettle); pendingSettle = null; }
          }
        } else renderAll();
      }),
      live.on('settle', (msg) => { if (msg.game === 'duel') pendingSettle = msg.result; }),
      live.on('hello', renderAll),
    ];
    offs.push(attachEmotes(controls, stage, ctx, 'duel'));
    const tick = setInterval(renderOpen, 30000);
    renderAll();
    return () => { alive = false; clearInterval(tick); offs.forEach((f) => f()); };
  },
};
