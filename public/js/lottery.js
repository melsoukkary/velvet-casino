// Velvet Lottery: the lobby ticket, the lottery page, and the live countdown they share.
import { api } from './api.js';
import { sound } from './sound.js';
import * as fx from './fx.js';
import * as ui from './ui.js';
import { $, $$, esc, fmt, html } from './ui.js';
import { live } from './live.js';
import { note } from './notify.js';

const GAME = { id: 'lottery', name: 'Velvet Lottery', desc: 'Every ticket grows the pot, and one ticket wins all of it. Buy as many as you like before the draw.' };
let data = null; // latest state from the server
let endsAt = 0;
const watchers = new Set();

const two = (n) => String(n).padStart(2, '0');
function timeLeft() {
  const s = Math.ceil((endsAt - Date.now()) / 1000);
  if (s <= 0) return 'Drawing…';
  if (s >= 86400) return `${Math.floor(s / 86400)}d ${Math.floor(s / 3600) % 24}h ${Math.floor(s / 60) % 60}m`;
  const h = Math.floor(s / 3600);
  return `${h ? h + ':' : ''}${h ? two(Math.floor(s / 60) % 60) : Math.floor(s / 60)}:${two(s % 60)}`;
}
const plural = (n, w) => `${fmt(n)} ${w}${n === 1 ? '' : 's'}`;
function chance() {
  if (!data.mine) return '0%';
  const p = (data.mine / Math.max(data.mine, data.sold)) * 100;
  return p < 0.01 ? 'under 0.01%' : `${p >= 10 ? Math.round(p) : +p.toFixed(2)}%`;
}
const FIELDS = {
  time: timeLeft,
  sold: () => fmt(data.sold),
  players: () => fmt(data.players),
  mine: () => fmt(data.mine),
  have: () => (data.mine ? `You have ${plural(data.mine, 'ticket')}${data.free ? ` (${fmt(data.free)} free)` : ''}` : 'You have no tickets yet'),
  pot: () => fmt(data.prize),
  chance,
  when: () => `${every(data.everyMs)} at ${new Date(Math.round(endsAt / 60000) * 60000).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })} your time`,
};
// Every [data-lt] element on the page shows one live value.
function paint() {
  if (!data) return;
  for (const el of $$('[data-lt]')) {
    const t = FIELDS[el.dataset.lt]();
    if (el.textContent !== t) el.textContent = t;
  }
}
setInterval(paint, 1000);

function set(v) {
  data = { ...data, ...v };
  endsAt = Date.now() + v.remaining;
  paint();
  for (const fn of watchers) fn();
}
export async function loadLottery() {
  const r = await api.get('/api/lottery');
  set(r.lottery);
  return r;
}
live.on('lottery', (msg) => { if (data && msg.round === data.round) set({ sold: msg.sold, players: msg.players, remaining: msg.remaining, ...(msg.pot ? { prize: msg.pot } : {}) }); });

// The printed ticket. Used big on the page and as a banner in the lobby.
const ticket = (cur, side) => `<div class="lt-ticket"><div class="lt-main"><span class="lt-name">Velvet Lottery · Pot</span>
  <b class="lt-prize"><span data-lt="pot">${fmt(data.prize)}</span> <small>${esc(cur)}</small></b><span class="lt-line">Grows with every ticket · one winner takes it all</span></div><div class="lt-stub">${side}</div></div>`;

export function lobbyTicket(cur) {
  if (!data) return '';
  return `<a class="lt-banner" href="#/lottery" aria-label="Velvet Lottery: ${fmt(data.prize)} ${esc(cur)} pot. Buy tickets">${ticket(cur, `<span>Next draw in</span><b class="lt-time" data-lt="time">${timeLeft()}</b>
    <span data-lt="have">${FIELDS.have()}</span><i class="lt-cta">Buy tickets · ${fmt(data.price)} ${esc(cur)} each</i>`)}</a>`;
}

const every = (ms) => (ms === 6048e5 ? `every ${new Date(endsAt).toLocaleDateString('en-US', { weekday: 'long' })}` : ms === 864e5 ? 'every day' : ms % 36e5 === 0 ? `every ${ms / 36e5} hours` : `every ${Math.round(ms / 6e4)} minutes`);

export async function renderLottery(root, { state, setBalance, trackRound }) {
  const cur = state.config.currencyShort;
  root.innerHTML = '<div class="spinner"></div>';
  try { await loadLottery(); } catch (e) { root.innerHTML = `<div class="panel"><p class="loss">${esc(e.message)}</p></div>`; return () => {}; }
  root.innerHTML = '';
  const { controls, stage } = ui.gameShell(root, GAME);

  controls.append(html(`<div>
    <label class="field"><span>How many tickets <em class="muted" style="font-style:normal">${fmt(data.price)} ${esc(cur)} each</em></span>
      <div class="bet-box"><input type="number" inputmode="numeric" min="1" step="1" value="1" id="lt-n" aria-label="Number of tickets">
        <button type="button" data-add="10">+10</button><button type="button" data-add="100">+100</button><button type="button" data-add="max">MAX</button></div></label>
    <button class="btn btn-primary btn-block" id="lt-buy"></button>
    <div style="margin:14px 0"><div class="info-line">Your tickets <b data-lt="mine"></b></div>
      <div class="info-line">Your chance right now <b data-lt="chance"></b></div></div>
    <p class="muted" style="font-size:.8rem">The pot starts at ${fmt(data.seed)} ${esc(cur)} and every ticket bought adds its full price. If nobody buys, it rolls over to the next draw. Every ticket has the same chance, so your chance drops as other players buy more. Free tickets from the Season Pass count as entries. Tickets can't be refunded, and all but one ticket lose.</p></div>`));
  stage.append(html(`<div class="lt-page">${ticket(cur, `<span>Draw closes in</span><b class="lt-time" data-lt="time"></b><span data-lt="when"></span>`)}
    <div class="lt-stats"><div><b data-lt="sold"></b><span>tickets sold</span></div><div><b data-lt="players"></b><span>players in</span></div><div><b data-lt="chance"></b><span>your chance</span></div></div>
    <div class="lt-past"></div></div>`));

  const input = $('#lt-n', controls), buyBtn = $('#lt-buy', controls);
  let busy = false;
  const most = () => Math.floor(state.user.balance / data.price);
  const count = () => Math.max(1, Math.floor(Number(input.value) || 1));
  function draw() {
    const n = count(), can = most();
    buyBtn.disabled = busy || n > can;
    buyBtn.textContent = can < 1 ? `You need ${fmt(data.price)} ${cur}` : n > can ? `You can afford ${fmt(can)}` : `Buy ${plural(n, 'ticket')} · ${fmt(n * data.price)} ${cur}`;
    const w = data.wins, last = w[0];
    $('.lt-past', stage).innerHTML = `<h3>Past winners</h3>${last && data.lastMine && data.lastMine.round === last.round && data.lastMine.count && last.username !== state.user.username
      ? `<p class="muted">Your ${plural(data.lastMine.count, 'ticket')} in draw #${last.round} didn't win.</p>` : ''}
      ${w.length ? w.map((x) => `<div class="lt-row"><span>${esc(x.avatar)} <a href="#/u/${encodeURIComponent(x.username)}">${esc(x.username)}</a></span><b class="gold">${fmt(x.amount)} ${esc(cur)}</b>
        <span class="muted">${fmt(x.count)} of ${plural(x.sold, 'ticket')} · ${ui.timeAgo(x.t)}</span></div>`).join('') : '<p class="muted">No winners yet.</p>'}`;
  }
  input.addEventListener('input', draw);
  input.addEventListener('change', () => { input.value = count(); draw(); });
  controls.addEventListener('click', (e) => {
    const a = e.target.dataset.add;
    if (!a) return;
    sound.click();
    // From the starting "1", +10 means 10 tickets, not 11.
    input.value = a === 'max' ? Math.max(1, most()) : Math.min(Math.max(1, most()), (count() === 1 ? 0 : count()) + Number(a));
    draw();
  });
  buyBtn.addEventListener('click', async () => {
    if (busy) return;
    const n = count(), cost = n * data.price, bal = state.user.balance;
    // A big share of the balance gets a second look first (all but one ticket lose).
    if (bal > 0 && cost >= bal * 0.5) {
      const share = Math.round((cost / bal) * 100);
      const others = Math.max(0, data.sold - data.mine);
      const chance = others
        ? `Right now that would be about ${(((data.mine + n) / (data.sold + n)) * 100).toFixed(2)}% of all tickets, and it drops with every ticket other players buy before the draw.`
        : 'Nobody else has a ticket yet, so for now yours would be the only ones, but your chance drops with every ticket other players buy before the draw.';
      const ok = await ui.modal({
        icon: '🎟️', title: `Spend ${share}% of your balance?`,
        body: `<p>${plural(n, 'ticket')} cost <b class="gold">${fmt(cost)} ${esc(cur)}</b>, which leaves you <b>${fmt(bal - cost)} ${esc(cur)}</b>.</p>
          <p class="muted" style="font-size:.88rem">Tickets can't be refunded, and every ticket but one loses. ${chance}</p>`,
        buttons: [{ label: 'Cancel', value: null }, { label: `Buy ${plural(n, 'ticket')}`, cls: 'btn-primary', value: 'yes' }],
      });
      if (ok !== 'yes') return;
    }
    busy = true;
    draw();
    try {
      const r = await api.post('/api/lottery/buy', { count: n });
      state.user = r.user;
      setBalance(r.user.balance);
      trackRound({ bet: r.cost, payout: 0 });
      sound.coin();
      fx.replay($('.lt-ticket', stage), 'lt-stamp', 500);
      ui.toast(`Bought <b>${plural(r.bought, 'ticket')}</b> for ${fmt(r.cost)} ${esc(cur)}.`, { icon: '🎟️', type: 'success' });
      input.value = 1;
      set(r.lottery);
    } catch (e) { ui.toastError(e); }
    busy = false;
    draw();
  });
  watchers.add(draw);
  draw();
  paint();
  return () => watchers.delete(draw);
}

// Runs app-wide: announces each draw, and tells a winner who was away.
export function watchLottery({ state, setBalance, trackRound }) {
  const check = async () => {
    if (!state.user) return;
    try {
      const { notice, balance } = await loadLottery();
      if (!notice) return;
      setBalance(balance);
      trackRound({ bet: 0, payout: notice.amount });
      note({ ic: 'trophy', text: `You won the Velvet Lottery: **+${fmt(notice.amount)} ${state.config.currencyShort}**`, href: '#/lottery' });
      sound.bigWin();
      ui.confetti(260);
      ui.modal({
        icon: '🎟️', title: 'You won the lottery!',
        body: `<p class="jp-won">+${fmt(notice.amount)} ${esc(state.config.currencyShort)}</p><p class="muted">Your ticket was drawn. The prize is already in your balance.</p>`,
        buttons: [{ label: 'Nice!', cls: 'btn-primary' }],
      });
    } catch { /* next event tries again */ }
  };
  live.on('hello', check);
  live.on('lotterydraw', (msg) => {
    const mine = data?.mine || 0;
    const w = msg.win;
    check();
    if (!state.user || !w || w.username === state.user.username) return;
    ui.toast(`<b>${esc(w.username)}</b> won the <b class="gold">${fmt(w.amount)} ${esc(state.config.currencyShort)}</b> lottery!${mine ? `<br><span class="muted">Your ${plural(mine, 'ticket')} didn't win this time.</span>` : ''}`, { icon: '🎟️', type: 'gold', ms: 8000 });
    if (mine) note({ ic: 'flag', text: `Lottery draw: **${w.username}** won ${fmt(w.amount)} ${state.config.currencyShort}. Your ${plural(mine, 'ticket')} didn't win.`, href: '#/lottery' });
  });
}
