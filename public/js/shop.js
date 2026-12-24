// Shop page: spend fictional VB on avatar frames, name colors, rare avatars and titles.
// Season Pass items are shown too: they can't be bought, only earned on the pass.
import { api } from './api.js';
import { sound } from './sound.js';
import * as ui from './ui.js';
import { esc, fmt, html } from './ui.js';

const SECTIONS = [
  ['frame', '🖼️ Avatar frames', 'A ring around your avatar everywhere you appear: leaderboards, live tables, duels and friends lists.'],
  ['color', '🎨 Name colors', 'Make your name stand out.'],
  ['title', '🏷️ Titles', 'A title shown with your name on your profile and the leaderboard.'],
  ['avatar', '🐾 Rare avatars', 'Unlock avatars that aren\'t in the free set. Switch any time from Profile → Settings.'],
];

export async function renderShop(root, { state, setBalance, showUnlocked, onChange }) {
  const cur = state.config.currencyShort;
  const items = state.config.shop || [];
  root.innerHTML = '<div class="spinner"></div>';
  let s;
  try { s = (await api.get('/api/shop')).shop; } catch (e) { root.innerHTML = `<div class="panel"><p class="loss">${esc(e.message)}</p></div>`; return; }

  const el = html(`<div>
    <div class="section-title" style="margin-top:0"><h1>Shop</h1><span class="muted">Balance <b class="gold" id="sb"></b> ${esc(cur)}</span></div>
    <div class="panel shop-preview"><div id="preview"></div>
      <p class="muted" style="margin:6px 0 0;font-size:.85rem">Everything here is cosmetic and bought with fictional ${esc(state.config.currencyName)}. It never changes your odds.</p></div>
    <div id="sections"></div></div>`);
  root.innerHTML = '';
  root.append(el);

  const nameOf = (id) => (id ? items.find((i) => i.id === id)?.name || null : null);
  function me(over = {}) { return { username: state.user.username, avatar: s.avatar, level: state.user.level, frame: s.frame, color: s.color, title: nameOf(s.title), ...over }; }

  // Hall of Fame titles only show for players who have them.
  const visible = (it) => !it.hall || s.owned.includes(it.id);
  function card(it) {
    const owned = s.owned.includes(it.id);
    const earned = it.pass || it.hall; // not for sale
    const locked = !earned && it.minLevel && s.level < it.minLevel;
    const equipped = it.slot === 'avatar' ? s.avatar === it.value : s[it.slot] === it.id;
    const preview = it.slot === 'avatar' ? me({ avatar: it.value }) : it.slot === 'title' ? me({ title: it.name }) : me({ [it.slot]: it.id });
    let action;
    if (equipped) action = it.slot === 'avatar' ? '<span class="win">✔ In use</span>' : `<button class="btn btn-sm" data-unequip="${it.slot}">Take off</button>`;
    else if (owned) action = `<button class="btn btn-sm btn-purple" data-equip="${it.id}">Use</button>`;
    else if (it.pass) action = `<a class="btn btn-sm btn-pass" href="#/pass">${ui.glyph('❄️')} Tier ${it.passTier || '?'}${it.passTrack === 'gold' ? ' · Gold' : ''}</a>`;
    else if (locked) action = `<button class="btn btn-sm" disabled>🔒 Tier ${it.minLevel}</button>`;
    else action = `<button class="btn btn-sm btn-primary" data-buy="${it.id}" ${s.balance < it.price ? 'disabled' : ''}>Buy · ${fmt(it.price)}</button>`;
    const price = owned ? '<span class="muted">Owned</span>' : it.pass ? '<span class="muted">Season Pass</span>' : `<span class="gold">${fmt(it.price)} ${esc(cur)}</span>`;
    return `<div class="shop-card ${owned ? 'owned' : ''} ${equipped ? 'equipped' : ''} ${locked ? 'locked' : ''}">
      <div class="shop-pv">${it.slot === 'avatar' ? `<span class="wav big ${ui.frameClass(s.frame)}">${esc(it.value)}</span>` : ui.who(preview, { link: false, title: it.slot === 'title' })}</div>
      <b>${esc(it.name)}</b>${it.desc ? `<small class="muted">${esc(it.desc)}</small>` : ''}
      <div class="shop-foot">${price}${action}</div></div>`;
  }

  function draw() {
    $('#sb').textContent = fmt(s.balance);
    $('#preview').innerHTML = `<div class="shop-me"><span class="wav huge ${ui.frameClass(s.frame)}">${esc(s.avatar)}</span><div>${ui.who(me(), { avatar: false, link: false, level: true, title: true })}<br><small class="muted">This is how other players see you</small></div></div>`;
    $('#sections').innerHTML = SECTIONS.map(([slot, title, sub]) => `<div class="section-title"><h2>${title}</h2></div><p class="muted" style="margin-top:-6px">${sub}</p>
      <div class="shop-grid">${items.filter((i) => i.slot === slot && visible(i)).map(card).join('')}</div>`).join('');
  }
  function $(sel) { return el.querySelector(sel); }
  draw();

  el.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-buy],[data-equip],[data-unequip]');
    if (!b) return;
    const item = items.find((i) => i.id === (b.dataset.buy || b.dataset.equip));
    if (b.dataset.buy) {
      const ok = await ui.modal({ icon: '🛍️', title: `Buy ${esc(item.name)}?`, body: `<p>This costs <b class="gold">${fmt(item.price)} ${esc(cur)}</b> (fictional currency). You'll put it on right away.</p>`,
        buttons: [{ label: 'Cancel', value: null }, { label: `Buy · ${fmt(item.price)}`, cls: 'btn-primary', value: 'yes' }] });
      if (ok !== 'yes') return;
    }
    b.disabled = true;
    try {
      let res;
      if (b.dataset.buy) res = await api.post('/api/shop/buy', { id: item.id });
      else if (b.dataset.equip && item.slot === 'avatar') res = await api.post('/api/profile', { avatar: item.value }).then((r) => ({ user: r.user, shop: r.user.cosmetics }));
      else if (b.dataset.equip) res = await api.post('/api/shop/equip', { slot: item.slot, id: item.id });
      else res = await api.post('/api/shop/equip', { slot: b.dataset.unequip, id: null });
      state.user = res.user;
      s = res.shop;
      setBalance(res.user.balance);
      if (b.dataset.buy) { sound.coin(); ui.confetti(80); ui.toast(`<b>${esc(item.name)}</b> is yours!`, { icon: '🛍️', type: 'gold' }); }
      else sound.click();
      showUnlocked(res.unlocked);
      onChange();
      draw();
    } catch (ex) { ui.toastError(ex); b.disabled = false; }
  });
}
