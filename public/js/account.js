// Account menu: the avatar in the top bar. Your look, balance and tier, links to every part of
// your profile, sound and animation switches, how long you've been playing, and log out.
import { sound } from './sound.js';
import * as fx from './fx.js';
import * as ui from './ui.js';
import { $, esc, fmt, fmtSigned } from './ui.js';
import { icon } from './art.js';

let app = null; // { state, toggleSound, setMotionOn, logout, sessionInfo, openPalette, titleName }

const keyHint = () => (/Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent) ? '⌘K' : 'Ctrl K');

function draw(el) {
  const u = app.state.user, cur = app.state.config.currencyShort;
  const vip = u.vip && u.vip.tier;
  const s = app.sessionInfo();
  const me = { username: u.username, avatar: u.avatar, frame: u.cosmetics?.frame, color: u.cosmetics?.color, title: app.titleName(u.cosmetics?.title) };
  const link = (href, ic, text, sub = '') => `<a class="am-link" href="${href}">${icon(ic)}<span>${text}</span>${sub ? `<small>${sub}</small>` : ''}</a>`;
  el.innerHTML = `<div class="am-head">
      <span class="wav huge ${ui.frameClass(me.frame)}">${esc(u.avatar)}</span>
      <div class="am-id">${ui.who(me, { avatar: false, link: false, title: true })}
        <div class="am-sub">Tier ${u.level}${vip ? ` · ${vip.icon} VIP ${esc(vip.name)}` : ''} · ${ui.glyph('🔥')} ${u.daily.streak}-day streak</div>
        <div class="am-bal"><img src="/vb.svg" alt=""><b data-live-balance>${fmt(u.balance)}</b><span>${esc(cur)}</span></div></div></div>
    <nav class="am-links" aria-label="Your account">
      ${link('#/profile/stats', 'chart', 'Profile')}
      ${link('#/profile/achievements', 'medal', 'Achievements')}
      ${link('#/profile/history', 'clock', 'History')}
      ${link('#/shop', 'shop', 'Customize your look')}
      ${link('#/profile/settings', 'sliders', 'Settings')}
      ${link('#/help', 'info', 'Help center')}
      ${u.isAdmin ? link('#/admin', 'shield', 'Admin panel') : ''}
    </nav>
    <div class="am-prefs">
      <div class="am-pref"><span>${icon(sound.enabled ? 'sound' : 'mute')}Sound</span><button type="button" class="switch" role="switch" aria-checked="${sound.enabled}" aria-label="Sound" data-am="sound"><i></i></button></div>
      <label class="am-vol" ${sound.enabled ? '' : 'hidden'}><span class="sr-only">Volume</span><input type="range" min="0" max="100" step="5" value="${Math.round(sound.volume * 100)}" aria-label="Sound volume"><b>${Math.round(sound.volume * 100)}%</b></label>
      <div class="am-pref"><span>${icon('motion')}Animations</span><button type="button" class="switch" role="switch" aria-checked="${!fx.reduced()}" aria-label="Animations" data-am="motion"><i></i></button></div>
    </div>
    <div class="am-session">${icon('clock')}<span>Playing for <b>${s.minutes} min</b> · this session <b class="${s.net > 0 ? 'win' : s.net < 0 ? 'loss' : ''}">${fmtSigned(s.net)} ${esc(cur)}</b></span></div>
    <div class="am-foot"><button type="button" class="btn btn-sm" data-am="search">${icon('search')}Search<kbd>${keyHint()}</kbd></button>
      <button type="button" class="btn btn-sm btn-ghost" data-am="logout">${icon('logout')}Log out</button></div>`;
}

export function initAccount(ctx) {
  app = ctx;
  const btn = $('#nav-avatar');
  btn.addEventListener('click', (e) => {
    e.preventDefault();
    if (!app.state.user) return;
    sound.click();
    ui.popover(btn, (el) => {
      draw(el);
      el.addEventListener('click', async (ev) => {
        const b = ev.target.closest('[data-am], a.am-link');
        if (!b) return;
        const what = b.dataset.am;
        if (what === 'sound') {
          const on = app.toggleSound();
          b.setAttribute('aria-checked', on);
          $('.am-vol', el).hidden = !on;
          b.previousElementSibling.innerHTML = `${icon(on ? 'sound' : 'mute')}Sound`;
          return;
        }
        if (what === 'motion') { const on = fx.reduced(); app.setMotionOn(on); b.setAttribute('aria-checked', on); return; }
        ui.closePopover();
        if (what === 'search') app.openPalette();
        if (what === 'logout') await app.logout();
      });
      const range = $('.am-vol input', el);
      range.addEventListener('input', () => { sound.setVolume(range.value / 100); $('.am-vol b', el).textContent = range.value + '%'; });
      range.addEventListener('change', () => sound.click());
    }, { cls: 'am-pop', label: 'Account menu' });
  });
}
