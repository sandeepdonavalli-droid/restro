'use strict';
// The phone's page (the tablet's QR, Pack 5 R3 and R10): tick the rights line, pick photos or take one; each is made
// smaller on the phone (about 1 MB) and sent one at a time, and shows its progress until it has been checked. Nothing
// from another site is loaded here.
(() => {
  const main = document.querySelector('main[data-base]');
  if (!main) return;
  const base = main.dataset.base, max = Number(main.dataset.max) || 50;
  const rights = document.getElementById('rights'), list = document.getElementById('list'), total = document.getElementById('total');
  const pickers = [document.getElementById('pick'), document.getElementById('cam')];
  const rows = new Map();    // id → { li, state }
  let sent = 0, queued = 0, busy = false, ended = false;
  const queue = [];

  function allow(on) { pickers.forEach(p => { p.disabled = !on; p.parentElement.classList.toggle('off', !on); }); }
  allow(main.dataset.rights === '1');
  rights.addEventListener('change', async () => {
    if (!rights.checked) { allow(false); return; }
    const res = await fetch(`${base}/rights`, { method: 'POST', credentials: 'same-origin' }).catch(() => null);
    if (res && res.ok) { rights.disabled = true; allow(true); } else { rights.checked = false; end('This link has ended.'); }
  });

  function end(text) {
    ended = true; allow(false);
    main.innerHTML = '';
    const h = document.createElement('h1'); h.textContent = text;
    const p = document.createElement('p'); p.textContent = 'Show a new QR on the tablet: Add photos to your Gallery.';
    main.className = 'end'; main.append(h, p);
  }

  function row(file) {
    const li = document.createElement('li'), img = document.createElement('img'), n = document.createElement('span'), b = document.createElement('b');
    img.alt = ''; n.className = 'n'; n.textContent = file.name || 'Photo'; b.textContent = 'Waiting…';
    try { img.src = URL.createObjectURL(file); img.onload = img.onerror = () => URL.revokeObjectURL(img.src); } catch { /* no preview */ }
    li.append(img, n, b); list.prepend(li);
    return { li, b };
  }
  function show(r, state, reason) {
    r.li.className = state;
    r.b.textContent = state === 'added' ? 'Added' : state === 'failed' ? (reason || "This photo can't be used") : state === 'checking' ? 'Checking…' : state === 'uploading' ? 'Uploading…' : 'Waiting…';
  }
  function count() { total.hidden = false; total.textContent = `${sent} of ${queued} uploaded`; }

  // About 1 MB: the long side 2048 px, JPEG. A photo the phone can't draw (some HEIC) goes as it is.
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

  async function next() {
    if (busy || ended) return;
    const item = queue.shift(); if (!item) return;
    busy = true;
    show(item.r, 'uploading');
    try {
      const body = await shrink(item.file);
      const res = await fetch(`${base}/files`, { method: 'POST', credentials: 'same-origin', body, headers: { 'Content-Type': 'application/octet-stream' } });
      const answer = await res.json().catch(() => ({}));
      if (res.status === 410) { end('This link has ended.'); return; }
      sent++; count();
      if (answer.id) { rows.set(answer.id, item.r); show(item.r, answer.state, answer.reason); } else show(item.r, 'failed', answer.error || "Photo couldn't be read");
    } catch { show(item.r, 'failed', "Photo couldn't be read"); }
    busy = false; next();
  }

  pickers.forEach(p => p.addEventListener('change', () => {
    const files = [...p.files]; p.value = '';
    for (const file of files) {
      if (queued >= max) { total.hidden = false; total.textContent = `${sent} of ${queued} uploaded · An upload takes ${max} photos at most.`; break; }
      queued++; queue.push({ file, r: row(file) });
    }
    count(); next();
  }));

  // Each photo's check, until all are done
  setInterval(async () => {
    if (ended || !rows.size) return;
    const res = await fetch(`${base}/status`, { credentials: 'same-origin' }).catch(() => null);
    if (!res) return;
    if (res.status === 410) { if (!busy && !queue.length) return; end('This link has ended.'); return; }
    const answer = await res.json().catch(() => null);
    for (const f of answer?.files || []) { const r = rows.get(f.id); if (r) show(r, f.state, f.reason); }
  }, 1500);
})();
