'use strict';

const DEFS = [
  { id: 'first_win', icon: '🍀', name: "Beginner's Luck", desc: 'Win your first round.', reward: 250 },
  { id: 'high_roller', icon: '💼', name: 'High Roller', desc: 'Place a single bet of 5,000 or more.', reward: 500 },
  { id: 'big_multi', icon: '🚀', name: 'Ten Bagger', desc: 'Win 10x or more on a single round.', reward: 1000 },
  { id: 'whale', icon: '🐋', name: 'Whale', desc: 'Reach a balance of 50,000.', reward: 2000 },
  { id: 'explorer', icon: '🧭', name: 'Explorer', desc: 'Play 10 different games.', reward: 1500 },
  { id: 'marathon', icon: '🏃', name: 'Marathon', desc: 'Play 100 rounds.', reward: 1000 },
  { id: 'streak7', icon: '📅', name: 'Regular', desc: 'Claim the daily reward 7 days in a row.', reward: 2000 },
  { id: 'natural', icon: '🂡', name: 'Natural', desc: 'Get a blackjack.', reward: 300 },
  { id: 'royal', icon: '👑', name: 'Royalty', desc: 'Hit a royal flush in Poker.', reward: 5000 },
  { id: 'minesweeper', icon: '💎', name: 'Minesweeper', desc: 'Cash out after revealing 10+ gems in Mines.', reward: 1000 },
  { id: 'moon', icon: '🌕', name: 'To The Moon', desc: 'Cash out at 10x or more in Crash.', reward: 1000 },
  { id: 'sniper', icon: '🎯', name: 'Sniper', desc: 'Hit a straight-up number in Roulette.', reward: 500 },
  { id: 'jackpot', icon: '7️⃣', name: 'Jackpot', desc: 'Line up three 7s in Slots.', reward: 2500 },
  { id: 'plinko_edge', icon: '🔻', name: 'Edge Lord', desc: 'Land a Plinko ball in an edge slot.', reward: 1000 },
  { id: 'coin_streak', icon: '🪙', name: 'Hot Hand', desc: 'Win 5 coin flips in a row.', reward: 750 },
  { id: 'live_player', icon: '📡', name: 'Going Live', desc: 'Play a round of a live multiplayer game.', reward: 300 },
  { id: 'duelist', icon: '⚔️', name: 'Duelist', desc: 'Win 5 Coin Flip Duels.', reward: 1000 },
  { id: 'level_10', icon: '⭐', name: 'Rising Star', desc: 'Reach tier 10 on a Season Pass.', reward: 2000 },
  { id: 'tier_25', icon: '❄️', name: 'Halfway Up', desc: 'Reach tier 25 on a Season Pass.', reward: 2500 },
  { id: 'tier_50', icon: '🏔️', name: 'Summit', desc: 'Reach tier 50 on a Season Pass.', reward: 5000 },
  { id: 'veteran', icon: '🎖️', name: 'Veteran', desc: 'Play in two different seasons.', reward: 1000 },
  { id: 'tasker', icon: '✅', name: 'Taskmaster', desc: 'Claim 10 daily or weekly tasks.', reward: 1000 },
  { id: 'social', icon: '🤝', name: 'Social Butterfly', desc: 'Make your first friend.', reward: 500 },
  { id: 'stylish', icon: '🛍️', name: 'Stylish', desc: 'Own 3 items from the shop.', reward: 1000 },
  { id: 'generous', icon: '🎁', name: 'Generous', desc: 'Send VB to another player.', reward: 250 },
  { id: 'card_shark', icon: '♠️', name: 'Card Shark', desc: 'Win a pot against other players in the Poker Room.', reward: 1000 },
  { id: 'photo_finish', icon: '🏇', name: 'Photo Finish', desc: 'Win a bet on a horse race.', reward: 500 },
  { id: 'pundit', icon: '⚽', name: 'Pundit', desc: 'Win a sports bet.', reward: 500 },
];
const BY_ID = Object.fromEntries(DEFS.map((d) => [d.id, d]));

// ev: { game, bet, payout, mult, natural, royal, minesGems, crashMult, straightHit, jackpot, plinkoEdge, coinStreak }
function check(user, ev = {}) {
  const unlocked = [];
  const grant = (id) => {
    if (user.achievements[id]) return;
    const d = BY_ID[id];
    user.achievements[id] = Date.now();
    user.balance += d.reward;
    unlocked.push(d);
  };

  if (ev.payout > ev.bet) grant('first_win');
  if (ev.bet >= 5000) grant('high_roller');
  if (ev.mult >= 10) grant('big_multi');
  if (Object.keys(user.stats.perGame).length >= 10) grant('explorer');
  if (user.stats.rounds >= 100) grant('marathon');
  if (user.daily.streak >= 7) grant('streak7');
  if (ev.natural) grant('natural');
  if (ev.royal) grant('royal');
  if (ev.minesGems >= 10) grant('minesweeper');
  if (ev.crashMult >= 10) grant('moon');
  if (ev.straightHit) grant('sniper');
  if (ev.jackpot) grant('jackpot');
  if (ev.plinkoEdge) grant('plinko_edge');
  if (ev.coinStreak >= 5) grant('coin_streak');
  if ((user.stats.liveRounds || 0) >= 1) grant('live_player');
  if ((user.stats.duelWins || 0) >= 5) grant('duelist');
  if ((user.level || 1) >= 10) grant('level_10');
  if ((user.level || 1) >= 25) grant('tier_25');
  if ((user.level || 1) >= 50) grant('tier_50');
  if (user.stats.rounds > 0 && (user.past || []).some((p) => p.rounds > 0)) grant('veteran');
  if ((user.stats.tasksDone || 0) >= 10) grant('tasker');
  if ((user.friends || []).length >= 1) grant('social');
  if (((user.cosmetics && user.cosmetics.owned) || []).length >= 3) grant('stylish');
  if ((user.stats.giftsSent || 0) > 0) grant('generous');
  if (ev.game === 'pokerroom' && ev.payout > ev.bet) grant('card_shark');
  if (ev.game === 'horses' && ev.payout > ev.bet) grant('photo_finish');
  if (ev.game === 'sports' && ev.payout > ev.bet) grant('pundit');
  // Checked last so achievement rewards count toward it.
  if (user.balance >= 50000) grant('whale');

  return unlocked;
}

module.exports = { DEFS, check };
