# RESTRO sync

How the restaurant's tablets share their data. Over the restaurant's own network they sync with each other, without the
internet. Once the cloud is set up, they also sync with the cloud.

The code is in `sync.js`. The screens save through two calls:
- `RestroSync.wrote(key)` after saving.
- `RestroSync.removed(collection, id)` before deleting a record on purpose.

They also ask it for a new order's ticket number (`RestroSync.takeNumber()`, Ticket numbers below) and a bill's own
number (`RestroSync.takeBillNumber()`, Bill numbers below).

## What syncs

| Shared by all the restaurant's tablets | Stays on each tablet |
| --- | --- |
| Orders (`restro.counter.orders.v1`), with their bill numbers | Theme, home screen background, sounds, brightness, battery style |
| Held tickets (`restro.counter.held.v1`) | Navigation (swipe or bar) and Go dark |
| Customers (`restro.customers.v1`) | Home screen and tile order |
| Staff accounts (`restro.staff.v1`), with PINs only as salted hashes | The order being rung up |
| The restaurant's name, profile and Business details (`restro.business.v1`; with `deviceState`, the state a tablet found from its location, for the region's language, owner 17 Nov 2026; and what its bills add, on paper and on the customer's e-receipt, Update Pack 14: `promo`, `printLogo`, `poweredBy`), with its Business hours (`restro.hours.v1`, with the last order time, Update Pack 5, and the break hours and last order before break, owner 14 Nov 2026) and Bill number (`restro.billNumber.v1`; Update Pack 4) | |
| Billing & charges (`restro.billing.v1`), Staff & security (`restro.security.v1`) | Who is signed in |
| The printers' settings: what each prints (Update Pack 6), its name, KOT language, copies per KOT and per bill, the backup printer (`restro.printers.v1`) | The pairing code and the cloud sign-in |
| Kitchen prep time (`restro.kitchen.prep.v1`, and the older `restro.counter.prepMinutes.v1`) | The Calculator's History (`restro.calc.history.v1`: the last 7 days on this tablet; Update Pack 12, E3) |
| Settings › Messages & notifications, the order-ready message sent by itself: SMS, WhatsApp or off (`restro.readyMessage.v1`; Update Pack 4) | |
| What is sold out (`restro.menu.availability.v1`) | |
| Bookings (Update Pack 8): the reservations (`restro.bookings.v1`, the collection `bookings`) and the waitlist (`restro.waitlist.v1`, `waitlist`); the messages and buzzes each one had (`msgs`) are all kept from every tablet, merged by kind and time. A party seated with no order yet holds its tables until an order is on them (`orderUid`) or the order is deleted before it was saved (`freedAt`; owner, 27 Nov 2026); a pager kept for the same customer (`pagerShared`). Free tables merged on the Floor before anyone sits there (`restro.floor.joins.v1`, `joins`: `{ id, tables, at, by }`, the bill on the first table; Update Pack 8, E1), until an order is saved on them (the order keeps them, `joined`) or they are unmerged | The Help bell requests from the tables' QRs (`restro.requests.v1`, kept 3 hours): each tablet gets them from the cloud, as they come (ANDROID-BRIDGE.md, Bookings and the Floor) |
| The floor plan set in Floor › Edit layout (`restro.floorPlan.v1`; Update Pack 9, B): the areas in their order, their pages and their tables, with the earlier names of tables renamed or deleted. A layout being edited is not shared (`restro.floorEdit.draft.v1` stays on its tablet) until Save layout; which tablet is editing it is (`restro.floorEdit.lock.v1`: one at a time, let go after 10 minutes with no touches), and so is the activity log of every layout saved (`restro.floorLog.v1`, the collection `floorLog`: who, when, on which tablet, what changed) | |
| Pager Hub's pagers (`restro.pagers.v1`, the collection `pagers`; Update Pack 11): one record a pager (`pager-12`), with staff's mark (Missing or Out of use: `status`, when, by whom, and who a missing pager was with: `was`) and what happened to it (`log`: every buzz from any app, Notify sent from Pager Hub, marked missing or broken, back in use, freed, docked), kept from every tablet, merged by kind and time. Who has a pager comes from the orders and the bookings themselves (`pager`, `pagerAt`, `pagerBackAt`); the dock's size and connection come from the main system's Android app (`pager.dock`, ANDROID-BRIDGE.md) and aren't stored | |
| Each dish's photo, picked from the Gallery (`restro.menuPhotos.v1`; Update Pack 5, G): only its addresses on the photo server (the 800 and square sizes), with who set it and when. The photos themselves are on the photo server: the Gallery is read from there by each device, never synced (`photos.js`; Photos below) | — (each device reaches the photo server with the restaurant's cloud sign-in, `restro.cloud.v1`; nothing of its own) |
| The Orders display and the Counter's look (`restro.ordersLook.shared.v1`, `restro.counterLook.shared.v1`): branch-wide since Update Pack 4, so one for every tablet. A tablet's own value from before (`restro.ordersLook.v1`, `restro.counterLook.v1`, Use on · This tablet only) becomes the restaurant's once, when it is newer, and is then removed | |
| QR Studio's QRs (`restro.qr.v1`) and QR ordering paused, turned off or kept open late by hand (`restro.qrOrdering.v1`; Update Pack 5); its events with their QRs and menus (`restro.events.v1`, the collection `events`; Update Pack 6; since Update Pack 9, D, an event's tables can be Floor tables: `tablesFrom: 'floor'`, each table's `floor` id, and `own` for one keeping its Table QR), and each event's dishes turned off with Availability (`soldOut`, Update Pack 7: one entry per dish, so two tablets switching different dishes keep both); Menu design's template, accent colour and logo photo (`restro.menuDesign.v1`, Update Pack 7, B); Menu by area, the menu categories each area's table QRs show guests (`restro.menuByArea.v1`, Update Pack 9, C) | The QR scans the cloud reports (`restro.qrScans.v1`): each tablet gets them from the cloud. QR ordering or an event paused by itself: each tablet works it out from the path its Android app sends (ANDROID-BRIDGE.md) |

Card data never exists in RESTRO, because payments go through the provider's hosted checkout. So it never syncs.

## Who talks to whom

```
tablet ─┐
tablet ─┼── main system ── cloud
tablet ─┘
```

Each device has one server at a time:

- A tablet paired with the main system uses the main system. They talk over the restaurant's Wi-Fi or Bluetooth,
  through the Android app.
- The main system uses the cloud, once it is set up.
- A tablet without a main system uses the cloud.

The main system is a server for its tablets and a client of the cloud. A merge always starts from the version the
change was made on, so a tablet can change servers safely.

**Without the internet:** the tablets keep working together through the main system, and the printers keep printing
through their printer devices: the device each one is plugged into or paired with, any device (owner, 16 Nov 2026).

**The cloud through any device (owner, 14 Nov 2026):** the devices stay in sync with each other over the restaurant's
Wi-Fi, and the cloud traffic goes out through whichever device reaches the internet: the main system, or a handheld on
mobile data while the Wi-Fi has no internet (Update Pack 5, I1). The Android app routes it; for the page, the cloud can
be reached while `RestroConnectivity`'s `cloudAvailable` is true (ANDROID-BRIDGE.md, Connectivity). The **cloud icon**
(the Sync button, the same on every device) shows whether this device is connected to the cloud: the crossed-out cloud
while its data can't reach the cloud by any route, even while it syncs with the other devices. The bar's Online pill
shows the device's own internet.

**If the main system is off:** a paired tablet signed in to the cloud carries on with the cloud on its own, once the
main system has been gone for 5 seconds. It goes back to the main system when it is on again. A printer plugged into
or paired with the main system (its printer device) can't print until then; the others keep printing.

**To replace the main system:** turn on Main system on another paired tablet. It keeps the same pairing code, so the
other tablets follow it.

## Records and versions

Every record has an id:

| Collection | Id |
| --- | --- |
| Orders | `uid` |
| Held tickets | `heldId` |
| Customers and staff | `id` |
| QR Studio's QRs (`qr`) | `id` |
| Settings | `restaurantName`, `profile`, `business`, `billing`, `security`, `printers`, `hours`, `billNumber`, `readyMessage`, `prepMinutes`, `kitchenPrep`, `availability`, `qrOrdering`, `menuDesign`, `menuPhotos`, `ordersLook` or `counterLook` |

Every record also has a version `h`, a hybrid-clock stamp `ttttttttt.cccc.<device id>`:
- the first part is the time in milliseconds, in base 36;
- the second part is a counter, in base 36.

Versions sort as plain strings. A device always makes a version later than every version it has seen, so a change
sorts after what it changed.

A change travels as:

```
{ c: collection, i: record id, h: version, b: the version it replaces (or null), doc: the record }
```

A deletion has `x: 1` in place of `doc`.

## Server rules (the main system and the cloud)

Each server keeps, for every record, its latest version and that version's parent. It also keeps a sequence number
`seq`, which goes up by one for every change it takes.

### Push

The server checks each change:

| Case | Answer |
| --- | --- |
| Same `h` as the server's version | `{ ok: true }`. Sending a change twice changes nothing. |
| The server has the record, and its version isn't `b` | `{ conflict: true, current: { h, b, doc \| x } }` |
| Anything else | The server takes the change (`seq + 1`), answers `{ ok: true }` and passes the change on to everyone. |

### Pull

A pull since a given `seq` returns the latest version of every record changed after it, in `seq` order, in pages:

```
{ seq, changes: [{ c, i, h, b, doc | x, seq }], more }
```

If a client's cursor is past the server's `seq`, the client starts again from 0.

### Orders

Ticket numbers are settled by the server too, as described under Ticket numbers below.

**When an order closes** (Update Pack 7, I1; it replaces Pack 5 C4's one order per table): an order closes as soon as
it is fully paid (`paidAt`). A table then has no open order: it is free on Floor (I2: no Clear table step), and the
next round there, by staff or by QR, starts a new order (a plain KOT, not an ADD-ON). While anything on the table's
order is still due, every new round there joins it (ADD-ON KOT). So a table can have several closed orders in one
sitting and at most one open order; the Counter opens only the open one.

**A round by QR on a table's open order** (the cloud): it joins the order instead of making a new one. The cloud adds
its dishes to `lines` (with the totals worked out again, `bill.js`), adds the payment to `payments` and sets
`qrRoundAt` (ms); the printer device then sends its KOT once (ADD-ON +, `"Round 2 · QR · Paid · 7:40 PM"`, the KOT
marked `qr: true`) and sets `qrRoundSent`. `payments` is every payment taken on the order, `[{ method, amount (paise),
at (ms), ref }]`, in the order paid: a round paid by QR and, later, the rest at the Counter. Once they add up to the
total, the order is paid: `paidAt` (the last payment's time) and `method` (or `methods`) are set by whoever took that
last payment. Until then Orders shows it **Part paid**, and its bill and receipt a PAID box for each payment and the
black DUE box (ANDROID-BRIDGE.md, printing the bill). A QR order on its own is paid first, so it is never part paid.

### QR payments (Update Pack 5, H1)

A QR order whose payment hasn't been confirmed carries `qrPay` (ANDROID-BRIDGE.md, QR payment Pending): `'waiting'`
(the customer is on the payment page), `'pending'` (marked by a tablet after 30 s with no confirmation and no cloud),
`'matching'` (staff answered Customer paid: `paidAt` set, its KOT sent), `'refund'` (staff answered Cancel and
refund: the order shows Refunded at once) or `'failed'` (set by the cloud, below); with `qrPayAt` (when the customer
paid) and `qrChoice: { choice, by, at }`. Once the cloud can reach the payment provider again it settles each one, and
its change goes to the tablets as any other:

| Answered | The money | The cloud |
| --- | --- | --- |
| Customer paid (`'matching'`) | arrived | takes off `qrPay`; sets `method` (`'upi'` or `'card'`: the payment page offers only UPI and cards, Update Pack 7, D2), `paidAt` (the payment's time) and `payRef` |
| not yet (`'waiting'`, `'pending'`) | arrived | the same; the main system then prints its KOT by itself |
| Cancel and refund (`'refund'`) | arrived | refunds it; sets `paidAt`, `method`, `refundedAt`, `refundMethod`; takes off `qrPay` |
| not yet, or Cancel and refund | never | deletes the order (a tombstone, as any deletion) |
| Customer paid (`'matching'`) | never | marks it failed: `qrPay: 'failed'`, `qrFailedAt` (ms); takes off `paidAt` (the order is due again: Payment failed, owner 13 Nov 2026) |

A payment made twice is refunded by itself. Every answer and settlement is kept for Analytics › Activity › Payments and
the Payments app, with who did it (`qrChoice`, the Track history's `qr-paid` / `qr-refund`; for a failed payment
`qrFailSeen: { by, at }`, who first answered its pop-up, and `qr-fail-seen` / `qr-fail-bill`). A failed one paid at the Counter is paid as any
order: `paidAt` and `method` are set, `qrPay` goes, the rest stays. Taking off `paidAt` is the cloud's settlement:
see Merging, below.

## On each tablet

### Saving

(The tablet starts with its own copy, never waiting for a network; it talks to the cloud only once its startup screen
has opened the home screen: Update Pack 14.)

Every record that changed gets a new version and waits to be sent. The tablet remembers two things with it:
- the server version the change was made on;
- that version's record.

### Receiving a version

| What arrives | What the tablet does |
| --- | --- |
| The version it already has | Nothing more. If that version was waiting, the server now has it. |
| A version older than the one it has | Ignores it. |
| A version made on the one it has | Takes it. The new version already contains this tablet's change. |
| Any other version, with no change waiting here | Takes it. |
| Any other version, with a change waiting here | Merges the two. |

### Merging

A merge starts from the version both sides started from:

- **Fields.** A field changed on one side takes that side. A field changed on both takes the later version's.
- **Order lines.** Lines merge item by item (the same item with other choices, such as Extra spicy, is a line of its own,
  and so is a dish added on the Counter to an event's order or an online one, `here: true`):
  - Quantities add up both sides' changes: mine + theirs − what both started from.
  - An item taken off on one side, and left alone on the other, goes.
- **Kitchen tickets.** The tickets from both sides are kept. For what was sent to the kitchen, the larger count wins.
- **Track history** (`events`: discounts, moves, priority and the like, Update Pack 3). Kept from both sides, by id.
- **Payments.** A payment taken on either side stays. If both sides took one, the earlier stays.
- **A QR payment's answer** (Update Pack 5, H1: Customer paid? answered on two tablets at the same moment, `qrChoice`).
  The earlier answer stays, with what it set (`qrPay`, `paidAt`), over the payment rule above (K: "the first wins").
- **A QR payment the cloud found missing** (`qrPay: 'failed'`, owner 13 Nov 2026). When a merge ends with it, the
  `paidAt` (and `method`, `received`, `change`) of a version from before it doesn't stay, over the payment rule above:
  the order is due again. A payment taken since takes `qrPay` off on its own side, so it stays.
- **Totals.** The order's totals are worked out again from its lines, each dish at its GST (an event's dish at its own,
  `ev.gst`: ANDROID-BRIDGE.md, Event orders).
- **Deletion against an edit.** The later of the two wins.
- **No common version.** If the same record was made on two tablets before they met, the later whole record wins.

The result is a new version, made on the server's version, and it is sent again.

### Deleting

Deleting on purpose leaves a tombstone, kept for 30 days (a QR deleted in QR Studio too: the cloud then stops its code
working). Records a tablet only clears from itself don't travel:
- orders older than the 4 business days a device keeps (below);
- held tickets after their day.

### The orders a device keeps (Update Pack 5)

Each device keeps 4 business days of orders: today and the 3 days before, by the day an order was taken (`day`) or the
day it was taken for (`readyAt`). It also keeps every order not paid yet, whatever its day, and every order with a
change still to send to its server, so nothing waiting to go is ever cleared (`keepOrders` in `sync.js`; the Counter
saves its list through `RestroSync.keepOrders`). Older orders are cleared from that device only; the cloud keeps them.
Orders reads them from the cloud when its Today list scrolls back past the kept days, or when a day from before them is
picked (`RestroSync.olderOrders({ from, to })`, below), and keeps them in memory only. Printing a receipt for one
brings that order back onto the device with the print noted, until it has gone up.

**One-time clean-up of orders left in the kitchen (owner, 16 Nov 2026; to be removed).** There is no kitchen screen
yet, so no order gets a Done mark and paid orders stayed Open (In kitchen). Once on each device (the mark
`restro.cleanup.kitchenOpen.v1` stays on the device), the Counter marks every paid order taken before 16 Nov 2026, 6:50 pm
UTC, whose KOT went to the kitchen, as done (`kitchenDoneAt`, with `readyAutoFor` the same, so no order-ready text or
buzz goes out) and docks its pager if it is still out (`pagerBackAt`). The changed orders sync as any change. Unpaid,
cancelled and scheduled orders, and orders taken after it, are left alone.

## Ticket numbers

**One sequence a day for the whole restaurant, kept in one place.** The cloud keeps the count. While the restaurant's
internet is down, the main system keeps it. If the last order is #10, the next order, from any device, is #11. Two
orders never share a number, and a number never changes.

**Every business day starts again at #01.** A business day ends when the restaurant closes, and the next one starts the
minute after (Settings › Business details › Business hours, `restro.hours.v1`; Update Pack 4): open till 2 AM, 2:00 AM
is the day's last minute and 2:01 AM the new day, so a late night after midnight stays on the same day; open till
11 PM, 11:01 PM is the next day already. A day the restaurant is closed ends at midnight. A break in the day (Break hours) doesn't end it. Each order keeps the day it was numbered on (`day`, as `YYYY-MM-DD`). Numbers show as #01, #02 … #10.
They repeat from day to day, so an order is always found by its `uid`, never by its number.

**Firing an order:** a tablet asks for the next number when it fires a new order, and saves the order with it:
- **Through the main system,** over the restaurant's Wi-Fi or Bluetooth. The main system asks the cloud (2 seconds at
  most), or numbers from its own count while the internet is down. It numbers its own orders the same way.
- **Straight from the cloud,** while the main system can't be reached (say it is off), or doesn't answer in 3 seconds.
  This needs the tablet to be signed in to the cloud.
- **Neither:** the tablet can't fire an order, or save or take payment on one. It says so, and the order stays on its
  screen until it can.
- **On its own:** a tablet counts by itself.

Every request carries `after`, the highest number the asking device knows of the day, and the answer is always past
it. So when the internet comes back, the cloud carries on after the numbers the main system gave without it. Each
device also remembers the highest number it has given or seen today, so a deleted order's number isn't given again.

The one case that can still clash: a tablet out of the main system's range, on its own mobile data, fires while the
restaurant's internet is down. The cloud then gives the number while the main system also gives numbers. When the two
meet, the cloud gives the later open order the next number, and the tablet shows "Order #11 is now #12".

**A tablet's orders from before it joined:** joining (below) marks them `numberProvisional`. The server settles them
when it takes them, within the order's day:
- A provisional number stays if no other order that day has it. The server stores the order without
  `numberProvisional`, as its own new version made on the tablet's version.
- Otherwise the order gets the day's next number, and the old number is kept in `numberWas`. The tablet shows
  "Order #03 is now #12".
- The same happens to an open order whose number another order that day has. In normal use this can't happen.

## Bill numbers

**A bill's own number, apart from the order's** (Update Pack 3): the tax invoice's serial, printed "Bill #B-2045 ·
Order #1015". One sequence for the whole restaurant, every number given once, starting again at B-1 each financial
year (1 April). It is kept like the ticket numbers: by the cloud, and by the main system while the restaurant's internet
is down; a tablet on its own counts by itself. An order is given its bill number the first time its bill (or receipt)
prints, or when it is paid, whichever comes first, and keeps it: `billNo` (2045) and `billYear` (`"2026-27"`). A paired
tablet that can reach neither the main system nor the cloud can't print the bill, or take the payment, until it can.
With Settings › Business details › Bill number set to **At payment** (Update Pack 4, `restro.billNumber.v1`), a bill
printed before the payment has no number ("BILL · NOT A TAX INVOICE"); the order gets its number when it is paid.

## KOT numbers

**One sequence a business day for the whole restaurant** (Update Pack 4, A2), from 1, starting again with the ticket
numbers when the business day ends. A KOT gets its number **when it prints** (`RestroSync.takeKotNumber()`, `{ day,
number }`): a queued scheduled KOT has none until then. It is kept like the ticket numbers: by the cloud, and by the main
system while the internet is down. Unlike a ticket number, a KOT is never held back: a paired tablet that reaches
neither the main system nor the cloud numbers it from its own count, past every KOT it has given or seen that day, so
the kitchen always gets it. The number is kept on the KOT (`no`, in the order's `kots`) and syncs with the order.

## Joining

- **The main system:** turn on Settings › Devices › Main system. It makes a 6-character pairing code. The code
  uses only letters and digits that can't be confused with each other: no I, L, O, 0 or 1.
- **Other tablets:** enter the code once, in Settings › Devices.
- **The cloud:** after the restaurant signs in, call `RestroSync.configureCloud({ endpoint, restaurantId, token, photos })`.
  The sign-in screen comes with the cloud. `photos` is the photo server's address, from the cloud's answer to the
  sign-in, and only when it is not the cloud's own address; the same token reaches it (Photos below).

The first time a device gets a server:
- It offers the server everything it has, once, made on its own versions. Where the server already has another
  version of a record (the restaurant's name, say), the server's version stays.
- Its orders are marked provisional, so the server settles their numbers.
- If it receives staff accounts while nobody is signed in, it asks for a PIN.

## Local messages (through `RESTRODevice.localSync`)

**Sealing.** Every message is sealed as `{ v: 1, iv, data }`, using AES-256-GCM. The key comes from the pairing code:
- PBKDF2-SHA256, 100,000 rounds, salt `restro-local-sync-v1`;
- the key is the first 32 bytes.

**Finding each other.** The tablets find each other by the service name `restro-<12 hex digits>`. The hex digits are
the next 6 bytes of the same derivation, so the service name doesn't give the code away.

**Checking the sender.** Inside the sealed message, `sender` must equal the device id the bridge reports. Otherwise the
message is dropped.

| Message | From → to | Answer |
| --- | --- | --- |
| `{ t: 'pull', rid, since }` | tablet → main | `{ t: 'batch', re: rid, server, seq, changes, more }` |
| `{ t: 'push', rid, changes }` (up to 200 records, about 200 kB) | tablet → main | `{ t: 'ack', re: rid, results }` |
| `{ t: 'number', rid, after }` (firing a new order; answered within 3 seconds or asked of the cloud) | tablet → main | `{ t: 'number', re: rid, day, number }` |
| `{ t: 'number', rid, after, series: 'bill' }` (a bill number; `after`: the highest of the year this tablet knows) | tablet → main | `{ t: 'number', re: rid, year, number }` |
| `{ t: 'number', rid, after, series: 'kot' }` (a KOT number as it prints; `after`: the highest of the day this tablet knows) | tablet → main | `{ t: 'number', re: rid, day, number }` |
| `{ t: 'batch', server, from, seq, changes }` | main → all | None. A tablet whose cursor is behind `from − 1` pulls. |

A tablet pushes and pulls:
- when it finds the main system;
- 250 ms after every change;
- every 15 seconds.

## Cloud API (to build)

The base address is `<endpoint>/v1/restaurants/<restaurantId>`. Bodies are JSON.

Every request carries these headers:
- `Authorization: Bearer <token>`, a token for each device, from the restaurant's sign-in;
- `X-Restro-Device`;
- `X-Restro-Protocol: 1`.

| Method and path | Body | Answer |
| --- | --- | --- |
| `POST /sync/push` | `{ device, protocol, changes }` | `{ results: [{ c, i, h, ok } \| { c, i, h, conflict, current }] }` |
| `GET /sync/pull?since=<seq>&limit=300` | none | `{ seq, changes, more }` |
| `POST /numbers/next` (firing a new order) | `{ device, day, after }` | `{ day, number }`, past `after` and every number of the day |
| `POST /numbers/next` (a bill number) | `{ device, day, after, series: 'bill', year }` | `{ year, number }`, past `after` and every bill number of the financial year |
| `POST /numbers/next` (a KOT number) | `{ device, day, after, series: 'kot' }` | `{ day, number }`, past `after` and every KOT number of the day |
| WebSocket `/sync/live` (optional) | First message: `{ t: 'auth', token, device, since }` | `{ from, seq, changes }`, as changes happen |
| `GET /orders?from=<day>&to=<day>` (Update Pack 5) | none | `{ orders, more }`: every order whose `day` is from `from` to `to` (business days, `YYYY-MM-DD`), newest first, each its latest version; `more` when there are older orders. Read only |

The rules are the server rules above, the same as the main system's. `tools/cloud_reference.py` implements them in
memory, for development and tests only.

The cloud must:
- check the token on every request, and keep each restaurant's data apart;
- store PIN hashes only in its database, never in logs: a 4-digit PIN's hash is only as safe as the database;
- keep tombstones for at least 30 days;
- never accept card data (none is ever sent);
- give ticket numbers and bill numbers one at a time, so two requests never get the same number.

### The QR page's copy (Update Pack 7)

A customer's phone has no RESTRO in it, so the QR link's page (`404.html`, `customer-data.js`) needs the restaurant's
public copy from the cloud: its name, its menu, what is sold out (`restro.menu.availability.v1`), its menu design
(`restro.menuDesign.v1`) and its dishes' photo addresses (`restro.menuPhotos.v1`), its events' dishes, prices, photos, GST rates and sold out (`restro.events.v1`), which QR codes work
(`restro.qr.v1` and the events'), QR ordering (`restro.qrOrdering.v1`), its business hours (`restro.hours.v1`) and
what its receipts print at the top and bottom (`restro.business.v1`: address, GSTIN, FSSAI, footer). The tablet keeps
it up to date as these change; the page reads it without a token and watches it live. It holds nothing about
customers, staff or orders. Until the cloud exists, the page reads the same from this browser's own RESTRO, when there
is one (ANDROID-BRIDGE.md, "Our website for now").

| Method and path | Body | Answer |
| --- | --- | --- |
| `PUT /public` (the tablet, with its token) | the copy | `{ ok }` |
| `GET <endpoint>/v1/menus/<restaurant>` (the QR page, no token) | none | the copy; WebSocket `/v1/menus/<restaurant>/live` for changes |

### A table's QR (Update Pack 7, H and I3)

A table's QR, or an event table's, also needs its table's open order (the bill page and the due bar), the Help bell's
requests and the receipt by email. The QR's code is the key: a replaced or deleted code gets nothing.

An event's Floor tables (Update Pack 9, D2): from 1 hour before each of the event's sessions until it ends, a table's
own QR answers as the event's (the event's menu and sold out, not Menu by area; its open order is the table's Event
order, `type: 'event'` with `event.floor`), unless guests seated before the window have a regular open order there: they
carry on with it as normal, and the QR answers as the table's own. An event QR card always answers as the event's.
The cloud works this out from `restro.events.v1` (`start`, `end`, `daily`, `endedAt`, `tables[].floor`) as `events.js`
does. An event table's own event QR keeps answering its bill after the event ends, so what is due can still be paid.

| Method and path (the QR page, no token) | Body | Answer |
| --- | --- | --- |
| `GET <endpoint>/v1/qr/<restaurant>/<code>/bill` | none | the table's open order, or `null`: `{ uid, number, total, paid, due, rounds: [{ n, by, qr, at, lines: [{ id, name, qty, price, veg }] }], payments: [{ method, amount, at, ref }], guests, server, order }` (paise; `by` and `server` the first name, or `'QR'`; `order`: the order as its receipt needs it, `RestroReceipt.copy(order)` in `receipt.js`: numbers, dishes and choices, sums, payments and prints, no kitchen notes, no history, no staff but the server's first name) |
| `POST <endpoint>/v1/qr/<restaurant>/<code>/requests` | `{ kind: 'waiter' \| 'water' \| 'bill' \| 'other', note }` | `{ id }`; it goes to every captain phone and the POS at once |
| `DELETE <endpoint>/v1/qr/<restaurant>/<code>/requests` | none | Cancel request: every request from the table not taken yet |
| `POST <endpoint>/v1/qr/<restaurant>/<code>/receipt` | `{ order, email }` | the backend emails the e-receipt (the printed receipt: `receipt.js` makes it from the order, as the POS and the phone do); `{ ok }` |
| WebSocket `<endpoint>/v1/qr/<restaurant>/<code>/live` | | `{ taken: [{ id, takenBy, takenAt }] }` (the first captain's "On my way"), the bill as it changes, `{ paidOffline: { method } }` (E5: 30 s with no confirmation while the restaurant is offline) |

Paying the table's bill uses the same payment provider as an order (D2), for what is due; the backend records it on the
open order, which closes once fully paid (I1).

### Captain mode (Update Pack 7, J)

Captains sign in to the Captain app with an OTP sent to a mobile number the owner added in Settings › Captains (both
come after Floor, Pack 7 M): the cloud gives that phone a captain token. Removing the number logs the phone out at once:
the cloud refuses its token from then on. The Captain app opens a QR's link with `RESTROCaptain` (ANDROID-BRIDGE.md),
and the page hands it a round to send; only a captain token can send a round without payment.

| Method and path (the Captain app, with the captain's token) | Body | Answer |
| --- | --- | --- |
| `POST /captain/rounds` | the round: `{ code, kind, captain, guests, lines: [{ id, qty, note }], customer, how }` | the restaurant's main system (or the device it says) applies it, `RestroCounter.captainRound(round)`, and its answer comes back: `{ ok, uid, number, round, by, server, guests, total, paid, due }` or `{ ok: false, why, dishes }` |
| `POST /captain/bill` | `{ code, uid, captain }` | the device with the bill printer prints it, `RestroCounter.captainBill`: `{ ok }` |

The round joins the table's open order, or starts one, there (counter.js), so the order, its number (from the same
series, as Save takes one), its KOT (`by` the captain, `captain: true`) and its totals are the POS's, and the order then
syncs as any order. A captain's order is due: it closes when it is paid in full at the Counter or on the table's QR
(I1). QR ordering's pause, hours and switch don't stop it (staff orders, J4); no path to the restaurant's devices does
(the round isn't sent), and a kitchen printer that fails keeps its KOT failed and printing again every 30 seconds, as
any KOT. The table's QR's bill (above) shows each round with the captain's first name.

**One receipt everywhere** (owner, 18 Nov 2026: "the receipt should have the bill number and all details"): the bill
the POS prints, the e-receipt on the phone and the one by email are the same document, made by `receipt.js` from the
order as the POS keeps it (`restro.counter.orders.v1`). So the cloud keeps on every order what its receipt prints: its
order number and bill number (`number`, `billNo`, `billYear`), each dish's name and price as ordered with its choices
(`mods`: `{ label, price, sets }`) and dish discount, the order's sums (bill.js), every payment with its time and
reference (`payments`: `{ method, amount, at, ref }`, a round paid by QR and the rest), when it was paid in full
(`paidAt`), its prints (`bills`, `receipts`: `{ at, tax }`) and a dish refunded as it sold out while the customer paid
(`refunds`: `[{ method, amount, at, lines: [{ name, qty }] }]`, E4). An order placed on a phone gets its order number
from the same series as the POS's, at once ("Order received by ‹restaurant›", D5), and its bill number when it is paid;
the answer gives both to the phone, with the payment's reference, so its receipt has them. An open order without a bill
number gets one at its first payment, a round paid by QR too, as the Counter gives one when it takes a payment; until
then its receipt is "BILL · NOT A TAX INVOICE", as a bill printed before its number. The phone keeps that order
for a day as the POS keeps one (`rec` in `restro.cp.orders.v1`).

## Photos (Update Pack 5, G; Update Pack 6, J; Update Pack 14, the Gallery)

The photos are not part of sync. Every photo goes through our photo server first (`server/photos`, its README and the
rules R1–R11 of Pack 5's `02_PHOTO-UPLOAD-SECURITY-SPEC.md`): checked, rebuilt clean, and kept there in its own Gallery
for each restaurant. There is no sign-in for photos (owner, 9 Dec 2026): every device of the restaurant reaches its
Gallery with the restaurant's cloud sign-in, the one sync uses (`restro.cloud.v1`), so nothing is set up on any device.
When a device signs in to the restaurant, the cloud gives it its token and registers the same token with the photo
server (`POST <photo server>/v1/internal/devices`, server to server, with the cloud's key; never from a tablet). A
device signed out of the restaurant is signed out of the photos too (`DELETE` the same).

What is shared is only where a photo is: a dish's photo address (`restro.menuPhotos.v1`), the logo's, the black & white
logo's and the cover photo's (`restro.menuDesign.v1`, `logo`, `logoBw` and `cover`; Update Packs 14 and 16) and an event's own photos (`restro.events.v1`: its
`cover`, and each event-only dish's `photo`). Each is an address on the photo server's image address, which serves only
the rebuilt photos. Where each photo is used is worked out from these on each device (`RestroPhotos.uses()`); the
Gallery app (`gallery.js`) and QR Studio show and change the same places.

- `logo` `{ id, url, sq }`: the restaurant's logo in colour, square (Theros Update Pack 16: by its name on the QR pages,
  on the e-receipt, on the QR cards sent and in the top bar of every POS screen). `logoBw` `{ id, url, sq }`: its own
  black & white logo, square, black on white, for paper: printed bills (only with Print logo on bills on) and printed QR
  cards; the app never makes it from the colour one. `cover` `{ id, url }`: the wide photo across the top of the
  Table, Takeaway and Menu QR pages; an event's own `cover` takes its place on that event's pages. A design saved before
  Update Pack 14 has no `cover` key: its `logo` is the cover (`customer-data.js`). Removing either sets it to `null`
  (the photo stays in the Gallery, in Not used).

The photo server's API, for the tablet (`photos.js`):

- Base `<photo server>/v1/restaurants/<restaurantId>`, with the cloud's `Authorization: Bearer <token>`,
  `X-Restro-Device: <device id>` and `X-Restro-Protocol: 1`. `<photo server>` is `restro.cloud.v1`'s `photos`, or its
  `endpoint` when the photos are on the cloud's own address.
- `GET /photos` → the Gallery: `{ photos: [{ id, addedAt, by, source, w, h, editedAt, urls: { 1600, 800, 400, sq800, sq400, banner: { webp, jpg } } }] }`;
  `source` is how it came in (`phone`, `camera`, `gallery` or `device`), Details' "Added from". Photos in the Deleted album come too,
  with `deletedAt`, `deletedBy` and `uses` (where it was used when it was deleted, to put it back).
- `POST /photos/batches` `{ user: { id, name, role }, via: 'phone' | 'device' }` → a batch; anyone (no new access levels: the
  owner defines them once the whole software is built, 9 Dec 2026; the ones already live stay as they are), the person signed in, or this device when there are no
  staff accounts;
  a phone batch also gets its one-time link for the QR (10 minutes, R3).
- `POST /photos/batches/<id>/files` (this tablet's own photos, one at a time), `GET /photos/batches/<id>` (each
  photo's state: waiting, checking, added, or failed with one of the four plain reasons, R10), `DELETE` to close it.
  A device batch says `source: 'camera'` (the Device camera; our own Camera app later).
- The Gallery (Update Pack 14), each `{ user }` the person signed in (or this device):
  - `DELETE /photos/<id>` `{ user, uses }` → to the Deleted album (no question asked; the places that used it show the
    Add photo slot). Deleted forever by the server itself 30 days later (hourly), with its files.
  - `POST /photos/<id>/restore` `{ user }` → back from Deleted, with its `uses`: the tablet puts it back in each place that
    is still empty; a place that got another photo meanwhile keeps that one, and the restored photo is in Not used.
  - `DELETE /photos/<id>/forever` `{ user }` → gone, files and all; only from the Deleted album (409 otherwise). The
    Gallery's one question (GA20) comes first.
  - `POST /photos/<id>/edit` `{ user, rotate: 0 | 90 | 180 | 270, crop: { x, y, w, h } (parts of the turned photo, 0–1),
    brightness: −1…1 }` → the photo rebuilt in the sandbox from its 1600 size, under new addresses (the old files go);
    the tablet then changes every place that used it to the new addresses. 409 for a deleted photo, 422 when it can't
    be rebuilt.

## Security

- Nothing synced is part of the code or the website. It lives on the tablets, and later in the cloud.
- The pairing code and the cloud token stay on the device (`restro.sync.pair.v1`, `restro.cloud.v1`), never in the
  repository. The photos use the same token; the photo server's own keys, and the cloud's key that registers devices
  with it, stay on the servers (`server/photos/.env`, never in the repository).
- Local messages are sealed with the pairing code's key. The Android side should also use the encrypted connections
  that Nearby Connections provides.
- A 6-character code stops casual joining. It won't stop someone who records the network traffic and spends days
  guessing. Once the cloud exists, pairing can use a random key from the restaurant's account instead.
- The cloud token never goes in an address. The WebSocket sends it in its first message.
