'use strict';

// ----------------------------------------------------------------------------
// Cosmetics shop: spend fictional VB on avatar frames, name colors, rare avatars
// and titles. Purely visual, no effect on any game. Nothing here costs real money.
// Items marked `pass` can't be bought: they're Season Pass rewards. Items marked
// `hall` were given to the top players when a season ended.
// ----------------------------------------------------------------------------

const ITEMS = [
  // Avatar frames
  { id: 'frame_bronze', slot: 'frame', name: 'Bronze Ring', price: 5000, desc: 'A warm bronze border.' },
  { id: 'frame_silver', slot: 'frame', name: 'Silver Ring', price: 15000, desc: 'Polished silver.' },
  { id: 'frame_gold', slot: 'frame', name: 'Gold Ring', price: 40000, desc: 'Solid gold with a soft glow.' },
  { id: 'frame_neon', slot: 'frame', name: 'Neon Pulse', price: 75000, minLevel: 5, desc: 'A glowing purple pulse.' },
  { id: 'frame_fire', slot: 'frame', name: 'Inferno', price: 150000, minLevel: 10, desc: 'Flickering flames.' },
  { id: 'frame_prism', slot: 'frame', name: 'Prism', price: 300000, minLevel: 15, desc: 'A spinning rainbow ring.' },
  { id: 'frame_icicle', slot: 'frame', name: 'Icicle', pass: 2, desc: 'Sharp blue ice.' },
  { id: 'frame_snowdrift', slot: 'frame', name: 'Snowdrift', pass: 2, desc: 'Soft fresh snow.' },
  { id: 'frame_aurora', slot: 'frame', name: 'Aurora', pass: 2, desc: 'Northern lights drifting around you.' },
  { id: 'frame_crystal', slot: 'frame', name: 'Crystal', pass: 2, desc: 'Glittering ice crystal.' },
  { id: 'frame_frostcrown', slot: 'frame', name: 'Frost Crown', pass: 2, desc: 'Legendary. Gold and ice, always shining.' },
  // Name colors
  { id: 'name_mint', slot: 'color', name: 'Mint', price: 3000, desc: 'Fresh green name.' },
  { id: 'name_sky', slot: 'color', name: 'Sky', price: 3000, desc: 'Cool blue name.' },
  { id: 'name_rose', slot: 'color', name: 'Rose', price: 3000, desc: 'Pink name.' },
  { id: 'name_gold', slot: 'color', name: 'Gold Leaf', price: 20000, desc: 'Shiny gold name.' },
  { id: 'name_ice', slot: 'color', name: 'Frost', price: 35000, minLevel: 5, desc: 'Icy gradient name.' },
  { id: 'name_rainbow', slot: 'color', name: 'Rainbow', price: 100000, minLevel: 10, desc: 'Animated rainbow name.' },
  { id: 'name_candy', slot: 'color', name: 'Candy Cane', pass: 2, desc: 'Red and white stripes.' },
  { id: 'name_glacier', slot: 'color', name: 'Glacier', pass: 2, desc: 'Deep glacier blue.' },
  { id: 'name_aurora', slot: 'color', name: 'Aurora', pass: 2, desc: 'Shifting northern lights.' },
  { id: 'name_frostgold', slot: 'color', name: 'Frost Gold', pass: 2, desc: 'Legendary. Gold with an icy shine.' },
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
  { id: 'av_snowman', slot: 'avatar', value: '⛄', name: 'Snowman', pass: 2 },
  { id: 'av_snowflake', slot: 'avatar', value: '❄️', name: 'Snowflake', pass: 2 },
  { id: 'av_reindeer', slot: 'avatar', value: '🦌', name: 'Reindeer', pass: 2 },
  { id: 'av_icecube', slot: 'avatar', value: '🧊', name: 'Ice Cube', pass: 2 },
  { id: 'av_shredder', slot: 'avatar', value: '🏂', name: 'Shredder', pass: 2 },
  { id: 'av_brrr', slot: 'avatar', value: '🥶', name: 'Brrr', pass: 2 },
  // Titles: shown with your name on your profile and the leaderboard.
  { id: 'title_lucky', slot: 'title', name: 'Lucky Charm', price: 10000, desc: 'For anyone who feels lucky.' },
  { id: 'title_nightowl', slot: 'title', name: 'Night Owl', price: 25000, minLevel: 5, desc: 'Still playing after midnight.' },
  { id: 'title_bigshot', slot: 'title', name: 'Big Shot', price: 100000, minLevel: 15, desc: 'Everyone knows your name.' },
  { id: 'title_royalty', slot: 'title', name: 'Velvet Royalty', price: 500000, minLevel: 30, desc: 'The rarest title you can buy.' },
  { id: 'title_snowbound', slot: 'title', name: 'Snowbound', pass: 2 },
  { id: 'title_icebreaker', slot: 'title', name: 'Ice Breaker', pass: 2 },
  { id: 'title_frostbite', slot: 'title', name: 'Frostbite', pass: 2 },
  { id: 'title_blizzard', slot: 'title', name: 'Blizzard', pass: 2 },
  { id: 'title_avalanche', slot: 'title', name: 'Avalanche', pass: 2 },
  { id: 'title_frostroyal', slot: 'title', name: 'Frost Royal', pass: 2 },
  { id: 'title_legend', slot: 'title', name: 'Frostfall Legend', pass: 2 },
  { id: 'title_s1_champ', slot: 'title', name: 'Season 1 Champion', hall: 1, desc: 'Finished Season 1 in first place.' },
  { id: 'title_s1_second', slot: 'title', name: 'Season 1 Runner-up', hall: 1, desc: 'Finished Season 1 in second place.' },
  { id: 'title_s1_third', slot: 'title', name: 'Season 1 Third Place', hall: 1, desc: 'Finished Season 1 in third place.' },
  { id: 'title_s1_top10', slot: 'title', name: 'Season 1 Top 10', hall: 1, desc: 'Finished Season 1 in the top ten.' },
  { id: 'title_s1_vet', slot: 'title', name: 'Season 1 Veteran', hall: 1, desc: 'Played in Season 1.' },
];
const BY_ID = Object.fromEntries(ITEMS.map((i) => [i.id, i]));
const SLOTS = new Set(['frame', 'color', 'title']);

function err(msg, status = 400) { return Object.assign(new Error(msg), { status, expose: true }); }

function ensure(u) {
  if (!u.cosmetics || typeof u.cosmetics !== 'object') u.cosmetics = {};
  const c = u.cosmetics;
  if (!Array.isArray(c.owned)) c.owned = [];
  for (const s of SLOTS) if (c[s] === undefined) c[s] = null;
  return c;
}

// What other players see. The title is sent as its text.
const look = (u) => {
  const c = u.cosmetics || {};
  return { frame: c.frame || null, color: c.color || null, title: (c.title && BY_ID[c.title] && BY_ID[c.title].name) || null };
};

// Avatars this player may pick (owned rare ones).
const ownedAvatars = (u) => ensure(u).owned.map((id) => BY_ID[id]).filter((i) => i && i.slot === 'avatar').map((i) => i.value);

function view(u) {
  const c = ensure(u);
  return { owned: c.owned, frame: c.frame, color: c.color, title: c.title, avatar: u.avatar, balance: u.balance, level: u.level || 1 };
}

function buy(u, id) {
  const c = ensure(u);
  const item = BY_ID[id];
  if (!item) throw err('That item does not exist.');
  if (c.owned.includes(id)) throw err('You already own that.');
  if (item.pass) throw err('That one is a Season Pass reward. Earn it on the Pass page.');
  if (item.hall) throw err('That title was given to the top players of a past season.');
  if (item.minLevel && (u.level || 1) < item.minLevel) throw err(`Reach tier ${item.minLevel} on the Season Pass to unlock this.`);
  if (u.balance < item.price) throw err(`You need ${item.price.toLocaleString()} to buy this.`);
  u.balance -= item.price;
  c.owned.push(id);
  // Put it on straight away.
  if (item.slot === 'avatar') u.avatar = item.value; else c[item.slot] = id;
  return item;
}

// A reward from the Season Pass or the Hall of Fame: owned for free, not put on.
function grant(u, id) {
  const c = ensure(u);
  if (BY_ID[id] && !c.owned.includes(id)) c.owned.push(id);
}

function equip(u, slot, id) {
  const c = ensure(u);
  if (!SLOTS.has(slot)) throw err('Invalid slot.');
  if (id === null || id === '' || id === undefined) { c[slot] = null; return; }
  const item = BY_ID[id];
  if (!item || item.slot !== slot) throw err('Invalid item.');
  if (!c.owned.includes(id)) throw err("You don't own that yet.");
  c[slot] = id;
}

module.exports = { ITEMS, ensure, look, ownedAvatars, view, buy, grant, equip };
