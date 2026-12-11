'use strict';
// The Gallery app (Update Pack 14: 01_DECISIONS-SINCE-PACK-13.md, screens GA2–GA20, Light and Midnight, swipe and the
// navigation bar). The one place for all the restaurant's photos: the dishes', the logo, the cover photo and the events'.
// QR Studio and the Gallery share the same photos: a photo set in one shows in the other (photos.js keeps where each is
// used; photo-picker.js is both apps' Choose / Change photo and Add photos). Every photo lives on the photo server,
// checked and rebuilt as Pack 5's photo security rules say (R1–R11); the tablet only ever shows the server's rebuilt
// photos (R8.3). Staff can use the Gallery: nothing is hidden by role (access levels come at the end, app by app).
// - Top bar (GA2, GA3): Home, the Gallery's icon and how many photos, Photos | Albums, + Add photos. No Select button.
// - Photos (GA2): newest first, by day (Today, "Yesterday · Mon, 16 Nov", then each date), 10 a row, no captions. Photos
//   on their way (GA13): the line "Adding from your phone · 6 of 8 checked" ("1 couldn't be used" in red) and their tiles
//   under Today, Checking…, Waiting… or "This photo can't be used" (gone when the batch ends: it is never kept). None
//   yet (GA14): "Add your first photos" with the two ways.
// - Albums (GA3): Dishes, Logo & cover, Events, Not used (its line amber), Dishes without a photo (the dashed slot),
//   Deleted; each cover the latest photo large and two more.
// - Dishes (GA5, GA18): every item of the menu, by category chip, Show: All items / Without photo; a tap gives a dish a
//   photo (GA7) or changes it (GA8). Long-press does nothing here (dishes, not photos).
// - Logo & cover (GA9; Theros Update Pack 16: the logo in colour, the logo in black & white for printing, both the
//   restaurant's own, and the cover photo): Change, Remove (the photo goes to Not used). Events (GA10): each event of QR Studio › Event QRs,
//   Coming up or Ended, with its cover and its event-only dishes.
// - A photo (GA11): full screen under the banner (Light: no black, the photo fills it; Back, date and the bar float on it
//   as white pills); swipe for the next or the one before, no arrows; Edit, Use for a dish (GA11c), Details (GA11b:
//   added, added from, size, Used for with Change), Delete.
// - Edit (GA16): Cancel, Edit photo, Save; Crop (Free, Square, 4:3 · QR menu, the first), Rotate (Turn left, Turn
//   right), Brightness (Darker – Brighter). Save: the server rebuilds it, and it is replaced everywhere it's used.
// - Select (GA12): long-press a photo (Photos, Not used, an album of photos), then tap more: "3 selected", ✕, Delete.
//   Delete (here or in the photo view): straight to Deleted, no pop-up, no toast, no Undo; whatever used it shows the
//   dashed Add photo slot.
// - Deleted (GA15): by the day deleted, "NN days left"; deleted forever by itself after 30 days. A photo (GA15c) or a
//   selection (GA15b): Restore (back where it was used if that spot is still empty, else to Not used) and Delete
//   forever, which asks (GA20): the Gallery's only question.
// Pop-ups and their dimming stop above the navigation bar, which stays tappable; a tap outside closes them.
(() => {
  const dialog = document.querySelector('#gallery-dialog'); if (!dialog) return;
  const NS = 'http://www.w3.org/2000/svg', DAY = 864e5, KEEP_DAYS = 30;
  const PH = () => window.RestroPhotos;
  const el = (tag, props = {}, ...children) => {
    const node = document.createElement(tag);
    for (const [key, value] of Object.entries(props)) {
      if (value == null || value === false) continue;
      if (key === 'class') node.className = value;
      else if (key === 'style') node.style.cssText = value;
      else if (key.startsWith('on')) node.addEventListener(key.slice(2), value);
      else node.setAttribute(key, value === true ? '' : value);
    }
    for (const child of children.flat(Infinity)) if (child != null && child !== false) node.append(child.nodeType ? child : document.createTextNode(String(child)));
    return node;
  };
  // The Gallery's icons: line drawings, 24 a side
  const ICONS = {
    home: '<path d="M4.5 11.2 12 4.6l7.5 6.6v7.2a1.6 1.6 0 0 1-1.6 1.6h-3.3v-4.6a2.6 2.6 0 0 0-5.2 0V20H6.1a1.6 1.6 0 0 1-1.6-1.6Z"/>',
    back: '<path d="m14.5 6-6 6 6 6"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    close: '<path d="M6.2 6.2 17.8 17.8M17.8 6.2 6.2 17.8"/>',
    check: '<path d="m6.2 12.4 3.9 3.9 7.7-7.8"/>',
    image: '<rect x="2" y="3.25" width="20" height="17.5" rx="3"/><circle cx="7.8" cy="9.2" r="1.7"/><path d="M3.6 20.4 14.6 11.2a2 2 0 0 1 2.6.05L22 15.6"/>',
    edit: '<path d="M15.6 4.9a2 2 0 0 1 2.9 0l.6.6a2 2 0 0 1 0 2.9L8.6 18.9 4 20l1.1-4.6z"/><path d="m13.8 6.7 3.5 3.5"/>',
    dish: '<path d="M12 5.7v1.3"/><path d="M4.73 15a7.27 7.27 0 0 1 14.54 0"/><path d="M2.85 15h18.3M4.1 19.1h15.8"/>',
    info: '<circle cx="12" cy="12" r="8.6"/><path d="M12 11v5.2"/><circle cx="12" cy="7.9" r=".6" fill="currentColor"/>',
    trash: '<path d="M4.5 6.5h15M9.5 6.5V4.8c0-.5.4-.9.9-.9h3.2c.5 0 .9.4.9.9v1.7M6.5 6.5l.9 12.2c.1.9.8 1.5 1.7 1.5h5.8c.9 0 1.6-.6 1.7-1.5l.9-12.2"/>',
    restore: '<path d="M4.6 12a7.4 7.4 0 1 0 2.2-5.2L4.5 9"/><path d="M4.5 4.6V9h4.4"/>',
    crop: '<path d="M7 3.5v12.8c0 .4.3.7.7.7h12.8"/><path d="M3.5 7h12.8c.4 0 .7.3.7.7v12.8"/>',
    rotate: '<path d="M4.6 12a7.4 7.4 0 1 0 2.2-5.2L4.5 9"/><path d="M4.5 4.6V9h4.4"/>',
    sun: '<circle cx="12" cy="12" r="3.6"/><path d="M12 3.2v2M12 18.8v2M3.2 12h2M18.8 12h2M5.8 5.8l1.4 1.4M16.8 16.8l1.4 1.4M5.8 18.2l1.4-1.4M16.8 7.2l1.4-1.4"/>',
    left: '<path d="M8 6.5a6.5 6.5 0 1 1-1.9 4.6"/><path d="M8.2 3.6 8 6.6l3 .3"/>',
    right: '<path d="M16 6.5a6.5 6.5 0 1 0 1.9 4.6"/><path d="m15.8 3.6.2 3-3 .3"/>',
    camera: '<path d="M4 8.4a2 2 0 0 1 2-2h2.2l1.5-2.2h4.6l1.5 2.2H18a2 2 0 0 1 2 2V17a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2Z"/><circle cx="12" cy="12.6" r="3.4"/>',
    bang: '<circle cx="12" cy="12" r="8.6"/><path d="M12 7.6v5.4"/><circle cx="12" cy="16.3" r=".7" fill="currentColor"/>'
  };
  function icon(name, cls = '') {
    const s = document.createElementNS(NS, 'svg');
    s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('aria-hidden', 'true');
    s.setAttribute('class', `gi gi-${name} ${cls}`.trim()); s.innerHTML = ICONS[name]; return s;
  }
  const plural = (n, word, many = `${word}s`) => `${n} ${n === 1 ? word : many}`;
  const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'], DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const dayStart = t => { const d = new Date(t); return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime(); };
  const dateText = t => { const d = new Date(t); return `${DAYS[d.getDay()]}, ${d.getDate()} ${MONTHS[d.getMonth()]}${d.getFullYear() !== new Date().getFullYear() ? ` ${d.getFullYear()}` : ''}`; };
  const timeText = t => { const d = new Date(t), h = d.getHours(); return `${h % 12 || 12}:${String(d.getMinutes()).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`; };
  // "Today", "Yesterday · Mon, 16 Nov", "Sat, 14 Nov"
  function dayName(t, word = '') {
    const today = dayStart(Date.now()), d = dayStart(t);
    if (d === today) return word ? `${word} today` : 'Today';
    if (d === today - DAY || (d < today && d >= today - DAY - 36e5)) return word ? `${word} yesterday · ${dateText(t)}` : `Yesterday · ${dateText(t)}`;
    return word ? `${word} ${dateText(t)}` : dateText(t);
  }
  const daysLeft = p => Math.max(1, KEEP_DAYS - Math.floor((Date.now() - p.deletedAt) / DAY));
  const thumb = p => PH()?.photoUrl(p?.urls?.sq400?.webp || p?.urls?.['400']?.webp) || null;
  const large = p => PH()?.photoUrl(p?.urls?.['1600']?.webp || p?.urls?.['800']?.webp) || null;
  const bg = u => (u ? `background-image:url("${u}")` : null);

  // ---------- what is shown ----------
  // tab: 'photos' | 'albums'; album: null | 'dishes' | 'brand' | 'events' | 'unused' | 'nophoto' | 'deleted';
  // show (Dishes): 'all' | 'without'; cat: 'all' or a category's id
  const view = { tab: 'photos', album: null, show: 'all', cat: 'all' };
  let select = null;        // the photos ticked (a Set), while selecting (GA12, GA15b)
  let viewer = null;        // { ids, at, deleted } (GA11, GA15c)
  let sheet = false;        // GA11b Details
  let usefor = null;        // GA11c { q, chip }
  let confirm = null;       // GA20 { ids }
  let editing = null;       // GA16 { id, tool, aspect, rect, rotate, bright, saving }
  let busyMsg = null;       // a call to the server under way ('restore', 'forever', 'delete')
  let root = null, toastTimer = 0, toastText = '', scrollTop = 0, chipScroll = 0, err = null;
  const picker = window.RestroPhotoPicker?.attach({
    render: () => { if (dialog.open) render(); },
    toast: text => toast(text),
    root: () => root,
    // (photos coming in with no picker to show them in: the Photos tab shows them, GA13)
    arrived: () => { view.tab = 'photos'; view.album = null; render(); },
    closed: () => render()
  });

  // ---------- the photos ----------
  const all = () => PH()?.cachedAll?.() || [];
  const live = () => all().filter(p => !p.deletedAt);
  const deleted = () => all().filter(p => p.deletedAt).sort((a, b) => b.deletedAt - a.deletedAt);
  const newest = list => list.slice().sort((a, b) => b.addedAt - a.addedAt);
  function usesNow() { return PH()?.uses?.() || new Map(); }
  const menuCats = () => (window.RestroMenu?.categories || []).filter(c => Array.isArray(c.items) && c.items.length);
  const dishes = () => menuCats().flatMap(c => c.items.map(d => ({ ...d, cat: c.id, catName: c.name })));
  const dishPhoto = id => PH()?.dishPhoto?.(id) || null;
  function load(force = false) {
    if (!PH()?.ready()) return;
    PH().everything(force).then(() => { err = null; if (dialog.open) render(); }).catch(e => { err = e.message; if (dialog.open) render(); });
  }

  // ---------- opening and going back ----------
  function open() {
    view.tab = 'photos'; view.album = null; view.show = 'all'; view.cat = 'all';
    select = null; viewer = null; sheet = false; usefor = null; confirm = null; editing = null; scrollTop = 0; chipScroll = 0; picker?.reset();
    load(true); render();
    if (!dialog.open) dialog.showModal();
    root?.querySelector('.ga-title')?.focus({ preventScroll: true });
  }
  // Back: the innermost first (the question, a pop-up, the sheet, Edit, the photo, the picker, selecting, an album)
  function goBack() {
    if (!dialog.open) return false;
    if (confirm) { confirm = null; render(); return true; }
    if (usefor) { usefor = null; render(); return true; }
    if (picker?.kind) { picker.close(); return true; }
    if (sheet) { sheet = false; render(); return true; }
    if (editing) { if (!editing.saving) editing = null; render(); return true; }
    if (viewer) { viewer = null; render(); return true; }
    if (select) { select = null; render(); return true; }
    if (view.album) { view.album = null; view.tab = 'albums'; scrollTop = 0; render(); return true; }
    return false;
  }
  function closeApp() { document.querySelector('#system-home')?.click(); }
  dialog.addEventListener('close', () => { picker?.reset(); select = null; viewer = null; sheet = false; usefor = null; confirm = null; editing = null; });
  dialog.addEventListener('cancel', e => { e.preventDefault(); if (!goBack()) closeApp(); });

  // ---------- tiles: a tap opens the photo; a long-press starts selecting ----------
  // (a press held 500 ms without moving selects; moving first is a scroll)
  function pressable(node, onTap, onLong) {
    let timer = 0, sx = 0, sy = 0, long = false, down = false;
    node.addEventListener('pointerdown', e => {
      if (e.button !== 0) return;
      down = true; long = false; sx = e.clientX; sy = e.clientY;
      if (onLong) timer = setTimeout(() => { long = true; onLong(); }, 500);
    });
    const cancel = () => { clearTimeout(timer); down = false; };
    node.addEventListener('pointermove', e => { if (down && Math.hypot(e.clientX - sx, e.clientY - sy) > 10) cancel(); });
    node.addEventListener('pointerup', () => { clearTimeout(timer); if (down && !long) onTap(); down = false; });
    node.addEventListener('pointercancel', cancel);
    node.addEventListener('pointerleave', cancel);
    node.addEventListener('contextmenu', e => e.preventDefault());
    node.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onTap(); } });
    return node;
  }
  function tile(p, list, opts = {}) {
    const on = select?.has(p.id);
    const node = el('div', { class: `ga-tile${on ? ' on' : ''}${select ? ' picking' : ''}`, role: 'button', tabindex: '0', style: bg(thumb(p)),
      'aria-label': `Photo added ${dateText(p.addedAt)} ${timeText(p.addedAt)}${on ? ', selected' : ''}`, 'aria-pressed': select ? String(Boolean(on)) : null },
      select ? el('span', { class: `ga-tick${on ? ' on' : ''}`, 'aria-hidden': 'true' }, on ? icon('check') : null) : null,
      opts.left ? el('span', { class: 'ga-left' }, `${plural(daysLeft(p), 'day')} left`) : null);
    return pressable(node, () => {
      if (select) { toggle(p.id); return; }
      viewer = { ids: list.map(x => x.id), at: list.findIndex(x => x.id === p.id), deleted: Boolean(p.deletedAt) }; render();
    }, opts.noSelect ? null : () => { if (!select) { select = new Set([p.id]); render(); } });
  }
  function toggle(id) {
    if (select.has(id)) select.delete(id); else select.add(id);
    if (!select.size) select = null;
    render();
  }
  // Photos by day: [{ day, list }]
  function byDay(list, key = 'addedAt') {
    const out = [];
    for (const p of list) { const d = dayStart(p[key]); const g = out.at(-1); if (g && g.day === d) g.list.push(p); else out.push({ day: d, at: p[key], list: [p] }); }
    return out;
  }
  const groupHead = (title, count) => el('h3', { class: 'ga-day' }, el('b', {}, title), el('span', {}, count));

  // ---------- GA2 Photos, GA13 photos arriving, GA14 empty ----------
  function photosPage() {
    const list = newest(live()), up = window.RestroPhotoPicker?.upload(), going = Boolean(up && window.RestroPhotoPicker.going() && window.RestroPhotoPicker.busy());
    if (!PH()?.ready() || (!list.length && !going)) return emptyPage();
    const out = [];
    if (going) out.push(strip(up));
    const pending = going ? up.files.filter(f => f.state !== 'added') : [];
    const groups = byDay(list);
    if (going && (!groups.length || groups[0].day !== dayStart(Date.now()))) groups.unshift({ day: dayStart(Date.now()), at: Date.now(), list: [] });
    groups.forEach((g, i) => {
      const today = i === 0 && going;
      const total = up ? (up.via === 'device' ? Math.max(up.total, up.counts.total) : up.counts.total) : 0;
      const mine = today ? new Set(up.files.filter(f => f.state === 'added').map(f => f.photo)) : new Set();
      const others = g.list.filter(p => !mine.has(p.id)).length;
      const count = today ? (others ? `${plural(others, 'photo')} · ${total} arriving` : `${plural(total, 'photo')} arriving`) : plural(g.list.length, 'photo');
      out.push(el('section', { class: 'ga-group' }, groupHead(dayName(g.at), count),
        el('div', { class: 'ga-grid' }, g.list.map(p => tile(p, list)), today ? pending.map(waitTile) : null)));
    });
    return out;
  }
  function strip(up) {
    const c = up.counts, total = up.via === 'device' ? Math.max(up.total, c.total) : c.total;
    return el('div', { class: 'ga-strip', role: 'status' }, el('b', {}, `Adding from ${up.via === 'phone' ? 'your phone' : 'this device'} · ${c.checked} of ${total} checked`),
      el('span', { class: 'ga-bar', 'aria-hidden': 'true' }, el('i', { style: `width:${total ? +(c.checked / total * 100).toFixed(2) : 0}%` })),
      c.failed ? el('span', { class: 'ga-bad' }, `${c.failed} couldn’t be used`) : el('span', {}));
  }
  const waitTile = f => el('div', { class: `ga-tile wait ${f.state}`, role: 'img', 'aria-label': f.state === 'failed' ? 'This photo can’t be used' : f.state === 'checking' ? 'Checking' : 'Waiting' },
    f.state === 'failed' ? [icon('bang', 'ga-wi'), el('b', {}, 'This photo can’t be used')] : f.state === 'checking' ? [el('i', { class: 'ga-spin', 'aria-hidden': 'true' }), el('b', {}, 'Checking…')] : el('b', {}, 'Waiting…'));
  function emptyPage() {
    const way = (cls, title, sub, fn, best) => el('button', { type: 'button', class: `ga-way ${cls}`, onclick: fn }, best ? el('span', { class: 'ga-best' }, 'Best · many at once') : null, el('b', {}, title), el('span', {}, sub));
    return el('div', { class: 'ga-empty' }, el('span', { class: 'ga-empty-i' }, icon('image')), el('h2', {}, 'Add your first photos'),
      el('p', {}, 'Your logo, cover photo and dish photos all live here.', el('br'), 'They show on your QR menus, and the logo on bills if you choose.'),
      err ? el('p', { class: 'ga-err' }, err) : null,
      el('div', { class: 'ga-ways' }, way('phone', 'From your phone', 'Scan a QR with your phone and pick photos', () => addPhotos(), true), way('cam', 'Device camera', 'Take a photo with this device', () => camera())));
  }

  // ---------- GA3 Albums ----------
  function albumsPage() {
    const u = usesNow(), list = newest(live()), del = deleted(), items = dishes(), have = items.filter(d => dishPhoto(d.id)), without = items.filter(d => !dishPhoto(d.id));
    const of = kinds => list.filter(p => (u.get(p.id) || []).some(x => kinds.includes(x.kind)));
    const unused = list.filter(p => !u.has(p.id)), events = window.RestroEvents?.list() || [], d = PH()?.design?.() || {};
    // (Update Pack 16: what of the three it has, "Logo · black & white logo · cover photo")
    const brandParts = [d.logo && 'logo', d.logoBw && 'black & white logo', d.cover && 'cover photo'].filter(Boolean);
    const brandText = brandParts.length ? brandParts.join(' · ').replace(/^./, c => c.toUpperCase()) : 'No logo or cover photo yet';
    // (the dishes without a photo: as many names as fit on the line, two at most, then "and N more")
    const nophotoText = () => {
      if (!without.length) return 'Every dish has a photo';
      const head = plural(without.length, 'item');
      for (const k of [2, 1]) {
        const names = without.slice(0, k).map(x => x.name).join(', '), more = without.length - k, text = `${head} · ${names}${more > 0 ? ` and ${more} more` : ''}`;
        if (k === 1 || text.length <= 44 || without.length <= k) return text;
      }
      return head;
    };
    const card = (key, title, sub, photos, cls = '') => el('button', { type: 'button', class: `ga-album ${cls}`.trim(), onclick: () => { view.album = key; view.show = key === 'nophoto' ? 'without' : 'all'; view.cat = 'all'; scrollTop = 0; render(); } },
      key === 'nophoto' ? el('span', { class: 'ga-cover qph-slot ga-slot' }, icon('image'), el('span', {}, 'Add photos'))
        : el('span', { class: 'ga-cover' }, [0, 1, 2].map(k => el('span', { class: `ga-c${k}`, style: bg(thumb(photos[k])) }))),
      el('b', {}, title), el('span', { class: 'ga-asub' }, sub));
    return el('div', { class: 'ga-albums' },
      card('dishes', 'Dishes', `${plural(items.length, 'item')} · ${have.length} have a photo`, of(['dish'])),
      card('brand', 'Logo & cover', brandText, [d.logo, d.logoBw, d.cover].filter(Boolean).map(r => list.find(p => p.id === r.id)).filter(Boolean)),
      card('events', 'Events', `${plural(events.length, 'event')} · ${plural(of(['event', 'event-dish']).length, 'photo')}`, of(['event', 'event-dish'])),
      card('unused', 'Not used', `${plural(unused.length, 'photo')} · not on the menu or QR`, unused, 'amber'),
      card('nophoto', 'Dishes without a photo', nophotoText(), []),
      card('deleted', 'Deleted', `${plural(del.length, 'photo')} · kept for 30 days`, del));
  }

  // ---------- the albums ----------
  function dishesPage() {
    const items = dishes(), withPhoto = id => Boolean(dishPhoto(id)), shown = view.show === 'without' ? items.filter(d => !withPhoto(d.id)) : items;
    const cats = menuCats().map(c => ({ id: c.id, name: c.name, n: shown.filter(d => d.cat === c.id).length })).filter(c => c.n);
    if (view.cat !== 'all' && !cats.some(c => c.id === view.cat)) view.cat = 'all';
    const chip = (id, name, n) => el('button', { type: 'button', class: `ga-chip${view.cat === id ? ' on' : ''}`, 'aria-pressed': String(view.cat === id), onclick: () => { view.cat = id; render(); } }, el('b', {}, name), el('span', {}, String(n)));
    const list = view.cat === 'all' ? shown : shown.filter(d => d.cat === view.cat);
    const card = d => {
      const r = dishPhoto(d.id), pick = () => picker?.choose({ kind: 'dish', id: d.id });
      return el('div', { class: 'ga-dish' }, r ? el('button', { type: 'button', class: 'ga-dimg', style: bg(PH()?.photoUrl(r.sq || r.url)), 'aria-label': `${d.name}: change its photo`, onclick: pick })
        : el('button', { type: 'button', class: 'ga-dimg qph-slot ga-slot', onclick: pick, 'aria-label': `${d.name}: add a photo` }, icon('image'), el('span', {}, 'Add photo')),
        el('b', {}, d.name), el('span', {}, d.catName));
    };
    return [el('div', { class: 'ga-chips' }, el('div', { class: 'ga-chipsc', onscroll: e => { chipScroll = e.target.scrollLeft; e.target.classList.toggle('more', e.target.scrollWidth - e.target.clientWidth - e.target.scrollLeft > 2); } }, chip('all', 'All', shown.length), cats.map(c => chip(c.id, c.name, c.n))),
        el('span', { class: 'ga-hint' }, 'Tap a dish to give it a photo')),
      list.length ? el('div', { class: 'ga-dishes' }, list.map(card)) : el('p', { class: 'ga-none' }, view.show === 'without' ? 'Every dish has a photo.' : 'No dishes on the menu yet.')];
  }
  // (Update Pack 16) three: the logo in colour, the logo in black & white (shown on white, as it prints), the cover photo
  const BRAND = { logo: ['Add logo', 'Logo removed'], logoBw: ['Add black & white logo', 'Black & white logo removed'], cover: ['Add cover photo', 'Cover photo removed'] };
  function brandPage() {
    const d = PH()?.design?.() || {};
    const box = (kind, title, sub, ref, note) => el('section', { class: `ga-brand ${kind}` }, el('h3', {}, title), el('p', { class: 'ga-bsub' }, sub),
      ref ? el('button', { type: 'button', class: 'ga-bimg', style: bg(PH()?.photoUrl(kind === 'cover' ? ref.url : ref.sq || ref.url)), 'aria-label': `${title}: change`, onclick: () => picker?.choose({ kind }) })
        : el('button', { type: 'button', class: 'ga-bimg qph-slot ga-slot', onclick: () => picker?.choose({ kind }) }, icon('image'), el('span', {}, BRAND[kind][0])),
      ref ? el('div', { class: 'ga-bbtns' }, el('button', { type: 'button', class: 'ga-pill', onclick: () => picker?.choose({ kind }) }, 'Change'),
        el('button', { type: 'button', class: 'ga-pill red', onclick: () => { PH().setSpot({ kind }, null); toast(BRAND[kind][1]); } }, 'Remove')) : null,
      el('p', { class: 'ga-note' }, note));
    return el('div', { class: 'ga-brands' },
      box('logo', 'Logo · colour', 'Square · at least 512 px', d.logo, ['Shows on: ', el('b', {}, 'QR menus'), ', order and bill pages, event pages, ', el('b', { class: 'nw' }, 'e-receipts'), ' and ', el('b', {}, 'QR cards'), ' you send.']),
      box('logoBw', 'Logo · black & white', 'For printing · black on white', d.logoBw, ['Prints on ', el('b', {}, 'bills'), ' and ', el('b', {}, 'QR cards'), ' from the receipt printer. Receipt printers print black only.']),
      box('cover', 'Cover photo', 'Wide photo · across the top of your QR pages', d.cover, ['Shows on: ', el('b', {}, 'Table, Takeaway and Menu QR'), ' pages. Events can have their own cover (Events album).']));
  }
  function eventsPage() {
    const now = Date.now(), list = (window.RestroEvents?.list() || []).slice();
    const ended = e => Math.min(e.end, Number(e.endedAt) || Infinity) <= now;
    list.sort((a, b) => (ended(a) - ended(b)) || (ended(a) ? b.start - a.start : a.start - b.start));
    if (!list.length) return el('p', { class: 'ga-none' }, 'No events yet. Events come from QR Studio › Event QRs.');
    return list.map(e => {
      const own = (Array.isArray(e.menu?.own) ? e.menu.own : []).filter(d => d && typeof d.id === 'string'), over = ended(e), on = !over && e.start <= now;
      const cover = e.cover && PH()?.photoUrl(e.cover.url);
      return el('section', { class: 'ga-event' }, el('div', { class: 'ga-evh' }, el('h3', {}, e.name || 'Event'), el('span', {}, `${dateText(e.start)} · ${plural(own.length, 'event dish', 'event dishes')}`),
          el('span', { class: `ga-evtag${over ? ' ended' : ''}` }, over ? 'Ended' : on ? 'On now' : 'Coming up')),
        el('div', { class: 'ga-evrow' },
          el('div', { class: 'ga-evcover' }, cover ? el('button', { type: 'button', class: 'ga-evimg', style: bg(cover), 'aria-label': 'Event cover: change', onclick: () => picker?.choose({ kind: 'event', id: e.id }) })
            : el('button', { type: 'button', class: 'ga-evimg qph-slot ga-slot', onclick: () => picker?.choose({ kind: 'event', id: e.id }) }, icon('image'), el('span', {}, 'Add cover photo')),
            el('b', {}, 'Event cover'), el('span', {}, 'Shown at the top of this event’s QR menu')),
          own.map(d => {
            const u = d.photo && PH()?.photoUrl(d.photo.sq || d.photo.url), pick = () => picker?.choose({ kind: 'event-dish', id: e.id, dish: d.id });
            return el('div', { class: 'ga-evdish' }, u ? el('button', { type: 'button', class: 'ga-evdimg', style: bg(u), 'aria-label': `${d.name}: change its photo`, onclick: pick })
              : el('button', { type: 'button', class: 'ga-evdimg qph-slot ga-slot', onclick: pick }, icon('image'), el('span', {}, 'Add photo')), el('b', {}, d.name), el('span', {}, 'Event dish'));
          })));
    });
  }
  function photoAlbum(list, empty, opts = {}) {
    if (!list.length) return el('p', { class: 'ga-none' }, empty);
    return byDay(list, opts.key || 'addedAt').map(g => el('section', { class: 'ga-group' }, groupHead(opts.word ? dayName(g.at, opts.word) : dayName(g.at), plural(g.list.length, 'photo')),
      el('div', { class: 'ga-grid' }, g.list.map(p => tile(p, list, opts)))));
  }

  // ---------- the top bar ----------
  function topBar() {
    if (select) {
      const inDeleted = view.album === 'deleted', n = select.size;
      return el('header', { class: 'ga-top sel' }, el('button', { type: 'button', class: 'ga-round', 'aria-label': 'Stop selecting', onclick: () => { select = null; render(); } }, icon('close')),
        el('h2', { class: 'ga-title', tabindex: '-1' }, `${n} selected`),
        el('div', { class: 'ga-tools' }, inDeleted ? [el('button', { type: 'button', class: 'ga-pill', disabled: busyMsg ? true : null, onclick: () => restore([...select]) }, 'Restore'),
          el('button', { type: 'button', class: 'ga-pill red', disabled: busyMsg ? true : null, onclick: () => { confirm = { ids: [...select] }; render(); } }, 'Delete forever')]
          : el('button', { type: 'button', class: 'ga-pill red', disabled: busyMsg ? true : null, onclick: () => remove([...select]) }, 'Delete')));
    }
    if (view.album) {
      const items = dishes(), have = items.filter(d => dishPhoto(d.id)).length, del = deleted(), u = usesNow(), unused = live().filter(p => !u.has(p.id));
      const head = {
        dishes: ['Dishes', `${plural(items.length, 'item')} from your menu · ${view.show === 'without' ? `${items.length - have} without a photo` : `${have} have a photo`}`],
        nophoto: ['Dishes', `${plural(items.length, 'item')} from your menu · ${items.length - have} without a photo`],
        brand: ['Logo & cover', 'Used on your QR menus and bills'],
        events: ['Events', `From QR Studio › Event QRs · ${plural((window.RestroEvents?.list() || []).length, 'event')}`],
        unused: ['Not used', `${plural(unused.length, 'photo')} · not on the menu or QR. Long-press to select`],
        deleted: ['Deleted', `${plural(del.length, 'photo')} · each is deleted forever after 30 days`]
      }[view.album];
      const right = view.album === 'dishes' || view.album === 'nophoto'
        ? el('button', { type: 'button', class: 'ga-pill', onclick: () => { view.show = view.show === 'without' ? 'all' : 'without'; view.album = 'dishes'; view.cat = 'all'; render(); } }, `Show: ${view.show === 'without' ? 'Without photo' : 'All items'}`)
        : view.album === 'brand' || view.album === 'events' ? addButton() : null;
      return el('header', { class: 'ga-top album' }, el('button', { type: 'button', class: 'ga-round', 'aria-label': 'Back to Albums', onclick: () => goBack() }, icon('back')),
        el('div', { class: 'ga-tt' }, el('h2', { class: 'ga-title', tabindex: '-1' }, head[0]), el('p', {}, head[1])), el('div', { class: 'ga-tools' }, right));
    }
    const n = live().length;
    const art = el('img', { class: 'ga-app-ic', src: 'assets/app-icons/gallery.webp', alt: '', draggable: 'false' });
    return el('header', { class: 'ga-top' }, el('button', { type: 'button', class: 'ga-round', 'aria-label': 'Home', onclick: closeApp }, icon('home')), art,
      el('div', { class: 'ga-tt' }, el('h2', { class: 'ga-title', id: 'gallery-title', tabindex: '-1' }, 'Gallery'), el('p', {}, n ? plural(n, 'photo') : 'No photos yet')),
      el('div', { class: 'ga-seg', role: 'tablist', 'aria-label': 'Photos or albums' }, [['photos', 'Photos'], ['albums', 'Albums']].map(([k, label]) =>
        el('button', { type: 'button', role: 'tab', class: view.tab === k ? 'on' : null, 'aria-selected': String(view.tab === k), onclick: () => { if (view.tab !== k) { view.tab = k; scrollTop = 0; render(); } } }, label))),
      el('div', { class: 'ga-tools' }, addButton()));
  }
  const addButton = () => el('button', { type: 'button', class: 'ga-pill blue', onclick: () => addPhotos() }, icon('plus'), el('span', {}, 'Add photos'));
  function addPhotos() { if (!PH()?.ready()) { toast('Photos need the restaurant’s cloud connection'); return; } picker?.add(); }
  // Device camera, straight from the empty Gallery (GA14): through the picker's sheet's own way
  function camera() { if (!PH()?.ready()) { toast('Photos need the restaurant’s cloud connection'); return; } picker?.add(); root?.querySelector('.qph-dev')?.click(); }

  // ---------- GA11 the photo; GA15c a deleted photo ----------
  function viewerEl() {
    const list = viewer.ids.map(id => all().find(p => p.id === id)).filter(Boolean);
    if (!list.length) { viewer = null; return null; }
    viewer.at = Math.max(0, Math.min(viewer.at, list.length - 1));
    const p = list[viewer.at], d = Boolean(p.deletedAt);
    const top = d ? [el('b', {}, dayName(p.deletedAt, 'Deleted')), el('span', {}, `${plural(daysLeft(p), 'day')} left · then deleted forever`)]
      : [el('b', {}, dateText(p.addedAt)), el('span', {}, `${timeText(p.addedAt)} · ${viewer.at + 1} of ${list.length}`)];
    const act = (ic, label, fn, cls = '') => el('button', { type: 'button', class: `ga-act ${cls}`.trim(), onclick: fn, disabled: busyMsg ? true : null }, icon(ic), el('span', {}, label));
    const stage = el('div', { class: 'ga-stage' }, el('img', { class: 'ga-full', src: large(p), alt: `Photo added ${dateText(p.addedAt)}`, draggable: 'false' }));
    swipeable(stage, list.length);
    return el('div', { class: `ga-view${d ? ' deleted' : ''}`, role: 'dialog', 'aria-label': 'Photo' }, stage,
      el('button', { type: 'button', class: 'ga-round ga-vback', 'aria-label': 'Back', onclick: () => { viewer = null; render(); } }, icon('back')),
      el('div', { class: 'ga-vdate' }, top),
      el('div', { class: `ga-vbar${d ? ' two' : ''}` }, d ? [act('restore', 'Restore', () => restore([p.id])), act('trash', 'Delete forever', () => { confirm = { ids: [p.id] }; render(); }, 'red')]
        : [act('edit', 'Edit', () => startEdit(p)), act('dish', 'Use for a dish', () => { usefor = { q: '', chip: 'all' }; render(); }), act('info', 'Details', () => { sheet = true; render(); }), act('trash', 'Delete', () => remove([p.id]), 'red')]));
  }
  // Swipe left or right for the next photo or the one before (no arrows); the keyboard's arrows too
  function swipeable(node, n) {
    let sx = null, sy = 0, t0 = 0;
    node.addEventListener('pointerdown', e => { sx = e.clientX; sy = e.clientY; t0 = performance.now(); node.setPointerCapture?.(e.pointerId); });
    node.addEventListener('pointermove', e => { if (sx == null) return; const dx = e.clientX - sx; if (Math.abs(dx) > Math.abs(e.clientY - sy)) node.firstChild.style.transform = `translateX(${dx}px)`; });
    const end = e => {
      if (sx == null) return;
      const dx = e.clientX - sx, fast = Math.abs(dx) / Math.max(1, performance.now() - t0) > 0.5; sx = null;
      if ((Math.abs(dx) > 80 || (fast && Math.abs(dx) > 30)) && Math.abs(dx) > Math.abs(e.clientY - sy)) step(dx < 0 ? 1 : -1, n);
      else node.firstChild.style.transform = '';
    };
    node.addEventListener('pointerup', end); node.addEventListener('pointercancel', end);
  }
  function step(by, n) { const next = viewer.at + by; if (next < 0 || next >= n) { render(); return; } viewer.at = next; sheet = false; render(); }

  // GA11b Details: added, added from, size, and each place it's used, with Change
  function detailsEl(p) {
    const from = { phone: 'Phone (QR)', camera: 'Camera', gallery: 'Device gallery' }[p.source] || 'This device';
    const uses = usesNow().get(p.id) || [];
    const change = u => {
      const t = u.kind === 'event-dish' ? { kind: 'event-dish', id: u.id, dish: u.dish } : u.id != null ? { kind: u.kind, id: u.id } : { kind: u.kind };
      sheet = false; viewer = null; render(); picker?.choose(t);
    };
    return el('div', { class: 'ga-scrim sheet', onclick: e => { if (e.target === e.currentTarget) { sheet = false; render(); } } },
      el('div', { class: 'ga-sheet', role: 'dialog', 'aria-label': 'Details' }, el('span', { class: 'ga-grab', 'aria-hidden': 'true' }), el('h3', {}, 'Details'),
        el('dl', {}, el('dt', {}, 'Added'), el('dd', {}, `${dateText(p.addedAt)} · ${timeText(p.addedAt)}`), el('dt', {}, 'Added from'), el('dd', {}, from),
          el('dt', {}, 'Size'), el('dd', {}, `${p.w} × ${p.h}`)),
        el('h4', {}, 'Used for'),
        uses.length ? uses.map(u => el('div', { class: 'ga-use' }, el('span', {}, u.label), el('button', { type: 'button', onclick: () => change(u) }, 'Change')))
          : el('p', { class: 'ga-unused' }, 'Not used yet · on the menu or QR nowhere')));
  }
  // GA11c Use this photo for…: a dish, picked from the menu; a dish with a photo gets this one instead (its old one goes
  // to Not used)
  function useforEl(p) {
    const items = dishes(), q = usefor.q.trim().toLocaleLowerCase('en-IN'), without = items.filter(d => !dishPhoto(d.id));
    const cats = menuCats();
    // (the dishes without a photo first, then the rest, each in the menu's order)
    const shown = items.filter(d => (usefor.chip === 'all' || (usefor.chip === 'without' ? !dishPhoto(d.id) : d.cat === usefor.chip)) && (!q || d.name.toLocaleLowerCase('en-IN').includes(q)))
      .map((d, i) => [d, i]).sort((a, b) => (Boolean(dishPhoto(a[0].id)) - Boolean(dishPhoto(b[0].id))) || a[1] - b[1]).map(x => x[0]);
    const chip = (id, label) => el('button', { type: 'button', class: `ga-uchip${usefor.chip === id ? ' on' : ''}`, onclick: () => { usefor.chip = id; render(); } }, label);
    const use = d => { const had = dishPhoto(d.id); if (had?.id !== p.id) PH().setSpot({ kind: 'dish', id: d.id }, p); usefor = null; toast(`Photo set for ${d.name}`); render(); };
    const input = el('input', { type: 'search', class: 'ga-search', placeholder: 'Search dishes', value: usefor.q, 'aria-label': 'Search dishes', autocomplete: 'off', spellcheck: 'false',
      oninput: e => { usefor.q = e.target.value; const pos = e.target.selectionStart; render(); const n = root?.querySelector('.ga-search'); if (n) { n.focus(); n.setSelectionRange(pos, pos); } } });
    return el('div', { class: 'ga-scrim', onclick: e => { if (e.target === e.currentTarget) { usefor = null; render(); } } },
      el('div', { class: 'ga-pop usefor', role: 'dialog', 'aria-label': 'Use this photo for' },
        el('div', { class: 'ga-poph' }, el('div', {}, el('h3', {}, 'Use this photo for…'), el('p', {}, 'Pick a dish. Tap the dish to use the photo.')),
          el('button', { type: 'button', class: 'ga-x', 'aria-label': 'Close', onclick: () => { usefor = null; render(); } }, icon('close'))),
        input,
        el('div', { class: 'ga-uchips', onscroll: e => { usefor.scroll = e.target.scrollLeft; e.target.classList.toggle('more', e.target.scrollWidth - e.target.clientWidth - e.target.scrollLeft > 2); } },
          chip('all', `All ${items.length}`), chip('without', `Without photo ${without.length}`), cats.map(c => chip(c.id, `${c.name} ${c.items.length}`))),
        el('div', { class: 'ga-ulist' }, shown.length ? shown.map(d => {
          const r = dishPhoto(d.id);
          return el('button', { type: 'button', class: 'ga-urow', onclick: () => use(d) }, r ? el('span', { class: 'ga-uthumb', style: bg(PH()?.photoUrl(r.sq || r.url)) }) : el('span', { class: 'ga-uthumb none' }),
            el('span', { class: 'ga-ut' }, el('b', {}, d.name), el('span', {}, d.catName)), r ? el('span', { class: 'ga-uhas' }, r.id === p.id ? 'Uses this photo' : 'Has a photo · replace') : el('span', { class: 'ga-uno' }, 'No photo yet'));
        }) : el('p', { class: 'ga-none' }, 'No dish by that name.'))));
  }
  // GA20 the only question: Delete forever
  function confirmEl() {
    const n = confirm.ids.length;
    return el('div', { class: 'ga-scrim', onclick: e => { if (e.target === e.currentTarget) { confirm = null; render(); } } },
      el('div', { class: 'ga-pop ask', role: 'alertdialog', 'aria-label': 'Delete forever' }, el('h3', {}, n === 1 ? 'Delete this photo forever?' : `Delete ${n} photos forever?`),
        el('p', {}, `${n === 1 ? 'It will be' : 'They will be'} gone for good. This can't be undone.`),
        el('div', { class: 'ga-askb' }, el('button', { type: 'button', class: 'ga-pill wide', onclick: () => { confirm = null; render(); } }, 'Cancel'),
          el('button', { type: 'button', class: 'ga-pill wide solid-red', disabled: busyMsg ? true : null, onclick: () => forever(confirm.ids) }, 'Delete forever'))));
  }

  // ---------- deleting, restoring ----------
  async function remove(ids) {
    if (busyMsg) return;
    busyMsg = 'delete'; render();
    try { await PH().remove(ids); } catch (e) { toast(e.message); }
    busyMsg = null;
    if (select) select = null;
    if (viewer) {
      const left = viewer.ids.filter(id => !ids.includes(id));
      viewer = left.length && !viewer.deleted ? { ...viewer, ids: left, at: Math.min(viewer.at, left.length - 1) } : null;
    }
    sheet = false; render();
  }
  async function restore(ids) {
    if (busyMsg) return;
    busyMsg = 'restore'; render();
    try { await PH().restore(ids); toast(ids.length === 1 ? 'Photo restored' : `${ids.length} photos restored`); } catch (e) { toast(e.message); }
    busyMsg = null; select = null;
    if (viewer) { const left = viewer.ids.filter(id => !ids.includes(id)); viewer = left.length ? { ...viewer, ids: left, at: Math.min(viewer.at, left.length - 1) } : null; }
    render();
  }
  async function forever(ids) {
    if (busyMsg) return;
    busyMsg = 'forever'; render();
    try { await PH().forever(ids); } catch (e) { toast(e.message); }
    busyMsg = null; confirm = null; select = null;
    if (viewer) { const left = viewer.ids.filter(id => !ids.includes(id)); viewer = left.length ? { ...viewer, ids: left, at: Math.min(viewer.at, left.length - 1) } : null; }
    render();
  }

  // ---------- GA16 Edit: Crop, Rotate, Brightness ----------
  // rect: the crop, as parts of the turned photo (0–1); aspect: 'free' | 'square' | '43' (QR menu, the first)
  function startEdit(p) {
    editing = { id: p.id, tool: 'crop', aspect: '43', rotate: 0, bright: 0, rect: null, saving: false, cropSet: false };
    fitRect(p); sheet = false; render();
  }
  const turned = p => (editing.rotate % 180 ? { w: p.h, h: p.w } : { w: p.w, h: p.h });
  // The largest crop of the aspect, in the middle
  function fitRect(p) {
    const { w, h } = turned(p), want = editing.aspect === 'square' ? 1 : editing.aspect === '43' ? 4 / 3 : null;
    if (!want) { editing.rect = { x: 0, y: 0, w: 1, h: 1 }; return; }
    let cw = w, ch = cw / want; if (ch > h) { ch = h; cw = ch * want; }
    editing.rect = { x: (w - cw) / 2 / w, y: (h - ch) / 2 / h, w: cw / w, h: ch / h };
  }
  function editEl() {
    const p = all().find(x => x.id === editing.id); if (!p) { editing = null; return null; }
    const e = editing, t = turned(p);
    // (the photo fitted in the middle, so the crop's corners can be seen: Light a light page, not black)
    // (the photo as it will be: turned, and fitted in the 880 × 660 stage; the image itself turned inside it)
    const k = Math.min(880 / t.w, 660 / t.h), fw = t.w * k, fh = t.h * k, [iw, ih] = e.rotate % 180 ? [fh, fw] : [fw, fh];
    const fu = n => `calc(${n.toFixed(2)} * var(--fu))`;
    const img = el('img', { class: 'ga-eimg', src: large(p), alt: '', draggable: 'false',
      style: `width:${fu(iw)};height:${fu(ih)};transform:translate(-50%,-50%) rotate(${e.rotate}deg);filter:brightness(${(1 + 0.6 * e.bright).toFixed(3)})` });
    const clip = el('div', { class: 'ga-eclip' }, img), frame = el('div', { class: 'ga-eframe', style: `width:${fu(fw)};height:${fu(fh)}` }, clip);
    if (e.tool === 'crop') { const [dim, box] = cropBox(p); clip.append(dim); frame.append(box); }
    // (an icon before the words, or after them: Turn left ↺, Turn right ↻, as drawn)
    const chips = (list, on, fn) => el('div', { class: 'ga-echips' }, list.map(([k, label, ic, after]) => el('button', { type: 'button', class: `ga-echip${on === k ? ' on' : ''}`, 'aria-pressed': on == null ? null : String(on === k), onclick: () => fn(k) }, ic && !after ? icon(ic) : null, label, ic && after ? icon(ic) : null)));
    // (turning a photo whose crop was never set keeps the whole photo, turned: the crop goes Free; a crop that was set keeps
    // its shape, fitted again to the turned photo)
    const opts = e.tool === 'crop' ? chips([['free', 'Free'], ['square', 'Square'], ['43', '4:3 · QR menu']], e.aspect, k => { e.aspect = k; e.cropSet = true; fitRect(p); render(); })
      : e.tool === 'rotate' ? chips([['l', 'Turn left', 'left'], ['r', 'Turn right', 'right', true]], null, k => { e.rotate = (e.rotate + (k === 'l' ? 270 : 90)) % 360; if (!e.cropSet) e.aspect = 'free'; fitRect(p); render(); })
        : el('div', { class: 'ga-bright' }, el('span', {}, 'Darker'), el('input', { type: 'range', min: '-1', max: '1', step: '0.01', value: String(e.bright), 'aria-label': 'Brightness',
          style: `--v:${((e.bright + 1) / 2 * 100).toFixed(2)}%`,
          oninput: ev => { e.bright = Number(ev.target.value); ev.target.style.setProperty('--v', `${((e.bright + 1) / 2 * 100).toFixed(2)}%`); root.querySelector('.ga-eimg').style.filter = `brightness(${(1 + 0.6 * e.bright).toFixed(3)})`; } }), el('span', {}, 'Brighter'));
    const tool = (k, ic, label) => el('button', { type: 'button', class: `ga-tool${e.tool === k ? ' on' : ''}`, 'aria-pressed': String(e.tool === k), onclick: () => { e.tool = k; render(); } }, icon(ic), el('span', {}, label));
    return el('div', { class: 'ga-edit', role: 'dialog', 'aria-label': 'Edit photo' },
      el('div', { class: 'ga-etop' }, el('button', { type: 'button', class: 'ga-pill', disabled: e.saving ? true : null, onclick: () => { editing = null; render(); } }, 'Cancel'), el('h2', {}, 'Edit photo'),
        el('button', { type: 'button', class: 'ga-pill solid', disabled: e.saving ? true : null, onclick: () => saveEdit(p) }, e.saving ? 'Saving…' : 'Save')),
      el('div', { class: 'ga-estage' }, frame), el('div', { class: 'ga-eopts' }, opts),
      el('div', { class: 'ga-tools2' }, tool('crop', 'crop', 'Crop'), tool('rotate', 'rotate', 'Rotate'), tool('bright', 'sun', 'Brightness')));
  }
  // The crop's box over the photo: drag inside to move it, a corner to size it (kept to its aspect); [the dimming outside
  // it, the box]
  function cropBox(p) {
    const e = editing, r = e.rect, at = `left:${r.x * 100}%;top:${r.y * 100}%;width:${r.w * 100}%;height:${r.h * 100}%`;
    const dim = el('div', { class: 'ga-cropdim', style: at });
    const box = el('div', { class: 'ga-crop', style: at },
      el('i', { class: 'ga-g1' }), el('i', { class: 'ga-g2' }), el('i', { class: 'ga-g3' }), el('i', { class: 'ga-g4' }),
      ['nw', 'ne', 'sw', 'se'].map(c => el('span', { class: `ga-h ${c}`, 'data-c': c })));
    box.addEventListener('pointerdown', ev => {
      const frame = box.parentElement.getBoundingClientRect(), c = ev.target.dataset?.c || null, start = { ...e.rect }, sx = ev.clientX, sy = ev.clientY;
      const t = turned(p), want = e.aspect === 'square' ? 1 : e.aspect === '43' ? 4 / 3 : null, min = 0.08;
      box.setPointerCapture?.(ev.pointerId); ev.preventDefault(); e.cropSet = true;
      const move = mv => {
        const dx = (mv.clientX - sx) / frame.width, dy = (mv.clientY - sy) / frame.height;
        let { x, y, w, h } = start;
        if (!c) { x = Math.min(1 - w, Math.max(0, x + dx)); y = Math.min(1 - h, Math.max(0, y + dy)); }
        else {
          const right = c.includes('e'), bottom = c.includes('s');
          let nw = Math.max(min, right ? w + dx : w - dx), nh = Math.max(min, bottom ? h + dy : h - dy);
          if (want) { const k = want * t.h / t.w; if (Math.abs(dx) >= Math.abs(dy)) nh = nw / k; else nw = nh * k; }
          const ax = right ? x : x + w, ay = bottom ? y : y + h;      // (the corner across stays put)
          nw = Math.min(nw, right ? 1 - ax : ax); nh = Math.min(nh, bottom ? 1 - ay : ay);
          if (want) { const k = want * t.h / t.w; if (nh * k > nw) nh = nw / k; else nw = nh * k; }
          x = right ? ax : ax - nw; y = bottom ? ay : ay - nh; w = nw; h = nh;
        }
        e.rect = { x, y, w, h };
        for (const n of [box, dim]) Object.assign(n.style, { left: `${x * 100}%`, top: `${y * 100}%`, width: `${w * 100}%`, height: `${h * 100}%` });
      };
      const up = () => { box.removeEventListener('pointermove', move); box.removeEventListener('pointerup', up); box.removeEventListener('pointercancel', up); };
      box.addEventListener('pointermove', move); box.addEventListener('pointerup', up); box.addEventListener('pointercancel', up);
    });
    return [dim, box];
  }
  async function saveEdit(p) {
    const e = editing; if (!e || e.saving) return;
    const r = e.rect, full = !r || (r.x < 0.0005 && r.y < 0.0005 && r.w > 0.999 && r.h > 0.999);
    const change = { rotate: e.rotate, brightness: Math.round(e.bright * 1000) / 1000, ...(full ? {} : { crop: { x: r.x, y: r.y, w: r.w, h: r.h } }) };
    if (!change.rotate && !change.brightness && full) { editing = null; render(); return; }
    e.saving = true; render();
    try { await PH().edit(e.id, change); editing = null; toast('Photo saved'); } catch (x) { e.saving = false; toast(x.message); }
    render();
  }

  // ---------- drawing ----------
  // (the message stays through a redraw until its time is up)
  function toast(text) {
    clearTimeout(toastTimer); toastText = text;
    const t = root?.querySelector('.ga-toast'); if (t) { t.textContent = text; t.hidden = false; }
    toastTimer = setTimeout(() => { toastText = ''; const n = root?.querySelector('.ga-toast'); if (n) n.hidden = true; }, window.RESTRODevice?.recommendedTimeout?.(2600, false) || 2600);
  }
  function content() {
    if (view.album === 'dishes' || view.album === 'nophoto') return dishesPage();
    if (view.album === 'brand') return brandPage();
    if (view.album === 'events') return eventsPage();
    if (view.album === 'unused') { const u = usesNow(); return photoAlbum(newest(live().filter(p => !u.has(p.id))), 'Every photo is on the menu or a QR.'); }
    // (the line how to select goes while selecting, GA15b)
    if (view.album === 'deleted') return [select ? null : el('p', { class: 'ga-line' }, 'Long-press to select. Then Restore, or Delete forever.'), photoAlbum(deleted(), 'Nothing deleted. Deleted photos stay here for 30 days.', { key: 'deletedAt', word: 'Deleted', left: true })];
    return view.tab === 'albums' ? albumsPage() : photosPage();
  }
  function render() {
    if (!dialog.open && root) return;
    const old = root?.querySelector('.ga-scroll'); if (old) scrollTop = old.scrollTop;
    const v = viewer && !editing ? viewerEl() : null, ph = v ? all().find(x => x.id === viewer.ids[viewer.at]) : null;
    const popKind = picker?.kind;
    const fresh = el('div', { class: `ga-root${document.documentElement.dataset.nav === 'bar' ? ' bar' : ''}` },
      topBar(), el('div', { class: `ga-scroll v-${view.album || view.tab}` }, content()),
      v, editing ? editEl() : null,
      sheet && ph ? detailsEl(ph) : null, usefor && ph ? useforEl(ph) : null, confirm ? confirmEl() : null,
      popKind ? el('div', { class: `qrs-scrim k-${popKind}`, onclick: ev => { if (ev.target === ev.currentTarget) picker.close(); } },
        el('div', { class: `qrs-pop ${popKind}`, role: 'dialog', 'aria-modal': 'true', 'aria-label': popKind === 'addphotos' ? 'Add photos' : 'Choose a photo' }, picker.body())) : null,
      el('div', { class: 'ga-toast', role: 'status', 'aria-live': 'polite', hidden: !toastText }, toastText));
    if (root) root.replaceWith(fresh); else dialog.append(fresh);
    root = fresh;
    const sc = root.querySelector('.ga-scroll'); if (sc) sc.scrollTop = scrollTop;
    const cs = root.querySelector('.ga-chipsc'); if (cs) { cs.scrollLeft = chipScroll; cs.classList.toggle('more', cs.scrollWidth - cs.clientWidth - cs.scrollLeft > 2); }
    const us = root.querySelector('.ga-uchips'); if (us) { us.scrollLeft = usefor?.scroll || 0; us.classList.toggle('more', us.scrollWidth - us.clientWidth - us.scrollLeft > 2); }
    const pg = root.querySelector('.qph-scroll'); if (pg && picker?.scroll) pg.scrollTop = picker.scroll;
  }

  window.addEventListener('restro:photos-changed', () => { if (dialog.open) render(); });
  window.addEventListener('restro:photos-arriving', () => { if (dialog.open && !picker?.kind) render(); });
  window.addEventListener('restro:data-changed', () => { if (dialog.open) render(); });
  window.addEventListener('restro:prefs-changed', e => { if (dialog.open && e.detail?.name === 'navigation') render(); });
  // (Update Pack 8, A1: a tap on the top bar, the lock or Recent apps closes an open pop-up or selection, and only that)
  window.addEventListener('restro:close-popups', () => {
    if (!dialog.open) return;
    if (confirm || usefor || sheet || picker?.kind) { confirm = null; usefor = null; sheet = false; picker?.close(); render(); }
    else if (select) { select = null; render(); }
  });
  document.addEventListener('keydown', e => {
    if (!dialog.open || !viewer || editing || usefor || confirm || picker?.kind) return;
    if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') { e.preventDefault(); step(e.key === 'ArrowRight' ? 1 : -1, viewer.ids.length); }
  });
  window.RestroGallery = Object.freeze({ open, goBack, close: closeApp });
})();
