'use strict';
// Picking and adding photos: one implementation for QR Studio and the Gallery app (Update Pack 14; before it QR
// Studio's own QS9–QS13: Update Pack 5 G and its photo security rules, Update Pack 6 J, Update Pack 7 B4).
// - GA7 Choose photo for ‹dish› and GA8 Change photo for ‹dish› (QR Studio's QS13): the Gallery's photos, newest first,
//   with the filters All, Recent, Not used, Dishes, Logo & cover, Events (a deleted photo never shows), + Add photos,
//   and "Use for ‹dish›". When the dish has a photo, it is ticked and Remove photo takes it off (the photo goes to Not
//   used, not to Deleted); a photo replaced goes to Not used too. The same for the logo, the cover photo (QS9), an
//   event's cover, an event's dish, and an event dish being written in QR Studio (its draft).
// - GA4 Add photos to your Gallery (QS10): the phone's QR (one-time, 10 minutes, ended when the sheet closes before the
//   phone opens it: R3), and Device camera; in QR Studio also Device gallery, which opens the Gallery app.
// - The photos on their way (QS11, GA13): one batch at a time for the whole app, watched as the server checks each
//   photo; each app is told (restro:photos-arriving) and RestroPhotoPicker.upload() is the batch.
// Everyone picks and adds photos: no new access levels (owner, 9 Dec 2026). The pop-ups are QR Studio's (qr-photos.css),
// drawn in the app that opens them.
// RestroPhotoPicker.attach(host) → picker: { choose(target), add(), kind, body(), close() }
//   host: { render() (draws its pop-up layer again), toast(text), root() (its element), arrived() (photos on their way
//   with no picker to show them in), openGallery() (QR Studio: Device gallery), vegMark, pill() (the cover preview's
//   pill, "Table 7") }
//   target: { kind: 'dish', id } · { kind: 'logo' } · { kind: 'logoBw' } (the black & white logo, Update Pack 16) ·
//   { kind: 'cover' } · { kind: 'event', id } (its cover) ·
//   { kind: 'event-dish', id, dish } · { kind: 'draft', draft, name, price, cat, event: true } (QR Studio's event dish
//   being written: sets draft.photo) · { kind: 'gallery' } (to look at what comes in)
(() => {
  const NS = 'http://www.w3.org/2000/svg', MIN = 6e4, ADDED_NOW = 15 * MIN, RECENT = 7 * 24 * 60 * MIN;
  const PH = () => window.RestroPhotos;
  function el(tag, props = {}, ...children) {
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
  }
  // (QR Studio's own icons, the same drawings)
  const ICONS = {
    plus: '<path d="M12 5v14M5 12h14"/>',
    close: '<path d="M6.2 6.2 17.8 17.8M17.8 6.2 6.2 17.8"/>',
    check: '<path d="m5 12.6 4.6 4.6L19.2 7.6"/>',
    camera: '<path d="M4 8.4a2 2 0 0 1 2-2h2.2l1.5-2.2h4.6l1.5 2.2H18a2 2 0 0 1 2 2V17a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2Z"/><circle cx="12" cy="12.6" r="3.4"/>',
    image: '<rect x="4" y="4.5" width="16" height="15" rx="2.2"/><circle cx="9.2" cy="9.6" r="1.6"/><path d="m4.6 17 4.5-4.5 3.2 3.2 2.3-2.3 5 4.9"/>',
    shield: '<path d="M12 3.4 5.2 6v5.5c0 4.2 2.8 7.5 6.8 8.9 4-1.4 6.8-4.7 6.8-8.9V6Z"/><path d="m9.1 12 2 2 3.8-3.9"/>'
  };
  function icon(name, cls = '') {
    const s = document.createElementNS(NS, 'svg');
    s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('aria-hidden', 'true');
    s.setAttribute('class', `qi qi-line qi-${name} ${cls}`.trim()); s.innerHTML = ICONS[name]; return s;
  }
  const btn = (cls, label, onclick, ic) => el('button', { type: 'button', class: `qrs-btn ${cls}`.trim(), onclick }, ic ? icon(ic, 'qrs-btn-i') : null, el('span', {}, label));
  const vegMark = veg => el('span', { class: `qrs-veg${veg ? '' : ' non'}`, role: 'img', 'aria-label': veg ? 'Veg' : 'Non-veg' });
  const inr = n => `₹${Number(n || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;
  const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
  const ago = t => Date.now() - (Number(t) || 0);
  const url = u => PH()?.photoUrl?.(u) || null;
  const bgOf = u => (url(u) ? `background-image:url("${url(u)}")` : null);
  // (the phone's QR, as QR Studio draws a QR: error correction H, the modules as one path)
  function qrSvg(text) {
    const s = document.createElementNS(NS, 'svg'); s.setAttribute('class', 'qrs-qr qph-qrsvg'); s.setAttribute('aria-hidden', 'true');
    try {
      const q = window.qrcode(0, 'H'); q.addData(text); q.make();
      const n = q.getModuleCount(); let d = '';
      for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (q.isDark(r, c)) d += `M${c} ${r}h1v1h-1z`;
      s.setAttribute('viewBox', `0 0 ${n} ${n}`); s.setAttribute('shape-rendering', 'crispEdges'); s.innerHTML = `<path d="${d}" fill="#111111"/>`;
    } catch {}
    return s;
  }
  // R10: a photo that wasn't used shows one of four plain reasons (the server's words, written as in the designs); the
  // tablet's own "Photos couldn't be reached" stays as it is; anything else is the plainest one
  const REASONS = { 'Not a photo file': 'Not a photo file', 'Too large': 'Too large', "Photo couldn't be read": 'Photo couldn’t be read', "This photo can't be used": 'This photo can’t be used' };
  const reasonText = r => { const k = String(r || '').replace(/’/g, "'"); return REASONS[k] || (k.startsWith('Photos couldn') ? String(r) : 'This photo can’t be used'); };

  // ---------- the batch on its way (one for the whole app) ----------
  // { via: 'phone' | 'device', id, files, counts, state, opened, sent, total, hidden, stop }
  let up = null;
  const hosts = new Set();
  const told = () => { window.dispatchEvent(new CustomEvent('restro:photos-arriving')); for (const h of hosts) h.onUpload(); };
  function startWatch(via, b, total = 0) {
    up?.stop?.();
    up = { via, id: b.id, files: [], counts: { total: 0, checked: 0, added: 0, failed: 0 }, state: 'open', opened: false, sent: 0, total, hidden: false, stop: null };
    const mine = up;
    mine.stop = PH().watch(b.id, batch => {
      if (up !== mine) return;
      Object.assign(mine, { files: batch.files, counts: batch.counts, state: batch.state, opened: batch.opened });
      // (watched until its link has ended and every photo has been checked; this tablet's own: until all were sent)
      if (batch.state !== 'open' && batch.counts.checked === batch.counts.total && (via === 'phone' || mine.sent >= mine.total)) mine.stop?.();
      if (via === 'device' && mine.sent >= mine.total && batch.counts.checked === batch.counts.total && mine.total) { mine.stop?.(); PH().close(b.id); }
      told();
    });
    told();
  }
  // (still coming in: its tiles and the strip show, once the phone has opened its link (this tablet's own: at once); done
  // once every photo it has is checked and nothing more can come)
  const going = () => Boolean(up && !up.hidden && (up.via === 'device' || up.opened || up.files.length));
  const busy = () => Boolean(up && (up.state === 'open' || up.counts.checked < (up.via === 'device' ? Math.max(up.total, up.counts.total) : up.counts.total)));

  function attach(host) {
    let cur = null;                 // { kind: 'photos', target, tab, picked, back, scroll, err } · { kind: 'addphotos', back, phone, err, handed }
    const me = {
      get kind() { return cur?.kind || null; },
      get scroll() { return cur?.kind === 'photos' ? cur.scroll : 0; },
      // (gone with no word to the host: the app closed, or another pop-up took its place; a phone link not opened yet ends)
      reset() { let s = cur; while (s) { sheetClosed(s); s = s.back; } cur = null; },
      choose, add, body, close,
      onUpload() {
        if (cur?.kind === 'addphotos' && up && cur.phone?.id === up.id && (up.opened || up.files.length)) {
          cur.handed = true;
          if (cur.back) cur = cur.back; else { cur = null; host.arrived?.(); }
        }
        if (cur) host.render();
      }
    };
    hosts.add(me);
    function load(force = false) {
      if (!PH()?.ready()) return;
      PH().gallery(force).then(() => { if (cur?.kind === 'photos') host.render(); }).catch(e => { if (cur?.kind === 'photos') { cur.err = e.message; host.render(); } });
    }
    // ---------- GA7 / GA8 ----------
    function choose(target, opts = {}) {
      const now = currentOf(target);
      cur = { kind: 'photos', target, tab: 'all', picked: now?.id || null, back: opts.back || null, scroll: 0, err: null };
      load(); host.render();
    }
    // The photo at the target now (GA8: ticked; Remove photo takes it off)
    function currentOf(t) {
      if (t.kind === 'draft') return t.draft?.photo || null;
      if (t.kind === 'gallery') return null;
      return PH()?.spotPhoto?.(spotOf(t)) || null;
    }
    const spotOf = t => (t.kind === 'event-dish' ? { kind: 'event-dish', id: t.id, dish: t.dish } : t.id != null ? { kind: t.kind, id: t.id } : { kind: t.kind });
    function nameOf(t) {
      if (t.kind === 'draft') return String(t.name || '').trim();
      if (t.kind === 'dish' || t.kind === 'event-dish') { const d = dishOf(t); return d?.name || ''; }
      if (t.kind === 'event') return eventOf(t.id)?.name || 'the event';
      return '';
    }
    const eventOf = id => (window.RestroEvents?.list() || []).find(e => e.id === id) || null;
    function dishOf(t) {
      const id = t.kind === 'event-dish' ? t.dish : t.id;
      for (const c of window.RestroMenu?.categories || []) { const d = (c.items || []).find(i => i.id === id); if (d) return { ...d, catName: c.name }; }
      if (t.kind === 'event-dish') {
        const e = eventOf(t.id), own = (e?.menu?.own || []).find(d => d.id === t.dish);
        if (own) return { ...own, catName: (window.RestroMenu?.categories || []).find(c => c.id === own.cat)?.name || '' };
      }
      return null;
    }
    function body() {
      if (cur?.kind === 'addphotos') return addBody();
      if (cur?.kind === 'photos') return photosBody();
      return null;
    }
    const TABS = [['all', 'All'], ['recent', 'Recent'], ['unused', 'Not used'], ['dishes', 'Dishes'], ['brand', 'Logo & cover'], ['events', 'Events']];
    function photosBody() {
      const p = cur, t = p.target, all = PH()?.cached() || [], signed = Boolean(PH()?.ready());
      const uses = PH()?.uses?.() || new Map(), kinds = id => (uses.get(id) || []).map(u => u.kind);
      const logoId = PH()?.design?.().logo?.id || null, bwId = PH()?.design?.().logoBw?.id || null;
      const now = currentOf(t), name = nameOf(t), change = Boolean(now);
      const title = t.kind === 'logo' ? `${change ? 'Change' : 'Choose'} logo` : t.kind === 'logoBw' ? `${change ? 'Change' : 'Choose'} black & white logo` : t.kind === 'cover' ? `${change ? 'Change' : 'Choose'} cover photo`
        : t.kind === 'event' ? `${change ? 'Change' : 'Choose'} cover for ${name}` : t.kind === 'gallery' ? 'Your Gallery'
          : name ? `${change ? 'Change' : 'Choose'} photo for ${name}` : 'Choose a photo';
      const head = el('div', { class: 'qph-head' }, el('div', { class: 'qph-ht' }, el('h3', {}, title), el('p', {}, `From your Gallery · ${plural(all.length, 'photo')}`)),
        btn('tint qph-add', 'Add photos', () => add({ back: cur }), 'plus'),
        el('button', { type: 'button', class: 'qph-x', 'aria-label': 'Close', onclick: () => close() }, icon('close')));
      let strip = null;
      if (going()) {
        const c = up.counts, total = up.via === 'device' ? Math.max(up.total, c.total) : c.total;
        strip = el('div', { class: 'qph-strip', role: 'status' }, el('b', {}, `Uploading from ${up.via === 'phone' ? 'your phone' : 'this device'} · ${c.checked} of ${total} checked`),
          el('span', { class: 'qph-bar', 'aria-hidden': 'true' }, el('i', { style: `width:${total ? +(c.added / total * 100).toFixed(2) : 0}%` })),
          c.failed ? el('span', { class: 'qph-bad' }, `${c.failed} couldn’t be used`) : el('span', {}));
      }
      const tabs = el('div', { class: 'qph-tabs', role: 'tablist' }, TABS.map(([k, label]) => el('button', { type: 'button', role: 'tab', class: `qph-tab${p.tab === k ? ' on' : ''}`, 'aria-selected': String(p.tab === k),
        onclick: () => { p.tab = k; p.scroll = 0; host.render(); } }, label)));
      const show = all.filter(x => {
        const k = kinds(x.id);
        return p.tab === 'recent' ? ago(x.addedAt) < RECENT : p.tab === 'unused' ? !k.length : p.tab === 'dishes' ? k.includes('dish')
          : p.tab === 'brand' ? k.includes('logo') || k.includes('logoBw') || k.includes('cover') : p.tab === 'events' ? k.includes('event') || k.includes('event-dish') : true;
      });
      // (QS11: the batch's photos first, as they come: added, checking, waiting, or not used)
      const files = up ? up.files : [], mineAdded = new Set(files.filter(f => f.state === 'added').map(f => f.photo));
      const pending = p.tab === 'all' && going() ? files.filter(f => f.state !== 'added') : [];
      const tile = x => {
        const on = p.picked === x.id, fresh = ago(x.addedAt) < ADDED_NOW || mineAdded.has(x.id);
        return el('button', { type: 'button', class: `qph-tile${on ? ' on' : ''}`, style: bgOf(x.urls.sq400?.webp || x.urls['400']?.webp), 'aria-pressed': String(on), 'aria-label': `Photo added ${new Date(x.addedAt).toLocaleDateString('en-IN')}`,
          onclick: () => { if (going() || t.kind === 'gallery') return; p.picked = on ? null : x.id; host.render(); } },
          on ? el('span', { class: 'qph-tick' }, icon('check')) : null,
          x.id === logoId ? el('span', { class: 'qph-tag dark' }, 'Logo') : x.id === bwId ? el('span', { class: 'qph-tag dark' }, 'B&W logo') : fresh ? el('span', { class: 'qph-tag' }, 'Added just now') : null);
      };
      const waitTile = f => el('div', { class: `qph-tile ${f.state}`, role: 'img', 'aria-label': f.state === 'failed' ? reasonText(f.reason) : f.state === 'checking' ? 'Checking' : 'Waiting' },
        f.state === 'failed' ? [el('span', { class: 'qph-bang', 'aria-hidden': 'true' }, '!'), el('b', {}, reasonText(f.reason))]
          : f.state === 'checking' ? [el('i', { class: 'qph-spin', 'aria-hidden': 'true' }), el('b', {}, 'Checking…')] : el('b', {}, 'Waiting…'));
      const fresh = all.filter(x => mineAdded.has(x.id)), rest = show.filter(x => !mineAdded.has(x.id));
      const tiles = p.tab === 'all' && going() ? [...fresh.map(tile), ...pending.map(waitTile), ...rest.map(tile)] : show.map(tile);
      const empty = !signed ? 'Photos come with the restaurant’s cloud connection.'
        : p.err ? p.err : !tiles.length ? (p.tab === 'all' ? 'No photos yet. Add photos from your phone or this device.' : 'None here yet.') : null;
      const grid = el('div', { class: 'qph-scroll', onscroll: e => { p.scroll = e.target.scrollTop; } }, empty ? el('p', { class: 'qph-empty' }, empty) : el('div', { class: 'qph-grid' }, tiles));
      return [head, strip, tabs, grid, foot(p, all.find(x => x.id === p.picked) || null, now, name)];
    }
    function foot(p, picked, now, name) {
      const t = p.target;
      if (going() || t.kind === 'gallery') {
        return el('div', { class: 'qph-foot up' }, el('div', { class: 'qph-ft' }, el('b', {}, 'Photos appear here one by one as each passes the check.'), el('span', {}, 'Keep using the POS; you don’t need to wait.')),
          btn('qph-done', 'Done', () => { if (up) up.hidden = true; if (t.kind === 'gallery') close(); else host.render(); }));
      }
      const use = (label, preview, line, sub) => el('div', { class: 'qph-foot' }, preview, el('div', { class: 'qph-ft' }, el('b', {}, line), el('span', {}, sub)),
        now ? btn('del qph-remove', 'Remove photo', () => remove()) : null, btn('qph-cancel', 'Cancel', () => close()),
        (() => { const b = btn('blue qph-use', label, () => usePhoto(picked)); b.disabled = !picked; return b; })());
      if (t.kind === 'cover' || t.kind === 'event') {
        const banner = picked ? picked.urls.banner?.webp || picked.urls['800']?.webp : now?.url;
        const top = t.kind === 'event' ? name : window.RestroRestaurantName?.value || '';
        return use(t.kind === 'event' ? `Use for ${name}` : 'Use as cover photo', el('div', { class: 'qph-lprev', style: bgOf(banner) }, el('b', {}, top), el('span', {}, host.pill?.() || 'Table 7')),
          now && !picked ? 'Ticked: the photo in use now' : t.kind === 'event' ? 'Event cover' : 'Cover photo preview',
          now && !picked ? 'Pick another to replace it.' : t.kind === 'event' ? 'Shown at the top of this event’s QR menu.' : 'Wide photo, across the top of your Table, Takeaway and Menu QR pages.');
      }
      // (Update Pack 16) the black & white logo, shown on white as it prints
      if (t.kind === 'logoBw') {
        const sq = picked ? picked.urls.sq400?.webp || picked.urls['400']?.webp : now?.sq || now?.url;
        return use('Use as black & white logo', el('div', { class: 'qph-dprev' }, el('span', { class: 'qph-dthumb bw', style: bgOf(sq) }), el('span', { class: 'qph-dt' }, el('span', { class: 'qph-dn' }, el('b', {}, 'B&W logo')), el('span', {}, 'Black on white, for printing'))),
          now ? 'Ticked: the photo in use now' : 'Your black & white logo', now ? 'Pick another to replace it.' : 'Prints on bills and QR cards from the receipt printer.');
      }
      if (t.kind === 'logo') {
        const sq = picked ? picked.urls.sq400?.webp || picked.urls['400']?.webp : now?.sq || now?.url;
        return use('Use as logo', el('div', { class: 'qph-dprev' }, el('span', { class: 'qph-dthumb', style: bgOf(sq) }), el('span', { class: 'qph-dt' }, el('span', { class: 'qph-dn' }, el('b', {}, 'Logo')), el('span', {}, 'Square · at least 512 px'))),
          now ? 'Ticked: the photo in use now' : 'Your logo', now ? 'Pick another to replace it.' : 'Shows on your QR menus, e-receipts and the QR cards you send.');
      }
      const d = t.kind === 'draft' ? { name, price: t.price, catName: t.cat || '', veg: t.veg } : dishOf(t) || {};
      const event = t.kind === 'draft' ? t.event !== false : t.kind === 'event-dish';
      const thumb = picked ? picked.urls.sq400?.webp || picked.urls['400']?.webp : null;
      return use(event ? 'Use for this event' : `Use for ${name}`,
        el('div', { class: 'qph-dprev' }, el('span', { class: 'qph-dthumb', style: bgOf(thumb) }),
          el('span', { class: 'qph-dt' }, el('span', { class: 'qph-dn' }, host.vegMark ? vegMark(d.veg !== false) : null, el('b', {}, name)), el('span', {}, `${inr(d.price)}${d.catName ? ` · ${d.catName}` : ''}`))),
        now ? 'Ticked: the photo in use now' : event ? 'How it shows on the event menu' : 'How it shows on the menu',
        now ? 'Pick another to replace it.' : event ? 'This dish’s photo for this event only.' : 'This dish’s photo, everywhere it appears.');
    }
    function usePhoto(photo) {
      const p = cur, t = p?.target; if (!photo || !t) return;
      const now = currentOf(t);
      if (now?.id === photo.id) { close(); return; }
      if (t.kind === 'draft') { t.draft.photo = PH().ref(photo); close(); return; }
      PH().setSpot(spotOf(t), photo);
      const name = nameOf(t);
      host.toast(t.kind === 'logo' ? 'Logo changed' : t.kind === 'logoBw' ? 'Black & white logo changed' : t.kind === 'cover' ? 'Cover photo changed' : t.kind === 'event' ? `Cover set for ${name}` : `Photo set for ${name || 'the dish'}`);
      close();
    }
    // Remove photo (GA8): off the dish (or the logo, cover, event); the photo goes to Not used, not to Deleted
    function remove() {
      const t = cur?.target; if (!t) return;
      if (t.kind === 'draft') t.draft.photo = null; else PH().setSpot(spotOf(t), null);
      host.toast('Photo removed');
      close();
    }
    // ---------- GA4 / QS10 ----------
    function add(opts = {}) {
      if (!PH()?.ready()) { host.toast('Photos need the restaurant’s cloud connection'); return; }
      cur = { kind: 'addphotos', back: opts.back || null, phone: null, err: null, handed: false };
      host.render();
      const mine = cur;
      PH().start('phone').then(b => {
        if (cur !== mine) { PH().close(b.id); return; }
        mine.phone = b; startWatch('phone', b); host.render();
      }).catch(e => { if (cur === mine) { mine.err = e.message; host.render(); } });
    }
    // (the sheet closed before the phone opened its link: the link ends now, R3.2)
    function sheetClosed(s) { if (s?.kind === 'addphotos' && s.phone && !s.handed) { PH().close(s.phone.id); if (up?.id === s.phone.id) { up.stop?.(); up = null; told(); } } }
    function close() {
      if (!cur) return false;
      const s = cur; sheetClosed(s);
      cur = s.kind === 'addphotos' ? s.back : null;
      host.render(); if (!cur) host.closed?.(); return true;
    }
    // Device camera: this tablet's own camera (the Android app's; our Camera app comes later)
    function pickDevice() {
      if (!PH()?.ready()) { host.toast('Photos need the restaurant’s cloud connection'); return; }
      const input = el('input', { type: 'file', accept: 'image/*', capture: 'environment' });
      input.addEventListener('change', async () => {
        const files = [...(input.files || [])].slice(0, 50); if (!files.length) return;
        const from = cur, back = from?.kind === 'addphotos' ? from.back : from;
        if (from?.kind === 'addphotos') { sheetClosed(from); from.handed = true; }
        try {
          const b = await PH().start('device', 'camera');
          startWatch('device', b, files.length);
          if (back) cur = back; else { cur = null; host.arrived?.(); }
          host.render();
          const mine = up;
          await PH().send(b.id, files, () => { if (up === mine) { mine.sent++; told(); } });
        } catch (e) { host.toast(e.message); }
      });
      input.click();
    }
    function addBody() {
      const s = cur, ph = s.phone, restaurant = window.RestroRestaurantName?.value || '';
      const left = ph ? Math.max(0, Math.ceil((ph.expiresAt - Date.now()) / 1000)) : 0;
      const exp = ph ? `Works once · expires in ${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')} · only for ${restaurant}` : '';
      const qr = ph ? el('div', { class: 'qph-qr' }, qrSvg(ph.link)) : el('div', { class: 'qph-qr wait' }, s.err ? el('p', {}, s.err) : el('i', { class: 'qrs-spin' }));
      const card = (ic, title, sub, fn) => el('button', { type: 'button', class: 'qph-dev', onclick: fn }, el('span', { class: 'qph-devi' }, icon(ic)), el('span', { class: 'qph-devt' }, el('b', {}, title), el('span', {}, sub)));
      return [el('div', { class: 'qph-head' }, el('div', { class: 'qph-ht' }, el('h3', {}, 'Add photos to your Gallery'), el('p', {}, 'Logo, cover photo and dish photos all come from your Gallery')),
          el('button', { type: 'button', class: 'qph-x', 'aria-label': 'Close', onclick: () => close() }, icon('close'))),
        el('div', { class: 'qph-ways' },
          el('section', { class: 'qph-phone' }, qr, el('div', { class: 'qph-pt' }, el('span', { class: 'qph-best' }, 'BEST · MANY AT ONCE'), el('h4', {}, 'From your phone'),
            el('ol', {}, el('li', {}, 'Scan this code with your phone'), el('li', {}, 'Pick photos from your phone, or take them now'), el('li', {}, 'They appear in your Gallery here')),
            el('p', { class: 'qph-exp' }, exp))),
          el('div', { class: 'qph-devs' }, card('camera', 'Device camera', 'Take a photo with this device', () => pickDevice()),
            host.openGallery ? card('image', 'Device gallery', 'Photos already on this device', () => { close(); host.openGallery(); }) : null)),
        el('p', { class: 'qph-own' }, el('b', {}, 'Use photos you took or own.'), ' Photos copied from Google, Zomato or other websites usually belong to someone else. You’re responsible for the photos you upload, so stick to your own.'),
        el('p', { class: 'qph-safe' }, icon('shield'), 'Every photo is checked before it’s added: real photo files only, scanned, rebuilt clean, and checked for inappropriate content.')];
    }
    // (the countdown under the QR, each second, without drawing the sheet again; at 0 the sheet closes)
    setInterval(() => {
      if (cur?.kind !== 'addphotos' || !cur.phone) return;
      const node = host.root?.()?.querySelector('.qph-exp'); if (!node) return;
      const left = Math.max(0, Math.ceil((cur.phone.expiresAt - Date.now()) / 1000));
      node.textContent = `Works once · expires in ${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')} · only for ${window.RestroRestaurantName?.value || ''}`;
      if (!left) { cur = cur.back; host.render(); if (!cur) host.closed?.(); }
    }, 1000);
    return me;
  }

  window.RestroPhotoPicker = Object.freeze({ attach, upload: () => up, going, busy, startWatch, reasonText });
})();
