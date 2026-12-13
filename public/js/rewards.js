// Rewards page: level + XP, daily/weekly tasks, bonuses, daily login reward.
import { api } from './api.js';
import { sound } from './sound.js';
import * as fx from './fx.js';
import * as ui from './ui.js';
import { esc, fmt, html } from './ui.js';

const $ = (sel, el) => el.querySelector(sel);
const $$ = (sel, el) => [...el.querySelectorAll(sel)];

export async function renderRewards(root, { state, setBalance, showUnlocked, onChange, claimDaily, trackRound }) {
  const cur = state.config.currencyShort;
  root.innerHTML = '<div class="spinner"></div>';
  let data;
  try {
    let me;
    [data, me] = await Promise.all([api.get('/api/tasks'), api.get('/api/me').catch(() => null)]);
    if (me) state.user = me.user;
  } catch (e) {
    root.innerHTML = `<div class="panel"><p class="loss">${esc(e.message)}</p></div>`;
    return;
  }

  const taskCard = (t, scope, i) => {
    const pct = Math.min(100, (t.progress / t.target) * 100);
    const progressText = t.kind === 'multi' || t.kind === 'bigwin' ? (t.done ? 'Done' : 'Not yet') : `${fmt(t.progress)} / ${fmt(t.target)}`;
    return `<div class="task ${t.claimed ? 'claimed' : t.done ? 'ready' : ''}">
      <div class="task-top"><b>${esc(t.text)}</b><span class="gold">+${fmt(t.reward)} ${esc(cur)}</span></div>
      <div class="progress"><i style="width:${pct}%"></i></div>
      <div class="task-bottom"><span class="muted">${progressText}</span>
        ${t.claimed ? '<span class="win">✔ Claimed</span>' : `<button class="btn btn-sm ${t.done ? 'btn-primary' : ''}" data-scope="${scope}" data-i="${i}" ${t.done ? '' : 'disabled'}>Claim</button>`}</div></div>`;
  };
  const bonusCard = (scope, list, bonus) => {
    const all = list.every((t) => t.claimed);
    return `<div class="task bonus ${bonus.claimed ? 'claimed' : all ? 'ready' : ''}">
      <div class="task-top"><b>${ui.glyph('🎁')} ${scope === 'daily' ? 'Daily' : 'Weekly'} bonus: finish all three</b><span class="gold">+${fmt(bonus.amount)} ${esc(cur)}</span></div>
      <div class="task-bottom"><span class="muted">${list.filter((t) => t.claimed).length}/3 claimed</span>
        ${bonus.claimed ? '<span class="win">✔ Claimed</span>' : `<button class="btn btn-sm ${all ? 'btn-primary' : ''}" data-scope="${scope}" data-i="bonus" ${all ? '' : 'disabled'}>Claim bonus</button>`}</div></div>`;
  };

  const u = state.user;
  const wheelVals = state.config.bonusWheel;
  const vip = u.vip;
  const pct = (x) => `${Math.round(x * 100)}%`;
  const vipPanel = vip ? `<div class="panel vip-card vip-${esc(vip.tier.id)}" style="margin-top:18px">
      <div class="vip-tier"><div class="vip-icon">${vip.tier.icon}</div><div><div class="muted" style="font-size:.75rem;letter-spacing:.12em">VIP TIER</div>
        <h2 style="margin:0">${esc(vip.tier.name)}</h2><div class="muted" style="font-size:.85rem"><b class="win">${pct(vip.tier.cashback)}</b> cashback on every losing round</div></div></div>
      <div class="vip-progress grow">${vip.next
        ? `<div class="muted" style="font-size:.85rem">${fmt(vip.wagered)} / ${fmt(vip.next.min)} wagered → ${vip.next.icon} <b>${esc(vip.next.name)}</b> (${pct(vip.next.cashback)} cashback + <b class="gold">${fmt(vip.next.bonus)} ${esc(cur)}</b> bonus)</div>
           <div class="xpbar big"><i style="width:${vip.progress * 100}%"></i></div>`
        : '<div class="gold" style="font-weight:800">💎 Top tier reached. You get the best cashback in the casino!</div>'}
        <div class="muted" style="font-size:.75rem">Tiers go up as you wager more: 🥉 Bronze · 🥈 Silver 25k · 🥇 Gold 100k · 💠 Platinum 500k · 💎 Diamond 2M. Poker Room and Duels don't earn cashback.</div></div>
      <div class="vip-cash"><div class="muted" style="font-size:.75rem;letter-spacing:.12em">CASHBACK</div><div class="vip-cash-amt gold">${fmt(vip.cashback)}</div>
        <button class="btn btn-primary" id="cb-claim" ${vip.cashback >= 1 ? '' : 'disabled'}>Claim cashback</button></div>
    </div>` : '';
  const el = html(`<div>
    <div class="section-title" style="margin-top:0"><h1>Rewards</h1></div>
    <div class="rewards-top">
      <div class="panel level-card">
        <div class="level-badge">⭐<b>${data.level}</b></div>
        <div class="grow"><h3 style="margin:0">Level ${data.level}</h3>
          <div class="muted" style="font-size:.85rem">${fmt(data.xp)} / ${fmt(data.xpToNext)} XP · next level pays <b class="gold">+${fmt(data.nextLevelReward)} ${esc(cur)}</b></div>
          <div class="xpbar big"><i style="width:${Math.min(100, (data.xp / data.xpToNext) * 100)}%"></i></div>
          <div class="muted" style="font-size:.78rem">Earn XP from every round you play (bigger bets earn a bit more, up to 100 XP per round).</div></div>
      </div>
      <div class="panel login-card">
        <h3 style="margin:0 0 6px">Daily login</h3>
        <div class="muted" style="font-size:.85rem">${ui.glyph('🔥')} ${u.daily.streak}-day streak</div>
        <div id="login-slot" style="margin-top:10px"></div>
      </div>
    </div>
    ${vipPanel}
    <div class="rewards-mid" style="margin-top:18px">
      <div class="panel bw-panel"><div class="section-title" style="margin:0 0 8px"><h2 style="margin:0">Bonus Wheel</h2><span class="muted" id="bw-when"></span></div>
        <div class="bwheel-wrap"><div class="bwheel-pointer">▼</div><div class="bwheel" id="bwheel" style="background:conic-gradient(${wheelVals.map((v, i) => `${['#a3213f', '#6d1230', '#a21caf', '#8f1d3a', '#d97706', '#be185d', '#f5c542'][i % 7]} ${(i * 100) / wheelVals.length}% ${((i + 1) * 100) / wheelVals.length}%`).join(',')})">${wheelVals.map((v, i) => `<span style="--i:${i};--n:${wheelVals.length}"><b>${v >= 1000 ? v / 1000 + 'k' : v}</b></span>`).join('')}</div></div>
        <button class="btn btn-primary btn-block" id="bw-spin">SPIN FOR FREE</button>
        <p class="muted" style="font-size:.78rem;margin:8px 0 0">One free spin every 3 hours, whatever your balance.</p></div>
      <div class="panel"><div class="section-title" style="margin:0 0 12px"><h2 style="margin:0">Quick Quests</h2><span class="muted">${fmt(data.quickClaims)} claimed today · ∞ unlimited</span></div>
        <p class="muted" style="font-size:.8rem;margin:-4px 0 6px">Unlimited short quests that refresh as soon as you claim one. Rounds of ${fmt(data.quickMinBet)}+ ${esc(cur)} count.</p>
        <div class="qq-streak"><div class="qq-bar"><i style="width:${((data.quickClaims % data.quickStreak) / data.quickStreak) * 100}%"></i></div>
          <span class="muted">Streak bonus: <b class="gold">+${fmt(data.quickStreakBonus)}</b> in ${data.quickStreak - (data.quickClaims % data.quickStreak)} more</span></div>
        <div class="tasks">${data.quick.map((t, i) => taskCard(t, 'quick', i)).join('')}</div></div>
    </div>
    <div class="two-col" style="margin-top:18px">
      <div class="panel"><div class="section-title" style="margin:0 0 12px"><h2 style="margin:0">Daily tasks</h2><span class="muted">resets in ${ui.countdown(data.dailyResetAt)}</span></div>
        <div class="tasks">${data.daily.map((t, i) => taskCard(t, 'daily', i)).join('')}${bonusCard('daily', data.daily, data.dailyBonus)}</div></div>
      <div class="panel"><div class="section-title" style="margin:0 0 12px"><h2 style="margin:0">Weekly tasks</h2><span class="muted">resets in ${ui.countdown(data.weeklyResetAt)}</span></div>
        <div class="tasks">${data.weekly.map((t, i) => taskCard(t, 'weekly', i)).join('')}${bonusCard('weekly', data.weekly, data.weeklyBonus)}</div></div>
    </div>
    <p class="muted" style="font-size:.8rem;margin-top:14px">All rewards are fictional ${esc(state.config.currencyName)} with no cash value.</p></div>`);
  root.innerHTML = '';
  root.append(el);

  const slot = $('#login-slot', el);
  if (u.daily.available) {
    const b = html(`<button class="btn btn-primary">Claim +${fmt(u.daily.reward)} ${esc(cur)}</button>`);
    b.onclick = async () => { await claimDaily(); root.innerHTML = ''; renderRewards(root, { state, setBalance, showUnlocked, onChange, claimDaily, trackRound }); };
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
      ui.toast(`Cashback: <b class="gold">+${fmt(res.amount)} ${esc(cur)}</b>`, { icon: '💸', type: 'gold' });
      $('.vip-cash-amt', el).textContent = fmt(res.user.vip.cashback);
    } catch (e) { ui.toastError(e); cb.disabled = false; }
  });

  // Bonus Wheel
  const spinBtn = $('#bw-spin', el);
  const wheelEl = $('#bwheel', el);
  let timer = null;
  const drawWhen = () => {
    const bw = state.user.bonusWheel;
    const ready = bw.available || Date.now() >= bw.nextAt;
    spinBtn.disabled = !ready;
    spinBtn.textContent = ready ? 'SPIN FOR FREE' : `Next spin in ${ui.countdown(bw.nextAt)}`;
    $('#bw-when', el).textContent = ready ? 'Ready!' : '';
    if (!ready && el.isConnected) timer = setTimeout(drawWhen, 30000);
  };
  drawWhen();
  spinBtn.addEventListener('click', async () => {
    spinBtn.disabled = true;
    try {
      const res = await api.post('/api/bonus-wheel');
      const n = wheelVals.length;
      const seg = 360 / n;
      const target = 360 * 6 + (360 - (res.index * seg + seg / 2));
      sound.spin();
      const pointer = $('.bwheel-pointer', el);
      await fx.spin(wheelEl, 0, target, 4200, { seg, onTick: () => { sound.tick(); fx.replay(pointer, 'flap', 90); } });
      fx.pop(wheelEl, { n: 50, speed: 620, color: '#f5c542', r: 190 });
      state.user = res.user;
      setBalance(res.user.balance);
      sound.bigWin();
      ui.confetti(res.prize >= 2000 ? 200 : 90);
      ui.toast(`Bonus Wheel: <b class="gold">+${fmt(res.prize)} ${esc(cur)}</b>!`, { icon: '🎡', type: 'gold' });
      showUnlocked(res.unlocked);
      onChange();
      clearTimeout(timer);
      drawWhen();
    } catch (e) { ui.toastError(e); spinBtn.disabled = false; }
  });

  $$('[data-scope]', el).forEach((b) => b.addEventListener('click', async () => {
    b.disabled = true;
    try {
      const res = await api.post('/api/tasks/claim', { scope: b.dataset.scope, index: b.dataset.i });
      state.user = res.user;
      setBalance(res.user.balance);
      sound.coin();
      ui.confetti(b.dataset.i === 'bonus' ? 140 : 60);
      ui.toast(`+${fmt(res.reward)} ${esc(cur)} claimed!`, { icon: '🎁', type: 'gold' });
      showUnlocked(res.unlocked);
      onChange();
      renderRewards(root, { state, setBalance, showUnlocked, onChange, claimDaily, trackRound });
    } catch (e) { ui.toastError(e); b.disabled = false; }
  }));
}
