// Shop page: spend fictional VB on avatar frames, name colors, rare avatars and titles.
// Season Pass items are shown too: they can't be bought, only earned on the pass.
import { api } from './api.js';
import { sound } from './sound.js';
import * as fx from './fx.js';
import * as ui from './ui.js';
import { esc, fmt, html } from './ui.js';
import { icon } from './art.js';

const SECTIONS = [
  ['frame', 'Avatar frames', 'A ring around your avatar everywhere you appear: leaderboards, live tables, duels and friends lists.', 'user'],
  ['color', 'Name colors', 'Make your name stand out.', 'star'],
  ['title', 'Titles', 'A title shown with your name on your profile and the leaderboard.', 'medal'],
  ['avatar', 'Rare avatars', 'Unlock avatars that aren\'t in the free set. Switch any time from Profile → Settings.', 'friends'],
];
const TABS = [['all', 'Everything', 'shop'], ...SECTIONS.map(([k, t, , ic]) => [k, t, ic])];

export async function renderShop(root, { state, setBalance, showUnlocked, onChange }) {
  const cur = state.config.currencyShort;
  const items = state.config.shop || [];
  const head = ui.pageHead({
    ic: 'shop', title: 'Shop', sub: `Cosmetics for your profile, bought with fictional ${esc(state.config.currencyName)}. Nothing here changes your odds.`,
    actions: `<div class="balance shop-bal" title="Your balance (fictional currency)"><span class="coin">${esc(cur)}</span><span class="amount" data-live-balance>${fmt(state.user.balance)}</span></div>`,
  });
  root.innerHTML = `${head}${ui.skeleton('cards', 8)}`;
  let s;
  try { s = (await api.get('/api/shop')).shop; } catch (e) {
    root.innerHTML = head;
    const box = html('<div class="panel"></div>');
    root.append(box);
    ui.errorState(box, e, () => { root.innerHTML = ''; renderShop(root, { state, setBalance, showUnlocked, onChange }); });
    return;
  }
  if (!root.isConnected) return;

  let tab = 'all', own = 'all';
  const el = html(`<div class="shop-page">
    ${head}
    <div class="panel shop-preview"><div id="preview"></div>
      <p class="muted shop-note">${icon('shield')}<span>Everything here is cosmetic and bought with fictional ${esc(state.config.currencyName)}: no real money, and it never changes your odds.</span></p></div>
    <div class="shop-bar">${ui.tabsHtml(TABS, tab, { label: 'Shop sections' })}
      <div class="seg shop-own" role="group" aria-label="Show">${[['all', 'All'], ['owned', 'Owned'], ['sale', 'For sale']].map(([k, t]) => `<button type="button" data-own="${k}" class="${k === own ? 'on' : ''}" aria-pressed="${k === own}">${t}</button>`).join('')}</div></div>
    <div id="sections"></div></div>`);
  root.replaceChildren(el);

  const nameOf = (id) => (id ? items.find((i) => i.id === id)?.name || null : null);
  function me(over = {}) { return { username: state.user.username, avatar: s.avatar, level: state.user.level, frame: s.frame, color: s.color, title: nameOf(s.title), ...over }; }
  const price = (n) => `<span class="price"><i class="coin-chip" aria-hidden="true"></i>${fmt(n)}<span class="sr-only"> ${esc(cur)}</span></span>`;
  const previewOf = (it) => (it.slot === 'avatar' ? me({ avatar: it.value }) : it.slot === 'title' ? me({ title: it.name }) : me({ [it.slot]: it.id }));
  const pvHtml = (it, big = false) => (it.slot === 'avatar'
    ? `<span class="wav ${big ? 'huge' : 'big'} ${ui.frameClass(s.frame)}">${esc(it.value)}</span>`
    : ui.who(previewOf(it), { link: false, title: it.slot === 'title', level: big }));

  // Hall of Fame titles only show for players who have them.
  const visible = (it) => !it.hall || s.owned.includes(it.id);
  const isEquipped = (it) => (it.slot === 'avatar' ? s.avatar === it.value : s[it.slot] === it.id);
  function card(it) {
    const owned = s.owned.includes(it.id);
    const earned = it.pass || it.hall; // not for sale
    const locked = !earned && it.minLevel && s.level < it.minLevel;
    const equipped = isEquipped(it);
    let action;
    if (equipped) action = it.slot === 'avatar' ? `<span class="win">${icon('check')} In use</span>` : `<button class="btn btn-sm" data-unequip="${it.slot}">Take off</button>`;
    else if (owned) action = `<button class="btn btn-sm btn-purple" data-equip="${it.id}">Use</button>`;
    else if (it.pass) action = `<a class="btn btn-sm btn-pass" href="#/pass">${ui.glyph('❄️')} Tier ${it.passTier || '?'}${it.passTrack === 'gold' ? ' · Gold' : ''}</a>`;
    else if (locked) action = `<button class="btn btn-sm" disabled title="Reach Season Pass tier ${it.minLevel} to unlock this">${icon('lock')} Tier ${it.minLevel}</button>`;
    else action = `<button class="btn btn-sm btn-primary" data-buy="${it.id}" ${s.balance < it.price ? `disabled title="You need ${fmt(it.price - s.balance)} more ${esc(cur)}"` : ''}>Buy</button>`;
    const tag = equipped ? `<span class="shop-tag on">${icon('check')}In use</span>` : owned ? '<span class="shop-tag">Owned</span>' : it.hall ? '<span class="shop-tag gold">Hall of Fame</span>' : it.pass ? '<span class="shop-tag pass">Season Pass</span>' : '';
    const priceHtml = owned ? '<span class="muted">Yours</span>' : it.pass ? '<span class="muted">Earn it on the pass</span>' : price(it.price);
    return `<div class="shop-card ${owned ? 'owned' : ''} ${equipped ? 'equipped' : ''} ${locked ? 'locked' : ''}">${tag}
      <div class="shop-pv">${pvHtml(it)}</div>
      <b>${esc(it.name)}</b>${it.desc ? `<small class="muted">${esc(it.desc)}</small>` : ''}
      <div class="shop-foot">${priceHtml}${action}</div></div>`;
  }

  function draw() {
    $('#preview').innerHTML = `<div class="shop-me"><span class="wav huge ${ui.frameClass(s.frame)}">${esc(s.avatar)}</span><div>${ui.who(me(), { avatar: false, link: false, level: true, title: true })}<br><small class="muted">This is how other players see you</small></div>
      <div class="shop-count"><b>${fmt(s.owned.length)}</b><span>owned</span></div></div>`;
    const keep = (it) => visible(it) && (own === 'all' || (own === 'owned' ? s.owned.includes(it.id) || isEquipped(it) : !s.owned.includes(it.id) && !it.pass && !it.hall));
    const secs = SECTIONS.filter(([slot]) => tab === 'all' || tab === slot).map(([slot, title, sub, ic]) => {
      const list = items.filter((i) => i.slot === slot && keep(i));
      if (!list.length) return '';
      return `<section class="shop-sec"><div class="section-title"><h2>${icon(ic)}${title}</h2><span class="muted">${list.length}</span></div><p class="muted" style="margin-top:-6px">${sub}</p>
        <div class="shop-grid" data-stagger>${list.map(card).join('')}</div></section>`;
    }).join('');
    $('#sections').innerHTML = secs || `<div class="panel">${ui.emptyState(own === 'owned'
      ? { ic: 'shop', title: 'Nothing here yet', text: 'Items you buy or earn on the Season Pass show up here.' }
      : { ic: 'check', title: 'You own all of these', text: 'Every item in this section is already yours.' })}</div>`;
    $$('[data-stagger] > *', $('#sections')).forEach((c, i) => c.style.setProperty('--i', Math.min(i, 12)));
  }
  function $(sel) { return el.querySelector(sel); }
  function $$(sel, r = el) { return [...r.querySelectorAll(sel)]; }
  draw();
  ui.wireTabs($('.ptabs'), (k) => { tab = k; draw(); });
  $$('[data-own]').forEach((b) => b.addEventListener('click', () => {
    own = b.dataset.own;
    $$('[data-own]').forEach((x) => { x.classList.toggle('on', x === b); x.setAttribute('aria-pressed', x === b); });
    sound.click();
    draw();
  }));

  el.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-buy],[data-equip],[data-unequip]');
    if (!b) return;
    const item = items.find((i) => i.id === (b.dataset.buy || b.dataset.equip));
    if (b.dataset.buy) {
      const after = s.balance - item.price;
      const ok = await ui.modal({
        icon: '🛍️', title: `Buy ${esc(item.name)}?`,
        body: `<div class="buy-pv">${pvHtml(item, true)}</div>
          <dl class="buy-sum"><div><dt>Price</dt><dd>${price(item.price)}</dd></div><div><dt>Your balance</dt><dd>${fmt(s.balance)}</dd></div><div class="after"><dt>After buying</dt><dd>${fmt(after)}</dd></div></dl>
          <p class="muted" style="font-size:.85rem;margin:10px 0 0">Paid with fictional ${esc(state.config.currencyName)}. You'll put it on right away${item.slot === 'avatar' ? '' : ' and can take it off any time'}.</p>`,
        buttons: [{ label: 'Cancel', value: null }, { label: `Buy for ${fmt(item.price)} ${esc(cur)}`, cls: 'btn-primary', value: 'yes' }],
      });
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
      if (!fx.reduced()) fx.replay($('#preview .shop-me'), 'flash-spot');
    } catch (ex) { ui.toastError(ex); b.disabled = false; }
  });
}
