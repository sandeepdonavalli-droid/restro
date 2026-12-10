'use strict';
// The Theros startup screen (Update Pack 14, 03_THEROS-STARTUP-AND-RECEIPT.md; the Theros package's 04-Startup-screen:
// SPEC-boot-screen.txt, and reference-code/boot-light.html and boot-dark.html, whose animation this follows exactly).
//
// - Every time the app starts (switching on, a restart, after a power cut, after an update), over everything, for at
//   least 7 s, so the whole logo intro plays. The home screen opens at whichever comes later: 7 s, or the moment loading
//   has really finished. Then the logo fades out (0.35 s) and the restaurant's own home screen fades in (0.55 s), as it
//   is: startup never changes anything there.
// - The bar = the lower of the real loading and a time guide that reaches 100% at exactly 7 s (the reference's own
//   steps), moving smoothly; it never sits full while still waiting and never moves back. No text, no spinner: only the
//   bar. The real loading, from the page's own steps (none waits for the internet):
//     Starting Theros                    0 → 15   the page is read
//     Opening the local database        15 → 45   this tablet's own data (sync.js, prefs.js)
//     Loading menu and settings         45 → 70   menu-data.js, app.js (the restaurant), events.js
//     Restoring open orders and tables  70 → 88   counter.js, floor-data.js, bookings-data.js, orders.js
//     Checking printers and devices     88 → 100  a quick look (RESTRODevice.printer.list, 1.2 s at most), never waits
//   Once the page has loaded (DOMContentLoaded) every step but the last is done, even if a script failed: startup never
//   gets stuck (and after 30 s it opens whatever happens; startup.css hides it after 45 s even if this script stopped).
//   Nothing about a problem shows here: what the quick look found is kept for the home screen's notifications
//   (RestroStartup.devices and restro:startup-devices; their design comes with Home badges / notifications).
// - Cloud sync starts after the home screen opens (RestroStartup.started and restro:started; sync.js).
// - Sound (Settings › Sound › Startup sound, on by default; none when muted): the fire as it starts (its clip begins at
//   0.35 s), the santoor at the moment loading reaches 100%.
// - Light theme: warm white, Hearth Brown, Pot Orange; Midnight: Night, Cream, Sun Yellow; so the home screen never
//   flashes between dark and light.
// - The intro runs as Web Animations sampled from the reference's own timeline, so it stays smooth while the app loads
//   underneath (they run off the page's main thread).
// - Automated tests (navigator.webdriver) start straight on the home screen, unless they set localStorage
//   'restro.startup.test' to 'show'.
(() => {
  const root = document.documentElement;
  const W = 1920, H = 1080, MIN = 7, CAP = 30, FPS = 60;
  const dark = root.dataset.appTheme ? root.dataset.appTheme === 'midnight' : (() => { try { return localStorage.getItem('restro.theme.v1') === 'aurora'; } catch { return false; } })();
  const INK = dark ? '#FFF1D6' : '#3B1D0E', HI = dark ? '#F5B301' : '#D9480F';
  const skip = (() => { try { return Boolean(navigator.webdriver) && localStorage.getItem('restro.startup.test') !== 'show'; } catch { return Boolean(navigator.webdriver); } })();

  let state = 'starting', devices = null, opened;
  const started = new Promise(ok => { opened = ok; });
  const open = () => { state = 'open'; opened(); window.dispatchEvent(new CustomEvent('restro:started')); };

  // ---------- the real loading ----------
  let loaded = false, looked = false;
  const STEPS = [
    [15, () => document.readyState !== 'loading'],
    [45, () => window.RestroSync && window.RestroPrefs],
    [70, () => window.RestroMenu && window.RestroProfile && window.RestroEvents],
    [88, () => window.RestroCounter && window.RestroFloorPlan && window.RestroBookings && window.RestroOrders]
  ];
  function real() {
    if (looked) return 100;
    if (loaded) return 88;
    let p = 0;
    for (const [v, done] of STEPS) { if (done()) p = v; else break; }
    return p;
  }
  // Checking printers and devices: only a quick look. A printer that doesn't answer is not connected; no answer at all
  // is kept as "printers" not answering. Loading carries on either way.
  async function lookAtDevices() {
    const found = { at: Date.now(), printers: null, notConnected: [], noAnswer: [] };
    const host = window.RESTRODevice;
    if (typeof host?.printer?.list !== 'function') return found;   // (a web browser: no printers to look at)
    try {
      const list = await Promise.race([Promise.resolve().then(() => host.printer.list()), new Promise(ok => setTimeout(ok, 1200))]);
      if (!Array.isArray(list)) found.noAnswer.push('printers');
      else {
        found.printers = list.filter(p => p && typeof p === 'object').map(p => ({ id: String(p.id ?? ''), name: String(p.name ?? ''), connection: p.connection ?? null, connected: typeof p.connected === 'boolean' ? p.connected : null }));
        found.notConnected = found.printers.filter(p => p.connected === false);
      }
    } catch { found.noAnswer.push('printers'); }
    return found;
  }
  document.addEventListener('DOMContentLoaded', () => {
    loaded = true;
    lookAtDevices().catch(() => null).then(found => {
      devices = found; looked = true;
      window.dispatchEvent(new CustomEvent('restro:startup-devices', { detail: found }));
    });
  });

  window.RestroStartup = Object.freeze({
    started,                                  // resolves once the home screen has opened
    get state() { return state; },            // 'starting' · 'opening' (the logo fading out) · 'open'
    get devices() { return devices; },        // what the quick look found, or null before it's done
    seek: (t, bar) => (skip ? Promise.resolve(false) : seek(t, bar))   // (tests and design checks only: hold the screen at t s, the bar at bar %)
  });

  if (skip) {
    document.addEventListener('DOMContentLoaded', open);
    return;
  }

  // ---------- the screen ----------
  const boot = document.createElement('div');
  boot.id = 'theros-startup';
  boot.className = dark ? 'dark' : 'light';
  boot.setAttribute('aria-hidden', 'true');
  boot.style.cssText = `position:fixed;inset:0;z-index:2147483600;overflow:hidden;margin:0;border:0;padding:0;width:auto;height:auto;max-width:none;max-height:none;background:${dark ? '#1A120D' : '#FAF8F4'}`;
  boot.innerHTML = '<div class="ts-stage"><div class="ts-glow"></div><div class="ts-lock"><div class="ts-word"><span>T</span><span>H</span>'
    + '<span>E</span><span>R</span><img class="ts-pot" src="assets/theros/theros-o-handi.webp" alt="" draggable="false"><span>S</span></div>'
    + '<div class="ts-tag"><b>THE</b> complete <b>R</b>estaurant <b>O</b>perating <b>S</b>ystem</div></div>'
    + '<div class="ts-bar"><div class="ts-fill"></div></div></div><div class="ts-fade" style="position:absolute;inset:0;background:#000"></div>';
  (document.body || root).appendChild(boot);
  // Over everything, the lock screen too: a pop-up in the top layer, raised again whenever a window opens under it while
  // it shows (with staff accounts the PIN lock opens as the app loads: it is what fades in at the end)
  const layer = typeof boot.showPopover === 'function';
  const raise = () => { try { if (boot.matches(':popover-open')) boot.hidePopover(); boot.showPopover(); } catch {} };
  if (layer) { boot.setAttribute('popover', 'manual'); raise(); }
  const windows = new MutationObserver(list => { if (layer && list.some(m => m.target.localName === 'dialog' && m.target.open)) raise(); });
  windows.observe(root, { subtree: true, attributes: true, attributeFilter: ['open'] });
  const $ = s => boot.querySelector(s);
  const stage = $('.ts-stage'), glow = $('.ts-glow'), lock = $('.ts-lock'), word = $('.ts-word'), pot = $('.ts-pot'), tag = $('.ts-tag');
  const bar = $('.ts-bar'), fill = $('.ts-fill'), fade = $('.ts-fade');
  const letters = [...word.querySelectorAll('span')], marks = [...tag.querySelectorAll('b')];
  // Nothing under it can be used while it shows: taps, and keys (a window open under it, the lock's PIN pad, takes no
  // taps either: startup.css)
  for (const e of ['pointerdown', 'pointerup', 'click', 'contextmenu', 'wheel', 'touchstart']) boot.addEventListener(e, ev => { ev.preventDefault(); ev.stopPropagation(); }, { passive: false });
  const keys = ev => { ev.preventDefault(); ev.stopImmediatePropagation(); };
  for (const e of ['keydown', 'keypress', 'keyup']) addEventListener(e, keys, true);
  root.classList.add('theros-starting');

  function fit() {
    const w = boot.clientWidth || innerWidth, h = boot.clientHeight || innerHeight, k = Math.min(w / W, h / H);
    stage.style.transform = `translate(${(w - W * k) / 2}px,${(h - H * k) / 2}px) scale(${k})`;
  }
  fit();
  addEventListener('resize', fit);

  // ---------- sound ----------
  const soundOn = (() => { try { return localStorage.getItem('restro.sound.startup.v1') !== 'false' && localStorage.getItem('restro.sound.volume.v1') !== '0'; } catch { return true; } })();
  const ext = (() => { try { return new Audio().canPlayType('audio/ogg; codecs="vorbis"') ? 'ogg' : 'mp3'; } catch { return 'mp3'; } })();
  const clip = name => { try { const a = new Audio(); a.preload = 'auto'; a.src = `assets/theros/startup-${name}.${ext}`; return a; } catch { return null; } };
  const fire = soundOn ? clip('fire') : null, ready = soundOn ? clip('ready') : null;
  const play = a => { try { a?.play()?.catch(() => {}); } catch {} };   // (a browser may refuse sound before a tap)

  // ---------- the reference's timeline (boot-light.html's render(t)) ----------
  const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
  const seg = (t, a, b) => clamp((t - a) / (b - a));
  const easeOut = x => 1 - Math.pow(1 - x, 3);
  const easeInOut = x => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);
  const easeBack = x => { const c1 = 1.5, c3 = c1 + 1; return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2); };
  const mix = (a, b, p) => a + (b - a) * p;
  const hex = h => [1, 3, 5].map(i => parseInt(h.substr(i, 2), 16));
  const lerpHex = (a, b, p) => `rgb(${hex(a).map((v, i) => Math.round(mix(v, hex(b)[i], p))).join(',')})`;
  const n3 = x => Math.round(x * 1000) / 1000;
  // Steps 1–4 (and the bar fading in), as each part's style at time t; the glow without its breathing (added below)
  function intro(t, g) {
    const out = {};
    out.fade = { opacity: n3(1 - easeOut(seg(t, 0, 0.6))) };
    const a = easeBack(seg(t, 0.35, 1.35)), ao = seg(t, 0.35, 0.95), m = easeInOut(seg(t, 1.55, 2.35));
    const tx = mix(g.dx, 0, m), ty = mix(g.dy + 40 * (1 - a), 0, m), sc = mix(mix(0.72, 1.18, a), 1, m);
    out.pot = { opacity: n3(ao), transform: `translate(${n3(tx)}px,${n3(ty)}px) scale(${n3(sc)})` };
    const gp = easeOut(seg(t, 0.2, 1.3));
    const gx = mix(g.px + tx, g.wx, m), gy = mix(g.py + ty, g.wy + 20, m);
    out.glow = { opacity: n3(gp * mix(1, 0.75, m)), transform: `translate(${n3(gx)}px,${n3(gy)}px) translate(-50%,-50%) scale(${n3(mix(0.6, 1, gp))})` };
    [3, 2, 1, 0].forEach((i, k) => { const p = easeOut(seg(t, 2.1 + k * 0.09, 2.6 + k * 0.09)); out[`l${i}`] = { opacity: n3(p), transform: `translateX(${n3(-40 * (1 - p))}px)` }; });
    const ps = easeOut(seg(t, 2.1, 2.6));
    out.l4 = { opacity: n3(ps), transform: `translateX(${n3(40 * (1 - ps))}px)` };
    const tp = easeOut(seg(t, 2.75, 3.3));
    out.tag = { opacity: n3(tp), transform: `translateY(${n3(16 * (1 - tp))}px)` };
    for (let k = 0; k < 4; k++) {
      const p = seg(t, 3.15 + k * 0.16, 3.7 + k * 0.16);
      let s = 1, ly = 0;   // the pop: grow to 1.5x and lift 9 px, then settle back with a small overshoot
      if (p > 0 && p < 1) {
        if (p < 0.4) { const u = easeOut(p / 0.4); s = mix(1, 1.5, u); ly = mix(0, -9, u); } else { const u = (p - 0.4) / 0.6; s = mix(1.5, 1, easeBack(u)); ly = mix(-9, 0, easeOut(u)); }
      }
      out[`h${k}`] = { color: lerpHex(INK, HI, clamp(p * 2.5)), transform: `translateY(${n3(ly)}px) scale(${n3(s)})` };
    }
    out.bar = { opacity: n3(easeOut(seg(t, 3.5, 3.9))) };
    return out;
  }
  // The bar's time guide: the reference's steps, 100% at exactly 7 s
  const GUIDE = [[3.7, 4.4, 15], [4.4, 5.3, 45], [5.3, 6.0, 70], [6.0, 6.6, 88], [6.6, 7.0, 100]];
  function guide(t) {
    let p = 0;
    for (const [a, b, end] of GUIDE) { if (t < a) break; p = mix(p, end, easeInOut(seg(t, a, b))); }
    return p;
  }

  // Each part's track, sampled 60 times a second and kept only while it moves (Web Animations, filled both ways)
  function tracks(g) {
    const last = 4.4, n = Math.round(last * FPS), frames = [];
    for (let i = 0; i <= n; i++) frames.push(intro(i / FPS, g));
    const out = {};
    for (const key of Object.keys(frames[0])) {
      const same = (x, y) => JSON.stringify(x[key]) === JSON.stringify(y[key]);
      let a = 0, b = n;
      while (a < n && same(frames[a + 1], frames[0])) a++;
      while (b > a && same(frames[b - 1], frames[n])) b--;
      if (b <= a) { out[key] = { frames: [frames[0][key], frames[0][key]], delay: 0, duration: 1 / FPS }; continue; }
      const list = frames.slice(a, b + 1).map((f, i, all) => ({ ...f[key], offset: i / (all.length - 1) }));
      out[key] = { frames: list, delay: a / FPS, duration: (b - a) / FPS };
    }
    return out;
  }
  const ramp = (fn, steps = 30) => Array.from({ length: steps + 1 }, (_, i) => ({ offset: i / steps, ...fn(easeInOut(i / steps)) }));

  // ---------- running it ----------
  let T0 = null, anims = [], held = false, shown = 0, realShown = 0, lastNow = null, handing = false, frame = 0, geo = null;
  const setUp = new Promise(ok => {
    const fonts = document.fonts ? Promise.all([document.fonts.load('700 190px "Theros Fredoka"', 'THEROS'), document.fonts.load('600 32px "Theros Fredoka"', 'complete')]) : Promise.resolve();
    const image = pot.decode ? pot.decode() : new Promise(done => { pot.onload = pot.onerror = done; });
    Promise.race([Promise.allSettled([fonts, image]), new Promise(done => setTimeout(done, 1500))]).then(ok);
  }).then(begin).catch(() => {
    // (a browser that can't run the animation: the same screen, still, until the page has loaded and 7 s have passed)
    const since = performance.now();
    const wait = () => setTimeout(() => (loaded || performance.now() - since > CAP * 1000 ? end() : wait()), Math.max(250, MIN * 1000 - (performance.now() - since)));
    fade.style.opacity = '0'; [pot, tag, ...letters].forEach(e => { e.style.opacity = '1'; });
    wait();
  });

  function begin() {
    fit();
    const s = stage.getBoundingClientRect(), k = s.width / W || 1;
    const at = el => { const r = el.getBoundingClientRect(); return { x: (r.left - s.left) / k, y: (r.top - s.top) / k, w: r.width / k, h: r.height / k }; };
    const p = at(pot), w = at(word), tg = at(tag);
    geo = { wx: w.x + w.w / 2, wy: w.y + w.h / 2, px: p.x + p.w / 2, py: p.y + p.h / 2, dx: 960 - (p.x + p.w / 2), dy: 503 - (p.y + p.h / 2) };
    bar.style.top = `${tg.y + tg.h + 70}px`;
    const parts = { fade, pot, glow, tag, bar, l0: letters[0], l1: letters[1], l2: letters[2], l3: letters[3], l4: letters[4], h0: marks[0], h1: marks[1], h2: marks[2], h3: marks[3] };
    const tr = tracks(geo);
    for (const [key, el] of Object.entries(parts)) anims.push(el.animate(tr[key].frames, { duration: tr[key].duration * 1000, delay: tr[key].delay * 1000, fill: 'both', easing: 'linear' }));
    // the glow keeps breathing from 2.4 s, where it has settled over the word
    const P = (2 * Math.PI) / 2.6, gx = geo.wx, gy = geo.wy + 20;
    const breathe = Array.from({ length: 61 }, (_, i) => ({ offset: i / 60, transform: `translate(${n3(gx)}px,${n3(gy)}px) translate(-50%,-50%) scale(${n3(1 + 0.04 * Math.sin((i / 60) * P * 2.6))})` }));
    anims.push(glow.animate(breathe, { duration: P * 1000, delay: 2400, iterations: Infinity, easing: 'linear' }));
    // t = 0 is the first frame once everything is set up (till then the screen is black): all parts start together, with
    // the fire (from the moment this runs, even if the frame began a while ago while the app was busy)
    return new Promise(ok => requestAnimationFrame(now => {
      T0 = Math.max(now, performance.now());
      play(fire);
      for (const a of anims) a.startTime = T0;
      tick(now);
      ok();
    }));
  }

  function tick(now) {
    if (held || handing) return;
    const t = (now - T0) / 1000, dt = lastNow == null ? 0 : Math.max(0, (now - lastNow) / 1000);
    lastNow = now;
    // the real loading, moving smoothly towards each step's target
    const target = t >= CAP ? 100 : real(), d = target - realShown;
    realShown = Math.abs(d) < 0.05 ? target : realShown + Math.sign(d) * Math.min(Math.abs(d), Math.max((Math.abs(d) * dt) / 0.25, 40 * dt));
    let g = guide(t);
    if (t >= CAP) g = 100;
    shown = Math.max(shown, Math.min(realShown, g));
    if (shown > 99.95 && target === 100 && t >= MIN) shown = 100;
    fill.style.width = `${shown}%`;
    if (shown === 100) { handOver(Math.max(now, performance.now())); return; }
    frame = requestAnimationFrame(tick);
  }

  // At 100% (7 s at the earliest): the santoor; the logo fades out (0.35 s) and the home screen fades in (0.55 s)
  function handOver(now) {
    handing = true; state = 'opening';
    play(ready);
    const go = (el, frames, delay, duration) => { const a = el.animate(frames, { duration, fill: 'both', easing: 'linear' }); a.startTime = now + delay; anims.push(a); return a; };
    const out = ramp(p => ({ opacity: n3(1 - p) }));
    go(lock, out, 50, 350);
    go(bar, out, 50, 350);
    go(glow, ramp(p => ({ opacity: n3(0.75 * (1 - p)) })), 50, 350);
    go(lock, ramp(p => ({ transform: `translate(-50%,-56%) scale(${n3(1 + 0.05 * p)})` })), 200, 550);
    // the home screen comes in as the reference's does, from 1.03x; and the lock screen, when it's what opens
    [document.querySelector('.app-shell'), ...document.querySelectorAll('dialog[open]')].filter(el => el && getComputedStyle(el).transform === 'none')
      .forEach(el => go(el, ramp(p => ({ transform: `scale(${n3(1.03 - 0.03 * p)})` })), 200, 550));
    go(boot, out, 200, 550).finished.catch(() => null).then(end);
  }
  function end() {
    windows.disconnect();
    for (const e of ['keydown', 'keypress', 'keyup']) removeEventListener(e, keys, true);
    root.classList.remove('theros-starting');
    for (const a of anims) { try { a.cancel(); } catch {} }
    boot.remove(); removeEventListener('resize', fit);
    open();
  }

  // Tests and design checks only: hold the screen at t seconds (the intro as it is then), with the bar at bar %
  async function seek(t, p = null) {
    await setUp;
    if (handing || T0 == null) return false;
    held = true; cancelAnimationFrame(frame);
    for (const a of anims) { a.pause(); a.currentTime = t * 1000; }
    fill.style.width = `${p == null ? Math.min(guide(t), 100) : p}%`;
    return true;
  }
})();
