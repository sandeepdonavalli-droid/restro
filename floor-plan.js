'use strict';
// The floor plan the restaurant set up in Floor › Edit layout (Update Pack 9, B), kept on the tablet and shared by all
// of the restaurant's tablets (sync.js: `restro.floorPlan.v1`, one value). Until a plan is saved, the sample floor of
// floor-data.js stands in for it.
// A plan: { areas: [{ id, name, pages, tables: [{ id, name, seats, shape, page, x, y, w, h }] }], savedAt }
// - area order is the order of the Floor's tabs; `pages`: how many pages the area has (a page can be empty);
// - a table's `id` stays the same for good (orders, bookings and its QR know the table by it); its `name` is what staff
//   see ("12", "VIP 1", up to 8 characters, unique in the whole restaurant); seats 1 to 30; shape round, oval or rect
//   (Pack 8's "square" is a rect); x, y, w, h in the design's pixels of the 1920 x 1080 screen, from the top left of the
//   floor (under the Floor's top row).
// RestroFloorLayout.get() → the plan now; save(plan) → the plan as saved; on a change (here or from another tablet) the
// window hears 'restro:floor-plan'.
(() => {
  const KEY = 'restro.floorPlan.v1';
  const SHAPES = ['round', 'oval', 'rect'];
  const clampN = (v, lo, hi, d) => { const n = Math.round(Number(v)); return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : d; };
  // The plan made safe: what a screen can draw, whatever came in
  function norm(plan) {
    const seenArea = new Set(), seenTable = new Set();
    const areas = (Array.isArray(plan?.areas) ? plan.areas : []).filter(a => a && a.id != null && !seenArea.has(String(a.id)) && seenArea.add(String(a.id))).map(a => {
      const tables = (Array.isArray(a.tables) ? a.tables : []).filter(t => t && t.id != null && !seenTable.has(String(t.id)) && seenTable.add(String(t.id))).map((t, i) => {
        const shape = t.shape === 'square' ? 'rect' : SHAPES.includes(t.shape) ? t.shape : Number(t.seats) <= 2 ? 'round' : 'rect';
        const w = clampN(t.w, 60, 1920, 278), h = shape === 'round' ? w : clampN(t.h, 60, 1000, 208);
        // (`renamed`: when the table last got a new name and by whom; QR Studio shows "Renamed on the Floor app today by ‹name›")
        const rn = t.renamed && typeof t.renamed === 'object' && Number.isFinite(t.renamed.at) ? { renamed: { at: t.renamed.at, by: typeof t.renamed.by === 'string' ? t.renamed.by.slice(0, 60) : null } } : {};
        return { id: String(t.id), name: String(t.name ?? t.id).slice(0, 8), seats: clampN(t.seats, 1, 30, 4), shape, page: clampN(t.page, 0, 98, 0),
          x: clampN(t.x, 0, 1920, 98 + (i % 5) * 310), y: clampN(t.y, 0, 1000, 70 + Math.floor(i / 5) * 270), w, h, ...rn };
      });
      const pages = Math.max(clampN(a.pages, 1, 99, 1), ...tables.map(t => t.page + 1));
      return { id: String(a.id), name: String(a.name || '').slice(0, 30), pages, tables };
    });
    // (B7: a table deleted or renamed keeps its old name for the orders it had: `names`, each table's earlier names with
    // when they stopped, newest last)
    const names = {};
    for (const [id, list] of Object.entries(plan?.names && typeof plan.names === 'object' ? plan.names : {})) {
      const ok = (Array.isArray(list) ? list : []).filter(n => n && typeof n.name === 'string' && Number.isFinite(n.until)).slice(-5).map(n => ({ name: n.name.slice(0, 8), until: n.until }));
      if (ok.length) names[String(id)] = ok;
    }
    return { areas, names, ...(Number.isFinite(plan?.savedAt) ? { savedAt: plan.savedAt } : {}), ...(plan?.sample ? { sample: true } : {}) };
  }
  const read = () => { try { const v = JSON.parse(localStorage.getItem(KEY) || 'null'); return v && Array.isArray(v.areas) ? norm(v) : null; } catch { return null; } };
  const sample = norm(window.RestroFloorPlan || { areas: [] });
  let current = read() || sample;
  window.RestroFloorPlan = current;
  const emit = () => window.dispatchEvent(new CustomEvent('restro:floor-plan', { detail: { plan: current } }));
  function save(plan) {
    const p = norm(plan); delete p.sample; p.savedAt = Date.now();
    // (the names a table had: a table deleted, or renamed, keeps its old name for its old orders)
    const now = new Map(p.areas.flatMap(a => a.tables.map(t => [t.id, t.name]))), names = { ...(current.names || {}), ...(p.names || {}) };
    for (const a of current.areas) for (const t of a.tables) if (now.get(t.id) !== t.name) names[t.id] = [...(names[t.id] || []), { name: t.name, until: p.savedAt }].slice(-5);
    p.names = names;
    // (a table with a new name notes when and by whom, for QR Studio: the printed card still shows the old name)
    const before = new Map(current.areas.flatMap(a => a.tables.map(t => [t.id, t.name])));
    for (const a of p.areas) for (const t of a.tables) if (before.has(t.id) && before.get(t.id) !== t.name) t.renamed = { at: p.savedAt, by: window.RestroStaff?.current?.name || null };
    try { localStorage.setItem(KEY, JSON.stringify(p)); } catch {}
    current = p; window.RestroFloorPlan = p;
    window.RestroSync?.wrote?.(KEY);
    emit();
    return JSON.parse(JSON.stringify(p));
  }
  // (another tablet saved a layout: the Floor, Bookings and everything else take it at once, with no restart)
  window.addEventListener('restro:data-changed', e => {
    if (!(e.detail?.collections || []).includes('settings')) return;
    const v = read(); if (!v || JSON.stringify(v) === JSON.stringify(current)) return;
    current = v; window.RestroFloorPlan = v; emit();
  });
  window.RestroFloorLayout = Object.freeze({
    key: KEY,
    get: () => JSON.parse(JSON.stringify(current)),
    save,
    norm: plan => norm(plan),
    // a table's name at a time (an old order's): the name it had then, else its name now, else its last name
    nameAt(id, at = Date.now()) {
      const t = current.areas.flatMap(a => a.tables).find(x => x.id === id), list = current.names?.[id] || [];
      const then = list.find(n => at && at < n.until);
      return then ? then.name : t ? t.name : list.length ? list[list.length - 1].name : '';
    },
    // (the sample stands in until a layout is saved)
    get isSample() { return Boolean(current.sample); }
  });
})();
