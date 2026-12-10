'use strict';

// ----------------------------------------------------------------------------
// Cosmetics shop: spend fictional VB on avatar frames, name colors and rare
// avatars. Purely visual, no effect on any game. Nothing here costs real money.
// ----------------------------------------------------------------------------

const ITEMS = [
  // Avatar frames
  { id: 'frame_bronze', slot: 'frame', name: 'Bronze Ring', price: 5000, desc: 'A warm bronze border.' },
  { id: 'frame_silver', slot: 'frame', name: 'Silver Ring', price: 15000, desc: 'Polished silver.' },
  { id: 'frame_gold', slot: 'frame', name: 'Gold Ring', price: 40000, desc: 'Solid gold with a soft glow.' },
  { id: 'frame_neon', slot: 'frame', name: 'Neon Pulse', price: 75000, minLevel: 5, desc: 'A glowing purple pulse.' },
  { id: 'frame_fire', slot: 'frame', name: 'Inferno', price: 150000, minLevel: 10, desc: 'Flickering flames.' },
  { id: 'frame_prism', slot: 'frame', name: 'Prism', price: 300000, minLevel: 15, desc: 'A spinning rainbow ring.' },
  // Name colors
  { id: 'name_mint', slot: 'color', name: 'Mint', price: 3000, desc: 'Fresh green name.' },
  { id: 'name_sky', slot: 'color', name: 'Sky', price: 3000, desc: 'Cool blue name.' },
  { id: 'name_rose', slot: 'color', name: 'Rose', price: 3000, desc: 'Pink name.' },
  { id: 'name_gold', slot: 'color', name: 'Gold Leaf', price: 20000, desc: 'Shiny gold name.' },
  { id: 'name_ice', slot: 'color', name: 'Frost', price: 35000, minLevel: 5, desc: 'Icy gradient name.' },
  { id: 'name_rainbow', slot: 'color', name: 'Rainbow', price: 100000, minLevel: 10, desc: 'Animated rainbow name.' },
  // Rare avatars
  { id: 'av_penguin', slot: 'avatar', value: '🐧', name: 'Penguin', price: 4000 },
  { id: 'av_flamingo', slot: 'avatar', value: '🦩', name: 'Flamingo', price: 4000 },
  { id: 'av_shark', slot: 'avatar', value: '🦈', name: 'Shark', price: 8000 },
  { id: 'av_trex', slot: 'avatar', value: '🦖', name: 'T-Rex', price: 8000 },
  { id: 'av_alien', slot: 'avatar', value: '👽', name: 'Alien', price: 12000 },
  { id: 'av_cowboy', slot: 'avatar', value: '🤠', name: 'Cowboy', price: 12000 },
  { id: 'av_eagle', slot: 'avatar', value: '🦅', name: 'Eagle', price: 20000 },
  { id: 'av_wizard', slot: 'avatar', value: '🧙', name: 'Wizard', price: 30000, minLevel: 5 },
  { id: 'av_dragon', slot: 'avatar', value: '🐉', name: 'Dragon', price: 60000, minLevel: 8 },
  { id: 'av_crown', slot: 'avatar', value: '👑', name: 'Royal', price: 120000, minLevel: 12 },
];
const BY_ID = Object.fromEntries(ITEMS.map((i) => [i.id, i]));

function err(msg, status = 400) { return Object.assign(new Error(msg), { status, expose: true }); }

function ensure(u) {
  if (!u.cosmetics || typeof u.cosmetics !== 'object') u.cosmetics = {};
  const c = u.cosmetics;
  if (!Array.isArray(c.owned)) c.owned = [];
  if (c.frame === undefined) c.frame = null;
  if (c.color === undefined) c.color = null;
  return c;
}

// What other players see.
const look = (u) => { const c = u.cosmetics || {}; return { frame: c.frame || null, color: c.color || null }; };

// Avatars this player may pick (owned rare ones).
const ownedAvatars = (u) => ensure(u).owned.map((id) => BY_ID[id]).filter((i) => i && i.slot === 'avatar').map((i) => i.value);

function view(u) {
  const c = ensure(u);
  return { owned: c.owned, frame: c.frame, color: c.color, avatar: u.avatar, balance: u.balance, level: u.level || 1 };
}

function buy(u, id) {
  const c = ensure(u);
  const item = BY_ID[id];
  if (!item) throw err('That item does not exist.');
  if (c.owned.includes(id)) throw err('You already own that.');
  if (item.minLevel && (u.level || 1) < item.minLevel) throw err(`Reach level ${item.minLevel} to unlock this.`);
  if (u.balance < item.price) throw err(`You need ${item.price.toLocaleString()} to buy this.`);
  u.balance -= item.price;
  c.owned.push(id);
  // Put it on straight away.
  if (item.slot === 'avatar') u.avatar = item.value; else c[item.slot] = id;
  return item;
}

function equip(u, slot, id) {
  const c = ensure(u);
  if (slot !== 'frame' && slot !== 'color') throw err('Invalid slot.');
  if (id === null || id === '' || id === undefined) { c[slot] = null; return; }
  const item = BY_ID[id];
  if (!item || item.slot !== slot) throw err('Invalid item.');
  if (!c.owned.includes(id)) throw err("You don't own that yet.");
  c[slot] = id;
}

module.exports = { ITEMS, ensure, look, ownedAvatars, view, buy, equip };
