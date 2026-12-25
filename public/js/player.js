// Public player profile: #/u/<username>
import { api } from './api.js';
import { sound } from './sound.js';
import * as ui from './ui.js';
import { esc, fmt, html } from './ui.js';
import { challengeFriend } from './friends.js';

export async function renderPlayer(root, name, { state, ctx, gameName, gameIcon, onChange }) {
  const cfg = state.config;
  root.innerHTML = '<div class="spinner"></div>';
  let p;
  try { p = (await api.get('/api/player?u=' + encodeURIComponent(name))).player; } catch (e) {
    root.innerHTML = `<div class="panel"><h2>Player not found</h2><p class="muted">${esc(e.message)}</p><a class="btn" href="#/leaderboard">Back to leaderboard</a></div>`;
    return;
  }
  const s = p.stats;
  const winRate = s.rounds ? Math.round((s.wins / s.rounds) * 100) : 0;
  const got = new Set(p.achievements);

  const el = html(`<div>
    <div class="panel profile-head player-head">
      <div class="big-avatar ${ui.frameClass(p.frame)}">${esc(p.avatar)}</div>
      <div class="grow"><h1 style="margin:0">${ui.who(p, { avatar: false, link: false })} ${ui.titleTag(p.title, true)} <em class="lvl big">Tier ${p.level}${p.gold ? ' · Gold' : ''}</em></h1>
        <div class="muted">${p.online ? '<span class="win">● Online now</span> · ' : ''}Member since ${new Date(p.createdAt).toLocaleDateString()}${p.favoriteGame ? ` · Favorite game: ${gameIcon(p.favoriteGame)} ${esc(gameName(p.favoriteGame))}` : ''}</div>
        ${(p.past || []).map((x) => `<div class="muted" style="font-size:.85rem;margin-top:4px">🎖️ ${esc(x.name)}: ${x.rank ? `finished <b>#${fmt(x.rank)}</b> of ${fmt(x.of)}` : 'played'} · ${fmt(x.balance)} ${esc(cfg.currencyShort)}</div>`).join('')}</div>
      <div class="row" id="acts"></div>
    </div>
    <div class="stat-strip">
      <div class="stat"><div class="k">Season tier</div><div class="v">${ui.glyph('❄️')} ${p.level}</div></div>
      <div class="stat"><div class="k">Rounds</div><div class="v">${fmt(s.rounds)}</div></div>
      <div class="stat"><div class="k">Win rate</div><div class="v">${winRate}%</div></div>
      <div class="stat"><div class="k">Biggest win</div><div class="v gold">${fmt(s.biggestWin)}</div></div>
      <div class="stat"><div class="k">Best multiplier</div><div class="v">${s.bestMultiplier}x</div></div>
      <div class="stat"><div class="k">Duel wins</div><div class="v">${fmt(s.duelWins)}</div></div>
      <div class="stat"><div class="k">Friends</div><div class="v">${fmt(s.friends)}</div></div>
    </div>
    <div class="section-title"><h2>Achievements</h2><span class="muted">${got.size} of ${cfg.achievements.length}</span></div>
    <div class="ach-grid">${cfg.achievements.map((a) => `<div class="ach ${got.has(a.id) ? 'unlocked' : 'locked'}"><div class="ai">${a.icon}</div><div><b>${esc(a.name)}</b><small>${esc(a.desc)}</small></div></div>`).join('')}</div>
  </div>`);
  root.innerHTML = '';
  root.append(el);
  ui.fitStats(el);

  const acts = el.querySelector('#acts');
  function drawActs() {
    const r = p.relation;
    acts.innerHTML = r === 'self' ? '<a class="btn" href="#/profile">Edit my profile</a><a class="btn btn-purple" href="#/shop">🛍️ Shop</a>'
      : r === 'friend' ? `<span class="pill g">✔ Friends</span><button class="btn btn-primary" data-a="duel">⚔️ Challenge</button>${p.online ? '<button class="btn" data-a="inv-livecrash">🚀 Invite</button>' : ''}`
      : r === 'incoming' ? '<button class="btn btn-primary" data-a="accept">Accept friend request</button><button class="btn" data-a="decline">Decline</button>'
      : r === 'outgoing' ? '<span class="pill">Request sent</span><button class="btn btn-sm" data-a="cancel">Cancel</button>'
      : '<button class="btn btn-primary" data-a="request">➕ Add friend</button>';
    if (r !== 'self') acts.insertAdjacentHTML('beforeend', '<button class="btn btn-purple" data-a="gift">🎁 Send VB</button>');
  }
  drawActs();

  acts.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-a]');
    if (!b) return;
    const a = b.dataset.a;
    if (a === 'duel') { await challengeFriend(p.username, { cur: cfg.currencyShort, liveAction: ctx.live, maxBalance: state.user.balance }); return; }
    if (a === 'gift') { await ctx.sendGift(p.username); return; }
    b.disabled = true;
    try {
      if (a === 'inv-livecrash') {
        await api.post('/api/friends/invite', { username: p.username, game: 'livecrash' });
        ui.toast(`Invite sent to <b>${esc(p.username)}</b>.`, { icon: '📨', type: 'success' });
        location.hash = '#/play/livecrash';
        return;
      }
      const res = await api.post('/api/friends/' + a, { username: p.username });
      p.relation = a === 'request' ? (res.status === 'friends' ? 'friend' : 'outgoing') : a === 'accept' ? 'friend' : 'none';
      state.user.friendRequests = res.incoming.length;
      if (res.balance !== undefined) ctx.setBalance(res.balance);
      ctx.showUnlocked(res.unlocked);
      onChange();
      sound.click();
      if (p.relation === 'friend') ui.toast(`You and <b>${esc(p.username)}</b> are now friends!`, { icon: '🎉', type: 'gold' });
      else if (a === 'request') ui.toast(`Friend request sent to <b>${esc(p.username)}</b>.`, { icon: '👥', type: 'success' });
      drawActs();
    } catch (ex) { ui.toastError(ex); b.disabled = false; }
  });
}
