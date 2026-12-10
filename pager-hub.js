'use strict';
// Pager Hub (Update Pack 11): every pager of the dock on one page, its state, the Insights panel, a pop-up for each
// pager, its history, and the pick mode the Counter, the Waitlist and the Reservations open to give a pager.
//
// - The dock: 30 pagers (6 x 5) or 50 (10 x 5), and whether it is connected, from the main tablet's Android app
//   (RESTRODevice.pager.dock(), restro:pager-dock; ANDROID-BRIDGE.md). In a browser: 30, connected.
// - A pager belongs to an order (or a waitlist guest, a reservation) from Save / Pay until it is back in the dock
//   (the Counter and Bookings: restro:pager-docked). Paying never frees it.
// - The states (B): Free (in the dock) · In use · Not docked (with the kitchen screen only: the order Closed, paid and
//   marked ready, and the pager not back; a waitlist guest seated and the pager not back) · Out of use (marked broken)
//   · Missing (marked missing; only staff) · and Not reachable (an In use pager whose last buzz got no answer: a "!").
// - What happened to each pager (every buzz, from any app; Notify here; marked missing or broken, back in use, freed)
//   and the staff marks are kept in 'restro.pagers.v1', one record a pager, synced (SYNC.md).
// RestroPagers: the data, for the other apps (and buzzed(), which they call after every buzz). RestroPagerHub: the app,
// open() and pick().
(() => {
  const MIN = 60000, KEY = 'restro.pagers.v1';
  const dialog = document.getElementById('pager-dialog');

  // ---------- small helpers ----------
  function el(tag, props = {}, ...children) {
    const node = document.createElement(tag);
    for (const [key, value] of Object.entries(props)) {
      if (value == null || value === false) continue;
      if (key === 'class') node.className = value;
      else if (key === 'style') node.setAttribute('style', value);
      else if (key.startsWith('on')) node.addEventListener(key.slice(2), value);
      else node.setAttribute(key, value === true ? '' : value);
    }
    for (const child of children.flat(Infinity)) if (child != null && child !== false) node.append(child.nodeType ? child : document.createTextNode(String(child)));
    return node;
  }
  const icon = name => window.RestroFloorIcons?.svg(name) || document.createElement('span');
  function svgOf(box, inner, cls = '') {
    const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    s.setAttribute('viewBox', box); s.setAttribute('aria-hidden', 'true'); if (cls) s.setAttribute('class', cls); s.innerHTML = inner; return s;
  }
  const clock = t => { const d = new Date(t), h = d.getHours(); return `${h % 12 || 12}:${String(d.getMinutes()).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`; };
  const hm = t => { const d = new Date(t), h = d.getHours(); return `${h % 12 || 12}:${String(d.getMinutes()).padStart(2, '0')}`; }; // "8:09"
  const mins = ms => Math.max(0, Math.floor(ms / MIN));
  const timeOut = ms => { const m = mins(ms); return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, '0')} min`; };
  const firstOf = name => String(name || '').trim().split(/\s+/)[0] || '';
  const num = v => { const n = typeof v === 'string' ? Date.parse(v) : Number(v); return Number.isFinite(n) && n > 0 ? n : 0; };
  const dayKey = t => window.RestroSync?.dayOf?.(t) || window.RestroPrefs?.businessDay?.(t) || new Date(t).toDateString();
  const shopName = () => { const n = (localStorage.getItem('restro.restaurantName') || '').trim(); return n && n !== 'RESTAURANT NAME' ? n : ''; };
  const me = () => window.RestroStaff?.current?.name || '';
  const initials = name => String(name || '').trim().split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0]).join('').toUpperCase();
  const phoneWords = (p, code = '91') => { const d = String(p || '').replace(/\D/g, ''); return d.length === 10 ? `+${code || '91'} ${d.slice(0, 5)} ${d.slice(5)}` : d ? `+${code || '91'} ${d}` : ''; };
  const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
  const ordinal = n => `${n}${n % 10 === 1 && n % 100 !== 11 ? 'st' : n % 10 === 2 && n % 100 !== 12 ? 'nd' : n % 10 === 3 && n % 100 !== 13 ? 'rd' : 'th'}`;
  const TYPES = { 'dine-in': 'Dine-in', takeaway: 'Takeaway', delivery: 'Delivery', phone: 'Phone call', event: 'Event', online: 'Online' };
  const typeOf = o => TYPES[o.online === true ? 'online' : o.type] || '';
  const createdOf = o => num(o.createdAt) || num(o.savedAt) || num(o.paidAt);
  const uidOf = o => o.uid || `n${o.number}`;
  const no = n => String(n).padStart(4, '0');   // (an order's number as drawn: #1042, #0991)
  // how an order was paid, as Orders says it (the last payment's way)
  function paidBy(o) {
    const pays = Array.isArray(o.payments) ? o.payments.filter(p => p && Number(p.amount) > 0) : [], m = String(pays.at(-1)?.method || o.method || '');
    return /upi|qr/i.test(m) ? 'UPI' : /card/i.test(m) ? 'Card' : /cash/i.test(m) ? 'Cash' : { netbanking: 'Net banking', wallet: 'Wallet', swiggy: 'Swiggy', zomato: 'Zomato' }[m] || '';
  }
  const tableWord = id => { const n = window.RestroFloor?.tableName?.(id) || String(id).replace(/^T/, ''); return /^\d+$/.test(n) ? `T${n}` : n; };
  const tablesWord = ids => (ids || []).map(tableWord).join(' + ');

  // ---------- the dock (C1, C5): its size and whether it is connected ----------
  let dockInfo = null;
  function dock() {
    if (dockInfo) return dockInfo;
    let d = null; try { d = window.RESTRODevice?.pager?.dock?.(); } catch {}
    return { size: d?.size === 50 ? 50 : 30, connected: d ? d.connected !== false : true };
  }
  window.addEventListener('restro:pager-dock', e => {
    const d = e.detail || {}; dockInfo = { size: d.size === 50 ? 50 : 30, connected: d.connected !== false };
    refresh();
  });

  // ---------- the pagers' own records ----------
  const LOG_KINDS = ['buzz', 'notify', 'missing', 'broken', 'back', 'free', 'docked'];
  const cleanLog = list => (Array.isArray(list) ? list : []).filter(e => e && LOG_KINDS.includes(e.kind) && num(e.at)).map(e => ({ ...e, at: num(e.at) })).sort((a, b) => a.at - b.at).slice(-120);
  function cleanRec(r) {
    const n = Math.round(Number(r?.n)); if (!(n >= 1 && n <= 99)) return null;
    return { id: `pager-${n}`, n, status: r.status === 'missing' || r.status === 'broken' ? r.status : '', statusAt: num(r.statusAt), statusBy: typeof r.statusBy === 'string' ? r.statusBy.slice(0, 60) : '',
      was: r.was && typeof r.was === 'object' ? r.was : null, log: cleanLog(r.log) };
  }
  const loadRecs = () => { try { const a = JSON.parse(localStorage.getItem(KEY) || '[]'); return Array.isArray(a) ? a.map(cleanRec).filter(Boolean) : []; } catch { return []; } };
  let recs = loadRecs();
  const saveRecs = () => { try { localStorage.setItem(KEY, JSON.stringify(recs)); } catch {} window.RestroSync?.wrote?.(KEY); };
  const rec = n => recs.find(r => r.n === n) || null;
  function edit(n, fn) { let r = rec(n); if (!r) { r = cleanRec({ n }); recs.push(r); } fn(r); r.log = cleanLog(r.log); saveRecs(); }
  const note = (n, entry) => edit(n, r => { r.log.push({ at: Date.now(), ...entry }); });
  window.addEventListener('restro:data-changed', e => { if ((e.detail?.collections || []).includes('pagers')) recs = loadRecs(); refresh(); });

  // ---------- who has each pager now ----------
  // (orders: the Counter's, pagerOut while the order still has it; the waitlist and the reservations: Bookings')
  function holdersNow() {
    const map = new Map();
    const put = (n, h) => { const k = Math.round(Number(n)); if (!k) return; const was = map.get(k); if (!was || h.at >= was.at) map.set(k, h); };
    for (const o of window.RestroCounter?.orders?.() || []) if (o.pagerOut && o.pager) put(o.pager, { kind: 'order', o, at: num(o.pagerAt) || createdOf(o) });
    const B = window.RestroBookings;
    for (const p of B?.pagersOut?.() || []) {
      const b = p.kind === 'wait' ? B.waiting?.(p.id) : B.reservation?.(p.id); if (!b) continue;
      put(p.n, { kind: p.kind, b, at: num(b.pagerAt) || num(b.addedAt) || num(b.createdAt) });
    }
    return map;
  }
  // the kitchen screen (orders.js): an order is Closed once it is paid and the kitchen marked it ready (in either order)
  const closedAt = o => (o.paidAt && o.sentAt && o.kitchenDoneAt && !o.cancelledBy ? Math.max(num(o.paidAt), num(o.kitchenDoneAt)) : 0);
  // Every buzz of a pager from `from` to `to` (oldest first): this app's log (every app tells it, buzzed()), and what
  // the order or the booking kept of its own (from before the log)
  function buzzes(n, src, from = 0, to = Infinity) {
    const list = (rec(n)?.log || []).filter(e => e.kind === 'buzz' && e.at >= from && e.at <= to).map(e => ({ at: e.at, ok: e.ok !== false }));
    const own = [];
    if (src?.kind === 'order') { if (num(src.o.buzzedAt)) own.push({ at: num(src.o.buzzedAt), ok: true }); if (num(src.o.buzzFailedAt)) own.push({ at: num(src.o.buzzFailedAt), ok: false }); }
    else if (src?.b) for (const m of src.b.msgs || []) if (m.kind === 'buzz') own.push({ at: num(m.at), ok: m.ok !== false });
    for (const x of own) if (x.at >= from && x.at <= to && !list.some(l => Math.abs(l.at - x.at) < 5000)) list.push(x);
    return list.sort((a, b) => a.at - b.at);
  }
  const lastBuzz = (n, h) => buzzes(n, h, h?.at || 0).at(-1) || null;
  // not reachable since: the first of the failed buzzes after the last one that went
  function badSince(n, h) { const bz = buzzes(n, h, h?.at || 0); let i = bz.length; while (i > 0 && !bz[i - 1].ok) i--; return bz[i]?.at || 0; }
  // Every pager of the dock: { n, s: free | inuse | notdocked | broken | missing, bad (not reachable), h (holder),
  // since, who, line }. A staff mark older than the pager's holder (the pager was handed out again since) is over.
  function pagers(now = Date.now()) {
    const { size } = dock(), hs = holdersNow(), out = [];
    for (let n = 1; n <= size; n++) {
      const h = hs.get(n) || null, r = rec(n), mark = r?.status && !(h && h.at > r.statusAt) ? r.status : '';
      const p = { n, h, r, s: 'free', bad: false, since: 0, who: h ? (h.kind === 'order' ? `#${no(h.o.number)}` : firstOf(h.b.first)) : r?.was?.label || '', line: '' };
      if (mark === 'broken') { p.s = 'broken'; p.since = r.statusAt; p.who = ''; p.line = 'Broken'; }
      else if (mark === 'missing') { p.s = 'missing'; p.since = r.statusAt; p.line = 'Missing'; }
      else if (h) {
        const shut = h.kind === 'order' ? closedAt(h.o) : h.kind === 'wait' && h.b.status === 'seated' ? num(h.b.seatedAt) : 0;
        if (shut) { p.s = 'notdocked'; p.since = shut; p.line = `Not docked · ${mins(now - shut)} min`; }
        else {
          p.s = 'inuse'; p.since = h.at;
          const b = lastBuzz(n, h);
          if (b && !b.ok) { p.bad = true; p.line = 'Not reachable'; }
          else if (b) p.line = `Buzzed ${hm(b.at)}`;
          else p.line = h.kind === 'res' && num(h.b.at) > now ? clock(h.b.at) : `${mins(now - h.at)} min`;
        }
      } else p.who = '';
      out.push(p);
    }
    return out;
  }

  // ---------- doing things to a pager ----------
  const holderName = h => (h ? (h.kind === 'order' ? h.o.customer?.name || '' : [h.b.first, h.b.last].filter(Boolean).join(' ')) : '');
  const holderPhone = h => (h ? (h.kind === 'order' ? h.o.customer?.mobile || '' : h.b.phone || '') : '');
  const holderCode = h => (h ? (h.kind === 'order' ? h.o.customer?.code || '91' : h.b.code || '91') : '91');
  const phoneOf = p => holderPhone(p.h) || (p.h ? '' : p.r?.was?.phone || '');
  // Buzz (E5): through the paging transmitter, on every pager, in the dock or out. → true / false, null without the app
  async function buzz(p) {
    const pager = window.RESTRODevice?.pager;
    if (typeof pager?.buzz !== 'function') return null;
    if (p.h && p.h.kind !== 'order' && p.s !== 'missing') { const r = await window.RestroBookings?.buzz?.(p.h.b.id); if (r && !r.none) return r.ok !== false; }
    let ok = false; try { ok = (await pager.buzz(p.n)) !== false; } catch {}
    buzzed(p.n, ok);
    if (p.h?.kind === 'order') { const id = uidOf(p.h.o); if (ok) window.RestroCounter?.markBuzzed?.(id); else window.RestroCounter?.markBuzzFailed?.(id); }
    return ok;
  }
  // every buzz, from any app (Orders, Bookings, Home's card, here): kept for the pager's history and Insights
  function buzzed(n, ok, at = Date.now()) {
    n = Math.round(Number(n)); if (!(n >= 1 && n <= 99)) return;
    edit(n, r => { if (!r.log.some(e => e.kind === 'buzz' && Math.abs(e.at - at) < 1000)) r.log.push({ at, kind: 'buzz', ok: ok !== false }); });
    refresh();
  }
  // a text on the restaurant's channel (Settings › Messages & notifications): WhatsApp falling back to SMS, or SMS
  async function sendText(to, code, text, ref) {
    const d = window.RESTRODevice, sms = typeof d?.sms?.send === 'function', wa = typeof d?.whatsapp?.send === 'function';
    if (!sms && !wa) return { none: true };
    const send = async how => { try { return (await (how === 'whatsapp' ? d.whatsapp : d.sms).send({ to, code, text, ...ref })) !== false; } catch { return false; } };
    const ch = window.RestroPrefs?.get?.('readyMessage')?.send === 'whatsapp' && wa ? 'whatsapp' : sms ? 'sms' : 'whatsapp';
    let ok = await send(ch);
    if (!ok && ch === 'whatsapp' && sms) ok = await send('sms');
    return { ok };
  }
  // Notify (E5): the customer's phone, at once, no pop-up. With the pager still in use: the order's "ready" text (Orders'
  // own Notify) or "your table is ready" (Bookings'); with the pager not back (not docked, missing): "Hi ‹name›, please
  // return pager 20 to ‹restaurant›." → true / false, null without the app
  async function notify(p) {
    const phone = phoneOf(p); if (!phone) return false;
    const back = p.s === 'notdocked' || p.s === 'missing', name = holderName(p.h) || (p.h ? '' : p.r?.was?.name || ''), to = firstOf(name);
    let r;
    if (back) {
      const shop = shopName();
      r = await sendText(phone, p.h ? holderCode(p.h) : p.r?.was?.code || '91', `${to ? `Hi ${to}, ` : 'Hi, '}please return pager ${p.n}${shop ? ` to ${shop}` : ''}.`,
        p.h ? (p.h.kind === 'order' ? { order: p.h.o.uid } : { booking: p.h.b.id }) : {});
    } else if (p.h?.kind === 'order') r = await window.RestroOrders?.notify?.(uidOf(p.h.o));
    else if (p.h) r = await window.RestroBookings?.message?.('notify', p.h.b.id);
    if (!r || r.none) return null;
    note(p.n, { kind: 'notify', ok: r.ok !== false, what: back ? 'return' : 'ready', to });
    return r.ok !== false;
  }
  const holderSnap = p => (p.h ? { label: p.who, kind: p.h.kind, order: p.h.kind === 'order' ? p.h.o.number : null, uid: p.h.kind === 'order' ? p.h.o.uid || null : null, id: p.h.kind === 'order' ? null : p.h.b.id,
    name: holderName(p.h), phone: holderPhone(p.h), code: holderCode(p.h), type: p.h.kind === 'order' ? typeOf(p.h.o) : '', at: p.h.at, closed: p.h.kind === 'order' ? closedAt(p.h.o) : 0 } : p.r?.was || null);
  // (E7: no confirm and no toast) Mark missing · Mark broken · Back in use
  function mark(p, status) {
    const by = me(), at = Date.now();
    edit(p.n, r => { r.status = status; r.statusAt = at; r.statusBy = by; r.was = status === 'missing' ? holderSnap(p) : null; r.log.push({ at, kind: status || 'back', by }); });
  }
  // Free pager (TP1): as if it were docked: its order or guest lets it go (the Counter, Bookings). → when, for Undo
  function freePager(p) {
    const at = Date.now();
    window.dispatchEvent(new CustomEvent('restro:pager-docked', { detail: { number: p.n, at, by: 'hub' } }));
    note(p.n, { kind: 'free', by: me() });
    return at;
  }
  function unfree(n, at) {
    window.RestroCounter?.pagerUndock?.(n, at); window.RestroBookings?.pagerUndock?.(n, at);
    edit(n, r => { r.log = r.log.filter(e => !(e.kind === 'free' && e.at >= at)); });
  }
  // a pager docked: Free at once, a Missing one too (B)
  window.addEventListener('restro:pager-docked', e => {
    const n = Math.round(Number(e.detail?.number)); if (!(n >= 1 && n <= 99)) return;
    if (e.detail?.by !== 'hub') edit(n, r => { if (r.status === 'missing') { r.status = ''; r.statusAt = Date.now(); r.was = null; } r.log.push({ at: Date.now(), kind: 'docked' }); });
    setTimeout(refresh, 0);
  });

  // ---------- every time a pager went out, and today so far (C3.4) ----------
  // { n, at, back (0 while out), kind, o | b }: from the orders and the bookings
  function spells() {
    const out = [];
    for (const o of window.RestroCounter?.orders?.() || []) {
      if (!o.pager) continue; const at = num(o.pagerAt) || createdOf(o); if (!at) continue;
      out.push({ n: Math.round(Number(o.pager)), at, back: o.pagerOut ? 0 : num(o.pagerBackAt), kind: 'order', o });
    }
    const B = window.RestroBookings;
    for (const [kind, list] of [['wait', B?.waitlist?.() || []], ['res', B?.reservations?.() || []]]) for (const b of list) {
      if (!b.pager) continue; const at = num(b.pagerAt) || num(b.addedAt) || num(b.createdAt); if (!at) continue;
      out.push({ n: Math.round(Number(b.pager)), at, back: num(b.pagerBackAt), kind, b });
    }
    return out.filter(s => s.n);
  }
  function today(list, now = Date.now()) {
    const k = dayKey(now), all = spells().filter(s => dayKey(s.at) === k);
    const done = all.filter(s => s.back && s.back > s.at);
    const avg = done.length ? done.reduce((a, s) => a + (s.back - s.at), 0) / done.length : 0;
    // buzz to pick-up: from the last buzz to the pager back in the dock (the POS can't know when it was picked up)
    const waits = done.map(s => { const b = buzzes(s.n, s, s.at, s.back).at(-1); return b ? s.back - b.at : null; }).filter(v => v != null && v >= 0);
    const pick = waits.length ? waits.reduce((a, v) => a + v, 0) / waits.length : 0;
    const longest = list.filter(p => (p.s === 'inuse' || p.s === 'notdocked') && p.h).sort((a, b) => a.h.at - b.h.at)[0] || null;
    // pagers out in each hour of the day so far (out at any time in that hour), the last 10 hours
    const hours = [], first = all.length ? Math.min(...all.map(s => s.at)) : now, h0 = new Date(first); h0.setMinutes(0, 0, 0);
    for (let t = h0.getTime(); t <= now; t += 60 * MIN) hours.push({ t, n: all.filter(s => s.at < t + 60 * MIN && (!s.back || s.back >= t)).length });
    return { handed: all.length, avg, pick, longest: longest ? { n: longest.n, ms: now - longest.h.at } : null, hours: hours.slice(-10) };
  }

  // ---------- the app ----------
  const root = dialog ? el('div', { class: 'ph-root' }) : null;
  dialog?.append(root);
  // S: { mode: 'hub' | 'pick', pick: { from, onPick, onCancel, self, hub (hub mode from pick) } | null, pop: {...} | null }
  let S = null, toastNode = null, toastTimer = 0;
  const sent = new Map();   // `${n}:${kind}` → this session's last try (true / false), for the bar under the button

  function open() {
    if (!dialog) return;
    document.querySelectorAll('dialog[open]').forEach(d => { if (d !== dialog) d.close(); });
    S = { mode: 'hub', pick: null, pop: null };
    show();
  }
  // Pick mode (D): from the Counter, the Waitlist or the Reservations (over it). onPick(n, { moved: 'Order #1042' | null,
  // shared }) back in the source, onCancel() on ‹ Counter or Back. self: { order: uid } or { booking: id }, the source's
  // own. current: the pager on the source now (owner, 8 Dec 2026: the pager button always opens pick mode; that pager is
  // ticked, and Remove pager, onRemove(), takes it off), 0 for none.
  function pick({ from = 'Counter', onPick, onCancel, self = null, current = 0, onRemove = null } = {}) {
    if (!dialog) return false;
    S = { mode: 'pick', pick: { from, onPick, onCancel, self, hub: false, current: Math.round(Number(current)) || 0, onRemove }, pop: null };
    show();
    return true;
  }
  function show() {
    if (!dialog.open) dialog.showModal();
    render();
    dialog.querySelector('#pager-title')?.focus({ preventScroll: true });
  }
  function close() { S = null; clearTimeout(toastTimer); toastNode = null; if (dialog.open) dialog.close(); }
  function removePick() { const p = S?.pick; close(); p?.onRemove?.(p.current); }
  function leavePick(n, moved = null, shared = false) {
    const p = S?.pick; close();
    if (n) p?.onPick?.(n, { moved, shared }); else p?.onCancel?.();
  }
  // Back: the pop-up (the history back to its pager, a pager opened from See all back to the list), hub mode back to
  // picking, picking back to the source; the hub itself: false (the system takes it Home)
  function goBack() {
    if (!dialog?.open || !S) return false;
    if (S.pop) { S.pop = S.pop.back || null; render(); return true; }
    if (S.mode === 'pick' && S.pick.hub) { S.pick.hub = false; render(); return true; }
    if (S.mode === 'pick') { leavePick(0); return true; }
    return false;
  }
  function refresh() { if (dialog?.open && S) render(); }
  if (dialog) {
    dialog.addEventListener('cancel', e => { e.preventDefault(); if (!goBack()) document.querySelector('#system-home')?.click(); });
    dialog.addEventListener('close', () => { clearTimeout(toastTimer); toastNode = null; });
    window.addEventListener('restro:close-popups', () => { if (dialog.open && S?.pop) { S.pop = null; render(); } });
    window.addEventListener('restro:bookings-changed', refresh);
    setInterval(() => { if (dialog.open && S && document.activeElement?.tagName !== 'INPUT') render(); }, 30000);
    document.fonts?.ready?.then?.(refresh);
    // (C4) a pager tapped on the NFC spot while Pager Hub is open: its pop-up (picking: picks it)
    window.addEventListener('restro:pager-tapped', e => {
      if (!dialog.open || !S) return;
      const n = Math.round(Number(e.detail?.number)); if (!(n >= 1 && n <= dock().size)) return;
      const p = pagers().find(x => x.n === n); if (!p) return;
      if (S.mode === 'pick' && !S.pick.hub) { if (offText(n) && n !== S.pick.current) say({ t: offText(n) }); else tapPick(p); return; }
      S.pop = { kind: 'pager', n }; render();
    });
  }
  // the toast (F2): bottom centre, 2 seconds; with Undo 4 seconds (Update Pack 13: every Undo message in every app stays 4
  // seconds; "Pager 3 is free · Undo" was 2)
  function say(m) {
    clearTimeout(toastTimer);
    toastNode = el('div', { class: 'ph-toast', role: 'status' }, el('span', {}, m.t),
      m.undo ? el('button', { type: 'button', onclick: () => { clearTimeout(toastTimer); toastNode?.remove(); toastNode = null; m.undo(); } }, 'Undo') : null);
    root.querySelector('.ph-toast')?.remove(); root.append(toastNode);
    toastTimer = setTimeout(() => { toastNode?.remove(); toastNode = null; }, m.ms || (m.undo ? 4000 : 2000));
  }

  // ---------- drawing ----------
  const STATE = { free: 'Free', inuse: 'In use', notdocked: 'Not docked', broken: 'Out of use', missing: 'Missing' };
  function render() {
    if (!S || !root) return;
    const now = Date.now(), list = pagers(now), d = dock(), picking = S.mode === 'pick' && !S.pick.hub;
    const noFree = S.mode === 'pick' && !list.some(p => p.s === 'free');
    const bar = !d.connected ? line('red', 'Pager dock not connected', 'Please connect it')
      : S.mode === 'pick' && S.pick.hub ? hubBar() : noFree ? line('red', 'No free pagers right now', 'Tap a pager in use to move it to this order') : null;
    const focus = document.activeElement?.closest?.('.ph-root') ? document.activeElement.dataset.f : null;
    root.className = `ph-root d${d.size}${picking ? ' pick' : ''}${bar ? ' bar' : ''}${d.connected ? '' : ' off'}`;
    root.replaceChildren(...[bar, top(list, picking, noFree), el('div', { class: 'ph-grid', role: 'list', 'aria-label': 'Pagers' }, list.map(p => tile(p, picking, noFree, now))),
      insights(list, now), S.pop ? popLayer(list, now) : null, toastNode].filter(Boolean));
    fit();
    if (focus) root.querySelector(`[data-f="${focus}"]`)?.focus({ preventScroll: true });
  }
  // (C3.4) the Insights panel keeps to its height: the chart goes first when it's busy, then Today's second row (and
  // picking with a busy panel, Today keeps its first row only, as PK4 draws it on both docks)
  function fit() {
    const ins = root.querySelector('.ph-ins'); if (!ins || !dialog.open) return;
    const over = () => ins.scrollHeight > ins.clientHeight + 1;
    if (over()) ins.classList.add('busy');
    if (over() || (S.mode === 'pick' && !S.pick.hub && ins.classList.contains('busy'))) ins.classList.add('tight');
  }
  const line = (cls, b, rest) => el('p', { class: `ph-line ${cls}`, role: 'status' }, el('i', { class: 'ph-dot', 'aria-hidden': 'true' }), el('b', {}, b), el('span', {}, rest));
  function hubBar() {
    return el('div', { class: 'ph-line blue', role: 'status' }, el('i', { class: 'ph-dot', 'aria-hidden': 'true' }), el('b', {}, 'Picking a pager for an order'),
      el('span', {}, `${S.pick.from} · waiting for a pager`),
      el('button', { type: 'button', class: 'ph-backpick', 'data-f': 'backpick', onclick: () => { S.pick.hub = false; render(); } }, icon('chevron-left'), 'Back to picking'));
  }
  const appIcon = () => el('img', { class: 'ph-app-ic', src: 'assets/app-icons/pager-hub.webp', alt: '', draggable: 'false' });
  const homeIcon = () => svgOf('0 0 24 24', '<path d="M4.5 11.2 L12 4.6 L19.5 11.2 V18.4 a1.6 1.6 0 0 1 -1.6 1.6 H14.6 V15.4 a2.6 2.6 0 0 0 -5.2 0 V20 H6.1 a1.6 1.6 0 0 1 -1.6 -1.6 Z"/>');
  const historyIcon = () => svgOf('0 0 24 24', '<path d="M3 12a9 9 0 1 0 2.64-6.36L3 8.27"/><path d="M3 3.5v4.8h4.8"/><path d="M12 7.5V12l3 2"/>', 'ph-hist-ic');
  function top(list, picking, noFree) {
    const back = S.mode === 'pick'
      ? el('button', { type: 'button', class: 'ph-back', 'data-f': 'back', onclick: () => leavePick(0) }, icon('chevron-left'), S.pick.from)
      : el('button', { type: 'button', class: 'ph-home', 'aria-label': 'Home', title: 'Home', onclick: () => document.querySelector('#system-home')?.click() }, homeIcon());
    if (picking) {
      return el('header', { class: 'ph-top pick' }, back,
        el('div', { class: 'ph-tt' }, el('h2', { id: 'pager-title', tabindex: '-1' }, 'Pick a pager for this order'), noFree ? null : el('span', { class: 'ph-sub' }, 'Free pagers are highlighted')),
        el('div', { class: 'ph-tacts' },
          S.pick.current ? el('button', { type: 'button', class: 'ph-rmpg', 'data-f': 'rmpg', onclick: removePick }, 'Remove pager') : null,
          el('button', { type: 'button', class: 'ph-hubmode', 'data-f': 'hubmode', onclick: () => { S.pick.hub = true; render(); } }, appIcon(), 'Open hub mode')));
    }
    const count = s => list.filter(p => (s === 'bad' ? p.bad : p.s === s)).length;
    const lg = (cls, label, n) => el('span', { class: `ph-lg ${cls}` }, cls === 'bad' ? el('i', { class: 'ph-bang', 'aria-hidden': 'true' }, '!') : el('i', { class: 'ph-sw', 'aria-hidden': 'true' }), label, el('b', {}, String(n)));
    return el('header', { class: 'ph-top' }, back, appIcon(), el('h2', { id: 'pager-title', tabindex: '-1' }, 'Pager Hub'),
      el('div', { class: 'ph-legend' }, lg('free', 'Free', count('free')), lg('inuse', 'In use', count('inuse')), lg('notdocked', 'Not docked', count('notdocked')),
        lg('broken', 'Out of use', count('broken')), lg('missing', 'Missing', count('missing')), lg('bad', 'Not reachable', count('bad'))));
  }
  function tile(p, picking, noFree, now) {
    const off = p.s === 'broken' || p.s === 'missing';
    // (PK2: the pager asked about stands out under the question, as drawn)
    const cur = picking && S.pick.current === p.n;
    const fade = !picking || cur ? '' : off ? ' fade more' : (p.s === 'inuse' || p.s === 'notdocked') && !noFree && !(S.pop?.kind === 'move' && S.pop.n === p.n) ? ' fade' : '';
    const lines = p.s === 'free' ? [] : p.s === 'notdocked' && dock().size === 50 ? [p.who, 'Not docked', `${mins(now - p.since)} min`] : [p.who, p.line];
    return el('button', { type: 'button', role: 'listitem', 'data-f': `t${p.n}`, class: `ph-t ${p.s}${p.bad ? ' bad' : ''}${picking && p.s === 'free' && !cur ? ' go' : ''}${cur ? ' cur' : ''}${fade}`,
      'aria-label': `Pager ${p.n}, ${STATE[p.s]}${p.bad ? ', not reachable' : ''}${p.who ? `, ${p.who}` : ''}`, 'aria-disabled': picking && off ? 'true' : null, onclick: () => tapTile(p, picking) },
      el('b', { class: 'ph-no' }, String(p.n)),
      lines.length ? el('span', { class: 'ph-tl' }, lines.map(l => el('span', {}, l || ' '))) : null,
      p.bad ? el('i', { class: 'ph-bang', 'aria-hidden': 'true' }, '!') : cur ? el('i', { class: 'ph-tick', 'aria-hidden': 'true' }, icon('check')) : null);
  }
  function tapTile(p, picking) {
    if (S.mode === 'pick' && (picking || p.s === 'free')) { tapPick(p); return; }
    S.pop = { kind: 'pager', n: p.n }; render();
  }
  // (D4, D5) a free pager: given at once; one in use or not docked: asks first; out of use or missing: nothing. The
  // source's own pager (the one ticked, or the order on screen saved with it): kept, back at once.
  function tapPick(p) {
    if (p.s === 'broken' || p.s === 'missing') return;
    if (p.n === S.pick.current) { leavePick(p.n); return; }
    const self = S.pick.self, mine = p.h && self && (p.h.kind === 'order' ? self.order && uidOf(p.h.o) === self.order : self.booking && p.h.b.id === self.booking);
    if (p.s === 'free' || mine) { leavePick(p.n); return; }
    S.pop = { kind: 'move', n: p.n }; render();
  }

  // ---------- Insights (C3) ----------
  function insights(list, now) {
    const needs = needsYou(list), missing = list.filter(p => p.s === 'missing'), T = today(list, now);   // (missing: by pager, as drawn)
    const free = list.filter(p => p.s === 'free').length, outN = list.filter(p => p.s === 'inuse' || p.s === 'notdocked').length;
    const openPop = pop => { S.pop = pop; render(); };
    // (C3.4: the chart goes when the panel is busy: a See all in it, Needs you or Missing)
    return el('aside', { class: `ph-ins${needs.length > 4 || missing.length > 1 ? ' busy' : ''}`, 'aria-labelledby': 'ph-ins-h' },
      el('h3', { id: 'ph-ins-h' }, 'Insights'),
      el('div', { class: 'ph-counts' }, cnt('green', free, 'free now'), cnt('blue', outN, 'out now'), cnt('red', needs.length, 'need you')),
      needs.length ? el('p', { class: 'ph-cap' }, 'Needs you') : null,
      needs.length ? el('div', { class: 'ph-needs' }, needs.slice(0, 4).map(x => needRow(x, now)),
        needs.length > 4 ? el('button', { type: 'button', class: 'ph-more', onclick: () => openPop({ kind: 'needs' }) }, `+${needs.length - 4} more · `, el('b', {}, 'See all')) : null) : null,
      missing.length ? el('p', { class: `ph-cap miss${needs.length > 4 ? ' after' : ''}` }, 'Missing', el('span', {}, 'marked by staff')) : null,
      missing.length === 1 ? missRow(missing[0]) : missing.length ? missSummary(missing) : null,
      el('div', { class: 'ph-today' },
        el('p', { class: 'ph-cap' }, 'Today so far'),
        el('div', { class: 'ph-stats' },
          stat(String(T.handed), 'pagers handed out'), stat(T.avg ? timeOut(T.avg) : '—', 'average time out'),
          stat(T.pick ? pickWords(T.pick) : '—', 'buzz to pick-up'), stat(T.longest ? `#${T.longest.n} · ${timeOut(T.longest.ms)}` : '—', 'longest out now')),
        chart(T.hours)));
  }
  const cnt = (cls, n, label) => el('div', { class: `ph-cnt ${cls}` }, el('b', {}, String(n)), el('span', {}, label));
  const stat = (b, s) => el('div', { class: 'ph-stat' }, el('b', {}, b), el('span', {}, s));
  const pickWords = ms => { const s = Math.round(ms / 1000), m = Math.floor(s / 60); return m ? (s % 60 ? `${m} min ${s % 60} s` : `${m} min`) : `${s} s`; };
  function chart(hours) {
    if (!hours.length) return null;
    const max = Math.max(1, ...hours.map(h => h.n)), cur = hours.at(-1), h12 = t => String(new Date(t).getHours() % 12 || 12);
    return el('div', { class: 'ph-chart' },
      el('p', { class: 'ph-cap' }, 'Pagers out by hour', el('span', {}, `now ${h12(cur.t)} ${new Date(cur.t).getHours() < 12 ? 'AM' : 'PM'} · ${cur.n}${cur.n >= max && hours.length > 1 ? ', busiest today' : ''}`)),
      el('div', { class: 'ph-bars', 'aria-hidden': 'true' }, hours.map((h, i) => el('i', { class: i === hours.length - 1 ? 'now' : null, style: `height:${Math.max(5, h.n / max * 100).toFixed(1)}%` }))),
      el('div', { class: 'ph-hrs', 'aria-hidden': 'true' }, hours.map(h => el('span', {}, h12(h.t)))));
  }
  // (C3.2) Not reachable first, then Not docked; oldest first
  function needsYou(list) {
    const bad = list.filter(p => p.bad).map(p => ({ p, kind: 'bad', at: badSince(p.n, p.h) || p.since }));
    const out = list.filter(p => p.s === 'notdocked').map(p => ({ p, kind: 'out', at: p.since }));
    return [...bad.sort((a, b) => a.at - b.at), ...out.sort((a, b) => a.at - b.at)];
  }
  function needWords(x, now, all) {
    const p = x.p, h = p.h;
    const title = h.kind === 'order' ? `Order #${no(h.o.number)}` : `${firstOf(h.b.first) || 'Guest'} · ${h.kind === 'wait' ? 'Waitlist' : 'Reservation'}`;
    if (x.kind === 'bad') {
      const failed = buzzes(p.n, h, x.at).filter(b => !b.ok).map(b => clock(b.at));
      return { title, sub: all ? `Not reachable · buzzed ${failed.join(', ')}` : `Not reachable · ${clock(x.at)}` };
    }
    const where = h.kind === 'order' ? 'Closed' : `Seated${h.b.tables?.length ? ` at ${tablesWord(h.b.tables)}` : ''}`;
    return { title, sub: `${where} · not docked ${mins(now - p.since)} min` };
  }
  function needRow(x, now, all = false) {
    const w = needWords(x, now, all), p = x.p, openIt = () => { S.pop = { kind: 'pager', n: p.n, back: all ? S.pop : null }; render(); };
    const act = x.kind === 'bad'
      ? el('button', { type: 'button', class: 'ph-b solidred sm', onclick: e => { e.stopPropagation(); doBuzz(p); } }, el('span', {}, 'Buzz again'))
      : el('button', { type: 'button', class: 'ph-b blue sm', onclick: e => { e.stopPropagation(); openIt(); } }, el('span', {}, 'Find'));
    return el('div', { class: `ph-need${all ? ' all' : ''}`, role: 'button', tabindex: '0', 'aria-label': `Pager ${p.n}, ${w.title}, ${w.sub}`, onclick: openIt, onkeydown: e => { if (e.key === 'Enter') openIt(); } },
      el('i', { class: 'ph-badge red' }, String(p.n)), el('div', { class: 'ph-nt' }, el('b', {}, w.title), el('span', {}, w.sub)), act);
  }
  // who a missing pager was with: "‹customer› · +91 9xxxx xxxxx", "‹customer› · walk-in"; "Order #1022 · marked missing 8:05 PM"
  function missWho(p) {
    const name = holderName(p.h) || p.r?.was?.name || '', phone = phoneOf(p), code = p.h ? holderCode(p.h) : p.r?.was?.code;
    const order = p.h?.kind === 'order' ? p.h.o.number : p.r?.was?.order;
    return { name, phone, title: [name || (order ? `Order #${no(order)}` : firstOf(p.h?.b?.first) || `Pager ${p.n}`), phone ? phoneWords(phone, code) : 'walk-in'].join(' · '),
      sub: `${order ? `Order #${no(order)} · ` : p.h && p.h.kind !== 'order' ? `${p.h.kind === 'wait' ? 'Waitlist' : 'Reservation'} · ` : ''}marked missing ${clock(p.since)}` };
  }
  function missRow(p, all = false) {
    const w = missWho(p), openIt = () => { S.pop = { kind: 'pager', n: p.n, back: all ? S.pop : null }; render(); };
    return el('div', { class: `ph-miss${all ? ' all' : ''}`, role: 'button', tabindex: '0', 'aria-label': `Pager ${p.n}, ${w.title}`, onclick: openIt, onkeydown: e => { if (e.key === 'Enter') openIt(); } },
      el('i', { class: 'ph-badge grey' }, String(p.n)), el('div', { class: 'ph-nt' }, el('b', {}, w.title), el('span', {}, w.sub)),
      el('div', { class: 'ph-acts' }, sendBtn('Notify', p, 'notify', !w.phone, true), all ? sendBtn('Buzz', p, 'buzz', false, true) : null));
  }
  function missSummary(list) {
    const names = list.map(p => firstOf(missWho(p).name) || `#${p.n}`), openIt = () => { S.pop = { kind: 'missing' }; render(); };
    return el('div', { class: 'ph-miss sum', role: 'button', tabindex: '0', onclick: openIt, onkeydown: e => { if (e.key === 'Enter') openIt(); } },
      el('i', { class: 'ph-badge grey' }, String(list.length)),
      el('div', { class: 'ph-nt' }, el('b', {}, `${list.length} missing`), el('span', {}, `${names.join(', ')} · pagers ${list.map(p => p.n).join(', ')}`)),
      el('button', { type: 'button', class: 'ph-b blue sm', onclick: e => { e.stopPropagation(); openIt(); } }, el('span', {}, 'See all')));
  }
  // Notify / Buzz (E5): light blue; under the word the bar: green sent, red failed, none before a try (the pop-ups'
  // buttons; the lists' small ones have none, as drawn). Greyed (no reason given) without a phone number.
  function sendBtn(label, p, kind, off = false, sm = false) {
    const last = off || sm ? null : lastSend(p, kind);
    return el('button', { type: 'button', class: `ph-b blue${sm ? ' sm' : ''}`, disabled: off || null, onclick: e => { e.stopPropagation(); if (kind === 'buzz') doBuzz(p); else doNotify(p); } },
      el('span', {}, label, last == null ? null : el('i', { class: `ph-sent${last ? '' : ' no'}`, 'aria-label': last ? 'sent' : 'failed' })));
  }
  // the last try since the pager went out with its holder (a missing one: since then too); Notify: this app's own
  function lastSend(p, kind) {
    const k = `${p.n}:${kind}`; if (sent.has(k)) return sent.get(k);
    const from = p.h?.at || (p.s === 'free' || p.s === 'broken' ? lastBackAt(p.n) : p.r?.was?.at || p.since || 0);
    if (kind === 'buzz') { const b = buzzes(p.n, p.h, from).at(-1); return b ? b.ok : null; }
    const m = [...(p.r?.log || [])].reverse().find(e => e.kind === 'notify' && e.at >= from);
    return m ? m.ok !== false : null;
  }
  const lastBackAt = n => Math.max(0, ...spells().filter(s => s.n === n && s.back).map(s => s.back), ...(rec(n)?.log || []).filter(e => e.kind === 'docked' || e.kind === 'free').map(e => e.at));
  async function doBuzz(p) {
    const ok = await buzz(p);
    if (ok == null) { say({ t: 'Pagers start with the RESTRO Android app' }); return; }
    sent.set(`${p.n}:buzz`, ok); render();
  }
  async function doNotify(p) {
    const ok = await notify(p);
    if (ok == null) { say({ t: 'Texting starts with the RESTRO Android app' }); return; }
    sent.set(`${p.n}:notify`, ok); render();
  }

  // ---------- the pop-ups (E): one size, 840 x 720, the buttons pinned to the bottom ----------
  function popLayer(list, now) {
    const pop = S.pop, p = list.find(x => x.n === pop.n);
    const box = pop.kind === 'needs' ? needsPop(list, now) : pop.kind === 'missing' ? missingPop(list) : !p ? null
      : pop.kind === 'move' ? movePop(p, now) : pop.kind === 'history' ? historyPop(p, now) : pagerPop(p, now);
    if (!box) { S.pop = null; return null; }
    return el('div', { class: 'ph-scrim', onclick: e => { if (e.target === e.currentTarget) { S.pop = null; render(); } } }, box);
  }
  const xBtn = () => el('button', { type: 'button', class: 'ph-x', 'aria-label': 'Close', onclick: () => { S.pop = null; render(); } }, icon('x'));
  const bigTile = p => el('i', { class: `ph-pt ${p.s}${p.bad ? ' bad' : ''}`, 'aria-hidden': 'true' }, String(p.n), p.bad ? el('b', { class: 'ph-bang' }, '!') : null);
  function pagerPop(p, now) {
    const body = popBody(p, now), cap = body.note ? 5 : 7;
    return el('div', { class: 'ph-pop', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'ph-pop-t' },
      el('div', { class: 'ph-pop-h' }, bigTile(p),
        el('div', { class: 'ph-pop-t' }, el('h3', { id: 'ph-pop-t' }, `Pager ${p.n}`), el('span', { class: `ph-st ${p.bad ? 'bad' : p.s}` }, p.bad ? 'Not reachable' : STATE[p.s])),
        el('button', { type: 'button', class: 'ph-b blue hist', onclick: () => { S.pop = { kind: 'history', n: p.n, day: 0, date: 0, back: S.pop }; render(); } }, historyIcon(), el('span', {}, 'Pager history')), xBtn()),
      el('div', { class: 'ph-who' }, el('b', {}, body.who[0]), body.who[1] ? el('span', {}, body.who[1]) : null),
      el('div', { class: 'ph-info' }, body.info.map(([s, b]) => el('div', { class: 'ph-ib' }, el('span', {}, s), el('b', {}, b)))),
      el('p', { class: 'ph-cap' }, body.cap),
      el('div', { class: 'ph-tml' }, body.lines.slice(0, cap).map(l => el('div', { class: 'ph-tl-row' }, el('span', {}, l.at ? clock(l.at) : '—'), el('span', {}, l.text)))),
      body.note ? el('p', { class: 'ph-pnote' }, body.note) : null,
      el('div', { class: `ph-btns n${body.btns.length}` }, body.btns));
  }
  function orderWords(o) {
    const pay = o.paidAt ? `Paid${paidBy(o) ? ` · ${paidBy(o)}` : ''}` : 'Not paid';
    if (closedAt(o)) return `Closed · ${pay}`;
    return ['Open', o.kitchenDoneAt ? 'Ready' : o.sentAt ? 'In kitchen' : '', pay].filter(Boolean).join(' · ');
  }
  // the log's own lines on a holder's timeline: Notify (what was sent) and the staff marks
  function logLines(p, from) {
    const L = [];
    for (const e of p.r?.log || []) {
      if (e.at < from) continue;
      if (e.kind === 'notify' && (e.what === 'return' || p.h?.kind === 'order')) L.push({ at: e.at, text: `Notified ${e.to || 'the customer'} · "${e.what === 'return' ? `Please return pager ${p.n}` : `Your order #${no(p.h.o.number)} is ready`}"${e.ok === false ? ' · didn’t go' : ''}` });
      if (e.kind === 'missing' || e.kind === 'broken') L.push({ at: e.at, text: `Marked ${e.kind}${e.by ? ` by ${initials(e.by)}` : ''}` });
    }
    return L;
  }
  // "This order" (E3), newest first, a line still waiting on top
  function orderLines(p) {
    const o = p.h.o, L = [], placed = createdOf(o), out = p.h.at, later = placed && out - placed > 2 * MIN;
    L.push({ at: out, text: later ? `Pager ${p.n} handed out` : `Order placed · pager ${p.n} handed out` });
    if (later) L.push({ at: placed, text: 'Order placed' });
    const done = num(o.kitchenDoneAt), paid = num(o.paidAt), shut = closedAt(o), bz = buzzes(p.n, p.h, out);
    const auto = done ? bz.find(b => b.at >= done - 5000 && b.at - done < 2 * MIN) || null : null;
    if (done) L.push({ at: done, text: `Kitchen marked it ready${auto ? ` · buzzed${auto.ok ? '' : ' · not reachable'}` : ''}${shut && shut === done && done !== paid ? ' · order closed' : ''}` });
    bz.forEach((b, i) => { if (b !== auto) L.push({ at: b.at, text: `Buzzed${i ? ' again' : ''}${b.ok ? '' : ' · not reachable'}` }); });
    if (paid) L.push({ at: paid, text: `Paid${paidBy(o) ? ` · ${paidBy(o)}` : ''}${shut && shut === paid ? ' · order closed' : ''}` });
    L.push(...logLines(p, out));
    L.sort((a, b) => b.at - a.at);
    if (p.s === 'notdocked') L.unshift({ at: 0, text: 'Pager not back in the dock yet' });
    else if (p.s === 'inuse' && !bz.length && !done) L.unshift({ at: 0, text: `Not buzzed yet${o.sentAt ? ' · still in the kitchen' : ''}` });
    return L;
  }
  function guestLines(p) {
    const b = p.h.b, L = [], out = p.h.at, wait = p.h.kind === 'wait';
    if (wait) {
      const at = num(b.addedAt), with_ = Math.abs(out - at) < 2 * MIN;
      L.push({ at: out, text: with_ ? `Added to waitlist · pager ${p.n} handed out` : `Pager ${p.n} handed out` });
      if (!with_ && at) L.push({ at, text: 'Added to waitlist' });
    } else L.push({ at: out, text: `${out < num(b.at) ? 'Arrived early' : 'Arrived'} · pager ${p.n} handed out` });
    const words = { added: '"Added to waitlist" message', confirm: 'Booking confirmed · message', reminder: 'Reminder message', notify: '"Your table is ready" message' };
    for (const m of b.msgs || []) if (num(m.at) >= out - MIN && words[m.kind]) L.push({ at: num(m.at) + 1, text: `${words[m.kind]} ${m.ok === false ? 'didn’t go' : 'sent'}` });
    buzzes(p.n, p.h, out).forEach((z, i) => L.push({ at: z.at, text: `${i ? 'Buzzed again' : 'Table ready · buzzed'}${z.ok ? '' : ' · not reachable'}` }));
    if (num(b.seatedAt) && b.status === 'seated') L.push({ at: num(b.seatedAt), text: `Seated${b.tables?.length ? ` at ${tablesWord(b.tables)}` : ''}` });
    L.push(...logLines(p, out));
    L.sort((x, y) => y.at - x.at);
    if (p.s === 'notdocked') L.unshift({ at: 0, text: 'Pager not back in the dock yet' });
    return L;
  }
  function popBody(p, now) {
    const B = (cls, label, fn) => el('button', { type: 'button', class: `ph-b ${cls}`, onclick: fn }, el('span', {}, label));
    const done = () => { S.pop = null; render(); };
    const missBtn = () => B('red', 'Mark missing', () => { mark(p, 'missing'); done(); });
    const buzzBtn = label => sendBtn(label || 'Buzz', p, 'buzz');
    const h = p.h, by = p.r?.statusBy ? ` by ${initials(p.r.statusBy)}` : '';
    // (TP5) Free: in the dock; its last time out
    if (p.s === 'free' || p.s === 'broken') {
      const day = spells().filter(s => s.n === p.n && dayKey(s.at) === dayKey(now)), last = spells().filter(s => s.n === p.n && s.back).sort((a, b) => b.back - a.back)[0];
      const lastOrder = day.filter(s => s.kind === 'order').sort((a, b) => b.at - a.at)[0]?.o || null;
      const used = `${plural(day.length, 'time')}${lastOrder ? ` · last with Order #${no(lastOrder.number)}` : ''}`;
      const spellLines = s => {
        const L = []; if (!s) return L;
        if (s.back) L.push({ at: s.back, text: 'Back in the dock' });
        if (s.kind === 'order') {
          const o = s.o, shut = closedAt(o), dn = num(o.kitchenDoneAt), bz = buzzes(s.n, s, s.at, s.back || Infinity);
          if (num(o.paidAt)) L.push({ at: num(o.paidAt), text: `Paid${paidBy(o) ? ` · ${paidBy(o)}` : ''}${shut && shut === num(o.paidAt) ? ' · order closed' : ''}` });
          const auto = dn ? bz.find(b => b.at >= dn - 5000 && b.at - dn < 2 * MIN) : null;
          if (dn) L.push({ at: dn, text: `Kitchen marked it ready${auto ? ` · buzzed${auto.ok ? '' : ' · not reachable'}` : ''}` });
          L.push({ at: s.at, text: `Order #${no(o.number)} placed · pager ${s.n} handed out` });
        } else L.push({ at: s.at, text: `${s.kind === 'wait' ? 'Waitlist' : 'Reservation'} · ${firstOf(s.b.first) || 'guest'} · pager ${s.n} handed out` });
        return L;
      };
      if (p.s === 'free') {
        return { who: ['In the dock', 'Ready to hand out'], info: [['Back in the dock', last ? clock(last.back) : '—'], ['Used today', used]],
          cap: last?.kind === 'order' ? `Last order · #${no(last.o.number)}` : last ? 'Last time out' : 'Today', lines: spellLines(last).sort((a, b) => b.at - a.at),
          note: 'Free pagers are handed out from the Counter, Waitlist or Reservations.', btns: [B('red', 'Mark broken', () => { mark(p, 'broken'); done(); }), buzzBtn()] };
      }
      // (TP9) Out of use: marked broken
      const lines = [{ at: p.since, text: `Marked broken${by}` }, ...spellLines(last)].sort((a, b) => b.at - a.at);
      return { who: ['Marked broken', `${clock(p.since)}${by} · cannot be handed out`], info: [['Marked broken', `${clock(p.since)}${by}`], ['Used today', used]],
        cap: 'Today', lines, note: 'Back in use turns it Free.', btns: [B('grey', 'Back in use', () => { mark(p, ''); done(); }), buzzBtn()] };
    }
    // (TP4) Missing: who had it; Notify asks for it back
    if (p.s === 'missing') {
      const w = missWho(p), was = p.r?.was || {}, o = h?.kind === 'order' ? h.o : null;
      const order = o ? o.number : was.order, shut = o ? closedAt(o) : was.closed;
      const lines = h ? (h.kind === 'order' ? orderLines(p) : guestLines(p)) : [{ at: p.since, text: `Marked missing${by}` }, ...(was.at ? [{ at: was.at, text: `Pager ${p.n} handed out` }] : [])];
      return { who: [w.name || (order ? `Order #${no(order)}` : `Pager ${p.n}`), [w.phone ? phoneWords(w.phone, h ? holderCode(h) : was.code) : 'no phone number', w.name && order ? `Order #${no(order)}` : ''].filter(Boolean).join(' · ')],
        info: [['Marked missing', `${clock(p.since)}${by}`], o || was.order ? ['Order', shut ? `Closed ${clock(shut)} · never docked` : o ? orderWords(o) : 'Open'] : [h?.kind === 'res' ? 'Reservation' : 'Waitlist', `out since ${clock(h?.at || was.at || p.since)}`]],
        cap: 'This order', lines, note: 'When it is docked again, it turns Free.', btns: [sendBtn('Notify', p, 'notify', !w.phone), buzzBtn()] };
    }
    // (TP1, TP2, TP3) with an order
    if (h.kind === 'order') {
      const o = h.o, name = o.customer?.name || '', phone = o.customer?.mobile || '';
      const info = [['Order', orderWords(o)], p.s === 'notdocked' ? ['Not docked', `since ${clock(p.since)} · ${mins(now - p.since)} min`] : ['Out since', `${clock(h.at)} · ${mins(now - h.at)} min`]];
      const btns = p.s === 'notdocked' ? [missBtn(), B('grey', 'Open order', () => { close(); window.RestroOrders?.open?.({ find: uidOf(o) }); }), sendBtn('Notify', p, 'notify', !phone), buzzBtn()]
        : p.bad ? [missBtn(), sendBtn('Notify', p, 'notify', !phone), buzzBtn('Buzz again')]
          : [missBtn(), B('grey', 'Free pager', () => { const at = freePager(p); S.pop = null; render(); say({ t: `Pager ${p.n} is free`, undo: () => { unfree(p.n, at); render(); } }); }), buzzBtn()];
      return { who: [`Order #${no(o.number)}`, [typeOf(o), name || 'walk-in', phone ? phoneWords(phone, o.customer?.code) : 'no phone number'].filter(Boolean).join(' · ')], info, cap: 'This order', lines: orderLines(p), btns };
    }
    // (TP7, TP7b, TP8) a waitlist guest or a reservation
    const b = h.b, wait = h.kind === 'wait', seated = b.status === 'seated', pos = wait && !seated ? window.RestroBookings?.position?.(b.id) : null;
    const phone = b.phone ? phoneWords(b.phone, b.code) : 'no phone number', tables = b.tables?.length ? tablesWord(b.tables) : '';
    const who = wait ? [`${firstOf(b.first) || 'Guest'} · Waitlist · ${plural(b.guests, 'guest')}`, `${phone} · ${seated ? `seated${tables ? ` at ${tables}` : ''}` : `added ${clock(b.addedAt)}`}`]
      : [`${firstOf(b.first) || 'Guest'} · Reservation ${clock(b.at)} · ${plural(b.guests, 'guest')}`, `${phone} · ${seated ? `seated${tables ? ` at ${tables}` : ''}` : h.at < num(b.at) ? 'arrived early' : 'arrived'}`];
    const where = seated ? `Seated${tables ? ` at ${tables}` : ''} · ${clock(b.seatedAt)}`
      : wait ? `${b.status === 'notified' ? 'Notified' : 'Waiting'}${pos ? ` · ${ordinal(pos)} in line` : ''}` : `${clock(b.at)}${tables ? ` · table ${tables} not ready` : ''}`;
    const info = [[wait ? 'Waitlist' : 'Reservation', where], p.s === 'notdocked' ? ['Not docked', `since ${clock(p.since)} · ${mins(now - p.since)} min`] : ['Out since', `${clock(h.at)} · ${mins(now - h.at)} min`]];
    const btns = [missBtn(), B('grey', 'Open in Bookings', () => { close(); window.RestroBookingsApp?.open?.({ tab: wait ? 'waitlist' : 'reservations', select: b.id, from: 'home' }); }),
      sendBtn('Notify', p, 'notify', !b.phone), buzzBtn(p.bad ? 'Buzz again' : 'Buzz')];
    return { who, info, cap: 'This order', lines: guestLines(p), btns };
  }
  // (D5, PK2) a pager in use picked: move it here?
  // (PK2, and the pager flow's question since 10 Nov 2026, owner 9 Dec 2026: Same customer, both keep it; Move, Handed back)
  function movePop(p, now) {
    const h = p.h; if (!h) return null;
    const label = h.kind === 'order' ? `Order #${no(h.o.number)}` : `${firstOf(h.b.first) || 'a guest'} (${h.kind === 'wait' ? 'waitlist' : 'reservation'})`;
    return el('div', { class: 'ph-pop small', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'ph-pop-t' },
      el('div', { class: 'ph-pop-h' }, bigTile(p), el('div', { class: 'ph-pop-t' }, el('h3', { id: 'ph-pop-t' }, `Pager ${p.n} is with ${label}`),
        el('span', {}, `${mins(now - h.at)} min · move it to this order instead?`))),
      el('p', { class: 'ph-pnote two' }, el('span', {}, el('b', {}, 'Same customer:'), ' both keep it.'), el('span', {}, el('b', {}, 'Move:'), ` ${label} will have no pager.`)),
      el('div', { class: 'ph-btns n3' }, el('button', { type: 'button', class: 'ph-b grey', onclick: () => { S.pop = null; render(); } }, el('span', {}, 'Cancel')),
        el('button', { type: 'button', class: 'ph-b grey', 'data-f': 'same', onclick: () => leavePick(p.n, null, true) }, el('span', {}, 'Same customer')),
        el('button', { type: 'button', class: 'ph-b solid', onclick: () => leavePick(p.n, label) }, el('span', {}, 'Move to this order'))));
  }
  // (TP6) who had the pager on a day: out → back in the dock, the buzzes, the time out; the one out now first
  function historyPop(p, now) {
    const pop = S.pop, keyOf = d => dayKey(now - d * 24 * 60 * MIN);
    const all = spells().filter(s => s.n === p.n), on = k => all.filter(s => dayKey(s.at) === k);
    const k = pop.date ? dayKey(pop.date) : keyOf(pop.day || 0), rows = on(k).sort((a, b) => (a.back ? 1 : 0) - (b.back ? 1 : 0) || b.at - a.at);
    const chip = (label, d) => el('button', { type: 'button', class: `ph-chip${!pop.date && (pop.day || 0) === d ? ' on' : ''}`, onclick: () => { pop.day = d; pop.date = 0; render(); } }, label, el('small', {}, String(on(keyOf(d)).length)));
    const input = el('input', { type: 'date', class: 'ph-date', 'aria-label': 'Pick a date', max: new Date(now).toISOString().slice(0, 10), onchange: e => { const t = Date.parse(`${e.target.value}T12:00:00`); if (t) { pop.date = t; render(); } } });
    const row = s => {
      const cur = !s.back, bz = buzzes(s.n, s, s.at, s.back || Infinity).map(b => clock(b.at));
      const who = s.kind === 'order' ? `Order #${no(s.o.number)}` : s.kind === 'wait' ? 'Waitlist' : 'Reservation';
      const sub = s.kind === 'order' ? `${firstOf(s.o.customer?.name) || 'Walk-in'}${typeOf(s.o) ? ` · ${typeOf(s.o)}` : ''}` : `${firstOf(s.b.first) || 'Guest'} · ${plural(s.b.guests, 'guest')}`;
      return el('div', { class: `ph-hrow${cur ? ' now' : ''}` }, el('div', {}, el('b', {}, who), el('span', {}, sub)),
        el('div', {}, el('b', {}, clock(s.at), ' → ', cur ? 'in use now' : clock(s.back)), el('span', {}, bz.length ? `buzzed ${bz.join(', ')}` : 'not buzzed yet')),
        el('b', { class: 'ph-hm' }, cur ? '—' : timeOut(s.back - s.at)));
    };
    return el('div', { class: 'ph-pop hist', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'ph-pop-t' },
      el('div', { class: 'ph-pop-h' }, el('button', { type: 'button', class: 'ph-hback', onclick: () => { S.pop = pop.back || { kind: 'pager', n: p.n }; render(); } }, icon('chevron-left'), `Pager ${p.n}`),
        el('h3', { id: 'ph-pop-t' }, `Pager ${p.n} history`), xBtn()),
      el('div', { class: 'ph-chips' }, chip('Today', 0), chip('Yesterday', 1),
        el('label', { class: `ph-chip${pop.date ? ' on' : ''}` }, pop.date ? new Date(pop.date).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }) : 'Pick a date', input)),
      el('div', { class: 'ph-hhead' }, el('span', {}, 'Who had it'), el('span', {}, 'Out → back in the dock'), el('span', {}, 'Time out')),
      el('div', { class: 'ph-hlist' }, rows.length ? rows.map(row) : el('p', { class: 'ph-empty' }, 'Not handed out on this day.')));
  }
  // (SA1, SA2) the whole lists
  function needsPop(list, now) {
    const needs = needsYou(list); if (!needs.length) return null;
    return el('div', { class: 'ph-pop list', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'ph-pop-t' },
      el('div', { class: 'ph-pop-h' }, el('div', { class: 'ph-pop-t' }, el('h3', { id: 'ph-pop-t' }, 'Needs you'), el('span', {}, `${plural(needs.length, 'pager')} · oldest first`)), xBtn()),
      el('div', { class: 'ph-all' }, needs.map(x => needRow(x, now, true))), el('p', { class: 'ph-pnote' }, 'Tap a row to open that pager.'));
  }
  function missingPop(list) {
    const miss = list.filter(p => p.s === 'missing'); if (!miss.length) return null;
    return el('div', { class: 'ph-pop list', role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'ph-pop-t' },
      el('div', { class: 'ph-pop-h' }, el('div', { class: 'ph-pop-t' }, el('h3', { id: 'ph-pop-t' }, 'Missing'), el('span', {}, `${plural(miss.length, 'pager')} · marked by staff`)), xBtn()),
      el('div', { class: 'ph-all' }, miss.map(p => missRow(p, true))), el('p', { class: 'ph-pnote' }, 'Tap a row to open that pager.'));
  }

  // (owner, 8 Dec 2026) Out of use and Missing pagers can't be picked anywhere, an NFC tap too: back in Pager Hub first
  function offText(n) {
    const s = pagers().find(p => p.n === Math.round(Number(n)))?.s;
    return s === 'missing' ? `Pager ${Math.round(Number(n))} is missing · dock it first` : s === 'broken' ? `Pager ${Math.round(Number(n))} is out of use · put it back in use in Pager Hub` : '';
  }
  // ---------- for the other apps ----------
  window.RestroPagers = Object.freeze({
    dock: () => ({ ...dock() }),
    // every pager: { n, state, notReachable, who, line, since }
    list: () => pagers().map(p => ({ n: p.n, state: p.s, notReachable: p.bad, who: p.who, line: p.line, since: p.since })),
    // a pager that can't be handed out (marked broken or missing), and what to say when one is tapped on the NFC spot
    off: n => Boolean(offText(n)), offText,
    buzzed
  });
  window.RestroPagerHub = Object.freeze({ open, pick, goBack, isOpen: () => Boolean(dialog?.open) });
})();
