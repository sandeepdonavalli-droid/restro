'use strict';
// Photos (Update Pack 5, G and 02_PHOTO-UPLOAD-SECURITY-SPEC; Update Pack 6, J; Update Pack 7, B): the Gallery lives on
// the photo server (server/photos), never on the tablet. Every photo reaches it one way only: the owner's phone by the
// QR, or this tablet's camera or gallery; the server checks it and keeps only a new photo rebuilt from its pixels, and the
// tablet only ever shows those (R8.3).
// - Signing in (Settings › Devices › Photos): the server's address and a sign-in code from our team, once on each
//   tablet. The address, the restaurant and this tablet's token stay on this tablet only ('restro.photos.v1').
// - Only the owner or a manager, signed in with their PIN, adds photos (R2); everyone else never sees Add photos.
// - A batch: a phone QR's session (one-time, 10 minutes: R3) or this tablet's camera / gallery; each photo shows its
//   check as it goes (waiting, checking, added, failed with a plain reason: R10).
// - Each dish's photo, picked from the Gallery, is shared by every tablet ('restro.menuPhotos.v1', SYNC.md): its addresses
//   on the photo server. The menu's dishes carry it (RestroMenu …items[].photo), for QR Studio and the customers' menu.
// RestroPhotos: the calls; QR Studio draws the screens (QS9–QS13, EV5, EV6).
(() => {
  const CONFIG = 'restro.photos.v1', DISHES = 'restro.menuPhotos.v1';
  const ADDERS = ['owner', 'manager'];
  const load = (k, d) => { try { const v = JSON.parse(localStorage.getItem(k) || 'null'); return v ?? d; } catch { return d; } };
  const isObj = v => v && typeof v === 'object' && !Array.isArray(v);
  const https = u => (typeof u === 'string' && /^https:\/\/[^\s"'()\\<>]+$/.test(u) ? u : null);
  // (only on a computer for development, when this page itself runs from it: a server on the same computer, by
  // http://127.0.0.1 or localhost; a tablet always uses https)
  const devHost = /^(127\.0\.0\.1|localhost)$/i.test(location.hostname);
  const allowedBase = u => typeof u === 'string' && (/^https:\/\/[a-z0-9.-]+(:\d+)?$/i.test(u) || (devHost && /^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/i.test(u)));
  const photoUrl = u => https(u) || (devHost && typeof u === 'string' && /^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?\/[0-9a-f]{32}-[a-z0-9]+\.(webp|jpg)$/i.test(u) ? u : null);

  function config() {
    const c = load(CONFIG, null);
    return isObj(c) && allowedBase(c.endpoint) && typeof c.restaurantId === 'string' && typeof c.token === 'string' ? c : null;
  }
  const deviceId = () => window.RestroSync?.device?.id || 'tablet';
  const me = () => window.RestroStaff?.current || null;
  const canAdd = () => ADDERS.includes(me()?.role);

  class PhotoError extends Error { constructor(text, status = 0) { super(text); this.status = status; } }
  const WORDS = { 401: 'Sign in to the photo server again (Settings › Devices).', 403: 'Only the owner or a manager can add photos.',
    404: 'Sign in to the photo server again (Settings › Devices).', 409: 'An upload takes 50 photos at most.', 410: 'This upload has ended.',
    413: 'Too large', 423: 'Adding photos is paused for this restaurant. Please contact us.', 429: 'Too many uploads this hour. Try again later.' };

  async function call(method, path, body, raw = false, wait = 30000) {
    const c = config(); if (!c) throw new PhotoError('Set up the photo server first: Settings › Devices › Photos.');
    const stop = new AbortController(), timer = setTimeout(() => stop.abort(), wait);
    try {
      const headers = { Authorization: `Bearer ${c.token}`, 'X-Restro-Device': deviceId(), 'X-Restro-Protocol': '1' };
      if (body !== undefined) headers['Content-Type'] = raw ? 'application/octet-stream' : 'application/json';
      const res = await fetch(`${c.endpoint}/v1/restaurants/${encodeURIComponent(c.restaurantId)}${path}`,
        { method, headers, body: body === undefined ? undefined : raw ? body : JSON.stringify(body), signal: stop.signal, credentials: 'omit' });
      const answer = await res.json().catch(() => ({}));
      if (!res.ok) throw new PhotoError(WORDS[res.status] || answer.error || 'The photo server couldn’t be reached.', res.status);
      return answer;
    } catch (e) {
      if (e instanceof PhotoError) throw e;
      throw new PhotoError('The photo server couldn’t be reached. Check the internet.');
    } finally { clearTimeout(timer); }
  }

  // ---------- signing in (Settings › Devices › Photos) ----------
  async function signIn(endpoint, code) {
    endpoint = String(endpoint || '').trim().replace(/\/+$/, '');
    code = String(code || '').trim().toUpperCase().replace(/\s+/g, '');
    if (!allowedBase(endpoint)) return { error: 'Enter the server’s address, starting https://' };
    if (!/^[A-Z0-9]{5}-?[A-Z0-9]{5}$/.test(code)) return { error: 'Enter the 10 letters and numbers of the sign-in code.' };
    if (code.length === 10) code = `${code.slice(0, 5)}-${code.slice(5)}`;
    try {
      const res = await fetch(`${endpoint}/v1/sign-in`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, credentials: 'omit',
        body: JSON.stringify({ code, device: deviceId() }) });
      const answer = await res.json().catch(() => ({}));
      if (!res.ok || typeof answer.restaurantId !== 'string' || typeof answer.token !== 'string') return { error: answer.error || 'That code doesn’t work.' };
      try { localStorage.setItem(CONFIG, JSON.stringify({ endpoint, restaurantId: answer.restaurantId, token: answer.token })); } catch {}
      galleryList = null; emit();
      return { ok: true };
    } catch { return { error: 'The photo server couldn’t be reached. Check the address and the internet.' }; }
  }
  function signOut() { try { localStorage.removeItem(CONFIG); } catch {} galleryList = null; emit(); }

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
  async function start(via) {
    if (!canAdd()) throw new PhotoError(WORDS[403], 403);
    const u = me();
    return call('POST', '/photos/batches', { user: { id: u.id, name: u.name, role: u.role }, via });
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
  window.addEventListener('storage', e => { if (e.key === DISHES || e.key === CONFIG) { applyMenu(); emit(); } });

  // ---------- Settings › Devices › Photos ----------
  function bindSettings() {
    const $ = s => document.querySelector(s), form = $('#photos-sign-in');
    if (!form) return;
    const paint = () => {
      const c = config();
      $('#photos-status').textContent = c ? `Signed in · ${c.endpoint.replace(/^https?:\/\//, '')}` : 'Not set up yet';
      form.hidden = Boolean(c); $('#photos-out-row').hidden = !c;
    };
    form.addEventListener('submit', async e => {
      e.preventDefault();
      const note = $('#photos-note'), go = form.querySelector('button[type="submit"]');
      go.disabled = true; note.textContent = 'Signing in…';
      const r = await signIn($('#photos-server').value, $('#photos-code').value);
      go.disabled = false; note.textContent = r.ok ? 'Signed in. Add photos in QR Studio › Menu design.' : r.error;
      if (r.ok) $('#photos-code').value = '';
      paint();
    });
    $('#photos-out-row')?.addEventListener('click', () => { signOut(); $('#photos-note').textContent = ''; paint(); });
    window.addEventListener('restro:photos-changed', paint);
    paint();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', bindSettings); else bindSettings();

  window.RestroPhotos = Object.freeze({ ready: () => Boolean(config()), canAdd, signIn, signOut, gallery, cached, start, send, watch, close,
    ref, dishPhotos, dishPhoto: id => dishPhotos()[id] || null, setDishPhoto, photoUrl, PhotoError });
})();
