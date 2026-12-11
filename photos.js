'use strict';
// Photos (Update Pack 5, G and 02_PHOTO-UPLOAD-SECURITY-SPEC; Update Pack 6, J; Update Pack 7, B): the Gallery lives on
// the photo server (server/photos), never on the tablet. Every photo reaches it one way only: the owner's phone by the
// QR, or this tablet's camera or gallery; the server checks it and keeps only a new photo rebuilt from its pixels, and the
// tablet only ever shows those (R8.3).
// - No sign-in of its own (owner, 9 Dec 2026): every device of the restaurant reaches the Gallery through the restaurant's
//   cloud sign-in, the one sync uses ('restro.cloud.v1': its address, the restaurant and this device's token, on this
//   device only; RestroSync.configureCloud). The photo service answers at the cloud's address, or at its own when the
//   sign-in gives one (photos).
// - Everyone adds photos: no new access levels; the owner defines them once the whole software is built (owner, 9 Dec
//   2026; the ones already live, such as Staff for the owner only, stay as they are). Who added each photo is kept with
//   it (R9.1): the person signed in, else this device.
// - A batch: a phone QR's session (one-time, 10 minutes: R3) or this tablet's camera / gallery; each photo shows its
//   check as it goes (waiting, checking, added, failed with a plain reason: R10).
// - Each dish's photo, picked from the Gallery, is shared by every tablet ('restro.menuPhotos.v1', SYNC.md): its addresses
//   on the photo server. The menu's dishes carry it (RestroMenu …items[].photo), for QR Studio and the customers' menu.
// - The Gallery app (Update Pack 14; gallery.js draws it): a deleted photo goes to the Deleted album (on the server, with
//   where it was used, for Restore) for 30 days; Restore, Delete forever and Edit (Crop, Rotate, Brightness: rebuilt
//   by the server, so Save replaces the photo everywhere it's used). Where each photo is used: uses(), from the dishes'
//   photos, the logo, the black & white logo and the cover photo (QR Studio › Menu design, 'restro.menuDesign.v1') and
//   each event's cover and dishes ('restro.events.v1'); a photo used nowhere is in Not used.
// - (Theros Update Pack 16) Two logos, both the restaurant's own: the colour one (logo: the QR pages, the e-receipt, the
//   QR cards sent, the top bar) and the black & white one for printing (logoBw: black on white; printed bills and
//   printed QR cards). The app never makes one from the other.
// RestroPhotos: the calls, and where photos are used; QR Studio and the Gallery draw the screens (QS9–QS13, EV5, EV6;
// GA2–GA20).
(() => {
  const CLOUD = 'restro.cloud.v1', DISHES = 'restro.menuPhotos.v1', DESIGN = 'restro.menuDesign.v1', EVENTS = 'restro.events.v1';
  const load = (k, d) => { try { const v = JSON.parse(localStorage.getItem(k) || 'null'); return v ?? d; } catch { return d; } };
  const isObj = v => v && typeof v === 'object' && !Array.isArray(v);
  const https = u => (typeof u === 'string' && /^https:\/\/[^\s"'()\\<>]+$/.test(u) ? u : null);
  // (only on a computer for development, when this page itself runs from it: a server on the same computer, by
  // http://127.0.0.1 or localhost; a tablet always uses https)
  const devHost = /^(127\.0\.0\.1|localhost)$/i.test(location.hostname);
  const allowedBase = u => typeof u === 'string' && (/^https:\/\/[a-z0-9.-]+(:\d+)?$/i.test(u) || (devHost && /^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/i.test(u)));
  const photoUrl = u => https(u) || (devHost && typeof u === 'string' && /^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?\/[0-9a-f]{32}-[a-z0-9]+\.(webp|jpg)$/i.test(u) ? u : null);

  // (the restaurant's cloud sign-in: { endpoint, restaurantId, token, photos? })
  function config() {
    const c = load(CLOUD, null);
    if (!isObj(c) || typeof c.restaurantId !== 'string' || typeof c.token !== 'string') return null;
    const endpoint = String(c.photos || c.endpoint || '').replace(/\/+$/, '');
    return allowedBase(endpoint) ? { endpoint, restaurantId: c.restaurantId, token: c.token } : null;
  }
  const deviceId = () => window.RestroSync?.device?.id || 'tablet';
  const me = () => window.RestroStaff?.current || null;

  class PhotoError extends Error { constructor(text, status = 0) { super(text); this.status = status; } }
  const WORDS = { 401: 'Photos need the restaurant’s cloud connection.',
    404: 'Photos need the restaurant’s cloud connection.', 409: 'An upload takes 50 photos at most.', 410: 'This upload has ended.',
    413: 'Too large', 423: 'Adding photos is paused for this restaurant. Please contact us.', 429: 'Too many uploads this hour. Try again later.' };

  async function call(method, path, body, raw = false, wait = 30000) {
    const c = config(); if (!c) throw new PhotoError('Photos need the restaurant’s cloud connection.');
    const stop = new AbortController(), timer = setTimeout(() => stop.abort(), wait);
    try {
      const headers = { Authorization: `Bearer ${c.token}`, 'X-Restro-Device': deviceId(), 'X-Restro-Protocol': '1' };
      if (body !== undefined) headers['Content-Type'] = raw ? 'application/octet-stream' : 'application/json';
      const res = await fetch(`${c.endpoint}/v1/restaurants/${encodeURIComponent(c.restaurantId)}${path}`,
        { method, headers, body: body === undefined ? undefined : raw ? body : JSON.stringify(body), signal: stop.signal, credentials: 'omit' });
      const answer = await res.json().catch(() => ({}));
      if (!res.ok) throw new PhotoError(WORDS[res.status] || answer.error || 'Photos couldn’t be reached.', res.status);
      return answer;
    } catch (e) {
      if (e instanceof PhotoError) throw e;
      throw new PhotoError('Photos couldn’t be reached. Check the internet.');
    } finally { clearTimeout(timer); }
  }

  // ---------- the Gallery (on the server only; kept here in memory while the app runs) ----------
  // (every photo, those in the Deleted album too: deletedAt; gallery() and cached() leave those out, as every picker does)
  let galleryList = null, galleryAt = 0, loading = null;
  const clean = p => (isObj(p) && typeof p.id === 'string' && isObj(p.urls) ? p : null);
  const live = list => (list ? list.filter(p => !p.deletedAt) : list);
  async function everything(force = false) {
    if (!config()) return [];
    if (galleryList && !force && Date.now() - galleryAt < 60000) return galleryList;
    if (!loading) loading = call('GET', '/photos').then(a => { galleryList = (a.photos || []).map(clean).filter(Boolean); galleryAt = Date.now(); emit(); return galleryList; })
      .finally(() => { loading = null; });
    return loading;
  }
  const gallery = async (force = false) => live(await everything(force));
  const cached = () => live(galleryList);
  const cachedAll = () => galleryList;
  // (one photo as the server has it now, in place of the copy kept here)
  const keep = p => { if (galleryList && clean(p)) { const i = galleryList.findIndex(x => x.id === p.id); if (i >= 0) galleryList[i] = p; else galleryList.unshift(p); emit(); } return p; };
  const who = () => { const u = me(), d = window.RestroSync?.device; return u ? { id: u.id, name: u.name } : { id: `device:${deviceId()}`, name: String(d?.name || 'This tablet') }; };

  // ---------- batches: the phone (QR) or this tablet's camera / gallery ----------
  // (who adds them: the person signed in; with no staff accounts, this device)
  // (source, a device's: 'camera' or 'gallery', the Gallery's "Added from")
  async function start(via, source) {
    const u = me(), d = window.RestroSync?.device;
    const user = u ? { id: u.id, name: u.name, role: u.role } : { id: `device:${deviceId()}`, name: String(d?.name || 'This tablet'), role: 'device' };
    return call('POST', '/photos/batches', { user, via, ...(via === 'device' && (source === 'camera' || source === 'gallery') ? { source } : {}) });
  }
  const batch = id => call('GET', `/photos/batches/${encodeURIComponent(id)}`);
  const close = id => call('DELETE', `/photos/batches/${encodeURIComponent(id)}`).catch(() => null);
  // About 1 MB a photo, as the phone does (R10): the long side 2048 px, JPEG. One the tablet can't draw goes as it is.
  async function shrink(file) {
    try {
      const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' });
      const k = Math.min(1, 2048 / Math.max(bmp.width, bmp.height));
      const c = document.createElement('canvas'); c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
      c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height); bmp.close?.();
      const blob = await new Promise(ok => c.toBlob(ok, 'image/jpeg', 0.85));
      return blob && blob.size ? blob : file;
    } catch { return file; }
  }
  // This tablet's photos, one at a time; each(i, answer) as each is taken in
  async function send(id, files, each) {
    for (let i = 0; i < files.length; i++) {
      let answer;
      try { answer = await call('POST', `/photos/batches/${encodeURIComponent(id)}/files`, await shrink(files[i]), true, 120000); }
      catch (e) { answer = { id: null, state: 'failed', reason: e.status === 413 ? 'Too large' : e.message }; if (e.status === 410 || e.status === 409) { each?.(i, answer); break; } }
      each?.(i, answer);
    }
  }
  // A batch as its photos are checked: fn(batch) every 1.5 s until stop(); new photos come into the Gallery
  function watch(id, fn) {
    let stopped = false, added = -1;
    const tick = async () => {
      if (stopped) return;
      try {
        const b = await batch(id);
        if (b.counts.added !== added) { added = b.counts.added; if (added > 0) await gallery(true).catch(() => null); }
        if (!stopped) fn(b);
      } catch { /* the next tick tries again */ }
      if (!stopped) timer = setTimeout(tick, 1500);
    };
    let timer = setTimeout(tick, 0);
    return () => { stopped = true; clearTimeout(timer); };
  }

  // ---------- the Gallery app: delete, restore, delete forever, edit (Update Pack 14) ----------
  const path = id => `/photos/${encodeURIComponent(id)}`;
  // Delete: to the Deleted album, no question asked (GA12); whatever used it shows the Add photo slot again
  async function remove(ids) {
    const at = uses();
    for (const id of ids) {
      const where = (at.get(id) || []).map(({ kind, id: x, dish }) => ({ kind, ...(x != null ? { id: x } : {}), ...(dish != null ? { dish } : {}) }));
      const a = await call('DELETE', path(id), { user: who(), uses: where });
      for (const u of where) setSpot(u, null, true);
      keep(a.photo);
    }
    emit();
  }
  // Restore: back where it was used, where that spot is still empty; otherwise in Not used
  async function restore(ids) {
    for (const id of ids) {
      const a = await call('POST', `${path(id)}/restore`, { user: who() });
      keep(a.photo);
      for (const u of Array.isArray(a.uses) ? a.uses : []) if (!spotPhoto(u)) setSpot(u, a.photo, true);
    }
    emit();
  }
  async function forever(ids) {
    for (const id of ids) {
      await call('DELETE', `${path(id)}/forever`, { user: who() });
      if (galleryList) galleryList = galleryList.filter(p => p.id !== id);
    }
    emit();
  }
  // Edit (GA16): { rotate, crop, brightness }; the server rebuilds it under new addresses, and everything that uses it
  // takes them (Save replaces the photo everywhere it's used)
  async function edit(id, change) {
    const a = await call('POST', `${path(id)}/edit`, { user: who(), ...change }, false, 90000);
    keep(a.photo);
    for (const u of uses().get(id) || []) setSpot(u, a.photo, true);
    emit();
    return a.photo;
  }

  // ---------- where photos are used (Update Pack 14) ----------
  // The menu design's logo (square, in colour), its black & white logo (square, for printing: Update Pack 16) and cover
  // photo (wide, across the top of the Table, Takeaway and Menu QR pages). A design from before Pack 14 had one wide
  // "logo photo" behind the name: that is the cover photo now.
  function design() {
    const v = load(DESIGN, {}), d = isObj(v) ? v : {};
    const okRef = r => (isObj(r) && photoUrl(r.url) ? { id: String(r.id || ''), url: r.url, ...(photoUrl(r.sq) ? { sq: r.sq } : {}) } : null);
    return 'cover' in d ? { logo: okRef(d.logo), logoBw: okRef(d.logoBw), cover: okRef(d.cover) } : { logo: null, logoBw: okRef(d.logoBw), cover: okRef(d.logo) };
  }
  function storeDesign(change) {
    const v = load(DESIGN, {}), d = isObj(v) ? v : {}, now = design();
    const next = { ...d, logo: now.logo, logoBw: now.logoBw, cover: now.cover, ...change, at: Date.now(), by: me()?.name || null };
    try { localStorage.setItem(DESIGN, JSON.stringify(next)); } catch {}
    window.RestroSync?.wrote(DESIGN);
  }
  const events = () => { const v = load(EVENTS, []); return Array.isArray(v) ? v : []; };
  function storeEvents(list) {
    try { localStorage.setItem(EVENTS, JSON.stringify(list)); } catch {}
    window.RestroSync?.wrote(EVENTS);
  }
  const eventDishes = e => [...(Array.isArray(e?.menu?.own) ? e.menu.own : []), ...(Array.isArray(e?.menu?.items) ? e.menu.items : [])].filter(d => isObj(d) && typeof d.id === 'string');
  const dishName = id => { for (const c of window.RestroMenu?.categories || []) { const d = (c.items || []).find(i => i.id === id); if (d) return d.name; } return null; };
  // Every use: Map(photo id → [{ kind: 'dish' | 'logo' | 'logoBw' | 'cover' | 'event' | 'event-dish', id, dish, label }])
  function uses() {
    const out = new Map(), add = (pid, u) => { if (!pid) return; if (!out.has(pid)) out.set(pid, []); out.get(pid).push(u); };
    for (const [id, p] of Object.entries(dishPhotos())) add(p.id, { kind: 'dish', id, label: `${dishName(id) || 'A dish'} · Dish photo` });
    const d = design();
    if (d.logo) add(d.logo.id, { kind: 'logo', label: 'Logo · colour' });
    if (d.logoBw) add(d.logoBw.id, { kind: 'logoBw', label: 'Logo · black & white' });
    if (d.cover) add(d.cover.id, { kind: 'cover', label: 'Cover photo' });
    for (const e of events()) {
      if (!isObj(e) || typeof e.id !== 'string') continue;
      const name = String(e.name || 'Event');
      if (isObj(e.cover)) add(e.cover.id, { kind: 'event', id: e.id, label: `${name} · Event cover` });
      for (const x of eventDishes(e)) if (isObj(x.photo)) add(x.photo.id, { kind: 'event-dish', id: e.id, dish: x.id, label: `${x.name || dishName(x.id) || 'A dish'} · ${name}` });
    }
    return out;
  }
  // The photo at one spot (its ref), or null
  function spotPhoto(u) {
    if (u.kind === 'dish') return dishPhotos()[u.id] || null;
    if (u.kind === 'logo' || u.kind === 'logoBw' || u.kind === 'cover') return design()[u.kind];
    const e = events().find(x => isObj(x) && x.id === u.id);
    if (u.kind === 'event') return isObj(e?.cover) ? e.cover : null;
    if (u.kind === 'event-dish') { const x = eventDishes(e).find(y => y.id === u.dish); return isObj(x?.photo) ? x.photo : null; }
    return null;
  }
  // A photo at one spot (null: none there; the Add photo slot shows). quiet: no event yet (the caller sends one)
  function setSpot(u, p, quiet = false) {
    const r = p ? ref(p) : null;
    if (u.kind === 'dish') { if (quiet) setDishQuiet(u.id, r); else setDishPhoto(u.id, r); return; }
    if (u.kind === 'logo') storeDesign({ logo: r ? { id: r.id, url: r.url, sq: r.sq } : null });
    else if (u.kind === 'logoBw') storeDesign({ logoBw: r ? { id: r.id, url: r.url, sq: r.sq } : null });
    else if (u.kind === 'cover') storeDesign({ cover: r ? { id: r.id, url: r.banner || r.url } : null });
    else {
      const list = events(), e = list.find(x => isObj(x) && x.id === u.id);
      if (!e) return;
      if (u.kind === 'event') { if (r) e.cover = { id: r.id, url: r.banner || r.url }; else delete e.cover; }
      else {
        const x = eventDishes(e).find(y => y.id === u.dish);
        if (!x) return;
        if (r) x.photo = r; else delete x.photo;
      }
      storeEvents(list);
    }
    if (!quiet) emit();
  }

  // ---------- each dish's photo (shared by every tablet) ----------
  // { ‹dish id›: { id, url (800 px), sq (a square, 400 px), at, by } }
  const ref = p => (p ? { id: p.id, url: p.urls['800']?.webp, sq: p.urls.sq400?.webp || p.urls['400']?.webp, banner: p.urls.banner?.webp || p.urls['1600']?.webp } : null);
  function dishPhotos() {
    const v = load(DISHES, {});
    const out = {};
    if (isObj(v)) for (const [k, p] of Object.entries(v)) if (isObj(p) && photoUrl(p.url)) out[k] = { id: String(p.id || ''), url: p.url, sq: photoUrl(p.sq) || p.url, at: Number(p.at) || 0, by: typeof p.by === 'string' ? p.by : null };
    return out;
  }
  function setDishQuiet(dishId, photo) {
    const all = dishPhotos();
    if (photo) all[dishId] = { ...photo, at: Date.now(), by: me()?.name || null }; else delete all[dishId];
    try { localStorage.setItem(DISHES, JSON.stringify(all)); } catch {}
    window.RestroSync?.wrote(DISHES);
    applyMenu();
  }
  function setDishPhoto(dishId, photo) { setDishQuiet(dishId, photo); emit(); }
  // The menu's dishes carry their photo (QR Studio's previews and the customers' menu read d.photo)
  function applyMenu() {
    const all = dishPhotos();
    for (const c of window.RestroMenu?.categories || []) for (const d of c.items || []) {
      const p = all[d.id];
      if (p) { d.photo = p.url; d.photoSq = p.sq; } else { delete d.photo; delete d.photoSq; }
    }
  }
  const emit = () => window.dispatchEvent(new CustomEvent('restro:photos-changed'));
  applyMenu();
  window.addEventListener('restro:data-changed', () => { applyMenu(); emit(); });
  window.addEventListener('storage', e => { if (e.key === DISHES || e.key === CLOUD) { galleryList = null; applyMenu(); emit(); } else if (e.key === DESIGN || e.key === EVENTS) emit(); });

  window.RestroPhotos = Object.freeze({ ready: () => Boolean(config()), gallery, cached, everything, cachedAll, start, send, watch, close,
    ref, dishPhotos, dishPhoto: id => dishPhotos()[id] || null, setDishPhoto, photoUrl, PhotoError,
    remove, restore, forever, edit, uses, design, spotPhoto, setSpot });
})();
