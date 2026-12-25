// Leaderboard (#/leaderboard/<type>): a podium for the top three, the rest of the top 25, and
// your own rank, with how far it moved since you last looked (remembered on this device).
import { api } from './api.js';
import * as ui from './ui.js';
import { $, esc, fmt, html } from './ui.js';
import { icon } from './art.js';

const TYPES = [['balance', 'Top balance', 'trophy'], ['level', 'Season tier', 'pass'], ['biggestWin', 'Biggest win', 'star'], ['wagered', 'Most wagered', 'chart'], ['achievements', 'Achievements', 'medal']];
const NOUN = { balance: 'balance', level: 'Season Pass tier', biggestWin: 'biggest win', wagered: 'total wagered', achievements: 'achievements unlocked' };

const value = (type, v) => (type === 'level' ? `Tier ${fmt(v)}` : fmt(v));
const vipTag = (r) => (r.vip ? ` <span class="vip-badge vip-${esc(r.vip.id)}" title="VIP ${esc(r.vip.name)}">${r.vip.icon}</span>` : '');

function myValue(type, u) {
  if (type === 'balance') return u.balance;
  if (type === 'level') return u.level;
  if (type === 'biggestWin') return u.stats.biggestWin;
  if (type === 'wagered') return u.stats.wagered;
  return Object.keys(u.achievements || {}).length;
}

export function renderLeaderboard(root, type, { state }) {
  if (!TYPES.some(([k]) => k === type)) type = 'balance';
  const s = state.config.season;
  const el = html(`<div class="lb-page">
    ${ui.pageHead({ ic: 'trophy', title: 'Leaderboard', sub: `Season ${s.id} · ${esc(s.name)}. Everyone started this season with ${fmt(state.config.startingBalance)} ${esc(state.config.currencyShort)}.`, actions: `<a class="btn btn-sm" href="#/hall">${icon('crown')}<span>Season 1 Hall of Fame</span></a>` })}
    ${ui.tabsHtml(TYPES, type, { label: 'Rank by' })}
    <div class="lb-board"></div></div>`);
  root.append(el);
  const board = $('.lb-board', el);
  ui.wireTabs($('.ptabs', el), (k) => { type = k; history.replaceState(null, '', '#/leaderboard/' + k); load(); });

  async function load() {
    const want = type;
    board.innerHTML = `<div class="lb-skel">${ui.skeleton('kpis', 3)}<div class="panel">${ui.skeleton('list', 8)}</div></div>`;
    let data;
    try { data = await api.get('/api/leaderboard?type=' + want); } catch (e) { if (type === want) ui.errorState(board, e, load); return; }
    if (type !== want || !board.isConnected) return;
    draw(data);
  }

  function draw(d) {
    const u = state.user;
    const key = `vc_lb_${type}_${u.username.toLowerCase()}`;
    const before = Number(localStorage.getItem(key)) || 0;
    localStorage.setItem(key, d.myRank);
    const moved = before ? before - d.myRank : 0;
    const move = !before ? '<span class="lb-move">First look</span>'
      : moved > 0 ? `<span class="lb-move up">${icon('up')}${fmt(moved)} since last time</span>`
      : moved < 0 ? `<span class="lb-move down">${icon('down')}${fmt(-moved)} since last time</span>` : '<span class="lb-move">Same place as last time</span>';
    const mine = d.rows.findIndex((r) => r.username === d.me);
    const top = d.rows.slice(0, 3);
    const step = (r, i) => (r ? `<div class="pd-step p${i + 1} ${r.username === d.me ? 'me' : ''}">
        ${i === 0 ? `<span class="pd-crown">${icon('crown')}</span>` : ''}<span class="pd-place">${i + 1}</span>
        <a class="pd-av" href="#/u/${encodeURIComponent(r.username)}"><span class="wav ${ui.frameClass(r.frame)}">${esc(r.avatar)}</span></a>
        <div class="pd-name">${ui.who(r, { avatar: false })}${vipTag(r)}</div>${r.title ? `<div>${ui.titleTag(r.title)}</div>` : ''}
        <b class="pd-val"${type === 'level' ? '' : ` data-count="${r.value}"`}>${value(type, r.value)}</b></div>` : '<div class="pd-step empty"></div>');
    board.innerHTML = `
      <div class="panel lb-me">
        <span class="lb-rank-big">#${fmt(d.myRank)}</span>
        <div class="grow"><b>Your place</b><div class="muted">of ${fmt(d.players)} players · your ${NOUN[type]}: <b class="${type === 'level' || type === 'achievements' ? '' : 'gold'}">${value(type, myValue(type, u))}</b></div></div>
        ${move}
      </div>
      ${top.length ? `<div class="podium">${step(top[1], 1)}${step(top[0], 0)}${step(top[2], 2)}</div>` : ''}
      ${d.rows.length > 3 ? `<div class="panel table-wrap"><table class="table lb-table"><thead><tr><th>#</th><th>Player</th><th style="text-align:right">${esc(TYPES.find((t) => t[0] === type)[1])}</th></tr></thead><tbody>
        ${d.rows.slice(3).map((r, i) => `<tr class="${r.username === d.me ? 'me' : ''}"><td><span class="rank">${i + 4}</span></td>
          <td>${ui.who(r, { title: true })}${vipTag(r)}${r.username === d.me ? ' <span class="you-tag">You</span>' : ''}</td>
          <td class="num ${type === 'achievements' || type === 'level' ? '' : 'gold'}">${value(type, r.value)}</td></tr>`).join('')}
        ${mine < 0 && d.myRank ? `<tr class="lb-gap"><td colspan="3">⋯</td></tr><tr class="me"><td><span class="rank">${fmt(d.myRank)}</span></td>
          <td>${ui.who({ username: u.username, avatar: u.avatar, frame: u.cosmetics?.frame, color: u.cosmetics?.color })} <span class="you-tag">You</span></td>
          <td class="num ${type === 'achievements' || type === 'level' ? '' : 'gold'}">${value(type, myValue(type, u))}</td></tr>` : ''}
      </tbody></table></div>` : ''}
      ${!d.rows.length ? `<div class="panel">${ui.emptyState({ ic: 'trophy', title: 'No players yet', text: 'Be the first on the board.' })}</div>` : ''}
      <p class="muted lb-note">Top 25 shown. Banned players are hidden. ${type === 'level' ? 'Tiers are ranked by Season Pass XP.' : ''}</p>`;
    ui.countUp(board);
  }
  load();
}
