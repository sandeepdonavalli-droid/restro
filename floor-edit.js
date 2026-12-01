'use strict';
// Floor › Edit layout (Update Pack 9, B): the floor plan edited on the POS device. Nothing is live until Save layout.
// - The same Floor on a light dotted grid; tables plain white with their name and seats, a grey "In use" chip on a table
//   with guests now or Reserved (booked within the hour), or merged (EL1). The tables stand where they stand on the Floor,
//   at their Floor sizes, so what is edited is what the Floor shows.
// - Top row: "‹ Floor", Edit layout, the area tabs (the one shown with its pencil: the area's options) and + Add area;
//   Undo / Redo at the right (everything since editing started, until Save).
// - Bottom: Add · Round · Oval · Square / rectangle · Several; the page dots; Cancel · Save layout (greyed until something
//   changes).
// - Tap a table: it is selected, a 3 px blue outline in its own shape with a soft glow and thicker corners (round and
//   oval: short thick arcs on the diagonals), and its edit bar under it (above it near the bottom): Name, Seats (a wheel,
//   1 to 30), Shape (a wheel: oval, square / rectangle, round), Duplicate, Move to area, Delete (EL2, EL2c).
// - The outline is the handle: a side resizes one way, a corner both ways, a round table's outline evenly; about 24 px
//   around the line; while resizing a blue label says the size (EL2b, EL2d). Press inside and drag to move: the table
//   lifts, a dashed outline stays where it was, the edit bar hides; dashed blue guide lines only while lined up with a
//   neighbour's edge or centre (EL2e, EL2f); dropped on another table it slides to the nearest free spot; held at the
//   left or right edge, the page turns.
// - A table in use can be moved and resized; Name and Delete are greyed (EL3). Delete asks first when the table has
//   bookings coming (EL11), or is in an event that hasn't ended ("Table 9 is in the ‹event› · remove it from the event
//   and delete?", Update Pack 9, B5).
// - The area's options (its pencil, EL6): its name, its pages (each with its tables; + Add page; delete a page, EL16),
//   Duplicate area (EL18), Delete area (EL17); an empty area copies another's layout (EL19). The tabs reorder with a long
//   press and a drag. Delete the tables too deletes the free tables (the ones in use or booked move); a free table in an
//   event that hasn't ended asks first there too ("3 tables are in the ‹event›", B5).
// - One editor at a time (B1, EL15): the tablet editing holds the layout (restro.floorEdit.lock.v1, shared) until it
//   saves or cancels, or 10 minutes pass with no touches; then the next tablet to open Edit layout takes it, and the
//   changes left behind are discarded (that tablet is told so).
// - Save layout (B1, EL14, EL14b): every table re-checked (a table deleted here that got guests or a booking meanwhile
//   stays, and so do seats a booking made meanwhile needs), the bookings cancelled with a deleted table cancelled then
//   (their guests messaged), the QRs of deleted tables switched off and the tables taken out of their events, a Replace
//   QR chosen after a rename (EL13) made, and the change written in the activity log (restro.floorLog.v1, shared).
// Sizes are the design's pixels on the 1920 x 1080 screen (--fu). floor.js hosts it: RestroFloorEditor(ctx).
(() => {
  const PAGE_W = 1920, PAGE_H = 868;   // a page's room for tables, under the top row and above the bottom row
  const STEP = 10;                     // moves and resizes go in small steps; the grid never forces rows (B4)
  const SNAP = 6;                      // this close to a neighbour's edge or centre: lined up (a guide line, snapped)
  const GRAB = 24;                     // the touch zone around the selected table's outline (B3)
  const SHAPES = ['oval', 'rect', 'round'];   // the shape wheel, in its order
  const SHAPE_WORD = { round: 'Round', oval: 'Oval', rect: 'Square / rectangle' };
  // the smallest a table gets (its name and seats stay readable) and a new table's size
  const MIN = { rect: [140, 130], oval: [180, 130], round: [150, 150] };
  // (a new table: EL5's 204 x 204 square; a round one as wide, an oval longer)
  const NEW = { round: [204, 204], oval: [300, 204], rect: [204, 204] };
  const DRAFT_KEY = 'restro.floorEdit.draft.v1';
  const LOCK_KEY = 'restro.floorEdit.lock.v1';  // who is editing: { open, device, dev (its name), by (initials), at, changes }
  const LOG_KEY = 'restro.floorLog.v1';         // the activity log: [{ id, at, by, device, changes, kept }]
  const IDLE = 10 * 60000;                      // the lock goes after 10 minutes with no touches (B1)
  const HOUR = 3600000;

  window.RestroFloorEditor = ctx => {
    const { root, el, icon, fu, say } = ctx, evIcon = ctx.evIcon || (() => icon('calendar'));
    // the session: { orig, draft, area, page: {}, sel, hist, fut, pop, added: [], at (when editing started), qr: { ‹table
    // id›: 'keep' | 'replace' } (EL13), cancel: { ‹table id›: [booking ids] } (EL11: cancelled once the layout is saved) }
    let S = null;
    let drag = null;       // a move or a resize going on
    let probe = null;

    // ---------- the draft ----------
    const clone = x => JSON.parse(JSON.stringify(x));
    const plain = plan => ({ areas: plan.areas.map(a => ({ id: a.id, name: a.name, pages: a.pages, tables: a.tables.map(({ id, name, seats, shape, page, x, y, w, h }) => ({ id, name, seats, shape, page, x, y, w, h })) })) });
    const areaOf = id => S.draft.areas.find(a => a.id === id) || null;
    const curArea = () => areaOf(S.area) || S.draft.areas[0] || null;
    const allTables = () => S.draft.areas.flatMap(a => a.tables.map(t => ({ t, a })));
    const findT = id => { for (const a of S.draft.areas) { const t = a.tables.find(x => x.id === id); if (t) return { t, a }; } return null; };
    const pagesOf = a => Math.max(1, a.pages || 1, ...a.tables.map(t => t.page + 1));
    const pageNow = a => Math.min(S.page[a.id] || 0, pagesOf(a) - 1);
    const changed = () => JSON.stringify(plain(S.draft)) !== JSON.stringify(plain(S.orig));
    function keep() { try { localStorage.setItem(DRAFT_KEY, JSON.stringify({ ...S, pop: null, hist: S.hist.slice(-40), fut: S.fut.slice(-40) })); } catch {} touch(); }
    function drop() { try { localStorage.removeItem(DRAFT_KEY); } catch {} }
    const stored = () => { try { const v = JSON.parse(localStorage.getItem(DRAFT_KEY) || 'null'); return v && v.draft && v.orig ? v : null; } catch { return null; } };

    // ---------- one editor at a time (B1, EL15) ----------
    const me = () => { const d = window.RestroSync?.device; return { id: d?.id || 'here', name: d?.name || 'this tablet' }; };
    const initials = name => String(name || '').trim().split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0]).join('').toUpperCase();
    const readLock = () => { try { const v = JSON.parse(localStorage.getItem(LOCK_KEY) || 'null'); return v && typeof v === 'object' ? v : null; } catch { return null; } };
    function writeLock(v) { try { localStorage.setItem(LOCK_KEY, JSON.stringify(v)); } catch {} window.RestroSync?.wrote?.(LOCK_KEY); }
    // (another tablet's: holding the layout now when touched within 10 minutes)
    const otherLock = () => { const L = readLock(); return L && L.device && L.device !== me().id ? L : null; };
    const holding = L => Boolean(L && L.open && Date.now() - (Number(L.at) || 0) < IDLE);
    const editingWords = L => `Layout is being edited${L.by ? ` by ${L.by}` : ''} on ${L.dev || 'another tablet'}`;
    let touchedAt = 0;
    function takeLock() { touchedAt = Date.now(); writeLock({ open: true, device: me().id, dev: me().name, by: initials(window.RestroStaff?.current?.name) || null, at: touchedAt, changes: Boolean(S && changed()) }); }
    // (a touch keeps the layout: written at most every 30 s, and at once when there come to be changes or none)
    function touch() {
      if (!S) return;
      const L = readLock(), c = changed();
      if (L && L.device === me().id && L.open && Date.now() - touchedAt < 30000 && Boolean(L.changes) === c) return;
      if (otherLock()?.open) return;
      takeLock();
    }
    const release = () => writeLock({ open: false, device: me().id, dev: me().name, at: Date.now() });
    // A change: what it was goes on the Undo list (B2: everything until Save; Redo clears)
    function change(run) {
      const before = JSON.stringify(plain(S.draft));
      run();
      if (JSON.stringify(plain(S.draft)) === before) return false;
      S.hist.push(before); if (S.hist.length > 80) S.hist.shift();
      S.fut = [];
      keep();
      return true;
    }
    function undo() {
      if (!S.hist.length) return;
      S.fut.push(JSON.stringify(plain(S.draft))); S.draft = JSON.parse(S.hist.pop());
      settle(); keep(); render();
    }
    function redo() {
      if (!S.fut.length) return;
      S.hist.push(JSON.stringify(plain(S.draft))); S.draft = JSON.parse(S.fut.pop());
      settle(); keep(); render();
    }
    // (after Undo / Redo: the area and selection still there)
    function settle() {
      if (!areaOf(S.area)) S.area = S.draft.areas[0]?.id || null;
      if (S.sel && !findT(S.sel)) S.sel = null;
      if (S.sel) { const f = findT(S.sel); if (f.a.id !== S.area) S.sel = null; else S.page[f.a.id] = f.t.page; }
    }

    // ---------- in use (B2): guests now, Reserved (booked within the hour), merged ----------
    function useOf() {
      const L = ctx.live(), out = new Map();
      for (const [id, s] of L.state || []) {
        if (!s) continue;
        const guests = s.order ? (s.order.tables?.length > 1 ? 0 : Number(s.order.guests) || 0) : 0;
        if (s.kind !== 'free' || s.join) out.set(id, { kind: s.join && s.kind === 'free' ? 'merged' : s.kind, guests, merged: Boolean(s.join || (s.order && s.order.tables?.length > 1)) });
      }
      return out;
    }
    const bookingsOn = (id, now = Date.now()) => (window.RestroBookings?.reservations?.() || []).filter(r => r.status === 'upcoming' && (r.tables || []).includes(id) && r.at > now - 2 * HOUR).sort((p, q) => p.at - q.at);
    // (Update Pack 9, B5) the events that haven't ended which use this table (events.js)
    const eventsOn = (id, now = Date.now()) => { const E = window.RestroEvents; return (E?.list?.() || []).filter(e => E.floorTables(e).includes(id) && Math.min(e.end, Number(e.endedAt) || Infinity) > now); };

    // ---------- names (B7) ----------
    const key = name => String(name || '').trim().replace(/\s+/g, ' ').toLowerCase();
    const cleanName = name => String(name || '').replace(/\s+/g, ' ').trim().slice(0, 8);
    function takenBy(name, except = null) {
      const k = key(name); if (!k) return null;
      for (const { t, a } of allTables()) if (t.id !== except && key(t.name) === k) return { t, a };
      return null;
    }
    // the lowest free number ("next free number"); in a style: E4 → E5, VIP → VIP 2
    function nextNumber(from = 1) { let n = Math.max(1, from); while (takenBy(String(n))) n++; return n; }
    function nextInStyle(name) {
      const m = String(name).match(/^(.*?)(\d+)$/);
      const pre = m ? m[1] : `${String(name).trim()} `, start = m ? Number(m[2]) + 1 : 2;
      for (let n = start; n < start + 999; n++) { const c = `${pre}${n}`; if (c.length <= 8 && !takenBy(c)) return c; }
      return String(nextNumber());
    }
    const sortNames = list => [...list].sort((p, q) => { const a = /^\d+$/.test(p), b = /^\d+$/.test(q); return a && b ? Number(p) - Number(q) : a ? -1 : b ? 1 : p.localeCompare(q, 'en', { numeric: true }); });
    // "21–30", "E1–E10"; runs within a list: "9, E1–E10, VIP 2"
    function rangeParts(names) {
      const out = [];
      for (const n of sortNames(names)) {
        const m = n.match(/^(.*?)(\d+)$/), last = out[out.length - 1];
        if (m && last && last.pre === m[1] && last.to + 1 === Number(m[2])) { last.to = Number(m[2]); continue; }
        out.push(m ? { pre: m[1], from: Number(m[2]), to: Number(m[2]) } : { name: n });
      }
      return out.map(r => (r.name != null ? r.name : r.from === r.to ? `${r.pre}${r.from}` : `${r.pre}${r.from}–${r.pre}${r.to}`));
    }
    const rangeWords = names => rangeParts(names).join(', ');
    const andWords = list => (list.length < 2 ? list.join('') : `${list.slice(0, -1).join(', ')} and ${list[list.length - 1]}`);
    const newId = () => `t${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;

    // ---------- room on a page ----------
    const overlaps = (p, q, gap = 0) => p.x < q.x + q.w + gap && q.x < p.x + p.w + gap && p.y < q.y + q.h + gap && q.y < p.y + p.h + gap;
    const inPage = b => ({ ...b, x: Math.max(0, Math.min(PAGE_W - b.w, b.x)), y: Math.max(0, Math.min(PAGE_H - b.h, b.y)) });
    const others = (a, page, except) => a.tables.filter(t => t.page === page && t.id !== except);
    const freeAt = (a, page, b, except) => others(a, page, except).every(o => !overlaps(b, o, 8));
    // The nearest free spot to a box on a page, or null (B4: dropped on another table, it slides there)
    function nearestFree(a, page, b, except = null) {
      const start = inPage(b);
      if (freeAt(a, page, start, except)) return start;
      for (let r = STEP; r < 1400; r += STEP) {
        let best = null, bestD = Infinity;
        for (let dx = -r; dx <= r; dx += STEP) for (const dy of [-r, r]) consider(dx, dy);
        for (let dy = -r + STEP; dy < r; dy += STEP) for (const dx of [-r, r]) consider(dx, dy);
        function consider(dx, dy) {
          const c = inPage({ ...start, x: start.x + dx, y: start.y + dy });
          if (c.x !== start.x + dx || c.y !== start.y + dy) return;
          const d = Math.hypot(dx, dy); if (d < bestD && freeAt(a, page, c, except)) { best = c; bestD = d; }
        }
        if (best) return best;
      }
      // (none that near: the nearest free spot anywhere on the page)
      let best = null, bestD = Infinity;
      for (let y = 0; y + start.h <= PAGE_H; y += STEP) for (let x = 0; x + start.w <= PAGE_W; x += STEP) {
        const d = Math.hypot(x - start.x, y - start.y); if (d >= bestD) continue;
        const c = { ...start, x, y }; if (freeAt(a, page, c, except)) { best = c; bestD = d; }
      }
      return best;
    }
    // A free spot for a new table: the middle of the page, else the first free spot (rows from the top left), else null
    function spotFor(a, page, w, h) {
      const mid = { x: Math.round((PAGE_W - w) / 2 / STEP) * STEP, y: Math.round((PAGE_H - h) / 2 / STEP) * STEP, w, h };
      if (freeAt(a, page, mid)) return mid;
      for (let y = 60; y + h <= PAGE_H; y += STEP * 2) for (let x = 90; x + w <= PAGE_W - 90; x += STEP * 2) { const b = { x, y, w, h }; if (freeAt(a, page, b)) return b; }
      return null;
    }

    // ---------- open, close ----------
    // → false when another tablet is editing the layout (EL15: the Floor stays, with the toast)
    function start(opts = {}) {
      // (B1: one editor at a time. Another tablet touched it within 10 minutes: not here. A draft of this tablet's that
      // another tablet has taken over since (after 10 minutes with no touches) is gone, as that tablet was told.)
      const L = otherLock();
      let note = null;
      if (L && stored()) { drop(); S = null; note = { b: 'Your unsaved layout changes were discarded', t: ` · the layout was edited on ${L.dev || 'another tablet'} meanwhile` }; }
      if (holding(L)) { S = null; ctx.toFloor({ say: { b: editingWords(L), t: ' · try again when they finish' } }); return false; }
      if (L && L.open && L.changes && !note) note = { b: `${L.by ? `${L.by}’s` : 'The'} unsaved layout changes were discarded`, t: ` · the layout was left on ${L.dev || 'another tablet'} for over 10 minutes` };
      const saved = plain(window.RestroFloorLayout?.get?.() || { areas: [] });
      const kept = opts.fresh ? null : stored();
      if (kept) { S = { ...kept, pop: null }; S.hist = S.hist || []; S.fut = S.fut || []; S.added = S.added || []; }
      else S = { orig: clone(saved), draft: clone(saved), area: opts.area || ctx.areaId() || saved.areas[0]?.id || null, page: { ...(opts.pages || {}) }, sel: null, hist: [], fut: [], pop: null, added: [], at: Date.now() };
      S.at = S.at || Date.now(); S.qr = S.qr || {}; S.cancel = S.cancel || {};
      if (!areaOf(S.area)) S.area = S.draft.areas[0]?.id || null;
      // (B10: a floor with no areas yet starts by adding one)
      if (opts.setup || (!S.draft.areas.length && !changed())) S.pop = { kind: 'area' };
      takeLock(); keep();
      render();
      if (note) say(note);
      return true;
    }
    const active = () => Boolean(S);
    const hasDraft = () => Boolean(stored());
    function leave(m = null) {
      const area = S?.area, page = area ? S.page[area] || 0 : 0;
      S = null; drag = null; drop(); release();
      ctx.toFloor({ area, page, say: m });
    }
    // (another tablet took the layout: this one was left more than 10 minutes, or both opened it at once)
    window.addEventListener('restro:data-changed', e => {
      if (!S || !(e.detail?.collections || []).includes('settings')) return;
      const L = otherLock(); if (!L || !L.open) return;
      const had = changed(), area = S.area, page = S.page[area] || 0;
      S = null; drag = null; drop();
      ctx.toFloor({ area, page, say: { b: editingWords(L), t: had ? ' · your unsaved changes were discarded' : ' · try again when they finish' } });
    });
    // ‹ Floor, Cancel, the system's Back (B1): with changes, "Discard your layout changes?" first
    function back() {
      if (!S) return false;
      if (S.pop) { closePop(); return true; }
      if (changed()) { S.pop = { kind: 'discard' }; render(); return true; }
      leave(); return true;
    }
    function cancel() { if (changed()) { S.pop = { kind: 'discard' }; render(); } else leave(); }
    function save() {
      if (!changed()) return;
      const now = Date.now(), use = useOf(), kept = recheck(now, use);
      const what = changesOf(), was = new Map(S.orig.areas.flatMap(a => a.tables.map(t => [t.id, t])));
      window.RestroFloorLayout?.save?.(S.draft);
      const ids = new Set(allTables().map(x => x.t.id)), gone = [...was.keys()].filter(id => !ids.has(id)), fresh = [...ids].filter(id => !was.has(id));
      // (EL11: the bookings cancelled with a table deleted here, now that it is; their guests get a message. A booking moved
      // to another table since (Move bookings) stays as it is, with no message: owner, 30 Nov 2026.)
      const B = window.RestroBookings;
      for (const id of gone) for (const b of S.cancel[id] || []) {
        const r = B?.reservation?.(b);
        if (r?.status === 'upcoming' && (r.tables || []).includes(id)) { B.cancel(b); B.message?.('cancelled', b); }
      }
      // (B7: a deleted table's QR is switched off, and it leaves the events that haven't ended (Update Pack 9, B5); Replace
      // QR, chosen after a rename, makes the new one to print)
      const Q = window.RestroQrStudio;
      if (gone.length) Q?.tablesGone?.(gone);
      const renew = Object.keys(S.qr).filter(id => S.qr[id] === 'replace' && ids.has(id));
      if (renew.length) Q?.renew?.(renew);
      // (B1: the activity log: who, when, what)
      log({ at: now, changes: what, kept: kept.map(k => k.words) });
      // (EL14, EL14b: "Layout saved", and the new tables with no QR yet when QR ordering is on)
      const need = fresh.length && Q?.qrOn?.() ? Q.needQr?.(fresh) || 0 : 0;
      const t = [...kept.map(k => k.words), need ? `${need} new table${need === 1 ? ' needs a QR code' : 's need QR codes'}` : ''].filter(Boolean).map(x => ` · ${x}`).join('');
      leave({ b: 'Layout saved', t, link: need ? { label: 'Open QR Studio', run: () => Q?.open?.('table') } : null });
    }
    // (B1: Re-check at Save) A table deleted here that got guests or a booking while the layout was being edited is kept;
    // so are the seats a booking made meanwhile needs. → [{ words }] for the toast
    function recheck(now, use) {
      const out = [], was = new Map(S.orig.areas.flatMap(a => a.tables.map(t => [t.id, { t, a }]))), here = new Set(allTables().map(x => x.t.id));
      const booked = id => bookingsOn(id, now).filter(r => !(S.cancel[id] || []).includes(r.id));
      for (const [id, { t, a }] of was) {
        if (here.has(id)) continue;
        const why = use.has(id) ? 'guests' : booked(id).length ? 'booked' : null;
        if (!why) continue;
        putBack(clone(t), a);
        out.push({ name: t.name, why, words: `Table ${t.name} kept, ${why === 'guests' ? 'guests were seated' : 'it was booked'} while you were editing` });
      }
      for (const { t } of allTables()) {
        const o = was.get(t.id)?.t; if (!o || t.seats >= o.seats) continue;
        const b = booked(t.id).find(r => (Number(r.createdAt) || 0) > S.at && r.guests > capacityFor(r, t.id, t.seats));
        if (b) { t.seats = o.seats; out.push({ name: t.name, why: 'seats', words: `Table ${t.name} keeps ${o.seats} seats, it was booked for ${b.guests} while you were editing` }); }
      }
      if (out.length > 2) return [{ words: `${out.length} tables kept as they were, they were taken or booked while you were editing` }];
      return out;
    }
    // (a table put back where it was: its area, else the first one (or its own again, when none is left); its page and
    // place when free, else the nearest free spot, else a new page. A table added here since with its name takes the
    // next one in its style.)
    function putBack(t, from) {
      let a = areaOf(from.id) || S.draft.areas[0];
      if (!a) { a = { id: from.id, name: from.name, pages: 1, tables: [] }; S.draft.areas.push(a); }
      const clash = takenBy(t.name); if (clash) clash.t.name = nextInStyle(clash.t.name);
      let page = Math.min(t.page, pagesOf(a) - 1), b = nearestFree(a, page, { x: t.x, y: t.y, w: t.w, h: t.h });
      if (!b) { page = pagesOf(a); a.pages = page + 1; b = { x: t.x, y: t.y, w: t.w, h: t.h }; }
      a.tables.push({ ...t, page, ...b });
    }
    // The activity log (B1): every layout saved, with who, on which tablet and what changed (shared by all the tablets;
    // Analytics › Activity shows it later)
    function log(entry) {
      let list = []; try { const v = JSON.parse(localStorage.getItem(LOG_KEY) || '[]'); if (Array.isArray(v)) list = v; } catch {}
      list.push({ id: `fl${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`, by: window.RestroStaff?.current?.name || null, device: me().name, ...entry });
      try { localStorage.setItem(LOG_KEY, JSON.stringify(list)); } catch {}
      window.RestroSync?.wrote?.(LOG_KEY);
    }
    // (a pop-up opened from another one goes back to it; the area's options, closed, put back what was done in them)
    function popBack() {
      const p = S.pop;
      if (p?.kind === 'areaopts') { S.draft = JSON.parse(p.before); settle(); }
      S.pop = p?.back || null;
    }
    function closePop() { if (!S) return; popBack(); keep(); render(); }

    // ---------- the screen ----------
    function render() {
      if (!S || drag) return;
      root.dataset.mode = 'edit';
      // (a field being typed in keeps its place when the screen is drawn again)
      const f = document.activeElement, fid = f && root.contains(f) && f.id ? f.id : null, sel = fid && 'selectionStart' in f ? [f.selectionStart, f.selectionEnd] : null;
      const a = curArea(), use = useOf();
      const parts = [head(), canvas(a, use), bottom(a)];
      if (S.pop) { const p = popLayer(use); if (p) parts.push(p); }
      root.replaceChildren(...parts);
      if (fid) { const n = root.querySelector(`#${CSS.escape(fid)}`); if (n) { n.focus({ preventScroll: true }); if (sel) try { n.setSelectionRange(...sel); } catch {} } }
      { const n = root.querySelector('.fe-tab.on'), nav = n?.closest('.fl-areas'); if (n && nav && nav.scrollWidth > nav.clientWidth) nav.scrollLeft = Math.max(0, n.offsetLeft - (nav.clientWidth - n.offsetWidth) / 2); }
      ctx.keepToast();
      if (!probe || !probe.isConnected) { probe = el('i', { class: 'fe-probe', 'aria-hidden': 'true' }); }
      root.append(probe);
    }
    const unit = () => (probe?.offsetWidth || 1000) / 1000;   // one design px on screen

    // The top row: ‹ Floor · Edit layout · the area tabs (the one shown: its pencil) · + Add area · Undo · Redo
    function head() {
      const tab = x => {
        const on = x.id === S.area;
        return el('button', { type: 'button', role: 'tab', 'aria-selected': String(on), class: `fl-area mm fe-tab${on ? ' on' : ''}`, 'data-area': x.id,
          onclick: () => { if (on || Date.now() < tabsQuietUntil) return; S.area = x.id; S.sel = null; keep(); render(); } },
        el('span', { class: 'fl-area-n' }, x.name),
        on ? el('i', { class: 'fe-pen', role: 'button', tabindex: '0', 'aria-label': `${x.name} options`, onclick: e => { e.stopPropagation(); areaOptions(); },
          onkeydown: e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.stopPropagation(); areaOptions(); } } }, icon('pencil')) : null);
      };
      const nav = el('nav', { class: 'fl-areas', role: 'tablist', 'aria-label': 'Areas' }, ...S.draft.areas.map(tab),
        el('button', { type: 'button', class: 'fe-addarea', onclick: () => { if (Date.now() < tabsQuietUntil) return; S.pop = { kind: 'area' }; render(); } }, icon('plus'), 'Add area'));
      tabGestures(nav);
      return el('header', { class: 'fl-top mm fe-top' },
        el('div', { class: 'fl-mmt' }, el('button', { type: 'button', class: 'fl-back', onclick: back }, icon('chevron-left'), 'Floor'),
          el('h2', { id: 'floor-title', tabindex: '-1' }, 'Edit layout')),
        el('div', { class: 'fl-areas-wrap mm fe-areas' }, nav),
        el('div', { class: 'fe-undo' },
          el('button', { type: 'button', class: 'fe-ur', disabled: !S.hist.length, onclick: undo }, icon('undo-2'), 'Undo'),
          el('button', { type: 'button', class: 'fe-ur', disabled: !S.fut.length, onclick: redo }, icon('redo-2'), 'Redo')));
    }

    // The floor: this page's tables, the selected one's outline and edit bar
    function canvas(a, use) {
      const box = el('div', { class: 'fl-canvas fe-canvas' });
      if (!a) return box;
      const page = pageNow(a), pages = pagesOf(a), list = a.tables.filter(t => t.page === page);
      if (!a.tables.length) box.append(el('div', { class: 'fe-empty' }, el('b', {}, `${a.name} is empty`), el('span', {}, 'Add tables from the strip below · Round, Oval, Square / rectangle, or several at once'),
        el('button', { type: 'button', class: 'fe-copy', disabled: !copyFrom(a).length, onclick: () => openCopy(a) }, icon('copy'), 'Copy layout from another area')));
      for (const t of list) box.append(tileOf(t, use.get(t.id)));
      const sel = S.sel && list.find(t => t.id === S.sel);
      // (EL8, EL12: while a pop-up is open the table's edit bar steps away)
      if (sel) { box.append(...outline(sel)); if (!S.pop) box.append(bar(sel, use.get(sel.id))); }
      if (page > 0) box.append(el('button', { type: 'button', class: 'fl-arrow l', 'aria-label': 'Previous page', onclick: () => turn(-1) }, icon('chevron-left')));
      if (page < pages - 1) box.append(el('button', { type: 'button', class: 'fl-arrow r', 'aria-label': 'Next page', onclick: () => turn(1) }, icon('chevron-right')));
      gestures(box, a);
      return box;
    }
    function tileOf(t, u) {
      const isNew = S.added.includes(t.id) && !S.orig.areas.some(x => x.tables.some(y => y.id === t.id));
      return el('div', { class: `fl-t free fe-t ${t.shape}${t.id === S.sel ? ' sel' : ''}${isNew ? ' new' : ''}${u ? ' use' : ''}`, 'data-id': t.id,
        role: 'button', tabindex: '0', 'aria-label': `Table ${t.name}, ${t.seats} seats${u ? ', in use' : ''}`, style: boxStyle(t) },
      el('span', { class: 'fl-in' }, el('b', { class: 'fl-no' }, t.name), el('span', { class: 'fl-ln seat' }, icon('chair'), String(t.seats)),
        u ? el('i', { class: 'fe-use' }, icon('lock'), 'In use') : null));
    }
    const boxStyle = b => `left:${fu(b.x)};top:${fu(b.y)};width:${fu(b.w)};height:${fu(b.h)}`;
    // The selection (B3): the glow and the 3 px line in the table's shape, its thicker corners (round and oval: arcs on
    // the diagonals)
    function outline(t) {
      const ring = el('div', { class: `fe-ring ${t.shape}`, 'data-for': t.id, style: boxStyle(t) });
      const r = t.shape === 'rect' ? 24 : null;
      const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      svg.setAttribute('class', 'fe-corners'); svg.setAttribute('aria-hidden', 'true');
      svg.setAttribute('viewBox', `0 0 ${t.w} ${t.h}`); svg.setAttribute('preserveAspectRatio', 'none');
      if (r) {
        const k = 3, len = 34, R = r - k / 2, W = t.w - k / 2, H = t.h - k / 2, o = k / 2;
        svg.innerHTML = [
          `M${o} ${o + R + len - R}V${o + R}A${R} ${R} 0 0 1 ${o + R} ${o}H${o + len}`,
          `M${W - len} ${o}H${W - R}A${R} ${R} 0 0 1 ${W} ${o + R}V${o + len}`,
          `M${W} ${H - len}V${H - R}A${R} ${R} 0 0 1 ${W - R} ${H}H${W - len}`,
          `M${o + len} ${H}H${o + R}A${R} ${R} 0 0 1 ${o} ${H - R}V${H - len}`
        ].map(d => `<path d="${d}"/>`).join('');
      } else {
        svg.innerHTML = `<ellipse cx="${t.w / 2}" cy="${t.h / 2}" rx="${t.w / 2 - 1.5}" ry="${t.h / 2 - 1.5}" pathLength="100"/>`;
      }
      ring.append(svg);
      return [ring];
    }

    // The edit bar (B5): under the table, above it when near the bottom
    function bar(t, u) {
      const busy = Boolean(u), W = 585, H = 88, gap = 22;
      const below = t.y + t.h + gap + H <= PAGE_H + 30, y = below ? t.y + t.h + gap : t.y - gap - H;
      const x = Math.max(16, Math.min(PAGE_W - 16 - W, t.x + t.w / 2 - W / 2));
      const node = el('div', { class: `fe-bar${busy ? ' busy' : ''}`, role: 'toolbar', 'aria-label': `Table ${t.name}`, style: `left:${fu(x)};top:${fu(y)}`, onpointerdown: e => e.stopPropagation() },
        el('button', { type: 'button', class: 'fe-bi name', 'aria-disabled': busy ? 'true' : null, onclick: () => (busy ? inUse(t) : rename(t)) },
          icon('pencil'), el('span', {}, el('small', {}, 'Name'), el('b', {}, `Table ${t.name}`))),
        wheel('Seats', Array.from({ length: 30 }, (_, i) => i + 1), t.seats, false, v => setSeats(t.id, v), v => el('b', {}, String(v))),
        wheel('Shape', SHAPES, t.shape, true, v => setShape(t.id, v), v => el('i', { class: `fe-sh ${v}`, 'aria-label': SHAPE_WORD[v] })),
        el('button', { type: 'button', class: 'fe-bi act', onclick: () => duplicate(t.id) }, icon('copy'), 'Duplicate'),
        el('button', { type: 'button', class: 'fe-bi act', onclick: () => { S.pop = { kind: 'move', id: t.id }; render(); } }, icon('log-out'), 'Move to area'),
        el('button', { type: 'button', class: 'fe-bi act del', 'aria-disabled': busy ? 'true' : null, onclick: () => (busy ? inUse(t) : remove(t.id)) }, icon('trash-2'), 'Delete'));
      return node;
    }
    const inUse = t => say({ b: `Table ${t.name} is in use`, t: ' · you can move or resize it now · rename or delete it once it’s free' });
    // A scroll wheel (B5): the value in blue, its neighbours faded; a flick up or down, or a tap on a neighbour, moves it
    function wheel(label, values, value, loop, set, draw) {
      const i = values.indexOf(value), n = values.length;
      const at = d => { const j = i + d; return loop ? values[(j + n) % n] : j >= 0 && j < n ? values[j] : null; };
      const step = d => { const v = at(d); if (v != null) set(v); };
      const node = el('div', { class: `fe-bi wheel ${label.toLowerCase()}`, role: 'spinbutton', tabindex: '0', 'aria-label': label, 'aria-valuetext': String(label === 'Shape' ? SHAPE_WORD[value] : value),
        onkeydown: e => { if (e.key === 'ArrowUp') { e.preventDefault(); step(-1); } if (e.key === 'ArrowDown') { e.preventDefault(); step(1); } } },
      el('small', {}, label),
      el('span', { class: 'fe-w prev', onclick: () => step(-1) }, at(-1) != null ? draw(at(-1)) : ''),
      el('span', { class: 'fe-w now' }, draw(value)),
      el('span', { class: 'fe-w next', onclick: () => step(1) }, at(1) != null ? draw(at(1)) : ''));
      // (a flick up brings the next value in, down the one before, one step a flick; a tap on a faded value steps to it)
      let y0 = null, done = false;
      node.addEventListener('pointerdown', e => { y0 = e.clientY; done = false; try { node.setPointerCapture(e.pointerId); } catch {} });
      node.addEventListener('pointermove', e => {
        if (y0 == null || done) return;
        const d = (e.clientY - y0) / unit();
        if (Math.abs(d) >= 14) { done = true; step(d < 0 ? 1 : -1); }
      });
      node.addEventListener('pointerup', e => {
        if (y0 == null) return;
        const dy = Math.abs(e.clientY - y0) / unit(); y0 = null;
        if (done || dy > 6) return;
        const r = node.getBoundingClientRect(), k = (e.clientY - r.top) / r.height;
        if (k < 0.4) step(-1); else if (k > 0.72) step(1);
      });
      node.addEventListener('pointercancel', () => { y0 = null; });
      node.addEventListener('wheel', e => { e.preventDefault(); step(e.deltaY > 0 ? 1 : -1); }, { passive: false });
      return node;
    }

    // The bottom row: Add (Round · Oval · Square / rectangle · Several), the page dots, Cancel · Save layout
    function bottom(a) {
      const pages = a ? pagesOf(a) : 1, page = a ? pageNow(a) : 0, can = Boolean(a);
      const add = (shape, label, ic) => el('button', { type: 'button', class: 'fe-add', disabled: !can, onclick: () => addOne(shape) }, el('i', { class: `fe-sh ${shape}` }), label);
      return el('footer', { class: 'fl-bot mm fe-bot' },
        el('div', { class: 'fe-strip', role: 'group', 'aria-label': 'Add tables' }, el('b', {}, 'Add'),
          add('round', 'Round'), add('oval', 'Oval'), add('rect', 'Square / rectangle'),
          el('button', { type: 'button', class: 'fe-add several', disabled: !can, onclick: () => { S.pop = { kind: 'several', ...severalStart() }; render(); } }, icon('plus'), 'Several')),
        pages > 1 ? el('div', { class: 'fl-dots', role: 'tablist', 'aria-label': 'Pages' }, ...Array.from({ length: pages }, (_, i) => el('button', { type: 'button', role: 'tab', 'aria-selected': String(i === page), 'aria-label': `Page ${i + 1}`, class: i === page ? 'on' : '', onclick: () => { S.page[a.id] = i; S.sel = null; keep(); render(); } }))) : null,
        el('div', { class: 'fl-mmbtns fe-btns' },
          el('button', { type: 'button', class: 'fe-cancel', onclick: cancel }, 'Cancel'),
          el('button', { type: 'button', class: 'fl-mmb fe-save', disabled: !changed(), onclick: save }, icon('check'), 'Save layout')));
    }
    function turn(d) {
      const a = curArea(); if (!a) return;
      const p = pageNow(a) + d; if (p < 0 || p >= pagesOf(a)) return;
      S.page[a.id] = p; S.sel = null; keep(); render();
    }

    // ---------- tables: add, change, duplicate, move to area, delete ----------
    function addOne(shape) {
      const a = curArea(); if (!a) return;
      const [w, h] = NEW[shape], name = String(nextNumber());
      let page = pageNow(a), spot = spotFor(a, page, w, h), newPage = false;
      if (!spot) { page = pagesOf(a); newPage = true; spot = { x: Math.round((PAGE_W - w) / 2), y: Math.round((PAGE_H - h) / 2), w, h }; }
      const t = { id: newId(), name, seats: 4, shape, page, x: spot.x, y: spot.y, w, h };
      change(() => { if (newPage) a.pages = page + 1; a.tables.push(t); });
      S.added.push(t.id); S.sel = t.id; S.page[a.id] = page; keep(); render();
      if (newPage) say({ b: 'Page full', t: ` · Table ${name} added to page ${page + 1}` });
    }
    function setSeats(id, v) {
      const f = findT(id); if (!f || f.t.seats === v) return;
      const was = f.t.seats;
      change(() => { f.t.seats = v; }); render();
      if (v < was) seatWarning(f.t, v);
    }
    // (B5: lowering seats is allowed, never blocked; it says so)
    function seatWarning(t, v) {
      const now = Date.now(), seated = useOf().get(t.id)?.guests || 0;
      const b = bookingsOn(t.id, now).find(r => r.guests > capacityFor(r, t.id, v));
      if (b) { say({ b: `Table ${t.name} has a booking for ${b.guests}`, t: ` ${dayWords(b.at, now)} · move it or keep ${b.guests} seats` }); return; }
      if (seated > v) say({ b: `${seated} guests are seated at Table ${t.name} now` });
    }
    const capacityFor = (r, id, v) => (r.tables || []).reduce((n, x) => n + (x === id ? v : findT(x)?.t.seats || 0), 0);
    function dayWords(at, now) {
      const d = new Date(at), today = new Date(now), day = x => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
      const diff = Math.round((day(d) - day(today)) / 86400000), time = ctx.clock(at);
      if (diff === 0) return `today · ${time}`;
      if (diff === 1) return `tomorrow · ${time}`;
      const wd = d.toLocaleDateString('en-IN', { weekday: 'short' });
      return diff > 1 && diff < 7 ? `on ${wd} · ${time}` : `on ${wd}, ${d.getDate()} ${d.toLocaleDateString('en-IN', { month: 'short' })} · ${time}`;
    }
    function setShape(id, v) {
      const f = findT(id); if (!f || f.t.shape === v) return;
      const a = f.a, t = f.t;
      change(() => {
        let { w, h } = t;
        if (v === 'round') { w = h = Math.max(MIN.round[0], Math.round(Math.min(w, h) / STEP) * STEP); }
        else if (v === 'oval' && Math.abs(w - h) < 30) w = Math.round(h * 1.4 / STEP) * STEP;
        w = Math.max(MIN[v][0], w); h = Math.max(MIN[v][1], h);
        const b = nearestFree(a, t.page, { x: t.x, y: t.y, w: Math.min(w, PAGE_W), h: Math.min(h, PAGE_H) }, t.id) || { x: t.x, y: t.y, w, h };
        Object.assign(t, { shape: v, ...b });
      });
      render();
    }
    function duplicate(id) {
      const f = findT(id); if (!f) return;
      const { t, a } = f, name = nextInStyle(t.name);
      let b = null;
      for (const c of [{ x: t.x + t.w + 30, y: t.y }, { x: t.x - t.w - 30, y: t.y }, { x: t.x, y: t.y + t.h + 30 }, { x: t.x, y: t.y - t.h - 30 }]) {
        const box = { ...c, w: t.w, h: t.h }; const p = inPage(box);
        if (p.x === box.x && p.y === box.y && freeAt(a, t.page, box)) { b = box; break; }
      }
      b = b || nearestFree(a, t.page, { x: t.x + t.w + 30, y: t.y, w: t.w, h: t.h });
      let page = t.page;
      if (!b) { page = pagesOf(a); b = { x: t.x, y: t.y, w: t.w, h: t.h }; }
      const copy = { id: newId(), name, seats: t.seats, shape: t.shape, page, ...b };
      change(() => { if (page >= pagesOf(a)) a.pages = page + 1; a.tables.push(copy); });
      S.added.push(copy.id); S.sel = copy.id; S.page[a.id] = page; keep(); render();
      if (page !== t.page) say({ b: 'Page full', t: ` · Table ${name} added to page ${page + 1}` });
    }
    // (EL8) the table lands on that area's first page in a free spot; the editor goes there, the table selected, to drag
    // it into place
    function moveToArea(id, toId) {
      const f = findT(id), to = areaOf(toId); if (!f || !to || to.id === f.a.id) return;
      const { t, a } = f;
      let page = 0, b = nearestFree(to, 0, { x: t.x, y: t.y, w: t.w, h: t.h }, t.id);
      if (!b) { page = pagesOf(to); b = { x: t.x, y: t.y, w: t.w, h: t.h }; }
      change(() => { a.tables.splice(a.tables.indexOf(t), 1); Object.assign(t, { page, ...b }); if (page >= pagesOf(to)) to.pages = page + 1; to.tables.push(t); });
      S.pop = null; S.area = to.id; S.page[to.id] = page; S.sel = t.id; keep(); render();
    }
    // (B5) a free table goes at once, with Undo (EL10); one in an event that hasn't ended (Update Pack 9, B5) or with
    // bookings coming (EL11) asks first
    function remove(id, asked = false) {
      const f = findT(id); if (!f) return;
      if (!asked && eventsOn(id).length) { S.pop = { kind: 'event', id }; render(); return; }
      const list = bookingsOn(id);
      if (list.length) { S.pop = { kind: 'bookings', id }; render(); return; }
      const name = f.t.name;
      change(() => { f.a.tables.splice(f.a.tables.indexOf(f.t), 1); });
      S.sel = null; keep(); render();
      say({ b: `Table ${name} deleted`, link: { label: 'Undo', run: undo }, bar: true });
    }

    // ---------- the gestures on the floor ----------
    function gestures(box, a) {
      box.addEventListener('pointerdown', e => {
        if (S.pop || e.button > 0 || e.target.closest('.fe-bar, .fl-arrow, .fe-empty')) return;
        const at = point(e, box), page = pageNow(a);
        const sel = S.sel ? a.tables.find(t => t.id === S.sel && t.page === page) : null;
        const grip = sel ? gripOf(sel, at) : null;
        if (grip) { begin(e, box, a, sel, at, grip); return; }
        const hit = [...a.tables].reverse().find(t => t.page === page && inside(t, at));
        if (hit) { begin(e, box, a, hit, at, 'move'); return; }
        // the empty floor: a swipe turns the page, a tap clears the selection
        const down = { x: e.clientX, y: e.clientY };
        const up = ev => {
          box.removeEventListener('pointerup', up);
          const dx = ev.clientX - down.x, dy = ev.clientY - down.y;
          if (Math.abs(dx) > 80 && Math.abs(dx) > Math.abs(dy) * 1.5) turn(dx < 0 ? 1 : -1);
          else if (Math.hypot(dx, dy) < 10 && S.sel) { S.sel = null; keep(); render(); }
        };
        box.addEventListener('pointerup', up);
      });
      box.addEventListener('keydown', e => {
        const node = e.target.closest?.('.fe-t'); if (!node) return;
        if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); S.sel = node.dataset.id; keep(); render(); }
      });
    }
    const point = (e, box) => { const r = box.getBoundingClientRect(), u = unit(); return { x: (e.clientX - r.left) / u, y: (e.clientY - r.top) / u }; };
    function inside(t, p) {
      if (t.shape === 'rect') return p.x >= t.x && p.x <= t.x + t.w && p.y >= t.y && p.y <= t.y + t.h;
      const rx = t.w / 2, ry = t.h / 2, dx = (p.x - t.x - rx) / rx, dy = (p.y - t.y - ry) / ry;
      return dx * dx + dy * dy <= 1;
    }
    // Which part of the outline is under the finger: 'r' (round, evenly), or the sides { l, r, t, b }; null inside
    function gripOf(t, p) {
      if (t.shape === 'round') {
        const r = t.w / 2, d = Math.hypot(p.x - t.x - r, p.y - t.y - r);
        return Math.abs(d - r) <= GRAB ? 'radial' : null;
      }
      if (t.shape === 'oval') {
        const rx = t.w / 2, ry = t.h / 2, dx = p.x - t.x - rx, dy = p.y - t.y - ry, k = Math.hypot(dx / rx, dy / ry), ang = Math.atan2(dy / ry, dx / rx);
        if (Math.abs(k - 1) * Math.min(rx, ry) > GRAB) return null;
        const c = Math.cos(ang), s = Math.sin(ang);
        return { l: c < -0.38, r: c > 0.38, t: s < -0.38, b: s > 0.38 };
      }
      const nl = Math.abs(p.x - t.x) <= GRAB, nr = Math.abs(p.x - t.x - t.w) <= GRAB, nt = Math.abs(p.y - t.y) <= GRAB, nb = Math.abs(p.y - t.y - t.h) <= GRAB;
      const inX = p.x >= t.x - GRAB && p.x <= t.x + t.w + GRAB, inY = p.y >= t.y - GRAB && p.y <= t.y + t.h + GRAB;
      if (!inX || !inY || !(nl || nr || nt || nb)) return null;
      return { l: nl && !nr, r: nr, t: nt && !nb, b: nb };
    }

    // A move or a resize, live on screen; it becomes one change when the finger lifts
    function begin(e, box, a, t, at, grip) {
      const id = e.pointerId, from = { x: t.x, y: t.y, w: t.w, h: t.h, page: t.page }, u0 = unit();
      const node = () => box.querySelector(`.fe-t[data-id="${CSS.escape(t.id)}"]`);
      let live = { ...from }, started = grip !== 'move', ghost = null, guides = null, label = null, edgeTimer = 0, edgeSide = 0;
      const startMove = () => {
        started = true; S.sel = t.id;
        drag = { id: t.id };
        box.querySelector('.fe-bar')?.remove(); box.querySelectorAll('.fe-ring').forEach(x => x.remove());
        box.querySelectorAll('.fe-t.sel').forEach(x => x.classList.remove('sel'));
        node()?.classList.add('lift', 'sel');
        ghost = el('div', { class: `fe-ghost ${t.shape}`, style: boxStyle(from) }); box.prepend(ghost);
        guides = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); guides.setAttribute('class', 'fe-guides'); guides.setAttribute('viewBox', `0 0 ${PAGE_W} ${PAGE_H}`); guides.setAttribute('aria-hidden', 'true'); box.prepend(guides);
      };
      if (started) {
        drag = { id: t.id };
        node()?.classList.add('sizing'); box.querySelector('.fe-ring')?.classList.add('sizing');
        label = el('i', { class: 'fe-size' }); box.append(label); sizeLabel();
      }
      try { box.setPointerCapture(id); } catch {}
      function sizeLabel() {
        if (!label) return;
        label.textContent = t.shape === 'round' ? `${t.seats} seats · ${live.w} across` : `${t.seats} seats · ${live.w} × ${live.h}`;
        label.style.left = fu(live.x + live.w / 2); label.style.top = fu(live.y - 14);
      }
      function paint() {
        const n = node(); if (n) n.setAttribute('style', boxStyle(live));
        const ring = box.querySelector('.fe-ring');
        if (ring) { ring.setAttribute('style', boxStyle(live)); const svg = ring.querySelector('svg'); if (svg) ring.replaceChildren(...outline({ ...t, ...live })[0].childNodes); }
        const bar = box.querySelector('.fe-bar');
        if (bar) { const W = 585, H = 88, gap = 22, below = live.y + live.h + gap + H <= PAGE_H + 30; bar.style.top = fu(below ? live.y + live.h + gap : live.y - gap - H); bar.style.left = fu(Math.max(16, Math.min(PAGE_W - 16 - W, live.x + live.w / 2 - W / 2))); }
        sizeLabel();
      }
      const move = ev => {
        if (ev.pointerId !== id) return;
        const p = point(ev, box), dx = p.x - at.x, dy = p.y - at.y;
        if (!started) { if (Math.hypot(dx, dy) * u0 < 8) return; startMove(); }
        if (grip === 'move') {
          let x = from.x + Math.round(dx / STEP) * STEP, y = from.y + Math.round(dy / STEP) * STEP;
          const b = inPage({ x, y, w: from.w, h: from.h });
          const g = lineUp(a, live.page, b, t.id);
          live = { ...live, x: g.x, y: g.y };
          drawGuides(g.lines);
          node()?.setAttribute('style', boxStyle(live));
          // (held at the left or right edge, the page turns)
          const r = box.getBoundingClientRect(), side = ev.clientX < r.left + 50 * u0 ? -1 : ev.clientX > r.right - 50 * u0 ? 1 : 0;
          if (side !== edgeSide) { clearTimeout(edgeTimer); edgeSide = side; if (side) edgeTimer = setTimeout(() => turnWith(side), 700); }
        } else resize(p);
      };
      function turnWith(side) {
        const p = live.page + side; if (p < 0 || p >= pagesOf(a)) return;
        live.page = p; S.page[a.id] = p;
        // the other page's tables, the dragged one over them
        box.querySelectorAll('.fe-t').forEach(n => { if (n.dataset.id !== t.id) n.remove(); });
        ghost?.remove(); ghost = null;
        for (const o of a.tables.filter(x => x.page === p && x.id !== t.id)) box.prepend(tileOf(o, useOf().get(o.id)));
        box.querySelectorAll('.fl-arrow').forEach(n => n.remove());
        const dots = root.querySelectorAll('.fl-dots button'); dots.forEach((d, i) => d.classList.toggle('on', i === p));
        edgeSide = 0;
      }
      function resize(p) {
        let { x, y, w, h } = from; const [mw, mh] = MIN[t.shape];
        if (grip === 'radial') {
          const cx = from.x + from.w / 2, cy = from.y + from.h / 2;
          let d = Math.max(mw, Math.round(2 * Math.hypot(p.x - cx, p.y - cy) / STEP) * STEP);
          d = Math.min(d, 2 * Math.min(cx, PAGE_W - cx, cy, PAGE_H - cy));
          x = Math.round(cx - d / 2); y = Math.round(cy - d / 2); w = h = Math.round(d);
        } else {
          // (sizes go in steps of 10, like a round table's: "6 seats · 330 × 180"; the far side stays put)
          const dx = p.x - at.x, dy = p.y - at.y, sz = v => Math.round(v / STEP) * STEP;
          if (grip.r) w = Math.max(mw, Math.min(PAGE_W - x, sz(from.w + dx)));
          if (grip.l) { w = Math.max(mw, Math.min(from.x + from.w, sz(from.w - dx))); x = from.x + from.w - w; }
          if (grip.b) h = Math.max(mh, Math.min(PAGE_H - y, sz(from.h + dy)));
          if (grip.t) { h = Math.max(mh, Math.min(from.y + from.h, sz(from.h - dy))); y = from.y + from.h - h; }
        }
        const b = { x, y, w, h };
        // (it doesn't grow over another table)
        if (others(a, live.page, t.id).some(o => overlaps(b, o))) return;
        live = { ...live, ...b }; paint();
      }
      const up = ev => {
        if (ev.pointerId !== id) return;
        box.removeEventListener('pointermove', move); box.removeEventListener('pointerup', up); box.removeEventListener('pointercancel', up);
        clearTimeout(edgeTimer);
        drag = null;
        if (!started) { if (S.sel !== t.id) { S.sel = t.id; keep(); } render(); return; }
        let end = { x: live.x, y: live.y, w: live.w, h: live.h };
        if (grip === 'move' && (others(a, live.page, t.id).some(o => overlaps(end, o)))) end = nearestFree(a, live.page, end, t.id) || (live.page === from.page ? { ...from } : end);
        change(() => Object.assign(t, end, { page: live.page }));
        S.sel = t.id; S.page[a.id] = live.page; keep(); render();
      };
      box.addEventListener('pointermove', move); box.addEventListener('pointerup', up); box.addEventListener('pointercancel', up);
      function drawGuides(lines) {
        if (!guides) return;
        guides.innerHTML = lines.map(l => `<line x1="${l.x1}" y1="${l.y1}" x2="${l.x2}" y2="${l.y2}"/>`).join('');
      }
    }
    // Lined up (B4): its left, centre or right within a few px of a neighbour's left, centre or right (and the same top to
    // bottom) → snapped there, with a dashed guide line through the tables lined up (drawn under them, so it shows in the
    // gaps); a centre wins a tie
    function lineUp(a, page, b, except) {
      const list = others(a, page, except);
      const xs = o => [o.x + o.w / 2, o.x, o.x + o.w], ys = o => [o.y + o.h / 2, o.y, o.y + o.h];
      const best = (mine, theirs) => {
        let r = null;
        for (const o of list) theirs(o).forEach((w, j) => { const d = w - mine[j]; if (Math.abs(d) <= SNAP && (!r || Math.abs(d) < Math.abs(r.d) - 0.01)) r = { d, j, at: w }; });
        return r;
      };
      const bx = best(xs(b), xs), by = best(ys(b), ys);
      const x = b.x + (bx ? bx.d : 0), y = b.y + (by ? by.d : 0), nb = { ...b, x, y }, lines = [];
      if (bx) {
        const all = [nb, ...list.filter(o => Math.abs(xs(o)[bx.j] - bx.at) < 0.5)];
        lines.push({ x1: bx.at, y1: Math.min(...all.map(o => o.y + o.h / 2)), x2: bx.at, y2: Math.max(...all.map(o => o.y + o.h / 2)) });
      }
      if (by) {
        const all = [nb, ...list.filter(o => Math.abs(ys(o)[by.j] - by.at) < 0.5)];
        lines.push({ x1: Math.min(...all.map(o => o.x + o.w / 2)), y1: by.at, x2: Math.max(...all.map(o => o.x + o.w / 2)), y2: by.at });
      }
      return { x, y, lines };
    }

    // ---------- the pop-ups (the Counter pop-up's look) ----------
    // (the card of the pop-up open now, S.pop)
    function cardOf(p, use) {
      const cards = { discard: discardCard, rename: renameCard, move: moveCard, area: addAreaCard, several: severalCard, bookings: bookingsCard, event: eventCard,
        areaopts: areaOptsCard, delpage: delPageCard, delarea: delAreaCard, evdel: evDelCard, dup: dupCard, copy: copyCard, qr: qrCard };
      return cards[p?.kind] ? cards[p.kind](use) : null;
    }
    function popLayer(use) {
      const card = cardOf(S.pop, use);
      if (!card) { S.pop = null; return null; }
      return el('div', { class: 'fl-scrim fe-scrim', onclick: e => { if (e.target === e.currentTarget) closePop(); } }, card);
    }
    const xBtn = () => el('button', { type: 'button', class: 'fl-x', 'aria-label': 'Close', onclick: closePop }, icon('x'));
    // (the Move / Merge pop-ups' look, Pack 8 E: 812 wide; the icon in its tinted circle)
    const popHead = (ic, cls, title) => el('div', { class: 'fl-pop-h' }, el('i', { class: `fl-pop-ic mm ${cls}`.trim() }, ic), el('h3', { id: 'fl-pop-t' }, title), xBtn());
    const popOf = (cls, ...kids) => el('div', { class: `fl-pop mm fe-pop ${cls}`.trim(), role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': 'fl-pop-t' }, ...kids);

    // (EL7) "Discard your layout changes?": what changed; Keep editing · Discard changes
    function discardCard() {
      const list = changesOf();
      return popOf('discard', popHead(icon('x'), 'red', 'Discard your layout changes?'),
        el('div', { class: 'fl-card fe-what' }, el('b', {}, `${list.length} change${list.length === 1 ? '' : 's'} not saved`), el('span', {}, list.slice(0, 4).join(' · ') + (list.length > 4 ? ` · and ${list.length - 4} more` : ''))),
        el('div', { class: 'fl-card fe-note' }, 'The Floor stays as it was before you started editing.'),
        el('div', { class: 'fl-btns two mm' }, el('button', { type: 'button', class: 'fl-btn white', onclick: closePop }, 'Keep editing'),
          el('button', { type: 'button', class: 'fl-btn danger', onclick: () => leave() }, icon('trash-2'), 'Discard changes')));
    }
    // What changed since editing started, in words: "Table 9 resized", "Table 13 moved", "10 tables added (21–30)"
    function changesOf() {
      const was = new Map(S.orig.areas.flatMap(a => a.tables.map(t => [t.id, { t, a }]))), now = new Map(allTables().map(x => [x.t.id, x]));
      const out = [], added = [], gone = [];
      for (const [id, { t, a }] of now) {
        const o = was.get(id); if (!o) { added.push(t.name); continue; }
        const bits = [];
        if (o.t.name !== t.name) bits.push(`renamed ${t.name}`);
        if (o.a.id !== a.id) bits.push(`moved to ${a.name}`);
        else if (o.t.x !== t.x || o.t.y !== t.y || o.t.page !== t.page) bits.push('moved');
        if (o.t.w !== t.w || o.t.h !== t.h) bits.push('resized');
        if (o.t.shape !== t.shape) bits.push(`made ${SHAPE_WORD[t.shape].toLowerCase()}`);
        if (o.t.seats !== t.seats) bits.push(`${t.seats} seats`);
        if (bits.length) out.push(`Table ${o.t.name} ${andWords(bits)}`);
      }
      for (const [id, { t }] of was) if (!now.has(id)) gone.push(t.name);
      if (gone.length) out.push(gone.length === 1 ? `Table ${gone[0]} deleted` : `${gone.length} tables deleted (${rangeWords(gone)})`);
      if (added.length) out.push(added.length === 1 ? `Table ${added[0]} added` : `${added.length} tables added (${rangeWords(added)})`);
      const wasA = new Map(S.orig.areas.map(a => [a.id, a]));
      for (const a of S.draft.areas) { const o = wasA.get(a.id); if (!o) out.push(`${a.name} added`); else { if (o.name !== a.name) out.push(`${o.name} renamed ${a.name}`); if ((o.pages || 1) !== (a.pages || 1)) out.push(`${a.name} pages changed`); } }
      for (const o of S.orig.areas) if (!areaOf(o.id)) out.push(`${o.name} deleted`);
      if (S.orig.areas.map(a => a.id).filter(id => areaOf(id)).join() !== S.draft.areas.map(a => a.id).filter(id => wasA.has(id)).join()) out.push('Areas reordered');
      return out;
    }

    // (B7, EL12) Rename: up to 8 characters, unique in the whole restaurant
    function rename(t) { S.pop = { kind: 'rename', id: t.id, value: t.name }; render(); setTimeout(() => { const i = root.querySelector('#fe-name'); i?.focus(); i?.select(); }, 30); }
    function renameCard() {
      const f = findT(S.pop.id); if (!f) return null;
      const v = S.pop.value, clean = cleanName(v), other = clean && takenBy(clean, f.t.id), can = Boolean(clean) && !other && clean !== f.t.name;
      // (EL13: with QR ordering on and the table's QR printed, "Replace Table 9's QR code too?")
      const go = () => { if (!can) return; change(() => { f.t.name = clean; }); const q = qrOf(f.t.id); S.pop = q && q.name !== clean ? { kind: 'qr', id: f.t.id } : null; keep(); render(); };
      const input = el('input', { id: 'fe-name', class: `fe-in${other ? ' bad' : ''}`, value: v, maxlength: '8', autocomplete: 'off', spellcheck: 'false', 'aria-describedby': 'fe-name-n',
        oninput: e => { S.pop.value = e.target.value.slice(0, 8); const pos = e.target.selectionStart; render(); const i = root.querySelector('#fe-name'); i?.focus(); i?.setSelectionRange(pos, pos); },
        onkeydown: e => { if (e.key === 'Enter') go(); } });
      return popOf('rename', popHead(icon('pencil'), 'blue', `Rename Table ${f.t.name}`),
        el('label', { class: 'fl-card fe-field' }, el('small', {}, 'Table name', el('em', { id: 'fe-name-n' }, `${v.length} / 8`)), input,
          other ? el('span', { class: 'fe-bad' }, `Table ${other.t.name} already exists in ${other.a.name} · each table needs its own name`) : null),
        el('div', { class: 'fl-btns two mm' }, el('button', { type: 'button', class: 'fl-btn white', onclick: closePop }, 'Cancel'),
          el('button', { type: 'button', class: 'fl-btn solid', disabled: !can, onclick: go }, icon('check'), 'Save name')));
    }
    // (EL8) Move to area: the other areas, this one greyed
    function moveCard() {
      const f = findT(S.pop.id); if (!f) return null;
      const pick = S.pop.to || null, to = pick && areaOf(pick);
      const row = a => el('button', { type: 'button', role: 'radio', 'aria-checked': String(a.id === pick), class: `fe-opt${a.id === pick ? ' on' : ''}`, disabled: a.id === f.a.id,
        onclick: () => { S.pop.to = a.id; render(); } }, el('i', { class: 'fe-radio' }), el('b', {}, a.name), el('small', {}, a.id === f.a.id ? 'this area' : `${pagesOf(a)} page${pagesOf(a) === 1 ? '' : 's'}`));
      return popOf('move', popHead(icon('log-out'), 'blue', `Move Table ${f.t.name} to another area`),
        el('div', { class: 'fl-card fe-list', role: 'radiogroup' }, ...S.draft.areas.map(row)),
        el('div', { class: 'fl-card fe-note' }, to ? `Table ${f.t.name} lands on the ${to.name}'s first page in a free spot. Drag it into place there.` : `Pick the area for Table ${f.t.name}. It lands on that area's first page in a free spot.`),
        el('div', { class: 'fl-btns two mm' }, el('button', { type: 'button', class: 'fl-btn white', onclick: closePop }, 'Cancel'),
          el('button', { type: 'button', class: 'fl-btn solid', disabled: !to, onclick: () => moveToArea(f.t.id, pick) }, icon('log-out'), to ? `Move to ${to.name}` : 'Move')));
    }
    // (EL9) Add area: a name; it starts with one empty page and shows on the Floor once the layout is saved
    function addAreaCard() {
      const v = S.pop.value || '', clean = v.replace(/\s+/g, ' ').trim().slice(0, 30), dup = clean && S.draft.areas.some(a => key(a.name) === key(clean));
      const go = () => {
        if (!clean || dup) return;
        const a = { id: `a${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`, name: clean, pages: 1, tables: [] };
        change(() => S.draft.areas.push(a));
        S.pop = null; S.area = a.id; S.page[a.id] = 0; S.sel = null; keep(); render();
      };
      const input = el('input', { id: 'fe-area', class: `fe-in${dup ? ' bad' : ''}`, value: v, maxlength: '30', autocomplete: 'off', placeholder: 'e.g. Garden',
        oninput: e => { S.pop.value = e.target.value; const pos = e.target.selectionStart; render(); const i = root.querySelector('#fe-area'); i?.focus(); i?.setSelectionRange(pos, pos); },
        onkeydown: e => { if (e.key === 'Enter') go(); } });
      setTimeout(() => { const i = root.querySelector('#fe-area'); if (i && document.activeElement !== i) i.focus(); }, 30);
      return popOf('addarea', popHead(icon('plus'), 'blue', 'Add area'),
        el('label', { class: 'fl-card fe-field' }, el('small', {}, 'Area name'), input, dup ? el('span', { class: 'fe-bad' }, `${clean} already exists · each area needs its own name`) : null),
        el('div', { class: 'fl-card fe-note' }, 'The new area starts with one empty page. It shows on the Floor after you save the layout.'),
        el('div', { class: 'fl-btns two mm' }, el('button', { type: 'button', class: 'fl-btn white', onclick: () => { S.pop = null; if (!S.draft.areas.length && !changed()) leave(); else render(); } }, 'Cancel'),
          el('button', { type: 'button', class: 'fl-btn solid', disabled: !clean || dup, onclick: go }, icon('plus'), 'Add area')));
    }
    // (EL11) a table with bookings coming: Keep table · Delete, cancel bookings · Move bookings
    function bookingsCard() {
      const f = findT(S.pop.id); if (!f) return null;
      const now = Date.now(), list = bookingsOn(f.t.id, now), when = r => whenOf(r.at, now);
      // (B1, nothing is live until Save layout: the bookings are cancelled, and their guests messaged, when the layout is
      // saved with the table deleted; Undo or Discard keeps them)
      const del = () => {
        const name = f.t.name, id = f.t.id;
        change(() => { f.a.tables.splice(f.a.tables.indexOf(f.t), 1); });
        S.cancel[id] = list.map(r => r.id);
        S.pop = null; S.sel = null; keep(); render();
        say({ b: `Table ${name} deleted`, t: ` · ${list.length === 1 ? 'its booking is' : `its ${list.length} bookings are`} cancelled when you save the layout` });
      };
      return popOf('bookings', popHead(icon('calendar'), 'orange', `Table ${f.t.name} has ${list.length} upcoming booking${list.length === 1 ? '' : 's'}`),
        el('div', { class: 'fl-card fe-books' }, ...list.slice(0, 4).map(r => el('div', { class: 'fe-book' }, el('b', {}, when(r)), el('span', {}, `${r.first || 'Guest'} · ${r.guests} guests`)))),
        el('div', { class: 'fl-card fe-note' }, 'Move the bookings to another table first, or delete the table anyway and cancel them. The guests get a cancellation message.'),
        el('div', { class: 'fl-btns three mm' }, el('button', { type: 'button', class: 'fl-btn white', onclick: closePop }, 'Keep table'),
          el('button', { type: 'button', class: 'fl-btn white red', onclick: del }, icon('trash-2'), 'Delete, cancel bookings'),
          el('button', { type: 'button', class: 'fl-btn solid', onclick: () => moveBookings(f.t.id) }, 'Move bookings')));
    }
    // (Update Pack 9, B5) "Table 9 is in the ‹event› · remove it from the event and delete?": Keep table · Remove and
    // delete (then the bookings question when it has bookings coming). It leaves the event when the layout is saved with
    // it deleted; Undo or Discard keeps it there.
    function eventCard() {
      const f = findT(S.pop.id); if (!f) return null;
      // (the event ended meanwhile: no question; Delete again deletes it at once)
      const list = eventsOn(f.t.id); if (!list.length) return null;
      return popOf('event', popHead(evIcon(), 'blue', `Table ${f.t.name} is in ${eventWords(list)}`),
        el('div', { class: 'fl-card fe-note' }, `Remove it from the ${list.length === 1 ? 'event' : 'events'} and delete?`),
        el('div', { class: 'fl-btns two mm' }, el('button', { type: 'button', class: 'fl-btn white', onclick: closePop }, 'Keep table'),
          el('button', { type: 'button', class: 'fl-btn danger', onclick: () => { S.pop = null; remove(f.t.id, true); } }, icon('trash-2'), 'Remove and delete')));
    }
    // ("the ‹event›"; a name that starts with The as it is; "2 events")
    const eventWords = list => { const name = String(list[0]?.name || '').trim(); return list.length === 1 ? `${/^the\s/i.test(name) ? '' : 'the '}${name}` : `${list.length} events`; };
    // (Update Pack 9, B5, B6) The same question when tables in an event that hasn't ended would go with their page or their
    // area (Delete the tables too, or the last area): "3 tables are in the ‹event›" · "Tables 9, 11 and 13 · remove them
    // from the event and delete?" · Keep tables (back to the Delete pop-up, nothing deleted) · Remove and delete. They
    // leave the event when the layout is saved, as one table does.
    function askEvents(p, list) {
      const ids = list.filter(t => eventsOn(t.id).length).map(t => t.id);
      if (!ids.length) return false;
      S.pop = { kind: 'evdel', ids, back: p }; render(); return true;
    }
    function evDelCard(use) {
      const p = S.pop, back = p.back, list = p.ids.map(id => findT(id)?.t).filter(t => t && eventsOn(t.id).length);
      // (the events ended meanwhile: back to the Delete pop-up, where Delete goes ahead with no question)
      if (!list.length || !back) { S.pop = back || null; return back ? cardOf(back, use) : null; }
      const evs = [...new Map(list.flatMap(t => eventsOn(t.id)).map(e => [e.id, e])).values()], one = list.length === 1;
      return popOf('event', popHead(evIcon(), 'blue', `${one ? `Table ${list[0].name} is` : `${list.length} tables are`} in ${eventWords(evs)}`),
        el('div', { class: 'fl-card fe-note' }, `${one ? 'Remove it' : `Tables ${andWords(rangeParts(list.map(t => t.name)))} · remove them`} from the ${evs.length === 1 ? 'event' : 'events'} and delete?`),
        el('div', { class: 'fl-btns two mm' }, el('button', { type: 'button', class: 'fl-btn white', onclick: closePop }, one ? 'Keep table' : 'Keep tables'),
          el('button', { type: 'button', class: 'fl-btn danger', onclick: () => { S.pop = back; runDelete(back, useOf()); } }, icon('trash-2'), 'Remove and delete')));
    }
    // ("Tonight · 9:30 PM", "Sat, 29 Nov · 1:00 PM")
    function whenOf(at, now = Date.now()) {
      const d = new Date(at);
      if (new Date(now).toDateString() === d.toDateString()) return `${d.getHours() >= 17 ? 'Tonight' : 'Today'} · ${ctx.clock(at)}`;
      return `${d.toLocaleDateString('en-IN', { weekday: 'short' })}, ${d.getDate()} ${d.toLocaleDateString('en-IN', { month: 'short' })} · ${ctx.clock(at)}`;
    }
    // (EL11, Move bookings) Pick a table on the Floor for each booking in turn, then the table goes. Only tables of the
    // saved floor take bookings; the ones deleted here can't be picked.
    function moveBookings(id) {
      const f = findT(id); if (!f) return;
      const list = bookingsOn(id), B = window.RestroBookings, name = f.t.name;
      const here = new Set(allTables().map(x => x.t.id));
      const skip = (window.RestroFloorLayout?.get?.().areas || []).flatMap(a => a.tables.map(t => t.id)).filter(x => x === id || !here.has(x));
      S.pop = null; keep();
      let moved = 0;
      const next = i => {
        const r = list[i];
        if (!r) {
          const g = findT(id); if (!g || !S) return;
          delete S.cancel[id];
          change(() => { g.a.tables.splice(g.a.tables.indexOf(g.t), 1); });
          S.sel = null; keep(); render();
          say({ b: `Table ${name} deleted`, t: ` · ${moved === 1 ? 'its booking' : `its ${moved} bookings`} moved` });
          return;
        }
        ctx.pickTable({ who: r.first || 'Guest', guests: r.guests, at: r.at, except: r.id, when: whenOf(r.at), from: id, skip,
          onPick: ids => { if (!ids.length) return; B?.saveReservation?.({ id: r.id, tables: ids }); moved++; next(i + 1); },
          onBack: () => { if (moved) say({ b: `${moved} booking${moved === 1 ? '' : 's'} moved`, t: ` · Table ${name} still has ${list.length - moved}` }); } });
      };
      next(0);
    }

    // ---------- Add several tables (B8: EL4, EL4b, EL4c, EL5) ----------
    function severalStart() { return { shape: 'rect', count: 10, seats: 4, prefix: '', from: freeRun('', 10), fromTyped: false }; }
    // the first number from which `count` names in a row are all free
    function freeRun(prefix, count) { for (let n = 1; n < 9999; n++) { let ok = true; for (let i = 0; i < count; i++) if (takenBy(`${prefix}${n + i}`)) { ok = false; n += i; break; } if (ok) return n; } return 1; }
    const namesOf = p => Array.from({ length: p.count }, (_, i) => `${p.prefix}${p.from + i}`);
    // Where they go (B8): in neat rows, on this page when it has no tables yet, else on a new page (as many as needed)
    function severalPlan(p) {
      // (EL5: rows from the page's top left, 118 in and 130 down, 116 apart side by side and 126 row to row)
      const a = curArea(), [w, h] = NEW[p.shape], x0 = 118, y0 = 130, gx = 116, gy = 126;
      const cols = Math.max(1, Math.floor((PAGE_W - 2 * x0 + gx) / (w + gx))), rows = Math.max(1, Math.floor((PAGE_H - y0 - 30 + gy) / (h + gy))), per = cols * rows;
      const here = pageNow(a), empty = !a.tables.some(t => t.page === here);
      const first = empty ? here : pagesOf(a), n = Math.ceil(p.count / per);
      return { a, w, h, fits: empty, pages: Array.from({ length: n }, (_, i) => first + i), place: i => {
        const pg = first + Math.floor(i / per), k = i % per, r = Math.floor(k / cols), c = k % cols;
        return { page: pg, x: x0 + c * (w + gx), y: y0 + r * (h + gy), w, h };
      } };
    }
    function severalCard() {
      const p = S.pop, a = curArea(); if (!a) return null;
      const names = namesOf(p), taken = names.map(n => takenBy(n)).find(Boolean), okName = names.every(n => n.length <= 8), plan = severalPlan(p);
      const can = !taken && okName && p.count > 0;
      // (EL4: "Next free numbers suggested · type your own if you like · AC hall · new page 3"; EL4b, own names: "AC hall · new
      // page 3, they don't fit on pages 1–2")
      const n0 = pagesOf(a), where = plan.fits ? `${a.name} · page ${plan.pages[0] + 1}` : `${a.name} · new page${plan.pages.length > 1 ? 's' : ''} ${plan.pages.map(x => x + 1).join(', ')}`;
      const hint = p.prefix || p.fromTyped ? `${where}${plan.fits ? '' : `, they don’t fit on page${n0 > 1 ? `s 1–${n0}` : ' 1'}`}` : `Next free numbers suggested · type your own if you like · ${where}`;
      const shapeBtn = s => el('button', { type: 'button', role: 'radio', 'aria-checked': String(p.shape === s), class: `fe-shape${p.shape === s ? ' on' : ''}`, onclick: () => { p.shape = s; render(); } }, el('i', { class: `fe-sh ${s}` }), SHAPE_WORD[s]);
      const stepper = (label, k, lo, hi) => el('div', { class: 'fl-card fe-stepcard' }, el('small', {}, label),
        el('div', { class: 'fe-step' }, el('button', { type: 'button', class: 'fe-pm', 'aria-label': `Fewer`, disabled: p[k] <= lo, onclick: () => { p[k] = Math.max(lo, p[k] - 1); if (k === 'count' && !p.fromTyped) p.from = freeRun(p.prefix, p.count); render(); } }, icon('minus')),
          el('b', {}, String(p[k])),
          el('button', { type: 'button', class: 'fe-pm', 'aria-label': `More`, disabled: p[k] >= hi, onclick: () => { p[k] = Math.min(hi, p[k] + 1); if (k === 'count' && !p.fromTyped) p.from = freeRun(p.prefix, p.count); render(); } }, icon('plus'))));
      const refocus = (id, pos) => { const i = root.querySelector(id); i?.focus(); try { i?.setSelectionRange(pos, pos); } catch {} };
      const go = () => {
        if (!can) return;
        const ids = [];
        change(() => names.forEach((name, i) => { const b = plan.place(i); const t = { id: newId(), name, seats: p.seats, shape: p.shape, ...b }; ids.push(t.id); a.tables.push(t); if (b.page >= pagesOf(a)) a.pages = b.page + 1; }));
        S.added.push(...ids); S.pop = null; S.sel = null; S.page[a.id] = plan.pages[0]; keep(); render();
        say({ b: `${names.length} table${names.length === 1 ? '' : 's'} added`, t: ` · Table${names.length === 1 ? '' : 's'} ${rangeWords(names)} on page ${plan.pages[0] + 1} · drag them into place` });
      };
      return popOf('several', popHead(icon('plus'), 'blue', 'Add several tables'),
        el('div', { class: 'fl-card fe-shapes' }, el('small', {}, 'Shape'), el('div', { class: 'fe-shrow', role: 'radiogroup' }, ...['round', 'oval', 'rect'].map(shapeBtn))),
        el('div', { class: 'fe-two' }, stepper('How many tables', 'count', 1, 60), stepper('Seats at each table', 'seats', 1, 30)),
        el('div', { class: 'fl-card fe-names' }, el('small', { class: 'fe-cap' }, 'Names'),
          el('div', { class: 'fe-nrow' },
            el('label', { class: 'fe-nf pre' }, el('small', {}, 'Prefix (optional)'), el('input', { id: 'fe-pre', class: 'fe-in', value: p.prefix, maxlength: '6', placeholder: 'e.g. E, T, VIP', autocomplete: 'off',
              oninput: e => { const pos = e.target.selectionStart; p.prefix = e.target.value.replace(/\s+/g, ' ').slice(0, 6); p.from = freeRun(p.prefix, p.count); p.fromTyped = false; render(); refocus('#fe-pre', pos); } })),
            el('label', { class: 'fe-nf from' }, el('small', {}, 'Start from'), el('input', { id: 'fe-from', class: 'fe-in', value: String(p.from), inputmode: 'numeric', maxlength: '4', autocomplete: 'off',
              oninput: e => { const pos = e.target.selectionStart; p.from = Math.max(1, Math.min(9999, Number(e.target.value.replace(/\D/g, '')) || 1)); p.fromTyped = true; render(); refocus('#fe-from', pos); } })),
            taken ? el('div', { class: 'fe-will bad' }, el('small', {}, 'Already taken'), el('b', {}, `${taken.t.name} already exists in ${taken.a.name}`))
              : el('div', { class: 'fe-will' }, el('small', {}, 'Tables will be'), el('b', {}, names.length > 1 ? `${names[0]} – ${names[names.length - 1]}` : names[0]))),
          el('p', { class: 'fe-hint' }, okName ? hint : 'Names can be up to 8 characters')),
        el('div', { class: 'fl-btns two mm' }, el('button', { type: 'button', class: 'fl-btn white', onclick: closePop }, 'Cancel'),
          el('button', { type: 'button', class: 'fl-btn solid', disabled: !can, onclick: go }, icon('plus'), `Add ${p.count} table${p.count === 1 ? '' : 's'}`)));
    }

    // ---------- the area's options (B6: EL6), its pages (EL16), Duplicate (EL18), Delete (EL17), Copy layout (EL19) ----------
    const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
    const tablesRange = names => `${names.length === 1 ? 'Table' : 'Tables'} ${rangeWords(names)}`;
    const tablesAnd = names => `${names.length === 1 ? 'Table' : 'Tables'} ${andWords(sortNames(names))}`;
    const cleanArea = v => String(v || '').replace(/\s+/g, ' ').trim().slice(0, 30);
    const areaTaken = (name, except = null) => S.draft.areas.some(a => a.id !== except && key(a.name) === key(name));
    const newAreaId = () => `a${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;
    // (a suggested prefix for the copies: the new area's first letter, R for Rooftop hall, G for Garden: EL18, EL19)
    const firstLetter = name => (String(name || '').trim().match(/^[A-Za-z]/)?.[0] || '').toUpperCase();
    // (a table that never goes with a page or an area: in use now (B2), or with bookings coming)
    const busyOf = (id, use) => use.has(id) || bookingsOn(id).length > 0;
    const busyWords = (list, use) => (list.every(t => use.has(t.id)) ? 'in use' : list.some(t => use.has(t.id)) ? 'in use or booked' : 'booked');
    // (the area the tables of a deleted area go to: the next tab, else the one before)
    const neighbour = a => { const i = S.draft.areas.indexOf(a); return S.draft.areas[i + 1] || S.draft.areas[i - 1] || null; };
    const ways = (p, list) => el('div', { class: 'fe-wrow', role: 'radiogroup' }, ...list.map(([how, title, sub, off]) =>
      el('button', { type: 'button', role: 'radio', 'aria-checked': String(p.how === how), class: `fe-way${p.how === how ? ' on' : ''}`, disabled: Boolean(off), onclick: () => { p.how = how; render(); } },
        el('i', { class: 'fe-radio' }), el('span', {}, el('b', {}, title), el('small', {}, sub)))));

    // The options work on the layout as they go; Cancel (or the close button) puts it back as it was, Done keeps it all as
    // one change (one Undo)
    const optsPop = a => ({ kind: 'areaopts', id: a.id, name: a.name, before: JSON.stringify(plain(S.draft)) });
    function areaOptions() {
      if (Date.now() < tabsQuietUntil) return;
      const a = curArea(); if (!a) return;
      S.sel = null; S.pop = optsPop(a); render();
    }
    function optsDone(p) {
      const a = areaOf(p.id), clean = cleanArea(p.name);
      if (a && clean && !areaTaken(clean, a.id)) a.name = clean;
      if (JSON.stringify(plain(S.draft)) !== p.before) { S.hist.push(p.before); if (S.hist.length > 80) S.hist.shift(); S.fut = []; }
    }
    function areaOptsCard(use) {
      const p = S.pop, a = areaOf(p.id); if (!a) return null;
      const clean = cleanArea(p.name), dup = clean && areaTaken(clean, a.id), pages = pagesOf(a), n = a.tables.length;
      const done = () => { if (!clean || dup) return; optsDone(p); S.pop = null; keep(); render(); };
      const input = el('input', { id: 'fe-aname', class: `fe-in${dup ? ' bad' : ''}`, value: p.name, maxlength: '30', autocomplete: 'off',
        oninput: e => { p.name = e.target.value; const pos = e.target.selectionStart; render(); const i = root.querySelector('#fe-aname'); i?.focus(); i?.setSelectionRange(pos, pos); },
        onkeydown: e => { if (e.key === 'Enter') done(); } });
      const tile = i => {
        const k = a.tables.filter(t => t.page === i).length;
        return el('div', { class: 'fe-page' }, el('span', {}, el('b', {}, `Page ${i + 1}`), el('small', {}, k ? plural(k, 'table') : 'No tables')),
          el('button', { type: 'button', class: 'fe-pdel', 'aria-label': `Delete page ${i + 1}`, disabled: pages < 2, onclick: () => askPage(a, i) }, icon('trash-2')));
      };
      // (B6: the last area can be deleted, with all its tables; not while one of them is in use or booked)
      const last = S.draft.areas.length === 1, busyT = last ? a.tables.filter(t => busyOf(t.id, use)) : [];
      const held = busyT.length ? { b: `${tablesAnd(busyT.map(t => t.name))} ${busyT.length === 1 ? 'is' : 'are'} ${busyWords(busyT, use)}`, t: ` · delete once ${busyT.length === 1 ? 'it’s' : 'they’re'} free` } : null;
      const line = held ? `${held.b}${held.t}` : !n ? 'Duplicate copies the layout · Delete removes the area' : last ? `Duplicate copies the layout · Delete removes it with its ${plural(n, 'table')}` : `Duplicate copies the layout · Delete asks about its ${plural(n, 'table')}`;
      return popOf('areaopts', popHead(icon('pencil'), 'blue', a.name),
        el('label', { class: 'fl-card fe-field' }, el('small', {}, 'Area name'), input, dup ? el('span', { class: 'fe-bad' }, `${clean} already exists · each area needs its own name`) : null),
        el('div', { class: 'fl-card fe-pages' }, el('p', { class: 'fe-cap2' }, el('b', {}, 'Pages'), ' staff swipe between pages on the Floor'),
          el('div', { class: 'fe-pgrid' }, ...Array.from({ length: pages }, (_, i) => tile(i)),
            el('button', { type: 'button', class: 'fe-addpage', onclick: () => { a.pages = pages + 1; keep(); render(); } }, icon('plus'), 'Add page'))),
        el('div', { class: 'fl-card fe-acts' },
          el('button', { type: 'button', class: 'fe-act blue', disabled: !n, onclick: () => openDup(a) }, icon('copy'), 'Duplicate area'),
          el('button', { type: 'button', class: 'fe-act red', 'aria-disabled': held ? 'true' : null, onclick: () => (held ? say(held) : openDelArea(a)) }, icon('trash-2'), 'Delete area'),
          el('p', {}, line)),
        el('div', { class: 'fl-btns two mm' }, el('button', { type: 'button', class: 'fl-btn white', onclick: closePop }, 'Cancel'),
          el('button', { type: 'button', class: 'fl-btn solid', disabled: !clean || dup, onclick: done }, icon('check'), 'Done')));
    }

    // (EL16) A page with tables asks first: Move them to page 1, or Delete the tables too (the ones in use or booked always
    // move); an empty page goes at once
    function askPage(a, i) {
      if (!a.tables.some(t => t.page === i)) { deletePage(a, i, 'move', useOf()); keep(); render(); return; }
      S.pop = { kind: 'delpage', id: a.id, page: i, how: 'move', back: S.pop }; render();
    }
    // (EL16: "Placed in free spots · drag them into place")
    function deletePage(a, p, how, use) {
      const to = p === 0 ? 1 : 0, n = pagesOf(a);
      for (const t of a.tables.filter(x => x.page === p)) {
        if (how === 'delete' && !busyOf(t.id, use)) { a.tables.splice(a.tables.indexOf(t), 1); continue; }
        const b = nearestFree(a, to, { x: t.x, y: t.y, w: t.w, h: t.h }, t.id);
        Object.assign(t, { page: to, ...(b || { x: t.x, y: t.y, w: t.w, h: t.h }) });
      }
      for (const t of a.tables) if (t.page > p) t.page--;
      a.pages = Math.max(1, n - 1);
      S.page[a.id] = Math.min(S.page[a.id] || 0, a.pages - 1);
    }
    // (owner, 30 Nov 2026: a page whose tables don't all fit on page 1 can't be deleted) → how many of the tables that move
    // find no free spot there
    function noRoom(a, p, how, use) {
      const to = p === 0 ? 1 : 0, tmp = { ...a, tables: a.tables.map(t => ({ ...t })) };
      let n = 0;
      for (const t of tmp.tables.filter(x => x.page === p)) {
        if (how === 'delete' && !busyOf(t.id, use)) { tmp.tables.splice(tmp.tables.indexOf(t), 1); continue; }
        const b = nearestFree(tmp, to, { x: t.x, y: t.y, w: t.w, h: t.h }, t.id);
        if (b) Object.assign(t, { page: to, ...b }); else n++;
      }
      return n;
    }
    function delPageCard(use) {
      const p = S.pop, a = areaOf(p.id); if (!a) return null;
      const on = a.tables.filter(t => t.page === p.page), busyT = on.filter(t => busyOf(t.id, use)), free = on.length - busyT.length, to = p.page === 0 ? 2 : 1;
      if (!free && p.how === 'delete') p.how = 'move';
      // (worked out once for each choice while the pop-up is open)
      p.full = p.full || {}; if (p.full[p.how] == null) p.full[p.how] = noRoom(a, p.page, p.how, use);
      const full = p.full[p.how] > 0;
      // (owner, 30 Nov 2026: Delete page stays red; tapped while page 1 has no room, the note says so in red, in place of
      // its usual words, until the other choice is picked)
      const go = () => {
        if (full) { p.said = p.how; render(); return; }
        // (B5: a free table in an event that hasn't ended asks first)
        if (p.how === 'delete' && askEvents(p, on.filter(t => !busyOf(t.id, use)))) return;
        runDelete(p, use);
      };
      const verb = busyT.length === 1 ? 'is' : 'are';
      return popOf('delpage', popHead(icon('trash-2'), 'red', `Delete page ${p.page + 1} of ${a.name}?`),
        el('div', { class: 'fl-card fe-ways' }, el('small', {}, `Page ${p.page + 1} has ${plural(on.length, 'table')} · ${tablesRange(on.map(t => t.name))}`),
          ways(p, [['move', `Move them to page ${to}`, 'Placed in free spots · drag them into place'],
            ['delete', 'Delete the tables too', busyT.length ? (free ? `Only the ${plural(free, 'free table')} · ${busyT.length} ${verb} in use or booked` : `${on.length === 1 ? 'It is' : `All ${on.length} are`} in use or booked`) : on.length === 1 ? 'The table is free' : `All ${on.length} tables are free`, !free]])),
        full && p.said === p.how ? el('div', { class: 'fl-card fe-note bad', role: 'alert' }, `Page ${to} is full · page ${p.page + 1} can’t be deleted until its tables fit there`)
          : busyT.length ? el('div', { class: 'fl-card fe-note' }, `${tablesAnd(busyT.map(t => t.name))} ${verb} in use or booked, so ${busyT.length === 1 ? 'it always moves' : 'they always move'} to page ${to}. ${busyT.length === 1 ? 'It' : 'They'} can’t be deleted.`) : null,
        el('div', { class: 'fl-btns two mm' }, el('button', { type: 'button', class: 'fl-btn white', onclick: closePop }, 'Cancel'),
          el('button', { type: 'button', class: 'fl-btn danger', onclick: go }, icon('trash-2'), 'Delete page')));
    }

    // (EL17) Delete area: Move them to another area (onto new pages there, where they stood), or Delete the tables too (the
    // ones in use or booked always move). The area they move to is the staff's choice (owner, 30 Nov 2026): the areas listed
    // under the choices, the next tab picked to begin with. The last area takes its tables with it (B6).
    function openDelArea(a) { optsDone(S.pop); S.pop = { kind: 'delarea', id: a.id, how: 'move', to: neighbour(a)?.id || null, back: optsPop(a) }; render(); }
    // (the area picked for the tables that move; none when it is the last area)
    const areaTo = (p, a) => (p.to && p.to !== a.id && areaOf(p.to)) || neighbour(a);
    // (Delete page, Delete area, once asked: the page or the area goes as chosen)
    function runDelete(p, use) {
      const a = areaOf(p.id); if (!a) { S.pop = null; render(); return; }
      if (p.kind === 'delpage') { deletePage(a, p.page, p.how, use); S.pop = p.back || null; keep(); render(); }
      else removeArea(a, areaTo(p, a), p.how, use);
    }
    function delAreaCard(use) {
      const p = S.pop, a = areaOf(p.id); if (!a) return null;
      const to = areaTo(p, a), n = a.tables.length, pages = pagesOf(a), busyT = a.tables.filter(t => busyOf(t.id, use)), free = n - busyT.length;
      if (!free && p.how === 'delete') p.how = 'move';
      const parts = [];
      if (!n) parts.push(el('div', { class: 'fl-card fe-note' }, `${a.name} has no tables.`));
      else if (!to) parts.push(el('div', { class: 'fl-card fe-note' }, `${a.name} has ${plural(n, 'table')} on ${plural(pages, 'page')}. It’s the only area, so its tables are deleted too, and the Floor shows Set up your floor until an area is added.`));
      else {
        parts.push(el('div', { class: 'fl-card fe-ways' }, el('small', {}, `${a.name} has ${plural(n, 'table')} on ${plural(pages, 'page')}`),
          // ("Non-AC · placed on a new page", as drawn, however many pages they take: owner, 30 Nov 2026)
          ways(p, [['move', 'Move them to another area', `${to.name} · placed on a new page`],
            ['delete', 'Delete the tables too', busyT.length ? (free ? `Only the ${plural(free, 'free table')} · ${busyT.length} ${busyT.length === 1 ? 'is' : 'are'} in use or booked` : `All ${n} are in use or booked`) : n === 1 ? 'The table is free' : `All ${n} tables are free`, !free]])));
        // (the area they go to, whenever tables move: all of them, or the ones in use or booked)
        if (p.how === 'move' || busyT.length) {
          const row = x => el('button', { type: 'button', role: 'radio', 'aria-checked': String(x.id === to.id), class: `fe-opt${x.id === to.id ? ' on' : ''}`, onclick: () => { p.to = x.id; render(); } },
            el('i', { class: 'fe-radio' }), el('b', {}, x.name), el('small', {}, plural(pagesOf(x), 'page')));
          parts.push(el('div', { class: 'fl-card fe-list fe-to', role: 'radiogroup', 'aria-label': 'Move them to' },
            el('small', {}, p.how === 'move' ? 'Move them to' : `The ${busyT.length === 1 ? 'table' : 'tables'} in use or booked move to`),
            ...S.draft.areas.filter(x => x.id !== a.id).map(row)));
        }
        parts.push(el('div', { class: 'fl-card fe-note' }, 'Tables in use or booked always move, so their orders and bookings stay safe.'));
      }
      return popOf('delarea', popHead(icon('trash-2'), 'red', `Delete the ${a.name} area?`), ...parts,
        el('div', { class: 'fl-btns two mm' }, el('button', { type: 'button', class: 'fl-btn white', onclick: closePop }, 'Cancel'),
          // (B5: the tables that would be deleted, the free ones with Delete the tables too or all of the last area's, ask
          // first when one is in an event that hasn't ended)
          el('button', { type: 'button', class: 'fl-btn danger', onclick: () => {
            if (askEvents(p, !to ? a.tables : p.how === 'delete' ? a.tables.filter(t => !busyOf(t.id, use)) : [])) return;
            runDelete(p, use);
          } }, icon('trash-2'), 'Delete area')));
    }
    function removeArea(a, to, how, use) {
      const name = a.name, mv = to ? a.tables.filter(t => how === 'move' || busyOf(t.id, use)) : [], gone = a.tables.length - mv.length;
      let first = 0;
      change(() => {
        if (to && mv.length) {
          // (each page with tables moving becomes a new page there, the tables where they stood)
          const base = pagesOf(to), used = [...new Set(mv.map(t => t.page))].sort((x, y) => x - y);
          for (const t of mv) to.tables.push({ ...t, page: base + used.indexOf(t.page) });
          to.pages = base + used.length; first = base;
        }
        S.draft.areas.splice(S.draft.areas.indexOf(a), 1);
      });
      S.pop = null; S.sel = null; S.area = (to && mv.length ? to.id : null) || to?.id || S.draft.areas[0]?.id || null;
      if (to && mv.length) S.page[to.id] = first;
      keep(); render();
      const bits = [gone ? `${plural(gone, 'table')} deleted` : '', mv.length ? `${plural(mv.length, 'table')} moved to ${to.name}, page ${first + 1}` : ''].filter(Boolean);
      say({ b: `${name} deleted`, t: bits.map(x => ` · ${x}`).join('') });
    }

    // (EL18, EL19) The names of the copies: Prefix (optional) · Start from · "Tables will be R1 – R20" (red when one is taken)
    const namesStart = (count, prefix) => ({ count, prefix, prefixTyped: false, from: freeRun(prefix, count), fromTyped: false });
    function namesCard(p, names, taken, okName) {
      const refocus = (id, pos) => { const i = root.querySelector(id); i?.focus(); try { i?.setSelectionRange(pos, pos); } catch {} };
      return el('div', { class: 'fl-card fe-names copy' }, el('p', { class: 'fe-cap2' }, el('b', {}, 'Table names'), ' names must be unique, so the copies get new ones'),
        el('div', { class: 'fe-nrow' },
          el('label', { class: 'fe-nf pre' }, el('small', {}, 'Prefix (optional)'), el('input', { id: 'fe-pre', class: 'fe-in', value: p.prefix, maxlength: '6', placeholder: 'e.g. E, T, VIP', autocomplete: 'off',
            oninput: e => { const pos = e.target.selectionStart; p.prefix = e.target.value.replace(/\s+/g, ' ').slice(0, 6); p.prefixTyped = true; p.from = freeRun(p.prefix, p.count); p.fromTyped = false; render(); refocus('#fe-pre', pos); } })),
          el('label', { class: 'fe-nf from' }, el('small', {}, 'Start from'), el('input', { id: 'fe-from', class: 'fe-in', value: String(p.from), inputmode: 'numeric', maxlength: '4', autocomplete: 'off',
            oninput: e => { const pos = e.target.selectionStart; p.from = Math.max(1, Math.min(9999, Number(e.target.value.replace(/\D/g, '')) || 1)); p.fromTyped = true; render(); refocus('#fe-from', pos); } })),
          taken ? el('div', { class: 'fe-will bad' }, el('small', {}, 'Already taken'), el('b', {}, `${taken.t.name} already exists in ${taken.a.name}`))
            : el('div', { class: 'fe-will' }, el('small', {}, 'Tables will be'), el('b', {}, !names.length ? '—' : names.length > 1 ? `${names[0]} – ${names[names.length - 1]}` : names[0]))),
        okName ? null : el('p', { class: 'fe-hint' }, 'Names can be up to 8 characters'));
    }
    // A copy of an area's floor plan (B9): every table's shape, size, place and seats, and the pages; named in the order
    // of the tables' own names (R1 where 1 stood). Into a new area (Duplicate), or an empty one (Copy layout).
    function copyInto(src, dst, name, names) {
      const order = sortNames(src.tables.map(t => t.name)), byName = new Map(src.tables.map(t => [t.name, t]));
      const made = order.map((nm, i) => { const t = byName.get(nm); return { id: newId(), name: names[i], seats: t.seats, shape: t.shape, page: t.page, x: t.x, y: t.y, w: t.w, h: t.h }; });
      let a = dst;
      change(() => {
        if (!a) { a = { id: newAreaId(), name, pages: pagesOf(src), tables: [] }; S.draft.areas.push(a); }
        else a.pages = Math.max(pagesOf(a), pagesOf(src));
        a.tables.push(...made);
      });
      S.added.push(...made.map(t => t.id)); S.pop = null; S.sel = null; S.area = a.id; S.page[a.id] = 0; keep(); render();
      say(dst ? { b: `${plural(made.length, 'table')} copied from ${src.name}`, t: ` · ${tablesRange(names)} · drag them into place` }
        : { b: `${name} added`, t: ` · ${tablesRange(names)} on ${plural(pagesOf(a), 'page')}` });
    }
    function openDup(a) {
      optsDone(S.pop);
      S.pop = { kind: 'dup', id: a.id, value: '', ...namesStart(a.tables.length, ''), back: optsPop(a) }; render();
      setTimeout(() => root.querySelector('#fe-dname')?.focus(), 30);
    }
    function dupCard() {
      const p = S.pop, a = areaOf(p.id); if (!a) return null;
      const clean = cleanArea(p.value), dup = clean && areaTaken(clean), names = namesOf(p), taken = names.map(x => takenBy(x)).find(Boolean), okName = names.every(x => x.length <= 8);
      const can = Boolean(clean) && !dup && !taken && okName;
      const go = () => { if (can) copyInto(a, null, clean, names); };
      const input = el('input', { id: 'fe-dname', class: `fe-in${dup ? ' bad' : ''}`, value: p.value, maxlength: '30', autocomplete: 'off', placeholder: 'e.g. Rooftop hall',
        oninput: e => {
          p.value = e.target.value; const pos = e.target.selectionStart;
          if (!p.prefixTyped) { p.prefix = firstLetter(p.value); if (!p.fromTyped) p.from = freeRun(p.prefix, p.count); }
          render(); const i = root.querySelector('#fe-dname'); i?.focus(); i?.setSelectionRange(pos, pos);
        }, onkeydown: e => { if (e.key === 'Enter') go(); } });
      return popOf('dup', popHead(icon('copy'), 'blue', `Duplicate ${a.name}`),
        el('label', { class: 'fl-card fe-field' }, el('small', {}, 'New area name'), input, dup ? el('span', { class: 'fe-bad' }, `${clean} already exists · each area needs its own name`) : null),
        namesCard(p, names, taken, okName),
        el('div', { class: 'fl-card fe-note' }, `Copies all ${plural(a.tables.length, 'table')} on ${plural(pagesOf(a), 'page')}: shapes, sizes, places and seats. Orders and bookings are not copied.`),
        el('div', { class: 'fl-btns two mm' }, el('button', { type: 'button', class: 'fl-btn white', onclick: closePop }, 'Cancel'),
          el('button', { type: 'button', class: 'fl-btn solid', disabled: !can, onclick: go }, icon('copy'), 'Duplicate area')));
    }
    // (EL19) Copy layout from another area, on an empty area: the areas with tables, each with its tables and pages
    const copyFrom = a => S.draft.areas.filter(x => x.id !== a.id && x.tables.length);
    function openCopy(a) { if (!copyFrom(a).length) return; S.sel = null; S.pop = { kind: 'copy', id: a.id, src: null, ...namesStart(0, firstLetter(a.name)) }; render(); }
    function copyCard() {
      const p = S.pop, a = areaOf(p.id); if (!a) return null;
      const src = p.src ? areaOf(p.src) : null;
      const names = src ? namesOf(p) : [], taken = names.map(x => takenBy(x)).find(Boolean), okName = names.every(x => x.length <= 8);
      const can = Boolean(src) && !taken && okName && !a.tables.length;
      const row = x => el('button', { type: 'button', role: 'radio', 'aria-checked': String(x.id === p.src), class: `fe-opt${x.id === p.src ? ' on' : ''}`,
        onclick: () => { p.src = x.id; p.count = x.tables.length; if (!p.fromTyped) p.from = freeRun(p.prefix, p.count); render(); } },
      el('i', { class: 'fe-radio' }), el('b', {}, x.name), el('small', {}, `${plural(x.tables.length, 'table')} · ${plural(pagesOf(x), 'page')}`));
      return popOf('copy', popHead(icon('copy'), 'blue', `Copy a layout into ${a.name}`),
        el('div', { class: 'fl-card fe-list', role: 'radiogroup' }, ...copyFrom(a).map(row)),
        namesCard(p, names, taken, okName),
        el('div', { class: 'fl-btns two mm' }, el('button', { type: 'button', class: 'fl-btn white', onclick: closePop }, 'Cancel'),
          el('button', { type: 'button', class: 'fl-btn solid', disabled: !can, onclick: () => { if (can) copyInto(src, a, null, names); } }, icon('copy'), src ? `Copy ${plural(names.length, 'table')}` : 'Copy tables')));
    }

    // ---------- Rename and the QR (B7: EL13) ----------
    // (only with QR ordering on, for a table whose QR is printed)
    const qrOf = id => { const Q = window.RestroQrStudio; if (!Q?.qrOn?.()) return null; const q = Q.tableQr?.(id); return q && q.printed ? q : null; };
    // (the table's real QR, its name in the middle in small grey letters on white, as EL13 draws it)
    function qrPic(q, mark) {
      const svg = q.svg(mark), n = Number((svg.getAttribute('viewBox') || '').split(' ')[2]) || 0, t = svg.querySelector('text'), r = svg.querySelectorAll('rect');
      if (n && t && r.length === 2) {
        const fs = n * 0.15, w = Math.max(n * 0.24, String(mark).length * fs * 0.62 + n * 0.1), h = fs * 1.55;
        t.setAttribute('font-size', String(fs)); r[1].remove();
        for (const [k, v] of Object.entries({ x: (n - w) / 2, y: (n - h) / 2, width: w, height: h, rx: h * 0.22 })) r[0].setAttribute(k, String(v));
      }
      return svg;
    }
    function qrCard() {
      const f = findT(S.pop.id), q = f && qrOf(f.t.id); if (!q) return null;
      const was = q.name, now = f.t.name;
      const choose = c => { S.qr[f.t.id] = c; S.pop = null; keep(); render(); };
      return popOf('qr', popHead(icon('qr-code'), 'blue', `Replace Table ${was}’s QR code too?`),
        el('div', { class: 'fl-card fe-qrs' },
          el('figure', {}, el('span', {}, qrPic(q, was)), el('figcaption', {}, 'Printed now')), el('i', { class: 'fe-qto', 'aria-hidden': 'true' }, icon('chevron-right')),
          el('figure', {}, el('span', {}, qrPic(q, now)), el('figcaption', {}, 'New QR')),
          el('p', {}, `Table ${was} is now `, el('b', {}, now), '. The printed QR still works, but it shows ', el('b', {}, was), ' in the middle, which may confuse guests.')),
        el('div', { class: 'fl-card fe-note' }, `Replace QR makes a new QR showing "${now}", ready to print in QR Studio. The old one keeps working until the new one is printed.`),
        el('div', { class: 'fl-btns two mm' }, el('button', { type: 'button', class: 'fl-btn white', onclick: () => choose('keep') }, 'Keep current QR'),
          el('button', { type: 'button', class: 'fl-btn solid', onclick: () => choose('replace') }, 'Replace QR')));
    }

    // ---------- the area tabs: a long press and a drag reorders them (B2); a short drag scrolls them, a tap picks one ----------
    let tabsQuietUntil = 0;
    function tabGestures(nav) {
      nav.addEventListener('contextmenu', e => e.preventDefault());
      nav.addEventListener('pointerdown', e => {
        if (e.button > 0 || S?.pop) return;
        const tab = e.target.closest('.fe-tab'), pid = e.pointerId, x0 = e.clientX, y0 = e.clientY, sl = nav.scrollLeft;
        let how = null;
        const timer = tab ? setTimeout(() => { how = 'lift'; drag = { tabs: true }; tab.classList.add('lift'); try { nav.setPointerCapture(pid); } catch {} }, 450) : 0;
        const mv = ev => {
          if (ev.pointerId !== pid) return;
          const dx = ev.clientX - x0, dy = ev.clientY - y0;
          if (!how) { if (Math.hypot(dx, dy) <= 8) return; clearTimeout(timer); how = 'scroll'; drag = { tabs: true }; try { nav.setPointerCapture(pid); } catch {} }
          if (how === 'scroll') { nav.scrollLeft = sl - dx; return; }
          // (the tab lifted goes among the others where the finger is)
          const before = [...nav.querySelectorAll('.fe-tab')].find(n => n !== tab && ev.clientX < n.getBoundingClientRect().left + n.getBoundingClientRect().width / 2);
          const at = before || nav.querySelector('.fe-addarea');
          if (at && tab.nextElementSibling !== at) nav.insertBefore(tab, at);
        };
        const up = ev => {
          if (ev.pointerId !== pid) return;
          clearTimeout(timer); window.removeEventListener('pointermove', mv); window.removeEventListener('pointerup', up); window.removeEventListener('pointercancel', up);
          if (!how) return;
          drag = null; tabsQuietUntil = Date.now() + 350;
          if (how === 'lift' && S) {
            tab.classList.remove('lift');
            const order = [...nav.querySelectorAll('.fe-tab')].map(n => areaOf(n.dataset.area)).filter(Boolean);
            change(() => { S.draft.areas = order; });
            keep(); render();
          }
        };
        window.addEventListener('pointermove', mv); window.addEventListener('pointerup', up); window.addEventListener('pointercancel', up);
      });
    }

    // the top bar, the lock or Recent apps close a pop-up, and only that (Pack 8, A1)
    function closePopups() { if (!S?.pop) return false; while (S.pop) popBack(); keep(); render(); return true; }

    return { start, render, back, closePopups, active, hasDraft, isDragging: () => Boolean(drag), get areaId() { return S?.area || null; } };
  };
})();
