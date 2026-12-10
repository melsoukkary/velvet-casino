// Quick emoji reactions for live games: a button bar plus floating bubbles everyone at the table sees.
import { html, esc, frameClass } from './ui.js';
import { live } from './live.js';

export function attachEmotes(controls, stage, ctx, game) {
  const list = ctx.config.emotes || [];
  if (!list.length) return () => {};
  const bar = html(`<div class="emote-bar"><span class="muted">React</span>${list.map((e, i) => `<button data-i="${i}" title="Send ${esc(e)}">${esc(e)}</button>`).join('')}</div>`);
  controls.append(bar);
  const layer = html('<div class="emote-layer" aria-hidden="true"></div>');
  stage.append(layer);

  let cooling = false;
  bar.addEventListener('click', async (e) => {
    const b = e.target.closest('button');
    if (!b || cooling) return;
    cooling = true;
    bar.classList.add('cooling');
    try { await ctx.live('emote', 'send', { game, i: Number(b.dataset.i) }); } catch { /* toast shown */ }
    setTimeout(() => { cooling = false; bar.classList.remove('cooling'); }, 1500);
  });

  const off = live.on('emote', (msg) => {
    if (msg.game !== game || !layer.isConnected) return;
    const mine = msg.from.username === ctx.me().username;
    const el = html(`<div class="emote-pop ${mine ? 'mine' : ''}" style="left:${8 + Math.random() * 78}%">
      <span class="e">${esc(msg.e)}</span><span class="n"><span class="${frameClass(msg.from.frame)} wav">${esc(msg.from.avatar)}</span> ${esc(msg.from.username)}</span></div>`);
    layer.append(el);
    setTimeout(() => el.remove(), 2600);
    while (layer.children.length > 12) layer.firstElementChild.remove();
  });
  return () => off();
}
