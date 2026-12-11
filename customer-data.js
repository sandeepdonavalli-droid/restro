'use strict';
// What the QR link's page (404.html) shows a customer (Update Pack 7): the restaurant's menu, its menu design (QR
// Studio › Menu design) and what's sold out, as the restaurant has them right now (owner, 18 Nov 2026: "the page has to
// read my menu").
// - From this browser's RESTRO, when RESTRO runs in this same browser for the same restaurant (the website's own
//   storage, as on the tablet's browser): read now, and again each time RESTRO changes it (watch), so it is live.
// - From the cloud's copy of the restaurant, once the cloud is connected (Phase 2, SYNC.md): on any customer's phone.
//   Not yet: until then a phone without RESTRO gets null.
// - null: the page shows B3's neutral page, "Our menu is coming soon. Please ask staff."; so does a restaurant that
//   hasn't picked a menu design yet (template null).
// RestroCustomerData.read(link, { staff }) -> { restaurant, template, accent, logo, kind, place, event, eventMode,
//   categories, taxRate, kds, key, state, bill, business } | null
//   categories: a table QR's leave out those switched off for its table's area (QR Studio › Menu by area, Update Pack
//   9, C), except for staff (captain mode)
//   key: the QR's own name on this phone, its link ('‹restaurant›/T7-‹code›'), for what the phone keeps (its requests,
//   its orders)
//   state (Update Pack 7, G): { page: 'dead' | 'closed' | 'upcoming' | 'ended' } shows a message instead of the menu;
//   { paused: true } the menu with "QR ordering is paused"; null takes orders. A replaced or deleted QR is 'dead'
//   (Pack 5 I4); a restaurant QR follows the business hours (prefs.js: closed, a break, the weekly day off; after the
//   last order time, paused) and QR Studio's pause by hand (restro.qrOrdering.v1); an event's QRs its dates only.
//   bill (I3): a table's open order on the POS, { uid, number, total, paid, due (paise), rounds: [{ n, by, qr, at, lines:
//   [{ id, name, qty, price, veg, photo }] }], payments: [{ method, amount, at, ref }], guests, server, order }, or null;
//   order: the order as its receipt needs it (receipt.js, copy(): numbers, dishes and choices, sums, payments, prints),
//   so the phone's receipt is the one the POS prints
//   business: what a receipt prints at the top and bottom (Settings › Business details: address, phone, email, GSTIN,
//   FSSAI, the footer; the promo box and Show Powered by Theros, Update Pack 14)
//   table, eventTable: a table QR's table and an event table QR's table, by name ('7', '3', '51', 'W3'); seats: a table QR's
//   table's seats on the floor plan (captain mode's Guests to start with, J3); code: the QR's own code (a captain's round
//   names its QR by it, RestroCounter.captainRound)
//   link (404.html reads it from the address): { slug (the restaurant's part), kind: 'table' | 'takeaway' | 'menu' |
//   'event' (TK, MN, EV), table (a table QR's table, as T7), eventTable (an event table's, as E3), code }
//   kind and place as RestroCustomerPages.mount takes them: a whole event's QR is 'event' (eventMode 'both': Dine-in or
//   Takeaway; 'takeaway'), or 'menu' when it only shows the menu; an event table's is 'event-table'.
// RestroCustomerData.watch(fn): fn() whenever RESTRO, in another tab of this browser, changes what read() reads.
(() => {
  const KEYS = ['restro.restaurantName', 'restro.menuDesign.v1', 'restro.menu.availability.v1', 'restro.events.v1', 'restro.qr.v1', 'restro.qrOrdering.v1',
    'restro.hours.v1', 'restro.business.v1', 'restro.counter.orders.v1', 'restro.floorPlan.v1', 'restro.menuByArea.v1', 'restro.menuPhotos.v1'];
  const get = key => { try { return localStorage.getItem(key); } catch { return null; } };
  const json = key => { try { return JSON.parse(get(key) || 'null'); } catch { return null; } };
  // (the restaurant's part of a QR's link, as QR Studio makes it)
  const slugOf = name => String(name || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'restaurant';
  const https = u => (typeof u === 'string' && /^https:\/\//i.test(u) ? u : null);

  // The menu, as RestroMenu has it, for a customer: each category's dishes with sold out marked (C4), each with its photo
  // picked in QR Studio (restro.menuPhotos.v1: its address on the photo server; Update Pack 5, G)
  function menuOf(soldOut, only) {
    const out = soldOut && typeof soldOut === 'object' ? soldOut : {}, pics = json('restro.menuPhotos.v1') || {};
    return (window.RestroMenu?.categories || []).map(c => ({ id: c.id, name: c.name, items: (c.items || []).filter(d => !only || only.has(d.id))
      .map(d => ({ id: d.id, name: d.name, desc: typeof d.desc === 'string' ? d.desc : '', about: typeof d.about === 'string' ? d.about : '', price: d.price, veg: d.veg, photo: https(pics[d.id]?.url) || https(d.photo), out: Boolean(out[d.id]) })) }))
      .filter(c => c.items.length);
  }
  // An event's menu (Update Pack 6, EV4): its dishes from the menu (at the event's price, when changed) and its own,
  // each in its category, with its own GST rate (gst, 0.18; D4); the event's own sold-out dishes too (EV12)
  function eventMenu(e, soldOut) {
    const items = new Map((Array.isArray(e.menu?.items) ? e.menu.items : []).map(i => (typeof i === 'string' ? [i, {}] : [i?.id, i || {}])).filter(([id]) => typeof id === 'string'));
    const own = (Array.isArray(e.menu?.own) ? e.menu.own : []).filter(d => d && typeof d.id === 'string');
    const off = { ...(soldOut || {}), ...(e.soldOut && typeof e.soldOut === 'object' ? e.soldOut : {}) };
    // (an event's own price and photo for a dish, when changed: Update Pack 6, F5)
    const cats = menuOf(off, new Set(items.keys())).map(c => ({ ...c, items: c.items.map(d => { const i = items.get(d.id) || {};
      return { ...d, ...(Number.isFinite(i.price) ? { price: i.price } : {}), ...(https(i.photo?.url) ? { photo: i.photo.url } : {}) }; }) }));
    const gst = v => (v !== '' && v != null && Number.isFinite(Number(v)) && Number(v) >= 0 && Number(v) <= 100 ? Number(v) / 100 : undefined);
    const ownDish = d => ({ id: d.id, name: d.name, desc: '', about: '', price: d.price, veg: d.veg, photo: https(d.photo?.url), out: Boolean(off[d.id]), gst: gst(d.gst) });
    for (const c of window.RestroMenu?.categories || []) {
      const mine = own.filter(d => d.cat === c.id).map(ownDish);
      if (!mine.length) continue;
      const at = cats.find(x => x.id === c.id);
      if (at) at.items.push(...mine); else cats.push({ id: c.id, name: c.name, items: mine });
    }
    const lost = own.filter(d => !(window.RestroMenu?.categories || []).some(c => c.id === d.cat));
    if (lost.length) cats.push({ id: 'event-only', name: e.name || 'Event', items: lost.map(ownDish) });
    const order = (window.RestroMenu?.categories || []).map(c => c.id);
    return cats.sort((a, b) => (order.indexOf(a.id) + 1 || 1e3) - (order.indexOf(b.id) + 1 || 1e3));
  }

  // ---------- open, paused or closed (Update Pack 5 I1, I3, I4; Pack 6 D; Pack 7 G) ----------
  // A restaurant QR, by the business hours and QR Studio's pause, as QR Studio works it out (qr-studio.js, ordering()):
  // closed on the weekly day off, before opening, in a break and after closing (the page: "We're closed …" with when it
  // opens); paused after the last order time (before closing, and before a break) and while paused by hand; open when
  // turned on by hand after hours ("Stay open late"). Paused by itself (no path to a kitchen printer) needs the tablets'
  // own check: the cloud's copy will say so.
  function restaurantStatus(now = Date.now()) {
    const P = window.RestroPrefs; if (!P) return null;
    const v = json('restro.qrOrdering.v1') || {}, off = v.off && (v.off.until == null || v.off.until > now) ? v.off : null, late = v.late && (!v.late.until || v.late.until > now);
    if (off && off.until == null) return { paused: true };
    const key = P.businessDay(now), h = P.hoursOn(key), last = P.lastOrderOn(key), b = P.breakOn(key), lastB = P.lastOrderBreakOn(key);
    // (the next opening: the next business day open, or the end of the break)
    const nextOpen = () => { for (let i = 0; i < 8; i++) { const d = new Date(now); d.setHours(12, 0, 0, 0); d.setDate(d.getDate() + i); const hh = P.hoursOn(P.businessDay(d.getTime())); if (hh && hh.from > now) return hh.from; } return null; };
    let closed = null;
    if (!h) closed = { page: 'closed', why: 'weekly', opens: nextOpen() };
    else if (now < h.from) closed = { page: 'closed', why: 'after', opens: h.from };
    else if (b && now >= b.from && now < b.to) closed = { page: 'closed', why: 'break', opens: b.to };
    else if (now > h.to) closed = { page: 'closed', why: 'after', opens: nextOpen() };
    else if ((b && lastB != null && now >= lastB && now < b.from) || (last != null && now >= last)) closed = { paused: true };
    if (closed && !late) return closed;
    return off ? { paused: true } : null;
  }
  // An event table's QR (Update Pack 9, D2): from 1 hour before each of the event's sessions until it ends (events.js);
  // before, "This event opens today at 6:00 PM" (the session's start); between its days, "opens again"; after its end,
  // "This event has ended" (its bill still works)
  function tableStatus(e, now = Date.now()) {
    const end = Math.min(e.end, Number(e.endedAt) || Infinity), E = window.RestroEvents;
    if (now >= end || !E) return now >= end ? { page: 'ended', at: end } : eventStatus(e, now);
    const ws = E.windows(e), ss = E.sessions(e);
    if (ws.some(w => now >= w.from && now < w.to)) return null;
    const i = ws.findIndex(w => w.from > now);
    return i < 0 ? { page: 'ended', at: end } : { page: 'upcoming', at: ss[i].from, ...(i > 0 ? { again: true } : {}) };
  }
  // An event's QR: its dates (it works only between its start and its end, even outside business hours); over several
  // days with set hours, between them it opens again later
  function eventStatus(e, now = Date.now()) {
    const end = Math.min(e.end, Number(e.endedAt) || Infinity);
    if (now >= end) return { page: 'ended', at: end };
    if (now < e.start) return { page: 'upcoming', at: e.start };
    if (e.daily) {
      const s = new Date(e.start), en = new Date(e.end), from = s.getHours() * 60 + s.getMinutes(), to = en.getHours() * 60 + en.getMinutes();
      const d = new Date(now), m = d.getHours() * 60 + d.getMinutes(), open = to > from ? m >= from && m < to : m >= from || m < to;
      if (!open) { const at = new Date(d.getFullYear(), d.getMonth(), d.getDate() + (to > from && m >= to ? 1 : 0), 0, from).getTime(); return at < end ? { page: 'upcoming', at, again: true } : { page: 'ended', at: end }; }
    }
    return null;
  }

  // ---------- a table's open order on the POS (Update Pack 7, I1, I3) ----------
  // The order still due at that table (not paid; a QR order waiting for its payment doesn't count), round by round as it
  // went to the kitchen: each round's dishes, who sent it (a captain's or staff member's first name, or QR) and whether
  // it was paid as it went (a QR round)
  function tableBill(test) {
    const list = json('restro.counter.orders.v1'); if (!Array.isArray(list)) return null;
    const o = list.find(x => x && !x.paidAt && Array.isArray(x.lines) && Number.isFinite(x.total) && test(x) && !(x.qr === true && ['waiting', 'pending', 'refund'].includes(x.qrPay)));
    if (!o) return null;
    const paid = (Array.isArray(o.payments) ? o.payments : []).reduce((n, p) => n + (Number(p?.amount) || 0), 0);
    const line = id => o.lines.find(l => l.id === id) || {}, dish = id => (window.RestroMenu?.categories || []).flatMap(c => c.items || []).find(d => d.id === id);
    const kots = (Array.isArray(o.kots) ? o.kots : []).filter(k => k && (k.kind || 'kot') === 'kot' && Array.isArray(k.lines));
    const rounds = (kots.length ? kots : [{ at: o.createdAt, by: o.server || null, lines: o.lines }]).map((k, i) => ({ n: i + 1, by: k.qr === true ? 'QR' : String(k.by || o.server || '').trim().split(/\s+/)[0] || null, qr: k.qr === true, at: Number(k.at) || null,
      lines: k.lines.filter(l => l && Number(l.qty) > 0).map(l => ({ id: l.id, name: l.name || line(l.id).name || dish(l.id)?.name || 'Dish', qty: Number(l.qty), price: Number(line(l.id).price) || Number(dish(l.id)?.price) || 0, veg: dish(l.id)?.veg ?? line(l.id).ev?.veg ?? null, photo: https(dish(l.id)?.photo) })) }));
    const payments = (Array.isArray(o.payments) ? o.payments : []).filter(p => p && Number(p.amount) > 0).map(p => ({ method: String(p.method || ''), amount: Number(p.amount), at: Number(p.at) || null, ref: typeof p.ref === 'string' ? p.ref : '' }));
    // (the receipt's "Dine-in · Table 7 · 4 guests" and "Server: ‹first name›", the first name only; the order as the
    // receipt needs it, the POS's table names and choices as it prints them)
    return { uid: o.uid || `n${o.number}`, number: o.number, total: o.total, paid, due: Math.max(0, o.total - paid), rounds, payments,
      guests: Number(o.guests) > 0 ? Number(o.guests) : 0, server: String(o.server || '').trim().split(/\s+/)[0] || null,
      order: window.RestroReceipt?.copy(o, { tableName, modLabel }) || null };
  }
  // (the floor plan saved in Floor › Edit layout (floor-plan.js), else the sample floor (floor-data.js) until one is)
  const areas = () => { const v = json('restro.floorPlan.v1'); return (v && Array.isArray(v.areas) ? v.areas : window.RestroFloorPlan?.areas || []).filter(a => a && Array.isArray(a.tables)); };
  // (a table's name as the POS prints it (floor.js), and a dish's choice ("Extra gravy +₹40", counter.js))
  const tableName = id => areas().flatMap(a => a.tables).find(t => t?.id === id)?.name || '';
  const tableSeats = id => Number(areas().flatMap(a => a.tables).find(t => t?.id === id)?.seats) || 0;
  // Menu by area (Update Pack 9, C; QR Studio): a table QR's menu leaves out the categories switched off for the area its
  // table is in now. Only the guests': a captain is staff, and staff always see the whole menu.
  function byArea(cats, tableId, staff) {
    if (staff) return cats;
    const a = areas().find(x => x.tables.some(t => t?.id === tableId)), off = a && json('restro.menuByArea.v1')?.off?.[a.id];
    return Array.isArray(off) && off.length ? cats.filter(c => !off.includes(c.id)) : cats;
  }
  const modLabel = id => {
    const g = (window.RestroMenu?.modifierGroups || []).find(x => (x.options || []).some(y => y.id === id)), x = g?.options.find(y => y.id === id);
    const price = Number(x?.price) || 0;
    return !x ? id : price && g.mode !== 'set' ? `${x.label} +₹${price.toLocaleString('en-IN')}` : x.label;
  };
  // (Settings › Business details, as the POS prints them: prefs.js, with its defaults)
  const business = () => {
    const b = window.RestroPrefs?.get('business') || json('restro.business.v1') || {};
    return { address: String(b.address || ''), phone: String(b.phone || ''), phoneCountry: String(b.phoneCountry || 'IN'), email: String(b.email || ''), gstin: String(b.gstin || ''), fssai: String(b.fssai || ''), footer: String(b.footer ?? 'Thank you! Visit again.'),
      // (Theros, Update Pack 14: the e-receipt ends as the paper does, owner 10 Dec 2026)
      promo: String(b.promo || ''), poweredBy: b.poweredBy !== false };
  };

  // (a regular open order on a Floor table: a Dine-in one, or split, Update Pack 9, D3)
  function regularOn(table) {
    const orders = json('restro.counter.orders.v1');
    return Array.isArray(orders) && orders.some(o => o && !o.paidAt && o.table === table && o.type !== 'event' && (o.type === 'dine-in' || o.split === true));
  }
  // From this browser's RESTRO: only for the same restaurant (opts.staff: captain mode, the whole menu)
  function local(link, opts = {}) {
    const name = get('restro.restaurantName');
    if (!name || slugOf(name) !== link.slug) return null;
    const design = json('restro.menuDesign.v1') || {}, soldOut = json('restro.menu.availability.v1')?.soldOut;
    // (the photo across the top, `logo` here: the cover photo, Update Pack 14; a design from before it has it as logo;
    // `mark`: the restaurant's own logo in colour, Update Pack 16, by its name on every page and on the e-receipt)
    const cover = 'cover' in design ? design.cover : design.logo, mark = 'cover' in design ? design.logo : null;
    const base = { restaurant: name.toLocaleUpperCase('en-IN'), template: typeof design.template === 'string' ? design.template : null,
      accent: /^#[0-9A-F]{6}$/i.test(design.accent || '') ? design.accent : null, logo: https(cover?.url), mark: https(mark?.sq) || https(mark?.url), taxRate: Number(window.RestroMenu?.taxRate) || 0.05, kds: false,
      key: `${link.slug}/${link.kind === 'takeaway' ? 'TK' : link.kind === 'menu' ? 'MN' : link.eventTable ? `E${link.eventTable}` : link.kind === 'event' ? 'EV' : `T${link.table}`}-${link.code}`, code: link.code, business: business(), bill: null };
    const dead = { page: 'dead' };
    if (link.kind === 'event' || link.eventTable) {
      const events = Array.isArray(json('restro.events.v1')) ? json('restro.events.v1') : [];
      const e = link.eventTable ? events.find(x => x.qrs === 'tables' && (x.tables || []).some(t => t?.code === link.code))
        : events.find(x => x.qrs === 'whole' && x.code === link.code);
      const categories = e ? eventMenu(e, soldOut) : menuOf(soldOut), state = e ? (link.eventTable ? tableStatus(e) : eventStatus(e)) : dead;
      // (Update Pack 14: an event's own cover across the top, when it has one; the restaurant's cover photo otherwise)
      const at = e ? { eventStart: e.start, eventEnd: Math.min(e.end, Number(e.endedAt) || Infinity), ...(https(e.cover?.url) ? { logo: https(e.cover.url) } : {}) } : {};
      if (link.eventTable) {
        // (the table's name as its card has it: "Event table 3" for the event's own numbers; the name given for that table
        // otherwise, a Floor table's "Table 51" (Update Pack 9, EVT3) or "Table W3" (EVT4))
        const t = (e?.tables || []).find(x => x?.code === link.code), floorT = e?.tablesFrom === 'floor';
        const name = (t && (floorT ? tableName(t.floor || t.id) || t.name : t.name)) || link.eventTable;
        return { ...base, ...at, kind: 'event-table', place: !floorT && /^\d+$/.test(name) ? `Event table ${name}` : `Table ${name}`, eventTable: name, event: e?.name || 'Event', categories, state,
          bill: e && t ? tableBill(o => o.type === 'event' && o.event?.id === e.id && String(o.event?.table ?? '') === String(e.tablesFrom === 'floor' ? t.floor || t.id : t.name)) : null };
      }
      const mode = e?.mode || 'both';
      return { ...base, ...at, kind: mode === 'menu' ? 'menu' : 'event', eventMode: mode === 'takeaway' ? 'takeaway' : 'both', place: 'Event', event: e?.name || 'Event', categories, state };
    }
    const qrs = Array.isArray(json('restro.qr.v1')) ? json('restro.qr.v1') : [];
    const qr = qrs.find(r => r && r.kind === link.kind && r.code === link.code);
    // (Update Pack 9, D2, D3: a table's own QR in its event's window, from 1 hour before each session until it ends, shows
    // the event: its menu (not Menu by area) and the table's Event orders; guests already seated with their regular order
    // carry on with it as normal, the table's page as before)
    const ev = qr && link.kind === 'table' ? window.RestroEvents?.liveOn?.(qr.table) || null : null;
    if (ev && !regularOn(qr.table)) {
      const name = tableName(qr.table) || qr.name || link.table;
      return { ...base, ...(https(ev.cover?.url) ? { logo: https(ev.cover.url) } : {}), eventStart: ev.start, eventEnd: Math.min(ev.end, Number(ev.endedAt) || Infinity), kind: 'event-table', place: `Table ${name}`, eventTable: name, event: ev.name || 'Event',
        categories: eventMenu(ev, soldOut), state: null, table: name, seats: tableSeats(qr.table) || 0,
        bill: tableBill(o => o.type === 'event' && o.event?.id === ev.id && o.table === qr.table) };
    }
    const state = !qr ? dead : link.kind === 'menu' ? null : restaurantStatus();
    const categories = qr && link.kind === 'table' ? byArea(menuOf(soldOut), qr.table, opts.staff) : menuOf(soldOut);
    return { ...base, kind: link.kind, place: link.kind === 'table' ? `Table ${qr?.name || link.table}` : link.kind === 'takeaway' ? 'Takeaway' : 'Menu', categories, state,
      ...(link.kind === 'table' ? { table: (qr && tableName(qr.table)) || qr?.name || link.table, seats: (qr && tableSeats(qr.table)) || 0 } : {}),
      bill: qr && link.kind === 'table' ? tableBill(o => o.table === qr.table && (o.type === 'dine-in' || (Boolean(o.type) && o.split === true))) : null };
  }

  const read = (link, opts) => (link && window.RestroMenu ? local(link, opts || {}) : null);
  function watch(fn) { addEventListener('storage', e => { if (e.key === null || KEYS.includes(e.key)) fn(); }); }
  window.RestroCustomerData = Object.freeze({ read, watch, slugOf, restaurantStatus, eventStatus });
})();
