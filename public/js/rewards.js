// Rewards page: level + XP, daily/weekly tasks, bonuses, daily login reward.
import { api } from './api.js';
import { sound } from './sound.js';
import * as ui from './ui.js';
import { esc, fmt, html } from './ui.js';

const $ = (sel, el) => el.querySelector(sel);
const $$ = (sel, el) => [...el.querySelectorAll(sel)];

export async function renderRewards(root, { state, setBalance, showUnlocked, onChange, claimDaily }) {
  const cur = state.config.currencyShort;
  root.innerHTML = '<div class="spinner"></div>';
  let data;
  try {
    data = await api.get('/api/tasks');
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
      <div class="task-top"><b>🎁 ${scope === 'daily' ? 'Daily' : 'Weekly'} bonus: finish all three</b><span class="gold">+${fmt(bonus.amount)} ${esc(cur)}</span></div>
      <div class="task-bottom"><span class="muted">${list.filter((t) => t.claimed).length}/3 claimed</span>
        ${bonus.claimed ? '<span class="win">✔ Claimed</span>' : `<button class="btn btn-sm ${all ? 'btn-primary' : ''}" data-scope="${scope}" data-i="bonus" ${all ? '' : 'disabled'}>Claim bonus</button>`}</div></div>`;
  };

  const u = state.user;
  const el = html(`<div>
    <div class="section-title" style="margin-top:0"><h1>🎁 Rewards</h1></div>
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
        <div class="muted" style="font-size:.85rem">🔥 ${u.daily.streak}-day streak</div>
        <div id="login-slot" style="margin-top:10px"></div>
      </div>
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
    b.onclick = async () => { await claimDaily(); root.innerHTML = ''; renderRewards(root, { state, setBalance, showUnlocked, onChange, claimDaily }); };
    slot.append(b);
  } else slot.append(html(`<span class="muted">Next reward in ${ui.countdown(u.daily.nextAt)}</span>`));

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
      renderRewards(root, { state, setBalance, showUnlocked, onChange, claimDaily });
    } catch (e) { ui.toastError(e); b.disabled = false; }
  }));
}
