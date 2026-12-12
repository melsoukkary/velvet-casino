// Small fetch wrapper. All POSTs send JSON + a custom header the server requires (CSRF defence).
async function request(method, url, body) {
  const opts = { method, credentials: 'same-origin', headers: {} };
  if (method !== 'GET') {
    opts.headers['Content-Type'] = 'application/json';
    opts.headers['X-Requested-With'] = 'velvet';
    opts.body = JSON.stringify(body || {});
  }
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
}

export const api = {
  get: (url) => request('GET', url),
  post: (url, body) => request('POST', url, body),
};
