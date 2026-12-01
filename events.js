'use strict';
// Event tables (Update Pack 9, D): which Floor tables an event uses, and when, for the Floor, Bookings, the Counter and
// the QR link's page. The events themselves are QR Studio's (restro.events.v1, synced: qr-studio.js).
// - An event's sessions: from its start to its end; with "Open only these hours each day", one a day, from the start's
//   time to the end's time (past midnight: on into the next day). End now ends it early (endedAt).
// - Its window on its tables: from 1 hour before each session starts until the session ends (D2, D3, D4). Then the
//   tables' own QRs show the event menu, new orders on them are Event orders and the Floor shows the blue Event tag;
//   between a day's sessions and once it has ended, the regular menu and orders again.
// - No bookings on its tables from 1 hour before each session until 1 hour after it ends (D4).
// RestroEvents.list() → the events; sessions(e) → [{ from, to }]; floorTables(e) → the Floor tables' ids it uses;
// liveOn(table, now) → the event whose window is on that Floor table now, or null; blocksBooking(table, at) → the event
// that keeps a booking at `at` off that table, or null; windows(e) → [{ from, to }] its windows.
(() => {
  const KEY = 'restro.events.v1', HOUR = 36e5, MIN = 6e4;
  const ok = e => e && typeof e.id === 'string' && Number.isFinite(e.start) && Number.isFinite(e.end) && e.end > e.start;
  // (read again only when the stored events change)
  let raw = null, list = [];
  function read() {
    let v = null; try { v = localStorage.getItem(KEY); } catch {}
    if (v !== raw) { raw = v; try { const p = JSON.parse(v || '[]'); list = Array.isArray(p) ? p.filter(ok) : []; } catch { list = []; } }
    return list;
  }
  function sessions(e) {
    const end = Math.min(e.end, Number(e.endedAt) || Infinity), out = [];
    if (!e.daily) out.push({ from: e.start, to: e.end });
    else {
      const s = new Date(e.start), en = new Date(e.end);
      const length = (((en.getHours() * 60 + en.getMinutes()) - (s.getHours() * 60 + s.getMinutes()) + 1440) % 1440 || 1440) * MIN;
      for (let i = 0; i < 62; i++) {
        const from = new Date(s.getFullYear(), s.getMonth(), s.getDate() + i, s.getHours(), s.getMinutes()).getTime();
        if (from >= e.end) break;
        out.push({ from, to: Math.min(from + length, e.end) });
      }
    }
    return out.filter(x => x.from < end).map(x => ({ from: x.from, to: Math.min(x.to, end) }));
  }
  const windows = e => sessions(e).map(s => ({ from: s.from - HOUR, to: s.to }));
  const floorTables = e => (e.qrs === 'tables' && e.tablesFrom === 'floor' && Array.isArray(e.tables)
    ? e.tables.map(t => t && (t.floor || t.id)).filter(id => typeof id === 'string' && id) : []);
  function liveOn(table, now = Date.now()) {
    for (const e of read()) if (floorTables(e).includes(table) && windows(e).some(w => now >= w.from && now < w.to)) return e;
    return null;
  }
  function blocksBooking(table, at) {
    for (const e of read()) if (floorTables(e).includes(table) && sessions(e).some(s => at >= s.from - HOUR && at < s.to + HOUR)) return e;
    return null;
  }
  window.RestroEvents = Object.freeze({ key: KEY, LEAD: HOUR, list: () => read().slice(), sessions, windows, floorTables, liveOn, blocksBooking });
})();
