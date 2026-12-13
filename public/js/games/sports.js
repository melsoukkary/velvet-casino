import * as ui from '../ui.js';
import { $, $$, html, esc, fmt } from '../ui.js';
import { sound } from '../sound.js';
import { live } from '../live.js';

// Real games from a public scoreboard feed; bets use play money only.
const MAX_LEGS = 5;
const POLL_MS = 45000;

const dayLabel = (ts) => {
  const d = new Date(ts);
  const today = new Date();
  const tmr = new Date(Date.now() + 864e5);
  const same = (a, b) => a.toDateString() === b.toDateString();
  return same(d, today) ? 'Today' : same(d, tmr) ? 'Tomorrow' : d.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
};
const timeLabel = (ts) => new Date(ts).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
const safeColor = (c) => (/^#[0-9a-f]{6}$/i.test(c || '') ? c : '#64748b');

export default {
  id: 'sports', name: 'Sportsbook', icon: '🏟️', tag: 'REAL GAMES', live: true,
  desc: 'Bet play money on real NFL, NBA, NHL, MLB, college and soccer games. Bets settle with the real final scores.',
  mount(view, ctx) {
    const { controls, stage } = ui.gameShell(view, this);
    const cur = ctx.cur;
    let data = null;
    let league = sessionStorage.getItem('vc_sports_league') || null;
    let tab = 'games';
    let slip = []; // { game, pick, odds, label, matchup }
    let alive = true;
    let busy = false;

    // ----------------------------- Bet slip ----------------------------------
    controls.append(html(`<div>
      <h3 style="margin:0 0 8px">🧾 Bet slip</h3>
      <div id="sb-slip" class="sb-slip"></div>
      <label class="field"><span>Stake <em class="muted" style="font-style:normal">${esc(cur)}</em></span>
        <div class="bet-box"><input type="number" id="sb-stake" min="${ctx.config.minBet}" max="${ctx.config.maxBet}" value="${Math.max(ctx.config.minBet, Number(localStorage.getItem('vc_bet_sports')) || 100)}">
        <button type="button" data-s="half">½</button><button type="button" data-s="double">2×</button><button type="button" data-s="max">MAX</button></div></label>
      <div class="info-line"><span id="sb-kind">Odds</span><b id="sb-odds">—</b></div>
      <div class="info-line">Possible payout <b class="gold" id="sb-pay">—</b></div>
      <button class="btn btn-primary btn-block" id="sb-place" disabled>Place bet</button>
      <button class="btn btn-ghost btn-sm btn-block" id="sb-clear" style="margin-top:6px">Clear slip</button>
      <p class="muted" style="font-size:.78rem;margin-top:10px">Pick 1 result for a single bet, or up to ${MAX_LEGS} results from different games for a parlay (every pick must win; the odds multiply).
        Bets close 1 minute before kick-off and pay out automatically when the real game ends. Postponed games are refunded.
        Odds and scores come from a public sports feed and may be delayed. Play money only, no real-money betting.</p></div>`));
    const stakeIn = $('#sb-stake', controls);
    const clampStake = () => Math.max(ctx.config.minBet, Math.min(ctx.config.maxBet, Math.floor(Number(stakeIn.value) || 0)));
    controls.addEventListener('click', (e) => {
      const s = e.target.dataset.s;
      if (s) {
        const v = clampStake();
        stakeIn.value = s === 'half' ? Math.max(ctx.config.minBet, Math.floor(v / 2)) : s === 'double' ? Math.min(ctx.config.maxBet, v * 2, Math.max(ctx.config.minBet, ctx.balance())) : Math.max(ctx.config.minBet, Math.min(ctx.config.maxBet, ctx.balance()));
        drawSlip();
      }
      const rm = e.target.closest('[data-rm]');
      if (rm) { slip.splice(Number(rm.dataset.rm), 1); drawSlip(); drawGames(); }
    });
    stakeIn.addEventListener('input', drawSlip);
    $('#sb-clear', controls).addEventListener('click', () => { slip = []; drawSlip(); drawGames(); });
    $('#sb-place', controls).addEventListener('click', place);

    function totalOdds() { return Math.min(1000, Math.floor(slip.reduce((a, l) => a * l.odds, 1) * 100) / 100); }
    function drawSlip() {
      $('#sb-slip', controls).innerHTML = slip.length ? slip.map((l, i) => `<div class="sb-leg"><div><b>${esc(l.label)}</b><small class="muted">${esc(l.matchup)}</small></div>
          <span class="gold">${l.odds.toFixed(2)}</span><button class="sb-x" data-rm="${i}" aria-label="Remove">✕</button></div>`).join('')
        : '<p class="muted" style="font-size:.85rem">Click the odds on a game to add a pick.</p>';
      const o = totalOdds();
      $('#sb-kind', controls).textContent = slip.length > 1 ? `Parlay (${slip.length} picks)` : 'Odds';
      $('#sb-odds', controls).textContent = slip.length ? o.toFixed(2) + 'x' : '—';
      $('#sb-pay', controls).textContent = slip.length ? `${fmt(clampStake() * o)} ${cur}` : '—';
      $('#sb-place', controls).disabled = !slip.length || busy;
      $('#sb-place', controls).textContent = slip.length > 1 ? `Place parlay · ${fmt(clampStake())}` : slip.length ? `Place bet · ${fmt(clampStake())}` : 'Place bet';
    }

    async function place() {
      if (!slip.length || busy) return;
      busy = true; drawSlip();
      const stake = clampStake();
      localStorage.setItem('vc_bet_sports', stake);
      try {
        const r = await ctx.live('sports', 'bet', { legs: slip.map((l) => ({ game: l.game, pick: l.pick, odds: l.odds })), stake });
        sound.chip();
        ui.toast(`Bet placed: <b>${r.bet.legs.map((l) => esc(l.pickName)).join(' + ')}</b> at ${r.bet.odds.toFixed(2)}x for ${fmt(stake)} ${esc(cur)}.`, { icon: '🧾', type: 'success' });
        slip = [];
        if (tab === 'mine') loadMine();
      } catch (e) {
        if (e.status === 409) await load(); // odds changed: refresh prices in the slip
      }
      busy = false;
      drawSlip(); drawGames();
    }

    // ----------------------------- Game list ---------------------------------
    stage.append(html(`<div class="sb-wrap">
      <div class="seg sb-tabs"><button class="on" data-tab="games">🏟️ Games</button><button data-tab="mine">🧾 My bets</button></div>
      <div class="sb-leagues" id="sb-leagues"></div>
      <div id="sb-body"><p class="muted">Loading real games…</p></div>
      <p class="muted sb-upd" id="sb-upd"></p></div>`));
    $$('.sb-tabs button', stage).forEach((b) => b.addEventListener('click', () => {
      tab = b.dataset.tab;
      $$('.sb-tabs button', stage).forEach((x) => x.classList.toggle('on', x === b));
      $('#sb-leagues', stage).hidden = tab !== 'games';
      if (tab === 'mine') loadMine(); else drawGames();
    }));
    stage.addEventListener('click', (e) => {
      const lg = e.target.closest('[data-lg]');
      if (lg) { league = lg.dataset.lg; sessionStorage.setItem('vc_sports_league', league); drawGames(); return; }
      const o = e.target.closest('[data-pick]');
      if (o && !o.disabled) toggle(o.dataset.game, o.dataset.pick);
    });

    const findGame = (id) => { for (const l of data.leagues) { const g = l.games.find((x) => x.id === id); if (g) return g; } return null; };
    function toggle(gameId, pick) {
      const g = findGame(gameId);
      if (!g || !g.open) return;
      const i = slip.findIndex((l) => l.game === gameId);
      if (i >= 0 && slip[i].pick === pick) slip.splice(i, 1);
      else {
        const leg = { game: gameId, pick, odds: g.odds[pick], label: pick === 'draw' ? 'Draw' : g[pick].name, matchup: `${g.away.short} @ ${g.home.short}` };
        if (i >= 0) slip[i] = leg;
        else if (slip.length >= MAX_LEGS) return ui.toast(`A parlay can have up to ${MAX_LEGS} picks.`, { icon: '⚠️' });
        else slip.push(leg);
        sound.click();
      }
      drawSlip(); drawGames();
    }

    function teamRow(g, side) {
      const t = g[side];
      const showScore = g.state !== 'pre';
      return `<div class="sb-team ${g.state === 'post' && t.winner ? 'won' : ''}"><span class="sb-badge" style="background:${safeColor(t.color)}">${esc(t.abbr || '?')}</span>
        <span class="sb-tn">${esc(t.name)}${t.record ? ` <small class="muted">${esc(t.record)}</small>` : ''}</span>${showScore ? `<b class="sb-score">${esc(t.score ?? '')}</b>` : ''}</div>`;
    }
    function oddsBtn(g, pick, label) {
      const o = g.odds[pick];
      if (!o) return '';
      const sel = slip.some((l) => l.game === g.id && l.pick === pick);
      return `<button class="sb-odd ${sel ? 'on' : ''}" data-game="${esc(g.id)}" data-pick="${pick}" ${g.open ? '' : 'disabled'}><small>${esc(label)}</small><b>${o.toFixed(2)}</b></button>`;
    }
    function gameCard(g, lg) {
      const status = g.state === 'in' ? `<span class="sb-live">● LIVE</span> ${esc(g.detail || '')}` : g.state === 'post' ? esc(g.detail || 'Final') : g.open ? `${dayLabel(g.start)} · ${timeLabel(g.start)}` : `${esc(g.detail || 'Starting')}`;
      return `<div class="sb-game ${g.state}" data-key="${esc(String(g.id))}">
        <div class="sb-status">${status}</div>
        <div class="sb-teams">${teamRow(g, 'away')}${teamRow(g, 'home')}</div>
        <div class="sb-odds">${oddsBtn(g, 'away', g.away.abbr || 'Away')}${lg.draw ? oddsBtn(g, 'draw', 'Draw') : ''}${oddsBtn(g, 'home', g.home.abbr || 'Home')}</div>
      </div>`;
    }

    function drawGames() {
      if (tab !== 'games' || !data) return;
      const lgs = data.leagues;
      if (!lgs.length) {
        $('#sb-leagues', stage).innerHTML = '';
        $('#sb-body', stage).innerHTML = `<p class="muted">${data.ok ? 'No games scheduled in the next few days. Check back soon!' : data.error ? 'The sports feed is not available right now. Try again in a few minutes.' : 'Loading real games… (this takes a moment after the server starts)'}</p>`;
        return;
      }
      if (!league || !lgs.some((l) => l.id === league)) league = lgs[0].id;
      $('#sb-leagues', stage).innerHTML = lgs.map((l) => `<button class="sb-lg ${l.id === league ? 'on' : ''}" data-lg="${l.id}">${l.icon} ${esc(l.name)} <small>${l.games.length}</small></button>`).join('');
      const lg = lgs.find((l) => l.id === league);
      const groups = [['Live now', lg.games.filter((g) => g.state === 'in')], ['Upcoming', lg.games.filter((g) => g.state === 'pre')], ['Finished', lg.games.filter((g) => g.state === 'post')]];
      ui.swapList($('#sb-body', stage), groups.filter(([, gs]) => gs.length).map(([name, gs]) => `<h3 class="sb-h">${name}</h3><div class="sb-grid">${gs.map((g) => gameCard(g, lg)).join('')}</div>`).join(''));
      $('#sb-upd', stage).textContent = data.updatedAt ? `Updated ${ui.timeAgo(data.updatedAt)} · times shown in your time zone` : '';
    }

    const STATUS = { open: ['Open', ''], won: ['Won', 'win'], lost: ['Lost', 'loss'], void: ['Refunded', 'muted'] };
    const LEG = { won: '✅', lost: '❌', void: '↩️' };
    async function loadMine() {
      try {
        const r = await ctx.live('sports', 'mine');
        if (tab !== 'mine') return;
        $('#sb-body', stage).innerHTML = r.bets.length ? `<div class="sb-mybets">${r.bets.map((b) => {
          const [label, cls] = STATUS[b.status] || [b.status, ''];
          return `<div class="sb-mybet ${b.status}"><div class="sb-mb-top"><b>${b.legs.length > 1 ? `Parlay · ${b.legs.length} picks` : 'Single'}</b><span class="pill ${cls}">${label}</span></div>
            ${b.legs.map((l) => `<div class="sb-mb-leg"><span>${LEG[l.result] || '⏳'} <b>${esc(l.pickName)}</b> <small class="muted">${esc(l.matchup)} · ${dayLabel(l.start)} ${timeLabel(l.start)}</small></span><span>${l.odds.toFixed(2)}</span></div>`).join('')}
            <div class="sb-mb-foot"><span class="muted">Stake ${fmt(b.stake)} · ${b.odds.toFixed(2)}x</span><b class="${cls}">${b.status === 'won' ? '+' + fmt(b.payout) : b.status === 'open' ? 'To win ' + fmt(b.stake * b.odds) : b.status === 'void' ? 'Refunded ' + fmt(b.stake) : '−' + fmt(b.stake)}</b></div></div>`;
        }).join('')}</div>` : '<p class="muted">No bets yet. Pick a game in the Games tab!</p>';
      } catch { /* toast shown */ }
    }

    async function load() {
      try {
        data = await ctx.live('sports', 'list');
        // Keep slip prices in sync with the latest odds.
        slip = slip.filter((l) => { const g = findGame(l.game); if (!g || !g.open) return false; l.odds = g.odds[l.pick]; return !!l.odds; });
        drawSlip();
        drawGames();
      } catch { if (!data) $('#sb-body', stage).innerHTML = '<p class="muted">Could not load games. Try again soon.</p>'; }
    }
    load();
    drawSlip();
    const iv = setInterval(() => { if (alive && document.visibilityState === 'visible') { load(); if (tab === 'mine') loadMine(); } }, POLL_MS);
    const off = live.on('sportsbet', () => { if (tab === 'mine') loadMine(); });
    return () => { alive = false; clearInterval(iv); off(); };
  },
};
