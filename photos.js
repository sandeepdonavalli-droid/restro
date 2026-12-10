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
// RestroPhotos: the calls; QR Studio draws the screens (QS9–QS13, EV5, EV6).
(() => {
  const CLOUD = 'restro.cloud.v1', DISHES = 'restro.menuPhotos.v1';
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
  let galleryList = null, galleryAt = 0, loading = null;
  const clean = p => (isObj(p) && typeof p.id === 'string' && isObj(p.urls) ? p : null);
  async function gallery(force = false) {
    if (!config()) return [];
    if (galleryList && !force && Date.now() - galleryAt < 60000) return galleryList;
    if (!loading) loading = call('GET', '/photos').then(a => { galleryList = (a.photos || []).map(clean).filter(Boolean); galleryAt = Date.now(); emit(); return galleryList; })
      .finally(() => { loading = null; });
    return loading;
  }
  const cached = () => galleryList;

  // ---------- batches: the phone (QR) or this tablet's camera / gallery ----------
  // (who adds them: the person signed in; with no staff accounts, this device)
  async function start(via) {
    const u = me(), d = window.RestroSync?.device;
    const user = u ? { id: u.id, name: u.name, role: u.role } : { id: `device:${deviceId()}`, name: String(d?.name || 'This tablet'), role: 'device' };
    return call('POST', '/photos/batches', { user, via });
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

  // ---------- each dish's photo (shared by every tablet) ----------
  // { ‹dish id›: { id, url (800 px), sq (a square, 400 px), at, by } }
  const ref = p => (p ? { id: p.id, url: p.urls['800']?.webp, sq: p.urls.sq400?.webp || p.urls['400']?.webp, banner: p.urls.banner?.webp || p.urls['1600']?.webp } : null);
  function dishPhotos() {
    const v = load(DISHES, {});
    const out = {};
    if (isObj(v)) for (const [k, p] of Object.entries(v)) if (isObj(p) && photoUrl(p.url)) out[k] = { id: String(p.id || ''), url: p.url, sq: photoUrl(p.sq) || p.url, at: Number(p.at) || 0, by: typeof p.by === 'string' ? p.by : null };
    return out;
  }
  function setDishPhoto(dishId, photo) {
    const all = dishPhotos();
    if (photo) all[dishId] = { ...photo, at: Date.now(), by: me()?.name || null }; else delete all[dishId];
    try { localStorage.setItem(DISHES, JSON.stringify(all)); } catch {}
    window.RestroSync?.wrote(DISHES);
    applyMenu(); emit();
  }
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
  window.addEventListener('storage', e => { if (e.key === DISHES || e.key === CLOUD) { galleryList = null; applyMenu(); emit(); } });

  window.RestroPhotos = Object.freeze({ ready: () => Boolean(config()), gallery, cached, start, send, watch, close,
    ref, dishPhotos, dishPhoto: id => dishPhotos()[id] || null, setDishPhoto, photoUrl, PhotoError });
})();
