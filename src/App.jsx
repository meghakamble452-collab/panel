import { useEffect, useState, useCallback, useMemo, useRef } from 'react';
import { createPortal } from 'react-dom';
import { api } from './lib/api';
import Icon from './components/Icon';
import { t, LANGS, setLang, getLang } from './i18n';
import './theme.css';

const NAV = [
  ['/', 'Dashboard', 'dash', ['developer', 'controller', 'master', 'admin', 'seller']],
  ['/add', 'Add New Member', 'add', ['developer', 'controller', 'master', 'admin']],
  ['/masters', 'Member List', 'crown', ['developer', 'controller', 'master', 'admin']],
  ['/users', 'All Users', 'users', ['developer', 'controller', 'master', 'admin', 'seller']],
  ['/deleted', 'Deleted Users', 'trash', ['developer', 'controller', 'master', 'admin']],
  ['/activity', 'Activity Log', 'activity', ['developer', 'controller', 'master', 'admin']],
  ['/auto-blocked', 'Auto Blocked', 'block', ['developer', 'controller', 'master', 'admin']],
  ['/payments', 'Payment History', 'rupee', ['developer', 'controller']],
  ['/paid', 'Paid History', 'badge', ['developer', 'controller', 'master']],
  // 5th field = who sees it in the sidebar. Others can still open it by link (#/booking-history) and see their own team's bookings.
  ['/booking-history', 'Booking History', 'ticket', ['developer', 'controller', 'master', 'admin', 'seller'], ['developer']],
  ['/news', 'News', 'megaphone', ['developer']],
];

/* ── Brand logo: the Express "E" on a black background (login, sidebar, favicon) ── */
const LOGO_SRC = import.meta.env.BASE_URL + 'express-logo-clear.png';
const logo = 'dark';
const BrandMark = ({ look }) => <div className={'mark xmark ' + look}><img src={LOGO_SRC} alt="Express" draggable="false" /></div>;

const ROLES = ['developer', 'controller', 'master', 'admin', 'seller'];
const ROLE_LABEL = { developer: 'Developer', controller: 'Controller', master: 'Master', admin: 'Admin', seller: 'Seller' };
const ROLE_PLURAL = { developer: 'Developers', controller: 'Controllers', master: 'Masters', admin: 'Admins', seller: 'Sellers' };
const BELOW = {
  developer: ['controller', 'master', 'admin', 'seller'],
  controller: ['master', 'admin', 'seller'],
  master: ['admin', 'seller'],
  admin: ['seller'],
  seller: [],
};
const parentRoleOf = r => ROLES[ROLES.indexOf(r) - 1];
const RL = r => t(ROLE_LABEL[r] ?? r ?? '');
const plural = r => t(ROLE_PLURAL[r] ?? r);
// Bulk buttons (Deactivate All / Activate All / Reset All) — hidden for now, set true to show again
const SHOW_BULK = false;
const BOSS = r => r === 'developer' || r === 'controller';      // custom days + all key actions
const CAN_MAKE_KEY = r => ['developer', 'controller', 'seller'].includes(r);
const money = n => '₹' + Number(n || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 });
const num = n => Number(n || 0).toLocaleString('en-IN');
const fmtRoute = s => (s ? String(s).replace(/_/g, ' - ') : '-');
const PORTAL_URL = () => location.origin + location.pathname;
const initials = s => (s || '?').slice(0, 2).toUpperCase();
const OLD_API = 'The server API is outdated. Please upload the new PHP files to the /api folder on the server.';

/* ───────────────────────── Dates ───────────────────────── */

const pad = n => String(n).padStart(2, '0');
const ymd = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const parseYmd = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
const addDays = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
const fmtDay = s => parseYmd(s).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
const dayKey = s => (s || '').slice(0, 10);
function dayLabel(k) {
  if (!k) return t('No date');
  if (k === ymd(new Date())) return t('Today');
  if (k === ymd(addDays(new Date(), -1))) return t('Yesterday');
  return fmtDay(k);
}
const fmtDT = s => {
  if (!s) return '-';
  const d = new Date(String(s).replace(' ', 'T'));
  if (isNaN(d)) return s;
  const k = String(s).slice(0, 10);
  const day = k === ymd(new Date()) ? t('Today') : k === ymd(addDays(new Date(), -1)) ? t('Yesterday') : d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: '2-digit' });
  return day + ', ' + d.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: true });
};

/* ───────────────────────── Shared UI ───────────────────────── */

const Dots = () => <span className="dots"><i /><i /><i /></span>;

const Spinner = ({ s = 56 }) => (
  <span className="spin" style={{ '--s': s + 'px' }}>
    {Array.from({ length: 12 }, (_, i) => <i key={i} style={{ '--i': i }} />)}
  </span>
);

function Loader({ text = 'Loading' }) {
  return (
    <div className="card loader">
      <Spinner />
      <span className="loader-t">{t(text)} <Dots /></span>
    </div>
  );
}

const Bar = ({ on }) => <div className={'bar' + (on ? ' on' : '')}><i /></div>;

function Badge({ tone = 'ok', children }) {
  return <span className={'badge ' + tone}>{children}</span>;
}

function IconBtn({ icon, tip, tone = '', onClick, disabled }) {
  const [pos, setPos] = useState(null);
  const show = e => { const r = e.currentTarget.getBoundingClientRect(); setPos({ x: r.left + r.width / 2, y: r.top }); };
  const hide = () => setPos(null);
  return (
    <>
      <button type="button" className={'ico ' + tone} onClick={e => { hide(); onClick?.(e); }} disabled={disabled} aria-label={tip}
        onMouseEnter={show} onMouseLeave={hide} onFocus={show} onBlur={hide}>
        <Icon n={icon} s={15} />
      </button>
      {tip && pos && createPortal(<span className="tip" style={{ left: pos.x, top: pos.y }}>{tip}</span>, document.body)}
    </>
  );
}

function SearchBox({ value, onChange, placeholder }) {
  return (
    <div className="field search">
      <Icon n="search" s={15} />
      <input className="inp" placeholder={placeholder} value={value} onChange={e => onChange(e.target.value)} />
      {value && <button type="button" className="clr" onClick={() => onChange('')} aria-label={t('Clear')}><Icon n="x" s={13} /></button>}
    </div>
  );
}

function Tabs({ value, onChange, items }) {
  return (
    <div className="tabs">
      {items.map(([k, l, c]) => (
        <button type="button" key={k} className={value === k ? 'on' : ''} onClick={() => onChange(k)}>
          {l}{c !== undefined && <span className="cnt">{c}</span>}
        </button>
      ))}
    </div>
  );
}

function Head({ icon, title, sub, tag, children }) {
  return (
    <div className="pagehead plain">
      <div className="ph-l">
        <div className="ph-ico"><Icon n={icon} s={19} /></div>
        <div className="ph-t">
          <h1>{title} {tag && <span className="tag">{tag}</span>}</h1>
          {sub && <p>{sub}</p>}
        </div>
      </div>
      {children && <div className="ph-r">{children}</div>}
    </div>
  );
}

function Empty({ cols, text = 'No records found' }) {
  return (
    <tr className="empty-row"><td colSpan={cols}>
      <div className="empty"><span className="empty-ico"><Icon n="inbox" s={26} w={1.6} /></span>{t(text)}</div>
    </td></tr>
  );
}

const ErrBox = ({ msg }) => msg ? <div className="err big"><Icon n="alert" s={15} /> {msg}</div> : null;

/* Pagination */
function usePaged(list, resetKey) {
  const [st, setSt] = useState({ k: resetKey, page: 1 });
  const [per, setPer] = useState(25);
  const pages = Math.max(1, Math.ceil(list.length / per));
  const page = Math.min(st.k === resetKey ? st.page : 1, pages);
  const setPage = n => setSt({ k: resetKey, page: n });
  return {
    rows: list.slice((page - 1) * per, page * per),
    pager: <Pager page={page} pages={pages} per={per} total={list.length} setPage={setPage} setPer={n => { setPer(n); setPage(1); }} />,
  };
}

function Pager({ page, pages, per, total, setPage, setPer }) {
  const nums = [];
  for (let i = 1; i <= pages; i++) {
    if (i === 1 || i === pages || Math.abs(i - page) <= 1) nums.push(i);
    else if (nums[nums.length - 1] !== '…') nums.push('…');
  }
  const from = total ? (page - 1) * per + 1 : 0;
  const to = Math.min(page * per, total);
  return (
    <div className="pager">
      <div className="pg-info">
        {t('Rows per page')}
        <select className="pg-sel" value={per} onChange={e => setPer(+e.target.value)}>
          {[10, 25, 50, 100].map(n => <option key={n} value={n}>{n}</option>)}
        </select>
        <span className="pg-range">{from}–{to} {t('of')} {total}</span>
      </div>
      <div className="pg-btns">
        <button type="button" className="pg" disabled={page === 1} onClick={() => setPage(1)} aria-label="First"><Icon n="first" s={15} /></button>
        <button type="button" className="pg" disabled={page === 1} onClick={() => setPage(page - 1)} aria-label="Previous"><Icon n="prev" s={15} /></button>
        {nums.map((n, i) => n === '…'
          ? <span key={'e' + i} className="pg-gap">…</span>
          : <button type="button" key={n} className={'pg' + (n === page ? ' on' : '')} onClick={() => setPage(n)}>{n}</button>)}
        <button type="button" className="pg" disabled={page === pages} onClick={() => setPage(page + 1)} aria-label="Next"><Icon n="next" s={15} /></button>
        <button type="button" className="pg" disabled={page === pages} onClick={() => setPage(pages)} aria-label="Last"><Icon n="last" s={15} /></button>
      </div>
    </div>
  );
}

/* ───────── Toast ───────── */
let pushToast = null;
function toast(msg, type = 'ok') { pushToast?.({ id: Math.random().toString(36).slice(2), msg, type }); }

function Toaster() {
  const [list, setList] = useState([]);
  useEffect(() => {
    pushToast = x => {
      setList(l => [...l.slice(-3), x]);
      setTimeout(() => setList(l => l.map(y => y.id === x.id ? { ...y, out: true } : y)), 2400);
      setTimeout(() => setList(l => l.filter(y => y.id !== x.id)), 2700);
    };
    return () => { pushToast = null; };
  }, []);
  return createPortal(
    <div className="toasts" role="status" aria-live="polite">
      {list.map(x => (
        <div key={x.id} className={'toast ' + x.type + (x.out ? ' out' : '')}>
          <span className="toast-ico"><Icon n={x.type === 'ok' ? 'tick' : x.type === 'info' ? 'spark' : 'alert'} s={14} w={2.6} /></span>
          {x.msg}
        </div>
      ))}
    </div>,
    document.body,
  );
}

async function copyText(text, msg) {
  try { await navigator.clipboard.writeText(text); }
  catch {
    const x = document.createElement('textarea');
    x.value = text; x.style.cssText = 'position:fixed;opacity:0';
    document.body.appendChild(x); x.select(); document.execCommand('copy'); x.remove();
  }
  toast(msg || t('Copied!'));
}

function useEsc(open, onClose) {
  useEffect(() => {
    if (!open) return;
    const h = e => e.key === 'Escape' && onClose();
    addEventListener('keydown', h);
    return () => removeEventListener('keydown', h);
  }, [open, onClose]);
}

/* ───────── Popup (center modal) ───────── */
function Modal({ open, onClose, title, sub, icon = 'plus', size = '', children }) {
  useEsc(open, onClose);
  if (!open) return null;
  return createPortal(
    <div className="pop-bg" onMouseDown={onClose}>
      <div className={'pop ' + size} onMouseDown={e => e.stopPropagation()} role="dialog" aria-modal="true">
        <header className="pop-head">
          <div className="ph-ico sm"><Icon n={icon} s={17} /></div>
          <div className="dh-t"><h3>{title}</h3>{sub && <p>{sub}</p>}</div>
          <IconBtn icon="x" tip={t('Close')} onClick={onClose} />
        </header>
        {children}
      </div>
    </div>,
    document.body,
  );
}

function PopForm({ onSubmit, busy, submitText = 'Save', busyText = 'Saving', err, children, onCancel, icon }) {
  return (
    <form className="pop-form" onSubmit={onSubmit} noValidate>
      <div className="pop-body">{children}{err && <div className="err"><Icon n="alert" s={14} /> {err}</div>}</div>
      <div className="pop-foot">
        <button type="button" className="btn ghost" onClick={onCancel}>{t('Cancel')}</button>
        <button className="btn" disabled={busy}>{busy ? <>{t(busyText)} <Dots /></> : <>{icon && <Icon n={icon} s={15} />}{t(submitText)}</>}</button>
      </div>
    </form>
  );
}

/* ───────── Bottom sheet (80% height) ───────── */
function Sheet({ open, onClose, title, sub, icon = 'activity', children }) {
  useEsc(open, onClose);
  if (!open) return null;
  return createPortal(
    <div className="sheet-bg" onMouseDown={onClose}>
      <div className="sheet" onMouseDown={e => e.stopPropagation()} role="dialog" aria-modal="true">
        <div className="sheet-grip" />
        <header className="pop-head">
          <div className="ph-ico sm"><Icon n={icon} s={17} /></div>
          <div className="dh-t"><h3>{title}</h3>{sub && <p>{sub}</p>}</div>
          <IconBtn icon="x" tip={t('Close')} onClick={onClose} />
        </header>
        <div className="sheet-body">{children}</div>
      </div>
    </div>,
    document.body,
  );
}

/* Popup prompt (replaces window.prompt) */
function usePrompt() {
  const [c, setC] = useState(null);
  const [v, setV] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const close = useCallback(() => setC(null), []);
  const ask = o => { setV(o.value ?? ''); setErr(''); setBusy(false); setC(o); };
  const submit = async e => {
    e.preventDefault();
    const m = c.validate?.(v);
    if (m) return setErr(m);
    setBusy(true);
    try { await c.onSubmit(v); if (c.okMsg) toast(c.okMsg); setC(null); }
    catch (x) { setErr(x.message); }
    setBusy(false);
  };
  const node = (
    <Modal open={!!c} onClose={close} title={c?.title} sub={c?.sub} icon={c?.icon} size="sm">
      {c && (
        <PopForm onSubmit={submit} busy={busy} err={err} onCancel={close} submitText={c.submitText || 'Save'}>
          <label>{c.label}</label>
          <input className="inp" autoFocus type={c.type || 'text'} placeholder={c.placeholder} value={v} onChange={e => setV(e.target.value)} />
          {c.hint && <p className="hint">{c.hint}</p>}
        </PopForm>
      )}
    </Modal>
  );
  return [ask, node];
}

function useConfirm() {
  const [c, setC] = useState(null);
  const ask = (title, text, onYes, danger = true, okMsg = '') => setC({ title, text, onYes, danger, okMsg });
  const node = c && createPortal(
    <div className="modal-bg" onMouseDown={() => setC(null)}>
      <div className="modal" onMouseDown={e => e.stopPropagation()}>
        <div className={'modal-ico ' + (c.danger ? 'r' : 'g')}><Icon n={c.danger ? 'alert' : 'check'} s={22} /></div>
        <h3>{c.title}</h3>
        <p>{c.text}</p>
        <div className="row end">
          <button className="btn ghost" onClick={() => setC(null)}>{t('Cancel')}</button>
          <button className={'btn ' + (c.danger ? 'r' : 'g')} onClick={() => {
            const f = c.onYes, ok = c.okMsg; setC(null);
            if (f) Promise.resolve().then(f).then(() => ok && toast(ok)).catch(x => toast(x.message, 'err'));
          }}>{t('Confirm')}</button>
        </div>
      </div>
    </div>,
    document.body,
  );
  return [ask, node];
}

function useDebounced(v, ms = 300) {
  const [d, setD] = useState(v);
  useEffect(() => { const x = setTimeout(() => setD(v), ms); return () => clearTimeout(x); }, [v, ms]);
  return d;
}

/* Material-style ripple */
function useRipple() {
  useEffect(() => {
    const h = e => {
      const b = e.target.closest('.btn, .ico, .pg, .tabs button, .side a, .chip, .seg-b');
      if (!b || b.disabled) return;
      const r = b.getBoundingClientRect();
      const d = Math.max(r.width, r.height) * 2.2;
      const s = document.createElement('span');
      s.className = 'ripple';
      s.style.cssText = `width:${d}px;height:${d}px;left:${e.clientX - r.left - d / 2}px;top:${e.clientY - r.top - d / 2}px`;
      b.appendChild(s);
      setTimeout(() => s.remove(), 650);
    };
    addEventListener('pointerdown', h);
    return () => removeEventListener('pointerdown', h);
  }, []);
}

/* ───────── Searchable dropdown (portal, never resizes the popup) ───────── */
function Picker({ items, value, onChange, placeholder, noun = 'member', nouns, loading, countText, disabled, allowBlocked }) {
  const [pos, setPos] = useState(null);
  const [q, setQ] = useState('');
  const [day, setDay] = useState('');
  const [role, setRole] = useState('');
  const [hi, setHi] = useState(0);
  const trig = useRef(null), pop = useRef(null);
  const sel = items.find(i => String(i.id) === String(value));
  const many = nouns || noun + 's';
  const isOff = it => !allowBlocked && it.status && it.status !== 'active';

  const place = () => {
    const r = trig.current.getBoundingClientRect();
    const vh = innerHeight, vw = innerWidth;
    const below = vh - r.bottom - 12, above = r.top - 12;
    const up = below < 320 && above > below;
    const h = Math.max(220, Math.min(460, up ? above : below));
    const w = Math.min(Math.max(r.width, 340), vw - 16);
    const left = Math.min(Math.max(8, r.left), vw - w - 8);
    return up ? { left, w, h, bottom: vh - r.top + 6 } : { left, w, h, top: r.bottom + 6 };
  };
  useEffect(() => {
    if (!pos) return;
    const out = e => { if (!pop.current?.contains(e.target) && !trig.current?.contains(e.target)) setPos(null); };
    const scr = e => { if (!pop.current?.contains(e.target)) setPos(null); };
    const rs = () => setPos(null);
    addEventListener('mousedown', out, true); addEventListener('scroll', scr, true); addEventListener('resize', rs);
    return () => { removeEventListener('mousedown', out, true); removeEventListener('scroll', scr, true); removeEventListener('resize', rs); };
  }, [pos]);

  // roles present in the list (for the role chips + role sections)
  const roles = ROLES.filter(r => items.some(i => i.role === r));
  const multiRole = roles.length > 1;
  const today = ymd(new Date()), yest = ymd(addDays(new Date(), -1));
  const filtered = useMemo(() => {
    const s = q.trim().toLowerCase();
    return items
      .filter(i => !s || (i.username || '').toLowerCase().includes(s) || (i.parent || '').toLowerCase().includes(s))
      .filter(i => !day || dayKey(i.created_at) === day)
      .filter(i => !role || i.role === role)
      .sort((a, b) => (multiRole && !role ? ROLES.indexOf(a.role) - ROLES.indexOf(b.role) : 0)
        || String(b.created_at || '').localeCompare(String(a.created_at || '')));
  }, [items, q, day, role, multiRole]);
  const LIMIT = 150;
  const shown = filtered.slice(0, LIMIT);
  const byRole = multiRole && !role;
  const keyOf = it => byRole ? 'r:' + it.role : 'd:' + dayKey(it.created_at);
  const groups = [];
  shown.forEach((it, i) => {
    const k = keyOf(it);
    if (!groups.length || groups[groups.length - 1].k !== k) groups.push({ k, it, list: [] });
    groups[groups.length - 1].list.push([it, i]);
  });
  const secLabel = g => g.k.startsWith('r:') ? plural(g.it.role) : dayLabel(g.k.slice(2));
  const cntDay = k => items.filter(i => dayKey(i.created_at) === k && (!role || i.role === role)).length;
  const choose = it => { if (isOff(it)) return; onChange(it.id); setPos(null); setQ(''); };
  const move = d => setHi(h => { let n = h; for (let s = 0; s < shown.length; s++) { n = Math.min(Math.max(n + d, 0), shown.length - 1); if (!isOff(shown[n])) return n; } return h; });
  const onKey = e => {
    if (e.key === 'ArrowDown') { e.preventDefault(); move(1); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); move(-1); }
    else if (e.key === 'Enter') { e.preventDefault(); if (shown[hi]) choose(shown[hi]); }
    else if (e.key === 'Escape') { e.stopPropagation(); setPos(null); }
  };
  const customDay = day && day !== today && day !== yest;
  const nOff = items.filter(isOff).length;

  return (
    <div className="pk">
      <button type="button" ref={trig} className={'pk-trigger' + (pos ? ' open' : '') + (sel ? ' has' : '')} disabled={disabled}
        onClick={() => { setPos(p => p ? null : place()); setHi(Math.max(0, shown.findIndex(x => !isOff(x)))); }}>
        {sel
          ? <><span className={'pk-av r-' + (sel.role || '')}>{initials(sel.username)}</span><span className="pk-val"><b>{sel.username}</b><small>{sel.role ? RL(sel.role) + ' · ' : ''}{t('Created')} {fmtDT(sel.created_at)}</small></span></>
          : <span className="pk-ph">{loading ? <>{t('Loading')} <Dots /></> : placeholder}</span>}
        <span className="pk-count">{items.length} {t(items.length === 1 ? noun : many)}</span>
        <Icon n="down2" s={15} />
      </button>
      {pos && createPortal(
        <div className="pk-pop" ref={pop} style={{ left: pos.left, width: pos.w, top: pos.top, bottom: pos.bottom, maxHeight: pos.h }}>
          <div className="pk-search">
            <Icon n="search" s={14} />
            <input autoFocus placeholder={t('Search') + '…'} value={q} onKeyDown={onKey} onChange={e => { setQ(e.target.value); setHi(0); }} />
            {q && <button type="button" className="clr" onClick={() => setQ('')}><Icon n="x" s={12} /></button>}
          </div>
          {multiRole && (
            <div className="pk-days pk-roles">
              <button type="button" className={!role ? 'on' : ''} onClick={() => { setRole(''); setHi(0); }}>{t('All')} <i>{items.length}</i></button>
              {roles.map(r => (
                <button type="button" key={r} className={'r-' + r + (role === r ? ' on' : '')} onClick={() => { setRole(r); setHi(0); }}>
                  <span className="pk-rdot" />{plural(r)} <i>{items.filter(i => i.role === r).length}</i>
                </button>
              ))}
            </div>
          )}
          <div className="pk-days">
            <button type="button" className={!day ? 'on' : ''} onClick={() => { setDay(''); setHi(0); }}>{t('Any date')}</button>
            <button type="button" className={day === today ? 'on' : ''} onClick={() => { setDay(today); setHi(0); }}>{t('Today')} <i>{cntDay(today)}</i></button>
            <button type="button" className={day === yest ? 'on' : ''} onClick={() => { setDay(yest); setHi(0); }}>{t('Yesterday')} <i>{cntDay(yest)}</i></button>
            <label className={'pk-date' + (customDay ? ' on' : '')} title={t('Pick a date')}>
              <Icon n="cal" s={13} />
              <input type="date" max={today} value={customDay ? day : ''} onChange={e => { setDay(e.target.value); setHi(0); }} />
            </label>
          </div>
          {nOff > 0 && <div className="pk-note"><Icon n="block" s={12} /> {t('{n} blocked — cannot be selected', { n: nOff })}</div>}
          <div className="pk-list">
            {shown.length === 0 && <div className="pk-empty"><Icon n="inbox" s={20} /> {t('Nothing found')}</div>}
            {groups.map(g => (
              <div key={g.k}>
                <div className={'pk-sec' + (g.k.startsWith('r:') ? ' role r-' + g.it.role : '')}>{secLabel(g)}<span>{filtered.filter(i => keyOf(i) === g.k).length}</span></div>
                {g.list.map(([it, i]) => {
                  const off = isOff(it);
                  return (
                    <button type="button" key={it.id} disabled={off} title={off ? t('Blocked — activate this member first') : ''}
                      className={'pk-item' + (i === hi && !off ? ' hi' : '') + (String(it.id) === String(value) ? ' on' : '') + (off ? ' off' : '')}
                      onMouseEnter={() => !off && setHi(i)} onClick={() => choose(it)}>
                      <span className={'pk-av r-' + (it.role || '')}>{initials(it.username)}</span>
                      <span className="pk-t"><b>{it.username}</b><small>{byRole ? fmtDT(it.created_at) : (it.created_at || '').slice(11, 16)}{it.parent ? ' · ' + t('under') + ' ' + it.parent : ''}</small></span>
                      {off ? <span className="pk-off"><Icon n="block" s={11} /> {t('Blocked')}</span> : countText && <span className="pk-n">{countText(it)}</span>}
                      {String(it.id) === String(value) && <Icon n="tick" s={14} />}
                    </button>
                  );
                })}
              </div>
            ))}
            {filtered.length > LIMIT && <div className="pk-more">{t('+{n} more — type to search', { n: filtered.length - LIMIT })}</div>}
          </div>
        </div>,
        document.body,
      )}
    </div>
  );
}

/* ───────── Activity ───────── */
const ACT_LABEL = {
  login: 'Logged in', create: 'Created member', delete: 'Deleted member',
  block: 'Blocked member', activate: 'Activated member', setpass: 'Changed password',
  addpay: 'Added payment', pay_add: 'Added payment', key_demo: 'Made key demo', key_real: 'Made key real',
  key_gen: 'Generated key', key_off: 'Deactivated key', key_on: 'Activated key',
  key_paid: 'Marked key as paid', key_mac: 'Reset key MAC', key_days: 'Extended validity', key_del: 'Deleted key',
  bulk_off: 'Deactivated all keys', bulk_on: 'Activated all keys',
  bulk_mac: 'Reset all MACs', bulk_del_unpaid: 'Deleted all unpaid keys', app_version: 'Changed app version', bulk_days: 'Renewed all keys', news_update: 'Updated news',
};
const ACT_TONE = {
  create: 'g', key_gen: 'g', key_on: 'g', activate: 'g', key_paid: 'g', addpay: 'g', pay_add: 'g', key_real: 'g',
  delete: 'r', key_del: 'r', block: 'r', bulk_off: 'r', bulk_del_unpaid: 'r',
  key_days: 'w', key_mac: 'w', setpass: 'w', key_demo: 'w', login: 'info',
};
const ACT_ICON = {
  login: 'user', create: 'add', delete: 'trash', block: 'block', activate: 'check', setpass: 'pass', addpay: 'rupee', pay_add: 'rupee',
  key_gen: 'key', key_off: 'power', key_on: 'bolt', key_paid: 'rupee', key_mac: 'reset', key_days: 'calplus', key_del: 'trash',
  key_demo: 'gift', key_real: 'badge',
};
const ACT_OPTIONS = Object.entries(ACT_LABEL).filter(([k]) => k !== 'pay_add');
const actGroup = a => a === 'login' ? 'login' : a.startsWith('key_') || a.startsWith('bulk_') ? 'key' : a === 'addpay' || a === 'pay_add' ? 'pay' : 'member';

function ActLine({ l }) {
  return (
    <div className="act-item">
      <span className={'act-dot ' + (ACT_TONE[l.action] || 'n')}><Icon n={ACT_ICON[l.action] || 'activity'} s={13} /></span>
      <div className="act-t">
        <div className="act-h">
          <b>{t(ACT_LABEL[l.action] || l.action)}</b>
          {l.target_name && l.action !== 'login' && <span className="act-target">{l.target_name}{l.target_role && <em>{RL(l.target_role)}</em>}</span>}
        </div>
        {l.note && <p>{l.note}</p>}
        <small><Icon n="clock" s={11} /> {fmtDT(l.created_at)}{l.ip && <> · IP {l.ip}</>}{l.actor && <> · {t('by')} {l.actor}</>}</small>
      </div>
    </div>
  );
}

function ActorPick({ people, value, onChange }) {
  return (
    <select className="inp" value={value} onChange={e => onChange(e.target.value)}>
      <option value="">{t('All members')}</option>
      {people.filter(p => !p.me).map(p => <option key={p.id} value={p.id}>{p.username} · {RL(p.role)}</option>)}
    </select>
  );
}

function LangPick({ lang, onChange }) {
  return (
    <label className="lang" title="Language">
      <Icon n="globe" s={14} />
      <select value={lang} onChange={e => onChange(e.target.value)} aria-label="Language">
        {LANGS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
      </select>
    </label>
  );
}

/* ───────────────────────── App shell ───────────────────────── */

export default function App() {
  const [me, setMe] = useState(null);
  // old link #/results -> #/booking-history
  const fixHash = () => { const h = location.hash.slice(1) || '/'; if (h === '/results') { history.replaceState(null, '', '#/booking-history'); return '/booking-history'; } return h; };
  const [route, setRoute] = useState(fixHash);
  const [tick, setTick] = useState(new Date());
  const [nav, setNav] = useState(false);
  const [lang, setL] = useState(getLang());
  const changeLang = l => { setLang(l); setL(l); };
  useRipple();

  useEffect(() => { const h = () => { setRoute(fixHash()); setNav(false); }; addEventListener('hashchange', h); return () => removeEventListener('hashchange', h); }, []);
  useEffect(() => { api.me().then(setMe).catch(() => setMe(false)); }, []);
  // session ended (new day) → login page
  useEffect(() => { const h = () => setMe(false); addEventListener('panel:logout', h); return () => removeEventListener('panel:logout', h); }, []);
  useEffect(() => { const i = setInterval(() => setTick(new Date()), 1000); return () => clearInterval(i); }, []);
  useEffect(() => { document.title = 'Express Portal · ' + t(NAV.find(n => n[0] === route)?.[1] || 'Dashboard'); }, [route, lang]);

  if (me === null) return (
    <div className="login"><Mesh />
      <div className="box boot"><div className={'big xmark ' + logo}><img src={LOGO_SRC} alt="Express" draggable="false" /></div><Spinner s={46} /><p className="sub">{t('Loading')} <Dots /></p></div>
    </div>
  );
  if (me === false) return <Login onDone={setMe} lang={lang} onLang={changeLang} />;

  // Role guard: a disallowed page falls back to Dashboard
  const allowed = NAV.filter(n => n[3].includes(me.role));
  const fallback = allowed.some(n => n[0] === route) ? route : '/';
  const Page = { '/': Dashboard, '/add': AddMember, '/masters': Masters, '/users': Users, '/deleted': Deleted, '/auto-blocked': AutoBlocked, '/activity': Activity, '/payments': Payments, '/paid': Paid, '/booking-history': Results, '/news': News }[fallback] || Dashboard;
  const cur = allowed.find(n => n[0] === route) || allowed[0] || NAV[0];

  return (
    <div className="shell">
      <Mesh />
      {nav && <div className="side-bg" onClick={() => setNav(false)} />}
      <aside className={'side' + (nav ? ' open' : '')}>
        <div className="brand">
          <BrandMark look={logo} />
          <div><b>EXPRESS</b><small>PREMIUM TATKAL</small></div>
          <button className="ico side-x" onClick={() => setNav(false)} aria-label="Close menu"><Icon n="x" s={15} /></button>
        </div>
        <div className="nav-lbl">{t('MENU')}</div>
        <nav>
          {allowed.filter(n => !n[4] || n[4].includes(me.role)).map(([p, l, i]) => (
            <a key={p} href={'#' + p} className={fallback === p ? 'on' : ''}><span className="ni"><Icon n={i} s={17} /></span>{t(l)}</a>
          ))}
        </nav>
        <div className="spacer" />
        <div className="me">
          <div className="av">{initials(me.username)}</div>
          <div className="me-t"><b>{me.username}</b><small>{RL(me.role)}</small></div>
          <IconBtn icon="out" tip={t('Logout')} tone="d" onClick={async () => { await api.logout().catch(() => {}); setMe(false); }} />
        </div>
        <a className="dl-link" href="/api/download.php"><Icon n="down" s={15} /> {t('Download Express')}</a>
      </aside>
      <main className="main">
        <header className="top">
          <button className="ico burger" onClick={() => setNav(true)} aria-label="Open menu"><Icon n="menu" s={17} /></button>
          <div className={'ident r-' + me.role}>
            <div className="ident-av">{initials(me.username)}</div>
            <div className="ident-t">
              <div className="ident-h"><b>{t('{role} Dashboard', { role: RL(me.role) })}</b></div>
              <div className="crumb"><span>{me.username}</span><Icon n="next" s={12} /><span className="crumb-cur">{t(cur[1])}</span></div>
            </div>
          </div>
          <div className="top-r">
            <LangPick lang={lang} onChange={changeLang} />
            <div className={'role-card r-' + me.role}>
              <span className="rc-ico"><Icon n="shield" s={15} /></span>
              <span className="rc-t"><small>{t('Logged in as')}</small><b>{RL(me.role)}</b></span>
            </div>
            <span className="top-div" />
            <div className="clock"><Icon n="clock" s={14} /><b>{tick.toLocaleTimeString('en-GB')}</b><small>{tick.toDateString()}</small></div>
            <div className="pill"><span className="pulse" /> {t('Secure · Operational')}</div>
          </div>
        </header>
        <div className="page" key={fallback + lang}>
          <Page me={me} />
        </div>
      </main>
      <Toaster />
    </div>
  );
}

const Mesh = () => <div className="mesh" aria-hidden="true"><i /><i /><i /><i /></div>;

function Login({ onDone, lang, onLang }) {
  const [u, setU] = useState(''); const [p, setP] = useState('');
  const [e, setE] = useState(''); const [busy, setBusy] = useState(false);
  const [showP, setShowP] = useState(false);
  return (
    <div className="login"><Mesh />
      <div className="login-lang"><LangPick lang={lang} onChange={onLang} /></div>
      <div className="box split">
      <div className={'login-hero ' + logo} aria-hidden="true">
        <img className="hero-logo" src={LOGO_SRC} alt="" draggable="false" />
        <div className="hero-word">EXPRESS</div>
        <div className="hero-sub">PREMIUM TATKAL</div>
        <span className="hero-chip"><Icon n="shield" s={12} /> SECURE</span>
      </div>
      <form className="login-form" onSubmit={async ev => {
        ev.preventDefault(); setBusy(true); setE('');
        try { await api.login(u, p); onDone(await api.me()); }
        catch (x) { setE(x.message); setBusy(false); }
      }}>
        <h1>{t('Welcome back')}</h1>
        <p className="sub">{t('Sign in to continue to Express Portal')}</p>
        <div className="field"><Icon n="user" s={16} /><input className="inp" placeholder={t('Username')} value={u} onChange={x => setU(x.target.value)} autoComplete="username" /></div>
        <div className="field pw"><Icon n="lock" s={16} />
          <input className="inp" type={showP ? 'text' : 'password'} placeholder={t('Password')} value={p} onChange={x => setP(x.target.value)} autoComplete="current-password" />
          <button type="button" className={'eye' + (showP ? ' on' : '')} onClick={() => setShowP(v => !v)}
            aria-label={showP ? 'Hide password' : 'Show password'} title={showP ? t('Hide password') : t('Show password')}>
            <Icon n={showP ? 'eyeoff' : 'eye'} s={17} />
          </button>
        </div>
        {e && <div className="err"><Icon n="alert" s={14} /> {e}</div>}
        <button className="btn lg" style={{ width: '100%' }} disabled={busy}>
          {busy ? <>{t('Signing in')} <Dots /></> : t('Login')}
        </button>
        <a className="login-dl" href="/api/download.php">{t('Download Express File')}</a>
      </form>
      </div>
    </div>
  );
}

/* ───────────────────────── Dashboard ───────────────────────── */

const ROLE_STAT = { controller: ['crown', 'violet'], master: ['user', 'blue'], admin: ['shield', 'cyan'], seller: ['users', 'teal'], developer: ['bolt', 'indigo'] };

function Stat({ icon, tone, value, label, sub, tags = [], wide, n = 0 }) {
  return (
    <div className={'stat ' + tone + (wide ? ' wide' : '')} style={{ '--d': n * 40 + 'ms' }}>
      <div className="stat-ico"><Icon n={icon} s={18} /></div>
      <div className="stat-t"><b>{num(value)}</b><span>{label}</span>{sub && <small className="stat-sub">{sub}</small>}
        {tags.filter(x => x.n > 0).length > 0 && <div className="stat-tags">{tags.filter(x => x.n > 0).map(x => <em key={x.text} className={'st-tag ' + x.tone}>{x.text}</em>)}</div>}</div>
    </div>
  );
}

function Dashboard({ me }) {
  const [range, setRange] = useState({ from: '', to: '' });
  const [d, setD] = useState(null);
  const [err, setErr] = useState('');
  const [done, setDone] = useState('');
  const [tick, setTick] = useState(0);
  const busy = done !== range.from + '|' + range.to;
  // live: refresh every 30 seconds
  useEffect(() => { const i = setInterval(() => setTick(x => x + 1), 30000); return () => clearInterval(i); }, []);
  useEffect(() => {
    let off = false;
    api.dash(range)
      .then(x => { if (!off) { setD(x); setErr(Array.isArray(x?.roles) ? '' : t(OLD_API)); } })
      .catch(x => { if (!off) setErr(x.message); })
      .finally(() => { if (!off) setDone(range.from + '|' + range.to); });
    return () => { off = true; };
  }, [range, tick]);

  if (!d && !err) return <Loader text="Loading dashboard" />;
  const k = d?.keys || {};
  const roles = Array.isArray(d?.roles) ? d.roles : [];
  const cards = [
    ...roles.map(r => ({ icon: ROLE_STAT[r][0], tone: ROLE_STAT[r][1], value: d.members?.[r], label: plural(r), tags: [
      { n: d.flags?.[r]?.blocked, text: t('{n} blocked', { n: d.flags?.[r]?.blocked }), tone: 'r' },
      { n: d.flags?.[r]?.due, text: t('{n} payment due', { n: d.flags?.[r]?.due }), tone: 'w' },
    ] })),
    { icon: 'key', tone: 'indigo', value: k.total, label: t('Total Keys'), tags: [
      { n: (k.total || 0) - (k.active || 0), text: t('{n} inactive', { n: (k.total || 0) - (k.active || 0) }), tone: 'r' },
      { n: k.unpaid, text: t('{n} unpaid', { n: k.unpaid }), tone: 'w' },
    ] },
    { icon: 'bolt', tone: 'green', value: k.active, label: t('Active Keys') },
    { icon: 'rupee', tone: 'teal', value: k.paid, label: t('Paid Keys') },
    { icon: 'alert', tone: 'amber', value: k.unpaid, label: t('Unpaid Keys') },
    { icon: 'gift', tone: 'pink', value: k.demo, label: t('Demo Keys') },
    { icon: 'ticket', tone: 'violet', value: d?.booked?.success, label: t('Tickets Booked'), sub: t('{n} attempts', { n: num(d?.booked?.total) }) },
    ...(d?.opened != null ? [{ icon: 'activity', tone: 'blue', value: d.opened, label: t('Software opened today'), sub: t('Keys that logged in today'), wide: true }] : []),
  ];
  return (
    <>
      <Head icon="dash" title={t('Dashboard')} sub={t('Hello {name} — {what}', { name: me.username, what: range.from ? t('figures for the selected dates') : t('all-time totals') })}>
        <DateRange allowAll from={range.from} to={range.to} onChange={(from, to) => setRange({ from, to })} />
      </Head>
      <ErrBox msg={err} />
      {d?.pay && <PayBar me={me} rate={d.rate} pay={d.pay} />}
      <div className="busy-line"><Bar on={busy} /></div>
      <div className="grid stats">
        {cards.map((c, i) => <Stat key={c.label} {...c} n={i} />)}
      </div>
      {me.role === 'developer' && d?.logins && <LoginBoard data={d.logins} />}
      {me.role === 'developer' && <BlockLog />}
    </>
  );
}

/* Payment section on top of the dashboard (separate from the stats) */
function PayBar({ me, rate, pay }) {
  const own = pay.own, team = pay.team || {};
  const hasTeam = (BELOW[me.role] || []).length > 0 && team.members > 0;
  return (
    <div className="paybar">
      {own && (
        <div className="pb-row">
          <div className="pb-notice">
            <span className="pb-ni"><Icon n="alert" s={17} /></span>
            <div><small>{t('You have to pay — important notice')}</small><b>{t('Pay your payments on time for best services')}</b></div>
          </div>
          <div className="pb-cell rate"><small>{t('Your rate per ID')}</small><b>{money(rate)}</b></div>
          <div className="pb-cell"><small>{t('Total payment')}</small><b>{money(own.total)}</b></div>
          <div className="pb-cell ok"><small>{t('Total paid')}</small><b>{money(own.paid)}</b></div>
          <div className={'pb-cell ' + (own.pending > 0 ? 'no' : 'ok')}><small>{t('Total pending')}</small><b>{money(own.pending)}</b></div>
        </div>
      )}
      {hasTeam && (
        <div className="pb-row pbt">
          <div className="pb-notice pbt">
            <span className="pb-ni"><Icon n="users" s={17} /></span>
            <div><small>{t('You will receive — from your team')}</small><b>{team.members === 1 ? t('1 member directly under you') : t('{n} members directly under you', { n: team.members })}</b></div>
          </div>
          <div className="pb-cell"><small>{t('Total payment')}</small><b>{money(team.total)}</b></div>
          <div className="pb-cell ok"><small>{t('Total received')}</small><b>{money(team.paid)}</b></div>
          <div className={'pb-cell ' + (team.pending > 0 ? 'no' : 'ok')}><small>{t('Total pending')}</small><b>{money(team.pending)}</b></div>
        </div>
      )}
    </div>
  );
}

/* Developer only: payment-due auto block log — run → whose due → who got blocked */
function BlockLog() {
  const [f, setF] = useState({ from: '', to: '', role: '', kind: '', status: '', q: '' });
  const [d, setD] = useState(null);
  const [done, setDone] = useState('');
  const dq = useDebounced(f.q);
  const params = useMemo(() => ({ from: f.from, to: f.to, role: f.role, kind: f.kind, status: f.status, q: dq }), [f.from, f.to, f.role, f.kind, f.status, dq]);
  const key = JSON.stringify(params);
  useEffect(() => {
    api.blockLog(params).then(setD).catch(x => { setD({ runs: [], summary: {} }); toast(x.message, 'err'); }).finally(() => setDone(JSON.stringify(params)));
  }, [params]);
  const runs = d?.runs || [], s = d?.summary || {};
  const { rows, pager } = usePaged(runs, key);
  const set = (k, v) => setF(o => ({ ...o, [k]: v }));
  const hasFilter = f.from || f.to || f.role || f.kind || f.status || f.q;
  return (
    <div className="card tcard blog">
      <Bar on={done !== key} />
      <div className="lb-head">
        <div><h3><Icon n="block" s={17} /> {t('Auto-block log')}</h3>
          <p className="hint">{t('Visible to developer only')} · {t('Checked every 15 minutes — a run is saved only when someone gets blocked')}</p></div>
        <div className="bl-sum">
          <div><b>{num(s.runs)}</b><small>{t('Runs')}</small></div>
          <div><b>{num(s.causes)}</b><small>{t('Pending dues')}</small></div>
          <div className="no"><b>{num(s.still)}</b><small>{t('Still blocked')}</small></div>
          <div className="ok"><b>{num(s.released)}</b><small>{t('Unblocked')}</small></div>
        </div>
      </div>
      <div className="bl-filters">
        <div><label>{t('Date')}</label><DateRange allowAll from={f.from} to={f.to} onChange={(from, to) => setF(o => ({ ...o, from, to }))} /></div>
        <div><label>{t('Check')}</label><Tabs value={f.kind} onChange={v => set('kind', v)} items={[['', t('All')], ['regular', t('15-min')], ['weekly', t('Sunday')]]} /></div>
        <div><label>{t('Whose due')}</label><Tabs value={f.role} onChange={v => set('role', v)} items={[['', t('All')], ...['seller', 'admin', 'master', 'controller'].map(r => [r, RL(r)])]} /></div>
        <div><label>{t('Status')}</label><Tabs value={f.status} onChange={v => set('status', v)} items={[['', t('All')], ['blocked', t('Still blocked')], ['released', t('Unblocked')]]} /></div>
        <div className="grow"><label>{t('Search')}</label><SearchBox value={f.q} onChange={v => set('q', v)} placeholder={t('Member name…')} /></div>
        {hasFilter && <button type="button" className="btn sm ghost bl-clear" onClick={() => setF({ from: '', to: '', role: '', kind: '', status: '', q: '' })}><Icon n="x" s={13} /> {t('Clear')}</button>}
      </div>
      <div className="bl-runs">
        {d && runs.length === 0 && <p className="muted bl-empty">{t(hasFilter ? 'No block matches these filters.' : 'Nobody has been blocked automatically yet.')}</p>}
        {rows.map(run => (
          <div className="bl-run" key={run.id}>
            <div className="bl-rh">
              <span className={'bl-kind ' + run.kind}>{run.kind === 'weekly' ? t('Sunday check') : t('15-min check')}</span>
              <b className="bl-id">{t('Run')} #{run.id}</b>
              <When s={run.at} />
              <span className="bl-n">{t('{n} blocked', { n: num(run.shown) })}{run.total > run.shown && <small> / {num(run.total)}</small>}</span>
            </div>
            {run.causes.map(c => (
              <div className="bl-cause" key={c.id}>
                <div className="bl-who">
                  <span className={'mc-av r-' + c.role}>{initials(c.name)}</span>
                  <div><b>{c.name} <em className={'rtag r-' + c.role}>{RL(c.role)}</em></b><small>{t('Due')} <b className="bad">{money(c.due)}</b></small></div>
                </div>
                <Icon n="next" s={15} />
                <div className="bl-mem">
                  {c.members.map(m => (
                    <span key={m.id} className={'bl-chip' + (m.released_at ? ' rel' : '') + (m.self ? ' self' : '')}
                      title={m.released_at ? t('Unblocked {d}', { d: fmtDT(m.released_at) }) + (m.released_by ? ' · ' + m.released_by : '') : t('Still blocked')}>
                      <i />{m.name}<em className={'rtag r-' + m.role}>{RL(m.role)}</em>
                      {m.released_at && <small>{t('unblocked')} {fmtDT(m.released_at)}{m.released_by ? ' · ' + m.released_by : ''}</small>}
                    </span>
                  ))}
                </div>
              </div>
            ))}
          </div>
        ))}
      </div>
      {pager}
    </div>
  );
}

function LoginBoard({ data }) {
  const [role, setRole] = useState('');
  const list = (data.list || []).filter(l => !role || l.role === role);
  const { rows, pager } = usePaged(list, role);
  return (
    <div className="card tcard login-board">
      <div className="lb-head">
        <div><h3><Icon n="user" s={17} /> {t("Today's Logins")}</h3><p className="hint">{t('Visible to developer only')} · {fmtDay(ymd(new Date()))}</p></div>
        <div className="lb-chips">
          <button type="button" className={'lb-chip' + (!role ? ' on' : '')} onClick={() => setRole('')}>
            <b>{num(data.list?.length)}</b><span>{t('All logins')}</span>
          </button>
          {['controller', 'master', 'admin', 'seller'].map(r => (
            <button type="button" key={r} className={'lb-chip r-' + r + (role === r ? ' on' : '')} onClick={() => setRole(role === r ? '' : r)}>
              <b>{num(data.by_role?.[r]?.people)}</b><span>{RL(r)}</span>
              <small>{t('{n} logins', { n: num(data.by_role?.[r]?.logins) })}</small>
            </button>
          ))}
        </div>
      </div>
      <div className="tbl-wrap">
        <table>
          <thead><tr><th>{t('Time')}</th><th>{t('Member')}</th><th>{t('Role')}</th><th>{t('Created under')}</th><th>IP</th></tr></thead>
          <tbody>
            {list.length === 0 && <Empty cols={5} text="No logins yet today" />}
            {rows.map(l => (
              <tr key={l.id}>
                <td className="mono">{(l.created_at || '').slice(11, 19)}</td>
                <td><b>{l.username || '-'}</b></td>
                <td><Badge tone="info">{RL(l.role)}</Badge></td>
                <td>{l.parent || '-'}</td>
                <td className="mono">{l.ip || '-'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {pager}
    </div>
  );
}

/* ───────────────────────── Add member ───────────────────────── */

const ROLE_DESC = {
  controller: 'Top manager — creates masters, admins and sellers',
  master: 'Creates and manages admins and sellers',
  admin: 'Creates and manages sellers',
  seller: 'Creates user keys and sells them',
};

function AddMember({ me }) {
  const opts = BELOW[me.role] ?? [];
  const [f, setF] = useState({ username: '', password: '', role: opts[0] ?? 'seller', rate: 500, parent_id: '' });
  const [parents, setParents] = useState({ role: '', list: [], err: '' });
  const [err, setErr] = useState(''); const [busy, setBusy] = useState(false);
  const [created, setCreated] = useState(null);
  const [rf, setRf] = useState(0);
  const pRole = parentRoleOf(f.role);
  const needParent = !!pRole && pRole !== me.role;

  useEffect(() => {
    if (!needParent) return;
    let off = false;
    api.parents(pRole)
      .then(l => {
        if (off) return;
        // old server returned every member — keep only the right role and flag it
        const bad = l.some(x => x.kids === undefined);
        setParents({ role: pRole, list: bad ? [] : l, err: bad ? t(OLD_API) : '' });
      })
      .catch(x => !off && setParents({ role: pRole, list: [], err: x.message }));
    return () => { off = true; };
  }, [pRole, needParent, rf]);
  const plist = parents.role === pRole ? parents.list : [];
  const ploading = needParent && parents.role !== pRole;
  const parent = plist.find(p => String(p.id) === String(f.parent_id));

  const submit = async e => {
    e.preventDefault(); setErr('');
    if (needParent && !f.parent_id) return setErr(t('Please choose which {p} this {r} will be created under', { p: RL(pRole), r: RL(f.role) }));
    if (f.username.trim().length < 3) return setErr(t('Username must be at least 3 characters'));
    if (f.password.length < 4) return setErr(t('Password must be at least 4 characters'));
    setBusy(true);
    try {
      const r = await api.addMaster({ ...f, username: f.username.trim(), parent_id: needParent ? f.parent_id : '' });
      if (!r.member) throw new Error(t(OLD_API));
      setCreated(r.member);
      toast(t('{role} "{name}" created', { role: RL(r.member.role), name: r.member.username }));
      setF(x => ({ ...x, username: '', password: '' }));
      setRf(x => x + 1);
    } catch (x) { setErr(x.message); }
    setBusy(false);
  };

  if (!opts.length) return <Head icon="add" title={t('Add New Member')} sub={t('Your role cannot create members')} />;
  return (
    <>
      <Head icon="add" title={t('Add New Member')} sub={t('You can create: {list}', { list: opts.map(RL).join(' / ') })}>
        <span className="role-chip"><Icon n="shield" s={14} /> {t('Logged in as')} <b>{RL(me.role)}</b></span>
      </Head>
      <form className="card am-wiz" onSubmit={submit} noValidate>
        {/* Step 1 */}
        <section className="wz done">
          <span className="wz-n"><Icon n="tick" s={14} w={3} /></span>
          <div className="wz-c">
            <h3>{t('Step 1 — What do you want to create?')}</h3>
            <p className="wz-h">{t('Tap one box below.')}</p>
            <div className="role-cards">
              {opts.map(r => (
                <button type="button" key={r} className={'rc r-' + r + (f.role === r ? ' on' : '')}
                  onClick={() => { setF({ ...f, role: r, parent_id: '' }); setErr(''); }}>
                  <span className="rc-i"><Icon n={ROLE_STAT[r][0]} s={18} /></span>
                  <span className="rc-tx"><b>{RL(r)}</b><small>{t(ROLE_DESC[r])}</small></span>
                  {f.role === r && <span className="rc-ok"><Icon n="tick" s={12} w={3} /></span>}
                </button>
              ))}
            </div>
          </div>
        </section>

        {/* Step 2 */}
        <section className={'wz' + (!needParent || f.parent_id ? ' done' : ' now')}>
          <span className="wz-n">{!needParent || f.parent_id ? <Icon n="tick" s={14} w={3} /> : 2}</span>
          <div className="wz-c">
            <h3>{t('Step 2 — Who will this {r} work under?', { r: RL(f.role) })}</h3>
            {needParent ? (
              <>
                <p className="wz-h">{t('Choose one {p} from the list. You can search by name or pick a date.', { p: RL(pRole) })}</p>
                <div className="wz-field">
                  <Picker items={plist} value={f.parent_id} loading={ploading} noun={ROLE_LABEL[pRole]} nouns={ROLE_PLURAL[pRole]}
                    placeholder={t('Choose a {p}…', { p: RL(pRole) })} onChange={id => { setF({ ...f, parent_id: id }); setErr(''); }}
                    countText={it => it.kids != null ? `${it.kids} ${plural(f.role)}` : ''} />
                </div>
                {parents.err && <p className="hint warn"><Icon n="alert" s={13} /> {parents.err}</p>}
                {!ploading && !parents.err && plist.length === 0 && <p className="hint warn"><Icon n="alert" s={13} /> {t('You have no {p} yet — create a {p} first.', { p: RL(pRole) })}</p>}
              </>
            ) : (
              <div className="am-self"><span className="pk-av">{initials(me.username)}</span> {t('Nothing to choose — this {r} will be directly under you', { r: RL(f.role) })} (<b>{me.username}</b>)</div>
            )}
          </div>
        </section>

        {/* Step 3 */}
        <section className={'wz' + (f.username.trim().length >= 3 && f.password.length >= 4 ? ' done' : (!needParent || f.parent_id) ? ' now' : '')}>
          <span className="wz-n">{f.username.trim().length >= 3 && f.password.length >= 4 ? <Icon n="tick" s={14} w={3} /> : 3}</span>
          <div className="wz-c">
            <h3>{t('Step 3 — Login details for the new {r}', { r: RL(f.role) })}</h3>
            <p className="wz-h">{t('They will use this username and password to log in. Tap ✨ to make a password.')}</p>
            <div className="form-grid three">
              <div><label>{t('Username')}</label><div className="field"><Icon n="user" s={15} />
                <input className="inp" value={f.username} autoComplete="off" placeholder="e.g. rahul01" onChange={e => setF({ ...f, username: e.target.value.replace(/\s/g, '') })} /></div></div>
              <div><label>{t('Password')}</label><div className="field pw"><Icon n="lock" s={15} />
                <input className="inp" value={f.password} autoComplete="new-password" placeholder={t('Min 4 characters')} onChange={e => setF({ ...f, password: e.target.value })} />
                <button type="button" className="eye" title={t('Generate password')} onClick={() => setF({ ...f, password: String(Math.floor(100000 + Math.random() * 900000)) })}><Icon n="spark" s={15} /></button></div></div>
              <div><label>{t('Rate per ID (₹)')}</label><div className="field"><Icon n="rupee" s={15} />
                <input className="inp" type="number" min="0" value={f.rate} onChange={e => setF({ ...f, rate: e.target.value })} /></div></div>
            </div>
          </div>
        </section>

        {/* Step 4 */}
        <section className="wz last">
          <span className="wz-n">4</span>
          <div className="wz-c">
            <h3>{t('Step 4 — Check and create')}</h3>
            <div className="am-path big">
              <span className="me"><span className="ap-av">{initials(me.username)}</span><b>{me.username}</b><em>{t('You')}</em></span><Icon n="next" s={14} />
              {needParent && <><span className={'r-' + pRole + (parent ? '' : ' q')}><Icon n={ROLE_STAT[pRole][0]} s={13} /><b>{parent ? parent.username : t('Choose a {p}…', { p: RL(pRole) })}</b><em>{RL(pRole)}</em></span><Icon n="next" s={14} /></>}
              <span className={'new r-' + f.role}><Icon n="plus" s={13} /><b>{f.username || t('new {r}', { r: RL(f.role).toLowerCase() })}</b><em>{t('New')} {RL(f.role)}</em></span>
            </div>
            {err && <div className="err"><Icon n="alert" s={14} /> {err}</div>}
            <button className="btn lg" disabled={busy}><Icon n="plus" s={16} />{busy ? <>{t('Creating')} <Dots /></> : t('Create {r}', { r: RL(f.role) })}</button>
          </div>
        </section>
      </form>
      {created && <CreatedPop m={created} onClose={() => setCreated(null)} />}
    </>
  );
}

function CreatedPop({ m, onClose }) {
  const url = PORTAL_URL();
  const lines = [
    ['Website', url, 'globe'],
    ['Username', m.username, 'user'],
    ['Password', m.password, 'lock'],
    ['Role', RL(m.role), 'shield'],
    ['Under', `${m.parent} (${RL(m.parent_role)})`, 'crown'],
    ['Rate', `₹${m.rate} / ID`, 'rupee'],
  ];
  const text = [
    '*Express Portal — Login Details* ✅', '',
    `🌐 *Website:* ${url}`,
    `👤 *Username:* ${m.username}`,
    `🔑 *Password:* ${m.password}`,
    `🏷️ *Role:* ${ROLE_LABEL[m.role]}`,
    `📌 *Under:* ${m.parent} (${ROLE_LABEL[m.parent_role] || m.parent_role})`,
    `💰 *Rate:* ₹${m.rate} per ID`, '',
    'Please keep your password private. 🙏',
  ].join('\n');
  return (
    <Modal open onClose={onClose} title={t('Member created!')} sub={t('Copy these details and send them on WhatsApp')} icon="check" size="sm">
      <div className="pop-body">
        <div className="cr-ok"><span><Icon n="tick" s={22} w={3} /></span><div><b>{m.username}</b><small>{RL(m.role)} · {t('under')} {m.parent}</small></div></div>
        <div className="cr-list">
          {lines.map(([l, v, i]) => (
            <div className="cr-row" key={l}>
              <span className="cr-i"><Icon n={i} s={14} /></span>
              <span className="cr-l">{t(l)}</span>
              <b className="cr-v">{v}</b>
              <button type="button" className="ico sm" aria-label={'Copy ' + l} onClick={() => copyText(v, t('{x} copied!', { x: t(l) }))}><Icon n="copy" s={13} /></button>
            </div>
          ))}
        </div>
      </div>
      <div className="pop-foot">
        <a className="btn wa" href={'https://wa.me/?text=' + encodeURIComponent(text)} target="_blank" rel="noreferrer"><Icon n="send" s={15} /> WhatsApp</a>
        <button type="button" className="btn" onClick={() => copyText(text, t('All details copied!'))}><Icon n="copy" s={15} /> {t('Copy all')}</button>
      </div>
    </Modal>
  );
}

/* ───────────────────────── Member list ───────────────────────── */

/* Horizontal connected steps: ● 2 Masters ── ● 5 Admins ── ● 9 Sellers */
function TeamCell({ counts }) {
  const e = Object.entries(counts || {});
  if (!e.length) return <span className="muted">—</span>;
  return (
    <div className="tsteps">
      {e.map(([r, c], i) => (
        <span key={r} className="ts-wrap">
          {i > 0 && <span className="ts-line" />}
          <span className={'ts r-' + r + (+c ? '' : ' zero')}>
            <i className="ts-dot" /><b>{num(c)}</b><small>{plural(r)}</small>
          </span>
        </span>
      ))}
    </div>
  );
}

function KeysCell({ r }) {
  return (
    <div className="kc">
      <b className="kc-n">{num(r.users)}</b>
      <span className="kc-p">
        <span className="pill-s ok"><Icon n="tick" s={11} w={3} />{num(r.paid_users)} {t('Paid')}</span>
        <span className={'pill-s ' + (+r.unpaid_users ? 'warn' : 'mute')}>{num(r.unpaid_users)} {t('Unpaid')}</span>
      </span>
    </div>
  );
}

function DueCell({ r }) {
  const due = Number(r.due || 0);
  return (
    <div className="due">
      {due > 0 && <><b className="money no">{money(due)}</b><small>{t('to be received')}</small>{Number(r.paid_amt) > 0 && <small className="due-part">{t('{x} already paid', { x: money(r.paid_amt) })}</small>}</>}
      {due <= 0 && <><b className="money ok">{money(0)}</b><small>{t('settled')}</small></>}
    </div>
  );
}

function Masters({ me }) {
  const [rows, setRows] = useState([]); const [q, setQ] = useState('');
  const [loading, setLoading] = useState(true); const [err, setErr] = useState('');
  const [tab, setTab] = useState('all');
  const [rt, setRt] = useState('any');
  const [pf, setPf] = useState('any');   // payment filter: any | recv | pend
  const [pay, setPay] = useState(null); const [hist, setHist] = useState(null); const [jr, setJr] = useState(null);
  const [ask, modal] = useConfirm();
  const [prompt, pnode] = usePrompt();
  const reload = useCallback(() => api.masters()
    .then(r => { setRows(r); setErr(r.length && r[0].counts === undefined ? t(OLD_API) : ''); })
    .catch(x => setErr(x.message)).finally(() => setLoading(false)), []);
  useEffect(() => { reload(); }, [reload]);

  const act = async (id, a) => { await api.masterAct(id, a); await reload(); };
  const roleTabs = [...(BELOW[me.role] || []), 'user'];
  const byStatus = rows.filter(r => tab === 'all' || (tab === 'active' ? r.status === 'active' : r.status !== 'active'));
  const list = byStatus
    .filter(r => rt === 'any' || rt === 'user' || r.role === rt)
    .filter(r => pf === 'any' || (pf === 'recv' ? Number(r.paid_amt) > 0 && Number(r.due) <= 0 : Number(r.due) > 0))
    .filter(r => !q || (r.username || '').toLowerCase().includes(q.toLowerCase()) || (r.parent || '').toLowerCase().includes(q.toLowerCase()));
  const { rows: pageRows, pager } = usePaged(list, tab + rt + q + pf);
  // payment totals for the members in the current status + role selection
  const payBase = byStatus.filter(r => rt === 'any' || rt === 'user' || r.role === rt);
  const sumOf = f => payBase.reduce((s, r) => s + Number(f(r) || 0), 0);
  const ptot = {
    total: sumOf(r => r.billed), recv: sumOf(r => Math.min(Number(r.paid_amt || 0), Number(r.billed || 0))), pend: sumOf(r => r.due),
    nRecv: payBase.filter(r => Number(r.paid_amt) > 0 && Number(r.due) <= 0).length, nPend: payBase.filter(r => Number(r.due) > 0).length,
  };
  const sub = rt !== 'any' && rt !== 'user' ? BELOW[rt] : null;
  const active = rows.filter(r => r.status === 'active').length;
  const nUsers = rows.filter(r => r.role === 'seller').reduce((s, r) => s + (r.users || 0), 0);
  const showUnder = me.role !== 'admin';   // admin ke sab seller khud ke banaye hue — column bekaar
  const cols = (sub ? sub.length : 1) + (showUnder ? 9 : 8);

  if (loading) return <Loader text="Loading members" />;
  return (
    <>
      <Head icon="crown" title={t('Member List')} sub={t('Everyone under you — their team, keys and balance')}>
        <a className="btn" href="#/add"><Icon n="plus" s={16} /> {t('Add Member')}</a>
      </Head>
      <ErrBox msg={err} />
      <div className="toolbar mtb">
        <Tabs value={tab} onChange={setTab} items={[['all', t('All'), rows.length], ['active', t('Active'), active], ['blocked', t('Blocked'), rows.length - active]]} />
        <Tabs value={rt} onChange={setRt} items={[['any', t('All roles')], ...roleTabs.map(r => r === 'user'
          ? ['user', t('Users'), nUsers]
          : [r, plural(r), byStatus.filter(x => x.role === r).length])]} />
        {rt !== 'user' && (
          <div className="paytabs" role="tablist">
            <button type="button" className={'pt' + (pf === 'any' ? ' on' : '')} onClick={() => setPf('any')}>
              <small>{t('Total payment')}</small><b>{money(ptot.total)}</b><em>{t('{n} members', { n: payBase.length })}</em>
            </button>
            <button type="button" className={'pt ok' + (pf === 'recv' ? ' on' : '')} onClick={() => setPf('recv')}>
              <small>{t('Received')}</small><b>{money(ptot.recv)}</b><em>{t('{n} fully paid', { n: ptot.nRecv })}</em>
            </button>
            <button type="button" className={'pt no' + (pf === 'pend' ? ' on' : '')} onClick={() => setPf('pend')}>
              <small>{t('Pending')}</small><b>{money(ptot.pend)}</b><em>{t('{n} still owe', { n: ptot.nPend })}</em>
            </button>
          </div>
        )}
        {rt !== 'user' && <SearchBox value={q} onChange={setQ} placeholder={t('Search member…')} />}
      </div>

      {rt === 'user' ? <UsersMini /> : (
        <div className="card tcard">
          <div className="tbl-wrap">
            <table className="mt">
              <thead><tr>
                <th>{t('Member')}</th>{showUnder && <th>{t('Created under')}</th>}<th>{t('Password')}</th>
                {sub ? sub.map(r => <th key={r} className="num">{plural(r)}</th>) : <th>{t('Team under them')}</th>}
                <th className="num">{t('Keys (users)')}</th><th className="num" title={t('Keys created by this member and their team')}>{t('New keys made')}</th><th className="num">{t('Tickets booked')}</th>
                <th className="num">{t('Balance due')}</th><th>{t('Status')}</th><th>{t('Actions')}</th>
              </tr></thead>
              <tbody>
                {list.length === 0 && <Empty cols={cols} />}
                {pageRows.map(r => (
                  <tr key={r.id}>
                    <td><div className="mcell"><span className={'mc-av r-' + r.role}>{initials(r.username)}</span><div><b>{r.username}</b><small><em className={'rtag r-' + r.role}>{RL(r.role)}</em>{fmtDT(r.created_at)}</small></div></div></td>
                    {showUnder && <td>{r.parent ? <div className="pcell"><span className={'pc-av r-' + r.parent_role}>{initials(r.parent)}</span><div><b>{r.parent}</b><em className={'rtag r-' + r.parent_role}>{RL(r.parent_role)}</em></div></div> : <span className="muted">—</span>}</td>}
                    <td><span className="pw-cell mono">{r.pass_plain || '-'}{r.pass_plain && <button type="button" className="ico xs" aria-label="Copy password" onClick={() => copyText(r.pass_plain, t('Password copied!'))}><Icon n="copy" s={11} /></button>}</span></td>
                    {sub ? sub.map(s => <td key={s} className="num"><b>{num(r.counts?.[s])}</b></td>) : <td><TeamCell counts={r.counts} /></td>}
                    <td className="num"><KeysCell r={r} /></td>
                    <td className="num"><div className="nk" title={t('Keys created by this member and their team')}><span className={r.today > 0 ? 'on' : ''}><small>{t('Today')}</small><b>{num(r.today)}</b></span><span className={r.week > 0 ? 'on' : ''}><small>{t('Last 7 days')}</small><b>{num(r.week)}</b></span></div></td>
                    <td className="num"><b>{num(r.success)}</b>{r.booked > 0 && <small className="sub-n">{t('out of {n} tries', { n: num(r.booked) })}</small>}</td>
                    <td className="num"><DueCell r={r} /></td>
                    <td><Badge tone={r.status === 'active' ? 'ok' : 'no'}>{t(r.status === 'active' ? 'Active' : r.auto_block ? 'Blocked · due' : 'Blocked')}</Badge></td>
                    <td><div className="acts">
                      <IconBtn icon="eye" tip={t('View full details')} tone="b" onClick={() => setJr(r.id)} />
                      <IconBtn icon="activity" tip={t('Activity')} onClick={() => setHist(r)} />
                      <IconBtn icon="pass" tip={t('Change password')} onClick={() => prompt({
                        title: t('Change password'), sub: r.username, icon: 'pass', label: t('New password'), placeholder: t('Min 4 characters'),
                        validate: v => v.length < 4 && t('Password must be at least 4 characters'), okMsg: t('Password changed'),
                        onSubmit: async v => { await api.setPass(r.id, v); await reload(); },
                      })} />
                      <IconBtn icon="rupee" tip={r.status === 'active' || r.auto_block ? t('Add payment') : t('Blocked — activate this member first')} tone="g" disabled={r.status !== 'active' && !r.auto_block} onClick={() => setPay(r)} />
                      <IconBtn icon={r.status === 'active' ? 'block' : 'check'} tip={t(r.status === 'active' ? 'Block' : 'Activate')} tone={r.status === 'active' ? 'w' : 'g'}
                        onClick={() => ask(t(r.status === 'active' ? 'Block member?' : 'Activate member?'),
                          t(r.status === 'active' ? '{name} will not be able to log in.' : '{name} will be able to log in again.', { name: r.username }),
                          () => act(r.id, r.status === 'active' ? 'block' : 'activate'), r.status === 'active',
                          t(r.status === 'active' ? '{name} blocked' : '{name} activated', { name: r.username }))} />
                      <IconBtn icon="trash" tip={t('Delete')} tone="d" onClick={() => ask(t('Delete member?'), t('{name} will be deleted permanently.', { name: r.username }), () => act(r.id, 'delete'), true, t('{name} deleted', { name: r.username }))} />
                    </div></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {pager}
        </div>
      )}
      {modal}{pnode}
      {pay && <PayPop row={pay} onClose={() => setPay(null)} onDone={reload} />}
      {hist && <ActivitySheet row={hist} onClose={() => setHist(null)} />}
      {jr && <Journey id={jr} onClose={() => setJr(null)} />}
    </>
  );
}

function UsersMini() {
  const [rows, setRows] = useState(null);
  useEffect(() => { api.users({}).then(setRows).catch(x => { setRows([]); toast(x.message, 'err'); }); }, []);
  const { rows: pageRows, pager } = usePaged(rows || [], rows?.length);
  if (!rows) return <Loader text="Loading users" />;
  return (
    <div className="card tcard">
      <div className="tbl-wrap">
        <table>
          <thead><tr><th>{t('Key')}</th><th>{t('Seller')}</th><th>{t('Admin')}</th><th>{t('Master')}</th><th className="num">{t('Days left')}</th><th>{t('Payment')}</th><th>{t('Type')}</th><th>{t('Created')}</th></tr></thead>
          <tbody>
            {rows.length === 0 && <Empty cols={8} />}
            {pageRows.map(r => (
              <tr key={r.id}>
                <td><b className="key">{r.keycode}</b></td>
                <td>{r.seller || '-'}</td><td>{r.admin || '-'}</td><td>{r.master || '-'}</td>
                <td className="num">{r.days_left}</td>
                <td><Badge tone={+r.paid ? 'ok' : 'warn'}>{t(+r.paid ? 'Paid' : 'Unpaid')}</Badge></td>
                <td><Badge tone={r.key_type === 'demo' ? 'warn' : 'info'}>{t(r.key_type === 'demo' ? 'Demo' : 'Real')}</Badge></td>
                <td className="muted">{fmtDT(r.created_at)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {pager}
    </div>
  );
}

function PayPop({ row, onClose, onDone }) {
  const [amt, setAmt] = useState(''); const [remark, setRemark] = useState('');
  const [busy, setBusy] = useState(false); const [err, setErr] = useState('');
  const due = Number(row.due || 0);
  const submit = async e => {
    e.preventDefault(); setErr('');
    const a = Number(amt);
    if (due <= 0) return setErr(t('Nothing is due from this member'));
    if (!a || a <= 0) return setErr(t('Enter an amount greater than 0'));
    if (a > due) return setErr(t('Amount cannot be more than the balance due ({x})', { x: money(due) }));
    setBusy(true);
    try {
      const res = await api.addPay({ amount: a, remark: remark.trim() || 'Payment received', target_id: row.id });
      toast(t('{x} received from {name}', { x: money(a), name: row.username }));
      if (res?.released > 0) toast(t('Due cleared — {n} members unblocked', { n: res.released }));
      await onDone?.();
      onClose();
    } catch (x) { setErr(x.message); setBusy(false); }
  };
  // due se zyada amount nahi — chips bhi sirf due tak
  const chips = [...new Set([due > 0 ? due : null, 500, 1000, 2000, 5000].filter(c => c && c <= due))].sort((x, y) => (y === due) - (x === due) || x - y);
  const setCapped = v => { if (v === '') return setAmt(''); const n = Number(v); setAmt(n > due ? String(due) : v); };
  return (
    <Modal open onClose={onClose} title={t('Add payment')} sub={`${row.username} · ${RL(row.role)}`} icon="rupee" size="sm">
      <PopForm onSubmit={submit} busy={busy} err={err} onCancel={onClose} submitText="Save payment" icon="check">
        <div className="pay-sum">
          <div><small>{t('Total bill')}</small><b>{money(row.billed)}</b></div>
          <div><small>{t('Received')}</small><b className="ok">{money(row.paid_amt)}</b></div>
          <div><small>{t('Balance due')}</small><b className={due > 0 ? 'no' : 'ok'}>{money(due)}</b></div>
        </div>
        <label>{t('Amount (₹)')}</label>
        <div className="field big-amt"><Icon n="rupee" s={18} />
          <input className="inp" autoFocus type="number" min="1" max={due} inputMode="decimal" placeholder="0" value={amt} disabled={due <= 0} onChange={e => setCapped(e.target.value)} /></div>
        <div className="amt-chips">{chips.map(c => <button type="button" key={c} className={'chip' + (+amt === c ? ' on' : '')} onClick={() => setAmt(String(c))}>{c === due ? t('Full due') + ' ' : ''}{money(c)}</button>)}</div>
        {due > 0 ? <p className="hint">{t('Maximum you can add')}: <b>{money(due)}</b></p> : <p className="hint"><b>{t('Nothing is due from this member')}</b></p>}
        <label>{t('Note (optional)')}</label>
        <input className="inp" placeholder={t('e.g. UPI / cash')} value={remark} maxLength={200} onChange={e => setRemark(e.target.value)} />
        {+amt > 0 && <p className="hint">{t('Balance after this payment')}: <b>{money(due - +amt)}</b></p>}
      </PopForm>
    </Modal>
  );
}

const ACT_GROUPS = [['', 'All'], ['member', 'Members'], ['key', 'Keys'], ['pay', 'Payments'], ['login', 'Logins']];

function ActivitySheet({ row, onClose }) {
  const [list, setList] = useState(null);
  const [g, setG] = useState(''); const [q, setQ] = useState('');
  useEffect(() => { api.logs(row.id, { limit: 500 }).then(setList).catch(x => { setList([]); toast(x.message, 'err'); }); }, [row.id]);
  const items = (list || []).filter(l => !g || actGroup(l.action) === g)
    .filter(l => !q || [l.target_name, l.note, ACT_LABEL[l.action]].join(' ').toLowerCase().includes(q.toLowerCase()));
  const days = [];
  items.forEach(l => { const k = dayKey(l.created_at); if (!days.length || days[days.length - 1].k !== k) days.push({ k, l: [] }); days[days.length - 1].l.push(l); });
  return (
    <Sheet open onClose={onClose} title={t('{name} — activity', { name: row.username })} sub={t('Everything this member created, changed or deleted')}>
      <div className="sh-tools">
        <div className="pk-days">
          {ACT_GROUPS.map(([k, l]) => <button type="button" key={k} className={g === k ? 'on' : ''} onClick={() => setG(k)}>{t(l)}
            <i>{(list || []).filter(x => !k || actGroup(x.action) === k).length}</i></button>)}
        </div>
        <SearchBox value={q} onChange={setQ} placeholder={t('Name / key / note…')} />
      </div>
      {!list ? <div className="sh-load"><Spinner s={40} /></div> : items.length === 0
        ? <div className="empty"><span className="empty-ico"><Icon n="inbox" s={26} w={1.6} /></span>{t('No activity found')}</div>
        : days.map(d => (
          <div key={d.k} className="sh-day">
            <div className="pk-sec">{dayLabel(d.k)}<span>{d.l.length}</span></div>
            {d.l.map(l => <ActLine key={l.id} l={l} />)}
          </div>
        ))}
    </Sheet>
  );
}

/* ───────────── Journey (full detail) ───────────── */

function Journey({ id, onClose }) {
  const [d, setD] = useState(null); const [err, setErr] = useState('');
  const [open, setOpen] = useState({});
  useEffect(() => {
    api.journey(id).then(x => { if (x && x.member) setD(x); else setErr(t(OLD_API)); }).catch(x => setErr(x.message));
  }, [id]);
  const m = d?.member; const u = d?.users || {};
  return (
    <Modal open onClose={onClose} title={m ? t('{name} — full details', { name: m.username }) : t('Full details')} sub={m ? t('Team, keys, bookings and money — step by step') : ''} icon="eye" size="xl">
      <div className="pop-body jr">
        {err && <div className="err"><Icon n="alert" s={14} /> {err}</div>}
        {!d && !err && <div className="sh-load"><Spinner s={46} /></div>}
        {d && <>
          <div className="jr-hero">
            <span className={'jr-av r-' + m.role}>{initials(m.username)}</span>
            <div className="jr-hi">
              <h2>{m.username} <Badge tone="info">{RL(m.role)}</Badge> <Badge tone={m.status === 'active' ? 'ok' : 'no'}>{t(m.status === 'active' ? 'Active' : 'Blocked')}</Badge></h2>
              <div className="jr-chain">
                {(d.chain || []).map(c => <span key={c.id}><b>{c.username}</b><em>{RL(c.role)}</em><Icon n="next" s={12} /></span>)}
                <span className="me"><b>{m.username}</b><em>{RL(m.role)}</em></span>
              </div>
            </div>
            <div className="jr-money">
              <div><small>{t('Total bill')}</small><b>{money(d.money?.billed)}</b></div>
              <div><small>{t('Received')}</small><b className="ok">{money(d.money?.paid)}</b></div>
              <div><small>{t('Balance due')}</small><b className={d.money?.due > 0 ? 'no' : 'ok'}>{money(d.money?.due)}</b></div>
            </div>
          </div>

          <ol className="jr-steps">
            <li className="jr-step">
              <span className="jr-dot g"><Icon n="add" s={15} /></span>
              <div className="jr-c">
                <h4>{t('Account created')}</h4>
                <p>{fmtDT(m.created_at)}
                  {m.created_by && <> · {t('by')} <b>{m.created_by.username}</b> ({RL(m.created_by.role)})</>}
                  {m.parent && <> · {t('under')} <b>{m.parent}</b> ({RL(m.parent_role)})</>}
                  {' · '}{t('Rate')} <b>₹{m.rate}</b>/ID</p>
              </div>
            </li>
            {(d.levels || []).map(lv => {
              const all = open[lv.role]; const shown = all ? lv.items : lv.items.slice(0, 6);
              return (
                <li className="jr-step" key={lv.role}>
                  <span className={'jr-dot r-' + lv.role}><Icon n={ROLE_STAT[lv.role]?.[0] || 'user'} s={15} /></span>
                  <div className="jr-c">
                    <h4>{lv.count} {plural(lv.role)} <span className="muted">{t('in this team')}</span></h4>
                    {lv.count === 0 ? <p className="muted">{t('No {r} created yet', { r: RL(lv.role) })}</p> : (
                      <div className="jr-cards">
                        {shown.map(it => (
                          <div className="jr-card" key={it.id}>
                            <div className="jr-ct"><b>{it.username}</b><Badge tone={it.status === 'active' ? 'ok' : 'no'}>{t(it.status === 'active' ? 'Active' : 'Blocked')}</Badge></div>
                            <small className="muted">{fmtDT(it.created_at)}{it.parent && ' · ' + t('under') + ' ' + it.parent}</small>
                            <div className="jr-nums">
                              {Object.entries(it.counts || {}).map(([r, c]) => <span key={r}><b>{c}</b>{plural(r)}</span>)}
                              <span><b>{it.users}</b>{t('Keys')}</span>
                              <span className="ok"><b>{it.paid}</b>{t('Paid')}</span>
                              <span className="no"><b>{it.unpaid}</b>{t('Unpaid')}</span>
                              <span><b>{it.success}</b>{t('Booked')}</span>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                    {lv.items.length > 6 && <button type="button" className="btn sm ghost" onClick={() => setOpen({ ...open, [lv.role]: !all })}>{all ? t('Show less') : t('Show all {n}', { n: lv.items.length })}</button>}
                  </div>
                </li>
              );
            })}
            <li className="jr-step">
              <span className="jr-dot b"><Icon n="key" s={15} /></span>
              <div className="jr-c">
                <h4>{t('{n} keys (users) created', { n: num(u.total) })}</h4>
                <div className="jr-tiles">
                  <div><b>{num(u.active)}</b><small>{t('Active')}</small></div>
                  <div className="ok"><b>{num(u.paid)}</b><small>{t('Paid')}</small></div>
                  <div className="no"><b>{num(u.unpaid)}</b><small>{t('Unpaid')}</small></div>
                  <div className="w"><b>{num(u.demo)}</b><small>{t('Demo')}</small></div>
                  <div><b>{num(u.today)}</b><small>{t('Created today')}</small></div>
                  <div><b>{num(u.week)}</b><small>{t('Last 7 days')}</small></div>
                </div>
              </div>
            </li>
            <li className="jr-step">
              <span className="jr-dot v"><Icon n="ticket" s={15} /></span>
              <div className="jr-c">
                <h4>{t('{n} tickets booked', { n: num(u.success) })}</h4>
                <p>{t('{n} attempts', { n: num(u.booked) })} · {t('Success rate')} <b>{u.booked ? Math.round(u.success * 100 / u.booked) : 0}%</b></p>
                <div className="jr-bar"><i style={{ width: (u.booked ? u.success * 100 / u.booked : 0) + '%' }} /></div>
              </div>
            </li>
            <li className="jr-step last">
              <span className="jr-dot n"><Icon n="activity" s={15} /></span>
              <div className="jr-c">
                <h4>{t('Recent activity')}</h4>
                {!(d.logs || []).length ? <p className="muted">{t('No activity found')}</p> : d.logs.slice(0, 15).map(l => <ActLine key={l.id} l={l} />)}
              </div>
            </li>
          </ol>
        </>}
      </div>
    </Modal>
  );
}

/* ───────────────────────── All users ───────────────────────── */

function Users({ me }) {
  const boss = BOSS(me.role);
  const dev = me.role === 'developer';
  const canKey = CAN_MAKE_KEY(me.role);
  const canAct = boss || me.role === 'seller';
  const filterRoles = BELOW[me.role] || [];
  const [rows, setRows] = useState([]); const [q, setQ] = useState('');
  const [range, setRange] = useState({ from: '', to: '' });
  const [fr, setFr] = useState(''); const [under, setUnder] = useState('');
  const [people, setPeople] = useState({ role: '', list: [] });
  const [loading, setLoading] = useState(true); const [done, setDone] = useState(null);
  const [tab, setTab] = useState('all');
  const [gen, setGen] = useState(false);
  const [ask, modal] = useConfirm();
  const [prompt, pnode] = usePrompt();
  const dq = useDebounced(q);
  const params = useMemo(() => ({ q: dq, from: range.from, to: range.to, under }), [dq, range, under]);
  const pkey = JSON.stringify(params);
  const fetching = done !== pkey;
  const reload = useCallback(() => api.users(params).then(setRows).catch(x => { setRows([]); toast(x.message, 'err'); })
    .finally(() => { setLoading(false); setDone(JSON.stringify(params)); }), [params]);
  useEffect(() => { reload(); }, [reload]);
  useEffect(() => {
    if (!fr) return;
    let off = false;
    api.parents(fr).then(l => !off && setPeople({ role: fr, list: l.filter(x => !x.role || x.role === fr) })).catch(() => !off && setPeople({ role: fr, list: [] }));
    return () => { off = true; };
  }, [fr]);
  const plist = people.role === fr ? people.list : [];

  const act = async (id, a, extra = '') => { await api.userAct(id, a, extra); await reload(); };
  const cnt = useMemo(() => ({
    active: rows.filter(r => +r.active).length,
    paid: rows.filter(r => +r.paid).length,
    demo: rows.filter(r => r.key_type === 'demo').length,
  }), [rows]);
  const list = rows.filter(r => ({ all: true, active: !!+r.active, inactive: !+r.active, paid: !!+r.paid, unpaid: !+r.paid, demo: r.key_type === 'demo', real: r.key_type !== 'demo' })[tab]);
  const { rows: pageRows, pager } = usePaged(list, tab + pkey);
  const isDevKey = r => r.keycode === 'NXDEV2026MASTER';

  if (loading) return <Loader text="Loading users" />;
  return (
    <>
      <Head icon="users" title={t('All Users')} sub={canKey ? t('All software keys — create, view and manage') : t('All keys under you (view only)')}>
        {canKey && <button className="btn" onClick={() => setGen(true)}><Icon n="key" s={16} /> {t('Generate Key')}</button>}
      </Head>
      <div className="card filters uf">
        <div><label>{t('Created date')}</label><DateRange allowAll from={range.from} to={range.to} onChange={(from, to) => setRange({ from, to })} /></div>
        {filterRoles.length > 0 && (
          <div><label>{t('Show users under')}</label>
            <select className="inp" value={fr} onChange={e => { setFr(e.target.value); setUnder(''); }}>
              <option value="">{t('Everyone (no filter)')}</option>
              {filterRoles.map(r => <option key={r} value={r}>{t('A {r}', { r: RL(r) })}</option>)}
            </select>
          </div>
        )}
        {fr && (
          <div className="grow"><label>{t('Choose {r}', { r: RL(fr) })}</label>
            <Picker allowBlocked items={plist} value={under} loading={people.role !== fr} noun={ROLE_LABEL[fr]} nouns={ROLE_PLURAL[fr]} placeholder={t('Choose a {p}…', { p: RL(fr) })}
              onChange={setUnder} countText={fr === 'seller' ? it => it.keys != null ? t('{n} keys', { n: it.keys }) : '' : it => it.kids != null ? t('{n} below', { n: it.kids }) : ''} />
          </div>
        )}
        {under && <div className="f-btn"><button type="button" className="btn ghost" onClick={() => setUnder('')}><Icon n="x" s={14} /> {t('Clear')}</button></div>}
        <div className={fr ? '' : 'grow'}><label>{t('Search')}</label><SearchBox value={q} onChange={setQ} placeholder={t('Key / MAC / IP…')} /></div>
      </div>
      <div className="toolbar">
        <Tabs value={tab} onChange={setTab} items={[
          ['all', t('All'), rows.length], ['active', t('Active'), cnt.active], ['inactive', t('Inactive'), rows.length - cnt.active],
          ['paid', t('Paid'), cnt.paid], ['unpaid', t('Unpaid'), rows.length - cnt.paid], ['real', t('Real'), rows.length - cnt.demo], ['demo', t('Demo'), cnt.demo],
        ]} />
        {me.role === 'developer' && (
          <div className="row tb-r">
            <button className="btn sm outline" onClick={() => prompt({
              title: t('Renew all keys'), sub: t('Adds days to every key under you'), icon: 'calplus', label: t('Days to add'), type: 'number', value: '31',
              validate: v => (!(+v > 0) && t('Enter days')) || (+v > 3650 && t('Maximum 3650 days')), okMsg: t('Days added to all keys'),
              onSubmit: v => api.bulk('renewall', '&days=' + encodeURIComponent(v)).then(reload),
            })}><Icon n="calplus" s={14} /> {t('Renew All')}</button>
            <button className="btn sm outline" onClick={() => ask(t('Reset all MACs?'), t('All devices will be unlinked.'), () => api.bulk('resetall').then(reload), true, t('All MACs reset'))}><Icon n="reset" s={14} /> {t('Reset All')}</button>
          </div>
        )}
        {SHOW_BULK && boss && (
          <div className="row tb-r">
            <button className="btn sm outline" onClick={() => ask(t('Deactivate all keys?'), t('Every key under you will stop working.'), () => api.bulk('deactivateall').then(reload), true, t('All keys deactivated'))}><Icon n="power" s={14} /> {t('Deactivate All')}</button>
            <button className="btn sm outline g" onClick={() => ask(t('Activate all keys?'), t('Every key under you will start working.'), () => api.bulk('activateall').then(reload), false, t('All keys activated'))}><Icon n="bolt" s={14} /> {t('Activate All')}</button>
            <button className="btn sm outline" onClick={() => ask(t('Reset all MACs?'), t('All devices will be unlinked.'), () => api.bulk('resetall').then(reload), true, t('All MACs reset'))}><Icon n="reset" s={14} /> {t('Reset All')}</button>
          </div>
        )}
      </div>
      <div className="card tcard">
        <Bar on={fetching} />
        <div className="tbl-wrap">
          <table>
            <thead><tr><th>{t('Key')}</th><th>{t('Seller / team')}</th><th>{t('MAC ID')}</th><th className="num">{t('Days left')}</th><th>{t('Status')}</th>{dev && <th>IP</th>}<th>{t('Payment')}</th><th>{t('Type')}</th><th>{t('Created')}</th>{canAct && <th>{t('Actions')}</th>}</tr></thead>
            <tbody>
              {list.length === 0 && <Empty cols={(canAct ? 10 : 9) - (dev ? 0 : 1)} />}
              {pageRows.map(r => (
                <tr key={r.id}>
                  <td><div className="cell-main"><b className="key">{r.keycode}</b><small>ID {r.id}{isDevKey(r) && <> · <Badge tone="info">DEV</Badge></>}</small></div></td>
                  <td><div className="cell-main"><b className="thin">{r.seller || '-'}</b><small className="muted">{[r.admin, r.master].filter(Boolean).join(' › ')}</small></div></td>
                  <td className="macc">{r.mac ? <span className="macx-t" title={r.mac}>{r.mac}</span> : <span className="muted">—</span>}</td>
                  <td className="num">{r.days_left}</td>
                  <td><Badge tone={+r.active ? 'ok' : 'no'}>{t(+r.active ? 'Active' : 'Inactive')}</Badge></td>
                  {dev && <td className="mono">{r.last_ip || '-'}</td>}
                  <td><Badge tone={+r.paid ? 'ok' : 'warn'}>{t(+r.paid ? 'Paid' : 'Unpaid')}</Badge></td>
                  <td><Badge tone={r.key_type === 'demo' ? 'warn' : 'info'}>{t(r.key_type === 'demo' ? 'Demo' : 'Real')}</Badge></td>
                  <td className="muted nowrap">{fmtDT(r.created_at)}</td>
                  {canAct && <td><div className="acts">
                    <IconBtn icon={+r.active ? 'power' : 'check'} tip={t(+r.active ? 'Deactivate' : 'Activate')} tone={+r.active ? 'w' : 'g'} disabled={isDevKey(r) && me.role !== 'developer'}
                      onClick={() => ask(t(+r.active ? 'Deactivate key?' : 'Activate key?'), t(+r.active ? '{k} will stop working.' : '{k} will start working.', { k: r.keycode }),
                        () => act(r.id, +r.active ? 'deactivate' : 'activate'), !!+r.active, t(+r.active ? '{k} deactivated' : '{k} activated', { k: r.keycode }))} />
                    <IconBtn icon="reset" tip={t('Reset MAC')} onClick={() => ask(t('Reset MAC?'), t('The device will be unlinked so the key can log in on a new PC.'), () => act(r.id, 'resetmac'), false, t('MAC reset done'))} />
                    {boss && <>
                      {dev && <IconBtn icon="calplus" tip={t('Renew (add days)')} onClick={() => prompt({
                        title: t('Renew key'), sub: r.keycode, icon: 'calplus', label: t('Days to add'), type: 'number', value: '31',
                        validate: v => (!(+v > 0) && t('Enter days')) || (+v > 3650 && t('Maximum 3650 days')), okMsg: t('Days added'),
                        onSubmit: v => act(r.id, 'renew', '&days=' + encodeURIComponent(v)),
                      })} />}
                      {!+r.paid && <IconBtn icon="rupee" tip={t('Mark paid')} tone="g" onClick={() => ask(t('Mark as paid?'), t('{k} will be marked paid.', { k: r.keycode }), () => act(r.id, 'paid'), false, t('Marked paid'))} />}
                      {!dev ? (r.key_type === 'demo'
                        ? <IconBtn icon="badge" tip={t('Make real')} tone="g" onClick={() => ask(t('Make real key?'), t('{k} will become a real key for 31 days and start unpaid.', { k: r.keycode }), () => act(r.id, 'makereal'), false, t('Key is now real'))} />
                        : <IconBtn icon="gift" tip={t('Make demo')} tone="w" onClick={() => ask(t('Make demo key?'), t('{k} will become a demo key for 3 days (paid).', { k: r.keycode }), () => act(r.id, 'makedemo'), false, t('Key is now demo'))} />)
                      : r.key_type === 'demo'
                        ? <IconBtn icon="badge" tip={t('Make real')} tone="g" onClick={() => prompt({
                            title: t('Make real key'), sub: r.keycode + ' · ' + t('real keys start unpaid'), icon: 'badge', label: t('Days'), type: 'number', value: '31',
                            validate: v => !(+v > 0) && t('Enter days'), okMsg: t('Key is now real'),
                            onSubmit: v => act(r.id, 'makereal', '&days=' + encodeURIComponent(v)),
                          })} />
                        : <IconBtn icon="gift" tip={t('Make demo')} tone="w" onClick={() => prompt({
                            title: t('Make demo key'), sub: r.keycode + ' · ' + t('demo keys are paid'), icon: 'gift', label: t('Days (max 90)'), type: 'number', value: '3',
                            validate: v => (!(+v > 0) && t('Enter days')) || (+v > 90 && t('Demo keys can be max 90 days')), okMsg: t('Key is now demo'),
                            onSubmit: v => act(r.id, 'makedemo', '&days=' + encodeURIComponent(v)),
                          })} />}
                      {dev && <IconBtn icon="trash" tip={isDevKey(r) ? t('Developer key cannot be deleted') : t('Delete')} tone="d" disabled={isDevKey(r)}
                        onClick={() => ask(t('Delete key?'), t('{k} will be deleted.', { k: r.keycode }), () => act(r.id, 'delete'), true, t('{k} deleted', { k: r.keycode }))} />}
                    </>}
                  </div></td>}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {pager}
      </div>
      {gen && <GenKeyPop me={me} onClose={() => setGen(false)} onDone={reload} />}
      {modal}{pnode}
    </>
  );
}

function GenKeyPop({ me, onClose, onDone }) {
  const boss = me.role === 'developer';   // only the developer can change days
  const needSeller = me.role !== 'seller';
  const [f, setF] = useState({ key: '', type: 'real', days: 31, owner_id: '' });
  const [sellers, setSellers] = useState(null);
  const [busy, setBusy] = useState(false); const [err, setErr] = useState('');
  useEffect(() => {
    if (needSeller) api.parents('seller').then(l => setSellers(l.filter(x => !x.role || x.role === 'seller'))).catch(() => setSellers([]));
  }, [needSeller]);
  const fixed = f.type === 'demo' ? 3 : 31;
  const days = boss ? f.days : fixed;
  const seller = (sellers || []).find(s => String(s.id) === String(f.owner_id));

  const submit = async e => {
    e.preventDefault(); setErr('');
    if (needSeller && !f.owner_id) return setErr(t('Please choose the seller this user belongs to'));
    if (f.key.length < 5 || f.key.length > 20) return setErr(t('Key must be 5 to 20 characters'));
    if (boss && !(+f.days >= 1 && +f.days <= 3650)) return setErr(t('Days must be between 1 and 3650'));
    setBusy(true);
    try {
      const r = await api.addUsers({ key: f.key, type: f.type, days, owner_id: f.owner_id });
      toast(t('Key {k} created · {d} days · {p}', { k: r.key || f.key, d: r.days || days, p: t(r.paid ? 'Paid' : 'Unpaid') }));
      await onDone?.();
      onClose();
    } catch (x) { setErr(x.message); setBusy(false); }
  };
  return (
    <Modal open onClose={onClose} title={t('Generate new key')} sub={t('Type the key yourself — nothing is auto-generated')} icon="key">
      <PopForm onSubmit={submit} busy={busy} err={err} onCancel={onClose} submitText="Create key" busyText="Creating" icon="key">
        <label>{t('Key type')}</label>
        <div className="seg">
          <button type="button" className={'seg-b' + (f.type === 'real' ? ' on' : '')} onClick={() => setF({ ...f, type: 'real', days: 31 })}><Icon n="badge" s={15} /> {t('Real user')}</button>
          <button type="button" className={'seg-b' + (f.type === 'demo' ? ' on' : '')} onClick={() => setF({ ...f, type: 'demo', days: 3 })}><Icon n="gift" s={15} /> {t('Demo user')}</button>
          <span className={'tinfo ' + f.type}>{t(f.type === 'real' ? 'Real key → Unpaid' : 'Demo key → Paid')} · <b>{t('{n} days', { n: days })}</b></span>
        </div>

        {needSeller && <>
          <label>{t('Under which seller?')}</label>
          <Picker items={sellers || []} value={f.owner_id} loading={!sellers} noun="Seller" nouns="Sellers" placeholder={t('Choose a {p}…', { p: RL('seller') })}
            onChange={id => { setF({ ...f, owner_id: id }); setErr(''); }} countText={it => it.keys != null ? t('{n} keys', { n: it.keys }) : ''} />
          {sellers && sellers.length === 0 && <p className="hint warn"><Icon n="alert" s={13} /> {t('You have no {p} yet — create a {p} first.', { p: RL('seller') })}</p>}
        </>}

        <div className="form-grid two">
          <div>
            <label>{t('Key')} *</label>
            <input className="inp key-inp" autoFocus={!needSeller} value={f.key} maxLength={20} placeholder="A-Z 0-9"
              onChange={e => setF({ ...f, key: e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '') })} />
            <p className="hint">{f.key.length}/20 · {t('min 5, must be unique')}</p>
          </div>
          <div>
            <label>{t('Days')} {!boss && <span className="lock-t"><Icon n="lock" s={11} /> {t('fixed')}</span>}</label>
            <input className="inp" type="number" min="1" value={days} disabled={!boss} onChange={e => setF({ ...f, days: e.target.value })} />
            {!boss && <p className="hint">{t('Real = 31 days, Demo = 3 days. Only the Developer can change days.')}</p>}
          </div>
        </div>
        {seller && <p className="hint">{t('This key will be created under {name}.', { name: seller.username })}</p>}
      </PopForm>
    </Modal>
  );
}

/* ───────────────────────── Deleted ───────────────────────── */

function Deleted() {
  const [rows, setRows] = useState([]); const [q, setQ] = useState('');
  const [people, setPeople] = useState([]); const [by, setBy] = useState('');
  const [loading, setLoading] = useState(true); const [doneQ, setDoneQ] = useState(null);
  const dq = useDebounced(q);
  const fetching = doneQ !== dq + by;
  useEffect(() => { api.downline().then(setPeople).catch(() => setPeople([])); }, []);
  useEffect(() => {
    api.deleted(dq, by).then(setRows).catch(() => setRows([])).finally(() => { setLoading(false); setDoneQ(dq + by); });
  }, [dq, by]);
  const { rows: pageRows, pager } = usePaged(rows, dq + by);
  if (loading) return <Loader text="Loading deleted users" />;
  return (
    <>
      <Head icon="trash" title={t('Deleted Users')} sub={t('Who deleted which key — full record')} tag={t('TOTAL {n}', { n: rows.length })} />
      <div className="card filters">
        <div><label>{t('Deleted by')}</label><ActorPick people={people} value={by} onChange={setBy} /></div>
        <div className="grow"><label>{t('Search')}</label><SearchBox value={q} onChange={setQ} placeholder={t('Key / MAC…')} /></div>
      </div>
      <div className="card tcard">
        <Bar on={fetching} />
        <div className="tbl-wrap">
          <table>
            <thead><tr><th>{t('Key')}</th><th className="num">{t('Days left')}</th><th>{t('Deleted by')}</th><th>{t('Deleted at')}</th><th>{t('Seller')}</th><th>{t('Admin')}</th><th>{t('Master')}</th><th>{t('Controller')}</th><th>{t('Payment')}</th></tr></thead>
            <tbody>
              {rows.length === 0 && <Empty cols={9} />}
              {pageRows.map(r => (
                <tr key={r.id}>
                  <td><b className="key">{r.keycode}</b><small className="muted"> · ID {r.id}</small></td>
                  <td className="num">{r.days_left}</td>
                  <td><div className="cell-main"><b>{r.deleted_by || t('Unknown')}</b>{r.deleted_by_role && <small><Badge tone="info">{RL(r.deleted_by_role)}</Badge></small>}</div></td>
                  <td className="muted nowrap">{fmtDT(r.deleted_at)}</td>
                  <td>{r.seller || '-'}</td><td>{r.admin || '-'}</td><td>{r.master || '-'}</td><td>{r.super_name || '-'}</td>
                  <td><Badge tone={+r.paid ? 'ok' : 'warn'}>{t(+r.paid ? 'Paid' : 'Unpaid')}</Badge></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {pager}
      </div>
    </>
  );
}

/* ───────────────────────── Auto Blocked (payment due) ───────────────────────── */

function AutoBlocked() {
  const [view, setView] = useState('open');
  const [d, setD] = useState({ groups: [], last_run: null });
  const [loading, setLoading] = useState(true);
  const [ask, modal] = useConfirm();
  const reload = useCallback(() => api.autoBlocks(view).then(x => setD({ groups: Array.isArray(x.groups) ? x.groups : [], last_run: x.last_run || null }))
    .catch(x => { setD({ groups: [], last_run: null }); toast(x.message, 'err'); }).finally(() => setLoading(false)), [view]);
  useEffect(() => { reload(); }, [reload]);
  const total = d.groups.reduce((s, g) => s + g.members.length, 0);
  const release = (g) => ask(t('Unblock these members?'),
    g ? t('{n} members blocked because of {name} will be active again (24 hour grace).', { n: g.members.length, name: g.cause_name })
      : t('All {n} auto-blocked members will be active again (24 hour grace).', { n: total }),
    () => api.autoRelease(g ? g.cause_id : 0).then(reload), false, t('Members unblocked'));
  if (loading) return <Loader text="Loading" />;
  return (
    <>
      <Head icon="block" title={t('Auto Blocked')} sub={t('Members blocked automatically for pending payment')} tag={view === 'open' ? t('BLOCKED {n}', { n: total }) : null}>
        {view === 'open' && total > 0 && <button className="btn g" onClick={() => release(null)}><Icon n="check" s={16} /> {t('Unblock all')}</button>}
      </Head>
      <div className="toolbar">
        <Tabs value={view} onChange={v => { setLoading(true); setView(v); }} items={[['open', t('Blocked now')], ['released', t('Unblocked (30 days)')]]} />
        <div className="ab-rule">
          <span><b>{t('Seller')}</b> {t('due over 24 h')}</span><span><b>{t('Admin')}</b> {t('due over 48 h')}</span>
          <span><b>{t('Master / Controller')}</b> {t('Sunday 11:30 AM')}</span>
          {d.last_run && <span className="muted">{t('Last block run')}: {fmtDT(d.last_run.ran_at)}</span>}
        </div>
      </div>
      {d.groups.length === 0 && <div className="card"><p className="muted" style={{ margin: 0, textAlign: 'center', padding: 24 }}>{t(view === 'open' ? 'Nobody is blocked for payment right now.' : 'No records.')}</p></div>}
      <div className="ab-list">
        {d.groups.map(g => (
          <div className="card ab-card" key={g.cause_id + '-' + (g.released_at || 'o')}>
            <div className="ab-head">
              <span className={'mc-av r-' + g.cause_role}>{initials(g.cause_name)}</span>
              <div className="ab-who">
                <b>{g.cause_name} <em className={'rtag r-' + g.cause_role}>{RL(g.cause_role)}</em></b>
                <small>{t('Due at block time')} <b className="bad">{money(g.due)}</b>
                  {view === 'open' && g.due_now !== undefined && <> · {t('Due now')} <b className={g.due_now > 0 ? 'bad' : 'ok'}>{money(g.due_now)}</b></>}
                  {' · '}{t('Blocked')} {fmtDT(g.blocked_at)}{g.released_at && <> · {t('Unblocked')} {fmtDT(g.released_at)}</>}</small>
              </div>
              {view === 'open' && <button className="btn sm g" onClick={() => release(g)}><Icon n="check" s={14} /> {t('Unblock {n}', { n: g.members.length })}</button>}
            </div>
            <div className="ab-mem">
              {g.members.map(m => <span key={m.id} className={'ab-chip' + (m.self ? ' self' : '')}><em className={'rtag r-' + m.role}>{RL(m.role)}</em>{m.username}</span>)}
            </div>
          </div>
        ))}
      </div>
      {modal}
    </>
  );
}

/* ───────────────────────── Payments ───────────────────────── */

function Payments() {
  const [rows, setRows] = useState([]); const [tot, setTot] = useState({ records: 0, total: 0 });
  const [loading, setLoading] = useState(true);
  const [pick, setPick] = useState(false); const [pay, setPay] = useState(null);
  const reload = useCallback(() => api.payments().then(d => { setRows(Array.isArray(d.rows) ? d.rows : []); setTot({ records: d.records || 0, total: d.total || 0 }); })
    .catch(x => { setRows([]); toast(x.message, 'err'); }).finally(() => setLoading(false)), []);
  useEffect(() => { reload(); }, [reload]);
  const { rows: pageRows, pager } = usePaged(rows, rows.length);

  if (loading) return <Loader text="Loading payments" />;
  return (
    <>
      <Head icon="rupee" title={t('Payment History')} sub={t('Money (₹) received from members — every entry')}>
        <div className="mini-stats">
          <div className="mstat indigo"><span className="stat-ico"><Icon n="ticket" s={16} /></span><div><b>{num(tot.records)}</b><small>{t('Entries')}</small></div></div>
          <div className="mstat green"><span className="stat-ico"><Icon n="wallet" s={16} /></span><div><b>{money(tot.total)}</b><small>{t('Total amount')}</small></div></div>
        </div>
        <button className="btn" onClick={() => setPick(true)}><Icon n="plus" s={16} /> {t('Add Payment')}</button>
      </Head>
      <div className="card tcard">
        <div className="tbl-wrap">
          <table>
            <thead><tr><th className="num">{t('Amount')}</th><th>{t('Received from')}</th><th>{t('Added by')}</th><th>{t('Note')}</th><th>{t('Date')}</th></tr></thead>
            <tbody>
              {rows.length === 0 && <Empty cols={5} />}
              {pageRows.map(r => (
                <tr key={r.id}>
                  <td className="num"><span className="money ok">{money(r.amount)}</span></td>
                  <td>{r.target ? <div className="cell-main"><b className="thin">{r.target}</b><small className="muted">{RL(r.target_role)}</small></div> : '-'}</td>
                  <td>{r.actor ? <div className="cell-main"><b className="thin">{r.actor}</b><small className="muted">{RL(r.actor_role)}</small></div> : '-'}</td>
                  <td>{r.remark || '-'}</td>
                  <td className="muted nowrap">{fmtDT(r.created_at)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {pager}
      </div>
      {pick && <PickMemberPop onClose={() => setPick(false)} onPick={m => { setPick(false); setPay(m); }} />}
      {pay && <PayPop row={pay} onClose={() => setPay(null)} onDone={reload} />}
    </>
  );
}

function PickMemberPop({ onClose, onPick }) {
  const [list, setList] = useState(null);
  const [id, setId] = useState('');
  // auto-blocked (payment due) members ka payment add ho sakta hai
  useEffect(() => { api.masters().then(l => setList(l.map(m => m.auto_block ? { ...m, status: 'active' } : m))).catch(x => { setList([]); toast(x.message, 'err'); }); }, []);
  const sel = (list || []).find(m => String(m.id) === String(id));
  return (
    <Modal open onClose={onClose} title={t('Payment from which member?')} sub={t('Choose a member, then enter the amount')} icon="rupee" size="sm">
      <div className="pop-body">
        <label>{t('Member')}</label>
        <Picker items={list || []} value={id} loading={!list} noun="Member" nouns="Members" placeholder={t('Choose a member…')} onChange={setId}
          countText={m => m.due != null ? <span className={m.due > 0 ? 'no' : 'ok'}>{money(m.due)}</span> : ''} />
        {sel && <p className="hint">{RL(sel.role)} · {t('Balance due')} <b>{money(sel.due)}</b></p>}
      </div>
      <div className="pop-foot">
        <button type="button" className="btn ghost" onClick={onClose}>{t('Cancel')}</button>
        <button type="button" className="btn" disabled={!sel || sel.status !== 'active'} onClick={() => onPick(sel)}>{t('Next')} <Icon n="next" s={15} /></button>
      </div>
    </Modal>
  );
}

/* ───────────────────────── Paid history ───────────────────────── */

function Paid() {
  const [rows, setRows] = useState([]); const [q, setQ] = useState('');
  const [loading, setLoading] = useState(true); const [doneQ, setDoneQ] = useState(null);
  const dq = useDebounced(q);
  const fetching = doneQ !== dq;
  useEffect(() => {
    api.paid(dq).then(setRows).catch(() => setRows([])).finally(() => { setLoading(false); setDoneQ(dq); });
  }, [dq]);
  const { rows: pageRows, pager } = usePaged(rows, dq);
  if (loading) return <Loader text="Loading paid history" />;
  return (
    <>
      <Head icon="badge" title={t('Paid History')} sub={t('Record of keys settled / removed')} tag={t('TOTAL {n}', { n: rows.length })}>
        <SearchBox value={q} onChange={setQ} placeholder={t('Search key…')} />
      </Head>
      <div className="card tcard">
        <Bar on={fetching} />
        <div className="tbl-wrap">
          <table>
            <thead><tr><th>{t('Key')}</th><th>{t('Seller')}</th><th>{t('Created under')}</th><th>{t('Date')}</th></tr></thead>
            <tbody>
              {rows.length === 0 && <Empty cols={4} />}
              {pageRows.map(r => (
                <tr key={r.id}><td><b className="key">{r.keycode}</b></td><td>{r.master || '-'}</td><td>{r.super_name || '-'}</td><td className="muted">{fmtDT(r.created_at)}</td></tr>
              ))}
            </tbody>
          </table>
        </div>
        {pager}
      </div>
    </>
  );
}

/* ───────────────────────── Date range picker ───────────────────────── */

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const WD = ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'];

function presets() {
  const x = new Date(); x.setHours(0, 0, 0, 0);
  const mon = addDays(x, -((x.getDay() + 6) % 7));
  return [
    ['Today', x, x],
    ['Yesterday', addDays(x, -1), addDays(x, -1)],
    ['Last 7 days', addDays(x, -6), x],
    ['Last 30 days', addDays(x, -29), x],
    ['This week', mon, x],
    ['This month', new Date(x.getFullYear(), x.getMonth(), 1), x],
    ['Last month', new Date(x.getFullYear(), x.getMonth() - 1, 1), new Date(x.getFullYear(), x.getMonth(), 0)],
  ].map(([l, a, b]) => [l, ymd(a), ymd(b)]);
}

function Month({ y, m, from, to, hover, setHover, pick, maxDay }) {
  const first = new Date(y, m, 1);
  const lead = (first.getDay() + 6) % 7;
  const days = new Date(y, m + 1, 0).getDate();
  const cells = [...Array(lead).fill(null), ...Array.from({ length: days }, (_, i) => ymd(new Date(y, m, i + 1)))];
  const end = to || (hover && from && hover >= from ? hover : null);
  const today = ymd(new Date());
  return (
    <div className="dr-month">
      <div className="dr-wd">{WD.map(w => <span key={w}>{w}</span>)}</div>
      <div className="dr-days">
        {cells.map((s, i) => {
          if (!s) return <span key={'b' + i} />;
          const isS = s === from, isE = s === end;
          const inR = from && end && s > from && s < end;
          const cls = ['dr-d', isS && 'start', isE && 'end', (isS || isE) && 'sel', inR && 'in', s === today && 'today', !to && hover && 'preview'].filter(Boolean).join(' ');
          return (
            <button type="button" key={s} className={cls} disabled={s > maxDay} onClick={() => pick(s)} onMouseEnter={() => setHover(s)}>
              <span>{+s.slice(8)}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

function DateRange({ from, to, onChange, allowAll }) {
  const [pos, setPos] = useState(null);
  const [draft, setDraft] = useState({ from, to });
  const [hover, setHover] = useState(null);
  const [view, setView] = useState(() => { const d = to ? parseYmd(to) : new Date(); return { y: d.getFullYear(), m: d.getMonth() - 1 }; });
  const trig = useRef(null), pop = useRef(null);
  const maxDay = ymd(new Date());
  const list = allowAll ? [['All time', '', ''], ...presets()] : presets();
  const active = list.find(p => p[1] === from && p[2] === to)?.[0];
  const draftActive = list.find(p => p[1] === (draft.from || '') && p[2] === (draft.to || ''))?.[0];

  useEffect(() => {
    if (!pos) return;
    const h = e => { if (!pop.current?.contains(e.target) && !trig.current?.contains(e.target)) setPos(null); };
    const k = e => e.key === 'Escape' && setPos(null);
    const rs = () => setPos(null);
    addEventListener('mousedown', h, true); addEventListener('keydown', k); addEventListener('resize', rs);
    return () => { removeEventListener('mousedown', h, true); removeEventListener('keydown', k); removeEventListener('resize', rs); };
  }, [pos]);

  const toggle = () => {
    if (pos) return setPos(null);
    const d = to ? parseYmd(to) : new Date();
    setDraft({ from, to }); setHover(null);
    setView({ y: d.getFullYear(), m: d.getMonth() - 1 });
    const r = trig.current.getBoundingClientRect();
    const w = Math.min(innerWidth - 16, 760);
    const left = Math.min(Math.max(8, r.left), innerWidth - w - 8);
    const below = innerHeight - r.bottom - 12;
    setPos(below < 380 && r.top > below ? { left, w, bottom: innerHeight - r.top + 6 } : { left, w, top: r.bottom + 6 });
  };
  const pick = s => {
    if (!draft.from || draft.to) setDraft({ from: s, to: null });
    else if (s < draft.from) setDraft({ from: s, to: null });
    else setDraft({ from: draft.from, to: s });
  };
  const apply = (a = draft.from, b = draft.to || draft.from) => { onChange(a, b); setPos(null); };
  const shift = n => setView(v => { const d = new Date(v.y, v.m + n, 1); return { y: d.getFullYear(), m: d.getMonth() }; });
  const m1 = new Date(view.y, view.m, 1), m2 = new Date(view.y, view.m + 1, 1);
  const canNext = ymd(m2) < maxDay.slice(0, 8) + '01';
  const nDays = draft.from && draft.to ? Math.round((parseYmd(draft.to) - parseYmd(draft.from)) / 864e5) + 1 : draft.from ? 1 : 0;

  return (
    <div className="dr">
      <button type="button" ref={trig} className={'dr-trigger' + (pos ? ' open' : '')} onClick={toggle}>
        <span className="dr-ico"><Icon n="cal" s={16} /></span>
        <span className="dr-val">
          <b>{from ? fmtDay(from) : t('All time')}</b>
          {from && from !== to && <><Icon n="next" s={13} /><b>{fmtDay(to)}</b></>}
        </span>
        {active && from && <span className="dr-chip">{t(active)}</span>}
        <span className={'dr-car' + (pos ? ' up' : '')}><Icon n="down2" s={15} /></span>
      </button>

      {pos && createPortal(
        <div className="dr-pop" ref={pop} style={{ left: pos.left, top: pos.top, bottom: pos.bottom, maxWidth: pos.w }}>
          <div className="dr-presets">
            <div className="dr-ph">{t('Quick select')}</div>
            {list.map(([l, a, b]) => (
              <button type="button" key={l} className={'dr-p' + (draftActive === l ? ' on' : '')}
                onClick={() => { setDraft({ from: a, to: b }); apply(a, b); }}>
                {t(l)}{draftActive === l && <Icon n="tick" s={14} />}
              </button>
            ))}
          </div>
          <div className="dr-main">
            <div className="dr-nav">
              <button type="button" className="pg" onClick={() => shift(-1)} aria-label="Previous month"><Icon n="prev" s={16} /></button>
              <div className="dr-titles">
                <b>{t(MONTHS[m1.getMonth()])} {m1.getFullYear()}</b>
                <b className="dr-t2">{t(MONTHS[m2.getMonth()])} {m2.getFullYear()}</b>
              </div>
              <button type="button" className="pg" disabled={!canNext} onClick={() => shift(1)} aria-label="Next month"><Icon n="next" s={16} /></button>
            </div>
            <div className="dr-months" onMouseLeave={() => setHover(null)}>
              <Month y={m1.getFullYear()} m={m1.getMonth()} from={draft.from} to={draft.to} hover={hover} setHover={setHover} pick={pick} maxDay={maxDay} />
              <div className="dr-m2"><Month y={m2.getFullYear()} m={m2.getMonth()} from={draft.from} to={draft.to} hover={hover} setHover={setHover} pick={pick} maxDay={maxDay} /></div>
            </div>
            <div className="dr-foot">
              <div className="dr-sum">
                <span className="dr-box">{draft.from ? fmtDay(draft.from) : t('Start date')}</span>
                <Icon n="next" s={13} />
                <span className={'dr-box' + (!draft.to ? ' wait' : '')}>{draft.to ? fmtDay(draft.to) : t('End date')}</span>
                {nDays > 0 && <small>{t('{n} days', { n: nDays })}</small>}
              </div>
              <div className="row">
                <button type="button" className="btn sm ghost" onClick={() => setPos(null)}>{t('Cancel')}</button>
                <button type="button" className="btn sm" disabled={!draft.from} onClick={() => apply()}>{t('Apply')}</button>
              </div>
            </div>
          </div>
        </div>,
        document.body,
      )}
    </div>
  );
}

/* ───────────────────────── Activity log ───────────────────────── */

function Activity({ me }) {
  const dev = me.role === 'developer';
  const [f, setF] = useState({ actor: '', action: '', from: ymd(addDays(new Date(), -6)), to: ymd(new Date()), q: '' });
  const [applied, setApplied] = useState(f);
  const [rows, setRows] = useState([]);
  const [people, setPeople] = useState([]);
  const [loading, setLoading] = useState(true);
  const [done, setDone] = useState(null);
  const busy = done !== applied;

  useEffect(() => { api.downline().then(setPeople).catch(() => setPeople([])); }, []);
  useEffect(() => {
    let off = false;
    const meId = people.find(p => p.me)?.id;
    const id = applied.actor === 'me' ? meId : (applied.actor || '');
    api.logs(id, { from: applied.from, to: applied.to, action: applied.action, q: applied.q, limit: 500 })
      .then(r => !off && setRows(r)).catch(x => { if (!off) { setRows([]); toast(x.message, 'err'); } })
      .finally(() => { if (!off) { setLoading(false); setDone(applied); } });
    return () => { off = true; };
  }, [applied, people]);

  const { rows: pageRows, pager } = usePaged(rows, applied);
  if (loading) return <Loader text="Loading activity" />;

  return (
    <>
      <Head icon="activity" title={t('Activity Log')} sub={t('Every action of every member, with IP and time')}>
        <IconBtn icon="refresh" tip={t('Refresh')} onClick={() => setApplied({ ...f })} disabled={busy} />
      </Head>
      <form className="card filters" onSubmit={e => { e.preventDefault(); setApplied({ ...f }); }}>
        <div><label>{t('Member')}</label><ActorPick people={people} value={f.actor} onChange={v => setF({ ...f, actor: v })} /></div>
        <div><label>{t('Action')}</label>
          <select className="inp" value={f.action} onChange={e => setF({ ...f, action: e.target.value })}>
            <option value="">{t('All actions')}</option>
            {ACT_OPTIONS.map(([k, l]) => <option key={k} value={k}>{t(l)}</option>)}
          </select>
        </div>
        <div><label>{t('Date')}</label><DateRange from={f.from} to={f.to} onChange={(from, to) => setF({ ...f, from, to })} /></div>
        <div className="grow"><label>{t('Search')}</label>
          <div className="field"><Icon n="search" s={15} /><input className="inp" placeholder={t('Name / key / note…')} value={f.q} onChange={e => setF({ ...f, q: e.target.value })} /></div>
        </div>
        <div className="f-btn"><button className="btn" disabled={busy}>{busy ? <>{t('Applying')} <Dots /></> : <><Icon n="search" s={15} /> {t('Apply')}</>}</button></div>
      </form>

      <div className="card tcard">
        <Bar on={busy} />
        <div className="tbl-wrap">
          <table>
            <thead><tr><th>{t('Time')}</th><th>{t('Member')}</th><th>{t('Activity')}</th><th>{t('Target')}</th><th>{t('Details')}</th>{dev && <th>IP</th>}</tr></thead>
            <tbody>
              {rows.length === 0 && <Empty cols={dev ? 6 : 5} text="No activity for this filter" />}
              {pageRows.map(l => (
                <tr key={l.id}>
                  <td className="mono nowrap">{(l.created_at || '').slice(11, 19)}<br /><small className="muted">{(l.created_at || '').slice(0, 10)}</small></td>
                  <td><div className="cell-main"><b>{l.actor || t('Unknown')}</b>{l.actor_role && <small><Badge tone="info">{RL(l.actor_role)}</Badge></small>}</div></td>
                  <td><span className={'act-chip ' + (ACT_TONE[l.action] || '')}><Icon n={ACT_ICON[l.action] || 'activity'} s={13} /> {t(ACT_LABEL[l.action] || l.action)}</span></td>
                  <td>{l.target_name ? <b className="mono">{l.target_name}</b> : '-'}{l.target_role && <small className="muted"> · {RL(l.target_role)}</small>}</td>
                  <td className="log">{l.note || '-'}</td>
                  {dev && <td className="mono">{l.ip || '-'}</td>}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {pager}
      </div>
    </>
  );
}

/* ───────────────────────── Results ───────────────────────── */

const ST_CLASS = s => {
  const x = (s || '').toLowerCase();
  if (x.includes('success') || (x.includes('booked') && !x.includes('not'))) return 'ok';
  if (x.includes('not booked')) return 'warn';
  return 'no';
};

/* Booking log: short preview in the table, full log in a popup */
const logSteps = s => String(s || '').replace(/^\s*\{\s*|\s*\}\s*$/g, '').split(/\s+(?=[A-Za-z]+-[\d[])/).filter(Boolean);

function LogCell({ text, onMore }) {
  if (!text) return <span className="muted">-</span>;
  const flat = String(text).replace(/^\s*\{\s*|\s*\}\s*$/g, '').replace(/\s+/g, ' ');
  const LIM = 48;
  const cut = flat.length > LIM;
  return (
    <p className="lg-p">
      {cut ? flat.slice(0, LIM).trimEnd() : flat}
      {cut && <>… <button type="button" className="lg-link" onClick={onMore}>{t('more')}</button></>}
    </p>
  );
}

/* Friendly date + time: "1st Dec" (Today/Yesterday) and "5:23 PM" */
const ordinal = n => n + (n % 100 >= 11 && n % 100 <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th');
const MON3 = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
function When({ s }) {
  if (!s) return <span className="muted">-</span>;
  const d = new Date(String(s).replace(' ', 'T'));
  if (isNaN(d)) return <span>{s}</span>;
  const k = String(s).slice(0, 10);
  const rel = k === ymd(new Date()) ? t('Today') : k === ymd(addDays(new Date(), -1)) ? t('Yesterday') : '';
  const h = d.getHours(), ap = h >= 12 ? 'PM' : 'AM';
  return (
    <div className="when">
      <span className="when-d">{rel || `${ordinal(d.getDate())} ${MON3[d.getMonth()]}`}{rel && <small>{ordinal(d.getDate())} {MON3[d.getMonth()]}</small>}</span>
      <span className="when-t">{h % 12 || 12}:{pad(d.getMinutes())}<em className={ap === 'AM' ? 'am' : 'pm'}>{ap}</em></span>
    </div>
  );
}

function ImgPop({ r, onClose }) {
  const src = `/api/result/${r.image}`;
  return (
    <Modal open onClose={onClose} title={t('Booking screenshot')} sub={`${r.keycode || '-'} · ${r.train_no || '-'} · ${fmtRoute(r.src_dest)} · ${fmtDT(r.created_at)}`} icon="ticket" size="img">
      <div className="img-body"><img src={src} alt="" /></div>
      <div className="pop-foot">
        <a className="btn ghost" href={src} download><Icon n="down" s={15} /> {t('Download')}</a>
        <button type="button" className="btn" onClick={onClose}>{t('Close')}</button>
      </div>
    </Modal>
  );
}

function LogPop({ r, onClose }) {
  const steps = logSteps(r.log_text);
  return (
    <Modal open onClose={onClose} title={t('Booking log')} sub={`${r.keycode || '-'} · ${r.train_no || '-'} · ${fmtRoute(r.src_dest)} · ${fmtDT(r.created_at)}`} icon="ticket">
      <div className="pop-body">
        <div className="lg-head">
          <Badge tone={ST_CLASS(r.status)}>{r.status || '-'}</Badge>
          <span>{r.gateway || '-'}</span>
          <span>PNR {r.pnr_time || '-'}</span>
        </div>
        <ol className="lg-steps">
          {steps.map((s, i) => {
            const m = s.match(/^([A-Za-z]+)-(.*)$/);
            return <li key={i}>{m ? <><b>{m[1]}</b><code>{m[2]}</code></> : <code>{s}</code>}</li>;
          })}
        </ol>
      </div>
      <div className="pop-foot">
        <button type="button" className="btn ghost" onClick={() => copyText(r.log_text, t('Copied!'))}><Icon n="copy" s={15} /> {t('Copy all')}</button>
        <button type="button" className="btn" onClick={onClose}>{t('Close')}</button>
      </div>
    </Modal>
  );
}

function Results({ me }) {
  const dev = me.role === 'developer';
  const today = ymd(new Date());
  const [f, setF] = useState({ from: today, to: today, q: '', status: '', gateway: '' });
  const [applied, setApplied] = useState(f);
  const [d, setD] = useState({ rows: [], total: 0, success_count: 0 });
  const [log, setLog] = useState(null);
  const [img, setImg] = useState(null);
  const [loading, setLoading] = useState(true);
  const [done, setDone] = useState(null);
  const busy = done !== applied;

  useEffect(() => {
    let off = false;
    api.results(applied).then(x => !off && setD(x)).catch(x => { if (!off) { setD({ rows: [], total: 0, success_count: 0 }); toast(x.message, 'err'); } })
      .finally(() => { if (!off) { setLoading(false); setDone(applied); } });
    return () => { off = true; };
  }, [applied]);
  const rows = Array.isArray(d.rows) ? d.rows : [];
  const { rows: pageRows, pager } = usePaged(rows, d);

  const csv = () => {
    const head = ['Time', 'Key', 'Train No', 'Route', 'Gateway', ...(dev ? ['IP'] : []), 'PNR Time', 'Log', 'Status'];
    const body = rows.map(r => [r.created_at, r.keycode, r.train_no, fmtRoute(r.src_dest), r.gateway, ...(dev ? [r.ip || ''] : []), r.pnr_time, r.log_text, r.status]);
    const txt = [head, ...body].map(a => a.map(x => `"${(x ?? '').toString().replace(/"/g, '""')}"`).join(',')).join('\n');
    const u = URL.createObjectURL(new Blob([txt], { type: 'text/csv' }));
    const a = document.createElement('a');
    a.href = u; a.download = `results-${applied.from}-to-${applied.to}.csv`; a.click();
    URL.revokeObjectURL(u);
  };

  if (loading) return <Loader text="Loading results" />;
  return (
    <>
      <Head icon="ticket" title={t('Booking History')} sub={t('Live booking activity of every user')}>
        <div className="mini-stats">
          <div className="mstat indigo"><span className="stat-ico"><Icon n="ticket" s={16} /></span><div><b>{num(d.total)}</b><small>{t('Total records')}</small></div></div>
          <div className="mstat green"><span className="stat-ico"><Icon n="check" s={16} /></span><div><b>{num(d.success_count)}</b><small>{t('Success')}</small></div></div>
          <div className="mstat pink"><span className="stat-ico"><Icon n="alert" s={16} /></span><div><b>{num(Math.max(0, (d.total || 0) - (d.success_count || 0)))}</b><small>{t('Other')}</small></div></div>
        </div>
        <IconBtn icon="csv" tip={t('Download CSV')} onClick={csv} />
        <IconBtn icon="refresh" tip={t('Refresh')} onClick={() => setApplied({ ...f })} disabled={busy} />
      </Head>
      <form className="card filters" onSubmit={e => { e.preventDefault(); setApplied({ ...f }); }}>
        <div><label>{t('Date')}</label>
          <DateRange from={f.from} to={f.to} onChange={(from, to) => { const nf = { ...f, from, to }; setF(nf); setApplied(nf); }} />
        </div>
        <div className="grow"><label>{t('Search')}</label><div className="field"><Icon n="search" s={15} /><input className="inp" placeholder={t('Key / Train / Route')} value={f.q} onChange={e => setF({ ...f, q: e.target.value })} /></div></div>
        <div><label>{t('Status')}</label>
          <select className="inp" value={f.status} onChange={e => setF({ ...f, status: e.target.value })}>
            <option value="">{t('All status')}</option>
            <option value="Success">Success</option>
            <option value="Booked">Booked</option>
            <option value="Not Booked">Not Booked</option>
            <option value="Payment Declined">Payment Declined</option>
            <option value="Fail">Fail</option>
          </select>
        </div>
        <div><label>{t('Gateway')}</label><input className="inp" placeholder={t('Gateway')} value={f.gateway} onChange={e => setF({ ...f, gateway: e.target.value })} /></div>
        <div className="f-btn"><button className="btn" disabled={busy}>{busy ? <>{t('Applying')} <Dots /></> : <><Icon n="search" s={15} /> {t('Apply')}</>}</button></div>
      </form>
      <div className="card tcard">
        <Bar on={busy} />
        <div className="tbl-wrap">
          <table>
            <thead><tr><th>{t('Key')}</th><th>{t('Train No')}</th><th>{t('Route')}</th><th>{t('Gateway')}</th>{dev && <th>IP</th>}<th>{t('PNR Time')}</th><th>{t('Log')}</th><th>{t('Image')}</th><th>{t('Status')}</th><th>{t('Time')}</th></tr></thead>
            <tbody>
              {rows.length === 0 && <Empty cols={dev ? 10 : 9} />}
              {pageRows.map(r => (
                <tr key={r.id}>
                  <td><b className="key">{r.keycode || '-'}</b></td>
                  <td>{r.train_no || '-'}</td>
                  <td className="route">{fmtRoute(r.src_dest)}</td>
                  <td>{r.gateway || '-'}</td>
                  {dev && <td className="mono">{r.ip || '-'}</td>}
                  <td>{r.pnr_time || '-'}</td>
                  <td className="logc"><LogCell text={r.log_text} onMore={() => setLog(r)} /></td>
                  <td>{r.image ? <button type="button" className="thumb-b" onClick={() => setImg(r)} title={t('View image')}><img className="thumb" src={`/api/result/${r.image}`} alt="" loading="lazy" /></button> : '-'}</td>
                  <td><Badge tone={ST_CLASS(r.status)}>{r.status || '-'}</Badge></td>
                  <td className="nowrap"><When s={r.created_at} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {pager}
      </div>
      {log && <LogPop r={log} onClose={() => setLog(null)} />}
      {img && <ImgPop r={img} onClose={() => setImg(null)} />}
    </>
  );
}

/* ───────────────────────── News (software popup) — developer only ───────────────────────── */

const NEWS_PALETTE = ['#F98C16', '#16A34A', '#2563EB', '#EA6C0A', '#7C3AED', '#0D9488', '#DB2777'];
let newsUid = 0;
const stripId = x => { const r = { ...x }; delete r._id; return r; };
const nid = () => 'n' + (++newsUid);
const blankItem = () => ({ _id: nid(), text: '', color: '', icon: '', bg: '', bold: false, blink: false, marquee: false, important: false, on: true, lead: '' });
const ICON_BASE = '/api/news_icons/';
const NIcon = ({ n, s = 18 }) => <img className="ni-img" src={ICON_BASE + n + '.png'} alt={n} width={s} height={s} />;

/* inline marks inside a line:  **bold**   and   [#FF0000]coloured text[/] */
function richText(s, icons = []) {
  const out = []; const re = /\*\*(.+?)\*\*|\[#([0-9A-Fa-f]{6})\](.+?)\[\/\]|:([a-z0-9_-]{1,30}):/g;
  let last = 0, m, k = 0;
  while ((m = re.exec(s))) {
    if (m[4] != null && !icons.includes(m[4])) continue;
    if (m.index > last) out.push(s.slice(last, m.index));
    if (m[1] != null) out.push(<b key={k++}>{m[1]}</b>);
    else if (m[2] != null) out.push(<span key={k++} style={{ color: '#' + m[2] }}>{m[3]}</span>);
    else out.push(<NIcon key={k++} n={m[4]} s={Math.round(18)} />);
    last = re.lastIndex;
  }
  if (last < s.length) out.push(s.slice(last));
  return out;
}

function NewsPreview({ s, items, icons }) {
  const shown = items.filter(i => i.on && i.text.trim());
  return (
    <div className="np">
      <div className="np-head">
        <span className="np-badge">!</span>
        <b>Express</b>
        <span className="np-chip">{s.chip || 'IMPORTANT MESSAGE'}</span>
        <span className="np-x">✕</span>
      </div>
      <div className="np-strip" />
      <div className="np-page">
        <div className="np-body" style={{ '--fs': s.size + 'px', '--lh': s.line + 'px', '--gap': s.gap + 'px', color: s.color }}>
          {shown.length === 0 && <div className="np-empty">{t('No lines yet — add a line on the left')}</div>}
          {shown.map((it, i) => {
            const ic = it.icon || NEWS_PALETTE[i % NEWS_PALETTE.length];
            return (
              <div key={it._id} className={'np-row' + (s.divider && i > 0 ? ' div' : '')} style={{ background: it.bg || undefined }}>
                {it.lead && icons.includes(it.lead) ? <span className="np-tile img"><NIcon n={it.lead} s={22} /></span> : <>
                  {s.list === 'check' && <span className="np-tile" style={{ color: ic, background: ic + '22' }}>✓</span>}
                  {s.list === 'number' && <span className="np-tile num" style={{ color: ic, background: ic + '22' }}>{i + 1}</span>}
                  {s.list === 'bullet' && <span className="np-dot" style={{ background: ic }} />}
                </>}
                <div className={'np-text' + (it.marquee ? ' mq' : '')} style={{ color: it.color || undefined, fontWeight: it.bold ? 700 : undefined }}>
                  {it.important && <em className="np-imp">IMPORTANT</em>}
                  <span className={(it.blink ? 'blink ' : '') + (it.marquee ? 'mq-in' : '')}>{richText(it.text, icons)}</span>
                </div>
              </div>
            );
          })}
        </div>
        <div className="np-cards">
          <div className="np-card wa"><span className="np-ci">💬</span><div><small>JOIN OFFICIAL</small><b>WHATSAPP CHANNEL</b><i>Phone se QR scan karo</i></div><span className="np-qr" /></div>
          <div className="np-card tg"><span className="np-ci">✈</span><div><small>JOIN OFFICIAL</small><b>TELEGRAM CHANNEL</b><i>Phone se QR scan karo</i></div><span className="np-qr" /></div>
        </div>
      </div>
    </div>
  );
}

function ColorPick({ value, onChange, label, allowClear = true, fallback = '#0F224E' }) {
  return (
    <label className={'cp' + (value ? ' set' : '')} title={label}>
      <input type="color" value={value || fallback} onChange={e => onChange(e.target.value.toUpperCase())} />
      <span className="cp-sw" style={{ background: value || 'transparent' }} />
      <span className="cp-l">{label}</span>
      {allowClear && value && <button type="button" className="cp-x" onClick={e => { e.preventDefault(); onChange(''); }} title={t('Use default')}>✕</button>}
    </label>
  );
}

function News() {
  const [s, setS] = useState(null);
  const [items, setItems] = useState([]);
  const [saved, setSaved] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [selColor, setSelColor] = useState('#DC2626');
  const [icons, setIcons] = useState([]);
  const [iconFor, setIconFor] = useState(null);
  const refs = useRef({});

  const load = useCallback(() => api.news().then(d => {
    setIcons(Array.isArray(d.icons) ? d.icons : []);
    const its = (d.items || []).map(x => ({ ...blankItem(), ...x, _id: nid() }));
    setS(d.settings); setItems(its); setErr('');
    setSaved(JSON.stringify({ s: d.settings, i: its.map(stripId) }));
  }).catch(x => setErr(x.message)), []);
  useEffect(() => { load(); }, [load]);

  if (!s && !err) return <Loader text="Loading news" />;
  if (!s) return <><Head icon="megaphone" title={t('News')} /><ErrBox msg={err} /></>;

  const dirty = JSON.stringify({ s, i: items.map(stripId) }) !== saved;
  const upd = (i, p) => setItems(l => l.map((x, j) => j === i ? { ...x, ...p } : x));
  const move = (i, d) => setItems(l => { const n = [...l]; const j = i + d; if (j < 0 || j >= n.length) return l; [n[i], n[j]] = [n[j], n[i]]; return n; });
  const wrap = (i, a, b) => {
    const el = refs.current[items[i]._id]; if (!el) return;
    const { selectionStart: x, selectionEnd: y, value } = el;
    if (x === y) { toast(t('Select some text in the line first'), 'info'); return; }
    upd(i, { text: value.slice(0, x) + a + value.slice(x, y) + b + value.slice(y) });
  };
  const insertIcon = (i, n) => {
    const el = refs.current[items[i]._id];
    const v = items[i].text, x = el ? el.selectionStart : v.length;
    const tok = ':' + n + ':';
    const sp = (x > 0 && v[x - 1] !== ' ' ? ' ' : '') + tok + ' ';
    upd(i, { text: v.slice(0, x) + sp + v.slice(x) });
    setIconFor(null);
    setTimeout(() => { if (el) { el.focus(); el.setSelectionRange(x + sp.length, x + sp.length); } }, 0);
  };
  const save = async () => {
    setBusy(true); setErr('');
    try {
      const r = await api.saveNews({ settings: s, items: items.map(stripId) });
      const its = (r.items || []).map(x => ({ ...blankItem(), ...x, _id: nid() }));
      setS(r.settings); setItems(its);
      setSaved(JSON.stringify({ s: r.settings, i: its.map(stripId) }));
      toast(t('News saved — the software will show it next time it opens'));
    } catch (x) { setErr(x.message); toast(x.message, 'err'); }
    setBusy(false);
  };

  return (
    <>
      <Head icon="megaphone" title={t('News')} sub={t('Lines shown in the Express software popup — edit, style and preview')}>
        {dirty && <span className="nw-dirty">{t('Unsaved changes')}</span>}
        <button className="btn ghost" disabled={!dirty || busy} onClick={load}><Icon n="reset" s={15} /> {t('Undo')}</button>
        <button className="btn" disabled={!dirty || busy} onClick={save}><Icon n="check" s={15} />{busy ? <>{t('Saving')} <Dots /></> : t('Save & publish')}</button>
      </Head>
      <ErrBox msg={err} />
      <div className="nw">
        <div className="nw-edit">
          <div className="card nw-set">
            <h3>{t('Look of the whole list')}</h3>
            <div className="nw-grid">
              <div><label>{t('List style')}</label>
                <div className="seg sm">
                  {[['check', '✓ ' + t('Ticks')], ['number', '1. ' + t('Numbers')], ['bullet', '• ' + t('Bullets')], ['none', t('None')]].map(([k, l]) => (
                    <button type="button" key={k} className={'seg-b' + (s.list === k ? ' on' : '')} onClick={() => setS({ ...s, list: k })}>{l}</button>
                  ))}
                </div>
              </div>
              <div><label>{t('Text size')} <b>{s.size}px</b></label><input type="range" min="11" max="22" value={s.size} onChange={e => setS({ ...s, size: +e.target.value })} /></div>
              <div><label>{t('Line height')} <b>{s.line}px</b></label><input type="range" min="16" max="44" value={s.line} onChange={e => setS({ ...s, line: +e.target.value })} /></div>
              <div><label>{t('Gap between lines')} <b>{s.gap}px</b></label><input type="range" min="0" max="40" value={s.gap} onChange={e => setS({ ...s, gap: +e.target.value })} /></div>
              <div><label>{t('Default text colour')}</label><ColorPick value={s.color} allowClear={false} label={s.color} onChange={v => setS({ ...s, color: v })} /></div>
              <div><label>{t('Header tag text')}</label><input className="inp" maxLength={30} value={s.chip} onChange={e => setS({ ...s, chip: e.target.value.toUpperCase() })} /></div>
              <div className="nw-chk"><label className="tgl"><input type="checkbox" checked={!!s.divider} onChange={e => setS({ ...s, divider: e.target.checked })} /><span />{t('Thin line between items')}</label></div>
            </div>
          </div>

          <div className="nw-tools">
            <span className="muted">{t('Select text inside a line, then:')}</span>
            <span className="nw-tip"><b>B</b> = {t('make bold')}</span>
            <label className="cp set small"><input type="color" value={selColor} onChange={e => setSelColor(e.target.value.toUpperCase())} /><span className="cp-sw" style={{ background: selColor }} /><span className="cp-l">{t('colour for selected text')}</span></label>
          </div>

          {items.map((it, i) => (
            <div key={it._id} className={'card nw-item' + (it.on ? '' : ' off')}>
              <div className="nw-top">
                <span className="nw-no" style={{ background: (it.icon || NEWS_PALETTE[i % NEWS_PALETTE.length]) + '22', color: it.icon || NEWS_PALETTE[i % NEWS_PALETTE.length] }}>{i + 1}</span>
                <input ref={el => { refs.current[it._id] = el; }} className="inp nw-text" value={it.text} maxLength={300} placeholder={t('Type the message line…')}
                  onChange={e => upd(i, { text: e.target.value })} />
                {it.lead && <span className="nw-lead" title={t('Line icon')}><NIcon n={it.lead} s={20} /></span>}
                <div className="nw-move">
                  <IconBtn icon="up" tip={t('Move up')} disabled={i === 0} onClick={() => move(i, -1)} />
                  <IconBtn icon="down2" tip={t('Move down')} disabled={i === items.length - 1} onClick={() => move(i, 1)} />
                  <IconBtn icon="trash" tone="d" tip={t('Delete line')} onClick={() => setItems(l => l.filter((_, j) => j !== i))} />
                </div>
              </div>
              <div className="nw-opts">
                <button type="button" className="fmt" title={t('Bold selected text')} onClick={() => wrap(i, '**', '**')}><b>B</b></button>
                <button type="button" className="fmt" title={t('Colour selected text')} onClick={() => wrap(i, `[${selColor}]`, '[/]')}><span className="fmt-c" style={{ background: selColor }} />A</button>
                <span className="ip-wrap">
                  <button type="button" className={'fmt' + (iconFor === it._id ? ' on' : '')} title={t('Insert an icon where the cursor is')} onClick={() => setIconFor(iconFor === it._id ? null : it._id)}>
                    {icons[0] ? <NIcon n={icons[0]} s={14} /> : '☺'} {t('Icon')} ▾
                  </button>
                  {iconFor === it._id && (
                    <div className="ip-pop" onMouseLeave={() => setIconFor(null)}>
                      <div className="ip-h">{t('Insert icon in text')}</div>
                      <div className="ip-grid">
                        {icons.map(n => <button type="button" key={n} title={n} onClick={() => insertIcon(i, n)}><NIcon n={n} s={24} /><small>{n}</small></button>)}
                      </div>
                      <div className="ip-h">{t('Line icon (instead of the tick)')}</div>
                      <div className="ip-grid">
                        <button type="button" className={!it.lead ? 'on' : ''} onClick={() => { upd(i, { lead: '' }); setIconFor(null); }}><span className="ip-def">✓</span><small>{t('Default')}</small></button>
                        {icons.map(n => <button type="button" key={n} className={it.lead === n ? 'on' : ''} onClick={() => { upd(i, { lead: n }); setIconFor(null); }}><NIcon n={n} s={24} /><small>{n}</small></button>)}
                      </div>
                      <p className="ip-tip">{t('To add more icons, put a .png file in the api/news_icons folder on the server.')}</p>
                    </div>
                  )}
                </span>
                <span className="nw-sep" />
                <ColorPick value={it.color} label={t('Text')} fallback={s.color} onChange={v => upd(i, { color: v })} />
                <ColorPick value={it.icon} label={t('Icon')} fallback={NEWS_PALETTE[i % NEWS_PALETTE.length]} onChange={v => upd(i, { icon: v })} />
                <ColorPick value={it.bg} label={t('Highlight')} fallback="#FFF7D6" onChange={v => upd(i, { bg: v })} />
                <span className="nw-sep" />
                {[['bold', t('Bold')], ['blink', t('Blink')], ['marquee', t('Moving')], ['important', t('Important tag')], ['on', t('Show')]].map(([k, l]) => (
                  <label key={k} className="tgl"><input type="checkbox" checked={!!it[k]} onChange={e => upd(i, { [k]: e.target.checked })} /><span />{l}</label>
                ))}
              </div>
            </div>
          ))}
          <button type="button" className="btn ghost nw-add" disabled={items.length >= 30} onClick={() => setItems(l => [...l, blankItem()])}><Icon n="plus" s={15} /> {t('Add line')}</button>
        </div>

        <div className="nw-prev">
          <div className="nw-ph"><Icon n="eye" s={15} /> {t('Live preview — this is how the software popup will look')}</div>
          <NewsPreview s={s} items={items} icons={icons} />
        </div>
      </div>
    </>
  );
}
