// Season Pass page (#/pass), the Season 1 Hall of Fame (#/hall), and the "new season" welcome.
import { api } from './api.js';
import { sound } from './sound.js';
import * as ui from './ui.js';
import { esc, fmt, html } from './ui.js';
import { icon, art } from './art.js';

const $ = (sel, el) => el.querySelector(sel);
const $$ = (sel, el) => [...el.querySelectorAll(sel)];

// "Ends in 9d 4h" style countdown for long periods.
export function seasonLeft(endsAt) {
  const s = Math.max(0, Math.floor((endsAt - Date.now()) / 1000));
  if (!s) return 'Season over';
  const d = Math.floor(s / 86400), h = Math.floor(s / 3600) % 24, m = Math.floor(s / 60) % 60;
  return d ? `${d}d ${h}h` : h ? `${h}h ${m}m` : `${m}m`;
}

// The picture for one reward: coin, ticket, wheel, or the cosmetic itself.
function rewardArt(r, me) {
  if (r.type === 'vb') return '<img src="/vb.svg" alt="">';
  if (r.type === 'tickets') return art('lottery');
  if (r.type === 'spins') return art('wheel');
  if (r.slot === 'avatar') return `<span class="wav">${esc(r.value)}</span>`;
  if (r.slot === 'frame') return `<span class="wav ${ui.frameClass(r.id)}">${esc(me.avatar)}</span>`;
  if (r.slot === 'color') return `<span class="who"><b class="${ui.colorClass(r.id)}">Aa</b></span>`;
  if (r.slot === 'title') return `<em class="ttl">${esc(r.name)}</em>`;
  return '';
}
const KIND = { frame: 'Frame', color: 'Name color', avatar: 'Avatar', title: 'Title' };
const rewardTag = (r) => (r.type === 'item' ? KIND[r.slot] || 'Item' : r.type === 'vb' ? 'Velvet Bucks' : r.type === 'tickets' ? 'Lottery' : 'Bonus Wheel');

function cell(t, track, p, me) {
  const list = t[track];
  const claimed = track === 'gold' ? t.goldClaimed : t.freeClaimed;
  const reached = t.n <= p.tier;
  const ready = reached && !claimed && (track === 'free' || p.gold);
  const state = claimed ? 'claimed' : ready ? 'ready' : 'locked';
  const name = list.map((r) => esc(r.name)).join(' + ');
  const pv = list.length > 1 ? `<div class="pv multi">${list.map((r) => `<span>${rewardArt(r, me)}</span>`).join('')}</div>` : `<div class="pv">${rewardArt(list[0], me)}</div>`;
  const tag = ready ? 'Claim' : claimed ? 'Claimed' : track === 'gold' && !p.gold ? 'Gold Pass' : list.length > 1 ? 'Final reward' : rewardTag(list[0]);
  return `<button type="button" class="ps-cell ${track === 'gold' ? 'gold' : ''} ${state}" ${ready ? `data-track="${track}" data-tier="${t.n}"` : 'tabindex="-1"'} title="${name}">
    ${pv}<span class="nm">${name}</span><span class="tag">${tag}</span></button>`;
}

// What a claim gave, as one line.
function gotText(got, cur) {
  const parts = [];
  if (got.vb) parts.push(`<b class="gold">+${fmt(got.vb)} ${esc(cur)}</b>`);
  if (got.tickets) parts.push(`${fmt(got.tickets)} lottery ticket${got.tickets === 1 ? '' : 's'}`);
  if (got.spins) parts.push(`${fmt(got.spins)} Bonus Wheel spin${got.spins === 1 ? '' : 's'}`);
  for (const i of got.items || []) parts.push(`<b>${esc(i.name)}</b> ${KIND[i.slot] ? KIND[i.slot].toLowerCase() : ''}`);
  return parts.join(' · ');
}

export async function renderPass(root, { state, setBalance, showUnlocked, onChange }) {
  const cur = state.config.currencyShort;
  root.innerHTML = '<div class="spinner"></div>';
  let p;
  try { p = (await api.get('/api/pass')).pass; } catch (e) { root.innerHTML = `<div class="panel"><p class="loss">${esc(e.message)}</p></div>`; return () => {}; }
  root.innerHTML = '';
  const el = html('<div class="pass-page"></div>');
  root.append(el);
  let timer = null;

  // Totals on each track, for the Gold Pass pitch.
  const totals = (track) => p.tiers.reduce((a, t) => { for (const r of t[track]) { if (r.type === 'vb') a.vb += r.n; else if (r.type === 'item') a.items++; else if (r.type === 'tickets') a.tickets += r.n; else a.spins += r.n; } return a; }, { vb: 0, items: 0, tickets: 0, spins: 0 });

  function draw(keepScroll) {
    const me = state.user;
    const g = totals('gold');
    const pct = Math.min(100, (p.into / p.need) * 100);
    const max = p.tier >= p.max;
    const scroll = keepScroll ? $('.ps-track', el)?.scrollLeft : null;
    el.innerHTML = `
      <div class="panel ps-head">
        <div class="ps-badge ${p.gold ? 'gold' : ''}"><small>TIER</small><b>${p.tier}</b></div>
        <div>
          <p class="ps-kicker">Season ${p.season.id} · ${esc(p.season.name)}</p>
          <h1>Season Pass</h1>
          <div class="muted" style="font-size:.88rem">${max ? `Tier ${p.max} reached. Every ${fmt(p.need)} XP now is a bonus tier worth <b class="gold">+${fmt(p.bonusVb)} ${esc(cur)}</b>.` : `<b>${fmt(p.into)}</b> / ${fmt(p.need)} XP to tier ${p.tier + 1}`}</div>
          <div class="xpbar big"><i style="width:${pct}%"></i></div>
          <div class="ps-meta"><span>${ui.glyph('⏳')} ${p.season.ended ? '<b>This season is over</b>' : `Ends in <b data-ends>${seasonLeft(p.season.endsAt)}</b>`}</span><span>Total <b>${fmt(p.xp)}</b> XP</span>${p.bonusClaimed ? `<span>Bonus tiers <b>${fmt(p.bonusClaimed)}</b></span>` : ''}</div>
        </div>
        <div class="ps-acts">
          <button class="btn btn-primary btn-lg" id="ps-all" ${p.ready ? '' : 'disabled'}>${p.ready ? `Claim all (${p.ready})` : 'Nothing to claim'}</button>
          <a class="btn" href="#/hall">${ui.glyph('⭐')} Season 1 Hall of Fame</a>
        </div>
      </div>
      ${p.season.ended ? `<div class="ps-ended"><b>Season ${p.season.id} has ended.</b> <span class="muted">XP has stopped, but you can still claim every reward you reached. A new season is on its way.</span></div>` : ''}
      ${p.gold ? `<div class="ps-gold owned"><div class="big">👑</div><div><h3>Gold Pass unlocked</h3><p>You get both rewards on every tier. Thanks for going gold!</p></div></div>`
        : `<div class="ps-gold"><div class="big">👑</div><div><h3>Gold Pass · ${fmt(p.goldPrice)} ${esc(cur)}</h3>
          <p>Adds a second reward to all ${p.max} tiers: <b>${fmt(g.vb)} ${esc(cur)}</b>, ${g.items} exclusive cosmetics (including the Frost Crown), ${fmt(g.tickets)} lottery tickets and ${fmt(g.spins)} wheel spins. Tiers you've already reached pay out straight away.</p></div>
          <button class="btn btn-primary btn-lg" id="ps-gold" ${p.season.ended ? 'disabled' : ''}>${p.season.ended ? 'Season over' : 'Unlock Gold Pass'}</button></div>`}
      <div class="panel ps-track-wrap">
        <div class="ps-track-head"><h2>Rewards</h2><div class="ps-legend"><span><i></i>Free</span><span><i class="g"></i>Gold Pass</span></div></div>
        <div class="ps-track" tabindex="0" aria-label="Season Pass tiers">${p.tiers.map((t) => `<div class="ps-col ${t.n <= p.tier ? 'reached' : ''} ${t.n === p.tier ? 'current' : ''}">
          <div class="ps-n">TIER ${t.n}</div>${cell(t, 'free', p, me)}${cell(t, 'gold', p, me)}</div>`).join('')}</div>
      </div>
      <div class="panel" style="margin-top:18px">
        <div class="section-title" style="margin:0 0 6px"><h2 style="margin:0">How to earn XP</h2></div>
        <div class="ps-earn">
          <div><b>+${p.xpFor.round} XP</b>every round of 10+ ${esc(cur)} (smaller bets: +2). Up to ${fmt(p.today.roundCap)} a day.</div>
          <div><b>+150 to 300 XP</b>each daily task, and +300 more for finishing all three.</div>
          <div><b>+750 to 1,500 XP</b>each weekly task, and +1,500 more for all three.</div>
          <div><b>+40 XP</b>each Quick Quest, up to ${fmt(p.today.quickCap)} a day.</div>
          <div><b>+${p.xpFor.daily} XP</b>for claiming your daily reward.</div>
        </div>
        <div class="ps-today"><span>Today from rounds: <b>${fmt(p.today.roundXp)}</b> / ${fmt(p.today.roundCap)}<span class="xpbar mini"><i style="width:${(p.today.roundXp / p.today.roundCap) * 100}%"></i></span></span>
          <span>From Quick Quests: <b>${fmt(p.today.quickXp)}</b> / ${fmt(p.today.quickCap)}<span class="xpbar mini"><i style="width:${(p.today.quickXp / p.today.quickCap) * 100}%"></i></span></span></div>
        <p class="muted" style="font-size:.8rem;margin:12px 0 0">Rewards are cosmetic or fictional ${esc(state.config.currencyName)}. The pass never changes your odds in any game.</p>
      </div>`;
    const track = $('.ps-track', el);
    if (scroll !== null && scroll !== undefined) track.scrollLeft = scroll;
    else {
      // Start with the next thing to claim (or the current tier) in view.
      const target = $('.ps-cell.ready', el)?.closest('.ps-col') || $('.ps-col.current', el);
      if (target) track.scrollLeft = Math.max(0, target.offsetLeft - track.clientWidth / 2 + target.clientWidth / 2);
    }
    wire();
  }

  async function claim(body, btn) {
    if (btn) btn.disabled = true;
    try {
      const r = await api.post('/api/pass/claim', body);
      p = r.pass;
      state.user = r.user;
      setBalance(r.user.balance);
      sound.coin();
      ui.confetti(body.all ? 160 : 70);
      ui.toast(gotText(r.got, cur) || 'Claimed!', { icon: '❄️', type: 'gold', ms: 5000 });
      showUnlocked(r.unlocked);
      onChange();
      draw(true);
    } catch (e) { ui.toastError(e); if (btn) btn.disabled = false; }
  }

  function wire() {
    $$('.ps-cell.ready', el).forEach((b) => b.addEventListener('click', () => claim({ track: b.dataset.track, tier: Number(b.dataset.tier) }, b)));
    const all = $('#ps-all', el);
    if (all) all.addEventListener('click', () => claim({ all: true }, all));
    const gold = $('#ps-gold', el);
    if (gold) gold.addEventListener('click', async () => {
      const ok = await ui.modal({
        icon: '👑', title: 'Unlock the Gold Pass?',
        body: `<p>This costs <b class="gold">${fmt(p.goldPrice)} ${esc(cur)}</b> (fictional currency). Every tier gets a second reward, and the ones you've already reached are ready to claim right away.</p>`,
        buttons: [{ label: 'Not now', value: null }, { label: `Unlock · ${fmt(p.goldPrice)}`, cls: 'btn-primary', value: 'yes' }],
      });
      if (ok !== 'yes') return;
      gold.disabled = true;
      try {
        const r = await api.post('/api/pass/gold');
        p = r.pass;
        state.user = r.user;
        setBalance(r.user.balance);
        sound.bigWin();
        ui.confetti(200);
        ui.toast('<b>Gold Pass unlocked!</b> Claim your gold rewards below.', { icon: '👑', type: 'gold', ms: 5000 });
        onChange();
        draw(true);
      } catch (e) { ui.toastError(e); gold.disabled = false; }
    });
  }

  draw(false);
  const tickEnds = () => { const e = $('[data-ends]', el); if (e) e.textContent = seasonLeft(p.season.endsAt); if (el.isConnected) timer = setTimeout(tickEnds, 30000); };
  timer = setTimeout(tickEnds, 30000);
  return () => clearTimeout(timer);
}

// ------------------------------- Hall of Fame -------------------------------
export async function renderHall(root, { state }) {
  const cur = state.config.currencyShort;
  root.innerHTML = '<div class="spinner"></div>';
  let seasons;
  try { seasons = (await api.get('/api/season/hall')).seasons; } catch (e) { root.innerHTML = `<div class="panel"><p class="loss">${esc(e.message)}</p></div>`; return; }
  root.innerHTML = '';
  if (!seasons.length) {
    root.append(html('<div class="panel"><h1 style="margin-top:0">Hall of Fame</h1><p class="muted">The best players of each season are kept here when it ends.</p></div>'));
    return;
  }
  const mine = (state.user.past || [])[0];
  const step = (r, i) => (r ? `<div class="hf-step p${i + 1}"><div class="place">${['1st', '2nd', '3rd'][i]}</div>
    <span class="wav ${ui.frameClass(r.frame)}">${esc(r.avatar)}</span><div style="margin-top:8px">${ui.who(r, { avatar: false })}</div><span class="bal">${fmt(r.balance)} ${esc(cur)}</span></div>` : '<div></div>');
  root.append(html(`<div>${seasons.map((s) => `
    <div class="section-title" style="margin-top:0"><h1>${esc(s.name)} Hall of Fame</h1><span class="muted">ended ${new Date(s.endedAt).toLocaleDateString()}</span></div>
    <div class="hf-intro"><span><b>${fmt(s.players)}</b> players</span><span><b>${fmt(s.rounds)}</b> rounds played</span><span><b>${fmt(s.wagered)}</b> ${esc(cur)} wagered</span></div>
    ${mine && mine.season === s.id ? `<div class="panel hf-mine"><span class="big">🎖️</span><div><b>Your ${esc(s.name)}</b><div class="muted" style="font-size:.88rem">${mine.rank ? `Finished <b>#${fmt(mine.rank)}</b> of ${fmt(mine.of)}` : 'Not ranked (no rounds played)'} · final balance ${fmt(mine.balance)} ${esc(cur)} · level ${fmt(mine.level)} · ${fmt(mine.rounds)} rounds</div></div></div>` : ''}
    <div class="hf-podium">${step(s.top[1], 1)}${step(s.top[0], 0)}${step(s.top[2], 2)}</div>
    <div class="hf-cols">
      <div class="panel table-wrap"><h3 style="margin-top:0">Final top 10</h3><table class="table"><tbody>
        ${s.top.map((r, i) => `<tr class="${r.username === state.user.username ? 'me' : ''}"><td><span class="rank r${i + 1}">${i + 1}</span></td><td>${ui.who(r)}</td><td style="text-align:right" class="gold">${fmt(r.balance)}</td></tr>`).join('')}
      </tbody></table></div>
      <div>
        <div class="panel table-wrap"><h3 style="margin-top:0">Biggest single wins</h3><table class="table"><tbody>
          ${s.biggestWins.length ? s.biggestWins.map((r) => `<tr><td>${ui.who(r)}</td><td style="text-align:right" class="win">+${fmt(r.amount)}</td></tr>`).join('') : '<tr><td class="muted">None</td></tr>'}
        </tbody></table></div>
        <div class="panel table-wrap" style="margin-top:16px"><h3 style="margin-top:0">Lottery winners</h3><table class="table"><tbody>
          ${s.lottery.length ? s.lottery.map((w) => `<tr><td>${esc(w.avatar)} <a href="#/u/${encodeURIComponent(w.username)}">${esc(w.username)}</a></td><td class="muted">draw #${w.round}</td><td style="text-align:right" class="gold">${fmt(w.amount)}</td></tr>`).join('') : '<tr><td class="muted">No draws</td></tr>'}
        </tbody></table></div>
      </div>
    </div>`).join('')}
    <p class="muted" style="font-size:.8rem;margin-top:14px">Ranked by final balance. Banned players aren't shown. The top three, the top ten and everyone who played got a title, which you can wear from the Shop.</p></div>`));
}

// ------------------------------ Season welcome ------------------------------
// Shown once to players who were here last season.
export async function seasonWelcome(state) {
  const u = state.user;
  if (!u || !u.welcome) return;
  u.welcome = false;
  const s = u.season, past = u.past[0];
  const titleNames = { 1: 'Season 1 Champion', 2: 'Season 1 Runner-up', 3: 'Season 1 Third Place' };
  const title = past.rank ? titleNames[past.rank] || (past.rank <= 10 ? 'Season 1 Top 10' : 'Season 1 Veteran') : null;
  const v = await ui.modal({
    icon: '❄️', title: `Welcome to Season ${s.id}: ${esc(s.name)}`,
    body: `<p>Season 1 is over, so everyone starts fresh with <b class="gold">${fmt(state.config.startingBalance)} ${esc(state.config.currencyShort)}</b>. Your friends, cosmetics, achievements and daily streak are all still here.</p>
      <div class="sw-past"><div><span>Your rank</span><b>${past.rank ? '#' + fmt(past.rank) : '–'}</b></div><div><span>Final balance</span><b>${fmt(past.balance)}</b></div><div><span>Level</span><b>${fmt(past.level)}</b></div></div>
      ${title ? `<p>You earned the title <em class="ttl hall big">${esc(title)}</em>. It's on your name already.</p>` : ''}
      <ul class="sw-list"><li><b>Season Pass:</b> 50 tiers of rewards, free for everyone, with a Gold Pass on top</li>
        <li><b>New cosmetics:</b> frost frames, aurora names, winter avatars and titles</li>
        <li><b>Lottery pot</b> that grows with every ticket</li><li><b>VIP rakeback</b> on every bet, and a fairer economy</li></ul>`,
    buttons: [{ label: 'Later', value: 'later' }, { label: 'Open the Season Pass', cls: 'btn-primary', value: 'pass' }],
    dismissable: false,
  });
  api.post('/api/season/seen').catch(() => {});
  if (v === 'pass') location.hash = '#/pass';
}
