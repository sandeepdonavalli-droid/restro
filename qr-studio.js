'use strict';
// QR Studio (Update Pack 5: E, G, I1, I3, I4, J; the Light screens QS1–QS6 and QS16–QS53; Update Pack 7, B: Menu
// design, QS7 and QS8).
// One Takeaway QR, one Menu QR and one Table QR for each table of the floor plan. Customers scan the Menu QR to see the
// menu, and a Table or Takeaway QR to order and pay; the KOT prints (Dine-in / Takeaway) once payment is confirmed.
//
// - The QRs: restro.qr.v1, the restaurant's (synced, the collection 'qr'): a list of
//     { id, kind: 'table' | 'takeaway' | 'menu', table (a table QR's table: its permanent id, so renaming or renumbering
//       a table never breaks a printed QR), code (6 characters), path ('<restaurant>/<T7 | TK | MN>-<code>'), name (the
//       table's name as on the printed card), createdAt, createdBy, replacedAt, replacedBy, printedAt, printedBy (black
//       and white, on the receipt printer), sentAt, sentBy (the colour PDF), quietOk (the quiet-QR warning hidden until
//       then), prev ({ code, path, name }: the printed QR a Replace QR from the Floor's Edit layout put aside, Update Pack
//       9, B7, EL13: it keeps working until the new one is printed or sent) }. The ...By fields hold the staff's names,
//       and the screens show them in full (owner, 14 Nov 2026). A table deleted in Edit layout has its QR switched off
//       (its record removed).
//   Its link is https://<our website>/<path>. The domain is still to be decided (J); until then the links go to RESTRO's
//   GitHub Pages site (owner, 14 Nov 2026), whose 404.html shows the customer the menu in the restaurant's menu design
//   and its pages (customer-data.js, customer-pages.js; ANDROID-BRIDGE.md, "Our website for now").
//   Replace gives the QR a new code (the old one stops working); Delete removes it. The cloud keeps which codes work.
// - QR ordering: restro.qrOrdering.v1, the restaurant's (synced): { off: { until (ms; null: until turned on), choice,
//   by, at } | null, late: { by, at } | null }. It follows the business hours and the last order time by itself (I3), and
//   pauses by itself while no path reaches a kitchen printer (I1).
// - Event QRs (Update Pack 6, D–E): restro.events.v1, the restaurant's (synced, the collection 'events'): a list of
//     { id, name, start, end (ms), daily (true: "Open only these hours each day", the start's time to the end's time on
//       each day), qrs: 'whole' (one QR for the whole event: code, path '<restaurant>/EV-<code>', mode 'both' (Dine-in +
//       Takeaway) | 'takeaway' | 'menu') | 'tables' (one QR per event table: tablesFrom 'event' (Temporary numbers,
//       for events outside the restaurant) | 'floor' (From Floor, Update Pack 9, D1), tables [{ id, name (its number,
//       or the Floor table's name), floor (a Floor table's id), own (true: a Floor table with its own Table QR, which
//       shows the event menu in the event's window: no code), code, path '<restaurant>/E<name>-<code>', replacedAt,
//       replacedBy, printedAt, printedBy, sentAt, sentBy }]), menu { items
//       (dishes from the menu: [{ id, price, printers }], price and printers only when changed for the event), own
//       (event-only dishes) }, soldOut { ‹dish id›: { at, by } } (Update Pack 7, EV12: the dishes turned off for
//       this event only), endedAt, endedBy (End now), hadOrders (set once it has an
//       order, never cleared: Delete stays off), createdAt, createdBy, replacedAt, replacedBy (the whole event's QR
//       replaced), printedAt, printedBy, sentAt, sentBy }.
//   An event works only from its start to its end, even outside business hours, and stops by itself; then it shows under
//   History (owner, 16 Nov 2026). Like a table QR, each event table's QR and the whole event's QR can be reprinted, sent
//   or replaced (a new code: the old one stops working), and an event table's QR deleted (that table leaves the event).
//   Event tables from the Floor (Update Pack 9, D): picked on the Floor (RestroFloor.pickEventTables; a table with a
//   booking in the event's time asks first: Don't use this table · Cancel the booking · Move the booking, the
//   cancelling done at Create event). From 1 hour before each session until it ends (events.js: the event's window)
//   their own Table QRs show the event menu and new orders on them are Event orders (counter.js); the event QRs of the
//   tables with none say when the event opens, and "This event has ended" after, where the bill can still be paid
//   (customer-pages.js). A table deleted in Edit layout leaves its events (asked first: floor-edit.js).
// - Menu design (Update Pack 7, B): restro.menuDesign.v1, the restaurant's (synced): { template (the id of one of the 7
//   templates, customer-menu.js; null until the restaurant picks one: B3, there is no default), accent ('#RRGGBB' for
//   the buttons, tabs and cart bar, or null: the template's own), logo ({ id, url }: the logo photo, picked from the
//   Gallery; null until there is one), at, by }. The customers' menu shows the template; QRs never change with it.
// - Menu by area (Update Pack 9, C): restro.menuByArea.v1, the restaurant's (synced): { off: { ‹area id›: [category
//   ids] }, at, by }: the menu categories the guests scanning a table QR in that area don't see (every one on until
//   switched off). Only the guests' QR menu on Table QRs; the Counter always shows the whole menu.
// - Scans come from the cloud (RestroQrStudio.scanned, ANDROID-BRIDGE.md); each device keeps them: restro.qrScans.v1.
// - The path for QR orders (internet → printer device → kitchen printer) comes from the Android app:
//   RestroQrStudio.path(status) or a restro:qr-path event (ANDROID-BRIDGE.md). Each live event that takes orders has
//   its own path in it (events: the internet at the event → its printer devices → its printers): one failing pauses
//   only that event (EV9), and the restaurant's never pauses an event, or the other way round (Update Pack 6, H).
// Nothing here is part of the code or the website's data: it stays on the devices until the cloud exists.
(() => {
  const dialog = document.querySelector('#qr-studio-dialog');
  if (!dialog) return;
  const KEY = 'restro.qr.v1', ORDERING_KEY = 'restro.qrOrdering.v1', SCANS_KEY = 'restro.qrScans.v1', EVENTS_KEY = 'restro.events.v1', DESIGN_KEY = 'restro.menuDesign.v1';
  const AREA_MENU_KEY = 'restro.menuByArea.v1';
  // (our website until the domain is decided: the GitHub Pages site, 404.html)
  const HOST = 'sandeepdonavalli-droid.github.io/restro';
  const CODE_CHARS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; // (no 0 / O, 1 / I / L: easy to type from the card)
  const MIN = 60000, DAY = 864e5;
  // (J: fixed defaults, no settings) a quiet QR: no scan in 3 open days; "Card is fine" hides it for 7 days. A test scan
  // waits 1 minute. (I1) QR ordering turns back on once the path has worked for about 10 s.
  const QUIET_DAYS = 3, QUIET_HIDE = 7 * DAY, TEST_WAIT = 60000, RESUME_AFTER = 10000;
  const CUSTOMER_PAUSED = 'QR ordering is paused. Please reach out to staff.';
  const KINDS = {
    table: { prefix: 'T', accent: '#9A6B1F', heading: 'Scan · Order · Pay', lines: ['Scan, pick your dishes and pay.', 'Your food comes to your table.'],
      note: 'Need a waiter or the bill? Tap the bell on the menu', icon: 'fork' },
    takeaway: { prefix: 'TK', accent: '#2E7D4F', heading: 'Scan · Order · Pay', title: 'Takeaway', lines: ['Scan, pick your dishes and pay.', 'Collect your order at the counter.'], icon: 'bag' },
    menu: { prefix: 'MN', accent: '#8E1E3C', heading: 'Scan to see our menu', title: 'Menu', lines: ['See all our dishes and prices.', 'Always up to date.'], icon: 'menu' },
    // (Update Pack 6: an event's QR, teal; its heading and line go by what customers can do with it, MODES)
    event: { prefix: 'EV', accent: '#0F766E', icon: 'event' }
  };
  // (Update Pack 6, E2) What customers can do with one QR for the whole event, and its card's two lines (Update Pack 7,
  // K4: collected at the counter, no "we call your name" anywhere)
  const MODES = {
    both: { label: 'Dine-in + Takeaway', heading: 'Scan · Order · Pay', line: 'Eat here or take it away. Collect at the counter when it’s ready.' },
    takeaway: { label: 'Takeaway only', heading: 'Scan · Order · Pay', line: 'Order, pay and collect at the counter when it’s ready.' },
    menu: { label: 'Menu only', heading: 'Scan to see the menu', line: 'See our dishes and prices. Order with our staff.' }
  };

  // ---------- small helpers ----------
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
  const NS = 'http://www.w3.org/2000/svg';
  // Icons on a 24 grid: s = drawn with lines, f = filled; m = Material Symbols (Apache 2.0) on their 960 grid, with an
  // optional outline to match the designs' weight. send: Material Icons (Apache 2.0), as the designs.
  const ICONS = {
    home: ['s', '<path d="M4.5 11.2 L12 4.6 L19.5 11.2 V18.4 a1.6 1.6 0 0 1 -1.6 1.6 H14.6 V15.4 a2.6 2.6 0 0 0 -5.2 0 V20 H6.1 a1.6 1.6 0 0 1 -1.6 -1.6 Z"/>'],
    table: ['f', '<path d="M2.6 5.6c0-.6.5-1.1 1.1-1.1h16.6c.6 0 1.1.5 1.1 1.1v2.2c0 .6-.5 1.1-1.1 1.1H3.7c-.6 0-1.1-.5-1.1-1.1z"/><path d="M5.2 8.9h2.5l-.8 10.6H4.4zM16.3 8.9h2.5l.8 10.6h-2.5z"/><path d="M6.8 12.2h10.4v2H6.8z"/>'],
    // (Takeaway: Material Symbols' local_mall, as the designs)
    bag: ['m', 'M180-80q-24 0-42-18t-18-42v-530q0-24 18-42t42-18h110q0-79 53-134.5T475-920q79 0 137 55.5T670-730h110q24 0 42 18t18 42v530q0 24-18 42t-42 18H180Zm437-408q58-58 58-137h-60q0 55-40 95t-95 40q-55 0-95-40t-40-95h-60q0 79 58 137t137 58q79 0 137-58ZM350-730h260q0-55-37.5-92.5T480-860q-55 0-92.5 37.5T350-730Z'],
    menu: ['s', '<rect x="4" y="3.5" width="16" height="17" rx="2.2"/><path d="M12 3.5v17M7.2 8h2.2M7.2 11.5h2.2M14.6 8h2.2M14.6 11.5h2.2"/>'],
    palette: ['s', '<path d="M12 3.2a8.8 8.8 0 1 0 0 17.6c1 0 1.7-.8 1.7-1.7 0-.5-.2-.9-.5-1.2a1.7 1.7 0 0 1 1.3-2.9h2a4.4 4.4 0 0 0 4.4-4.4C20.9 6.6 16.9 3.2 12 3.2z"/><circle cx="7.6" cy="11.3" r="1.25" fill="currentColor" stroke="none"/><circle cx="10.2" cy="7.6" r="1.25" fill="currentColor" stroke="none"/><circle cx="14.6" cy="7.6" r="1.25" fill="currentColor" stroke="none"/>'],
    print: ['s', '<path d="M7 8.2V3.8h10v4.4"/><path d="M7 17H5.2A2.2 2.2 0 0 1 3 14.8v-4.4a2.2 2.2 0 0 1 2.2-2.2h13.6a2.2 2.2 0 0 1 2.2 2.2v4.4a2.2 2.2 0 0 1-2.2 2.2H17"/><path d="M7 13.6h10v6.6H7z"/>'],
    send: ['f', '<path d="m4.01 6.03 7.51 3.22-7.52-1 .01-2.22m7.5 8.72L4 17.97v-2.22l7.51-1M2.01 3 2 10l15 2-15 2 .01 7L23 12 2.01 3z"/>'],
    scan: ['s', '<path d="M3.8 8V5.4c0-.9.7-1.6 1.6-1.6H8M16 3.8h2.6c.9 0 1.6.7 1.6 1.6V8M20.2 16v2.6c0 .9-.7 1.6-1.6 1.6H16M8 20.2H5.4c-.9 0-1.6-.7-1.6-1.6V16"/><path d="m8.4 12.3 2.5 2.5 4.8-5"/>'],
    replace: ['m', 'M167-160v-60h130l-15-12q-64-51-93-111t-29-134q0-106 62.5-190.5T387-784v62q-75 29-121 96.5T220-477q0 63 23.5 109.5T307-287l30 21v-124h60v230H167Zm407-15v-63q76-29 121-96.5T740-483q0-48-23.5-97.5T655-668l-29-26v124h-60v-230h230v60H665l15 14q60 56 90 120t30 123q0 106-62 191T574-175Z', 16],
    trash: ['m', 'M280-120q-33 0-56.5-23.5T200-200v-520q-17 0-28.5-11.5T160-760q0-17 11.5-28.5T200-800h160q0-17 11.5-28.5T400-840h160q17 0 28.5 11.5T600-800h160q17 0 28.5 11.5T800-760q0 17-11.5 28.5T760-720v520q0 33-23.5 56.5T680-120H280Zm120-160q17 0 28.5-11.5T440-320v-280q0-17-11.5-28.5T400-640q-17 0-28.5 11.5T360-600v280q0 17 11.5 28.5T400-280Zm160 0q17 0 28.5-11.5T600-320v-280q0-17-11.5-28.5T560-640q-17 0-28.5 11.5T520-600v280q0 17 11.5 28.5T560-280Z'],
    pause: ['f', '<rect x="6" y="3.75" width="4.5" height="16.5" rx="1.4"/><rect x="13.5" y="3.75" width="4.5" height="16.5" rx="1.4"/>'],
    // (the banners' own: narrow bars close together, as the designs)
    pausebn: ['f', '<path d="M7.9 6.3h3.5v11.4H7.9zM12.6 6.3h3.5v11.4h-3.5z"/>'],
    plus: ['s', '<path d="M12 5v14M5 12h14"/>'],
    // (Update Pack 9, QM0: Menu by area, Lucide's list-check)
    listcheck: ['s', '<path d="M11 18H3"/><path d="m15 18 2 2 4-4"/><path d="M16 12H3"/><path d="M16 6H3"/>'],
    // (Update Pack 6, owner 16 Nov 2026: where a dish has no photo, "Add photo")
    addphoto: ['s', '<path d="M13.6 4.6H6.4a2.2 2.2 0 0 0-2.2 2.2v11a2.2 2.2 0 0 0 2.2 2.2h11a2.2 2.2 0 0 0 2.2-2.2v-7.2"/><path d="m4.6 16.4 3.9-3.9 3 3 2.1-2.1 5.4 5.2M18.4 2.8v5.6M15.6 5.6h5.6"/>'],
    grid: ['s', '<rect x="4.2" y="4.2" width="6.4" height="6.4" rx="1.8"/><rect x="13.4" y="4.2" width="6.4" height="6.4" rx="1.8"/><rect x="4.2" y="13.4" width="6.4" height="6.4" rx="1.8"/><path d="M13.6 13.4h1.6v2.2M19.8 13.4v6.4h-6.2"/>'],
    // (Update Pack 5, QS10: Device camera, Device gallery and an empty photo; the photos' check line)
    camera: ['s', '<path d="M4 8.4a2 2 0 0 1 2-2h2.2l1.5-2.2h4.6l1.5 2.2H18a2 2 0 0 1 2 2V17a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2Z"/><circle cx="12" cy="12.6" r="3.4"/>'],
    image: ['s', '<rect x="4" y="4.5" width="16" height="15" rx="2.2"/><circle cx="9.2" cy="9.6" r="1.6"/><path d="m4.6 17 4.5-4.5 3.2 3.2 2.3-2.3 5 4.9"/>'],
    shield: ['s', '<path d="M12 3.4 5.2 6v5.5c0 4.2 2.8 7.5 6.8 8.9 4-1.4 6.8-4.7 6.8-8.9V6Z"/><path d="m9.1 12 2 2 3.8-3.9"/>'],
    check: ['s', '<path d="m5 12.6 4.6 4.6L19.2 7.6"/>'],
    // (the test scan's big tick, as drawn in QS23: a little larger and finer)
    bigtick: ['s', '<path d="M4.6 12.2 9.2 16.9 19.3 6.9"/>'],
    // (a KOT printer picked, as drawn in EV5 and EV6: a little narrower than the check)
    kotick: ['s', '<path d="M5.46 12.6 9.6 17.2l8.64-9.6"/>'],
    // (the Menu QR's green banner: a small, thin tick)
    tick: ['s', '<path d="M6.9 11.7 9.3 15.3 17.1 8.7"/>'],
    close: ['s', '<path d="M6.2 6.2 17.8 17.8M17.8 6.2 6.2 17.8"/>'],
    search: ['s', '<circle cx="10.6" cy="10.6" r="6.4"/><path d="m15.4 15.4 4.6 4.6"/>'],
    chevron: ['s', '<path d="m9.5 6 6 6-6 6"/>'],
    arrow: ['s', '<path d="M4.5 12h15M13.5 6l6 6-6 6"/>'],
    wifi: ['s', '<path d="M2.2 9.2a14.62 14.62 0 0 1 19.6 0M5.8 12.6a9 9 0 0 1 12.4 0M9 16a4.4 4.4 0 0 1 6 0"/><circle cx="12" cy="19.2" r="2.1" fill="currentColor" stroke="none"/>'],
    monitor: ['s', '<rect x="3" y="4" width="18" height="12.9" rx="2"/><path d="M12 16.9V21"/><rect x="8.8" y="19.9" width="6.4" height="2.3" rx="1" fill="currentColor" stroke="none"/>'],
    clock: ['s', '<circle cx="12" cy="12" r="8.4"/><path d="M12 7.4V12l3 2"/>'],
    // (Update Pack 6, EV3: a date field's calendar)
    cal: ['s', '<rect x="3.6" y="5" width="16.8" height="15.4" rx="2.4"/><path d="M3.6 9.8h16.8M8.2 3.2v3.6M15.8 3.2v3.6"/>'],
    fork: ['f', '<path d="M5.6 2.8h1.5v5.6h1V2.8h1.5v5.6h1V2.8h1.5v6.3a3 3 0 0 1-2.1 2.9v9.2H7.8V12a3 3 0 0 1-2.2-2.9z"/><path d="M17.9 2.8c-2.2 1.3-3.3 4.1-3.3 7.6v3.3h2.4v7.5h2.2V2.8z"/>'],
    bell: ['f', '<path d="M12 3.2a1.4 1.4 0 0 1 1.4 1.4v.6a5.7 5.7 0 0 1 4.3 5.5v3.8l1.8 2.2v1.1H4.5v-1.1l1.8-2.2v-3.8a5.7 5.7 0 0 1 4.3-5.5v-.6A1.4 1.4 0 0 1 12 3.2zM9.8 19.2h4.4a2.2 2.2 0 0 1-4.4 0z"/>'],
    link: ['s', '<path d="M10.2 13.8a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1.1 1.1"/><path d="M13.8 10.2a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1.1-1.1"/>'],
    mail: ['s', '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3.6 6.4 8.4 6.6 8.4-6.6"/>'],
    chat: ['m', 'm240-240-92 92q-19 19-43.5 8.5T80-177v-623q0-33 23.5-56.5T160-880h640q33 0 56.5 23.5T880-800v480q0 33-23.5 56.5T800-240H240Zm40-160h240q17 0 28.5-11.5T560-440q0-17-11.5-28.5T520-480H280q-17 0-28.5 11.5T240-440q0 17 11.5 28.5T280-400Zm0-120h400q17 0 28.5-11.5T720-560q0-17-11.5-28.5T680-600H280q-17 0-28.5 11.5T240-560q0 17 11.5 28.5T280-520Zm0-120h400q17 0 28.5-11.5T720-680q0-17-11.5-28.5T680-720H280q-17 0-28.5 11.5T240-680q0 17 11.5 28.5T280-640Z'],
    // (Update Pack 6, EV2: Edit's pencil and End now's square)
    edit: ['s', '<path d="M15.6 4.9a2 2 0 0 1 2.9 0l.6.6a2 2 0 0 1 0 2.9L8.6 18.9 4 20l1.1-4.6z"/><path d="m13.8 6.7 3.5 3.5"/>'],
    stop: ['f', '<rect x="6" y="6" width="12" height="12" rx="1.8"/>']
  };
  function icon(name, cls = '') {
    // (Update Pack 6: the Event QRs' calendar with a star is the Event order type's icon, drawn by order-type-icons.js)
    if (name === 'event') return window.RestroOrderTypeIcons?.svg('event', `qi qi-event ${cls}`.trim()) || el('span', { class: 'qi' });
    const [kind, body, outline] = ICONS[name], s = document.createElementNS(NS, 'svg');
    s.setAttribute('viewBox', kind === 'm' ? '0 -960 960 960' : '0 0 24 24'); s.setAttribute('aria-hidden', 'true');
    s.setAttribute('class', `qi qi-${kind === 's' ? 'line' : 'fill'} qi-${name} ${cls}`.trim());
    s.innerHTML = kind === 'm' ? `<path d="${body}"${outline ? ` stroke="currentColor" stroke-width="${outline}" stroke-linejoin="miter"` : ''}/>` : body; return s;
  }
  const appArt = () => {
    const art = typeof artNode === 'function' && typeof apps !== 'undefined' && apps['qr-studio'] ? artNode({ ...apps['qr-studio'].art, plain: true }) : el('span');
    art.classList.add('qrs-title-icon'); return art;
  };

  // ---------- time words ----------
  const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  const clock = t => { const d = new Date(t), h = d.getHours(); return `${h % 12 || 12}:${String(d.getMinutes()).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`; };
  const midnight = t => { const d = new Date(t); return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime(); };
  const daysApart = (a, b) => Math.round((midnight(b) - midnight(a)) / DAY);
  const dayMonth = t => { const d = new Date(t); return `${d.getDate()} ${MONTHS[d.getMonth()]}${d.getFullYear() !== new Date().getFullYear() ? ` ${d.getFullYear()}` : ''}`; };
  // "today" or "8 Nov" (as the designs: "Replaced 8 Nov by ‹name›" the day after)
  const dayWord = t => (daysApart(t, Date.now()) === 0 ? 'today' : dayMonth(t));
  // "Fri 6 Nov"
  const weekdayDate = t => { const d = new Date(t); return `${WEEKDAYS[d.getDay()].slice(0, 3)} ${d.getDate()} ${MONTHS[d.getMonth()]}`; };
  const cap = s => s.charAt(0).toUpperCase() + s.slice(1);
  const who = () => window.RestroStaff?.current?.name || null;
  // Who did it: "by ‹name›", not initials (owner, 14 Nov 2026; the Counter and the slips keep initials), by the first name
  // only ("by ‹name›" with the first of its words; owner, 17 Nov 2026); records keep the full name
  const byWho = name => (typeof name === 'string' && name.trim() ? ` by ${name.trim().split(/\s+/)[0]}` : '');

  // ---------- the floor: its areas and tables (Floor app, floor-data.js) ----------
  // A table renamed or renumbered in Floor keeps its id; Floor notes it on the table as renamed: { at, by }.
  function floor() {
    const plan = window.RestroFloorPlan && Array.isArray(window.RestroFloorPlan.areas) ? window.RestroFloorPlan : { areas: [] };
    const areas = plan.areas.filter(a => a && a.id != null).map(a => ({ id: String(a.id), name: String(a.name || ''),
      tables: (Array.isArray(a.tables) ? a.tables : []).filter(t => t && t.id != null).map(t => ({ id: String(t.id), name: String(t.name ?? t.id), area: String(a.id), renamed: t.renamed && typeof t.renamed === 'object' ? t.renamed : null })) }));
    return { areas, tables: areas.flatMap(a => a.tables) };
  }
  const tableLabel = name => `Table ${name}`;
  // "Tables 1–10", "Tables 7, 8, 9", "Tables 7, 8 and 9": 4 or more numbers in a row join
  function numbersText(names, joiner = ', ') {
    const nums = names.map(n => (/^\d+$/.test(n) ? Number(n) : NaN));
    if (names.length >= 4 && nums.every(Number.isFinite) && nums.every((n, i) => !i || n === nums[i - 1] + 1)) return `${names[0]}–${names.at(-1)}`;
    if (joiner === ' and ' && names.length > 1) return `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`;
    return names.join(joiner);
  }
  const tablesText = (names, joiner) => `${names.length === 1 ? 'Table' : 'Tables'} ${numbersText(names, joiner)}`;

  // ---------- the QRs ----------
  const okRecord = r => r && typeof r.id === 'string' && KINDS[r.kind] && typeof r.code === 'string' && (r.kind !== 'table' || typeof r.table === 'string');
  let records = [];
  function load() { try { const v = JSON.parse(localStorage.getItem(KEY) || '[]'); records = Array.isArray(v) ? v.filter(okRecord) : []; } catch { records = []; } }
  function store() { try { localStorage.setItem(KEY, JSON.stringify(records)); } catch {} window.RestroSync?.wrote(KEY); changed(); }
  load();
  const qrOfTable = id => records.find(r => r.kind === 'table' && r.table === id) || null;
  const qrOfKind = kind => records.find(r => r.kind === kind) || null;
  function newCode() {
    const bytes = new Uint8Array(6); (window.crypto || {}).getRandomValues?.(bytes);
    let code = ''; for (const b of bytes) code += CODE_CHARS[(b || Math.floor(Math.random() * 256)) % CODE_CHARS.length];
    return records.some(r => r.code === code) || eventCodes().includes(code) || formCodes().includes(code) ? newCode() : code;
  }
  // (the restaurant in the link: its name in small letters, words joined by "-", so the page can show it: "Hotel Sri Sai"
  // is hotel-sri-sai)
  const slug = () => (window.RestroRestaurantName?.value || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'restaurant';
  const pathFor = (kind, name, code) => `${slug()}/${kind === 'table' ? `T${String(name).replace(/[^A-Za-z0-9]+/g, '')}` : KINDS[kind].prefix}-${code}`;
  const linkOf = r => `${HOST}/${r.path}`, urlOf = r => `https://${linkOf(r)}`;
  // The typed link on a card: a long one goes onto a second line after a "/" (the GitHub address is long)
  const linkWords = link => link.split('/').flatMap((part, i, all) => (i < all.length - 1 ? [`${part}/`, el('wbr')] : [part]));
  const newId = () => `qr_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
  // (the card on the table, as printed or sent last: printed or sent since the QR was made)
  const printedOf = r => Math.max(Number(r.printedAt) || 0, Number(r.sentAt) || 0);
  const notPrinted = r => !printedOf(r);
  function makeQr(kind, table) {
    const code = newCode(), at = Date.now();
    const r = { id: newId(), kind, code, path: pathFor(kind, table?.name, code), createdAt: at, createdBy: who() };
    if (table) { r.table = table.id; r.name = table.name; }
    return r;
  }

  // ---------- events (Update Pack 6, D–E) ----------
  const okEvent = e => e && typeof e.id === 'string' && typeof e.name === 'string' && Number.isFinite(e.start) && Number.isFinite(e.end) && e.end > e.start;
  let events = [];
  function loadEvents() { try { const v = JSON.parse(localStorage.getItem(EVENTS_KEY) || '[]'); events = Array.isArray(v) ? v.filter(okEvent) : []; } catch { events = []; } }
  function storeEvents() { try { localStorage.setItem(EVENTS_KEY, JSON.stringify(events)); } catch {} window.RestroSync?.wrote(EVENTS_KEY); changed(); }
  loadEvents();
  // (its tables with an event QR card: Update Pack 9, D2, a Floor table that has a Table QR keeps it (own, no code))
  const eventTables = e => (e.qrs === 'tables' && Array.isArray(e.tables) ? e.tables.filter(t => t && typeof t.code === 'string') : []);
  const evAllTables = e => (e.qrs === 'tables' && Array.isArray(e.tables) ? e.tables.filter(t => t && (typeof t.code === 'string' || t.own === true)) : []);
  const eventCodes = () => events.flatMap(e => (e.qrs === 'tables' ? eventTables(e).map(t => t.code) : [e.code])).filter(Boolean);
  // (an event table's name on its card and pages: "Event table 3" for an event's own numbers, as before and as EVT1's
  // sample; the name given for that table otherwise: a Floor table's, "Table 51" (Update Pack 9, EVT3), or a temporary
  // number with a prefix, "Table W3" (EVT4))
  const eventTableLabel = t => { const name = String(t.floor ? floor().tables.find(x => x.id === t.floor)?.name ?? t.name : t.name); return !t.floor && /^\d+$/.test(name) ? `Event table ${name}` : `Table ${name}`; };
  // Its sessions: one from its start to its end; with "Open only these hours each day", one a day from the start's time
  // to the end's time (past midnight: on into the next day)
  function sessions(e) {
    if (!e.daily) return [{ from: e.start, to: e.end }];
    const s = new Date(e.start), en = new Date(e.end), out = [];
    const length = (((en.getHours() * 60 + en.getMinutes()) - (s.getHours() * 60 + s.getMinutes()) + 1440) % 1440 || 1440) * MIN;
    for (let i = 0; i < 62; i++) {
      const from = new Date(s.getFullYear(), s.getMonth(), s.getDate() + i, s.getHours(), s.getMinutes()).getTime();
      if (from >= e.end) break;
      out.push({ from, to: Math.min(from + length, e.end) });
    }
    return out;
  }
  // Where it stands: 'upcoming' (before its start), 'live' (from its start to its end: open while a session is on, and
  // between a day's sessions waiting for the next) or 'ended' (its end passed, or End now)
  function evState(e, now = Date.now()) {
    const end = Math.min(e.end, Number(e.endedAt) || Infinity);
    if (now >= end) return { state: 'ended', at: end, early: end < e.end };
    if (now < e.start) return { state: 'upcoming' };
    const all = sessions(e), cur = all.find(s => now >= s.from && now < s.to), next = all.find(s => s.from > now);
    return { state: 'live', open: Boolean(cur), until: cur ? cur.to : null, next: next ? next.from : null, last: !next };
  }
  const isOn = e => evState(e).state !== 'ended';
  // "Mon 9 Nov · 7:00 PM – 11:30 PM"; over several days, daily: "Fri 13 – Sun 15 Nov · 6:00 PM – 11:00 PM daily" (EV7's
  // heading: "… · open 6:00 PM – 11:00 PM each day"); straight through: "Fri 13 Nov, 6:00 PM – Sun 15 Nov, 11:00 PM"
  function datesText(e, eachDay = false) {
    const days = e.daily ? sessions(e) : null, oneDay = e.daily ? days.length <= 1 : e.end - e.start <= DAY && daysApart(e.start, e.end) <= 1;
    const hours = `${clock(e.start)} – ${clock(e.end)}`;
    if (oneDay) return `${weekdayDate(e.start)} · ${hours}`;
    if (!e.daily) return `${weekdayDate(e.start)}, ${clock(e.start)} – ${weekdayDate(e.end)}, ${clock(e.end)}`;
    const range = daysRange(e.start, days.at(-1).from);
    return eachDay ? `${range} · open ${hours} each day` : `${range} · ${hours} daily`;
  }
  // "Fri 13 – Sun 15 Nov"; over two months "Fri 30 Oct – Sun 1 Nov"
  function daysRange(from, to) {
    const a = new Date(from), b = new Date(to), sameMonth = a.getMonth() === b.getMonth() && a.getFullYear() === b.getFullYear();
    return `${sameMonth ? `${WEEKDAYS[a.getDay()].slice(0, 3)} ${a.getDate()}` : weekdayDate(from)} – ${weekdayDate(to)}`;
  }
  // An event table's card (EV3's card preview): its hours on top ("6:00 PM – 11:00 PM daily"; one day "4:00 PM –
  // 10:00 PM"; straight through several days "Fri 6:00 PM – Sun 11:00 PM"), then the event and its days ("‹event› · Fri
  // 13 – Sun 15 Nov"), then what customers do
  function tableWords(e) {
    const one = e.daily ? sessions(e).length <= 1 : e.end - e.start <= DAY && daysApart(e.start, e.end) <= 1, day3 = t => WEEKDAYS[new Date(t).getDay()].slice(0, 3);
    const heading = one ? `${clock(e.start)} – ${clock(e.end)}` : e.daily ? `${clock(e.start)} – ${clock(e.end)} daily` : `${day3(e.start)} ${clock(e.start)} – ${day3(e.end)} ${clock(e.end)}`;
    const days = one ? weekdayDate(e.start) : daysRange(e.start, e.daily ? sessions(e).at(-1).from : e.end);
    return { heading, date: e.name ? `${e.name} · ${days}` : days, text: 'Scan, order and pay. Your food comes to your table.' };
  }
  // "₹21,460" (whole rupees), "₹113.50"
  const rupees = paise => `₹${(paise / 100).toLocaleString('en-IN', paise % 100 ? { minimumFractionDigits: 2, maximumFractionDigits: 2 } : { maximumFractionDigits: 0 })}`;
  const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
  // Its orders on this device and what of them counts as taken (as Orders' Total: RestroOrders.kept)
  let tally = null;
  function ordersOfEvents() {
    if (tally) return tally;
    tally = new Map();
    const list = window.RestroCounter?.orders?.() || [], kept = o => (typeof window.RestroOrders?.kept === 'function' ? window.RestroOrders.kept(o) : o.paidAt ? Number(o.total) || 0 : 0);
    for (const o of list) {
      const id = o?.type === 'event' && o.event && typeof o.event === 'object' ? o.event.id : null; if (typeof id !== 'string') continue;
      const t = tally.get(id) || { n: 0, kept: 0 }; t.n += 1; t.kept += kept(o); tally.set(id, t);
    }
    return tally;
  }
  const ordersOf = e => ordersOfEvents().get(e.id) || { n: 0, kept: 0 };
  const hasOrders = e => e.hadOrders === true || ordersOf(e).n > 0;
  // (an event that has had an order keeps that mark, so Delete stays off after its orders leave this device)
  function noteOrders() {
    tally = null; let marked = false;
    for (const e of events) if (!e.hadOrders && ordersOf(e).n > 0) { e.hadOrders = true; marked = true; }
    if (marked) storeEvents();
  }
  const dishCount = e => (Array.isArray(e.menu?.items) ? e.menu.items.length : 0) + (Array.isArray(e.menu?.own) ? e.menu.own.length : 0);
  const tablesWords = e => { const n = evAllTables(e).length; return e.tablesFrom === 'floor' ? `${plural(n, 'table')} from Floor` : `${n} event ${n === 1 ? 'table' : 'tables'}`; };
  // The line on its card in the list: "One QR · Dine-in + Takeaway · 38 orders · ₹21,460"; "12 event tables · 29 dishes"
  function infoLine(e) {
    const o = ordersOf(e), parts = e.qrs === 'tables' ? [tablesWords(e), dishCount(e) ? plural(dishCount(e), 'dish', 'dishes') : ''] : ['One QR', (MODES[e.mode] || MODES.both).label];
    if (o.n) parts.push(plural(o.n, 'order'), rupees(o.kept));
    return parts.filter(Boolean).join(' · ');
  }
  // "Starts Fri", "Starts today", "Starts 21 Nov"; between a day's sessions "Opens 6:00 PM", "Opens Sat"
  function dayWords(t) { const n = daysApart(Date.now(), t); return n === 0 ? 'today' : n === 1 ? 'tomorrow' : n < 7 ? WEEKDAYS[new Date(t).getDay()].slice(0, 3) : dayMonth(t); }
  // "in 4 hrs", "in 25 min", "in 2 days"
  function inWords(ms) { const m = Math.max(1, Math.round(ms / MIN)); if (m < 60) return `in ${m} min`; const h = Math.floor(m / 60); if (h < 48) return `in ${h} ${h === 1 ? 'hr' : 'hrs'}`; return `in ${Math.floor(h / 24)} days`; }

  // ---------- scans (from the cloud) ----------
  // { <code>: { last, day, today, usual } }: the last scan, today's count (day: its business day) and how many scans the
  // QR usually gets on an open day (the cloud's figure; none until it has a normal history)
  let scans = {};
  function loadScans() { try { const v = JSON.parse(localStorage.getItem(SCANS_KEY) || '{}'); scans = v && typeof v === 'object' ? v : {}; } catch { scans = {}; } }
  loadScans();
  const businessDay = t => window.RestroPrefs?.businessDay?.(t) || new Date(t).toISOString().slice(0, 10);
  const scanOf = r => { const s = scans[r.code]; if (!s) return null; return { last: Number(s.last) || 0, today: s.day === businessDay(Date.now()) ? Number(s.today) || 0 : 0, usual: Number(s.usual) || 0 }; };

  // ---------- business hours (Settings › Business hours, I3) ----------
  const dayKeyOf = t => { const d = new Date(t); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
  const addDays = (key, n) => { const [y, m, d] = key.split('-').map(Number); return dayKeyOf(new Date(y, m - 1, d + n).getTime()); };
  const hoursOn = key => window.RestroPrefs?.hoursOn?.(key) || null;
  const lastOrderOn = key => window.RestroPrefs?.lastOrderOn?.(key) ?? null;
  // (owner, 14 Nov 2026) a business day's break, and its last order before the break
  const breakOn = key => window.RestroPrefs?.breakOn?.(key) || null;
  const lastBreakOn = key => window.RestroPrefs?.lastOrderBreakOn?.(key) ?? null;
  // The next opening from a moment: { at, key } (within two weeks), or null when the restaurant never opens. The end of
  // a break is an opening too, unless `dayStart` (1 business day: the next day's opening, not the break's end)
  function nextOpening(t, dayStart = false) {
    const start = businessDay(t);
    for (let i = 0; i < 15; i++) {
      const key = addDays(start, i), h = hoursOn(key), b = dayStart ? null : breakOn(key); if (!h) continue;
      if (h.from > t) return { at: h.from, key };
      if (b && b.to > t) return { at: b.to, key };
    }
    return null;
  }
  // "11:00 AM – 11:00 PM", with a break "11:00 AM – 3:30 PM, 7:00 PM – 11:00 PM"
  const hoursText = key => { const h = hoursOn(key), b = breakOn(key); return !h ? '' : b ? `${clock(h.from)} – ${clock(b.from)}, ${clock(b.to)} – ${clock(h.to)}` : `${clock(h.from)} – ${clock(h.to)}`; };
  // "tomorrow at 11:00 AM" / "today at 7:00 PM" / "Wednesday at 11:00 AM" (and the short "tomorrow 11:00 AM", "Wed 11:00 AM")
  function openingWords(at, short = false, byName = false) {
    const n = daysApart(Date.now(), at), day = WEEKDAYS[new Date(at).getDay()];
    const when = n === 0 ? 'today' : n === 1 && !byName ? 'tomorrow' : short ? day.slice(0, 3) : day;
    return short ? `${when} ${clock(at)}` : `${when} at ${clock(at)}`;
  }

  // ---------- the path for QR orders (I1) ----------
  // From the Android app (ANDROID-BRIDGE.md): { internet, wifiInternet, mobileVia, printers: [{ id, name, link: 'wired' |
  // 'bluetooth' | 'wifi', state: 'ok' | 'down', paper: 'ok' | null, device: { name, on, lastSeen } (a wired or Bluetooth
  // printer's), backup }] }. A Bluetooth printer works like a wired one, through the device it's paired with (Update
  // Pack 6, C). Without it the page knows only its own internet, and takes the kitchen printers as working.
  const cable = k => k.link !== 'wifi';
  // (a name given in Settings › Printers is the restaurant's for that printer)
  const kName = k => window.RestroPrefs?.get?.('printers')?.[k.id]?.name || k.name;
  let path = null, pathOkSince = 0, autoSince = 0, offlineSince = 0;
  // (the cloud from this device: by itself, or through another device over the restaurant Wi-Fi; owner, 14 Nov 2026)
  const internetHere = () => window.RestroConnectivity?.getStatus?.().cloudAvailable !== false;
  // (on its own, a device counts the internet as gone once it has been gone 30 s: not while it starts up, not for a blip)
  function pathNow(now = Date.now()) {
    if (path) return path;
    if (internetHere()) offlineSince = 0; else if (!offlineSince) offlineSince = now;
    const internet = !offlineSince || now - offlineSince < 30000;
    return { internet, wifiInternet: internet, mobileVia: null, printers: [] };
  }
  // Why no QR order can come in, or null: 'internet' | 'device' (the printer device is off) | 'wired' (the kitchen printer
  // isn't connected) | 'wifi' (the Wi-Fi kitchen printer can't be reached) | 'printers' (no kitchen printer works)
  function brokenStep(p = pathNow()) {
    if (!p.internet) return 'internet';
    const kitchen = p.printers || [];
    if (!kitchen.length || kitchen.some(k => k.state === 'ok' && (!cable(k) || k.device?.on !== false))) return null;
    if (kitchen.length > 1) return 'printers';
    const k = kitchen[0];
    return cable(k) ? (k.device?.on === false ? 'device' : 'wired') : 'wifi';
  }
  const REASONS = {
    internet: { banner: 'no internet in the restaurant', card: 'no internet', devices: 'QR orders can’t come in · no internet' },
    device: { banner: 'the printer device is off', card: 'printer device is off', devices: 'KOTs can’t print · the printer device is off' },
    wired: { banner: 'kitchen printer not connected', card: 'kitchen printer not connected', devices: 'KOTs can’t print · kitchen printer not connected' },
    wifi: { banner: 'kitchen printer not reachable', card: 'kitchen printer not reachable', devices: 'KOTs can’t print · kitchen printer not reachable' },
    printers: { banner: 'no kitchen printer is working', card: 'no kitchen printer is working', devices: 'KOTs can’t print · no kitchen printer is working' }
  };
  // The automatic pause: from the moment the path broke until it has worked again for about 10 s
  let lastBroken = null;
  function autoPause(now = Date.now()) {
    const broken = brokenStep();
    if (broken) { pathOkSince = 0; lastBroken = broken; if (!autoSince) autoSince = Number(path?.since) || now; return { reason: broken, since: autoSince }; }
    if (!autoSince) return null;
    if (!pathOkSince) pathOkSince = now;
    if (now - pathOkSince >= RESUME_AFTER) { autoSince = 0; pathOkSince = 0; return null; }
    return { reason: lastBroken || 'internet', since: autoSince };
  }

  // ---------- an event's own path (Update Pack 6, H) ----------
  // Each live event that takes orders checks only its own path, as the Android app reports it (path.events): its printer
  // devices' internet (mobile data or Wi-Fi) → those devices → the printers its dishes print on. The restaurant's QRs
  // keep their own check; one failing never pauses the other. With two or more event printers, one down hands its
  // dishes to the first one still working (the app prints them there) and the event stays on; with one, the event
  // pauses by itself and turns back on once its path has worked for about 10 s, as the restaurant's.
  const evPathOf = e => path?.events?.[e.id] || null;
  const working = k => k.state === 'ok' && (!cable(k) || k.device?.on !== false);
  function evBroken(ep) {
    if (!ep) return null;
    if (!ep.internet) return 'internet';
    const ks = ep.printers;
    if (!ks.length || ks.some(working)) return null;
    if (ks.length > 1) return 'printers';
    return cable(ks[0]) ? (ks[0].device?.on === false ? 'device' : 'wired') : 'wifi';
  }
  // { reason, since } while it's paused by itself, else null (only while it's live, open and takes orders)
  const evAuto = new Map();
  function evPause(e, s = evState(e), now = Date.now()) {
    if (s.state !== 'live' || !s.open || (e.qrs !== 'tables' && e.mode === 'menu')) { evAuto.delete(e.id); return null; }
    const ep = evPathOf(e), broken = evBroken(ep); let a = evAuto.get(e.id);
    if (broken) { if (!a) { a = { since: Number(ep.since) || now }; evAuto.set(e.id, a); } a.okSince = 0; a.last = broken; return { reason: broken, since: a.since }; }
    if (!a) return null;
    if (!a.okSince) a.okSince = now;
    if (now - a.okSince >= RESUME_AFTER) { evAuto.delete(e.id); return null; }
    return { reason: a.last || 'internet', since: a.since };
  }
  const EV_REASONS = {
    internet: { status: 'no internet at the event', devices: 'can’t take QR orders · no internet at the event' },
    device: { status: 'event printer device is off', devices: 'can’t print KOTs · its printer device is off' },
    wired: { status: 'event printer not connected', devices: 'can’t print KOTs · its only printer is not connected' },
    wifi: { status: 'event printer not reachable', devices: 'can’t print KOTs · its only printer is not reachable' },
    printers: { status: 'no event printer is working', devices: 'can’t print KOTs · no event printer is working' }
  };
  // A printer's name: as Settings › Printers names it, as the Android app lists it, or as the paths report it
  function printerName(id) {
    const set = window.RestroPrefs?.get?.('printers')?.[id]?.name; if (set) return set;
    const k = kitchen.find(x => x.id === id) || (path?.printers || []).find(x => x.id === id) || Object.values(path?.events || {}).flatMap(x => x.printers).find(x => x.id === id);
    return k?.name || 'Printer';
  }
  // Where an event's KOTs go (This event): "Each dish’s own printer" while no dish has printers picked for the event;
  // else its printers ("Event printer 1 + Event printer 2", one: "Event printer · its only printer")
  function kotsWords(e) {
    const picked = new Set(); let usual = false;
    const add = ps => { if (Array.isArray(ps) && ps.length) ps.forEach(id => picked.add(String(id))); else usual = true; };
    for (const i of Array.isArray(e.menu?.items) ? e.menu.items : []) add(i && typeof i === 'object' ? i.printers : null);
    for (const d of Array.isArray(e.menu?.own) ? e.menu.own : []) add(d?.printers);
    if (!picked.size) return 'Each dish’s own printer';
    const names = [...new Set([...(usual ? kitchen.map(k => k.id) : []), ...picked])].map(printerName);
    return names.length === 1 ? `${names[0]} · its only printer` : names.join(' + ');
  }

  // ---------- QR ordering: on, paused, off by hand, paused by itself, closed (I1, I3) ----------
  function readOrdering() {
    try { const v = JSON.parse(localStorage.getItem(ORDERING_KEY) || 'null'); if (v && typeof v === 'object') return { off: v.off && typeof v.off === 'object' ? v.off : null, late: v.late && typeof v.late === 'object' ? v.late : null }; } catch {}
    return { off: null, late: null };
  }
  function writeOrdering(v) { try { localStorage.setItem(ORDERING_KEY, JSON.stringify(v)); } catch {} window.RestroSync?.wrote(ORDERING_KEY); changed(); }
  // Where QR ordering stands now: { state: 'on' | 'late' | 'paused' | 'hand' | 'auto' | 'closed', ... }
  function ordering(now = Date.now()) {
    const o = readOrdering();
    const key = businessDay(now), h = hoursOn(key), last = lastOrderOn(key), b = breakOn(key), lastB = lastBreakOn(key);
    // (closed: a weekly day off, before opening, a break and its last order before it (owner, 14 Nov 2026), after the
    // last order time)
    let closed = null;
    if (!h) closed = { why: 'weekly', key };
    else if (now < h.from) closed = { why: 'before', key, h };
    else if (b && now >= b.from && now < b.to) closed = { why: 'break', key, h, b };
    else if (b && lastB != null && now >= lastB && now < b.from) closed = { why: 'lastbreak', key, h, b, last: lastB };
    else if (last != null && now >= last) closed = { why: last < h.to ? 'last' : 'after', key, h, last };
    // (a pause for a while ends by itself; "Until turned on" stays until someone turns it on; turned on after hours lasts
    // until the next opening time, when the business hours take over again)
    const off = o.off && (o.off.until == null || o.off.until > now) ? o.off : null;
    const late = o.late && (!o.late.until || o.late.until > now) ? o.late : null;
    if (off && off.until == null) return { state: 'hand', off, closed };
    if (closed && !late) return { state: 'closed', closed, h, last, off };
    if (off) return { state: 'paused', off, closed };
    const auto = autoPause(now);
    if (auto) return { state: 'auto', auto };
    // (on before a break: its last orders come first)
    return closed ? { state: 'late', late, closed } : { state: 'on', h, last, lastB: b && lastB != null && now < lastB ? lastB : null };
  }

  // ---------- what needs looking at (the home badge, J) ----------
  // Quiet QRs (no scan in 3 open days, for a QR with a normal scan history), tables renamed since their card was
  // printed, and QR ordering paused by itself (not while closed). Each clears by itself once fixed.
  function openDaysSince(t, now = Date.now()) {
    let n = 0, key = businessDay(t);
    const today = businessDay(now);
    for (let i = 0; i < 60 && key !== today; i++) { key = addDays(key, 1); const h = hoursOn(key); if (h && h.from <= now) n++; }
    return n;
  }
  function quietOf(r, now = Date.now()) {
    const s = scanOf(r);
    if (!s || !s.last || !s.usual || notPrinted(r) || (Number(r.quietOk) || 0) > now) return null;
    return openDaysSince(s.last, now) >= QUIET_DAYS ? s : null;
  }
  const renamedOf = (r, table) => (r.kind === 'table' && table && !notPrinted(r) && table.name !== r.name ? table : null);
  function attention(now = Date.now()) {
    const { tables } = floor(); let n = 0;
    for (const r of records) {
      if (r.kind === 'table') { const t = tables.find(x => x.id === r.table); if (!t) continue; if (renamedOf(r, t)) { n++; continue; } }
      if (quietOf(r, now)) n++;
    }
    if (ordering(now).state === 'auto') n++;
    for (const e of events) if (evPause(e, evState(e, now), now)) n++;
    return n;
  }

  // ---------- drawing a QR ----------
  // Error correction H, so the mark in the middle (the table's number) still scans. Modules as one path.
  const qrCache = new Map();
  function modules(text) {
    if (qrCache.has(text)) return qrCache.get(text);
    let rows = null;
    try {
      const q = qrcode(0, 'H'); q.addData(text); q.make();
      const n = q.getModuleCount(); rows = [];
      for (let r = 0; r < n; r++) { let line = ''; for (let c = 0; c < n; c++) line += q.isDark(r, c) ? '1' : '0'; rows.push(line); }
    } catch {}
    qrCache.set(text, rows); return rows;
  }
  // The mark's tile: about 30% of the QR a side (an odd number of modules, so it sits on the modules), with one module
  // cleared round it (error correction H takes it)
  const markTile = n => { const tile = Math.round(n * 0.3) | 1; return { tile, clear: tile + 2 }; };
  // The QR as an SVG (its own quiet zone left to the page), with the mark's tile in the middle: a rounded square in the
  // QR type's colour, the modules round it cleared
  function qrSvg(text, mark, accent, cls = '') {
    const rows = modules(text), s = document.createElementNS(NS, 'svg');
    s.setAttribute('class', `qrs-qr ${cls}`.trim()); s.setAttribute('aria-hidden', 'true');
    if (!rows) return s;
    const n = rows.length; s.setAttribute('viewBox', `0 0 ${n} ${n}`); s.setAttribute('shape-rendering', 'crispEdges');
    const { tile, clear } = mark ? markTile(n) : { tile: 0, clear: 0 }, c0 = (n - clear) / 2;
    let d = '';
    for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) {
      if (rows[r][c] !== '1') continue;
      if (mark && r >= c0 && r < c0 + clear && c >= c0 && c < c0 + clear) continue;
      d += `M${c} ${r}h1v1h-1z`;
    }
    s.innerHTML = `<path d="${d}" fill="#111111"/>`;
    if (mark) {
      const t0 = (n - tile) / 2;
      s.insertAdjacentHTML('beforeend', `<rect x="${t0 - 0.35}" y="${t0 - 0.35}" width="${tile + 0.7}" height="${tile + 0.7}" rx="${tile * 0.2}" fill="#FFFFFF"/>`
        + `<rect class="qr-tile" x="${t0}" y="${t0}" width="${tile}" height="${tile}" rx="${tile * 0.16}" fill="${accent}"/>`
        + `<text x="${n / 2}" y="${n / 2}" dy="0.36em" text-anchor="middle" fill="#FFFFFF" font-family="Inter, system-ui, sans-serif" font-weight="800" font-size="${tile * (String(mark).length > 2 ? 0.5 : String(mark).length > 1 ? 0.62 : 0.74)}" shape-rendering="geometricPrecision">${String(mark).replace(/[<&>]/g, '')}</text>`);
    }
    return s;
  }
  const qrMark = r => (r.kind === 'table' ? r.name : null);

  // ---------- the printed card (the screens' preview and the colour PDF's look) ----------
  // Drawn on the 426-wide Takeaway card of the designs (--cu, card units) and scaled to where it shows
  function cardEl(r, opts = {}) {
    const k = KINDS[r.kind], name = r.kind === 'table' ? tableLabel(r.name) : k.title, restaurant = window.RestroRestaurantName?.value || '';
    const logo = (Array.from(restaurant.trim())[0] || 'R').toLocaleUpperCase('en-IN');
    return el('div', { class: `qrs-card k-${r.kind}${opts.sample ? ' sample' : ''}`, style: `--accent:${k.accent}`, role: 'img', 'aria-label': `${name} card: ${linkOf(r)}` },
      el('div', { class: 'qrs-card-brand' }, el('span', { class: 'qrs-card-logo' }, logo), el('span', { class: 'qrs-card-name' }, restaurant)),
      el('div', { class: 'qrs-card-head' }, k.heading),
      qrSvg(urlOf(r), qrMark(r), k.accent, 'qrs-card-qr'),
      el('div', { class: 'qrs-card-title' }, icon(k.icon, 'qrs-card-ti'), el('span', {}, name)),
      el('div', { class: 'qrs-card-lines' }, k.lines.map(l => el('span', {}, l))),
      k.note ? el('div', { class: 'qrs-card-note' }, el('span', { class: 'qrs-card-bell' }, icon('bell')), el('span', {}, k.note)) : null,
      el('div', { class: 'qrs-card-rule' }),
      el('div', { class: 'qrs-card-type' }, 'QR not scanning? Type this link'),
      el('div', { class: 'qrs-card-link' }, icon('link'), linkWords(linkOf(r))));
  }

  // ---------- what the screen shows ----------
  // page: 'table' | 'takeaway' | 'menu' | 'event'; area: 'all' or an area's id; picked: the QR ids ticked after a
  // long-press (Set), or null; selected: the table QR the panel shows; evTab: Event QRs' tab, 'events' (live and
  // upcoming) | 'history' (ended); evPick: the event picked on each tab; evAvail: the event whose dish availability
  // shows (Update Pack 7, EV12), or null; tpl: the template Menu design shows full size (QS8), or null for all 7 (QS7);
  // tplKind: the QR its preview is for, 'table' | 'takeaway' | 'menu'
  const view = { page: 'table', area: 'all', search: '', picked: null, selected: null, evTab: 'events', evPick: { events: null, history: null }, evAvail: null, tpl: null, tplKind: 'table' };
  let root = null, pop = null, toastTimer = 0, tick = 0;
  const greyed = (label, why) => ({ disabled: true, 'aria-disabled': 'true', title: why || null, 'aria-label': why ? `${label} · ${why}` : null });
  const online = () => internetHere();
  function btn(cls, label, onclick, ic, opts = {}) {
    const off = opts.off ? greyed(label, opts.why) : {};
    const text = opts.why && opts.off && opts.showWhy ? el('span', { class: 'qrs-btn-t' }, el('span', {}, label), el('small', {}, opts.why)) : el('span', {}, label);
    return el('button', { type: 'button', class: `qrs-btn ${cls}`.trim(), onclick: opts.off ? null : onclick, ...off, 'aria-pressed': opts.pressed ?? null }, ic ? icon(ic, 'qrs-btn-i') : null, text);
  }

  // The sidebar: one floating white panel (G): home · the app's icon · Studio; the pills; the QR ordering card
  function sideEl(st) {
    const { tables } = floor();
    // (Update Pack 6, A: Event QRs, the 4th pill, counts the events live now and coming up)
    const count = { table: records.filter(r => r.kind === 'table' && tables.some(t => t.id === r.table)).length, takeaway: qrOfKind('takeaway') ? 1 : 0, menu: qrOfKind('menu') ? 1 : 0, event: events.filter(isOn).length };
    const pill = (page, ic, label) => el('button', { type: 'button', class: `qrs-pill${view.page === page ? ' on' : ''}`, 'aria-current': view.page === page ? 'page' : null, onclick: () => go(page) },
      el('span', { class: 'qrs-pill-i' }, icon(ic)), el('span', { class: 'qrs-pill-t' }, label), el('span', { class: 'qrs-pill-n' }, String(count[page])));
    return el('aside', { class: 'qrs-side' },
      el('div', { class: 'qrs-sh' }, el('button', { type: 'button', class: 'qrs-home', 'aria-label': 'Home', onclick: goHome }, icon('home')), appArt(), el('h2', { id: 'qr-studio-title', class: 'qrs-studio', tabindex: '-1' }, 'Studio')),
      el('nav', { class: 'qrs-pills', 'aria-label': 'QR types' }, pill('table', 'table', 'Table QRs'), pill('takeaway', 'bag', 'Takeaway QR'), pill('menu', 'menu', 'Menu QR'), pill('event', 'event', 'Event QRs'),
        // (Menu design: under it the template in use, "Pick a template" until there is one: Update Pack 7, B3)
        el('button', { type: 'button', class: `qrs-pill two${view.page === 'design' ? ' on' : ''}`, 'aria-current': view.page === 'design' ? 'page' : null, onclick: () => go('design') }, el('span', { class: 'qrs-pill-i' }, icon('palette')),
          el('span', { class: 'qrs-pill-t' }, 'Menu design', el('small', {}, tplOf(design.template)?.name || 'Pick a template')))),
      orderingCard(st));
  }
  const pauseBtn = (off = false) => btn('qrs-cbtn', 'Pause for a while', () => openPop('pause'), 'pause', { off });
  const untilWords = until => (daysApart(Date.now(), until) === 0 ? clock(until) : openingWords(until, true));
  // The QR ordering card (sidebar, bottom): the switch, where it stands, and what can be done
  function orderingCard(st) {
    const on = st.state === 'on' || st.state === 'late';
    let cls = '', line, text, buttons;
    const sw = el('button', { type: 'button', class: `qrs-switch${on ? ' on' : ''}`, role: 'switch', 'aria-checked': String(on), 'aria-label': 'QR ordering', onclick: () => switchTapped(st), ...(st.state === 'auto' ? { 'aria-disabled': 'true' } : {}) }, el('span'));
    // (See devices all the time QR ordering is on, in QS46's place, so it is always there to tap (owner, 15 Nov 2026):
    // with every step working it shows them all green; on mobile data or with a kitchen printer down, how the orders get
    // through (QS45, QS47))
    const devices = on ? btn('qrs-cbtn plain', 'See devices', () => openPop('devices')) : null;
    if (st.state === 'on') { line = el('b', { class: 'ok' }, st.lastB ? `On · last orders before the break ${clock(st.lastB)}` : `On · last orders ${clock(st.last ?? st.h.to)}`); text = 'Follows your business hours. Table and Takeaway QRs take paid orders; the Menu QR always works.'; buttons = [devices, pauseBtn()]; }
    else if (st.state === 'late') { line = el('b', { class: 'ok' }, `On · turned on${byWho(st.late.by)} at ${clock(st.late.at)}`); text = 'Turned on by hand outside business hours, so it stays on until someone turns it off.'; buttons = [devices, pauseBtn(true)]; }
    else if (st.state === 'paused') { line = el('b', { class: 'warn' }, `Paused until ${untilWords(st.off.until)}`); text = 'Customers can see the menu but can’t order.'; buttons = [btn('qrs-cbtn', 'Resume now', resume, 'send')]; }
    else if (st.state === 'hand') { line = el('b', { class: 'warn' }, `Off until turned on${st.off.by ? ` ·${byWho(st.off.by)}` : ''} at ${clock(st.off.at)}`); text = 'Turned off by hand, so it stays off until someone turns it on. Customers can see the menu but can’t order.'; buttons = [btn('qrs-cbtn', 'Turn on', resume, 'send')]; }
    else if (st.state === 'auto') { cls = ' auto'; line = el('b', { class: 'bad' }, `Paused · ${REASONS[st.auto.reason].card}`); text = `Paused by itself at ${clock(st.auto.since)}. It turns back on by itself.`; buttons = [btn('qrs-cbtn plain', 'See devices', () => openPop('devices')), pauseBtn()]; }
    else {
      const c = st.closed, next = nextOpening(Date.now());
      // "Business hours 11:00 AM – 3:30 PM, 7:00 PM – 11:00 PM · last orders 10:30 PM." (QS48)
      const hoursLine = key => { const h = hoursOn(key); return h ? `Business hours ${hoursText(key)} · last orders ${clock(lastOrderOn(key) ?? h.to)}.` : ''; };
      const opens = next ? ` Opens ${openingWords(next.at, true)}.` : '';
      if (c.why === 'weekly') { line = el('b', {}, `Closed today${next ? ` · opens ${openingWords(next.at, true, true)}` : ''}`); text = `${WEEKDAYS[new Date(Date.now()).getDay()]} is your weekly off in business hours.`; }
      else if (c.why === 'last') { line = el('b', {}, `Closed · last orders were ${clock(c.last)}`); text = `${hoursLine(c.key)}${opens}`; }
      else if (c.why === 'lastbreak') { line = el('b', {}, `Closed · last orders before the break were ${clock(c.last)}`); text = `${hoursLine(c.key)}${opens}`; }
      else if (c.why === 'break') { line = el('b', {}, `Closed for a break${next ? ` · opens ${clock(next.at)}` : ''}`); text = hoursLine(c.key); }
      else { line = el('b', {}, `Closed${next ? ` · opens ${openingWords(next.at, true)}` : ''}`); text = hoursLine(next ? next.key : c.key); }
      buttons = [pauseBtn(true)];
    }
    return el('section', { class: `qrs-ord${cls}`, 'aria-label': 'QR ordering' }, el('div', { class: 'qrs-ord-top' }, el('h3', {}, 'QR ordering'), sw), el('p', { class: 'qrs-ord-line' }, line), el('p', { class: 'qrs-ord-text' }, text), el('div', { class: 'qrs-ord-btns' }, buttons));
  }

  // The banner under a page's line while QR ordering isn't taking orders (I1, I3); the Menu QR's own (green)
  function bannerEl(st, page) {
    if (st.state === 'on' || st.state === 'late') return null;
    if (page === 'menu') return el('div', { class: 'qrs-banner good', role: 'status' }, el('span', { class: 'qrs-bn-i' }, icon('tick')),
      el('div', {}, el('b', {}, 'Menu QR still works'), el('span', {}, `QR ordering is ${st.state === 'closed' ? 'closed' : 'paused'}, but customers can still see the menu and prices.`)));
    let cls, ic, title, text, action = null;
    if (st.state === 'paused') { cls = 'warn'; ic = el('span', { class: 'qrs-bn-i' }, icon('pausebn')); title = `QR ordering paused until ${untilWords(st.off.until)}`; text = `Customers see the menu with “${CUSTOMER_PAUSED}” Paid orders still go to the kitchen.`; action = btn('qrs-bn-btn', 'Resume now', resume, 'send'); }
    else if (st.state === 'hand') { cls = 'warn'; ic = el('span', { class: 'qrs-bn-i' }, icon('pausebn')); title = `QR ordering off until turned on · turned off${byWho(st.off.by)} at ${clock(st.off.at)}`; text = `Stays off until someone turns it on. Customers see the menu with “${CUSTOMER_PAUSED}”`; action = btn('qrs-bn-btn', 'Turn on', resume, 'send'); }
    else if (st.state === 'auto') { cls = 'bad'; ic = el('span', { class: 'qrs-bn-i' }, el('span', { class: 'qrs-bn-x' }, '!')); title = `QR ordering paused · ${REASONS[st.auto.reason].banner}`; text = `Paused by itself at ${clock(st.auto.since)} · turns back on by itself. Customers see “${CUSTOMER_PAUSED}”`; action = btn('qrs-bn-btn', 'See devices', () => openPop('devices')); }
    else {
      const c = st.closed, next = nextOpening(Date.now());
      cls = 'shut'; ic = el('span', { class: 'qrs-bn-i' }, icon('clock')); text = 'Turns on by itself at opening time.';
      title = c.why === 'weekly' ? `QR ordering closed today${next ? ` · opens ${openingWords(next.at, false, true)}` : ''}` : c.why === 'last' ? `QR ordering closed · last orders were at ${clock(c.last)}`
        : c.why === 'lastbreak' ? `QR ordering closed · last orders before the break were at ${clock(c.last)}` : c.why === 'break' ? `QR ordering closed for a break${next ? ` · opens ${openingWords(next.at)}` : ''}`
        : `QR ordering closed${next ? ` · opens ${openingWords(next.at)}` : ''}`;
    }
    return el('div', { class: `qrs-banner ${cls}`, role: 'status' }, ic, el('div', {}, el('b', {}, title), el('span', {}, text)), action);
  }

  // ---------- the pages ----------
  const headEl = (title, help, tools, cls = '') => el('header', { class: 'qrs-head' }, el('div', { class: 'qrs-h' }, el('h1', {}, title), help), el('div', { class: `qrs-tools${cls ? ` ${cls}` : ''}` }, tools));

  // Table QRs (QS1, QS16–QS19, QS35–QS43)
  function tablePage(st) {
    const { areas, tables } = floor(), picking = Boolean(view.picked);
    if (view.area !== 'all' && !areas.some(a => a.id === view.area)) view.area = 'all';
    const area = areas.find(a => a.id === view.area) || null;
    const inArea = t => !area || t.area === area.id;
    const withQr = tables.filter(t => qrOfTable(t.id)), anyQr = withQr.length > 0;
    const shown = tables.filter(inArea), missing = shown.filter(t => !qrOfTable(t.id));
    const q = view.search.trim().toLowerCase();
    const cards = shown.filter(t => qrOfTable(t.id) && (!q || tableLabel(t.name).toLowerCase().includes(q) || t.name.toLowerCase().includes(q)));
    const pickedCount = picking ? view.picked.size : 0;
    const tools = picking
      ? [btn('del', 'Delete', () => openPop('delete-many'), 'trash', { off: !pickedCount || !online(), why: !online() ? 'Needs internet' : '', showWhy: true }), btn('', 'Cancel', stopPicking),
        btn('', 'Print', () => printQrs(pickedRecords()), 'print', { off: !pickedCount }), btn('blue', 'Send', () => openPop('send', { ids: [...view.picked] }), 'send', { off: !pickedCount || !online(), why: !online() ? 'Needs internet' : '' })]
      : [btn('line', 'Menu by area', openByArea, 'listcheck', { off: !areas.length }),
        btn('', 'Print all', () => printQrs(tables.map(t => qrOfTable(t.id)).filter(Boolean)), 'print', { off: !anyQr }),
        btn('', 'Send all', () => openPop('send', { ids: tables.map(t => qrOfTable(t.id)?.id).filter(Boolean), all: true }), 'send', { off: !anyQr || !online(), why: anyQr && !online() ? 'Needs internet' : '' })];
    const help = el('button', { type: 'button', class: `qrs-help${pop?.kind === 'help' ? ' on' : ''}`, 'aria-label': 'About Table QRs', 'aria-expanded': String(pop?.kind === 'help'), onclick: () => openPop('help') }, '?');
    const kids = [headEl('Table QRs', help, tools, picking ? 'pick' : ''), el('p', { class: 'qrs-line' }, 'One QR per table from your floor plan. Customers scan, order and pay. The KOT prints as Dine-in.'), bannerEl(st, 'table')];
    if (anyQr) {
      const chip = (id, label, n) => {
        const ticked = picking ? [...view.picked].filter(qid => { const r = records.find(x => x.id === qid); return r && (id === 'all' || tables.find(t => t.id === r.table)?.area === id); }).length : 0;
        return el('button', { type: 'button', class: `qrs-chip${view.area === id ? ' on' : ''}`, 'aria-pressed': String(view.area === id), onclick: () => { view.area = id; render(); } },
          el('span', {}, label), el('small', {}, String(n)), picking && id !== 'all' && ticked ? el('span', { class: 'qrs-chip-tick' }, String(ticked), icon('check')) : null);
      };
      const count = area ? `${area.name.toUpperCase()} · ${shown.filter(t => qrOfTable(t.id)).length} OF ${shown.length} HAVE A QR` : `${withQr.length} OF ${tables.length} HAVE A QR`;
      // (the chips scroll sideways when the Floor has more areas than fit, as the Floor's own tabs do; Search table and the
      // count stay where they are)
      kids.push(el('div', { class: 'qrs-chips' }, el('div', { class: 'qrs-chipline' }, chip('all', 'All', tables.length), areas.map(a => chip(a.id, a.name, a.tables.length))),
        el('label', { class: 'qrs-search' }, icon('search'), el('input', { type: 'search', placeholder: 'Search table', value: view.search, 'aria-label': 'Search table', autocomplete: 'off', oninput: e => { view.search = e.target.value; paintGrid(); } })),
        el('span', { class: 'qrs-count' }, count)));
    }
    const grid = el('div', { class: `qrs-grid${anyQr ? '' : ' first'}`, role: 'list' });
    if (!picking) {
      const allHave = !missing.length, every = area ? 'Every table here already has one' : 'Every table already has one';
      grid.append(
        el('button', { type: 'button', class: `qrs-tile one${allHave ? ' done' : ''}`, onclick: allHave ? null : () => openPop('create', { ids: [missing[0].id], one: true }), ...(allHave ? greyed('Create a table QR') : {}) },
          el('span', { class: 'qrs-tile-i' }, icon('plus')), el('b', {}, 'Create a table QR'), el('small', {}, allHave ? 'Every table already has one' : 'Pick one table from your floor')),
        el('button', { type: 'button', class: `qrs-tile all${allHave ? ' done' : ''}`, onclick: allHave ? null : () => openPop('create', { ids: missing.map(t => t.id) }), ...(allHave ? greyed('Create QRs for all tables') : {}) },
          el('span', { class: 'qrs-tile-i' }, icon('grid')), el('b', {}, 'Create QRs for all tables'), el('small', {}, allHave ? 'Every table already has one' : `Only tables without an active QR · ${missing.length}`)));
      void every;
    }
    if (anyQr) for (const t of cards) grid.append(tableCard(qrOfTable(t.id), t));
    else grid.append(firstInfo(tables.length));
    kids.push(el('div', { class: `qrs-scroll${anyQr ? '' : ' first'}` }, grid));
    // The bottom pill: the tables without a QR, every table has one, or how many are ticked
    if (picking) kids.push(el('div', { class: 'qrs-bpill picked', role: 'status' }, el('b', {}, `${pickedCount} selected`)));
    else if (missing.length) {
      const names = missing.map(t => tableLabel(t.name)), more = names.length > 6 ? names.length - 6 : 0;
      kids.push(el('div', { class: 'qrs-bpill', role: 'status' }, el('span', { class: 'qrs-bp-i' }, '!'), el('b', {}, `${missing.length} ${missing.length === 1 ? 'table' : 'tables'} without a QR`),
        el('span', { class: 'qrs-bp-names' }, names.slice(0, 6).join(', '), more ? ` +${more} more` : ''),
        el('button', { type: 'button', class: 'qrs-bp-go', onclick: () => openPop('create', { ids: missing.map(t => t.id) }) }, 'Create', icon('chevron'))));
    } else if (shown.length) kids.push(el('div', { class: 'qrs-bpill ok', role: 'status' }, el('span', { class: 'qrs-bp-i' }, icon('check')), el('b', {}, `All ${shown.length} ${area ? `${area.name} ` : ''}tables have a QR`)));
    return kids;
  }
  // The three cards under the tiles before the first table QR (QS17)
  function firstInfo(total) {
    return el('div', { class: 'qrs-first' },
      el('section', { class: 'qrs-info' }, el('h3', {}, 'Table QRs'), el('dl', {}, el('div', {}, el('dt', {}, 'Tables on your floor'), el('dd', {}, String(total))), el('div', {}, el('dt', {}, 'With a QR'), el('dd', {}, '0')), el('div', {}, el('dt', {}, 'Order type'), el('dd', {}, 'Dine-in')))),
      el('section', { class: 'qrs-info' }, el('h3', {}, 'Where to put it'), el('ul', {}, el('li', {}, 'On each table: a table card or a sticker'), el('li', {}, 'Each QR belongs to one table only'), el('li', {}, 'Not at the counter: use the Takeaway QR there'))),
      el('section', { class: 'qrs-info' }, el('h3', {}, 'What the customer gets'), el('ul', {}, el('li', {}, 'Menu → cart → pay, with the table already set'), el('li', {}, 'KOT prints as Dine-in the moment payment is confirmed'), el('li', {}, 'Help bell: waiter, water, bill, receipt; pay the table’s bill on the phone'))));
  }
  // A table's card in the grid: its QR with the number, the table's name and Active; a tag on top when it needs looking at
  function tableCard(r, t) {
    const picking = Boolean(view.picked), ticked = picking && view.picked.has(r.id), sel = !picking && view.selected === r.id;
    const renamed = renamedOf(r, t), quiet = quietOf(r);
    const tag = notPrinted(r) ? el('span', { class: 'qrs-tag blue' }, 'Not printed yet') : renamed ? el('span', { class: 'qrs-tag red' }, `Now ${tableLabel(t.name)} · reprint the card`) : quiet ? el('span', { class: 'qrs-tag red' }, `Not scanned in ${QUIET_DAYS} days · check it`) : null;
    const card = el('div', { class: `qrs-tcard${sel ? ' sel' : ''}${ticked ? ' ticked' : ''}${picking ? ' picking' : ''}`, role: 'listitem', tabindex: '0', 'data-id': r.id,
      'aria-label': `${tableLabel(t.name)}${picking ? (ticked ? ', selected' : ', not selected') : ''}`, 'aria-pressed': picking ? String(ticked) : null },
      tag, picking ? el('span', { class: `qrs-tick${ticked ? ' on' : ''}`, 'aria-hidden': 'true' }, ticked ? icon('check') : null) : null,
      el('span', { class: 'qrs-tqr' }, qrSvg(urlOf(r), r.name, KINDS.table.accent)),
      el('span', { class: 'qrs-tname' }, el('b', {}, tableLabel(t.name)), el('span', { class: 'qrs-active' }, el('i'), 'Active')));
    holdable(card, () => tapCard(r), () => holdCard(r));
    return card;
  }
  function paintGrid() {
    // (typing in Search table: only the grid changes, so the box keeps its letters and the keyboard stays)
    const old = root?.querySelector('.qrs-main .qrs-grid'); if (!old) return;
    const kids = tablePage(ordering()); const fresh = kids.find(k => k?.classList?.contains('qrs-scroll'))?.querySelector('.qrs-grid');
    if (fresh) old.replaceWith(fresh);
  }

  // Takeaway QR and Menu QR (QS2, QS3, QS2b, QS3b, QS32–QS34, QS50, QS51)
  function onePage(st, kind) {
    const r = qrOfKind(kind), has = Boolean(r), name = kind === 'takeaway' ? 'Takeaway QR' : 'Menu QR';
    const why = !online() ? 'Needs internet' : '';
    const tools = [btn('', 'Test scan', () => openPop('test', { id: r.id }), 'scan', { off: !has || !online(), why: has ? why : '' }), btn('tint', 'Reprint', () => printQrs([r]), 'print', { off: !has }),
      btn('', 'Send', () => openPop('send', { ids: [r.id] }), 'send', { off: !has || !online(), why: has ? why : '' }), btn('', 'Replace QR', () => openPop('replace', { id: r.id }), 'replace', { off: !has }),
      btn('del', 'Delete', () => openPop('delete', { id: r.id }), 'trash', { off: !has || !online(), why: has ? why : '', showWhy: true })];
    const line = kind === 'takeaway' ? 'For the counter, the door or the waiting area. Takeaway orders only, so nobody can order to a table from here.' : 'View only. Customers see the menu with prices; they can’t order from it. Works even while QR ordering is paused.';
    const s = has ? scanOf(r) : null;
    const rows = [['Status', has ? el('b', { class: 'ok' }, 'Active') : el('span', { class: 'muted' }, 'Not created yet')],
      ['Last scanned', has && s?.last ? `${cap(dayWord(s.last))}, ${clock(s.last)}${s.today ? ` · ${s.today} today` : ''}` : has ? 'Not scanned yet' : '—']];
    if (has) rows.push(['Created', dayMonth(r.replacedAt || r.createdAt)], ['Last printed', printedOf(r) ? dayMonth(printedOf(r)) : 'Not yet']);
    rows.push(kind === 'takeaway' ? ['Order type', 'Takeaway'] : ['Ordering', 'Off (view only)']);
    const where = kind === 'takeaway' ? ['At the counter and the entrance', 'In the waiting area', 'Not on tables: use the Table QRs there'] : ['Windows, flyers, the entrance', 'Social media and Google listing (send it to your email)', 'Anywhere ordering isn’t wanted'];
    const gets = kind === 'takeaway' ? ['Menu → cart → pay by UPI or card', 'Order and KOT print the moment payment is confirmed', 'Confirmation with order number, by SMS / WhatsApp too'] : ['The live menu: sold-out dishes greyed as “Sold out”, prices always current', 'No reprint needed when the menu or prices change'];
    const preview = has ? el('div', { class: 'qrs-big' }, cardEl(r))
      : el('div', { class: 'qrs-big' }, el('button', { type: 'button', class: `qrs-create k-${kind}`, style: `--accent:${KINDS[kind].accent}`, onclick: () => createOne(kind) },
        el('span', { class: 'qrs-create-i' }, icon('plus')), el('b', {}, `Create ${name}`), el('small', {}, kind === 'takeaway' ? 'One QR for takeaway orders' : 'One QR to view your menu')));
    return [headEl(name, null, tools), el('p', { class: 'qrs-line' }, line), bannerEl(st, kind),
      el('div', { class: 'qrs-one' }, preview, el('div', { class: 'qrs-facts' },
        el('section', { class: 'qrs-info rows' }, el('h3', {}, 'This QR'), el('dl', {}, rows.map(([a, b]) => el('div', {}, el('dt', {}, a), el('dd', {}, b))))),
        el('section', { class: 'qrs-info' }, el('h3', {}, 'Where to put it'), el('ul', {}, where.map(x => el('li', {}, x)))),
        el('section', { class: 'qrs-info' }, el('h3', {}, 'What the customer gets'), el('ul', {}, gets.map(x => el('li', {}, x)))),
        el('p', { class: 'qrs-note' }, el('b', {}, 'Reprint'), ' prints the same QR, in colour when the printer can; ', el('b', {}, 'Send'), ' sends a colour PDF. ', el('b', {}, 'Replace'), ' makes a new QR; the old one stops working.')))];
  }

  // Event QRs (Update Pack 6, D: EV1 none yet, EV2 one QR for the whole event picked, EV7 one per event table picked).
  // Two tabs right of the title (owner, 16 Nov 2026): Events, with New event and the events under LIVE NOW and UPCOMING,
  // and History, every event that has ended, newest first, by month; the one picked on the right. Before the first
  // event, EV1 as drawn (no tabs). Restaurant QRs and event QRs never pause each other (H1), so the restaurant's banners
  // aren't shown here.
  const info = (title, items) => el('section', { class: 'qrs-info' }, el('h3', {}, title), el('ul', {}, items.map(x => el('li', {}, x))));
  const noneEl = (title, text) => el('div', { class: 'qrs-evnone' }, icon('event'), el('b', {}, title), el('span', {}, text));
  const MONTH_NAMES = ['JANUARY', 'FEBRUARY', 'MARCH', 'APRIL', 'MAY', 'JUNE', 'JULY', 'AUGUST', 'SEPTEMBER', 'OCTOBER', 'NOVEMBER', 'DECEMBER'];
  function eventPage() {
    if (form) return formPage();
    const now = Date.now(), all = events.map(e => ({ e, s: evState(e, now) })), history = view.evTab === 'history';
    const by = { live: all.filter(x => x.s.state === 'live').sort((a, b) => a.e.start - b.e.start), upcoming: all.filter(x => x.s.state === 'upcoming').sort((a, b) => a.e.start - b.e.start),
      ended: all.filter(x => x.s.state === 'ended').sort((a, b) => b.s.at - a.s.at) };
    const listed = history ? by.ended : [...by.live, ...by.upcoming], sel = listed.find(x => x.e.id === view.evPick[view.evTab]) || listed[0] || null;
    view.evPick[view.evTab] = sel ? sel.e.id : null;
    const line = [el('p', { class: 'qrs-line' }, 'A QR for one event, with its own menu, prices, dates and times. It stops working by itself when the event ends.'),
      all.map(x => evBanner(x.e, x.s))];
    // (New event: step 1, details and tables or QR (EV3–EV3d), then the menu and the printers; Edit opens the same steps)
    const newBtn = el('button', { type: 'button', class: `qrs-evnew${sel ? '' : ' first'}`, onclick: () => openForm() },
      el('span', { class: 'qrs-evnew-i' }, icon('plus')), el('b', {}, 'New event'), el('small', {}, 'Name, dates, tables, menu'));
    const facts = () => el('div', { class: 'qrs-facts ev wide' },
      info('What an event QR does', ['Customers scan, order from the event menu and pay', 'Works only on the dates and times you set, even outside business hours; it can run over several days', 'Several events can run at once']),
      info('Tables and QRs', ['One QR per event table: use Floor tables or give event table numbers', 'Or one QR for the whole event: Dine-in + Takeaway, Takeaway only, or Menu only. Customers give name and phone']),
      info('The event menu', ['Add whole categories or single dishes, with their photos; change price, photo or printer for this event', 'Add event-only dishes; they end with the event', 'KOTs print as EVENT; orders show in Orders and every total']));
    if (!all.length) return [headEl('Event QRs', null, null), line,
      el('div', { class: 'qrs-ev' }, el('div', { class: 'qrs-evlist' }, newBtn, noneEl('No events yet', 'Create one for a festival, a brunch, a party or a wedding.')), facts())];
    const tab = (id, label, n) => el('button', { type: 'button', role: 'tab', class: `qrs-chip qrs-evtab${view.evTab === id ? ' on' : ''}`, 'aria-selected': String(view.evTab === id),
      onclick: () => { if (view.evTab !== id) { view.evTab = id; view.evAvail = null; render(); } } }, el('span', {}, label), el('small', {}, String(n)));
    const tabs = el('div', { class: 'qrs-evtabs', role: 'tablist', 'aria-label': 'Events or history' }, tab('events', 'Events', by.live.length + by.upcoming.length), tab('history', 'History', by.ended.length));
    // (Update Pack 7: the buttons take the whole header, Availability being one more, so the tabs head the list)
    if (!sel) return [headEl('Event QRs', null, null), line, history
      ? el('div', { class: 'qrs-ev' }, el('div', { class: 'qrs-evlist history' }, tabs, noneEl('No past events yet', 'Events move here by themselves when they end.')))
      : el('div', { class: 'qrs-ev' }, el('div', { class: 'qrs-evlist' }, tabs, newBtn, noneEl('No live or upcoming events', 'Create one for a festival, a brunch, a party or a wedding.')), facts())];
    // (History: one label a month, "NOVEMBER 2026", by when each event ended)
    const groups = history ? by.ended.reduce((out, x) => { const d = new Date(x.s.at), label = `${MONTH_NAMES[d.getMonth()]} ${d.getFullYear()}`;
      if (out.at(-1)?.[0] !== label) out.push([label, []]); out.at(-1)[1].push(x); return out; }, [])
      : [['LIVE NOW', by.live], ['UPCOMING', by.upcoming]].filter(([, l]) => l.length);
    const list = el('div', { class: `qrs-evlist${history ? ' history' : ''}` }, tabs, history ? null : newBtn,
      el('div', { class: 'qrs-evscroll' }, groups.map(([label, l]) => [el('p', { class: 'qrs-evlab' }, label), l.map(x => eventCard(x.e, x.s, x === sel))])));
    const avail = view.evAvail === sel.e.id && sel.s.state === 'live';
    return [headEl('Event QRs', null, eventTools(sel.e, sel.s)), line,
      el('div', { class: 'qrs-ev' }, list, avail ? availPanel(sel.e) : sel.e.qrs === 'tables' ? tablesPanel(sel.e, sel.s) : wholePanel(sel.e, sel.s))];
  }
  // An event paused by itself (EV9): why, since when, what its customers see; See devices
  function evBanner(e, s) {
    const a = evPause(e, s); if (!a) return null;
    return el('div', { class: 'qrs-banner bad ev', role: 'status' }, el('span', { class: 'qrs-bn-i' }, el('span', { class: 'qrs-bn-x' }, '!')),
      el('div', {}, el('b', {}, `${e.name} paused · ${EV_REASONS[a.reason].status}`),
        el('span', {}, `Paused by itself at ${clock(a.since)} · turns back on by itself. Event customers see “${CUSTOMER_PAUSED}” Your restaurant QRs are not affected.`)),
      btn('qrs-bn-btn', 'See devices', () => openPop('devices', { event: e.id })));
  }
  // An event in the list: its tile, name, dates, QRs and orders, and where it stands (Live, Paused, Starts Fri, Ended)
  function eventCard(e, s, on) {
    const chip = s.state === 'ended' ? el('span', { class: 'qrs-evchip ended' }, 'Ended') : s.state === 'upcoming' ? el('span', { class: 'qrs-evchip soon' }, `Starts ${dayWords(e.start)}`)
      : evPause(e, s) ? el('span', { class: 'qrs-evchip bad' }, 'Paused') : s.open ? el('span', { class: 'qrs-evchip live' }, el('i'), 'Live') : el('span', { class: 'qrs-evchip soon' }, `Opens ${daysApart(Date.now(), s.next) === 0 ? clock(s.next) : dayWords(s.next)}`);
    // (the chip keeps its own column on the right: the lines wrap before it, as EV2)
    return el('button', { type: 'button', class: `qrs-evcard${on ? ' on' : ''}${s.state === 'ended' ? ' ended' : ''}`, 'aria-pressed': String(on), onclick: () => { view.evPick[view.evTab] = e.id; if (view.evAvail !== e.id) view.evAvail = null; render(); } },
      el('span', { class: 'qrs-evcard-i' }, icon('event')),
      el('span', { class: 'qrs-evcard-t' }, el('b', {}, e.name), el('span', { class: 'qrs-evcard-d' }, datesText(e)), el('small', {}, infoLine(e))), chip);
  }
  // The buttons for the event picked (EV2, EV7): End now is off before it starts and after it ends; Delete is off once
  // it has had an order, so takings never disappear (greyed, never hidden). End now and Delete need the internet, as
  // Delete QR: the cloud keeps which codes work. One QR for the whole event can be replaced as the Takeaway QR (owner,
  // 16 Nov 2026: between Send and Edit); an event table's QR, from its card. Once it has ended (History), only Delete
  // can be used. See devices (owner, 17 Nov 2026: its own button, on Event QRs only, as the QR ordering card's) shows the
  // event's own path (EV10, EV11) while it takes orders; before it starts, between its days, after it ends and for Menu
  // only, greyed. Availability (Update Pack 7, EV12) opens the event's dish availability in place of its panel, and
  // closes it; greyed but there before the event starts, and once it has ended.
  function eventTools(e, s) {
    const why = !online() ? 'Needs internet' : '', tables = e.qrs === 'tables', had = hasOrders(e), live = s.state === 'live', ended = s.state === 'ended';
    const ordering = live && s.open && (tables || e.mode !== 'menu');
    return [btn('', 'Test scan', () => openPop('test', { event: e.id }), 'scan', { off: ended || (tables && !eventTables(e).length) || !online(), why: ended ? '' : why }),
      btn('', 'See devices', () => openPop('devices', { event: e.id }), 'monitor', { off: !ordering }),
      btn('tint', tables ? 'Print all' : 'Reprint', () => printEvent(e), 'print', { off: ended || (tables && !eventTables(e).length) }),
      btn('', tables ? 'Send all' : 'Send', () => openPop('send', { event: e.id }), 'send', { off: ended || (tables && !eventTables(e).length) || !online(), why: ended ? '' : why }),
      tables ? null : btn('', 'Replace QR', () => openPop('replace-event', { event: e.id }), 'replace', { off: ended }),
      btn(view.evAvail === e.id && live ? 'tint' : '', 'Availability', () => { view.evAvail = view.evAvail === e.id ? null : e.id; render(); }, 'check', { off: !live, pressed: live ? String(view.evAvail === e.id) : null }),
      btn('', 'Edit', () => openForm(e), 'edit', { off: ended }),
      btn('del', 'End now', () => openPop('end', { event: e.id }), 'stop', { off: !live || !online(), why: live ? why : '', showWhy: true }),
      btn('del', 'Delete', () => openPop('delete-event', { event: e.id }), 'trash', { off: had || !online(), why: had ? '' : why, showWhy: true })];
  }
  // Where it stands, in This event's first row
  function statusEl(e, s) {
    const now = Date.now();
    if (s.state === 'upcoming') return el('b', { class: 'soon' }, `Starts ${weekdayDate(e.start)}, ${clock(e.start)}`);
    if (s.state === 'ended') return el('span', { class: 'muted' }, s.early ? `Ended ${daysApart(s.at, now) === 0 ? 'today' : weekdayDate(s.at)}, ${clock(s.at)}${byWho(e.endedBy)}` : `Ended ${weekdayDate(s.at)}, ${clock(s.at)}`);
    if (!s.open) return el('b', { class: 'soon' }, `Opens ${dayWords(s.next)}, ${clock(s.next)}`);
    const a = evPause(e, s); if (a) return el('b', { class: 'bad' }, `Paused · ${EV_REASONS[a.reason].status}`);
    return el('b', { class: 'ok' }, s.last ? `Live · ends ${inWords(s.until - now)}` : `Live · open until ${clock(s.until)}`);
  }
  // "12 dishes · 10 from your menu · 2 event-only"
  function menuWords(e) {
    const mine = Array.isArray(e.menu?.items) ? e.menu.items.length : 0, own = Array.isArray(e.menu?.own) ? e.menu.own.length : 0, n = mine + own;
    if (!n) return 'No dishes yet';
    return own && mine ? `${plural(n, 'dish', 'dishes')} · ${mine} from your menu · ${own} event-only` : own ? `${plural(own, 'event-only dish', 'event-only dishes')}` : `${plural(n, 'dish', 'dishes')} from your menu`;
  }
  const factsEl = (title, rows) => el('section', { class: 'qrs-info rows' }, el('h3', {}, title), el('dl', {}, rows.map(([a, b]) => el('div', {}, el('dt', {}, a), el('dd', {}, b)))));
  // One QR for the whole event picked (EV2): its card in the grey box; This event and When it ends
  function wholePanel(e, s) {
    const o = ordersOf(e), mode = MODES[e.mode] || MODES.both, menuOnly = e.mode === 'menu';
    const rows = [['Status', statusEl(e, s)], ['Dates and times', datesText(e)], ['QRs', 'One QR for the whole event'],
      ['Order type', menuOnly ? 'Menu only · no ordering' : `${mode.label} · name and phone`], ['Menu', menuWords(e)]];
    if (!menuOnly) rows.push(['KOTs go to', kotsWords(e)],
      ['Orders so far', o.n ? `${o.n} · ${rupees(o.kept)}` : 'None yet']);
    rows.push(['Created', `${dayMonth(e.createdAt)}${byWho(e.createdBy)}`]);
    const at = s.state === 'ended' ? s.at : e.end, when = daysApart(Date.now(), at) === 0 ? clock(at) : `${clock(at)} on ${weekdayDate(at)}`;
    const first = menuOnly ? (s.state === 'ended' ? `The QR stopped showing the menu at ${when}` : `The QR stops showing the menu at ${when} by itself`)
      : s.state === 'ended' ? `The QR stopped taking orders at ${when}` : `The QR stops taking orders at ${when} by itself`;
    return [el('div', { class: 'qrs-evbox' }, eventCardEl(e)),
      el('div', { class: 'qrs-facts ev' }, factsEl('This event', rows), info('When it ends', [first, 'Customers who scan later see “This event has ended.”', 'Delete is off once an event has orders, so takings never disappear']))];
  }
  // ---------- A live event's dish availability (Update Pack 7, K1: EV12) ----------
  // One switch per dish on the event's menu, Available or Sold out. Only this event changes: the regular menu and the
  // Availability app are untouched. Customers see "Sold out" on that dish and can't add it. Kept on the event as
  // soldOut { ‹dish id›: { at, by } } (a dish from the menu by its id, an event-only dish by its own), synced with it:
  // each dish merges on its own, so two tablets switching different dishes keep both.
  // The event's dishes as its menu has them (EV4): category by category in the menu's order, the dishes from the menu
  // then the event-only ones; an event-only dish whose category is gone comes last.
  function evDishes(e) {
    const picked = new Set((Array.isArray(e.menu?.items) ? e.menu.items : []).map(i => (typeof i === 'string' ? i : i?.id)).filter(id => typeof id === 'string'));
    const own = (Array.isArray(e.menu?.own) ? e.menu.own : []).filter(d => d && typeof d.id === 'string'), cats = menuCats(), out = [];
    for (const c of cats) {
      for (const i of c.items) if (picked.has(i.id)) out.push({ key: i.id, name: i.name, cat: c.name, own: false });
      for (const d of own) if (d.cat === c.id) out.push({ key: d.id, name: d.name, cat: c.name, own: true });
    }
    for (const d of own) if (!cats.some(c => c.id === d.cat)) out.push({ key: d.id, name: d.name, cat: '', own: true });
    return out;
  }
  const soldOutOf = e => (e.soldOut && typeof e.soldOut === 'object' && !Array.isArray(e.soldOut) ? e.soldOut : {});
  function setSoldOut(e, key, out) {
    const map = { ...soldOutOf(e) };
    if (out) map[key] = { at: Date.now(), by: who() }; else delete map[key];
    e.soldOut = map; storeEvents();
  }
  function availPanel(e) {
    const dishes = evDishes(e), out = soldOutOf(e), n = dishes.filter(d => out[d.key]).length;
    const row = d => {
      const off = Boolean(out[d.key]);
      return el('div', { class: `qrs-avrow${off ? ' out' : ''}`, role: 'listitem' }, dishThumb('av'),
        el('div', { class: 'qrs-avt' }, el('b', {}, el('span', {}, d.name), off ? el('em', {}, 'Sold out') : null), el('span', {}, d.own ? (d.cat ? `Event-only · ${d.cat}` : 'Event-only') : d.cat)),
        el('span', { class: 'qrs-avw' }, off ? 'Sold out' : 'Available'),
        el('button', { type: 'button', class: `qrs-switch teal${off ? '' : ' on'}`, role: 'switch', 'aria-checked': String(!off), 'aria-label': `${d.name} available`, onclick: () => setSoldOut(e, d.key, !off) }, el('span')));
    };
    const can = e.qrs === 'tables' || e.mode !== 'menu';
    return el('div', { class: 'qrs-avail' },
      el('div', { class: 'qrs-avhead' }, el('div', {}, el('b', {}, `${e.name} · dish availability`), el('span', {}, 'Turn a dish off when it runs out. Only this event changes; your regular menu and Availability stay as they are.')),
        n ? el('span', { class: 'qrs-avn' }, `${n} sold out`) : null),
      dishes.length ? el('div', { class: 'qrs-avlist', role: 'list', 'aria-label': 'Dishes on this event' }, dishes.map(row)) : noneEl('No dishes on this event', 'Its menu has none.'),
      el('p', { class: 'qrs-avnote' }, `Customers see “Sold out” on that dish${can ? ' and can’t add it' : ''}. Turn it back on any time. ${plural(dishes.length, 'dish', 'dishes')} on this event.`));
  }
  // One QR per event table picked (EV7): what it is, then its tables' QRs with their numbers. Tapping a table's card
  // opens its own Reprint · Send · Replace QR · Delete, as a table QR's (owner, 16 Nov 2026); not once the event has ended.
  function tablesPanel(e, s) {
    const tables = eventTables(e), now = Date.now(), ended = s.state === 'ended';
    const hour = t => { const d = new Date(t); return d.getMinutes() ? clock(t) : `${d.getHours() % 12 || 12} ${d.getHours() < 12 ? 'AM' : 'PM'}`; };
    const sub = s.state === 'upcoming' ? el('span', {}, `Starts ${dayWords(e.start)} ${hour(e.start)}`) : ended ? el('span', { class: 'muted' }, 'Ended')
      : s.open ? el('span', { class: 'live' }, el('i'), 'Live') : el('span', {}, `Opens ${daysApart(now, s.next) === 0 ? '' : `${dayWords(s.next)} `}${hour(s.next)}`);
    const opens = t => (ended ? {} : { tabindex: '0', 'aria-label': eventTableLabel(t), onclick: () => openPop('etable', { event: e.id, table: t.id }),
      onkeydown: ev => { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); openPop('etable', { event: e.id, table: t.id }); } } });
    // (Update Pack 9, D2: the Floor tables that keep their own Table QR, which shows the event menu from 1 hour before)
    const own = evAllTables(e).filter(t => t.own).map(t => tableMark(t));
    return el('div', { class: 'qrs-evtables' },
      el('div', { class: 'qrs-evhead' }, el('div', {}, el('b', {}, e.name), el('span', {}, `${datesText(e, true)} · Order type: Event`)),
        el('span', { class: 'qrs-evhead-chip' }, `${tablesWords(e)} · ${plural(tables.length, 'QR')}`)),
      own.length ? el('p', { class: 'qrs-evown' }, el('b', {}, `Table ${runsText(own)}`), ` ${own.length === 1 ? 'keeps its' : 'keep their'} own QR: from 1 hour before the event it shows the event menu`) : null,
      el('div', { class: 'qrs-evgrid', role: 'list' }, tables.map(t => el('div', { class: `qrs-etcard${ended ? '' : ' tap'}`, role: 'listitem', ...opens(t) },
        el('span', { class: 'qrs-etqr' }, qrSvg(`https://${HOST}/${t.path}`, tableMark(t), KINDS.event.accent)), el('b', {}, eventTableLabel(t)), sub.cloneNode(true)))));
  }
  // (an event table's number on its QR: a Floor table's name as Floor has it now)
  const tableMark = t => String(t.floor ? floor().tables.find(x => x.id === t.floor)?.name ?? t.name : t.name);
  const brandEl = () => { const restaurant = window.RestroRestaurantName?.value || '', logo = (Array.from(restaurant.trim())[0] || 'R').toLocaleUpperCase('en-IN');
    return el('div', { class: 'qrs-card-brand' }, el('span', { class: 'qrs-card-logo' }, logo), el('span', { class: 'qrs-card-name' }, restaurant)); };
  // One QR for the whole event: its card (EV2), drawn as the Takeaway card, in teal, with the event's dates and line. An
  // event table's (t): as EV3's card preview, its hours on top, "Event table 3" with its number on the QR, the event and
  // its days, "Scan, order and pay. Your food comes to your table." (printed the same way)
  function eventCardEl(e, t = null) {
    const mode = MODES[e.mode] || MODES.both, link = `${HOST}/${t ? t.path : e.path}`, title = t ? eventTableLabel(t) : e.name || 'Event name', w = t ? tableWords(e) : null;
    return el('div', { class: `qrs-card k-event${t ? ' k-etable' : ''}`, style: `--accent:${KINDS.event.accent}`, role: 'img', 'aria-label': `${title} card: ${link}` },
      brandEl(), el('div', { class: 'qrs-card-head' }, t ? w.heading : mode.heading), qrSvg(`https://${link}`, t ? tableMark(t) : null, KINDS.event.accent, 'qrs-card-qr'),
      el('div', { class: 'qrs-card-title' }, icon('event', 'qrs-card-ti'), el('span', {}, title)), el('div', { class: 'qrs-card-date' }, t ? w.date : datesText(e)),
      el('div', { class: 'qrs-card-text' }, t ? w.text : mode.line), el('div', { class: 'qrs-card-rule' }), el('div', { class: 'qrs-card-type' }, 'QR not scanning? Type this link'),
      el('div', { class: 'qrs-card-link' }, icon('link'), linkWords(link)));
  }
  // ---------- New event, step 1 (Update Pack 6, E: EV3, EV3b, EV3c, EV3d): details, and its tables or its one QR ----------
  // The draft while the form is open: name; start and end (ms); daily ("Open only these hours each day", shown once it
  // runs over more than a day, on as EV3; its two times are the start's and the end's); qrs 'tables' | 'whole'; its
  // tables (Update Pack 9, D1), both starting empty: from 'floor' (picks: the Floor tables picked on the Floor, EVT2;
  // cancel: { ‹table id›: [booking ids] } the bookings to cancel on them, at Create event) or 'event' (temporary numbers:
  // names { prefix, start, count }, EVT4); mode 'both' | 'takeaway' | 'menu'; the codes its QRs will get (on the card
  // preview); pick: the field whose picker is open; cal: the month its calendar shows. Then step 2, the menu (EV4–EV6:
  // menu), and step 3, the printers (EV8: prn); Create event keeps the event (nothing is kept before).
  let form = null;
  const HOUR = 36e5;
  // Edit (Update Pack 6, D: one of an event's buttons; greyed once it has ended): the event's own steps (Update Pack 6,
  // E–G: EV3–EV8; Update Pack 9, D: EVT1–EVT4) filled in from the event, titled "Edit event", with Save changes in place
  // of Create event. The event keeps its QRs: its whole-event QR and every table it keeps stay as printed (code, link,
  // when printed or sent); only tables added get new QRs, and a table taken off loses its event QR. edit: the event's
  // id; had: its tables' QRs by key (a Floor table's id, or "n:‹name›" for a temporary number); whole: its whole-event
  // QR's link.
  function openForm(e = null) {
    e = e && events.includes(e) ? e : null;
    if (!e && askTemplate()) return;
    const now = new Date(), start = new Date(now.getFullYear(), now.getMonth(), now.getDate(), now.getHours() + 1).getTime();
    form = { name: '', start, end: start + 4 * HOUR, daily: true, qrs: 'tables', from: 'floor', picks: [], cancel: {}, names: { prefix: '', start: '1', count: '' },
      mode: 'both', code: null, codes: new Map(), pick: null, cal: null, step: 1, menu: { picked: new Set(), changes: new Map(), own: [], cat: null } };
    if (e) {
      const tables = e.qrs === 'tables' && Array.isArray(e.tables) ? e.tables.filter(t => t && typeof t === 'object') : [], temp = e.tablesFrom === 'event';
      const keyOf = t => (temp ? `n:${t.name}` : t.floor), had = new Map(), codes = new Map();
      for (const t of tables) if (typeof t.code === 'string' && keyOf(t)) { had.set(keyOf(t), t); codes.set(keyOf(t), t.code); }
      const items = Array.isArray(e.menu?.items) ? e.menu.items.map(i => (typeof i === 'string' ? { id: i } : i)).filter(i => i && typeof i.id === 'string') : [];
      Object.assign(form, { edit: e.id, name: String(e.name || ''), start: e.start, end: e.end, daily: e.end - e.start > DAY ? Boolean(e.daily) : true,
        qrs: e.qrs === 'whole' ? 'whole' : 'tables', from: temp ? 'event' : 'floor', picks: temp ? [] : tables.map(t => t.floor).filter(id => typeof id === 'string'),
        names: temp ? namesFrom(tables) : form.names, mode: MODES[e.mode] ? e.mode : 'both', codes, had,
        code: e.qrs === 'whole' && typeof e.code === 'string' ? e.code : null, whole: e.qrs === 'whole' && typeof e.path === 'string' ? e.path : null,
        menu: { picked: new Set(items.map(i => i.id)), cat: null,
          changes: new Map(items.map(i => [i.id, { ...(i.price != null ? { price: i.price } : {}), ...(Array.isArray(i.printers) ? { printers: [...i.printers] } : {}), ...(i.photo ? { photo: i.photo } : {}) }]).filter(([, c]) => Object.keys(c).length)),
          own: (Array.isArray(e.menu?.own) ? e.menu.own : []).filter(d => d && typeof d.id === 'string').map(d => ({ ...d, printers: Array.isArray(d.printers) ? [...d.printers] : [] })) } });
    }
    if (!form.code) form.code = newCode();
    pop = null; render(); loadKitchen();
  }
  // (an event's temporary numbers back as the Names card had them: "W1" … "W30" → prefix W, from 1, 30)
  function namesFrom(tables) {
    const m = /^(.*?)(\d+)$/.exec(String(tables[0]?.name || ''));
    return m ? { prefix: m[1], start: String(Number(m[2])), count: String(tables.length) } : { prefix: '', start: '1', count: String(tables.length || '') };
  }
  function closeForm() { form = null; render(); }
  const multiDay = () => form.end - form.start > DAY;
  const formCodes = () => (form ? [form.code, ...form.codes.values()].filter(Boolean) : []);
  const codeFor = key => { if (!form.codes.has(key)) form.codes.set(key, newCode()); return form.codes.get(key); };
  // Its tables as they will be (Update Pack 9, D1, D2): the Floor tables picked, in the Floor's order (one that has a Table
  // QR keeps it: own, no code; the others get a new event QR card), or the temporary numbers ("W1" … "W30")
  function formTables() {
    const path = (name, code) => `${slug()}/E${String(name).replace(/[^A-Za-z0-9]+/g, '')}-${code}`;
    // (Edit: a table the event had keeps its QR as printed, its code, its link and when it was printed or sent)
    const qr = (key, name) => { const o = form.had?.get(key); if (o) { const { own, ...rest } = o; return rest; } const code = codeFor(key); return { code, path: path(name, code) }; };
    if (form.from === 'floor') {
      const picked = new Set(form.picks);
      return floor().tables.filter(t => picked.has(t.id)).map(t => (qrOfTable(t.id) ? { id: t.id, name: t.name, floor: t.id, own: true }
        : { ...qr(t.id, t.name), id: t.id, name: t.name, floor: t.id }));
    }
    return tempNames().map((name, i) => ({ ...qr(`n:${name}`, name), id: `n${i + 1}`, name }));
  }
  // The temporary numbers (EVT4): the prefix as typed (up to 6), from the number to start at, how many (1–99)
  function namesOf(n) {
    const prefix = String(n.prefix || '').replace(/\s+/g, ' ').trim().slice(0, 6), from = /^\d{1,4}$/.test(String(n.start).trim()) ? Number(n.start) : NaN, count = /^\d{1,2}$/.test(String(n.count).trim()) ? Number(n.count) : NaN;
    return { prefix, from, count, ok: Number.isFinite(from) && Number.isFinite(count) && count > 0 };
  }
  const tempNames = () => { const p = namesOf(form.names); return p.ok ? Array.from({ length: p.count }, (_, i) => `${p.prefix}${p.from + i}`) : []; };
  // "9, 10, 11, 13"; 4 or more numbers in a row: "51 – 56" (EVT3)
  function runsText(names) {
    const out = [], num = x => /^\d+$/.test(x);
    for (let i = 0; i < names.length;) {
      let j = i; while (j + 1 < names.length && num(names[j]) && num(names[j + 1]) && Number(names[j + 1]) === Number(names[j]) + 1) j++;
      if (j - i >= 3) { out.push(`${names[i]} – ${names[j]}`); i = j + 1; } else { out.push(names[i]); i++; }
    }
    return out.join(', ');
  }
  const formEvent = () => ({ name: form.name.trim(), start: form.start, end: form.end, daily: multiDay() && form.daily, qrs: form.qrs, mode: form.mode, path: form.whole || `${slug()}/${KINDS.event.prefix}-${form.code}` });
  // What stops Next: no name; it ends before it starts, or its end has passed; no table
  function formProblem() {
    if (!form.name.trim()) return { what: 'name' };
    if (form.end <= form.start) return { what: 'time', text: 'It ends before it starts' };
    if (form.end <= Date.now()) return { what: 'time', text: 'That end time has passed' };
    if (form.qrs === 'tables' && !formTables().length) return { what: 'tables', text: 'Pick at least one table' };
    return null;
  }
  // "Fri 13, Sat 14, Sun 15 Nov · closed in between"; over 4 days "Fri 13 – Tue 24 Nov · 12 days · closed in between";
  // off: "Open the whole time, Fri 6:00 PM to Sun 11:00 PM"
  function dailyWords() {
    const day3 = t => WEEKDAYS[new Date(t).getDay()].slice(0, 3);
    if (!form.daily) return `Open the whole time, ${day3(form.start)} ${clock(form.start)} to ${day3(form.end)} ${clock(form.end)}`;
    const days = sessions({ ...formEvent(), daily: true }).map(s => s.from);
    const words = days.length > 4 ? `${daysRange(days[0], days.at(-1))} · ${days.length} days`
      : days.map((t, i) => { const d = new Date(t), next = days[i + 1] ? new Date(days[i + 1]) : null; return `${day3(t)} ${d.getDate()}${!next || next.getMonth() !== d.getMonth() ? ` ${MONTHS[d.getMonth()]}` : ''}`; }).join(', ');
    return `${words} · closed in between`;
  }
  function formPage() {
    if (form.step === 2) return menuStepPage();
    if (form.step === 3) return printersStepPage();
    const f = form, multi = multiDay(), tables = f.qrs === 'tables', menuOnly = !tables && f.mode === 'menu', problem = formProblem();
    const next = btn('main', 'Next: choose the menu', nextStep); next.disabled = Boolean(problem);
    const line = el('p', { class: 'qrs-line' }, tables ? 'Step 1 of 3 · details and tables. Then the menu and the printers.' : menuOnly ? 'Step 1 of 2 · details and QR. Then the menu.' : 'Step 1 of 3 · details and QR. Then the menu and the printers.');
    const step = (n, label, on) => el('li', { class: `qrs-step${on ? ' on' : ''}`, 'aria-current': on ? 'step' : null }, el('span', {}, String(n)), el('b', {}, label));
    const joint = () => el('li', { class: 'qrs-step-line', 'aria-hidden': 'true' });
    const steps = el('ol', { class: 'qrs-steps', 'aria-label': 'Steps' }, step(1, 'Details', true), joint(), step(2, 'Menu'), menuOnly ? null : [joint(), step(3, 'Printers')]);
    const lab = text => el('p', { class: 'qrs-flab' }, text);
    // a date or time field; a tap opens its calendar or its wheels under it
    const field = (key, ic, text, off = false) => el('div', { class: 'qrs-fwrap' },
      el('button', { type: 'button', class: `qrs-field${f.pick === key ? ' on' : ''}`, disabled: off, 'aria-expanded': String(f.pick === key),
        onclick: () => { f.pick = f.pick === key ? null : key; if (f.pick?.endsWith('Day')) { const d = new Date(key === 'startDay' ? f.start : f.end); f.cal = `${d.getFullYear()}-${d.getMonth() + 1}`; } render(); } },
        icon(ic), el('span', {}, text)),
      f.pick === key ? (key.endsWith('Day') ? calendarEl(key) : wheelsEl(key)) : null);
    const name = el('input', { type: 'text', class: `qrs-input${f.name.trim() ? ' filled' : ''}`, value: f.name, maxlength: '60', placeholder: 'Name of the event', 'aria-label': 'Event name',
      autocapitalize: 'words', autocomplete: 'off', spellcheck: 'false', oninput: ev => { f.name = ev.target.value; ev.target.classList.toggle('filled', Boolean(f.name.trim())); paintForm(); } });
    const seg = (cls, opts, cur, set) => el('div', { class: `qrs-seg ${cls}`, role: 'radiogroup' }, opts.map(([id, label]) =>
      el('button', { type: 'button', role: 'radio', class: `qrs-seg-o${cur === id ? ' on' : ''}`, 'aria-checked': String(cur === id), onclick: () => { if (cur !== id) { set(id); f.pick = null; render(); } } }, label)));
    const left = [steps,
      lab('Event name'), name,
      el('div', { class: 'qrs-when' }, el('div', {}, lab('Starts'), el('div', { class: 'qrs-frow' }, field('startDay', 'cal', weekdayDate(f.start)), field('startTime', 'clock', clock(f.start)))),
        el('div', {}, lab('Ends'), el('div', { class: 'qrs-frow' }, field('endDay', 'cal', weekdayDate(f.end)), field('endTime', 'clock', clock(f.end))))),
      problem?.what === 'time' ? el('p', { class: 'qrs-ferr', role: 'alert' }, problem.text) : null,
      multi ? el('div', { class: `qrs-daily${f.daily ? '' : ' off'}` },
        el('button', { type: 'button', role: 'switch', class: `qrs-switch teal${f.daily ? ' on' : ''}`, 'aria-checked': String(f.daily), 'aria-label': 'Open only these hours each day', onclick: () => { f.daily = !f.daily; f.pick = null; render(); } }, el('span')),
        el('div', { class: 'qrs-daily-t' }, el('b', {}, 'Open only these hours each day'), el('span', {}, dailyWords())),
        field('dailyFrom', 'clock', clock(f.start), !f.daily), el('span', { class: 'qrs-to' }, 'to'), field('dailyTo', 'clock', clock(f.end), !f.daily)) : null,
      lab('QRs'), seg('qrs', [['tables', 'One QR per event table'], ['whole', 'One QR for the whole event']], f.qrs, id => { f.qrs = id; })];
    if (tables) {
      left.push(el('p', { class: 'qrs-fdesc' }, 'Per table: the table is set by the QR, nobody types it. Whole event: no tables; customers give name and phone, and the KOT shows the name.'),
        el('p', { class: 'qrs-flab tables' }, 'Event tables'), seg('from', [['floor', 'From Floor'], ['event', 'Temporary numbers']], f.from, id => { f.from = id; }),
        ...(f.from === 'floor' ? floorPart(multi) : namesPart()));
    } else {
      const radio = (id, title, text) => el('button', { type: 'button', role: 'radio', class: `qrs-rcard${f.mode === id ? ' on' : ''}`, 'aria-checked': String(f.mode === id), onclick: () => { f.mode = id; f.pick = null; render(); } },
        el('span', { class: 'qrs-radio', 'aria-hidden': 'true' }), el('span', { class: 'qrs-rcard-t' }, el('b', {}, title), el('span', {}, text)));
      const [it, ix] = menuOnly ? ['No orders, no printers', 'Menu only skips the Printers step. The menu step is the same: whole categories, single dishes, event prices, photos and event-only dishes.']
        : ['Customers give name and phone', 'Always asked with one QR for the whole event. The name prints on the KOT so staff can call it; the phone is there if someone doesn’t come.'];
      left.push(el('p', { class: 'qrs-fdesc' }, 'For outdoor or open venues with no table numbers. One QR, put up anywhere.'),
        el('p', { class: 'qrs-flab what' }, 'What customers can do with this QR'), el('div', { class: 'qrs-rcards', role: 'radiogroup' },
          radio('both', 'Dine-in + Takeaway', 'Customers pick Dine-in or Takeaway when they order. Staff call them by name: plates for Dine-in, packed for Takeaway.'),
          radio('takeaway', 'Takeaway only', 'Every order is packed. Staff call the name to hand it over.'),
          radio('menu', 'Menu only', 'Customers see the event menu and prices. No ordering, no name or phone. Staff take the order.')),
        el('section', { class: 'qrs-fnote' }, el('b', {}, it), el('p', {}, ix)));
    }
    // (a tap outside an open calendar or wheels closes them)
    return [headEl(f.edit ? 'Edit event' : 'New event', null, [btn('', 'Cancel', closeForm), next]), line,
      el('div', { class: 'qrs-nev', onclick: ev => { if (f.pick && !ev.target.closest?.('.qrs-fpop, .qrs-field')) { f.pick = null; render(); } } },
        el('div', { class: 'qrs-nev-l' }, left), previewEl())];
  }
  // Event tables from the Floor (Update Pack 9, D1): none yet (EVT1), "No tables picked yet." and Pick tables on the Floor;
  // picked (EVT3), area by area what keeps its QR and what gets a new event QR, how many, and Edit tables. Both open the
  // Floor to pick them (EVT2: floor.js); nothing changes here until its Save.
  function floorPart(multi) {
    const f = form, list = formTables();
    if (!list.length) return [el('div', { class: 'qrs-ftc empty' }, el('p', {}, 'No tables picked yet. Pick tables from any area, or select a whole area.'), btn('blue', 'Pick tables on the Floor', pickOnFloor, 'cal')),
      el('p', { class: 'qrs-fsum' }, 'Tables that already have a QR keep it: from 1 hour before the event it shows the event menu, afterwards the regular menu.')];
    // (Edit: a table the event had keeps its event QR; only tables added get new ones)
    const kept = t => !t.own && Boolean(form.had?.has(t.floor));
    const rows = floor().areas.map(a => {
      const mine = list.filter(t => a.tables.some(x => x.id === t.floor)); if (!mine.length) return null;
      const own = mine.filter(t => t.own).length, ev = mine.filter(kept).length, fresh = mine.length - own - ev;
      const right = [own ? (own === mine.length ? (own === 1 ? 'keeps its QR' : 'keep their QR') : `${own} keep${own === 1 ? 's its' : ' their'} QR`) : '',
        ev ? (ev === mine.length ? (ev === 1 ? 'keeps its event QR' : 'keep their event QR') : `${ev} keep${ev === 1 ? 's its' : ' their'} event QR`) : '',
        fresh ? plural(fresh, 'new event QR') : ''].filter(Boolean).join(' · ');
      return el('div', { class: 'qrs-ftrow' }, el('b', {}, a.name), el('span', {}, `Table ${runsText(mine.map(t => t.name))}${mine.length === a.tables.length && mine.length > 1 ? ' (whole area)' : ''}`), el('em', {}, right));
    });
    const own = list.filter(t => t.own).length, ev = list.filter(kept).length, fresh = list.length - own - ev;
    const how = [own ? (own === 1 ? '1 uses its own QR' : `${own} use their own QR`) : '', ev ? (ev === 1 ? '1 keeps its event QR' : `${ev} keep their event QR`) : '',
      fresh ? (ev ? (fresh === 1 ? '1 gets a new event QR' : `${fresh} get new event QRs`) : fresh === 1 ? '1 gets an event QR' : `${fresh} get event QRs`) : ''].filter(Boolean).join(', ');
    const note = `From ${clock(f.start - HOUR)}${multi && f.daily ? ' each day' : ''} (1 hour before the ${clock(f.start)} start) these QRs show the event menu.${fresh + ev ? ' Event QRs stop working when the event ends.' : ''}`;
    return [el('div', { class: 'qrs-ftc' }, el('div', { class: 'qrs-ftrows' }, rows),
      el('div', { class: 'qrs-ftsum' }, el('p', {}, el('b', {}, plural(list.length, 'table')), ` · ${how}`), btn('line', 'Edit tables', pickOnFloor, 'cal'))),
    el('p', { class: 'qrs-fsum' }, note)];
  }
  // Temporary numbers (EVT4), for events outside the restaurant: the Names card (Prefix, Start from, How many → "W1 – W30");
  // they don't change the Floor
  function namesPart() {
    const n = form.names, field = (id, label, key, cls, mode, max) => el('label', { class: `qrs-nf ${cls}` }, el('small', {}, label),
      el('input', { id, class: 'qrs-nin', value: n[key], maxlength: String(max), inputmode: mode, autocomplete: 'off', spellcheck: 'false', ...(key === 'prefix' ? { placeholder: 'e.g. E, T, VIP' } : {}),
        oninput: e => { n[key] = e.target.value; paintNames(); } }));
    return [el('div', { class: 'qrs-ftc names' },
      el('div', { class: 'qrs-nrow' }, field('qrs-npre', 'Prefix (optional)', 'prefix', 'pre', 'text', 6), field('qrs-nfrom', 'Start from', 'start', 'from', 'numeric', 4),
        field('qrs-ncount', 'How many', 'count', 'count', 'numeric', 2), el('div', { class: 'qrs-nwill' }, el('small', {}, 'Tables will be'), el('b', {}, willText()))),
      el('span', { class: 'qrs-nchip' }, 'For events outside the restaurant only')),
    el('p', { class: 'qrs-fsum qrs-nsum' }, namesSum())];
  }
  const willText = () => { const t = tempNames(); return !t.length ? '—' : t.length === 1 ? t[0] : `${t[0]} – ${t.at(-1)}`; };
  const namesSum = () => {
    const names = tempNames(), k = names.length; if (!k) return 'They don’t change your Floor.';
    const ev = names.filter(n => form.had?.has(`n:${n}`)).length, fresh = k - ev;
    const qrs = [ev ? `${ev} keep${ev === 1 ? 's its' : ' their'} event QR` : '', fresh ? plural(fresh, 'new event QR') : ''].filter(Boolean).join(' · ');
    return `${k} event ${k === 1 ? 'table' : 'tables'} · ${qrs}. They don’t change your Floor.`;
  };
  // (typing a name: the line, the card and Next change in place, so the field keeps its letters and the keyboard stays)
  function paintNames() {
    const box = root?.querySelector('.qrs-ftc.names'); if (!box || !form) return;
    box.querySelector('.qrs-nwill b').textContent = willText();
    const sum = root.querySelector('.qrs-nsum'); if (sum) sum.textContent = namesSum();
    paintForm();
  }
  // The Floor, to pick the event's tables (EVT2: floor.js), then back here with them
  function pickOnFloor() {
    const f = form; if (!f || !window.RestroFloor?.pickEventTables) return;
    f.pick = null;
    window.RestroFloor.pickEventTables({ name: f.name.trim(), start: f.start, end: f.end, daily: multiDay() && f.daily, picks: [...f.picks], cancel: JSON.parse(JSON.stringify(f.cancel || {})), back: f.edit ? 'Edit event' : 'New event',
      onSave: (ids, cancel) => { if (form !== f) return; f.picks = [...ids]; f.cancel = cancel || {}; render(); } });
  }
  // The card preview (EV3, Update Pack 9): nothing picked yet, a sample new event QR (EVT1); the Floor's tables, the first
  // that gets a new event QR (EVT3: "TABLE 51 (NEW EVENT QR)"), or, every one keeping its QR, the first one's own card;
  // temporary numbers, the third (EVT4: "TABLE W3"), or the first while there are fewer
  function previewEl() {
    const wrap = (label, card) => el('div', { class: 'qrs-nev-r' }, el('p', { class: 'qrs-plab' }, label), el('div', { class: 'qrs-evbox prev' }, card));
    if (form.qrs !== 'tables') return wrap('CARD PREVIEW', eventCardEl(formEvent()));
    const list = formTables(), fresh = list.filter(t => t.code);
    if (!list.length) return wrap('CARD PREVIEW · NEW EVENT QR', eventCardEl(formEvent(), { sample: true, name: '3', path: `${slug()}/E3-${codeFor('sample')}` }));
    if (!fresh.length) { const r = qrOfTable(list[0].floor); return wrap(`CARD PREVIEW · ${tableLabel(list[0].name).toUpperCase()} (OWN QR)`, r ? cardEl(r) : null); }
    const t = form.from === 'floor' ? fresh[0] : list[2] || list[0], had = form.had?.has(form.from === 'floor' ? t.floor : `n:${t.name}`);
    return wrap(`CARD PREVIEW · ${eventTableLabel(t).toUpperCase()}${form.from === 'floor' ? (had ? ' (EVENT QR)' : ' (NEW EVENT QR)') : ''}`, eventCardEl(formEvent(), t));
  }
  // (typing the name: only the card preview and Next change, so the field keeps its letters and the keyboard stays)
  function paintForm() {
    const old = root?.querySelector('.qrs-nev-r'); if (!old || !form) return;
    old.replaceWith(previewEl()); fitPreview();
    const next = root.querySelector('.qrs-tools .qrs-btn.main'); if (next) next.disabled = Boolean(formProblem());
  }
  function nextStep() { if (!form || formProblem()) return; form.step = 2; form.pick = null; if (!form.menu.cat) form.menu.cat = menuCats()[0]?.id || null; render(); }

  // ---------- New event, step 2: the menu (Update Pack 6, F: EV4, EV5, EV6) ----------
  // Every category of the regular menu (RestroMenu, live) on the left with how many of its dishes are on the event; the
  // one picked in the middle: tick it whole or tick single dishes (a whole category takes the dishes it has now; ones
  // added later don't join by themselves), a sold-out dish too (stock kept aside: it stays sold out for regular orders),
  // a tap on a dish changes its price or its printers for this event only (EV6), and event-only dishes are added inside
  // the category (EV5). On the right the event-only dishes, a note on sold-out dishes and what the menu comes to.
  // The draft: menu { picked (dish ids), changes (id → { price, printers }), own ([{ id, cat, name, price, gst, veg,
  // printers, photo }]), cat (the category on show) }. Prices in rupees, as the menu. A dish shows its photo (its menu
  // photo, or one for this event only: changes' photo, "Event photo"), else "Add photo"; dishes have no printers of their
  // own yet (the Menu app): each prints where KOTs print now, every kitchen printer.
  const menuCats = () => (Array.isArray(window.RestroMenu?.categories) ? window.RestroMenu.categories.filter(c => c && typeof c.id === 'string' && Array.isArray(c.items)) : []);
  const gstOf = () => Math.round((Number(window.RestroMenu?.taxRate) || 0) * 1000) / 10;
  const inr = r => `₹${Number(r || 0).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;
  // The kitchen printers (Settings › Printers: every printer whose job includes KOTs), as the RESTRO Android app lists them
  let kitchen = [];
  async function loadKitchen() {
    const host = window.RESTRODevice?.printer; let list = [];
    if (typeof host?.list === 'function') { try { const l = await host.list(); list = Array.isArray(l) ? l : []; } catch {} }
    const set = window.RestroPrefs?.get?.('printers') || {};
    kitchen = list.filter(p => p && typeof p.id === 'string' && ['kitchen', 'both'].includes(set[p.id]?.role)).map(p => ({ id: p.id, name: String(set[p.id]?.name || p.name || 'Printer') }));
    if (dialog.open) render();
  }
  const printerWords = ids => { const names = (ids || []).map(id => kitchen.find(k => k.id === id)?.name).filter(Boolean); return names.length ? names.join(' + ') : null; };
  // where a dish's KOT prints now (no printers of its own yet): every kitchen printer
  const usualPrinters = () => (kitchen.length === 1 ? kitchen[0].name : kitchen.length ? 'All kitchen printers' : 'No kitchen printer yet');
  // Dishes have no photos yet (owner, 16 Nov 2026): "Add photo" where the photo goes
  const dishThumb = (cls = '') => el('span', { class: `qrs-dthumb add ${cls}`.trim(), role: 'img', 'aria-label': 'No photo yet' }, icon('addphoto'), el('small', {}, 'Add photo'));
  const vegMark = veg => el('span', { class: `qrs-veg${veg ? '' : ' non'}`, role: 'img', 'aria-label': veg ? 'Veg' : 'Non-veg' });
  // what the menu comes to (EV4's dark card): "29 dishes on this menu" · "27 from your menu (7 of 14 categories) · 2
  // event-only · 1 price and 1 printer changed"
  function menuSum() {
    const m = form.menu, cats = menuCats(), picked = cats.flatMap(c => c.items.filter(i => m.picked.has(i.id)).map(() => c.id));
    const used = new Set([...picked, ...m.own.map(d => d.cat)]), price = [...m.changes.entries()].filter(([id, c]) => m.picked.has(id) && c.price != null).length;
    const printers = [...m.changes.entries()].filter(([id, c]) => m.picked.has(id) && c.printers).length;
    const photos = [...m.changes.entries()].filter(([id, c]) => m.picked.has(id) && c.photo).length;
    const changed = [price ? plural(price, 'price') : '', photos ? plural(photos, 'photo') : '', printers ? plural(printers, 'printer') : ''].filter(Boolean);
    const said = changed.length > 1 ? `${changed.slice(0, -1).join(', ')} and ${changed.at(-1)}` : changed[0];
    return { total: picked.length + m.own.length, line: [`${picked.length} from your menu (${cats.filter(c => used.has(c.id)).length} of ${cats.length} categories)`, `${m.own.length} event-only`,
      changed.length ? `${said} changed` : ''].filter(Boolean).join(' · ') };
  }
  const stepLi = (n, label, state) => el('li', { class: `qrs-step${state === 'on' ? ' on' : state === 'done' ? ' done' : ''}`, 'aria-current': state === 'on' ? 'step' : null }, el('span', {}, state === 'done' ? icon('check') : String(n)), el('b', {}, label));
  const stepJoint = () => el('li', { class: 'qrs-step-line', 'aria-hidden': 'true' });
  const tickBox = (on, label, fn, cls = '') => el('button', { type: 'button', class: `qrs-tick2${cls ? ` ${cls}` : ''}${on ? ' on' : ''}`, role: 'checkbox', 'aria-checked': String(on), 'aria-label': label, onclick: ev => { ev.stopPropagation(); fn(); } }, on ? icon('check') : null);
  // The event's dishes as they stand: the dishes picked from the menu (in its order), then the event-only ones, per
  // category: { key (the dish's id), cat, name, veg, price (its event price), out (sold out today), own, set (the
  // printers picked for this event; null: where KOTs print now), changed }
  function eventDishes() {
    const m = form.menu, out = [];
    for (const c of menuCats()) {
      for (const i of c.items) if (m.picked.has(i.id)) { const ch = m.changes.get(i.id) || {}; out.push({ key: i.id, cat: c, name: i.name, veg: i.veg !== false, price: ch.price ?? i.price, out: soldOutNow(i.id), own: false, set: ch.printers || null }); }
      for (const d of m.own) if (d.cat === c.id) out.push({ key: d.id, cat: c, name: d.name, veg: d.veg, price: d.price, out: false, own: true, set: d.printers.length ? d.printers : null });
    }
    return out;
  }
  // a dish's printers now: its own pick, or every kitchen printer
  const printsAt = d => (d.set ? d.set.filter(id => kitchen.some(k => k.id === id)) : kitchen.map(k => k.id));
  // ---------- New event, step 3: the printers (Update Pack 6, G: EV8) ----------
  // Built for groups: tick dishes (across categories; the ticks stay), tick one or more printers, Apply to them; then the
  // next group. For this event only: the dishes not ticked keep their printers. prn: { sel (dish keys), on (printer ids),
  // cat (the category on show) }.
  function printersStepPage() {
    const f = form, m = f.menu, name = f.name.trim(), all = eventDishes(), keys = new Set(all.map(d => d.key));
    const p = f.prn || (f.prn = { sel: new Set(), on: new Set(), cat: null });
    for (const k of [...p.sel]) if (!keys.has(k)) p.sel.delete(k);
    for (const k of [...p.on]) if (!kitchen.some(x => x.id === k)) p.on.delete(k);
    const cats = [...new Map(all.map(d => [d.cat.id, d.cat])).values()], cat = cats.find(c => c.id === p.cat) || cats[0] || null;
    if (cat) p.cat = cat.id;
    const n = p.sel.size, problem = formProblem();
    const create = btn('main', f.edit ? 'Save changes' : 'Create event', finishEvent); create.disabled = Boolean(problem) || !all.length;
    const pill = c => { const k = all.filter(d => d.cat === c && p.sel.has(d.key)).length, on = c === cat;
      return el('button', { type: 'button', class: `qrs-mcat${on ? ' on' : ''}`, 'aria-pressed': String(on), onclick: () => { p.cat = c.id; render(); } }, el('span', {}, c.name), k ? el('i', { class: 'qrs-mbadge', 'aria-label': `${k} selected` }, String(k), icon('check')) : null); };
    let panel = null;
    if (cat) {
      const mine = all.filter(d => d.cat === cat), every = mine.length > 0 && mine.every(d => p.sel.has(d.key));
      const toggle = d => { p.sel.has(d.key) ? p.sel.delete(d.key) : p.sel.add(d.key); render(); };
      const row = d => { const on = p.sel.has(d.key), words = d.set ? printerWords(d.set) : null;
        return el('div', { class: `qrs-drow pk${on ? ' sel' : ''}`, role: 'button', tabindex: '0', 'aria-pressed': String(on), 'aria-label': d.name, onclick: () => toggle(d),
          onkeydown: ev => { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); toggle(d); } } },
          tickBox(on, d.name, () => toggle(d), 'blue'), dishThumb(),
          el('span', { class: 'qrs-dtext' }, el('span', { class: 'qrs-dname' }, vegMark(d.veg), el('b', {}, d.name), d.out ? el('em', { class: 'qrs-dtag out' }, 'Sold out today') : null, d.own ? el('em', { class: 'qrs-dtag own' }, 'Event-only') : null),
            el('span', { class: 'qrs-dsub' }, `${d.cat.name} · ${inr(d.price)}`)),
          el('span', { class: `qrs-dchip${words && !d.own ? ' on' : ''}` }, icon('print'), words || usualPrinters())); };
      panel = el('section', { class: 'qrs-mpanel pk', 'aria-label': cat.name },
        el('div', { class: 'qrs-mhead' }, tickBox(every, `Select all ${cat.name}`, () => { for (const d of mine) every ? p.sel.delete(d.key) : p.sel.add(d.key); render(); }, 'blue'),
          el('div', {}, el('b', {}, `Select all ${cat.name}`), el('span', {}, 'Or tick single dishes. Ticks in other categories stay.'))),
        el('div', { class: 'qrs-mrows' }, mine.map(row)));
    }
    const counts = new Map(kitchen.map(k => [k.id, all.filter(d => printsAt(d).includes(k.id)).length]));
    const pr = k => { const on = p.on.has(k.id), c = counts.get(k.id), pick = () => { on ? p.on.delete(k.id) : p.on.add(k.id); render(); };
      return el('div', { class: 'qrs-pk', role: 'button', tabindex: '0', 'aria-pressed': String(on), onclick: pick, onkeydown: ev => { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); pick(); } } },
        tickBox(on, k.name, pick, 'blue'), el('span', {}, el('b', {}, k.name), el('small', {}, c ? `${plural(c, 'dish', 'dishes')} ${c === 1 ? 'prints' : 'print'} here now` : 'No dishes print here now'))); };
    const apply = btn('teal', n ? `Apply to ${plural(n, 'dish', 'dishes')}` : 'Apply', applyPrinters); apply.disabled = !n || !p.on.size;
    const right = el('div', { class: 'qrs-mside' },
      el('section', { class: 'qrs-mcard pk' }, el('h3', {}, n ? `Send the ${n} selected ${n === 1 ? 'dish' : 'dishes'} to` : 'Send the selected dishes to'),
        el('p', {}, 'Tick one or more printers.'),
        kitchen.length ? el('div', { class: 'qrs-pks' }, kitchen.map(pr)) : el('p', { class: 'qrs-pnote' }, 'No kitchen printers yet. Settings › Printers lists them once the RESTRO Android app finds them.'),
        apply, el('p', { class: 'qrs-pknote' }, 'Only for this event. Dishes you didn’t select keep their printer.')),
      el('section', { class: 'qrs-mcard tip' }, el('h3', {}, 'Tip'), el('ul', {}, el('li', {}, 'Select all dishes once to send everything to one printer'), el('li', {}, 'Or do it in groups: e.g. 30 dishes to Tandoor, then 10 to Desserts'))));
    return [headEl(`${name} · printers`, null, [btn('', 'Back', () => { f.step = 2; render(); }), create]),
      el('p', { class: 'qrs-line' }, 'Step 3 of 3 · select dishes, tick the printers they go to, then Apply. Repeat for the next group.'),
      el('ol', { class: 'qrs-steps m', 'aria-label': 'Steps' }, stepLi(1, 'Details', 'done'), stepJoint(), stepLi(2, 'Menu', 'done'), stepJoint(), stepLi(3, 'Printers', 'on')),
      el('div', { class: 'qrs-mstep' }, el('div', { class: 'qrs-mcats' }, el('p', { class: 'qrs-evlab' }, 'ON THIS EVENT'), el('div', { class: 'qrs-mcats-l' }, cats.map(pill))),
        panel || el('section', { class: 'qrs-mpanel none' }, el('p', {}, 'No dishes on this event yet.')), right)];
  }
  // Apply: the ticked dishes print at the ticked printers, for this event; the ticks clear for the next group
  function applyPrinters() {
    const p = form?.prn, m = form?.menu; if (!p || !p.sel.size || !p.on.size) return;
    const ids = kitchen.map(k => k.id).filter(id => p.on.has(id)), every = ids.length === kitchen.length, n = p.sel.size;
    for (const key of p.sel) {
      const own = m.own.find(d => d.id === key);
      if (own) { own.printers = [...ids]; continue; }
      const ch = { ...(m.changes.get(key) || {}) };
      if (every) delete ch.printers; else ch.printers = [...ids];
      if (Object.keys(ch).length) m.changes.set(key, ch); else m.changes.delete(key);
    }
    p.sel.clear(); p.on.clear(); render();
    toast(`${plural(n, 'dish', 'dishes')} now ${n === 1 ? 'goes' : 'go'} to ${printerWords(ids)}`);
  }
  // Create event: kept as Event QRs keep events (restro.events.v1, synced), its QRs as the card preview showed them, its
  // menu: items [{ id, price (its event price, when changed), printers (when picked for the event) }], own [the
  // event-only dishes]; then Event QRs shows it
  const finishEvent = () => (form?.edit ? saveEvent() : createEvent());
  // The event's menu as the steps have it: items [{ id, price (its event price, when changed), printers (when picked for
  // the event), photo (its event photo) }] in the menu's order, own [the event-only dishes]
  function formMenu(f) {
    const m = f.menu, items = menuCats().flatMap(c => c.items.filter(i => m.picked.has(i.id)).map(i => { const ch = m.changes.get(i.id) || {};
      return { id: i.id, ...(ch.price != null ? { price: ch.price } : {}), ...(ch.printers ? { printers: [...ch.printers] } : {}), ...(ch.photo ? { photo: ch.photo } : {}) }; }));
    return { items, own: m.own.map(d => ({ ...d, printers: [...d.printers] })) };
  }
  // (EVT2b: a booking staff chose to cancel on a table picked goes now, its guest messaged; only if it is still on that
  // table, so one moved meanwhile is kept)
  function cancelBookings(f) {
    const B = window.RestroBookings;
    if (f.qrs === 'tables' && f.from === 'floor') for (const [tid, ids] of Object.entries(f.cancel || {})) if (f.picks.includes(tid)) for (const b of ids) {
      const r = B?.reservation?.(b); if (r?.status === 'upcoming' && (r.tables || []).includes(tid)) { B.cancel(b); B.message?.('cancelled', b); }
    }
  }
  function createEvent() {
    const f = form; if (!f || formProblem()) return;
    const menu = formMenu(f); if (!menu.items.length && !menu.own.length) return;
    const at = Date.now(), base = formEvent();
    const e = { id: `ev_${at.toString(36)}${Math.random().toString(36).slice(2, 6)}`, name: base.name, start: base.start, end: base.end, daily: base.daily, qrs: f.qrs,
      menu, createdAt: at, createdBy: who() };
    if (f.qrs === 'whole') Object.assign(e, { mode: f.mode, code: f.code, path: base.path });
    else Object.assign(e, { tablesFrom: f.from, tables: formTables() });
    events.push(e); storeEvents(); cancelBookings(f);
    form = null; pop = null; view.evTab = 'events'; view.evPick.events = e.id; render();
    toast(`${e.name} created`);
  }
  // Save changes (Edit): the event as the steps now have it, in its place. Its id, when it was made and by whom, its
  // orders and its dish availability stay; so do its QRs, but for tables added (new QRs) and taken off (theirs stop).
  // One QR for the whole event chosen in place of tables gets its own new QR, and the tables' QRs stop; the other way
  // round, the whole event's QR stops. An event deleted or ended on another tablet meanwhile is left as it is.
  function saveEvent() {
    const f = form; if (!f || formProblem()) return;
    const e = events.find(x => x.id === f.edit);
    if (!e || evState(e).state === 'ended') { form = null; pop = null; render(); toast(e ? `${e.name} has ended · nothing was changed` : 'This event was deleted · nothing was changed'); return; }
    const menu = formMenu(f); if (!menu.items.length && !menu.own.length) return;
    const base = formEvent(), wasWhole = e.qrs === 'whole';
    Object.assign(e, { name: base.name, start: base.start, end: base.end, daily: base.daily, qrs: f.qrs, menu });
    if (f.qrs === 'whole') {
      if (!wasWhole || e.code !== f.code) for (const k of ['printedAt', 'printedBy', 'sentAt', 'sentBy', 'replacedAt', 'replacedBy']) delete e[k];
      Object.assign(e, { mode: f.mode, code: f.code, path: base.path }); delete e.tablesFrom; delete e.tables;
    } else {
      Object.assign(e, { tablesFrom: f.from, tables: formTables() }); delete e.mode; delete e.code; delete e.path;
    }
    storeEvents(); cancelBookings(f);
    form = null; pop = null; view.evTab = 'events'; view.evPick.events = e.id; render();
    toast(`${e.name} changed`);
  }
  function menuStepPage() {
    const f = form, m = f.menu, cats = menuCats(), cat = cats.find(c => c.id === m.cat) || cats[0] || null, menuOnly = f.qrs === 'whole' && f.mode === 'menu', name = f.name.trim(), sum = menuSum();
    if (cat) m.cat = cat.id;
    const next = btn('main', menuOnly ? (f.edit ? 'Save changes' : 'Create event') : 'Next: printers', () => { if (!sum.total) return; if (menuOnly) finishEvent(); else { f.step = 3; render(); } }); next.disabled = !sum.total;
    const step = stepLi, joint = stepJoint;
    const ownIn = c => m.own.filter(d => d.cat === c.id);
    const countOf = c => { const n = c.items.length, t = c.items.filter(i => m.picked.has(i.id)).length, o = ownIn(c).length; return { text: `${t === n && n ? `All ${n}` : `${t} of ${n}`}${o ? ` + ${o}` : ''}`, some: t + o > 0 }; };
    const catPill = c => { const k = countOf(c), on = c === cat;
      return el('button', { type: 'button', class: `qrs-mcat${on ? ' on' : ''}${k.some ? ' some' : ''}`, 'aria-pressed': String(on), onclick: () => { m.cat = c.id; render(); } }, el('span', {}, c.name), el('small', {}, k.text)); };
    const tick = (on, label, fn) => tickBox(on, label, fn);
    let panel = null;
    if (cat) {
      const all = cat.items.length > 0 && cat.items.every(i => m.picked.has(i.id)), gst = `GST ${gstOf()}%`;
      const row = i => {
        const on = m.picked.has(i.id), ch = m.changes.get(i.id) || {}, out = soldOutNow(i.id), price = ch.price ?? i.price, pr = ch.printers ? printerWords(ch.printers) : null;
        const sub = out ? 'Sold out in Availability · still on this event while ticked' : `Menu price ${inr(i.price)} · ${gst}${ch.price != null ? ` · event price ${inr(ch.price)}` : ''}`;
        return el('div', { class: `qrs-drow${on ? '' : ' off'}`, role: 'button', tabindex: '0', 'aria-label': `${i.name} for this event`, onclick: () => openPop('dish', { id: i.id }),
          onkeydown: ev => { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); openPop('dish', { id: i.id }); } } },
          tick(on, i.name, () => { on ? m.picked.delete(i.id) : m.picked.add(i.id); render(); }), evThumb(i.id, false),
          el('span', { class: 'qrs-dtext' }, el('span', { class: 'qrs-dname' }, vegMark(i.veg !== false), el('b', {}, i.name), out ? el('em', { class: 'qrs-dtag out' }, 'Sold out today') : null), el('span', { class: 'qrs-dsub' }, sub)),
          el('span', { class: `qrs-dchip${pr ? ' on' : ''}` }, icon('print'), pr || usualPrinters()), el('span', { class: `qrs-dprice${ch.price != null ? ' on' : ''}` }, inr(price)));
      };
      const ownRow = d => el('div', { class: 'qrs-drow', role: 'button', tabindex: '0', 'aria-label': `${d.name}, event-only`, onclick: () => openPop('own', { cat: d.cat, id: d.id }),
        onkeydown: ev => { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); openPop('own', { cat: d.cat, id: d.id }); } } },
        tick(true, d.name, () => openPop('own', { cat: d.cat, id: d.id })), evThumb(d.id, true),
        el('span', { class: 'qrs-dtext' }, el('span', { class: 'qrs-dname' }, vegMark(d.veg), el('b', {}, d.name), el('em', { class: 'qrs-dtag own' }, 'Event-only')), el('span', { class: 'qrs-dsub' }, `GST ${d.gst}% · added for this event`)),
        el('span', { class: 'qrs-dchip' }, icon('print'), printerWords(d.printers) || usualPrinters()), el('span', { class: 'qrs-dprice' }, inr(d.price)));
      panel = el('section', { class: 'qrs-mpanel', 'aria-label': cat.name },
        el('div', { class: 'qrs-mhead' }, tick(all, `${cat.name}, whole category`, () => { for (const i of cat.items) all ? m.picked.delete(i.id) : m.picked.add(i.id); render(); }),
          el('div', {}, el('b', {}, `${cat.name} · whole category`), el('span', {}, `All ${plural(cat.items.length, 'dish', 'dishes').replace(/^1 dish$/, 'the dish')}, with their photos and GST. New dishes added to ${cat.name} later don’t join by themselves.`))),
        el('div', { class: 'qrs-mrows' }, cat.items.map(row), ownIn(cat).map(ownRow),
          el('button', { type: 'button', class: 'qrs-madd', onclick: () => openPop('own', { cat: cat.id }) }, icon('plus'), `Add event-only dish to ${cat.name}`)));
    }
    const own = m.own;
    const right = el('div', { class: 'qrs-mside' },
      el('section', { class: 'qrs-mcard' }, el('h3', {}, `Event-only dishes · ${own.length}`), el('p', {}, 'Added inside a category. They end with the event and never show in Availability or Inventory.'),
        own.length ? el('div', { class: 'qrs-eolist' }, own.map(d => { const c = cats.find(x => x.id === d.cat);
          return el('button', { type: 'button', class: 'qrs-eo', onclick: () => { m.cat = d.cat; openPop('own', { cat: d.cat, id: d.id }); } }, evThumb(d.id, true, 'sm'),
            el('span', { class: 'qrs-eo-t' }, el('b', {}, d.name), el('span', {}, [c?.name, d.veg ? 'Veg' : 'Non-veg', `GST ${d.gst}%`, printerWords(d.printers) || usualPrinters()].filter(Boolean).join(' · '))), el('b', { class: 'qrs-eo-p' }, inr(d.price))); })) : null),
      el('section', { class: 'qrs-mcard' }, el('h3', {}, 'Sold out today'), el('p', {}, 'Sold-out dishes can still be ticked, for example stock kept aside for the event. They stay sold out for regular orders.')),
      el('section', { class: 'qrs-msum', role: 'status' }, el('b', {}, `${plural(sum.total, 'dish', 'dishes')} on this menu`), el('span', {}, sum.line)));
    return [headEl(`${name} · menu`, null, [btn('', 'Back', () => { f.step = 1; render(); }), next]),
      el('p', { class: 'qrs-line' }, `Step 2 of ${menuOnly ? 2 : 3} · every category from your menu. Tick a whole category or single dishes; add event-only dishes inside a category.`),
      el('ol', { class: 'qrs-steps m', 'aria-label': 'Steps' }, step(1, 'Details', 'done'), joint(), step(2, 'Menu', 'on'), menuOnly ? null : [joint(), step(3, 'Printers')]),
      el('div', { class: 'qrs-mstep' }, el('div', { class: 'qrs-mcats' }, el('p', { class: 'qrs-evlab' }, `YOUR MENU · ${plural(cats.length, 'CATEGORY', 'CATEGORIES')}`), el('div', { class: 'qrs-mcats-l' }, cats.map(catPill))),
        panel || el('section', { class: 'qrs-mpanel none' }, el('p', {}, 'Your menu has no categories yet.')), right)];
  }
  const AVAIL_KEY = 'restro.menu.availability.v1';
  const soldOutNow = id => { try { return JSON.parse(localStorage.getItem(AVAIL_KEY) || 'null')?.soldOut?.[id] === true; } catch { return false; } };
  // EV5: an event-only dish (to add, or one added, to change or take off); EV6: a dish from the menu for this event
  // digits and one point (a price, a GST percent)
  const numIn = v => v.replace(/[^\d.]/g, '').replace(/(\..*)\./g, '$1');
  const gstOk = v => v !== '' && Number.isFinite(Number(v)) && Number(v) >= 0 && Number(v) <= 100;
  function ownPopBody() {
    const m = form.menu, cat = menuCats().find(c => c.id === pop.cat), d = pop.id ? m.own.find(x => x.id === pop.id) : null;
    if (!cat || (pop.id && !d)) { pop = null; return null; }
    if (!pop.draft) pop.draft = d ? { name: d.name, price: String(d.price), gst: String(d.gst), veg: d.veg, printers: new Set(d.printers), photo: d.photo || null } : { name: '', price: '', gst: String(gstOf()), veg: true, printers: new Set(kitchen.length === 1 ? [kitchen[0].id] : []), photo: null };
    const x = pop.draft, ready = () => Boolean(x.name.trim() && Number(x.price) > 0 && gstOk(x.gst) && (x.printers.size > 0 || !kitchen.length)), okAll = ready();
    const paint = () => { const b = root?.querySelector('.qrs-pop .qrs-pbar .qrs-btn.teal'); if (b) b.disabled = !ready(); };
    return [popHead(d ? `${d.name} · event-only` : `Add event-only dish to ${cat.name}`, `Only for ${form.name.trim()} · ends with the event`),
      label2('Dish name'), el('input', { type: 'text', class: `qrs-input${x.name.trim() ? ' filled' : ''}`, value: x.name, maxlength: '60', placeholder: 'Name of the dish', 'aria-label': 'Dish name', autocapitalize: 'words', autocomplete: 'off', spellcheck: 'false',
        oninput: ev => { x.name = ev.target.value; ev.target.classList.toggle('filled', Boolean(x.name.trim())); paint(); } }),
      el('div', { class: 'qrs-prow' }, el('div', {}, label2('Price'), el('label', { class: 'qrs-money' }, el('span', {}, '₹'), el('input', { type: 'text', inputmode: 'decimal', value: x.price, maxlength: '7', 'aria-label': 'Price', autocomplete: 'off',
          oninput: ev => { ev.target.value = ev.target.value.replace(/[^\d.]/g, ''); x.price = ev.target.value; paint(); } }))),
        el('div', {}, label2('GST'), el('label', { class: 'qrs-money pct' }, el('input', { type: 'text', inputmode: 'decimal', value: x.gst, maxlength: '5', 'aria-label': 'GST percent', autocomplete: 'off',
          oninput: ev => { ev.target.value = numIn(ev.target.value); x.gst = ev.target.value; paint(); } }), el('span', {}, '%')))),
      label2('Veg or non-veg'), el('div', { class: 'qrs-seg veg', role: 'radiogroup' }, [[true, 'Veg'], [false, 'Non-veg']].map(([v, t]) =>
        el('button', { type: 'button', role: 'radio', class: `qrs-seg-o${x.veg === v ? ' on' : ''}`, 'aria-checked': String(x.veg === v), onclick: () => { x.veg = v; render(); } }, vegMark(v), el('span', { class: 'qrs-segt' }, t)))),
      kotPick(x.printers, null),
      el('p', { class: 'qrs-plab2' }, el('b', {}, 'Photos'), ' (optional · also saved to the Gallery)'),
      x.photo ? el('div', { class: 'qph-ownph' }, el('span', { class: 'qph-ownimg', style: bgOf(x.photo.sq || x.photo.url), role: 'img', 'aria-label': 'Photo' }), btn('', 'Remove photo', () => { x.photo = null; render(); })) : null, photoBtns(),
      el('div', { class: 'qrs-pbar' }, d ? btn('del', 'Take it off', () => { m.own = m.own.filter(o => o !== d); pop = null; render(); }, 'trash') : btn('', 'Cancel', closePop),
        (() => { const b = btn('teal', d ? 'Save dish' : 'Add dish', () => saveOwn(cat, d)); b.disabled = !okAll; return b; })())];
  }
  const label2 = text => el('p', { class: 'qrs-plab2' }, el('b', {}, text));
  // KOT goes to · (usually …) · pick one or more: every kitchen printer, ticked as chosen
  function kotPick(set, usual) {
    return [el('p', { class: 'qrs-plab2' }, el('b', {}, 'KOT goes to'), usual ? ` · usually ${usual}` : '', ' · pick one or more'),
      kitchen.length ? el('div', { class: 'qrs-kots' }, kitchen.map(k => el('button', { type: 'button', class: `qrs-kot${set.has(k.id) ? ' on' : ''}`, 'aria-pressed': String(set.has(k.id)),
        onclick: () => { set.has(k.id) ? set.delete(k.id) : set.add(k.id); render(); } }, set.has(k.id) ? icon('kotick') : null, k.name)))
        : el('p', { class: 'qrs-pnote' }, 'No kitchen printers yet. Settings › Printers lists them once the RESTRO Android app finds them.')];
  }
  // (Update Pack 6, J: Scan to add, Device camera, Device gallery; each photo is checked on the photo server and kept in
  // the Gallery too)
  function photoBtns() {
    const here = pop, target = { kind: 'event', id: here?.id || null, own: here?.kind === 'own' };
    return el('div', { class: 'qrs-photos' }, btn('', 'Scan to add', () => { openPhotos(target, here); openAdd(pop); }, 'grid'),
      btn('', 'Device camera', () => pickDevice(true), 'plus'), btn('', 'Device gallery', () => pickDevice(false), 'plus'));
  }
  function saveOwn(cat, d) {
    const x = pop.draft, price = Math.round(Number(x.price) * 100) / 100; if (!x.name.trim() || !(price > 0) || !gstOk(x.gst) || (kitchen.length && !x.printers.size)) return;
    const dish = { id: d?.id || `own_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`, cat: cat.id, name: x.name.trim().replace(/\s+/g, ' '), price, gst: Math.round(Number(x.gst) * 100) / 100, veg: x.veg, printers: [...x.printers], ...(x.photo ? { photo: x.photo } : {}) };
    if (d && !x.photo) delete d.photo;
    if (d) Object.assign(d, dish); else form.menu.own.push(dish);
    pop = null; render();
  }
  function dishPopBody() {
    const m = form.menu, cat = menuCats().find(c => c.items.some(i => i.id === pop.id)), item = cat?.items.find(i => i.id === pop.id);
    if (!item) { pop = null; return null; }
    const ch = m.changes.get(item.id) || {};
    if (!pop.draft) pop.draft = { price: String(ch.price ?? item.price), printers: new Set(ch.printers || kitchen.map(k => k.id)), photo: ch.photo || null };
    const x = pop.draft, changedPrice = Number(x.price) !== item.price;
    const ready = () => Number(x.price) > 0 && (x.printers.size > 0 || !kitchen.length);
    const paint = () => { const b = root?.querySelector('.qrs-pop .qrs-pbar .qrs-btn.teal'); if (b) b.disabled = !ready(); root?.querySelector('.qrs-money')?.classList.toggle('changed', Number(x.price) !== item.price); };
    return [popHead(`${item.name} · for this event`, `Changes apply to ${form.name.trim()} only. Your regular menu stays the same.`),
      (() => {
        const menu = dishRef(item.id), shown = x.photo || menu, url = phUrl(shown?.url || shown?.sq);
        const img = url ? el('span', { class: 'qph-evimg', style: bgOf(url), role: 'img', 'aria-label': x.photo ? 'Event photo' : 'Menu photo' }, x.photo ? el('em', { class: 'qph-evtag big' }, 'Event photo') : null)
          : el('span', { class: 'qrs-dphoto-i' }, dishThumb('lg'));
        return el('div', { class: 'qrs-dphoto' }, el('div', { class: 'qph-evcol' }, img,
            x.photo ? el('p', { class: 'qph-kept' }, menu ? 'Regular menu photo is kept. ' : 'No photo on the regular menu. ', el('button', { type: 'button', class: 'qph-usemenu', onclick: () => { x.photo = null; render(); } }, menu ? 'Use menu photo' : 'Take it off')) : null),
          el('div', {}, el('p', { class: 'qrs-plab2' }, el('b', {}, url ? 'Replace photo for this event' : 'Add photo for this event')), photoBtns()));
      })(),
      el('div', { class: 'qrs-prow' }, el('div', {}, label2('Event price'), el('label', { class: `qrs-money${changedPrice ? ' changed' : ''}` }, el('span', {}, '₹'), el('input', { type: 'text', inputmode: 'decimal', value: x.price, maxlength: '7', 'aria-label': 'Event price', autocomplete: 'off',
          oninput: ev => { ev.target.value = ev.target.value.replace(/[^\d.]/g, ''); x.price = ev.target.value; paint(); } })), el('p', { class: 'qrs-pnote' }, `Menu price ${inr(item.price)}`)),
        el('div', {}, label2('GST'), el('div', { class: 'qrs-ro' }, `${gstOf()}% · from your menu`))),
      kotPick(x.printers, kitchen.length === 1 ? kitchen[0].name : kitchen.length ? 'every kitchen printer' : null),
      el('div', { class: 'qrs-pbar' }, btn('', 'Cancel', closePop), (() => { const b = btn('teal', 'Save for this event', () => {
        const price = Math.round(Number(x.price) * 100) / 100; if (!ready()) return;
        const all = x.printers.size === kitchen.length && kitchen.every(k => x.printers.has(k.id));
        const next = { ...(price !== item.price ? { price } : {}), ...(x.printers.size && !all ? { printers: [...x.printers] } : {}), ...(x.photo ? { photo: x.photo } : {}) };
        if (Object.keys(next).length) m.changes.set(item.id, next); else m.changes.delete(item.id);
        m.picked.add(item.id); pop = null; render();
      }); b.disabled = !ready(); return b; })())];
  }
  // A date: the month's calendar (as the Counter's Schedule picker, CS1, in teal); days before today, or before the
  // start for the end, can't be picked. A new start day keeps the event's length.
  const MONTH_LONG = MONTH_NAMES.map(m => m.charAt(0) + m.slice(1).toLowerCase());
  function calendarEl(key) {
    const f = form, isStart = key === 'startDay', [y, mo] = f.cal.split('-').map(Number), first = new Date(y, mo - 1, 1), from = new Date(y, mo - 1, 1 - (first.getDay() + 6) % 7);
    const today = midnight(Date.now()), min = isStart ? today : midnight(f.start), sel = midnight(isStart ? f.start : f.end);
    const cells = Array.from({ length: 42 }, (_, i) => new Date(from.getFullYear(), from.getMonth(), from.getDate() + i));
    const shift = n => { const t = new Date(y, mo - 1 + n, 1); f.cal = `${t.getFullYear()}-${t.getMonth() + 1}`; render(); };
    const pickDay = c => {
      const d = new Date(isStart ? f.start : f.end), at = new Date(c.getFullYear(), c.getMonth(), c.getDate(), d.getHours(), d.getMinutes()).getTime();
      if (isStart) { const len = f.end - f.start; f.start = at; f.end = at + len; } else f.end = at;
      f.pick = null; render();
    };
    return el('div', { class: 'qrs-fpop cal', role: 'dialog', 'aria-label': isStart ? 'Start date' : 'End date' },
      el('div', { class: 'qrs-cal-h' }, el('b', {}, `${MONTH_LONG[mo - 1]} ${y}`),
        el('button', { type: 'button', class: 'qrs-cal-nav', 'aria-label': 'Previous month', disabled: first.getTime() <= new Date(new Date(min).getFullYear(), new Date(min).getMonth(), 1).getTime(), onclick: () => shift(-1) }, icon('chevron', 'back')),
        el('button', { type: 'button', class: 'qrs-cal-nav', 'aria-label': 'Next month', onclick: () => shift(1) }, icon('chevron'))),
      el('div', { class: 'qrs-cal-w', 'aria-hidden': 'true' }, ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'].map(w => el('span', {}, w))),
      el('div', { class: 'qrs-cal-g' }, cells.map(c => {
        const t = c.getTime(), out = c.getMonth() !== mo - 1, past = t < min;
        return el('button', { type: 'button', class: `qrs-cal-d${out || past ? ' off' : ''}${t === today ? ' today' : ''}${t === sel && !out ? ' on' : ''}`, disabled: out || past,
          'aria-pressed': String(t === sel), 'aria-label': `${WEEKDAYS[c.getDay()]} ${c.getDate()} ${MONTH_LONG[c.getMonth()]}`, onclick: () => pickDay(c) }, String(c.getDate()));
      })));
  }
  // A time: hour · minutes (in 5s) · AM / PM on wheels (as the Counter's Schedule picker, CS1). The Starts time keeps the
  // event's length; the daily row's times change only their own.
  function wheelsEl(key) {
    const f = form, isStart = key === 'startTime' || key === 'dailyFrom', at = isStart ? f.start : f.end, d = new Date(at), h = d.getHours(), m = d.getMinutes() - (d.getMinutes() % 5);
    const set = (H, M) => {
      const t = new Date(d.getFullYear(), d.getMonth(), d.getDate(), H, M).getTime();
      if (key === 'startTime') { const len = f.end - f.start; f.start = t; f.end = t + len; } else if (isStart) f.start = t; else f.end = t;
      render();
    };
    return el('div', { class: 'qrs-fpop wheels', role: 'dialog', 'aria-label': isStart ? 'Start time' : 'End time' },
      drum('Hour', Array.from({ length: 12 }, (_, i) => String(i + 1)), (h + 11) % 12, true, i => set((i + 1) % 12 + (h >= 12 ? 12 : 0), m)),
      drum('Minutes', Array.from({ length: 12 }, (_, i) => String(i * 5).padStart(2, '0')), m / 5, true, i => set(h, i * 5)),
      drum('AM or PM', ['AM', 'PM'], h >= 12 ? 1 : 0, false, i => set(h % 12 + (i ? 12 : 0), m)));
  }
  // A wheel (the Counter's, CS1): five rows, the one picked in the band; drag it, tap a row, turn the mouse wheel or use
  // the arrow keys; hours and minutes go round, AM / PM doesn't
  function drum(label, values, index, loop, pick) {
    const n = values.length, box = el('div', { class: 'qrs-wh', role: 'listbox', tabindex: '0', 'aria-label': label }), band = el('div', { class: 'qrs-wh-band', 'aria-hidden': 'true' }), rows = [];
    let cur = index, drag = 0, startY = null, moved = false;
    const rowH = () => band.offsetHeight || 46, at = i => (loop ? ((i % n) + n) % n : i);
    const paint = () => {
      rows.splice(0).forEach(r => r.remove());
      for (let i = -3; i <= 3; i++) {
        const v = cur + i; if (!loop && (v < 0 || v >= n)) continue;
        const dist = Math.abs(i + drag / rowH());
        const row = el('div', { class: `qrs-wh-row${dist < 0.5 ? ' sel' : dist < 1.5 ? ' near' : ''}`, role: 'option', 'aria-selected': String(i === 0) }, values[at(v)]);
        row.style.setProperty('--i', String(i)); row.style.transform = drag ? `translateY(${drag}px)` : '';
        rows.push(row); box.append(row);
      }
    };
    const go = step => { const v = step ? (loop ? at(cur + step) : Math.max(0, Math.min(n - 1, cur + step))) : cur; drag = 0; if (v !== cur) { cur = v; pick(cur); return; } paint(); };
    box.append(band);
    box.addEventListener('pointerdown', e => { startY = e.clientY; moved = false; drag = 0; box.setPointerCapture?.(e.pointerId); });
    box.addEventListener('pointermove', e => { if (startY == null) return; drag = e.clientY - startY; if (Math.abs(drag) > 6) moved = true; if (!loop) drag = Math.max(-(n - 1 - cur) * rowH(), Math.min(cur * rowH(), drag)); paint(); });
    box.addEventListener('pointerup', e => { if (startY == null) return; const r = box.getBoundingClientRect(), step = moved ? Math.round(-drag / rowH()) : Math.round((e.clientY - r.top - r.height / 2) / rowH()); startY = null; go(step); });
    box.addEventListener('pointercancel', () => { startY = null; go(0); });
    box.addEventListener('wheel', e => { e.preventDefault(); go(Math.sign(e.deltaY)); }, { passive: false });
    box.addEventListener('keydown', e => { if (e.key === 'ArrowUp' || e.key === 'ArrowDown') { e.preventDefault(); go(e.key === 'ArrowDown' ? 1 : -1); } });
    paint();
    return box;
  }
  // An event table's history, as a table QR's ("Created 6 Nov by ‹name› · last printed today by ‹name›"): made with its
  // event
  const tableHistory = (e, t) => historyLine({ createdAt: t.createdAt || e.createdAt, createdBy: t.createdAt ? t.createdBy : e.createdBy, replacedAt: t.replacedAt, replacedBy: t.replacedBy,
    printedAt: t.printedAt, printedBy: t.printedBy, sentAt: t.sentAt, sentBy: t.sentBy });

  // ---------- the panel on the right (Table QRs) ----------
  // A box that tells what a table's QR needs (QS25, QS28, QS35, QS36)
  const statusBox = (cls, mark, title, body, actions) => el('div', { class: `qrs-sbox ${cls}`, role: 'status' },
    el('div', { class: 'qrs-sbox-h' }, el('span', { class: 'qrs-sbox-i' }, mark), el('b', {}, title)), body, actions ? el('div', { class: 'qrs-sbox-btns' }, actions) : null);
  function historyLine(r) {
    const made = r.replacedAt ? `Replaced ${dayWord(r.replacedAt)}${daysApart(r.replacedAt, Date.now()) === 0 ? ` ${clock(r.replacedAt)}` : ''}${byWho(r.replacedBy)}` : `Created ${dayWord(r.createdAt)}${byWho(r.createdBy)}`;
    const p = Number(r.printedAt) || 0, s = Number(r.sentAt) || 0;
    const card = p || s ? (s > p ? `last sent ${dayWord(s)}${byWho(r.sentBy)}` : `last printed ${dayWord(p)}${byWho(r.printedBy)}`) : r.replacedAt ? 'not printed yet' : 'not printed or sent yet';
    return `${made} · ${card}`;
  }
  function panelEl() {
    const { tables, areas } = floor();
    if (view.picked) {
      const order = new Map(tables.map((t, i) => [t.id, i])), list = pickedRecords().sort((a, b) => (order.get(a.table) ?? 999) - (order.get(b.table) ?? 999)), n = list.length;
      const byArea = areas.map(a => [a, list.filter(r => tables.find(t => t.id === r.table)?.area === a.id)]).filter(([, l]) => l.length);
      return el('aside', { class: 'qrs-panel picked', 'aria-label': 'Selected tables' },
        el('h2', { class: 'qrs-ptitle' }, `${n} ${n === 1 ? 'table' : 'tables'} selected`),
        el('p', { class: 'qrs-phist' }, byArea.map(([a, l]) => `${a.name}: ${l.map(r => r.name).join(', ')}`).join(' · ')),
        el('div', { class: `qrs-thumbs${n > 3 ? ' many' : ''}` }, list.map(r => el('div', { class: 'qrs-thumb' }, qrSvg(urlOf(r), r.name, KINDS.table.accent), el('span', {}, tableLabel(r.name))))),
        el('p', { class: 'qrs-note' }, el('b', {}, 'Print'), n === 1 ? ' prints it, in colour when the printer can. ' : ' prints them one after another, in colour when the printer can. ',
          el('b', {}, 'Send'), n === 1 ? ' sends a colour PDF of the card to your email or WhatsApp.' : ` sends one colour PDF with all ${n} cards to your email or WhatsApp.`));
    }
    const listed = tables.map(t => qrOfTable(t.id)).filter(Boolean);
    if (!listed.length) {
      const first = tables[0] || { id: 'T1', name: '1' };
      const sample = { id: 'sample', kind: 'table', table: first.id, name: first.name, code: 'K3F9QX', path: pathFor('table', first.name, 'K3F9QX') };
      return el('aside', { class: 'qrs-panel', 'aria-label': 'How it looks' }, el('h2', { class: 'qrs-ptitle' }, 'How it looks'), el('p', { class: 'qrs-phist' }, 'Sample: your table cards will look like this'),
        el('div', { class: 'qrs-prev' }, cardEl(sample, { sample: true })),
        el('p', { class: 'qrs-note' }, el('b', {}, 'Create QRs for all tables'), ' makes one QR for every table on your floor in one tap. Then print or send them.'));
    }
    let r = listed.find(x => x.id === view.selected) || listed[0]; view.selected = r.id;
    const t = tables.find(x => x.id === r.table), renamed = renamedOf(r, t), quiet = quietOf(r), s = scanOf(r);
    const why = !online() ? 'Needs internet' : '';
    let status;
    if (notPrinted(r)) status = statusBox('blue', 'i', 'Not printed yet', el('p', {}, `This QR isn’t on the table yet. Print it, or send it to print in colour.${r.prev ? ' The old card keeps working until then.' : ''}`));
    else if (renamed) {
      const rn = t.renamed, when = rn?.at ? ` ${dayWord(rn.at)}` : '';
      status = statusBox('red', '!', `${tableLabel(r.name)} is now ${tableLabel(t.name)}`, el('p', {}, `Renamed on the Floor app${when}${byWho(rn?.by)}. The QR still works and orders go to ${tableLabel(t.name)}, but the printed card still shows ${r.name}.`),
        [btn('tint-line', 'Reprint card', () => printQrs([r]), 'print'), btn('', 'Send', () => openPop('send', { ids: [r.id] }), 'send', { off: !online(), why })]);
    } else if (quiet) {
      status = statusBox('amber', '!', `Not scanned in ${QUIET_DAYS} days`, [el('p', {}, 'Last scanned ', el('b', {}, `${weekdayDate(quiet.last)}, ${clock(quiet.last)}`), '. This table usually gets ', el('b', {}, `about ${quiet.usual} scans`), ' on an open day.'),
        el('p', { class: 'muted' }, 'The card may be damaged, faded, covered or missing. Check it, then run a test scan.')],
        [btn('green', 'Test scan', () => openPop('test', { id: r.id }), 'scan', { off: !online(), why }), el('button', { type: 'button', class: 'qrs-link', onclick: () => cardFine(r) }, 'Card is fine · hide for 7 days')]);
    } else status = el('div', { class: 'qrs-scanrow' }, el('span', { class: `qrs-scanned${s?.last ? '' : ' none'}` }, el('i'), s?.last ? `Last scanned ${dayWord(s.last)}, ${clock(s.last)}${s.today ? ` · ${s.today} today` : ''}` : 'Not scanned yet'),
      btn('green', 'Test scan', () => openPop('test', { id: r.id }), 'scan', { off: !online(), why }));
    return el('aside', { class: 'qrs-panel', 'aria-label': tableLabel(r.name) },
      el('h2', { class: 'qrs-ptitle' }, tableLabel(r.name)), el('p', { class: 'qrs-phist' }, historyLine(r)), status,
      el('div', { class: 'qrs-prev' }, cardEl(r)),
      el('div', { class: 'qrs-pbtns' }, btn('tint', 'Reprint', () => printQrs([r]), 'print'), btn('', 'Send', () => openPop('send', { ids: [r.id] }), 'send', { off: !online(), why }),
        btn('', 'Replace QR', () => openPop('replace', { id: r.id }), 'replace'), btn('del', 'Delete', () => openPop('delete', { id: r.id }), 'trash', { off: !online(), why, showWhy: true })),
      // (not under a box with its own buttons: QS25, QS35)
      renamed || (quiet && !notPrinted(r)) ? null : el('p', { class: 'qrs-note' }, el('b', {}, 'Reprint'), ' prints the same QR, in colour when the printer can; ', el('b', {}, 'Send'), ' sends a colour PDF. ', el('b', {}, 'Replace'), ' makes a new QR; the old one stops working.'));
  }

  // ---------- Menu by area (Update Pack 9, C: QM0–QM2) ----------
  // Which menu categories guests see when they scan a table QR, area by area (the Floor's areas): every category on to
  // begin with, and for an area added or copied in Edit layout. Only the guests' QR menu on Table QRs: the Counter always
  // shows the whole menu, and an event's menu takes its place on the event's tables during the event. By area and
  // category only. Kept as restro.menuByArea.v1, the restaurant's (synced): { off: { ‹area id›: [category ids] }, at,
  // by }; the guests' menu (the cloud, Phase 2) leaves out the categories off for the area of the table scanned.
  let areaMenu = { off: {} };
  function loadAreaMenu() {
    let v = null; try { v = JSON.parse(localStorage.getItem(AREA_MENU_KEY) || 'null'); } catch {}
    const off = {};
    for (const [id, list] of Object.entries(v && typeof v.off === 'object' && v.off ? v.off : {})) if (Array.isArray(list)) off[id] = list.filter(c => typeof c === 'string');
    areaMenu = { off, at: Number(v?.at) || 0, by: typeof v?.by === 'string' ? v.by : null };
  }
  loadAreaMenu();
  const andWords = list => (list.length < 2 ? list.join('') : `${list.slice(0, -1).join(', ')} and ${list[list.length - 1]}`);
  // (it opens on the area shown, else the area of the table picked, else the first)
  function openByArea() {
    const { areas, tables } = floor(); if (!areas.length) return;
    const r = records.find(x => x.id === view.selected), t = r && tables.find(x => x.id === r.table);
    openPop('byarea', { area: (view.area !== 'all' && view.area) || t?.area || areas[0].id, off: JSON.parse(JSON.stringify(areaMenu.off)) });
  }
  // The pop-up (QM1, QM2): the areas in a row, each with its categories on ("13 of 19"); the categories with a switch
  // each; a line on what the area's guests won't see; Cancel · Save. Nothing changes until Save.
  function byAreaBody(areas) {
    const cats = menuCats(), n = cats.length; if (!areas.length) return null;
    if (!areas.some(a => a.id === pop.area)) pop.area = areas[0].id;
    const offOf = id => new Set((pop.off[id] || []).filter(c => cats.some(x => x.id === c)));
    const a = areas.find(x => x.id === pop.area), off = offOf(a.id);
    const tab = x => el('button', { type: 'button', role: 'tab', 'aria-selected': String(x.id === a.id), class: `qrs-atab${x.id === a.id ? ' on' : ''}`, onclick: () => { pop.area = x.id; render(); } },
      el('b', {}, x.name), el('small', {}, `${n - offOf(x.id).size} of ${n}`));
    const flip = c => { const set = offOf(a.id); if (set.has(c.id)) set.delete(c.id); else set.add(c.id); pop.off[a.id] = [...set]; render(); };
    const row = c => el('div', { class: 'qrs-cat' }, el('span', {}, c.name),
      el('button', { type: 'button', role: 'switch', 'aria-checked': String(!off.has(c.id)), 'aria-label': `${c.name}, ${a.name}`, class: `qrs-switch${off.has(c.id) ? '' : ' on'}`, onclick: () => flip(c) }, el('span')));
    const hidden = cats.filter(c => off.has(c.id)).map(c => c.name), sold = ' Sold-out dishes still follow the Availability app.';
    const scanning = `Guests scanning ${/^[aeiou]/i.test(a.name) ? 'an' : 'a'} ${a.name} table QR won’t see`; // (an AC hall, a Terrace)
    const note = !hidden.length ? [`Guests here see the full menu.${sold}`]
      : hidden.length === n ? [`${scanning} any of the menu.${sold}`]
        : [`${scanning} `, el('b', {}, andWords(hidden)), `.${sold}`];
    return [el('div', { class: 'qrs-bah' }, el('i', { class: 'qrs-baic' }, icon('listcheck')), el('h3', {}, 'Menu by area'),
      el('button', { type: 'button', class: 'qrs-x', 'aria-label': 'Close', onclick: closePop }, icon('close'))),
    el('p', { class: 'qrs-bap' }, 'Choose which menu categories guests see when they scan a table QR in each area. Staff on the Counter always see the full menu.'),
    el('div', { class: 'qrs-atabs', role: 'tablist', 'aria-label': 'Areas' }, areas.map(tab)),
    el('div', { class: 'qrs-cats' }, cats.map(row)),
    el('p', { class: 'qrs-banote' }, ...note),
    el('div', { class: 'qrs-pbar' }, btn('', 'Cancel', closePop), btn('blue', 'Save', saveByArea))];
  }
  function saveByArea() {
    const cats = menuCats(), off = {};
    for (const [id, list] of Object.entries(pop.off || {})) { const ok = [...new Set(list)].filter(c => cats.some(x => x.id === c)); if (ok.length) off[id] = ok; }
    areaMenu = { off, at: Date.now(), by: who() };
    try { localStorage.setItem(AREA_MENU_KEY, JSON.stringify(areaMenu)); } catch {}
    window.RestroSync?.wrote(AREA_MENU_KEY); pop = null; render();
  }

  // ---------- Menu design (Update Pack 7, B4: QS7 all 7 templates, QS8 one full size) ----------
  // The 7 templates are customer-menu.js's, which draws the customers' menu: each phone here is that page, scaled to its
  // screen. The logo photo (Change: QS9) and dish photos (Manage: QS12) come from the Gallery, on the photo server.
  let design = { template: null, accent: null, logo: null, at: 0, by: null };
  const TPLS = () => window.RestroCustomerMenu?.templates || [];
  const tplOf = id => TPLS().find(t => t.id === id) || null;
  // (a photo's address: only the photos' own https address, never anything else)
  const photoUrl = u => (typeof u === 'string' && /^https:\/\/[^\s"'()\\<>]+$/.test(u) ? u : null);
  function loadDesign() {
    let v = null; try { v = JSON.parse(localStorage.getItem(DESIGN_KEY) || 'null'); } catch {}
    v = v && typeof v === 'object' ? v : {};
    design = { template: tplOf(v.template) ? v.template : null, accent: /^#[0-9a-f]{6}$/i.test(v.accent || '') ? v.accent.toUpperCase() : null,
      logo: v.logo && phUrl(v.logo.url) ? { id: String(v.logo.id || ''), url: v.logo.url } : null, at: Number(v.at) || 0, by: typeof v.by === 'string' ? v.by : null };
  }
  function storeDesign(change) {
    Object.assign(design, change, { at: Date.now(), by: who() });
    try { localStorage.setItem(DESIGN_KEY, JSON.stringify(design)); } catch {}
    window.RestroSync?.wrote(DESIGN_KEY); changed();
  }
  // (B3: there is no default template, so a QR made before one is picked asks for it first)
  function askTemplate() {
    if (design.template) return false;
    toast('Pick a menu design first', ['Pick a template', () => go('design')], null); return true;
  }
  // The accent colours (QS8): the template's own first, then these
  const ACCENTS = [['#1F5E3A', 'Green'], ['#B45309', 'Orange'], ['#DC2626', 'Red'], ['#1E4FB8', 'Blue'], ['#7C3AED', 'Purple'], ['#1C1917', 'Black']];
  // The dishes as customers see them: the menu's categories in order; a dish turned off in Availability (Restaurant
  // menu, C4) stays, greyed as "Sold out"
  function previewMenu() {
    let out = {}; try { out = JSON.parse(localStorage.getItem('restro.menu.availability.v1') || 'null')?.soldOut || {}; } catch {}
    return (window.RestroMenu?.categories || []).map(c => ({ id: c.id, name: c.name, items: (c.items || []).map(d => ({ id: d.id, name: d.name, desc: typeof d.desc === 'string' ? d.desc : '',
      price: d.price, veg: d.veg, photo: phUrl(d.photo), out: out?.[d.id] === true })) })).filter(c => c.items.length);
  }
  // A template in a phone, as a customer at a table (the first table's name on the pill), at the Takeaway QR or the Menu
  // QR sees it; one dish in the cart, as drawn
  function phoneEl(id, kind, cats, big = false) {
    const { tables } = floor(), t = tables.find(x => qrOfTable(x.id)) || tables[0], first = cats.flatMap(c => c.items).find(d => !d.out);
    const page = window.RestroCustomerMenu?.page({ template: id, accent: design.accent, kind, pill: kind === 'table' ? tableLabel(t?.name ?? '1') : kind === 'takeaway' ? 'Takeaway' : 'Menu',
      restaurant: window.RestroRestaurantName?.value || '', logo: design.logo?.url || null, categories: cats, cart: first && kind !== 'menu' ? { [first.id]: 1 } : {}, status: true }) || el('div');
    if (!big) page.inert = true;
    return el('div', { class: `qrs-md-phone${big ? ' big' : ''}` }, el('div', { class: 'qrs-md-screen' }, page));
  }
  // Send me a preview (QS7, QS8): a link to see the menu in a design on your own phone, as customers see it. Sent as Send
  // sends (Update Pack 5: "Send instead of Download on the device", only to the business's registered email or WhatsApp),
  // made and sent by the cloud (RESTRODevice.qr.send({ to, preview })). QS7: the design in use (greyed, never hidden,
  // before one is picked); QS8: the one on show, as the QR picked over its phone. Only a preview: nothing can be ordered
  // from it, and customers keep the design in use.
  const sendPreview = (id = design.template, as = 'table') => btn('', 'Send me a preview', () => openPop('preview', { tpl: id, as }), 'send', { off: !tplOf(id) });
  const PREVIEW_AS = [['table', 'Table QR'], ['takeaway', 'Takeaway QR'], ['menu', 'Menu QR']];
  function sendPreviewTo(t, to, masked) {
    const send = window.RESTRODevice?.qr?.send;
    if (typeof send !== 'function') { toast('Sending starts with the RESTRO Android app'); return; }
    const job = { to, preview: { template: t.id, accent: design.accent || null, as: pop?.as || 'table' } };
    pop = null; render();
    const fail = () => toast(`${t.name} preview not sent · try again`);
    Promise.resolve(send(job)).then(res => { if (res === false || res?.ok === false) fail(); else toast(`${t.name} preview sent to ${to === 'email' ? 'email' : 'WhatsApp'} ${masked}`); }, fail);
  }
  const useTemplate = id => storeDesign({ template: id });
  function designPage() {
    if (view.dishPhotos) return dishPhotosPage();
    if (view.tpl && tplOf(view.tpl)) return tplPage();
    const cats = previewMenu(), all = cats.flatMap(c => c.items), missing = all.filter(d => !d.photo).length;
    const card = t => {
      const on = design.template === t.id, open = () => { view.tpl = t.id; view.tplKind = 'table'; render(); };
      return el('div', { class: `qrs-md-card${on ? ' on' : ''}`, role: 'listitem' },
        el('div', { class: 'qrs-md-open', role: 'button', tabindex: '0', 'aria-label': `See ${t.name} full size`, onclick: open, onkeydown: e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(); } } }, phoneEl(t.id, 'table', cats)),
        el('b', { class: 'qrs-md-name' }, t.name),
        t.photos ? el('span', { class: 'qrs-md-stat warn' }, missing ? `Best with photos · ${missing} missing` : 'Best with photos') : el('span', { class: 'qrs-md-stat' }, 'No dish photos needed'),
        on ? el('span', { class: 'qrs-md-inuse' }, icon('check'), 'In use') : btn('tint qrs-md-use', 'Use this template', () => useTemplate(t.id)));
    };
    const group = (title, list) => el('section', { class: 'qrs-md-group' }, el('h3', {}, `${title} · ${list.length}`), el('div', { class: 'qrs-md-cards', role: 'list' }, list.map(card)));
    return [headEl('Menu design', null, [sendPreview()]), el('p', { class: 'qrs-line' }, 'How your menu looks when customers scan. Your logo photo, dishes and prices in all 7. Ordering works the same in all.'),
      el('div', { class: 'qrs-md-all' }, group('WITH DISH PHOTOS', TPLS().filter(t => t.photos)), el('i', { class: 'qrs-md-div', 'aria-hidden': 'true' }), group('WITHOUT DISH PHOTOS', TPLS().filter(t => !t.photos)))];
  }
  // QS8: one template full size, for a Table, the Takeaway or the Menu QR; ‹ › step through the 7 (round)
  function tplPage() {
    const T = TPLS(), i = T.findIndex(t => t.id === view.tpl), t = T[i], cats = previewMenu(), all = cats.flatMap(c => c.items), have = all.filter(d => d.photo);
    const prev = T[(i + T.length - 1) % T.length], next = T[(i + 1) % T.length], step = d => { view.tpl = (d < 0 ? prev : next).id; render(); };
    const on = design.template === t.id;
    const back = el('button', { type: 'button', class: 'qrs-btn qrs-md-back', onclick: () => { view.tpl = null; render(); } }, icon('chevron', 'qrs-md-back-i'), el('span', {}, 'All templates'));
    const head = el('header', { class: 'qrs-head' }, el('div', { class: 'qrs-h' }, back, el('h1', {}, t.name)),
      el('div', { class: 'qrs-tools' }, sendPreview(t.id, view.tplKind), on ? el('span', { class: 'qrs-btn qrs-md-inuse' }, icon('check', 'qrs-btn-i'), el('span', {}, 'In use')) : btn('blue', 'Use this template', () => useTemplate(t.id), 'check')));
    const seg = el('div', { class: 'qrs-md-seg', role: 'tablist', 'aria-label': 'The QR customers scan' }, [['table', 'Table QR'], ['takeaway', 'Takeaway QR'], ['menu', 'Menu QR']].map(([k, label]) =>
      el('button', { type: 'button', role: 'tab', class: view.tplKind === k ? 'on' : null, 'aria-selected': String(view.tplKind === k), onclick: () => { view.tplKind = k; render(); } }, label)));
    const stage = el('section', { class: 'qrs-md-stage', 'aria-label': `${t.name}, as customers see it` }, seg, phoneEl(t.id, view.tplKind, cats, true),
      el('button', { type: 'button', class: 'qrs-md-nav l', 'aria-label': `Previous: ${prev.name}`, onclick: () => step(-1) }, icon('chevron')),
      el('button', { type: 'button', class: 'qrs-md-nav r', 'aria-label': `Next: ${next.name}`, onclick: () => step(1) }, icon('chevron')),
      el('p', { class: 'qrs-md-cap' }, `‹ ${prev.name} · ${i + 1} of ${T.length} · ${next.name} ›`));
    const logo = design.logo ? el('span', { class: 'qrs-md-logo', style: `background-image:url("${design.logo.url}")` }) : el('span', { class: 'qrs-md-logo none' }, icon('addphoto'));
    const dishes = el('span', { class: 'qrs-md-dishes', 'aria-hidden': 'true' }, [0, 1, 2, 3].map(k => (k < 3 && have[k] ? el('span', { style: `background-image:url("${have[k].photo}")` }) : el('span', { class: 'none' }))));
    const swatch = (value, hex, name) => el('button', { type: 'button', role: 'radio', class: `qrs-md-dot${design.accent === value ? ' on' : ''}`, style: `--c:${hex}`, 'aria-checked': String(design.accent === value), 'aria-label': name,
      onclick: () => { if (design.accent !== value) storeDesign({ accent: value }); } });
    const side = el('div', { class: 'qrs-md-side' },
      el('section', { class: 'qrs-info qrs-md-mine' }, el('h3', {}, 'Make it yours'), el('p', {}, 'These go into every template, so switching keeps your look.'),
        el('div', { class: 'qrs-md-row' }, logo, el('div', {}, el('b', {}, 'Logo photo'), el('span', {}, 'Shown across the top, behind your name')), btn('qrs-md-sbtn', 'Change', () => openPhotos({ kind: 'logo' }))),
        el('div', { class: 'qrs-md-row' }, dishes, el('div', {}, el('b', {}, 'Dish photos'), el('span', {}, t.photos ? `${have.length} of ${all.length} dishes have a photo` : 'Not shown in this template')), btn('qrs-md-sbtn', 'Manage', () => { view.dishPhotos = true; view.noPhoto = false; render(); }))),
      el('section', { class: 'qrs-info qrs-md-acc' }, el('h3', {}, 'Accent colour'), el('p', {}, 'Buttons, tabs and the cart bar. First one is the template’s own.'),
        el('div', { class: 'qrs-md-sw', role: 'radiogroup', 'aria-label': 'Accent colour' }, swatch(null, t.accent, `${t.name}’s own`), ACCENTS.map(([hex, name]) => swatch(hex, hex, name)))),
      info('Same in every template', ['Your dishes and prices, live from the POS', 'Sold-out dishes greyed as “Sold out” (Availability app)', 'Search, cart, Help bell and order status in the same place; the payment page is the same for all', 'No reprint: QRs keep working when you switch']));
    return [head, el('div', { class: 'qrs-md-body' }, stage, side)];
  }

  // ---------- Photos (Update Pack 5, G and its photo security rules; Update Pack 6, F5 and J; Update Pack 7, B4) ----------
  // The Gallery is on the photo server (photos.js, server/photos), never on the tablet:
  // - QS9 Choose logo photo (Make it yours › Logo photo › Change) and QS13 Choose photo for a dish (Dish photos, and an
  //   event's dish: EV6, EV5), with + Add photos; QS11 the same while photos arrive: each one checking, waiting, added
  //   ("Added just now") or not used, and Done;
  // - QS10 Add photos to your Gallery: the phone's QR (works once, 10 minutes, closed with the sheet: R3), Device camera,
  //   Device gallery;
  // - QS12 Dish photos: every dish of the menu with its photo, Change / + Add photo, No photo (n), + Add photos to Gallery.
  // Everyone adds and picks photos: no new access levels; the owner defines them once the whole software is built
  // (owner, 9 Dec 2026; the ones already live stay as they are). Picked photos are the server's rebuilt ones, by their
  // addresses (R8.3).
  const PH = () => window.RestroPhotos;
  const ADDED_NOW = 15 * MIN, RECENT = 7 * DAY;
  const phUrl = u => PH()?.photoUrl?.(u) || photoUrl(u);
  const bgOf = u => (phUrl(u) ? `background-image:url("${phUrl(u)}")` : null);
  // R10: a photo that wasn't used shows one of four plain reasons (the server's words, written as in the designs); the
  // tablet's own "Photos couldn't be reached" stays as it is; anything else is the plainest one
  const PHOTO_REASONS = { 'Not a photo file': 'Not a photo file', 'Too large': 'Too large', "Photo couldn't be read": 'Photo couldn’t be read', "This photo can't be used": 'This photo can’t be used' };
  const reasonText = r => { const k = String(r || '').replace(/’/g, "'"); return PHOTO_REASONS[k] || (k.startsWith('Photos couldn') ? String(r) : 'This photo can’t be used'); };
  // the batch on its way, as the server checks it: { via: 'phone' | 'device', id, files, counts, state, sent, total, hidden, stop }
  let up = null;
  const upFiles = () => (up ? up.files : []);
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
      onUpload();
    });
  }
  // (the sheet turns into the picker once the phone has opened the QR's link, or photos come)
  function onUpload() {
    if (!dialog.open) return;
    if (pop?.kind === 'addphotos' && up && pop.phone?.id === up.id && (up.opened || up.files.length)) { pop.handed = true; pop = pop.back || { kind: 'photos', target: { kind: 'gallery' }, tab: 'all', picked: null }; }
    if (pop?.kind === 'photos' || pop?.kind === 'addphotos' || view.dishPhotos) render();
  }
  // a dish of the menu, its category, and its photo (the menu's; in an event, the event's own first)
  function menuDish(id) { for (const c of menuCats()) { const d = c.items.find(i => i.id === id); if (d) return { d, c }; } return null; }
  const dishRef = id => (PH()?.dishPhoto(id) || null);
  // Open the Gallery's photos to pick one: target { kind: 'logo' } · { kind: 'dish', id } · { kind: 'event', id, own } · { kind: 'gallery' }
  function openPhotos(target, back = null) {
    const cur = target.kind === 'logo' ? design.logo?.id : target.kind === 'dish' ? dishRef(target.id)?.id : target.kind === 'event' ? back?.draft?.photo?.id || (target.own ? null : dishRef(target.id)?.id) : null;
    pop = { kind: 'photos', target, tab: 'all', picked: cur || null, back, scroll: 0 };
    loadGallery(); render();
  }
  function loadGallery(force = false) {
    if (!PH()?.ready()) return;
    PH().gallery(force).then(() => { if (dialog.open && (pop?.kind === 'photos' || view.dishPhotos)) render(); })
      .catch(e => { if (pop?.kind === 'photos') { pop.err = e.message; render(); } });
  }
  // QS10: the sheet; a phone link starts as it opens (R3: works once, 10 minutes)
  function openAdd(back = null) {
    if (!PH()?.ready()) { toast('Photos need the restaurant’s cloud connection', null, null); return; }
    pop = { kind: 'addphotos', back, phone: null, err: null };
    render();
    const mine = pop;
    PH().start('phone').then(b => {
      if (pop !== mine) { PH().close(b.id); return; }
      mine.phone = b; startWatch('phone', b); render();
    }).catch(e => { if (pop === mine) { mine.err = e.message; render(); } });
  }
  // (the sheet closed before the phone opened its link: the link ends now, R3.2)
  function sheetClosed(p) { if (p?.kind === 'addphotos' && p.phone && !p.handed) { PH().close(p.phone.id); if (up?.id === p.phone.id) { up.stop?.(); up = null; } } }
  // Device camera / Device gallery: this tablet's own photos (the RESTRO Android app's camera and photo picker)
  function pickDevice(camera) {
    if (!PH()?.ready()) { toast('Photos need the restaurant’s cloud connection', null, null); return; }
    const input = el('input', camera ? { type: 'file', accept: 'image/*', capture: 'environment' } : { type: 'file', accept: 'image/jpeg,image/png,image/webp,image/heic,image/heif', multiple: true });
    input.addEventListener('change', async () => {
      const files = [...(input.files || [])].slice(0, 50); if (!files.length) return;
      const from = pop; let back = from?.kind === 'addphotos' ? from.back : from;
      if (from?.kind === 'addphotos') { sheetClosed(from); from.handed = true; }
      if (back?.kind !== 'photos') back = back?.kind === 'dish' || back?.kind === 'own' ? { kind: 'photos', target: { kind: 'event', id: back.id || null, own: back.kind === 'own' }, tab: 'all', picked: null, back } : { kind: 'photos', target: { kind: 'gallery' }, tab: 'all', picked: null };
      try {
        const b = await PH().start('device');
        startWatch('device', b, files.length);
        pop = back; render();
        const mine = up;
        await PH().send(b.id, files, () => { if (up === mine) { mine.sent++; onUpload(); } });
      } catch (e) { toast(e.message, null, null); }
    });
    input.click();
  }
  const ago = t => Date.now() - (Number(t) || 0);
  // QS9 / QS11 / QS13: the picker
  function photosBody() {
    const t = pop.target, all = PH()?.cached() || [], signed = Boolean(PH()?.ready());
    const logoId = design.logo?.id, used = new Set(Object.values(PH()?.dishPhotos() || {}).map(p => p.id));
    const dish = t.kind === 'dish' ? menuDish(t.id) : null;
    const evDish = t.kind === 'event' ? (t.own ? form?.menu.own.find(d => d.id === t.id) || pop.back?.draft || null : menuDish(t.id)?.d) : null;
    const name = dish?.d.name || evDish?.name || pop.back?.draft?.name?.trim() || '';
    const title = t.kind === 'logo' ? 'Choose logo photo' : t.kind === 'gallery' ? 'Your Gallery' : name ? `Choose photo for ${name}` : 'Choose a photo';
    const sub = `From your Gallery · ${plural(all.length, 'photo')} · add more from your phone or this device`;
    const going = up && !up.hidden;
    const head = el('div', { class: 'qph-head' }, el('div', { class: 'qph-ht' }, el('h3', {}, title), el('p', {}, sub)),
      btn('tint qph-add', 'Add photos', () => openAdd(pop), 'plus'),
      el('button', { type: 'button', class: 'qph-x', 'aria-label': 'Close', onclick: closePop }, icon('close')));
    let strip = null;
    if (going) {
      const c = up.counts, total = up.via === 'device' ? Math.max(up.total, c.total) : c.total;
      strip = el('div', { class: 'qph-strip', role: 'status' }, el('b', {}, `Uploading from ${up.via === 'phone' ? 'your phone' : 'this device'} · ${c.checked} of ${total} checked`),
        el('span', { class: 'qph-bar', 'aria-hidden': 'true' }, el('i', { style: `width:${total ? +(c.added / total * 100).toFixed(2) : 0}%` })),
        c.failed ? el('span', { class: 'qph-bad' }, `${c.failed} couldn’t be used`) : el('span', {}));
    }
    const TABS = [['all', 'All'], ['recent', 'Recent'], ['dishes', 'Dishes'], ['logo', 'Logo']];
    const tabs = el('div', { class: 'qph-tabs', role: 'tablist' }, TABS.map(([k, label]) => el('button', { type: 'button', role: 'tab', class: `qph-tab${pop.tab === k ? ' on' : ''}`, 'aria-selected': String(pop.tab === k), onclick: () => { pop.tab = k; pop.scroll = 0; render(); } }, label)));
    const show = all.filter(p => pop.tab === 'recent' ? ago(p.addedAt) < RECENT : pop.tab === 'dishes' ? used.has(p.id) : pop.tab === 'logo' ? p.id === logoId : true);
    // (QS11: the batch's photos first, as they come: added, checking, waiting, or not used)
    const mineAdded = new Set(upFiles().filter(f => f.state === 'added').map(f => f.photo));
    const pending = pop.tab === 'all' && going ? upFiles().filter(f => f.state !== 'added') : [];
    const tile = p => {
      const on = pop.picked === p.id, fresh = ago(p.addedAt) < ADDED_NOW || mineAdded.has(p.id);
      return el('button', { type: 'button', class: `qph-tile${on ? ' on' : ''}`, style: bgOf(p.urls.sq400?.webp || p.urls['400']?.webp), 'aria-pressed': String(on), 'aria-label': `Photo added ${new Date(p.addedAt).toLocaleDateString('en-IN')}`,
        onclick: () => { if (going || t.kind === 'gallery') return; pop.picked = on ? null : p.id; render(); } },
        on ? el('span', { class: 'qph-tick' }, icon('check')) : null,
        p.id === logoId ? el('span', { class: 'qph-tag dark' }, 'Logo') : fresh ? el('span', { class: 'qph-tag' }, 'Added just now') : null);
    };
    const waitTile = f => el('div', { class: `qph-tile ${f.state}`, role: 'img', 'aria-label': f.state === 'failed' ? reasonText(f.reason) : f.state === 'checking' ? 'Checking' : 'Waiting' },
      f.state === 'failed' ? [el('span', { class: 'qph-bang', 'aria-hidden': 'true' }, '!'), el('b', {}, reasonText(f.reason))]
        : f.state === 'checking' ? [el('i', { class: 'qph-spin', 'aria-hidden': 'true' }), el('b', {}, 'Checking…')] : el('b', {}, 'Waiting…'));
    const fresh = all.filter(p => mineAdded.has(p.id)), rest = show.filter(p => !mineAdded.has(p.id));
    const tiles = pop.tab === 'all' && going ? [...fresh.map(tile), ...pending.map(waitTile), ...rest.map(tile)] : show.map(tile);
    const empty = !signed ? 'Photos come with the restaurant’s cloud connection.'
      : pop.err ? pop.err : !tiles.length ? (pop.tab === 'all' ? 'No photos yet. Add photos from your phone or this device.' : 'None here yet.') : null;
    const grid = el('div', { class: 'qph-scroll', onscroll: e => { if (pop) pop.scroll = e.target.scrollTop; } }, empty ? el('p', { class: 'qph-empty' }, empty) : el('div', { class: 'qph-grid' }, tiles));
    let foot;
    const picked = all.find(p => p.id === pop.picked) || null;
    if (going || t.kind === 'gallery') {
      foot = el('div', { class: 'qph-foot up' }, el('div', { class: 'qph-ft' }, el('b', {}, 'Photos appear here one by one as each passes the check.'), el('span', {}, 'Keep using the POS; you don’t need to wait.')),
        btn('qph-done', 'Done', () => { if (up) up.hidden = true; if (t.kind === 'gallery') closePop(); else render(); }));
    } else if (t.kind === 'logo') {
      const restaurant = window.RestroRestaurantName?.value || '';
      const banner = picked ? (picked.urls.banner?.webp || picked.urls['800']?.webp) : design.logo?.url;
      foot = el('div', { class: 'qph-foot' }, el('div', { class: 'qph-lprev', style: bgOf(banner) }, el('b', {}, restaurant), el('span', {}, `${tableLabel(floor().tables[0]?.name ?? '7')}`)),
        el('div', { class: 'qph-ft' }, el('b', {}, 'Logo photo preview'), el('span', {}, 'A real photo of your logo or name board. It fills the top of your menu, behind your name; a round or square logo sits in the middle.')),
        btn('qph-cancel', 'Cancel', closePop), (() => { const b = btn('blue qph-use', 'Use as logo photo', () => usePhoto(picked)); b.disabled = !picked; return b; })());
    } else {
      const d = dish?.d || evDish || {}, cat = dish?.c || menuCats().find(c => c.id === (evDish?.cat || menuDish(t.id)?.c.id));
      const price = t.kind === 'event' && pop.back?.draft?.price ? Number(pop.back.draft.price) : d.price;
      const thumb = picked ? (picked.urls.sq400?.webp || picked.urls['400']?.webp) : null;
      foot = el('div', { class: 'qph-foot' }, el('div', { class: 'qph-dprev' }, el('span', { class: 'qph-dthumb', style: bgOf(thumb) }),
          el('span', { class: 'qph-dt' }, el('span', { class: 'qph-dn' }, vegMark(d.veg !== false), el('b', {}, name)), el('span', {}, `${inr(price)}${cat ? ` · ${cat.name}` : ''}`))),
        el('div', { class: 'qph-ft' }, el('b', {}, t.kind === 'event' ? 'How it shows on the event menu' : 'How it shows on the menu'), el('span', {}, t.kind === 'event' ? 'This dish’s photo for this event only.' : 'This dish’s photo, everywhere it appears.')),
        btn('qph-cancel', 'Cancel', closePop), (() => { const b = btn('blue qph-use', t.kind === 'event' ? 'Use for this event' : `Use for ${name}`, () => usePhoto(picked)); b.disabled = !picked; return b; })());
    }
    return [head, strip, tabs, grid, foot];
  }
  function usePhoto(p) {
    const t = pop?.target; if (!p || !t) return;
    if ((t.kind === 'logo' && p.id === design.logo?.id) || (t.kind === 'dish' && p.id === dishRef(t.id)?.id)) { pop = pop.back || null; render(); return; }
    const ref = PH().ref(p);
    if (t.kind === 'logo') { storeDesign({ logo: { id: p.id, url: ref.banner } }); pop = pop.back || null; render(); toast('Logo photo changed'); return; }
    if (t.kind === 'dish') { PH().setDishPhoto(t.id, ref); pop = pop.back || null; render(); toast(`Photo set for ${menuDish(t.id)?.d.name || 'the dish'}`); return; }
    if (t.kind === 'event' && pop.back?.draft) { pop.back.draft.photo = ref; pop = pop.back; render(); }
  }
  // QS10
  function addBody() {
    const ph = pop.phone, restaurant = window.RestroRestaurantName?.value || '';
    const left = ph ? Math.max(0, Math.ceil((ph.expiresAt - Date.now()) / 1000)) : 0;
    const exp = ph ? `Works once · expires in ${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')} · only for ${restaurant}` : '';
    const qr = ph ? el('div', { class: 'qph-qr' }, qrSvg(ph.link, null, '#111111', 'qph-qrsvg')) : el('div', { class: 'qph-qr wait' }, pop.err ? el('p', {}, pop.err) : el('i', { class: 'qrs-spin' }));
    const card = (ic, title, sub, fn) => el('button', { type: 'button', class: 'qph-dev', onclick: fn }, el('span', { class: 'qph-devi' }, icon(ic)), el('span', { class: 'qph-devt' }, el('b', {}, title), el('span', {}, sub)));
    return [el('div', { class: 'qph-head' }, el('div', { class: 'qph-ht' }, el('h3', {}, 'Add photos to your Gallery'), el('p', {}, 'Logo photo and dish photos all come from your Gallery')),
        el('button', { type: 'button', class: 'qph-x', 'aria-label': 'Close', onclick: closePop }, icon('close'))),
      el('div', { class: 'qph-ways' },
        el('section', { class: 'qph-phone' }, qr, el('div', { class: 'qph-pt' }, el('span', { class: 'qph-best' }, 'BEST · MANY AT ONCE'), el('h4', {}, 'From your phone'),
          el('ol', {}, el('li', {}, 'Scan this code with your phone'), el('li', {}, 'Pick photos from your phone, or take them now'), el('li', {}, 'They appear in your Gallery here')),
          el('p', { class: 'qph-exp' }, exp))),
        el('div', { class: 'qph-devs' }, card('camera', 'Device camera', 'Take a photo with this device', () => pickDevice(true)), card('image', 'Device gallery', 'Photos already on this device', () => pickDevice(false)))),
      el('p', { class: 'qph-own' }, el('b', {}, 'Use photos you took or own.'), ' Photos copied from Google, Zomato or other websites usually belong to someone else. You’re responsible for the photos you upload, so stick to your own.'),
      el('p', { class: 'qph-safe' }, icon('shield'), 'Every photo is checked before it’s added: real photo files only, scanned, rebuilt clean, and checked for inappropriate content.')];
  }
  // (the countdown under the QR, each second, without drawing the sheet again)
  setInterval(() => {
    if (!dialog.open || pop?.kind !== 'addphotos' || !pop.phone) return;
    const node = root?.querySelector('.qph-exp'); if (!node) return;
    const left = Math.max(0, Math.ceil((pop.phone.expiresAt - Date.now()) / 1000));
    node.textContent = `Works once · expires in ${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')} · only for ${window.RestroRestaurantName?.value || ''}`;
    if (!left) { const p = pop; pop = p.back || null; render(); }
  }, 1000);
  // QS12: every dish of the menu with its photo
  function dishPhotosPage() {
    const cats = menuCats(), all = cats.flatMap(c => c.items), have = all.filter(d => dishRef(d.id)), missing = all.length - have.length;
    const onlyMissing = view.noPhoto && missing > 0;
    const back = el('button', { type: 'button', class: 'qrs-btn qrs-md-back', onclick: () => { view.dishPhotos = false; view.noPhoto = false; render(); } }, icon('chevron', 'qrs-md-back-i'), el('span', {}, 'Menu design'));
    const head = el('header', { class: 'qrs-head' }, el('div', { class: 'qrs-h' }, back, el('h1', {}, 'Dish photos')),
      el('div', { class: 'qrs-tools' }, el('span', { class: 'qph-have' }, el('span', { class: 'qph-bar g', 'aria-hidden': 'true' }, el('i', { style: `width:${all.length ? Math.round(have.length / all.length * 100) : 0}%` })), `${have.length} of ${all.length} have a photo`),
        el('button', { type: 'button', class: `qph-nophoto${onlyMissing ? ' on' : ''}`, 'aria-pressed': String(onlyMissing), disabled: !missing, onclick: () => { view.noPhoto = !view.noPhoto; render(); } }, `No photo (${missing})`),
        btn('tint qph-addg', 'Add photos to Gallery', () => openAdd(null), 'plus')));
    const card = (d, c) => {
      const r = dishRef(d.id);
      return el('div', { class: 'qph-dcard', role: 'listitem' },
        r ? el('span', { class: 'qph-dimg', style: bgOf(r.url), role: 'img', 'aria-label': `${d.name} photo` }) : el('span', { class: 'qph-dimg none', role: 'img', 'aria-label': 'No photo' }, icon('image'), el('small', {}, 'No photo')),
        el('span', { class: 'qph-dn' }, vegMark(d.veg !== false), el('b', {}, d.name)), el('span', { class: 'qph-dp' }, inr(d.price)),
        r ? btn('qph-dbtn', 'Change', () => openPhotos({ kind: 'dish', id: d.id })) : btn('tint qph-dbtn add', 'Add photo', () => openPhotos({ kind: 'dish', id: d.id }), 'plus'));
    };
    const sections = cats.map(c => { const items = c.items.filter(d => !onlyMissing || !dishRef(d.id)); return items.length ? el('section', { class: 'qph-dsec' }, el('h3', {}, c.name.toUpperCase()), el('div', { class: 'qph-dgrid', role: 'list' }, items.map(d => card(d, c)))) : null; });
    return [head, el('div', { class: 'qrs-scroll qph-dscroll' }, sections)];
  }
  // A dish's thumbnail in New event's menu step: its event photo (tagged), else its menu photo, else Add photo
  function evThumb(id, own, cls = '') {
    const m = form?.menu, p = own ? m?.own.find(d => d.id === id)?.photo : m?.changes.get(id)?.photo, menu = own ? null : dishRef(id);
    const url = phUrl(p?.sq || p?.url) || phUrl(menu?.sq || menu?.url);
    if (!url) return dishThumb(cls);
    return el('span', { class: `qrs-dthumb ${cls}`.trim(), style: bgOf(url), role: 'img', 'aria-label': p && !own ? 'Event photo' : 'Photo' }, p && !own ? el('em', { class: 'qph-evtag' }, 'Event photo') : null);
  }

  // ---------- pop-ups ----------
  // kind: help | create | send | preview (Send me a preview) | delete | delete-many | replace | test | pause | devices; an
  // event's: end | delete-event | replace-event | etable (one event table's QR) | delete-etable. One opened from an event
  // table's own (Send, Replace QR, Delete: table) goes back to it when closed without doing it; done, all close and the
  // toast says so.
  function openPop(kind, data = {}) {
    if (kind === 'help' && pop?.kind === 'help') { closePop(); return; }
    if (kind === 'create' && askTemplate()) return;
    pop = { kind, ...data };
    if (kind === 'create') pop.ticked = new Set(data.one ? [data.ids[0]] : data.ids);
    if (kind === 'send') { pop.size = 'a6'; pop.language = 'en'; }
    if (kind === 'pause') pop.choice = '30m';
    if (kind === 'test') startTest();
    render();
  }
  const backTo = p => (p && p.kind !== 'etable' && p.event && p.table ? { kind: 'etable', event: p.event, table: p.table } : null);
  function closePop() {
    if (!pop) return false;
    const p = pop; sheetClosed(p);
    pop = p.kind === 'photos' || p.kind === 'addphotos' ? p.back || null : backTo(p);
    clearInterval(testTimer); render(); return true;
  }
  const popHead = (title, sub) => el('div', { class: 'qrs-pop-h' }, el('div', {}, el('h3', {}, title), sub ? el('p', {}, sub) : null), el('button', { type: 'button', class: 'qrs-x', 'aria-label': 'Close', onclick: closePop }, icon('close')));
  const label = text => el('p', { class: 'qrs-plabel' }, text);
  // The card's language (owner, 17 Nov 2026; Update Pack 7, C7): English first (picked to start with), the region's
  // language (by the GSTIN in Business details, else the state a tablet found from its location, else the address; none
  // when none tells, or when it is Hindi), Hindi, then a ▾ list of every other choice: each language alone or with
  // English. Picked from the list, the chip shows it.
  const langWord = code => { const n = c => window.RestroPrefs?.langOf?.(c)?.native || c, [a, b] = String(code).split('+'); return b ? `${n(a)} +\u00a0 ${n(b)}` : n(a); };
  function langPicks() {
    const P = window.RestroPrefs, region = P?.regionLanguage?.() || null, chips = ['en', region !== 'hi' ? region : null, 'hi'].filter(Boolean);
    const options = (P?.langs || []).filter(l => l.code !== 'en').flatMap(l => [...(chips.includes(l.code) ? [] : [l.code]), `en+${l.code}`]);
    const listed = !chips.includes(pop.language), set = code => { pop.language = code; pop.langList = false; render(); };
    const more = el('button', { type: 'button', class: `qrs-pick qrs-more${listed ? ' on' : ''}`, 'aria-haspopup': 'listbox', 'aria-expanded': String(Boolean(pop.langList)),
      onclick: () => { pop.langList = !pop.langList; render(); } }, el('span', {}, listed ? langWord(pop.language) : 'More languages'), icon('chevron', 'qrs-more-i'));
    const name = code => { const [a, b] = code.split('+'); return b ? `English and ${P.langOf(b).name}` : P.langOf(a).name; };
    const list = pop.langList ? el('div', { class: 'qrs-langs', role: 'listbox', 'aria-label': 'Card language' }, options.map(code =>
      el('button', { type: 'button', role: 'option', class: `qrs-lang${pop.language === code ? ' on' : ''}`, 'aria-selected': String(pop.language === code), onclick: () => set(code) },
        el('b', {}, langWord(code)), el('small', {}, name(code)), pop.language === code ? icon('check', 'qrs-lang-i') : null))) : null;
    return el('div', { class: 'qrs-picks qrs-lpicks' }, chips.map(code => pick(pop.language === code, langWord(code), () => set(code))), el('div', { class: 'qrs-more-w' }, more, list));
  }
  const pick = (on, text, onclick, extra, before) => el('button', { type: 'button', class: `qrs-pick${on ? ' on' : ''}`, 'aria-pressed': String(on), onclick }, before || null, el('span', {}, text), extra || null);
  function popEl() {
    if (!pop) return null;
    const { tables, areas } = floor();
    let body = null, cls = pop.kind;
    if (pop.kind === 'help') body = [popHead('Table QRs', 'One QR per table. Customers order and pay from their table.'),
      el('div', { class: 'qrs-hgrid' },
        el('section', {}, el('h4', {}, 'What these tiles do'), el('ul', {}, el('li', {}, el('b', {}, 'Create a table QR'), ': pick one table without a QR'), el('li', {}, el('b', {}, 'Create QRs for all tables'), ': makes QRs only for tables without an active QR'), el('li', {}, el('b', {}, 'Long-press a table'), ' to select several, then Print, Send or Delete them'))),
        el('section', {}, el('h4', {}, 'Where to put it'), el('ul', {}, el('li', {}, 'On each table: a table card or a sticker'), el('li', {}, 'Each QR belongs to one table only'), el('li', {}, 'Not at the counter: use the Takeaway QR'))),
        el('section', {}, el('h4', {}, 'What the customer gets'), el('ul', {}, el('li', {}, 'Menu → cart → pay, with the table already set'), el('li', {}, 'KOT prints as Dine-in once payment is confirmed'), el('li', {}, 'Help bell: waiter, water, bill, receipt'), el('li', {}, 'Pay the table’s bill on the phone'))),
        el('section', {}, el('h4', {}, 'Reprint or replace'), el('ul', {}, el('li', {}, el('b', {}, 'Reprint'), ': same QR, the old print keeps working'), el('li', {}, el('b', {}, 'Replace'), ': new QR, the old one stops working')))),
      el('p', { class: 'qrs-pfoot' }, 'Tap anywhere outside to close')];
    else if (pop.kind === 'create') {
      const list = pop.ids.map(id => tables.find(t => t.id === id)).filter(t => t && !qrOfTable(t.id));
      if (pop.one) {
        const choices = tables.filter(t => !qrOfTable(t.id) && (view.area === 'all' || t.area === view.area)), chosen = [...pop.ticked][0];
        body = [popHead('Create a table QR', 'Tables without an active QR'), label('PICK A TABLE'),
          el('div', { class: 'qrs-picks' }, choices.map(t => pick(chosen === t.id, tableLabel(t.name), () => { pop.ticked = new Set([t.id]); render(); }))),
          el('p', { class: 'qrs-pnote' }, 'Tables come from your floor plan. Each table can have one active QR.'),
          el('div', { class: 'qrs-pbar' }, btn('', 'Cancel', closePop), btn('blue', `Create for ${tableLabel(tables.find(t => t.id === chosen)?.name ?? '')}`, () => createTables([chosen]), 'plus', { off: !chosen }))];
      } else {
        const n = [...pop.ticked].filter(id => list.some(t => t.id === id)).length;
        body = [popHead(`Create QRs for ${list.length} ${list.length === 1 ? 'table' : 'tables'}`, 'These tables don’t have an active QR'), label('SELECTED · TAP TO UNTICK'),
          el('div', { class: 'qrs-picks' }, list.map(t => pick(pop.ticked.has(t.id), tableLabel(t.name), () => { pop.ticked.has(t.id) ? pop.ticked.delete(t.id) : pop.ticked.add(t.id); render(); }, null, pop.ticked.has(t.id) ? icon('check', 'qrs-pick-i') : null))),
          el('p', { class: 'qrs-pnote' }, 'Each table gets one QR with its number on it. Print or send them afterwards.'),
          el('div', { class: 'qrs-pbar' }, btn('', 'Cancel', closePop), btn('blue', `Create for ${n} ${n === 1 ? 'table' : 'tables'}`, () => createTables(list.filter(t => pop.ticked.has(t.id)).map(t => t.id)), 'plus', { off: !n }))];
        cls = 'create';
      }
    } else if (pop.kind === 'send' && pop.event) {
      // (Update Pack 6: an event's QR, all its event tables' QRs, or one event table's, in one colour PDF)
      const e = events.find(x => x.id === pop.event), one = e && pop.table ? eventTables(e).find(x => x.id === pop.table) : null;
      if (!e || (pop.table && !one)) { pop = null; return null; }
      const tables = e.qrs === 'tables', b = window.RestroPrefs?.get?.('business') || {}, email = maskEmail(b.email), phone = maskPhone(b.phone, b.phoneCountry);
      body = [popHead(one ? `Send ${eventTableLabel(one)} QR` : tables ? 'Send all event table QRs' : `Send ${e.name} QR`, ['Colour PDF', one ? eventTableLabel(one) : tables ? tablesWords(e) : (MODES[e.mode] || MODES.both).label, e.name].join(' · ')), label('PRINT SIZE'),
        el('div', { class: 'qrs-picks' }, [['a6', 'Table card', 'A6'], ['sticker', 'Sticker', '10 × 10 cm'], ['a4', 'A4 sheet', '4 per page']].map(([id, t, x]) => pick(pop.size === id, t, () => { pop.size = id; render(); }, el('small', {}, x)))),
        label('CARD LANGUAGE'),
        langPicks(),
        label('SENDS TO THE BUSINESS’S REGISTERED CONTACTS'),
        el('dl', { class: 'qrs-contacts' }, el('div', {}, el('dt', {}, 'Email'), el('dd', {}, icon('mail'), email || 'Not added yet')), el('div', {}, el('dt', {}, 'WhatsApp'), el('dd', {}, icon('chat'), phone || 'Not added yet'))),
        el('p', { class: 'qrs-pnote' }, 'Colour, print-ready PDF: print, laminate or make stickers. To change these contacts: Settings › Business details. Download comes with the web dashboard.'),
        el('div', { class: 'qrs-pbar' }, btn('wa', 'WhatsApp', () => sendEvent(e, 'whatsapp', phone, one), 'chat', { off: !phone || !online(), why: !online() ? 'Needs internet' : '' }),
          btn('blue', 'Email', () => sendEvent(e, 'email', email, one), 'mail', { off: !email || !online(), why: !online() ? 'Needs internet' : '' }))];
      cls = 'send';
    } else if (pop.kind === 'etable' || pop.kind === 'delete-etable' || pop.kind === 'replace-event') {
      // (owner, 16 Nov 2026) One event table's QR, as a table QR in its panel: its card, Reprint · Send · Replace QR ·
      // Delete; and Replace QR for the whole event's QR (as the Takeaway QR's). Not once the event has ended.
      const e = events.find(x => x.id === pop.event), t = e && pop.table ? eventTables(e).find(x => x.id === pop.table) : null;
      if (!e || (pop.table && !t) || (pop.kind !== 'replace-event' && !t) || evState(e).state === 'ended') { pop = null; return null; }
      const name = t ? eventTableLabel(t) : e.name, hist = (t ? tableHistory(e, t) : historyLine(e)), why = !online() ? 'Needs internet' : '', only = eventTables(e).length < 2;
      if (pop.kind === 'etable') body = [popHead(name, hist), el('div', { class: 'qrs-evbox' }, eventCardEl(e, t)),
        el('div', { class: 'qrs-pbtns' }, btn('tint', 'Reprint', () => { pop = null; render(); printEvent(e, t); }, 'print'), btn('', 'Send', () => openPop('send', { event: e.id, table: t.id }), 'send', { off: !online(), why }),
          btn('', 'Replace QR', () => openPop('replace-event', { event: e.id, table: t.id }), 'replace'),
          btn('del', 'Delete', () => openPop('delete-etable', { event: e.id, table: t.id }), 'trash', { off: only || !online(), why: only ? 'Only table left' : why, showWhy: true })),
        el('p', { class: 'qrs-note' }, el('b', {}, 'Reprint'), ' prints the same QR, in colour when the printer can; ', el('b', {}, 'Send'), ' sends a colour PDF. ', el('b', {}, 'Replace'), ' makes a new QR; the old one stops working.')];
      else if (pop.kind === 'delete-etable') body = [popHead(`Delete the ${name} QR?`, hist.replace(' · not printed or sent yet', '')),
        el('div', { class: 'qrs-warnbox' }, `The printed QR and link on ${name} `, el('b', {}, 'stop working'), '. Customers at that table can’t order by QR.'),
        el('p', { class: 'qrs-pnote dark' }, 'Only want a fresh copy? Use ', el('b', {}, 'Reprint'), '. Card damaged or copied? Use ', el('b', {}, 'Replace QR'), '.'),
        el('div', { class: 'qrs-pbar' }, btn('', 'Keep QR', closePop), btn('red', 'Delete QR', () => deleteEventTable(e, t), 'trash', { off: only || !online(), why: only ? 'Only table left' : 'Needs internet', showWhy: true }))];
      else body = [popHead(`Replace the ${name} QR?`, hist.replace(' · not printed or sent yet', '')),
        el('div', { class: 'qrs-greybox' }, t ? ['You’ll get a ', el('b', {}, 'new QR'), ` for ${name}. The QR printed on the table now will `, el('b', {}, 'stop working'), ', so print the new one and put it on the table.']
          : ['You’ll get a ', el('b', {}, 'new QR'), `. The ${name} QR printed now will `, el('b', {}, 'stop working'), '. Links you posted online stop working too. Print the new one and put it up.']),
        el('p', { class: 'qrs-pnote dark' }, 'Only need a fresh copy of the same QR? Use ', el('b', {}, 'Reprint'), ' instead.'),
        el('div', { class: 'qrs-pbar' }, btn('', 'Cancel', closePop), btn('blue', 'Replace QR', () => replaceEventQr(e, t), 'replace'))];
      cls = pop.kind === 'etable' ? 'etable' : pop.kind === 'delete-etable' ? 'delete' : 'replace';
    } else if (pop.kind === 'own' || pop.kind === 'dish') {
      // (New event's menu: EV5 an event-only dish, EV6 a dish for this event)
      if (!form) { pop = null; return null; }
      body = pop.kind === 'own' ? ownPopBody() : dishPopBody(); if (!body) return null;
    } else if (pop.kind === 'end' || pop.kind === 'delete-event') {
      // (Update Pack 6, D: End now and Delete, asked first as Delete QR is)
      const e = events.find(x => x.id === pop.event); if (!e) { pop = null; return null; }
      if (pop.kind === 'end') body = [popHead(`End ${e.name} now?`, datesText(e)),
        el('div', { class: 'qrs-warnbox' }, `Its QR${e.qrs === 'tables' ? 's' : ''} `, el('b', {}, 'stop taking orders now'), `, not at ${clock(e.end)}${daysApart(Date.now(), e.end) ? ` on ${weekdayDate(e.end)}` : ''}. Customers who scan see “This event has ended.”`),
        el('div', { class: 'qrs-pbar' }, btn('', 'Keep it on', closePop), btn('red', 'End now', () => endEvent(e), 'stop', { off: !online(), why: 'Needs internet', showWhy: true }))];
      else body = [popHead(`Delete ${e.name}?`, datesText(e)),
        el('div', { class: 'qrs-warnbox' }, `Its QR${e.qrs === 'tables' ? 's' : ''} and link${e.qrs === 'tables' ? 's' : ''} `, el('b', {}, 'stop working'), ', and its event menu goes with it. It has no orders, so no takings are lost.'),
        el('div', { class: 'qrs-pbar' }, btn('', 'Keep event', closePop), btn('red', 'Delete event', () => deleteEvent(e), 'trash', { off: !online() || hasOrders(e), why: 'Needs internet', showWhy: true }))];
      cls = 'delete';
    } else if (pop.kind === 'preview') {
      // (Send me a preview, as Send (QS4): the design and the QR it is seen as, the registered contacts, WhatsApp or Email)
      const t = tplOf(pop.tpl); if (!t) { pop = null; return null; }
      const b = window.RestroPrefs?.get?.('business') || {}, email = maskEmail(b.email), phone = maskPhone(b.phone, b.phoneCountry), inUse = tplOf(design.template), why = !online() ? 'Needs internet' : '';
      body = [popHead('Send me a preview', ['Link', t.name, PREVIEW_AS.find(([k]) => k === pop.as)?.[1]].filter(Boolean).join(' · ')), label('SEE IT AS'),
        el('div', { class: 'qrs-picks' }, PREVIEW_AS.map(([k, text]) => pick(pop.as === k, text, () => { pop.as = k; render(); }))),
        label('SENDS TO THE BUSINESS’S REGISTERED CONTACTS'),
        el('dl', { class: 'qrs-contacts' }, el('div', {}, el('dt', {}, 'Email'), el('dd', {}, icon('mail'), email || 'Not added yet')), el('div', {}, el('dt', {}, 'WhatsApp'), el('dd', {}, icon('chat'), phone || 'Not added yet'))),
        el('p', { class: 'qrs-pnote' }, `A link to open ${t.name} on your phone, with your logo photo, dishes, prices and photos. Only a preview: nothing can be ordered from it${inUse && inUse.id !== t.id ? `, and customers keep seeing ${inUse.name} until you tap Use this template` : ''}. To change these contacts: Settings › Business details.`),
        el('div', { class: 'qrs-pbar' }, btn('wa', 'WhatsApp', () => sendPreviewTo(t, 'whatsapp', phone), 'chat', { off: !phone || !online(), why }),
          btn('blue', 'Email', () => sendPreviewTo(t, 'email', email), 'mail', { off: !email || !online(), why }))];
      cls = 'send';
    } else if (pop.kind === 'send') {
      const list = pop.ids.map(id => records.find(r => r.id === id)).filter(Boolean), r0 = list[0];
      if (!r0) { pop = null; return null; }
      const isTable = r0.kind === 'table', names = list.map(r => r.name);
      const inAreas = [...new Set(list.map(r => tables.find(t => t.id === r.table)?.area))];
      const where = isTable ? (list.length > 1 && inAreas.length === 1 && !pop.all ? areas.find(a => a.id === inAreas[0])?.name : null) : null;
      const title = !isTable ? `Send ${r0.kind === 'takeaway' ? 'Takeaway' : 'Menu'} QR` : pop.all ? 'Send all table QRs' : list.length === 1 ? `Send ${tableLabel(r0.name)} QR` : `Send ${list.length} table QRs`;
      const sub = ['Colour PDF', !isTable ? (r0.kind === 'takeaway' ? 'Takeaway' : 'Menu · view only') : list.length === 1 ? tableLabel(r0.name) : where || `${list.length} tables`, isTable ? (list.length === 1 ? 'Dine-in' : tablesText(names)) : null].filter(Boolean).join(' · ');
      const b = window.RestroPrefs?.get?.('business') || {}, email = maskEmail(b.email), phone = maskPhone(b.phone, b.phoneCountry);
      body = [popHead(title, sub), label('PRINT SIZE'),
        el('div', { class: 'qrs-picks' }, [['a6', 'Table card', 'A6'], ['sticker', 'Sticker', '10 × 10 cm'], ['a4', 'A4 sheet', '4 per page']].map(([id, t, x]) => pick(pop.size === id, t, () => { pop.size = id; render(); }, el('small', {}, x)))),
        label('CARD LANGUAGE'),
        langPicks(),
        label('SENDS TO THE BUSINESS’S REGISTERED CONTACTS'),
        el('dl', { class: 'qrs-contacts' }, el('div', {}, el('dt', {}, 'Email'), el('dd', {}, icon('mail'), email || 'Not added yet')), el('div', {}, el('dt', {}, 'WhatsApp'), el('dd', {}, icon('chat'), phone || 'Not added yet'))),
        el('p', { class: 'qrs-pnote' }, 'Colour, print-ready PDF: print, laminate or make stickers. To change these contacts: Settings › Business details. Download comes with the web dashboard.'),
        el('div', { class: 'qrs-pbar' }, btn('wa', 'WhatsApp', () => sendQrs(list, 'whatsapp', phone), 'chat', { off: !phone || !online(), why: !online() ? 'Needs internet' : '' }),
          btn('blue', 'Email', () => sendQrs(list, 'email', email), 'mail', { off: !email || !online(), why: !online() ? 'Needs internet' : '' }))];
    } else if (pop.kind === 'delete' || pop.kind === 'replace') {
      const r = records.find(x => x.id === pop.id); if (!r) { pop = null; return null; }
      const name = r.kind === 'table' ? tableLabel(r.name) : r.kind === 'takeaway' ? 'Takeaway' : 'Menu', online2 = r.kind !== 'table' ? ' Links you posted online stop working too.' : '';
      if (pop.kind === 'delete') body = [popHead(`Delete the ${name} QR?`, historyLine(r).replace(' · not printed or sent yet', '')),
        el('div', { class: 'qrs-warnbox' }, r.kind === 'table' ? [`The printed QR and link on ${name} `, el('b', {}, 'stop working'), `. Customers at that table won’t be able to order by QR until you create a new one.`]
          : [`The printed ${name} QR and its link `, el('b', {}, 'stop working'), `.${online2} Customers can’t use it until you create a new one.`]),
        el('p', { class: 'qrs-pnote dark' }, 'Only want a fresh copy? Use ', el('b', {}, 'Reprint'), '. Card damaged or copied? Use ', el('b', {}, 'Replace QR'), '.'),
        el('div', { class: 'qrs-pbar' }, btn('', 'Keep QR', closePop), btn('red', 'Delete QR', () => deleteQrs([r]), 'trash', { off: !online(), why: 'Needs internet', showWhy: true }))];
      else body = [popHead(`Replace the ${name} QR?`, historyLine(r).replace(' · not printed or sent yet', '')),
        el('div', { class: 'qrs-greybox' }, r.kind === 'table' ? ['You’ll get a ', el('b', {}, 'new QR'), ` for ${name}. The QR printed on the table now will `, el('b', {}, 'stop working'), ', so print the new one and put it on the table.']
          : ['You’ll get a ', el('b', {}, 'new QR'), `. The ${name} QR printed now will `, el('b', {}, 'stop working'), `.${online2} Print the new one and put it up.`]),
        el('p', { class: 'qrs-pnote dark' }, 'Only need a fresh copy of the same QR? Use ', el('b', {}, 'Reprint'), ' instead.'),
        el('div', { class: 'qrs-pbar' }, btn('', 'Cancel', closePop), btn('blue', 'Replace QR', () => replaceQr(r), 'replace'))];
    } else if (pop.kind === 'delete-many') {
      const list = pickedRecords(), names = list.map(r => r.name), inAreas = [...new Set(list.map(r => tables.find(t => t.id === r.table)?.area))];
      const where = inAreas.length === 1 ? `${areas.find(a => a.id === inAreas[0])?.name} · ` : '';
      body = [popHead(`Delete ${list.length} table QRs?`, `${where}${tablesText(names)}`),
        el('div', { class: 'qrs-warnbox' }, `The printed QRs and links on ${tablesText(names, ' and ')} `, el('b', {}, 'stop working'), '. Customers at those tables can’t order by QR until you create new ones.'),
        el('p', { class: 'qrs-pnote dark' }, 'Only want fresh copies? Use ', el('b', {}, 'Print'), ' or ', el('b', {}, 'Send'), '. Cards damaged or copied? Replace them one by one.'),
        el('div', { class: 'qrs-pbar' }, btn('', 'Keep QRs', closePop), btn('red', `Delete ${list.length} QRs`, () => deleteQrs(list), 'trash', { off: !online(), why: 'Needs internet', showWhy: true }))];
    } else if (pop.kind === 'test' && pop.event) {
      // (Update Pack 6: an event's QR, or any of its event tables' QRs)
      const e = events.find(x => x.id === pop.event); if (!e) { pop = null; return null; }
      const tables = e.qrs === 'tables', hit = tables ? eventTables(e).find(t => t.code === pop.hit) : null;
      if (pop.result === 'ok') body = [el('span', { class: 'qrs-big-i ok' }, icon('bigtick')), el('h3', { class: 'ok' }, `${hit ? eventTableLabel(hit) : e.name} QR works`),
        el('p', {}, hit ? `Scanned just now from a phone. The event menu opened with ${eventTableLabel(hit)} set.` : 'Scanned just now from a phone. The event menu opened.'), el('div', { class: 'qrs-pbar one' }, btn('blue', 'Done', closePop))];
      else if (pop.result === 'fail') body = [el('span', { class: 'qrs-big-i bad' }, '!'), el('h3', { class: 'bad' }, 'Didn’t get a scan'),
        el('p', {}, 'No scan arrived in 1 minute. If the phone couldn’t read the card, it may be damaged, faded or wet.'),
        el('div', { class: 'qrs-pbar' }, btn('', tables ? 'Print all' : 'Reprint', () => { closePop(); printEvent(e); }, 'print'), btn('blue', 'Try again', () => { startTest(); render(); }))];
      else { const left = Math.max(0, Math.ceil((pop.started + TEST_WAIT - Date.now()) / 1000));
        body = [el('span', { class: 'qrs-big-i wait' }, el('i', { class: 'qrs-spin' })), el('h3', {}, tables ? 'Scan an event table’s QR now' : `Scan ${e.name}’s QR now`),
          el('p', {}, tables ? 'Use any phone. Point its camera at any event table’s card.' : 'Use any phone. Point its camera at the card.', el('br'), 'Waiting for the scan… ', el('b', { class: 'qrs-left' }, `0:${String(left).padStart(2, '0')}`)),
          el('div', { class: 'qrs-pbar one' }, btn('', 'Cancel', closePop))]; }
    } else if (pop.kind === 'test') {
      const r = records.find(x => x.id === pop.id); if (!r) { pop = null; return null; }
      const name = r.kind === 'table' ? tableLabel(r.name) : r.kind === 'takeaway' ? 'Takeaway' : 'Menu';
      if (pop.result === 'ok') body = [el('span', { class: 'qrs-big-i ok' }, icon('bigtick')), el('h3', { class: 'ok' }, `${name} QR works`),
        el('p', {}, r.kind === 'table' ? `Scanned just now from a phone. The menu opened with ${name} set.` : 'Scanned just now from a phone. The menu opened.'), el('div', { class: 'qrs-pbar one' }, btn('blue', 'Done', closePop))];
      else if (pop.result === 'fail') body = [el('span', { class: 'qrs-big-i bad' }, '!'), el('h3', { class: 'bad' }, 'Didn’t get a scan'),
        el('p', {}, 'No scan arrived in 1 minute. If the phone couldn’t read the card, it may be damaged, faded or wet.'),
        el('div', { class: 'qrs-pbar' }, btn('', 'Reprint', () => { closePop(); printQrs([r]); }, 'print'), btn('blue', 'Try again', () => { startTest(); render(); }))];
      else { const left = Math.max(0, Math.ceil((pop.started + TEST_WAIT - Date.now()) / 1000));
        body = [el('span', { class: 'qrs-big-i wait' }, el('i', { class: 'qrs-spin' })), el('h3', {}, `Scan ${name}${r.kind === 'table' ? '’s' : ''} QR now`),
          el('p', {}, r.kind === 'table' ? `Use any phone. Point its camera at the card on ${name}.` : 'Use any phone. Point its camera at the card.', el('br'), 'Waiting for the scan… ', el('b', { class: 'qrs-left' }, `0:${String(left).padStart(2, '0')}`)),
          el('div', { class: 'qrs-pbar one' }, btn('', 'Cancel', closePop))]; }
    } else if (pop.kind === 'pause') {
      const label2 = { '30m': 'Pause for 30 min', '1h': 'Pause for 1 hour', day: 'Pause for 1 business day', hand: 'Pause until turned on' }[pop.choice];
      body = [popHead('Pause QR ordering', 'Same choices when you turn the switch off. For a rush or a kitchen issue.'), label('FOR HOW LONG'),
        el('div', { class: 'qrs-picks' }, [['30m', '30 min'], ['1h', '1 hour'], ['day', '1 business day'], ['hand', 'Until turned on']].map(([id, t]) => pick(pop.choice === id, t, () => { pop.choice = id; render(); }))),
        el('div', { class: 'qrs-greybox list' }, el('b', {}, 'While paused'), el('span', {}, `· Table and Takeaway QRs show the menu with “${CUSTOMER_PAUSED}”`), el('span', {}, '· Orders already paid keep going to the kitchen'), el('span', {}, '· The Menu QR works as normal')),
        el('div', { class: 'qrs-pbar' }, btn('', 'Cancel', closePop), btn('blue', label2, () => pauseFor(pop.choice), 'pause'))];
    } else if (pop.kind === 'devices') { body = devicesBody(); cls = `devices ${body.cls}`; body = body.kids; }
    else if (pop.kind === 'byarea') { body = byAreaBody(areas); if (!body) return null; }
    else if (pop.kind === 'photos') body = photosBody();
    else if (pop.kind === 'addphotos') body = addBody();
    return el('div', { class: `qrs-scrim k-${pop.kind}`, onclick: e => { if (e.target === e.currentTarget && pop?.kind !== 'test') closePop(); } },
      el('div', { class: `qrs-pop ${cls}`, role: 'dialog', 'aria-modal': 'true', 'aria-label': pop.kind,
        onclick: e => { if (pop?.langList && !e.target.closest?.('.qrs-more-w')) { pop.langList = false; render(); } } }, body));
  }
  // The path check (QS44–QS47): Internet → Printer device → Kitchen printer, as far as each step is known
  // (the devices pop-ups' pieces: a step's box, the arrow between steps, how a printer is linked)
  const devLink = k => (k.link === 'wifi' ? 'Wi-Fi' : k.link === 'bluetooth' ? 'Bluetooth' : 'Wired');
  const devBox = (state, ic, title, chip, lines) => el('section', { class: `qrs-dev ${state}` }, el('h4', {}, icon(ic), el('span', {}, title)), el('span', { class: 'qrs-dev-chip' }, chip), lines.filter(Boolean).map(l => el('p', {}, l)));
  const devArrow = () => el('span', { class: 'qrs-dev-arrow', 'aria-hidden': 'true' }, icon('arrow'));
  function devicesBody() {
    const ev = pop?.event ? events.find(x => x.id === pop.event) : null; if (ev) return evDevicesBody(ev);
    const p = pathNow(), broken = brokenStep(p), kitchen = (p.printers || []).map(k => ({ ...k, name: kName(k) }));
    const linkName = devLink, box = devBox, arrow = devArrow;
    const internet = box(p.internet ? 'ok' : 'bad', 'wifi', 'Internet', p.internet ? 'Connected' : 'No internet',
      p.internet ? [p.wifiInternet === false ? 'Wi-Fi internet: not connected' : 'Wi-Fi internet', p.mobileVia ? `Mobile data: ${p.mobileVia}` : null] : ['Wi-Fi internet: not connected', 'Mobile data: no device is on it']);
    const printerBox = (k, many) => {
      const name = many ? k.name || 'Kitchen printer' : 'Kitchen printer', deviceOff = cable(k) && k.device?.on === false;
      if (deviceOff) return box('off', 'print', name, 'Can’t check', [linkName(k), k.link === 'bluetooth' ? 'The device it’s paired with is off' : 'The device it’s plugged into is off']);
      if (k.state === 'ok') return box('ok', 'print', name, 'Connected', [linkName(k), k.paper === 'ok' ? 'Paper OK' : null, k.backup && kitchen.some(x => x !== k && x.state !== 'ok') ? 'Backup printer · printing all KOTs' : null]);
      if (k.link === 'wifi') return box('bad', 'print', name, 'Not reachable', ['Wi-Fi', 'No device can reach it', many ? null : 'Check power, paper and Wi-Fi']);
      // (Bluetooth, Update Pack 6 EV10: "Check power, paper and that it’s near Handheld 2")
      return box('bad', 'print', name, 'Not connected', k.link === 'bluetooth' ? ['Bluetooth', `Check power, paper and that it’s near ${k.device?.name || 'its printer device'}`] : ['Wired', 'Check power, cable and paper']);
    };
    const deviceBox = (k, many) => k.device?.on === false ? box('bad', 'monitor', 'Printer device', 'Off', [k.device.lastSeen ? `Last seen ${clock(k.device.lastSeen)}` : null])
      : box('ok', 'monitor', 'Printer device', 'On', [`${many ? k.name || 'Kitchen printer' : 'Kitchen printer'} ${k.link === 'bluetooth' ? 'paired here' : 'plugged in here'}`]);
    const many = kitchen.length > 1, working = kitchen.filter(k => k.state === 'ok' && (!cable(k) || k.device?.on !== false));
    let sub, text;
    if (broken) sub = REASONS[broken].devices;
    else if (many && working.length < kitchen.length) sub = `QR ordering is on · ${working.map(k => k.name).join(' and ')} ${working.length === 1 ? 'is' : 'are'} printing`;
    else if (p.mobileVia && p.wifiInternet === false) sub = 'QR ordering is on · orders are coming in on mobile data';
    else sub = 'QR ordering is on · every step works';
    const tries = { internet: 'restart the internet router, or turn on mobile data on any one device. QR ordering turns back on by itself.', device: 'turn on the printer device, or plug the kitchen printer into another device. QR ordering turns back on by itself.',
      wired: 'check the printer is on, the cable is in and it has paper. QR ordering turns back on by itself.', wifi: 'check the printer is on, has paper and is on the restaurant Wi-Fi. QR ordering turns back on by itself.',
      printers: 'get either kitchen printer working. QR ordering turns back on by itself as soon as one prints.' };
    if (broken === 'wired' && kitchen[0]?.link === 'bluetooth') tries.wired = `check the printer is on, has paper and is near ${kitchen[0].device?.name || 'its printer device'}. QR ordering turns back on by itself.`;
    if (broken) text = el('p', { class: 'qrs-pnote dark' }, el('b', {}, 'Try:'), ` ${tries[broken]}`);
    else if (many && working.length < kitchen.length) { const backup = working.find(k => k.backup) || working[0], down = kitchen.filter(k => !working.includes(k));
      text = el('p', { class: 'qrs-pnote dark backup' }, `${backup.name} is ${backup.backup ? 'your backup printer' : 'the first kitchen printer that works'}, so it prints ${down.map(k => `${k.name}’s`).join(' and ')} dishes along with its own until ${down.length === 1 ? `printer ${down[0].name.replace(/^Kitchen printer\s*/i, '') || down[0].name}` : 'they'} ${down.length === 1 ? 'is' : 'are'} back. Bill and receipt printers don’t count.`); }
    else if (p.mobileVia && p.wifiInternet === false) text = el('p', { class: 'qrs-pnote dark' }, `${p.mobileVia} takes in QR orders and sends them over the Wi-Fi to the printer device. Nothing to do.`);
    // (a web browser can't see the printers: only the RESTRO Android app reports them, ANDROID-BRIDGE.md)
    else text = el('p', { class: 'qrs-pnote dark' }, path ? 'Nothing to do.' : 'Nothing to do. The printer device and the kitchen printers show here in the RESTRO Android app.');
    let flow, cls = 'one';
    if (!kitchen.length) flow = el('div', { class: 'qrs-flow' }, internet);
    else if (!many) { const k = kitchen[0]; flow = el('div', { class: 'qrs-flow' }, internet, arrow(), cable(k) ? [deviceBox(k), arrow()] : null, printerBox(k)); cls = cable(k) ? 'three' : 'two'; }
    else { flow = el('div', { class: 'qrs-flow many' }, internet, arrow(), el('div', { class: 'qrs-flow-rows' }, kitchen.map(k => el('div', { class: `qrs-flow-row${cable(k) ? '' : ' solo'}` }, cable(k) ? [deviceBox(k, true), arrow()] : null, printerBox(k, true))))); cls = 'many'; }
    return { cls, kids: [popHead(many ? 'Devices and kitchen printers' : 'Devices and kitchen printer', sub), flow, text, el('div', { class: 'qrs-pbar one' }, btn('', 'Close', closePop))] };
  }
  // An event's devices and printers (Update Pack 6, H; EV10, EV11): its own path, Internet → its printer devices → its
  // printers, as the Android app reports it. One printer down pauses it; with more, the first one still working prints
  // the down one's dishes too.
  function evDevicesBody(e) {
    const ep = evPathOf(e), ks = (ep?.printers || []).map(k => ({ ...k, name: kName(k) })), many = ks.length > 1, broken = ep ? evBroken(ep) : null;
    const ok = ks.filter(working), down = ks.filter(k => !working(k)), backup = down.length && ok.length ? ok[0] : null;
    const devs = [...new Map(ks.filter(k => cable(k) && k.device?.name).map(k => [k.device.name, k.device])).values()];
    const net = !ep ? pathNow().internet : ep.internet;
    const internet = devBox(net ? 'ok' : 'bad', 'wifi', 'Internet', net ? 'Connected' : 'No internet',
      !ep ? [net ? 'This device is online' : 'This device is offline'] : devs.length ? devs.map(d => (net ? `${d.internet === 'wifi' ? 'Wi-Fi' : 'Mobile data'} on ${d.name}` : `No mobile data or Wi-Fi on ${d.name}`)) : [net ? 'Wi-Fi' : 'No Wi-Fi']);
    // (what it prints, Settings › Printers: shown for the only printer, as EV10)
    const job = k => { const r = window.RestroPrefs?.get?.('printers')?.[k.id]?.role; return r === 'both' ? 'Prints KOTs, bills and receipts' : r === 'kitchen' ? 'Prints KOTs' : null; };
    const printerBox = k => {
      const name = many ? k.name : 'Event printer';
      if (cable(k) && k.device?.on === false) return devBox('off', 'print', name, 'Can’t check', [devLink(k), k.link === 'bluetooth' ? 'The device it’s paired with is off' : 'The device it’s plugged into is off']);
      if (working(k)) return devBox('ok', 'print', name, 'Connected', [many && cable(k) && k.device?.name ? `${devLink(k)} · on ${k.device.name}` : devLink(k), many ? null : job(k),
        k === backup ? (ok.length === 1 ? 'Printing all event KOTs' : `Printing ${down.map(x => `${x.name}’s`).join(' and ')} dishes too`) : null]);
      if (k.link === 'wifi') return devBox('bad', 'print', name, 'Not reachable', ['Wi-Fi', many ? null : job(k), many ? 'Check power and paper' : 'Check power, paper and Wi-Fi']);
      return devBox('bad', 'print', name, 'Not connected', [devLink(k), many ? null : job(k), many ? 'Check power and paper'
        : k.link === 'bluetooth' ? `Check power, paper and that it’s near ${k.device?.name || 'its printer device'}` : 'Check power, cable and paper']);
    };
    const deviceBox = k => (k.device?.on === false ? devBox('bad', 'monitor', 'Printer device', 'Off', [k.device.name || null, k.device.lastSeen ? `Last seen ${clock(k.device.lastSeen)}` : null])
      : devBox('ok', 'monitor', 'Printer device', 'On', [k.device?.name || null, k.device?.away ? 'At the event' : null]));
    let sub;
    if (broken) sub = `${e.name} ${EV_REASONS[broken].devices}`;
    else if (backup) sub = `${e.name} is on · ${ok.map(k => k.name).join(' and ')} ${ok.length === 1 ? 'is' : 'are'} printing`;
    else sub = ep ? `${e.name} is on · every step works` : `${e.name} is on`;
    const near = ks[0]?.device?.name || 'its printer device';
    const tries = { internet: `turn on mobile data or Wi-Fi on ${devs.map(d => d.name).join(' or ') || 'the event’s printer device'}.`, device: `turn on ${near}.`,
      wired: ks[0]?.link === 'bluetooth' ? `turn the printer on, check the paper and keep it near ${near}.` : 'turn the printer on, check the cable and the paper.',
      wifi: 'turn the printer on, check the paper and that it’s on the Wi-Fi.', printers: 'get any one event printer working.' };
    // ("until printer 1 is back": Event printer 1, as EV11 says it)
    const short = k => (/^event printer\s+\S/i.test(k.name) ? k.name.replace(/^event printer\s+/i, 'printer ') : k.name);
    const text = broken ? el('p', { class: 'qrs-pnote dark' }, el('b', {}, 'Only this event is paused.'), ' Your restaurant’s QRs keep working. ', el('b', {}, 'Try:'), ` ${tries[broken]} The event turns back on by itself.`)
      : backup ? el('p', { class: 'qrs-pnote dark' }, `${down.map(k => `${k.name}’s`).join(' and ')} dishes print on ${backup.name} along with its own until ${down.length === 1 ? short(down[0]) : 'they'} ${down.length === 1 ? 'is' : 'are'} back. An event’s printers only back up each other: event KOTs never print at the restaurant, and restaurant KOTs never print at the event.`)
      : el('p', { class: 'qrs-pnote dark' }, ep ? 'Nothing to do.' : 'Nothing to do. The event’s printer devices and printers show here in the RESTRO Android app.');
    let flow, cls = 'one';
    if (!ks.length) flow = el('div', { class: 'qrs-flow' }, internet);
    else if (!many) { const k = ks[0]; flow = el('div', { class: 'qrs-flow' }, internet, devArrow(), cable(k) ? [deviceBox(k), devArrow()] : null, printerBox(k)); cls = cable(k) ? 'three' : 'two'; }
    else { flow = el('div', { class: 'qrs-flow many' }, internet, devArrow(), el('div', { class: 'qrs-flow-rows' }, ks.map(k => el('div', { class: `qrs-flow-row${cable(k) ? '' : ' solo'}` }, cable(k) ? [deviceBox(k), devArrow()] : null, printerBox(k))))); cls = 'many'; }
    return { cls: `${cls} ev`, kids: [popHead(`${e.name} · devices and printers`, sub), flow, text, el('div', { class: 'qrs-pbar one' }, btn('', 'Close', closePop))] };
  }
  // ak••••••@gmail.com, +91 98••• ••210
  function maskEmail(v) { const m = /^([^@\s]+)@(.+)$/.exec(String(v || '').trim()); return m ? `${m[1].slice(0, 2)}••••••@${m[2]}` : ''; }
  function maskPhone(v, iso) {
    const d = String(v || '').replace(/\D/g, ''); if (d.length < 6) return '';
    const code = (window.RestroProfile?.countries || []).find?.(c => c.iso === iso)?.code || '91';
    const masked = d.slice(0, 2) + '•'.repeat(Math.max(0, d.length - 5)) + d.slice(-3);
    return `+${code} ${masked.length === 10 ? `${masked.slice(0, 5)} ${masked.slice(5)}` : masked}`;
  }

  // ---------- doing things ----------
  const pickedRecords = () => (view.picked ? [...view.picked].map(id => records.find(r => r.id === id)).filter(Boolean) : []);
  // (the Event QRs pill opens on its Events tab)
  function go(page) { view.page = page; view.picked = null; pop = null; form = null; view.evAvail = null; view.tpl = null; view.tplKind = 'table'; view.dishPhotos = false; view.noPhoto = false; if (page === 'event') view.evTab = 'events'; render(); }
  function goHome() { document.querySelector('#system-home')?.click(); if (dialog.open) dialog.close(); }
  function tapCard(r) {
    if (view.picked) { view.picked.has(r.id) ? view.picked.delete(r.id) : view.picked.add(r.id); if (!view.picked.size) view.picked = null; }
    else view.selected = r.id;
    render();
  }
  // Long-press a table card (as Orders' delete mode): several can be ticked, in every area, for Print, Send or Delete
  function holdCard(r) { if (view.picked) return; view.picked = new Set([r.id]); pop = null; try { navigator.vibrate?.(20); } catch {} render(); }
  function stopPicking() { view.picked = null; render(); }
  function holdable(node, tap, hold) {
    let timer = 0, held = false, start = null;
    node.addEventListener('pointerdown', e => { if (e.button) return; held = false; start = [e.clientX, e.clientY]; clearTimeout(timer); timer = setTimeout(() => { held = true; start = null; hold(); }, 500); });
    node.addEventListener('pointermove', e => { if (start && Math.hypot(e.clientX - start[0], e.clientY - start[1]) > 10) { clearTimeout(timer); start = null; } });
    for (const type of ['pointerup', 'pointercancel', 'pointerleave']) node.addEventListener(type, () => { clearTimeout(timer); start = null; });
    node.addEventListener('click', e => { if (held) { held = false; e.preventDefault(); return; } tap(); });
    node.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); tap(); } });
    node.addEventListener('contextmenu', e => e.preventDefault());
  }
  const nameOf = r => (r.kind === 'table' ? `${tableLabel(r.name)} QR` : r.kind === 'takeaway' ? 'Takeaway QR' : 'Menu QR');
  const manyWords = (list, verb) => (list.length === 1 ? `${nameOf(list[0])} ${verb}` : `${list.length} ${list.every(r => r.kind === 'table') ? 'table ' : ''}QRs ${verb}`);
  // (a table renamed in Floor: the card printed or sent now shows its new name)
  const freshName = r => (r.kind === 'table' ? floor().tables.find(t => t.id === r.table)?.name ?? r.name : null);

  function createTables(ids) {
    const { tables } = floor(), made = [];
    for (const id of ids) { const t = tables.find(x => x.id === id); if (t && !qrOfTable(t.id)) { const r = makeQr('table', t); records.push(r); made.push(r); } }
    if (!made.length) { closePop(); return; }
    view.selected = made[0].id; pop = null; store();
    toast(made.length === 1 ? `QR created for ${tableLabel(made[0].name)}` : `QRs created for ${tablesText(made.map(r => r.name), ' and ')}`, ['Print now', () => printQrs(made)]);
  }
  function createOne(kind) {
    if (qrOfKind(kind) || askTemplate()) return;
    const r = makeQr(kind); records.push(r); store();
    toast(`${nameOf(r)} created`, ['Print now', () => printQrs([r])]);
  }
  function replaceQr(r) {
    const at = Date.now(), name = freshName(r) ?? r.name, code = newCode();
    Object.assign(r, { code, path: pathFor(r.kind, name, code), replacedAt: at, replacedBy: who() });
    if (r.kind === 'table') r.name = name;
    for (const k of ['printedAt', 'printedBy', 'sentAt', 'sentBy', 'quietOk', 'prev']) delete r[k];
    pop = null; store();
    toast(`${r.kind === 'table' ? tableLabel(r.name) : r.kind === 'takeaway' ? 'Takeaway' : 'Menu'} has a new QR · the old one no longer works`, ['Print now', () => printQrs([r])]);
  }
  function deleteQrs(list) {
    if (!online()) return;
    const ids = new Set(list.map(r => r.id));
    records = records.filter(r => !ids.has(r.id)); for (const id of ids) window.RestroSync?.removed('qr', id);
    if (ids.has(view.selected)) view.selected = null;
    view.picked = null; pop = null; store();
    toast(manyWords(list, 'deleted'));
  }
  function cardFine(r) { r.quietOk = Date.now() + QUIET_HIDE; store(); }

  // Print (J): on the receipt (bill) printer of this device, in colour when the printer can print colour (owner, 9 Dec
  // 2026), as the card on screen: the heading, the title, the number tile and the link in the card's colour, the QR's
  // squares black so it always scans; a printer that prints black only prints it in black. The Android app prints each
  // card (RESTRODevice.printer.printQr); in a browser, its print page, in colour (a black-only printer greys it).
  // A card's QR for the app: { size (modules a side), rows ('1' dark, '0' light; the square round the mark already
  // cleared), tile: { x, y, size } (in modules: the mark's rounded square) | null }
  function qrOfCard(url, mark) {
    const rows = modules(url); if (!rows) return null;
    const n = rows.length; if (!mark) return { size: n, rows: [...rows], tile: null };
    const { tile, clear } = markTile(n), c0 = (n - clear) / 2, t0 = (n - tile) / 2;
    return { size: n, rows: rows.map((line, r) => (r >= c0 && r < c0 + clear ? line.slice(0, c0) + '0'.repeat(clear) + line.slice(c0 + clear) : line)), tile: { x: t0, y: t0, size: tile } };
  }
  function printCard(r) {
    const k = KINDS[r.kind], name = freshName(r), title = r.kind === 'table' ? tableLabel(name) : k.title, mark = r.kind === 'table' ? name : null;
    return { kind: r.kind, accent: k.accent, restaurant: window.RestroRestaurantName?.value || '', heading: k.heading, title, mark, lines: [...k.lines], note: k.note || null,
      linkLabel: 'QR not scanning? Type this link', link: linkOf(r), url: urlOf(r), qr: qrOfCard(urlOf(r), mark) };
  }
  function printQrs(list) {
    list = list.filter(Boolean); if (!list.length) return;
    printCards(list.map(printCard), ok => {
      if (!ok) { toast(`${manyWords(list, 'didn’t print')} · check the receipt printer`); return; }
      const at = Date.now(), by = who();
      for (const r of list) { if (!records.includes(r)) continue; r.printedAt = at; r.printedBy = by; delete r.prev; const n = freshName(r); if (n != null) r.name = n; }
      store(); toast(manyWords(list, 'printed'));
    });
  }
  function printCards(cards, done) {
    const printer = window.RESTRODevice?.printer;
    if (typeof printer?.printQr === 'function') Promise.resolve(printer.printQr({ cards })).then(res => done(!(res === false || res?.ok === false)), () => done(false));
    else { printPage(cards); done(true); }
  }
  // (Update Pack 6) An event's cards for printing and sending: one QR for the whole event (its name, dates and line), or
  // each event table's (its number on the QR, the event's name and dates under it); one: only that event table's
  function eventPrintCards(e, one = null) {
    const restaurant = window.RestroRestaurantName?.value || '', linkLabel = 'QR not scanning? Type this link';
    const card = (path, title, mark, heading, lines) => ({ kind: 'event', accent: KINDS.event.accent, restaurant, heading, title, mark, lines, note: null, linkLabel, link: `${HOST}/${path}`, url: `https://${HOST}/${path}`, qr: qrOfCard(`https://${HOST}/${path}`, mark) });
    if (e.qrs === 'tables') { const w = tableWords(e); return (one ? [one] : eventTables(e)).map(t => card(t.path, eventTableLabel(t), tableMark(t), w.heading, [w.date, w.text])); }
    const mode = MODES[e.mode] || MODES.both;
    return e.path ? [card(e.path, e.name, null, mode.heading, [datesText(e), mode.line])] : [];
  }
  const eventWords = (e, n, one = null) => (one ? `${eventTableLabel(one)} QR` : e.qrs === 'tables' ? `${n} event table ${n === 1 ? 'QR' : 'QRs'}` : `${e.name} QR`);
  // (printed or sent: when and by whom, on the event and on each of its event tables printed or sent; found again by id,
  // as a change from another device may have loaded the events again meanwhile)
  function stampEvent(e, one, at, by, kind) {
    const ev = events.find(x => x.id === e.id); if (!ev) return;
    if (!one) { ev[`${kind}At`] = at; ev[`${kind}By`] = by; }
    for (const t of eventTables(ev)) if (!one || t.id === one.id) { t[`${kind}At`] = at; t[`${kind}By`] = by; }
    storeEvents();
  }
  function printEvent(e, one = null) {
    const cards = eventPrintCards(e, one), words = eventWords(e, cards.length, one); if (!cards.length) return;
    printCards(cards, ok => {
      if (!ok) { toast(`${words} didn’t print · check the receipt printer`); return; }
      stampEvent(e, one, Date.now(), who(), 'printed'); toast(`${words} printed`);
    });
  }
  function sendEvent(e, to, masked, one = null) {
    const send = window.RESTRODevice?.qr?.send, cards = eventPrintCards(e, one), words = eventWords(e, cards.length, one);
    if (typeof send !== 'function') { toast('Sending starts with the RESTRO Android app'); return; }
    const job = { to, size: pop?.size || 'a6', language: pop?.language || 'en', cards };
    pop = null; render();
    Promise.resolve(send(job)).then(res => {
      if (res === false || res?.ok === false) { toast(`${words} not sent · try again`); return; }
      stampEvent(e, one, Date.now(), who(), 'sent'); toast(`${words} sent to ${to === 'email' ? 'email' : 'WhatsApp'} ${masked}`);
    }, () => toast(`${words} not sent · try again`));
  }
  // Replace QR (owner, 16 Nov 2026): the whole event's QR, or one event table's (one), gets a new code; the old one stops
  // working (the cloud keeps which codes work), and the card shows "not printed yet" until it's printed or sent again
  function replaceEventQr(e, one = null) {
    const at = Date.now(), code = newCode(), x = one || e;
    Object.assign(x, { code, path: one ? `${slug()}/E${tableMark(one).replace(/[^A-Za-z0-9]+/g, '')}-${code}` : `${slug()}/${KINDS.event.prefix}-${code}`, replacedAt: at, replacedBy: who() });
    for (const k of ['printedAt', 'printedBy', 'sentAt', 'sentBy']) delete x[k];
    pop = null; storeEvents();
    toast(`${one ? eventTableLabel(one) : e.name} has a new QR · the old one no longer works`, ['Print now', () => { const ev = events.find(v => v.id === e.id); if (ev) printEvent(ev, one ? eventTables(ev).find(t => t.id === one.id) || null : null); }]);
  }
  // Delete an event table's QR: that table leaves the event, and its QR stops working (needs the internet, as Delete
  // QR); the event keeps at least one table
  function deleteEventTable(e, one) {
    if (!online() || eventTables(e).length < 2) return;
    e.tables = e.tables.filter(t => t !== one); pop = null; storeEvents(); toast(`${eventTableLabel(one)} QR deleted`);
  }
  // End now: it stops now, as at its end (then it shows under History); Delete: only an event with no orders (the cloud
  // stops its codes)
  function endEvent(e) {
    if (!online() || evState(e).state !== 'live') return;
    e.endedAt = Date.now(); e.endedBy = who(); pop = null; storeEvents(); toast(`${e.name} ended`);
  }
  function deleteEvent(e) {
    if (!online() || hasOrders(e)) return;
    events = events.filter(x => x !== e); window.RestroSync?.removed('events', e.id);
    for (const k of ['events', 'history']) if (view.evPick[k] === e.id) view.evPick[k] = null;
    pop = null; storeEvents(); toast(`${e.name} deleted`);
  }
  // A card on the print page: the card on screen (cardEl, eventCardEl), from its print data, in its colour
  function printCardEl(c) {
    const k = KINDS[c.kind] || KINDS.table, accent = /^#[0-9A-F]{6}$/i.test(c.accent || '') ? c.accent : '#000000', ev = c.kind === 'event';
    const logo = (Array.from(String(c.restaurant || '').trim())[0] || 'R').toLocaleUpperCase('en-IN');
    return el('section', { class: `pq-card qrs-card k-${c.kind}${ev && c.mark ? ' k-etable' : ''}`, style: `--accent:${accent}` },
      el('div', { class: 'qrs-card-brand' }, el('span', { class: 'qrs-card-logo' }, logo), el('span', { class: 'qrs-card-name' }, c.restaurant)),
      el('div', { class: 'qrs-card-head' }, c.heading), qrSvg(c.url, c.mark, accent, 'qrs-card-qr'),
      el('div', { class: 'qrs-card-title' }, icon(k.icon, 'qrs-card-ti'), el('span', {}, c.title)),
      ev ? [el('div', { class: 'qrs-card-date' }, c.lines[0] || ''), el('div', { class: 'qrs-card-text' }, c.lines.slice(1).join(' '))]
        : el('div', { class: 'qrs-card-lines' }, c.lines.map(l => el('span', {}, l))),
      c.note ? el('div', { class: 'qrs-card-note' }, el('span', { class: 'qrs-card-bell' }, icon('bell')), el('span', {}, c.note)) : null,
      el('div', { class: 'qrs-card-rule' }), el('div', { class: 'qrs-card-type' }, c.linkLabel), el('div', { class: 'qrs-card-link' }, icon('link'), linkWords(c.link)));
  }
  function printPage(cards) {
    let page = document.querySelector('#print-qr');
    if (!page) { page = el('div', { id: 'print-qr', 'aria-hidden': 'true' }); document.body.append(page); }
    page.replaceChildren(...cards.map(printCardEl));
    // (the page printed is this one, not the Counter's bill: qr-studio.css and counter.css print the page named here)
    document.documentElement.dataset.print = 'qr';
    try { window.print(); } catch {}
  }
  addEventListener('afterprint', () => { if (document.documentElement.dataset.print === 'qr') delete document.documentElement.dataset.print; });
  // Send (G, J): a colour, print-ready PDF to the business's registered email or WhatsApp, made and sent by the cloud
  // (the Android app passes it on: RESTRODevice.qr.send)
  function sendQrs(list, to, masked) {
    const send = window.RESTRODevice?.qr?.send;
    if (typeof send !== 'function') { toast('Sending starts with the RESTRO Android app'); return; }
    const job = { to, size: pop?.size || 'a6', language: pop?.language || 'en', cards: list.map(printCard) };
    pop = null; render();
    Promise.resolve(send(job)).then(res => {
      if (res === false || res?.ok === false) { toast(`${manyWords(list, 'not sent')} · try again`); return; }
      const at = Date.now(), by = who();
      for (const r of list) { if (!records.includes(r)) continue; r.sentAt = at; r.sentBy = by; delete r.prev; const n = freshName(r); if (n != null) r.name = n; }
      store(); toast(`${manyWords(list, 'sent')} to ${to === 'email' ? 'email' : 'WhatsApp'} ${masked}`);
    }, () => toast(`${manyWords(list, 'not sent')} · try again`));
  }
  // Test scan (J): staff scan the card with any phone; the cloud reports the scan (RestroQrStudio.scanned)
  let testTimer = 0;
  function startTest() {
    clearInterval(testTimer); pop.started = Date.now(); pop.result = null;
    testTimer = setInterval(() => {
      if (!pop || pop.kind !== 'test') { clearInterval(testTimer); return; }
      if (Date.now() - pop.started >= TEST_WAIT) { pop.result = 'fail'; clearInterval(testTimer); render(); return; }
      const left = root?.querySelector('.qrs-left'); if (left) left.textContent = `0:${String(Math.max(0, Math.ceil((pop.started + TEST_WAIT - Date.now()) / 1000))).padStart(2, '0')}`;
    }, 250);
  }
  function scanned(scan) {
    const code = String(scan?.code || ''); if (!code) return;
    const at = Number(scan.at) || Date.now(), day = businessDay(at), s = scans[code] || {};
    scans[code] = { last: Math.max(Number(s.last) || 0, at), day, today: Number.isFinite(scan.today) ? scan.today : (s.day === day ? (Number(s.today) || 0) : 0) + 1, usual: Number.isFinite(scan.usual) ? scan.usual : Number(s.usual) || 0 };
    try { localStorage.setItem(SCANS_KEY, JSON.stringify(scans)); } catch {}
    // (a scan clears the quiet warning by itself)
    if (pop?.kind === 'test' && !pop.result && at >= pop.started - 2000) {
      const e = pop.event ? events.find(x => x.id === pop.event) : null;
      const hit = e ? (e.qrs === 'tables' ? eventTables(e).some(t => t.code === code) : e.code === code) : records.find(r => r.id === pop.id)?.code === code;
      if (hit) { pop.result = 'ok'; pop.hit = code; clearInterval(testTimer); }
    }
    changed();
  }
  // QR ordering by hand (I3): the switch or Pause for a while: 30 min · 1 hour · 1 business day (back on at the next
  // day's opening time, not when a break ends: owner, 14 Nov 2026) · Until turned on. Outside business hours (a break
  // too), the switch turns it on (staying open late) until the next opening, a break's end included; then the business
  // hours take over again.
  function pauseFor(choice) {
    const now = Date.now(), until = choice === '30m' ? now + 30 * MIN : choice === '1h' ? now + 60 * MIN : choice === 'day' ? nextOpening(now, true)?.at ?? now + DAY : null;
    pop = null; writeOrdering({ off: { until, choice, by: who(), at: now }, late: null });
  }
  function resume() { writeOrdering({ off: null, late: null }); }
  function switchTapped(st) {
    if (st.state === 'on') openPop('pause');
    else if (st.state === 'late') writeOrdering({ off: null, late: null });
    else if (st.state === 'paused' || st.state === 'hand') resume();
    else if (st.state === 'closed') writeOrdering({ off: null, late: { by: who(), at: Date.now(), until: nextOpening(Date.now())?.at ?? null } });
    else if (st.state === 'auto') openPop('devices');
  }

  // ---------- the toast (QS6, QS28) ----------
  const toastEl = el('div', { class: 'qrs-toast', role: 'status', 'aria-live': 'polite', hidden: true });
  // (ic: an icon, or none: owner, 27 Nov 2026, no tick on a message any more, in every app)
  function toast(text, action, ic = null) {
    clearTimeout(toastTimer);
    toastEl.replaceChildren(...[ic ? el('span', { class: 'qrs-toast-i' }, icon(ic)) : null, el('span', {}, text), action ? el('button', { type: 'button', class: 'qrs-toast-btn', onclick: () => { toastEl.hidden = true; action[1](); } }, action[0]) : null].filter(Boolean));
    toastEl.hidden = false;
    const ms = window.RESTRODevice?.recommendedTimeout?.(action ? 6000 : 3000, Boolean(action)) || (action ? 6000 : 3000);
    toastTimer = setTimeout(() => { toastEl.hidden = true; }, ms);
  }

  // ---------- drawing it all ----------
  const phoneAt = { key: null, top: 0 };
  let chipOn = null;
  function render() {
    if (!dialog.open) return;
    // (a field being typed in keeps the typing: Search table, New event's name)
    const st = ordering(), scroll = root?.querySelector('.qrs-scroll')?.scrollTop || 0, typing = ['.qrs-search input', '.qrs-nev .qrs-input', '#qrs-npre', '#qrs-nfrom', '#qrs-ncount'].find(q => document.activeElement?.matches?.(q));
    const chipX = root?.querySelector('.qrs-chipline')?.scrollLeft ?? null;
    const { tables } = floor();
    if (view.page === 'table' && !records.some(r => r.id === view.selected && r.kind === 'table' && tables.some(t => t.id === r.table))) view.selected = tables.map(t => qrOfTable(t.id)).find(Boolean)?.id || null;
    tally = null;
    const main = el('main', { class: `qrs-main p-${view.page}${view.page === 'event' && form ? ' f-new' : ''}${view.page === 'design' && view.tpl && !view.dishPhotos ? ' f-tpl' : ''}${view.page === 'design' && view.dishPhotos ? ' f-dish' : ''}` },
      view.page === 'table' ? tablePage(st) : view.page === 'event' ? eventPage() : view.page === 'design' ? designPage() : onePage(st, view.page));
    const fresh = el('div', { class: `qrs-root${view.page === 'table' ? '' : ' wide'}` }, el('span', { class: 'qrs-unit', 'aria-hidden': 'true' }), sideEl(st), main, view.page === 'table' ? panelEl() : null, popEl(), toastEl);
    if (root) root.replaceWith(fresh); else dialog.append(fresh);
    root = fresh;
    const sc = root.querySelector('.qrs-scroll'); if (sc) sc.scrollTop = scroll;
    const pg = root.querySelector('.qph-scroll'); if (pg && pop?.scroll) pg.scrollTop = pop.scroll;
    // (the area chips: the one picked in the middle when the page opens or another is picked, as on the Floor; else they
    // keep their place while the screen redraws)
    const cl = root.querySelector('.qrs-chipline'), on = cl?.querySelector('.qrs-chip.on');
    if (cl && cl.scrollWidth > cl.clientWidth) {
      if (chipX != null && chipOn === view.area) cl.scrollLeft = chipX;
      else if (on) cl.scrollLeft = Math.max(0, on.offsetLeft - (cl.clientWidth - on.offsetWidth) / 2);
    }
    chipOn = cl ? view.area : null;
    // (the big phone keeps its place while the screen redraws, until another template or QR is picked)
    const ps = root.querySelector('.qrs-md-phone.big .cm-scroll'), key = `${view.tpl}/${view.tplKind}`;
    if (ps) { if (key === phoneAt.key) ps.scrollTop = phoneAt.top; phoneAt.key = key; ps.addEventListener('scroll', () => { phoneAt.top = ps.scrollTop; }, { passive: true }); }
    if (!ps) phoneAt.key = null;
    if (typing) { const input = root.querySelector(typing); input?.focus(); input?.setSelectionRange?.(input.value.length, input.value.length); }
    fitPreview(); fitLogoName();
  }
  // The card in the panel fills the grey box's height (QS1); a taller box above it makes it smaller (QS25, QS35)
  // (the grey box is 563 tall where there's room, smaller where there isn't; the card in it is 288 wide at most, with 14
  // above and below; the note under the buttons goes when the box would be under 400). A typed link on two lines makes
  // the card taller (the designs' one line is 20 card units), so it fits in the same box; the Takeaway and Menu card
  // (QS2, QS3: 1 design pixel a card unit) too.
  function fitPreview() {
    const u = unit();
    // (Menu design: each phone's page, 360 wide, scaled to its screen; the restaurant's name fitted to its row)
    for (const scr of root?.querySelectorAll('.qrs-md-screen') || []) { const page = scr.firstElementChild; if (page) { page.style.transform = `scale(${scr.clientWidth / 360})`; window.RestroCustomerMenu?.fit?.(page); } }
    const extra = card => { const cu = card.offsetWidth / 426, link = card.querySelector('.qrs-card-link'); return cu > 0 && link ? Math.max(0, link.offsetHeight / cu - 20) : 0; };
    for (const box of root?.querySelectorAll('.qrs-prev') || []) {
      const card = box.querySelector('.qrs-card'); if (!card) continue;
      const note = box.parentElement.querySelector(':scope > .qrs-note');
      if (note && box.clientHeight < 400 * u) note.hidden = true;
      const base = card.classList.contains('k-table') ? 733.6 : 660, more = extra(card), tall = base + more;
      const k = Math.max(0.2 * u, Math.min(0.676 * u, (box.clientHeight - 28 * u) / tall, (box.clientWidth - 40 * u) / 426));
      card.style.setProperty('--cu', `${k}px`);
      // (a link on two lines: the card keeps the designs' place in the box, and only its link line goes on below)
      const top = more > 0 ? Math.max(14 * u, Math.min((box.clientHeight - base * k) / 2, box.clientHeight - 14 * u - tall * k)) : null;
      card.style.alignSelf = top == null ? '' : 'start'; card.style.marginTop = top == null ? '' : `${top}px`;
    }
    for (const box of root?.querySelectorAll('.qrs-big') || []) {
      const card = box.querySelector('.qrs-card'); if (!card) continue;
      const more = extra(card); if (more > 0) card.style.setProperty('--cu', `${Math.min(1, (680 - 20) / (660 + more)) * u}px`);
    }
    // (an event's card, 300 wide in its 530-tall box as EV2; a long name or link that makes it taller makes it smaller)
    for (const box of root?.querySelectorAll('.qrs-evbox') || []) {
      const card = box.querySelector('.qrs-card'); if (!card) continue;
      const room = box.clientHeight - 28 * u, h = card.offsetHeight;
      if (h > room) card.style.setProperty('--cu', `${0.70423 * u * room / h}px`);
    }
  }
  // One design pixel on this screen (--fu)
  function unit() { const probe = root?.querySelector('.qrs-unit'); return probe ? probe.getBoundingClientRect().width / 100 : 1; }
  // QS9's logo preview: the restaurant's name fits beside the table tag as on the menu itself (the owner, 18 Nov 2026;
  // customer-menu.js, fitNames): its size on one line, or smaller down to 60%; then two lines as large as they fit;
  // then three, down to 40% (12 at the least); only a name too long even for that is cut, with …
  function fitLogoName() {
    const n = root?.querySelector('.qph-lprev b'); if (!n) return;
    n.classList.remove('wrap', 'clamp'); n.style.fontSize = ''; n.style.marginTop = '';
    if (!n.clientWidth) return;
    const text = document.createRange(); text.selectNodeContents(n);
    const cs = getComputedStyle(n), base = parseFloat(cs.fontSize), lh = parseFloat(cs.lineHeight) / base || 1.2;
    const quarter = v => Math.floor(v * 4) / 4, oneLine = quarter(base * 0.6), least = Math.max(12 * unit(), quarter(base * 0.4));
    const fits = (v, lines) => { n.style.fontSize = `${v}px`; return text.getBoundingClientRect().width <= n.getBoundingClientRect().width * 1.0001 && Math.round(n.clientHeight / (v * lh)) <= lines; };
    const largest = (lo, hi, lines) => {
      if (fits(hi, lines)) return hi;
      if (!fits(lo, lines)) return 0;
      while (hi - lo > 0.25) { const mid = quarter((lo + hi) / 2); if (mid <= lo) break; if (fits(mid, lines)) lo = mid; else hi = mid; }
      return lo;
    };
    let size = largest(oneLine, base, 1);
    if (!size) { n.classList.add('wrap'); size = largest(oneLine, base, 2) || largest(least, oneLine, 3); }
    if (!size) { n.classList.add('clamp'); size = least; }
    n.style.fontSize = size < base ? `${size}px` : '';
    if (size < base) n.style.marginTop = `${+((base - size) * 0.6).toFixed(2)}px`;
  }
  // (The bar's pill says Online or Offline in every app, QR Studio too (owner, 14 Nov 2026): connectivity-status.js. A
  // device reaching the cloud through another one, a handheld on mobile data, is Online. The pack's "No internet" and
  // "No internet · orders via Handheld 1" pills are gone.)
  // Something changed: the screen, and the home badge
  let lastCount = -1;
  function changed() {
    render();
    const n = attention(); if (n !== lastCount) { lastCount = n; window.dispatchEvent(new CustomEvent('restro:qr-attention', { detail: { count: n } })); }
  }
  function setPath(status) {
    if (status == null) { path = null; changed(); return; }
    let s = status; if (typeof s === 'string') { try { s = JSON.parse(s); } catch { return; } }
    if (!s || typeof s !== 'object') return;
    const list = v => (Array.isArray(v) ? v : []).filter(x => x && typeof x === 'object');
    const printer = (k, i, word) => ({ id: String(k.id ?? i), name: String(k.name || `${word} ${i + 1}`), link: k.link === 'wifi' ? 'wifi' : k.link === 'bluetooth' ? 'bluetooth' : 'wired',
      state: k.state === 'ok' ? 'ok' : 'down', paper: k.paper === 'ok' ? 'ok' : null, backup: k.backup === true,
      device: k.device && typeof k.device === 'object' ? { name: String(k.device.name || ''), on: k.device.on !== false, lastSeen: Number(k.device.lastSeen) || 0,
        internet: k.device.internet === 'mobile' ? 'mobile' : k.device.internet === 'wifi' ? 'wifi' : null, away: k.device.away === true } : null });
    path = { internet: s.internet !== false, wifiInternet: s.wifiInternet !== false, mobileVia: typeof s.mobileVia === 'string' && s.mobileVia ? s.mobileVia : null, since: Number(s.since) || 0,
      printers: list(s.printers).map((k, i) => printer(k, i, 'Kitchen printer')),
      // (Update Pack 6, H: each live event's own path)
      events: Object.fromEntries(list(s.events).filter(x => typeof x.id === 'string' && x.id).map(x => [x.id, { internet: x.internet !== false, since: Number(x.since) || 0,
        printers: list(x.printers).map((k, i) => printer(k, i, 'Event printer')) }])) };
    changed();
  }

  // ---------- opening, closing, Back ----------
  function open(page) {
    load(); loadScans(); loadEvents(); loadKitchen(); loadDesign(); loadAreaMenu(); view.page = KINDS[page] || page === 'design' ? page : 'table'; view.picked = null; view.search = ''; view.evTab = 'events'; view.evAvail = null; view.tpl = null; view.tplKind = 'table'; view.dishPhotos = false; view.noPhoto = false; pop = null; form = null;
    noteOrders();
    if (!dialog.open) dialog.showModal();
    render(); dialog.querySelector('#qr-studio-title')?.focus({ preventScroll: true });
    clearInterval(tick); tick = setInterval(() => { if (dialog.open && !pop && !form) { if (view.page === 'event') noteOrders(); render(); } }, 15000);
  }
  function goBack() {
    if (!dialog.open) return false;
    if (pop) { if (pop.kind !== 'test' || pop.result) { closePop(); return true; } closePop(); return true; }
    if (view.picked) { stopPicking(); return true; }
    // (New event: Back closes an open calendar or wheels, then the form, as Cancel)
    if (form) { if (form.pick) { form.pick = null; render(); } else if (form.step > 1) { form.step -= 1; render(); } else closeForm(); return true; }
    // (Menu design: Back from a template full size goes to all 7, as ‹ All templates)
    if (view.page === 'design' && view.dishPhotos) { view.dishPhotos = false; view.noPhoto = false; render(); return true; }
    if (view.page === 'design' && view.tpl) { view.tpl = null; render(); return true; }
    return false;
  }
  dialog.addEventListener('cancel', event => { if (goBack()) event.preventDefault(); });
  dialog.addEventListener('close', () => { pop = null; view.picked = null; form = null; clearInterval(tick); clearInterval(testTimer); });
  // (Update Pack 8, A1) A tap on the top bar, the lock or Recent apps closes an open pop-up, picker or selection, and
  // only that (a form being filled in stays).
  window.addEventListener('restro:close-popups', () => {
    if (!dialog.open) return;
    if (pop) closePop();
    if (view.picked) stopPicking();
    if (form?.pick) { form.pick = null; render(); }
  });
  window.addEventListener('restro:data-changed', e => {
    const c = e.detail?.collections || [];
    if (c.includes('events')) loadEvents();
    if (c.includes('settings')) { loadDesign(); loadAreaMenu(); }
    if (c.includes('qr') || c.includes('settings') || c.includes('events')) { load(); loadScans(); changed(); }
    // (an event's orders: its counts on the Event QRs page, and Delete off once it has one)
    if (c.includes('orders') && events.length) { noteOrders(); if (dialog.open && view.page === 'event') render(); }
  });
  window.addEventListener('restro:prefs-changed', e => { if (form && e.detail?.name === 'printers') loadKitchen(); changed(); });
  window.addEventListener('restro:connectivity-changed', () => { if (dialog.open) { render(); } else changed(); });
  window.addEventListener('restro:qr-path', e => setPath(e.detail));
  window.addEventListener('restro:qr-scan', e => scanned(e.detail));
  window.addEventListener('restro:restaurant-renamed', () => render());
  // (QR ordering's own clock: a pause ending, opening and closing, and the 10 s before it turns back on by itself)
  setInterval(() => { const n = attention(); if (n !== lastCount) changed(); else if (dialog.open && ((autoSince && pathOkSince) || [...evAuto.values()].some(a => a.okSince))) render(); }, 5000);
  window.RestroQrStudio = Object.freeze({ open, goBack, attention: () => attention(), ordering: () => { const s = ordering(); return { state: s.state, reason: s.auto?.reason || null }; },
    scanned, path: setPath, list: () => records.map(r => ({ ...r })), events: () => events.map(e => ({ ...e })),
    // (Update Pack 9, the Floor's Edit layout, B1 and B7) QR ordering on: not turned off in QR Studio (paused for a while,
    // or closed for the day, it is still on). The merchant's plan including QR Studio: there are no plans yet, so it does.
    qrOn: () => { load(); return ordering().state !== 'hand'; },
    // a table's QR: the name on its card, printed or not, and its QR drawn with a name in the middle (EL13)
    tableQr(id) { load(); const r = qrOfTable(id); return r ? { name: r.name, printed: !notPrinted(r), svg: mark => qrSvg(urlOf(r), mark, '#FFFFFF', 'plain') } : null; },
    // Replace QR after a rename (EL13): a new QR with the table's new name, ready to print; the printed one keeps working
    // until it is (prev)
    renew(ids) {
      load(); const { tables } = floor(), at = Date.now(), by = who(); let n = 0;
      for (const id of ids) {
        const r = qrOfTable(id), t = tables.find(x => x.id === id);
        if (!r || !t || notPrinted(r) || t.name === r.name) continue;
        const code = newCode();
        r.prev = { code: r.code, path: r.path, name: r.name };
        Object.assign(r, { code, path: pathFor('table', t.name, code), name: t.name, replacedAt: at, replacedBy: by });
        for (const k of ['printedAt', 'printedBy', 'sentAt', 'sentBy', 'quietOk']) delete r[k];
        n++;
      }
      if (n) store();
      return n;
    },
    // a table deleted in Edit layout: its QR switched off (B7), and it leaves the events that haven't ended, so its event
    // QR stops working (Update Pack 9, B5: Edit layout asked first) → how many QRs were switched off
    tablesGone(ids) {
      load(); loadEvents();
      let left = 0;
      for (const e of events) if (e.qrs === 'tables' && e.tablesFrom === 'floor' && isOn(e) && Array.isArray(e.tables)) {
        const keep = e.tables.filter(t => !ids.includes(t && (t.floor || t.id)));
        if (keep.length !== e.tables.length) { e.tables = keep; left++; }
      }
      if (left) storeEvents();
      const gone = records.filter(r => r.kind === 'table' && ids.includes(r.table)); if (!gone.length) return 0;
      records = records.filter(r => !gone.includes(r)); for (const r of gone) window.RestroSync?.removed('qr', r.id);
      store(); return gone.length;
    },
    // how many of these tables have no Table QR yet (EL14b)
    needQr: ids => { load(); return ids.filter(id => !qrOfTable(id)).length; } });
})();
