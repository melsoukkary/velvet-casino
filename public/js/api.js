// Small fetch wrapper. All POSTs send JSON + a custom header the server requires (CSRF defence).
// While a request takes a moment, a thin bar runs along the top of the page. Game moves and live
// table actions don't show it (they have their own animations), and neither do background
// checks made with { bg: true }.
let busy = 0;
let showTimer = 0;
function progress(on) {
  const bar = document.getElementById('progress');
  if (!bar) return;
  if (on) {
    if (busy++ > 0) return;
    clearTimeout(showTimer);
    showTimer = setTimeout(() => {
      bar.classList.remove('done');
      bar.style.transition = 'none'; bar.style.transform = 'scaleX(0)';
      void bar.offsetWidth;
      bar.style.transition = ''; bar.style.transform = '';
      bar.classList.add('on');
    }, 160);
    return;
  }
  if (--busy > 0) return;
  busy = 0;
  clearTimeout(showTimer);
  if (!bar.classList.contains('on')) return;
  bar.classList.remove('on');
  bar.classList.add('done');
  setTimeout(() => bar.classList.remove('done'), 450);
}

async function request(method, url, body, { bg = false } = {}) {
  const shown = !bg && !/^\/api\/(game|live)\//.test(url);
  const opts = { method, credentials: 'same-origin', headers: {} };
  if (method !== 'GET') {
    opts.headers['Content-Type'] = 'application/json';
    opts.headers['X-Requested-With'] = 'velvet';
    opts.body = JSON.stringify(body || {});
  }
  if (shown) progress(true);
  try {
    let res;
    try {
      res = await fetch(url, opts);
    } catch {
      throw Object.assign(new Error('Network error: is the server running?'), { status: 0 });
    }
    let data = {};
    try { data = await res.json(); } catch { /* empty */ }
    if (!res.ok) {
      // A banned account: let the app show the "banned" screen wherever this happened.
      if (data.banned) window.dispatchEvent(new CustomEvent('vc:banned', { detail: data.banned }));
      throw Object.assign(new Error(data.error || `Request failed (${res.status})`), { status: res.status, data });
    }
    return data;
  } finally {
    if (shown) progress(false);
  }
}

export const api = {
  get: (url, opts) => request('GET', url, undefined, opts),
  post: (url, body, opts) => request('POST', url, body, opts),
};
