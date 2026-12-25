// Rewards page: Season Pass progress, daily/weekly tasks, bonuses, daily login reward, VIP rakeback.
// The bar at the top lists what can be claimed right now; claiming refreshes the page in place.
import { api } from './api.js';
import { sound } from './sound.js';
import * as fx from './fx.js';
import * as ui from './ui.js';
import { esc, fmt, html } from './ui.js';
import { icon } from './art.js';

const $ = (sel, el) => el.querySelector(sel);
const $$ = (sel, el) => [...el.querySelectorAll(sel)];

// Where the Bonus Wheel stopped last, so a refresh keeps it resting on the prize you got
// instead of snapping back to the start.
let wheelRest = { user: '', angle: 0 };

// quiet: keep the current page on screen while the new numbers load (after a claim).
export async function renderRewards(root, ctx, { quiet = false } = {}) {
  const { state, setBalance, showUnlocked, onChange, claimDaily, trackRound, showProgress = () => {} } = ctx;
  const cur = state.config.currencyShort;
  const head = ui.pageHead({ ic: 'rewards', title: 'Rewards', sub: 'Daily rewards, tasks, quests, the Bonus Wheel and VIP rakeback.' });
  if (!quiet) root.innerHTML = `${head}${ui.skeleton('cards', 4)}`;
  let data;
  try {
    let me;
    [data, me] = await Promise.all([api.get('/api/tasks', { bg: quiet }), api.get('/api/me', { bg: true }).catch(() => null)]);
    if (me) state.user = me.user;
  } catch (e) {
    if (quiet) { ui.toastError(e); return; }
    root.innerHTML = head;
    const box = html('<div class="panel"></div>');
    root.append(box);
    ui.errorState(box, e, () => renderRewards(root, ctx));
    return;
  }
  if (!root.isConnected) return;
  const again = () => renderRewards(root, ctx, { quiet: true });

  const taskCard = (t, scope, i) => {
    const pct = Math.min(100, (t.progress / t.target) * 100);
    const progressText = t.kind === 'multi' || t.kind === 'bigwin' ? (t.done ? 'Done' : 'Not yet') : `${fmt(t.progress)} / ${fmt(t.target)}`;
    const st = t.claimed ? '<span class="t-state claimed">Claimed</span>' : t.done ? '<span class="t-state ready">Ready</span>' : '';
    return `<div class="task ${t.claimed ? 'claimed' : t.done ? 'ready' : ''}">
      <div class="task-top"><b>${esc(t.text)}</b><span class="gold">+${fmt(t.reward)} ${esc(cur)}<span class="xp-chip">+${fmt(t.xp)} XP</span></span></div>
      <div class="progress"><i style="width:${pct}%"></i></div>
      <div class="task-bottom"><span class="muted">${progressText}${st}</span>
        ${t.claimed ? `<span class="win">${icon('check')} Claimed</span>` : `<button class="btn btn-sm ${t.done ? 'btn-primary' : ''}" data-scope="${scope}" data-i="${i}" ${t.done ? '' : 'disabled'}>Claim</button>`}</div></div>`;
  };
  const bonusCard = (scope, list, bonus) => {
    const all = list.every((t) => t.claimed);
    return `<div class="task bonus ${bonus.claimed ? 'claimed' : all ? 'ready' : ''}">
      <div class="task-top"><b>${ui.glyph('🎁')} ${scope === 'daily' ? 'Daily' : 'Weekly'} bonus: finish all three</b><span class="gold">+${fmt(bonus.amount)} ${esc(cur)}<span class="xp-chip">+${fmt(bonus.xp)} XP</span></span></div>
      <div class="task-bottom"><span class="muted">${list.filter((t) => t.claimed).length}/3 claimed</span>
        ${bonus.claimed ? `<span class="win">${icon('check')} Claimed</span>` : `<button class="btn btn-sm ${all ? 'btn-primary' : ''}" data-scope="${scope}" data-i="bonus" ${all ? '' : 'disabled'}>Claim bonus</button>`}</div></div>`;
  };

  const u = state.user;
  const wheelVals = state.config.bonusWheel;
  const vip = u.vip;
  const pct = (x) => `${+(x * 100).toFixed(2)}%`;
  const short = (n) => (n >= 1e6 ? n / 1e6 + 'M' : n >= 1e3 ? n / 1e3 + 'k' : String(n));
  const pass = u.pass || { tier: u.level, into: 0, need: 1000, ready: 0 };
  const bw = u.bonusWheel;
  const wheelFree = bw.free || Date.now() >= bw.nextAt;

  // What can be claimed right now, each linking to its spot on the page.
  const readyTasks = (list, bonus) => list.filter((t) => t.done && !t.claimed).length + (!bonus.claimed && list.every((t) => t.claimed) ? 1 : 0);
  const nTasks = readyTasks(data.daily, data.dailyBonus) + readyTasks(data.weekly, data.weeklyBonus);
  const nQuick = data.quick.filter((t) => t.done && !t.claimed).length;
  const chips = [];
  if (u.daily.available) chips.push(['rw-login', 'gift', `Daily reward <b>+${fmt(u.daily.reward)}</b>`]);
  if (wheelFree || bw.extra > 0) chips.push(['rw-wheel', 'star', wheelFree ? 'Free Bonus Wheel spin' : `${bw.extra} extra wheel spin${bw.extra === 1 ? '' : 's'}`]);
  if (vip && vip.cashback >= 1) chips.push(['rw-vip', 'scale', `Rakeback <b>+${fmt(vip.cashback)}</b>`]);
  if (nQuick) chips.push(['rw-quick', 'target', `${nQuick} quick quest${nQuick === 1 ? '' : 's'}`]);
  if (nTasks) chips.push(['rw-tasks', 'check', `${nTasks} task reward${nTasks === 1 ? '' : 's'}`]);
  if (pass.ready) chips.push(['#/pass', 'pass', `${fmt(pass.ready)} Season Pass reward${pass.ready === 1 ? '' : 's'}`]);
  const nextBits = [];
  if (!u.daily.available) nextBits.push(`daily reward in <b>${ui.countdown(u.daily.nextAt)}</b>`);
  if (!wheelFree) nextBits.push(`free spin in <b>${ui.countdown(bw.nextAt)}</b>`);
  const readyBar = chips.length
    ? `<div class="ready-bar" role="navigation" aria-label="Ready to claim"><span class="rb-k">${icon('gift')}Ready now</span>${chips.map(([to, ic, t]) => (to.startsWith('#/')
      ? `<a class="rb-chip" href="${to}">${icon(ic)}<span>${t}</span></a>`
      : `<button type="button" class="rb-chip" data-to="${to}">${icon(ic)}<span>${t}</span></button>`)).join('')}</div>`
    : `<div class="ready-bar none">${icon('check')}<span>You've claimed everything that's ready.${nextBits.length ? ' Next: ' + nextBits.join(' · ') + '.' : ''}</span></div>`;

  const vipPanel = vip ? `<div class="panel vip-card vip-${esc(vip.tier.id)}" id="rw-vip" style="margin-top:18px">
      <div class="vip-tier"><div class="vip-icon">${vip.tier.icon}</div><div><div class="muted" style="font-size:.75rem;letter-spacing:.12em">VIP TIER</div>
        <h2 style="margin:0">${esc(vip.tier.name)}</h2><div class="muted" style="font-size:.85rem"><b class="win">${pct(vip.tier.rake)}</b> of every bet back (${fmt(vip.tier.rake * 10000)} per 10,000)</div></div></div>
      <div class="vip-progress grow">${vip.next
        ? `<div class="muted" style="font-size:.85rem">${fmt(vip.wagered)} / ${fmt(vip.next.min)} wagered → ${vip.next.icon} <b>${esc(vip.next.name)}</b> (${pct(vip.next.rake)} rakeback + <b class="gold">${fmt(vip.next.bonus)} ${esc(cur)}</b> bonus)</div>
           <div class="xpbar big"><i style="width:${vip.progress * 100}%"></i></div>`
        : '<div class="gold" style="font-weight:800">💎 Top tier reached. You get the best rakeback in the casino!</div>'}
        <div class="muted" style="font-size:.75rem">Tiers go up as you wager more this season: ${(vip.tiers || []).map((t) => `${t.icon} ${esc(t.name)}${t.min ? ' ' + short(t.min) : ''}`).join(' · ')}. Rakeback builds up from every bet on house games and live tables (not the Poker Room, Duels or the Sportsbook).</div></div>
      <div class="vip-cash"><div class="muted" style="font-size:.75rem;letter-spacing:.12em">RAKEBACK</div><div class="vip-cash-amt gold">${fmt(vip.cashback)}</div>
        <button class="btn btn-primary" id="cb-claim" ${vip.cashback >= 1 ? '' : 'disabled'}>Claim rakeback</button></div>
    </div>` : '';
  const el = html(`<div class="rw-page">
    ${head}
    ${readyBar}
    <div class="rewards-top">
      <div class="panel level-card">
        <div class="level-badge">${ui.glyph('❄️')}<b>${pass.tier}</b></div>
        <div class="grow"><h3 style="margin:0">Season Pass tier ${pass.tier}${pass.gold ? ' · Gold' : ''}</h3>
          <div class="muted" style="font-size:.85rem">${fmt(pass.into)} / ${fmt(pass.need)} XP to the next tier${pass.ready ? ` · <b class="gold">${fmt(pass.ready)} reward${pass.ready === 1 ? '' : 's'} ready</b>` : ''}</div>
          <div class="xpbar big"><i style="width:${Math.min(100, (pass.into / pass.need) * 100)}%"></i></div>
          <div class="row" style="justify-content:space-between;align-items:center;gap:8px"><span class="muted" style="font-size:.78rem">Rounds, tasks, quests and your daily reward all earn XP.</span><a class="btn btn-sm btn-pass" href="#/pass">Open Season Pass</a></div></div>
      </div>
      <div class="panel login-card" id="rw-login">
        <h3 style="margin:0 0 6px">Daily login</h3>
        <div class="muted" style="font-size:.85rem">${ui.glyph('🔥')} ${u.daily.streak}-day streak</div>
        <div id="login-slot" style="margin-top:10px"></div>
      </div>
    </div>
    ${vipPanel}
    <div class="rewards-mid" style="margin-top:18px">
      <div class="panel bw-panel" id="rw-wheel"><div class="section-title" style="margin:0 0 8px"><h2 style="margin:0">Bonus Wheel</h2><span class="muted" id="bw-when"></span></div>
        <div class="bwheel-wrap"><div class="bwheel-pointer">▼</div><div class="bwheel" id="bwheel" style="background:conic-gradient(${wheelVals.map((v, i) => `${['#1d4ab8', '#12307a', '#3b7cf0', '#0e6b8f', '#6d55e8', '#1aa6b7', '#f0b440'][i % 7]} ${(i * 100) / wheelVals.length}% ${((i + 1) * 100) / wheelVals.length}%`).join(',')})">${wheelVals.map((v, i) => `<span style="--i:${i};--n:${wheelVals.length}"><b>${v >= 1000 ? v / 1000 + 'k' : v}</b></span>`).join('')}</div></div>
        <button class="btn btn-primary btn-block" id="bw-spin">SPIN FOR FREE</button>
        <p class="muted" style="font-size:.78rem;margin:8px 0 0">One free spin every 3 hours, whatever your balance. Extra spins from the Season Pass can be used any time.</p></div>
      <div class="panel" id="rw-quick"><div class="section-title" style="margin:0 0 12px"><h2 style="margin:0">Quick Quests</h2><span class="muted">${fmt(data.quickClaims)} claimed today · ∞ unlimited</span></div>
        <p class="muted" style="font-size:.8rem;margin:-4px 0 6px">Unlimited short quests that refresh as soon as you claim one. Rounds of ${fmt(data.quickMinBet)}+ ${esc(cur)} count. Each one also gives Pass XP (up to 600 XP a day).</p>
        <div class="qq-streak"><div class="qq-bar"><i style="width:${((data.quickClaims % data.quickStreak) / data.quickStreak) * 100}%"></i></div>
          <span class="muted">Streak bonus: <b class="gold">+${fmt(data.quickStreakBonus)}</b> in ${data.quickStreak - (data.quickClaims % data.quickStreak)} more</span></div>
        <div class="tasks">${data.quick.map((t, i) => taskCard(t, 'quick', i)).join('')}</div></div>
    </div>
    <div class="two-col" id="rw-tasks" style="margin-top:18px">
      <div class="panel"><div class="section-title" style="margin:0 0 12px"><h2 style="margin:0">Daily tasks</h2><span class="muted">resets in ${ui.countdown(data.dailyResetAt)}</span></div>
        <div class="tasks">${data.daily.map((t, i) => taskCard(t, 'daily', i)).join('')}${bonusCard('daily', data.daily, data.dailyBonus)}</div></div>
      <div class="panel"><div class="section-title" style="margin:0 0 12px"><h2 style="margin:0">Weekly tasks</h2><span class="muted">resets in ${ui.countdown(data.weeklyResetAt)}</span></div>
        <div class="tasks">${data.weekly.map((t, i) => taskCard(t, 'weekly', i)).join('')}${bonusCard('weekly', data.weekly, data.weeklyBonus)}</div></div>
    </div>
    <p class="muted" style="font-size:.8rem;margin-top:14px">All rewards are fictional ${esc(state.config.currencyName)} with no cash value.</p></div>`);
  // Swap in one step, so the page keeps its scroll position.
  root.replaceChildren(el);

  $$('.rb-chip[data-to]', el).forEach((b) => b.addEventListener('click', () => {
    const target = $('#' + b.dataset.to, el);
    if (!target) return;
    target.scrollIntoView({ behavior: fx.reduced() ? 'auto' : 'smooth', block: 'center' });
    fx.replay(target, 'flash-spot');
  }));

  const slot = $('#login-slot', el);
  if (u.daily.available) {
    const b = html(`<button class="btn btn-primary">Claim +${fmt(u.daily.reward)} ${esc(cur)}</button>`);
    b.onclick = async () => { b.disabled = true; b.classList.add('loading'); await claimDaily(); again(); };
    slot.append(b);
  } else slot.append(html(`<span class="muted">Next reward in ${ui.countdown(u.daily.nextAt)}</span>`));

  // VIP cashback
  const cb = $('#cb-claim', el);
  if (cb) cb.addEventListener('click', async () => {
    cb.disabled = true;
    try {
      const res = await api.post('/api/cashback');
      state.user = res.user;
      setBalance(res.user.balance);
      trackRound({ bet: 0, payout: res.amount });
      sound.coin();
      ui.confetti(80);
      ui.toast(`Rakeback: <b class="gold">+${fmt(res.amount)} ${esc(cur)}</b>`, { icon: '💸', type: 'gold' });
      $('.vip-cash-amt', el).textContent = fmt(res.user.vip.cashback);
      onChange();
      again();
    } catch (e) { ui.toastError(e); cb.disabled = false; }
  });

  // Bonus Wheel
  const spinBtn = $('#bw-spin', el);
  const wheelEl = $('#bwheel', el);
  if (wheelRest.user !== state.user.username) wheelRest = { user: state.user.username, angle: 0 };
  if (wheelRest.angle) wheelEl.style.transform = `rotate(${wheelRest.angle}deg)`;
  let timer = null;
  const drawWhen = () => {
    const w = state.user.bonusWheel;
    const free = w.free || Date.now() >= w.nextAt;
    const ready = free || w.extra > 0;
    spinBtn.disabled = !ready;
    spinBtn.textContent = free ? 'SPIN FOR FREE' : ready ? `USE AN EXTRA SPIN (${w.extra} left)` : `Next spin in ${ui.countdown(w.nextAt)}`;
    $('#bw-when', el).textContent = free ? `Ready!${w.extra ? ` +${w.extra} extra` : ''}` : w.extra ? `${w.extra} extra spin${w.extra === 1 ? '' : 's'}` : '';
    if (!free && el.isConnected) timer = setTimeout(drawWhen, 30000);
  };
  drawWhen();
  spinBtn.addEventListener('click', async () => {
    spinBtn.disabled = true;
    try {
      const res = await api.post('/api/bonus-wheel');
      const n = wheelVals.length;
      const seg = 360 / n;
      // Six full turns from where it rests, ending with the prize's segment under the pointer.
      const want = 360 - (res.index * seg + seg / 2);
      const from = wheelRest.angle;
      const target = from + 360 * 6 + ((((want - from) % 360) + 360) % 360);
      sound.spin();
      const pointer = $('.bwheel-pointer', el);
      await fx.spin(wheelEl, from, target, 4200, { seg, onTick: () => { sound.tick(); fx.replay(pointer, 'flap', 90); } });
      wheelRest = { user: state.user.username, angle: target % 360 };
      fx.pop(wheelEl, { n: 50, speed: 620, color: '#f5c542', r: 190 });
      state.user = res.user;
      setBalance(res.user.balance);
      sound.bigWin();
      ui.confetti(res.prize >= 2000 ? 200 : 90);
      ui.toast(`Bonus Wheel: <b class="gold">+${fmt(res.prize)} ${esc(cur)}</b>!`, { icon: '🎡', type: 'gold' });
      showUnlocked(res.unlocked);
      onChange();
      clearTimeout(timer);
      // Let the wheel rest on its prize for a moment, then refresh the "ready" list.
      setTimeout(() => { if (el.isConnected) again(); }, 1600);
    } catch (e) { ui.toastError(e); spinBtn.disabled = false; }
  });

  $$('[data-scope]', el).forEach((b) => b.addEventListener('click', async () => {
    b.disabled = true;
    b.classList.add('loading');
    try {
      const res = await api.post('/api/tasks/claim', { scope: b.dataset.scope, index: b.dataset.i });
      state.user = res.user;
      setBalance(res.user.balance);
      sound.coin();
      ui.confetti(b.dataset.i === 'bonus' ? 140 : 60);
      ui.toast(`+${fmt(res.reward)} ${esc(cur)} claimed!${res.xp ? ` <span class="xp-chip">+${fmt(res.xp)} XP</span>` : ''}`, { icon: '🎁', type: 'gold' });
      if (res.tierUp) showProgress({ tierUp: res.tierUp });
      showUnlocked(res.unlocked);
      onChange();
      again();
    } catch (e) { ui.toastError(e); b.disabled = false; b.classList.remove('loading'); }
  }));
}
