const BASE = import.meta.env.VITE_API || '/api';

async function req(path, opts = {}) {
  let r;
  try {
    r = await fetch(BASE + path, {
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      cache: 'no-store',
      ...opts,
    });
  } catch {
    throw new Error('Could not connect to the server. Check your internet.');
  }
  const t = await r.text();
  let d;
  try { d = JSON.parse(t); } catch { d = { error: r.ok ? 'Unexpected response from the server' : 'Server error (' + r.status + ')' }; }
  if (r.status === 401 && !path.startsWith('/auth_login')) {
    window.dispatchEvent(new Event('panel:logout'));
  }
  if (!r.ok) throw new Error(d.error || 'Request failed');
  return d;
}
const arr = v => (Array.isArray(v) ? v : []);
const qs = o => {
  const s = new URLSearchParams(Object.entries(o).filter(([, v]) => v !== '' && v !== null && v !== undefined)).toString();
  return s ? '?' + s : '';
};

export const api = {
  login:  (u, p) => req('/auth_login.php', { method:'POST', body: JSON.stringify({ username:u, password:p }) }),
  logout: () => req('/auth_logout.php', { method:'POST' }),
  me:     () => req('/me.php'),
  dash:   (p = {}) => req('/dashboard.php' + qs(p)),
  masters:() => req('/masters.php').then(arr),
  parents: role => req('/masters.php' + qs({ parents: role })).then(arr),
  journey: id => req('/masters.php' + qs({ journey: id })),
  addMaster: b => req('/masters.php', { method:'POST', body: JSON.stringify(b) }),
  masterAct: (id,a) => req(`/masters.php?action=${a}&id=${id}`, { method:'POST' }),
  setPass: (id, p) => req(`/masters.php?action=setpass&id=${id}&p=${encodeURIComponent(p)}`, { method:'POST' }),
  users:  (p = {}) => req('/users.php' + qs(typeof p === 'string' ? { q: p } : p)).then(arr),
  addUsers: b => req('/users.php', { method:'POST', body: JSON.stringify(b) }),
  userAct: (id,a,extra='') => req(`/users.php?action=${a}&id=${id}${extra}`, { method:'POST' }),
  bulk:   (a, extra = '') => req(`/users.php?action=${a}${extra}`, { method:'POST' }),
  news:   () => req('/news.php'),
  saveNews: b => req('/news.php', { method:'POST', body: JSON.stringify(b) }),
  deleted:(q, by) => req(`/deleted.php?q=${encodeURIComponent(q||'')}&by=${encodeURIComponent(by||'')}`).then(arr),
  downline:() => req('/downline.php').then(arr),
  payments:() => req('/payments.php'),
  autoBlocks: view => req('/autoblocks.php' + qs({ view })),
  blockLog: (p = {}) => req('/autoblocks.php' + qs({ log: 1, ...p })),
  autoRelease: cause => req('/autoblocks.php' + qs(cause ? { action: 'release', cause } : { action: 'releaseall' }), { method:'POST' }),
  addPay: b => req('/payments.php', { method:'POST', body: JSON.stringify(b) }),
  paid:   q => req(`/paid.php?q=${encodeURIComponent(q||'')}`).then(arr),
  results: p => req(`/activities.php?from=${p.from}&to=${p.to}&q=${encodeURIComponent(p.q||'')}&status=${encodeURIComponent(p.status||'')}&gateway=${encodeURIComponent(p.gateway||'')}`).then(d => d),
  logs: (id, p = {}) => req('/logs.php' + qs({ ...(id ? { id } : {}), ...p })).then(arr),
};
