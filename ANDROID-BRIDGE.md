# RESTRO Android bridge

RESTRO runs in the RESTRO Android app's WebView. Browsers cannot list or join Wi-Fi networks, show Bluetooth devices
only in their own picker, and have no printers, pagers or texting, so the app fills those gaps in three ways:

- **Methods** on `window.RESTRODevice`, defined before the page loads. Every one is optional: the page checks for each
  and does without it (as noted). Any of them may return a Promise. Throw (or reject) with an `Error` and its message is
  shown to staff where a section says so.
- **Window events** the app dispatches into the page (`window.dispatchEvent(new CustomEvent(name, { detail }))`).
- **Calls into the page:** Android's Back, Home and Recent apps go to `window.RestroSystem`.

`python3 tools/check_bridge_doc.py` lists everything the page's code asks of the app and checks this file covers it.
Run it after any change to how the page talks to the app.

On screen the app has no name: texts say "the Android app" (owner, 10 Dec 2026). The software's name, Theros, shows only on
the startup screen and at the bottom of the receipt (03_THEROS-STARTUP-AND-RECEIPT.md); `RESTRODevice` and the other names
here are code names only, never shown.

## Contents

| What | Kind | Section |
| --- | --- | --- |
| `wifi.isEnabled`, `wifi.setEnabled`, `wifi.scan`, `wifi.connect`, `wifi.disconnect` | methods | Wi-Fi |
| `bluetooth.isEnabled`, `bluetooth.setEnabled`, `bluetooth.startScan`, `bluetooth.connect`, `bluetooth.disconnect`, `bluetooth.getPairedDevices` | methods | Bluetooth |
| `getConnectivityStatus`, `subscribeConnectivityStatus`, `restro:connectivity-status` | methods, event | Connectivity |
| `getBatteryStatus`, `subscribeBatteryStatus`, `restro:battery-status` | methods, event | Battery |
| `setBrightness` | method | Brightness |
| `setVolume` | method | Sound |
| `openSettings` | method | Android's own settings screens |
| `getNotifications`, `subscribeNotifications`, `restro:notification`, `restro:notification-removed`, `restro:notifications` | methods, events | Notifications |
| `uninstallApp` | method | Uninstalling an app |
| `localSync.start`, `localSync.send` | methods | Sync between tablets |
| `sms.send`, `pager.buzz`, `restro:pager-docked`, `restro:pager-tapped` | methods, events | Texting customers and buzzing pagers |
| `sms.send`, `whatsapp.send` (with `booking`), `pager.buzz`, `restro:qr-request`, `restro:qr-request-taken`, `restro:qr-request-cancelled` | methods, events | Bookings and the Floor (Update Pack 8) |
| `pager.dock`, `restro:pager-dock`, `pager.buzz`, `restro:pager-docked`, `restro:pager-tapped` | methods, events | Pager Hub (Update Pack 11) |
| `whatsapp.send`, `printer.newRoll`, `restro:printer-cover`, `integrations.markReady`, `restro:platform-cancelled` | methods, events | Orders |
| `restro:device-locked`, `restro:device-unlocked` | events | Screen lock |
| `restro:keyboard` | event | The keyboard |
| `printer.printBill` | method | Printing the bill |
| `printer.printKot` | method | The kitchen printer |
| `printer.list` | method | The printers (Settings › Printers; QR Studio's New event) |
| `recommendedTimeout` | method | Messages |
| `printer.paperStatus`, `printer.subscribePaperStatus`, `restro:printer-paper` | methods, event | The bill printer's paper |
| `RestroSystem.back`, `RestroSystem.home`, `RestroSystem.recents`, `goHome`, `goBack`, `openRecentApps` | page calls, methods | Back, Home and Recent apps |
| `setScreenDark` | method | Going dark |
| `restro:device-ready` | event | The WebView |
| `location.state`, `restro:location-state` | method, event | The region's language (the state the tablet is in) |
| (nothing to add in the app) | what staff see | Orders and the Counter (Update Pack 5): payment status names, order-type icons, QR orders, readability, QR payment Pending, home-screen badges |
| `printer.printQr`, `qr.send`, `restro:qr-path`, `restro:qr-scan`, `RestroQrStudio.path`, `RestroQrStudio.scanned` | methods, events, page calls | QR Studio (Update Pack 5; Event QRs, Update Pack 6) |

## The WebView

- Load the page over **https**: the website, or the app's own copy of it through `WebViewAssetLoader`. The page uses
  WebCrypto (`crypto.subtle`) for the staff PINs' hashes and to seal sync messages, and it works only in a secure page.
- Turn on JavaScript and DOM storage: this tablet's orders, customers and settings live in `localStorage` until the
  backend exists (Phase 2).
- **Camera** (quick controls › Camera, `getUserMedia`): grant `VIDEO_CAPTURE` in `WebChromeClient.onPermissionRequest`,
  with Android's `CAMERA` permission.
- **Photos from this tablet** (Add photos › Device camera, in QR Studio and in the Gallery app, and the empty Gallery's
  Device camera; Update Pack 5, R1; Pack 6, J; Pack 14): the page uses a file input, so implement
  `WebChromeClient.onShowFileChooser`.
  - Device camera: the input asks for `image/*` with `capture` → open the camera (`MediaStore.ACTION_IMAGE_CAPTURE`,
    to a file in the app's own cache through a `FileProvider`) and return that one photo. (Update Pack 14: Device
    camera is to open our own Camera app full screen once that app is designed; until then, the system camera.)
  - Device gallery (QR Studio's Add photos, QS10) now opens the POS's own Gallery app (Update Pack 14): the tablet's
    own photo library is no longer offered, so the page never asks for several files or for the system photo picker.
    If an input ever asks for anything but one camera photo, refuse it (callback with `null`).
  - Cancelled: call the callback with `null`, every time, or the input won't open again.
  - The page makes each photo at most 2048 px as a JPEG and sends it to the photo server, which checks and rebuilds it
    (SYNC.md, Photos). Nothing else on the tablet reads or keeps it; delete the camera's cache file afterwards.
- **No other way in for files** (Pack 5's photo rules, 1. Ways in): photos come in only through the phone's QR and the
  device camera. The POS **must not** allow file downloads (no `DownloadListener`: a download is refused),
  USB file transfer or Bluetooth file sharing: on managed devices set `DISALLOW_USB_FILE_TRANSFER` and
  `DISALLOW_BLUETOOTH_SHARING`. USB and Bluetooth stay on for devices: printers, card PIN pad, customer display, scanner,
  cash drawer.
- **Printing:** `window.print()` does nothing in a WebView. Provide `printer.printBill` (below); without it the page
  falls back to the browser's printing.
- `addJavascriptInterface` objects take and return only strings, numbers and booleans. Wrap them in a small script that
  builds `RESTRODevice` (Promises, callbacks and the stop functions included), run before the page's own scripts.
- **The startup screen** (Theros, Update Pack 14; `startup.js`): the page shows it itself every time it starts, at
  least 7 seconds, and opens the home screen when it has loaded (the WebView loads it from the app's own copy, so the
  internet is never needed to start). For it to look as drawn:
  - Paint the window and the WebView black until the page shows (`setBackgroundColor(Color.BLACK)`), and on Android 12+
    give the system splash screen a black background and no icon (a transparent `windowSplashScreenAnimatedIcon`): it
    fades up from black.
  - `setMediaPlaybackRequiresUserGesture(false)`, so the startup sound plays with no tap (Settings › Sound › Startup
    sound, on by default; none when the volume is 0).
  - It stays over everything, the lock screen too, with the page's top layer (a popover): WebView 114 or later.
  - **Checking printers and devices:** it calls `printer.list()` once (below) and waits 1.2 s at most. A printer with
    `connected: false` is not connected; no answer is kept as "printers" not answering. Loading carries on either way,
    and nothing about it shows on the startup screen: it's for the home screen's notifications ("Printer not
    connected", with the way to connect it), whose design comes with Home badges / notifications.
  - Cloud sync starts only once the home screen has opened.
- **`restro:device-ready`:** if `RESTRODevice` can only be set up after the page has started, dispatch this event (no
  `detail`) once it is there. The battery, connectivity, notifications and paper level then connect to it; Wi-Fi,
  Bluetooth, printing, pagers and messages look `RESTRODevice` up each time they are used. Sync between tablets starts
  only when the page loads, so `localSync` must be there from the start.

## Wi-Fi: `RESTRODevice.wifi`

The Wi-Fi switch and networks in Settings › Wi-Fi and in quick controls › Wi-Fi. The page uses the app's Wi-Fi when
both `scan` and `connect` are there; otherwise it says this device's own settings manage its Wi-Fi.

| Method | Returns | Android API |
| --- | --- | --- |
| `isEnabled()` | `true` / `false` | `WifiManager.isWifiEnabled()` |
| `setEnabled(on)` | — | Drives the Wi-Fi switches in Settings. `WifiManager.setWifiEnabled` works for system/device-owner apps; otherwise open `Settings.Panel.ACTION_WIFI`. Without it the switch can't be changed here |
| `scan()` | `[{ ssid, level, secure, connected, saved }]` | `WifiManager.startScan()` + `getScanResults()`; `level` = `calculateSignalLevel(rssi, 5)` (0–4). Listed connected first, then by signal |
| `connect(ssid, password?)` | `true` / `false` | `WifiNetworkSuggestion` or `WifiNetworkSpecifier` (Android 10+). `password` is left out for an open or saved network; `false` shows "Couldn’t connect. Check the password and try again." |
| `disconnect()` | — | `ConnectivityManager.unregisterNetworkCallback` / remove suggestion |

Under the networks, **Open Android Wi-Fi settings** calls `openSettings('wifi')` (below) when the app has it.

The top bar's Wi-Fi icon and its signal bars come from Connectivity (below), not from these methods.

Permissions: `ACCESS_FINE_LOCATION` (or `NEARBY_WIFI_DEVICES` on Android 13+),
`ACCESS_WIFI_STATE`, `CHANGE_WIFI_STATE`.

## Bluetooth: `RESTRODevice.bluetooth`

Settings › Bluetooth and quick controls › Bluetooth. The page uses the app's Bluetooth when both `startScan` and
`connect` are there; otherwise it uses the browser's Web Bluetooth where there is one.

| Method | Returns | Android API |
| --- | --- | --- |
| `isEnabled()` | `true` / `false` | `BluetoothAdapter.isEnabled()` |
| `setEnabled(on)` | — | Drives the Bluetooth switches. `BluetoothAdapter.enable()/disable()` for system/device-owner apps; otherwise `ACTION_REQUEST_ENABLE` |
| `startScan(onDevice)` | a `stop()` function (or an object with `stop()`) | `BluetoothLeScanner.startScan` and/or `BluetoothAdapter.startDiscovery()`; call `onDevice({ id, name, rssi })` per device. The page stops the scan after 15 seconds, or when staff tap Stop |
| `connect(id)` | `true` / `false` | `BluetoothDevice.createBond()` / `connectGatt()` / RFCOMM for printers. `false` (or an `Error`) shows that it didn't connect |
| `disconnect(id)` | — | `BluetoothGatt.disconnect()` / close socket |
| `getPairedDevices()` | `[{ id, name, connected }]` | `BluetoothAdapter.getBondedDevices()`; read when the panel opens. Those with `connected: true` show as connected, the others under Previously connected |

`rssi` (dBm) shows as Strong signal (above −60), Good signal (above −80) or Weak signal.

Permissions: `BLUETOOTH_SCAN`, `BLUETOOTH_CONNECT` (Android 12+), `ACCESS_FINE_LOCATION` (older).

All methods may return promises. Throw an `Error` with a short message to show it to the user.

## Connectivity: `RESTRODevice.getConnectivityStatus()` and `subscribeConnectivityStatus(callback)`

The top bar's Online / Offline pill, its Wi-Fi and mobile-signal icons, and Settings › Network & internet.

| Member | Returns | Notes |
| --- | --- | --- |
| `getConnectivityStatus()` | a status (or a Promise of it) | Read at start, every 5 seconds while the page is on screen, when it comes back on screen, when the tablet comes back online, and when staff tap Check now (Settings › Network & internet) |
| `subscribeConnectivityStatus(callback)` | a function that stops it | Call `callback(status)` on every change |

Or dispatch `restro:connectivity-status` with the status as `detail` (or call `RestroConnectivity.update(status)`).
A status is plain data (a JSON string of it is fine too):

```js
{
  internetAvailable: true,          // the tablet's own internet (NET_CAPABILITY_VALIDATED): the pill, Online / Offline
  cloudAvailable: true,             // its data reaches the cloud, itself or through another device: the cloud icon
  transport: 'wifi',                // what the internet goes through: 'wifi', 'cellular', 'ethernet' ...
  wifi: { connected: true, level: 3, internetAvailable: true },  // level 0-4: the bars; false: the "no internet" mark
  hasCellular: true,                // the tablet has a SIM: the mobile signal icon shows
  cellular: { connected: false, level: 2 }                       // level 0-4, or null when not known
}
```

Send only what you know: a field left out keeps its last value. The flat names `wifiConnected`, `wifiLevel`,
`wifiInternetAvailable`, `cellularLevel` and `validated` (for `internetAvailable`) are read too. Settings › Network &
internet shows Connected through **Wi-Fi** or **Mobile data** from `wifi.connected` and `cellular.connected`.

**Online or Offline: this device (owner, 14 Nov 2026; a strict rule).** The bar's pill says only **Online** or
**Offline**, in every app, from `internetAvailable`: **this device's own internet** (its Wi-Fi's internet or its own
mobile data, `NET_CAPABILITY_VALIDATED`). No app shows anything else there (QR Studio's "No internet" pills are gone).
A tap on the pill opens Settings › Network & internet, on the home screen and over an open app.

**The cloud: the cloud icon (owner, 14 Nov 2026).** The devices sync with each other over the restaurant Wi-Fi, even
without the internet, and any device that reaches the cloud carries the others' cloud traffic: the main system, or a
handheld on mobile data while the Wi-Fi has no internet (Update Pack 5, I1: local traffic stays on the Wi-Fi, cloud
traffic goes over mobile data). `cloudAvailable` is `true` while this device's data reaches the cloud, **by itself or
through another RESTRO device**, and `false` when no route works (no device has internet, or this device can't reach
the one that has). The cloud icon (the Sync button, the same on every device: Counter, Orders) shows the crossed-out
cloud while it is `false`, and everything that needs the cloud follows it, not the pill: UPI and card payments, QR
orders and Pending, sending messages, Send and Test scan in QR Studio, Orders' older days and its offline note. So a
tablet whose Wi-Fi has no internet shows **Offline** on the pill while the handheld carries its cloud traffic, and all
of that keeps working. Left out, `cloudAvailable` follows `internetAvailable` (a browser knows only its own). When the
cloud is reached only through another device, send `wifi.internetAvailable: false` too, so the Wi-Fi icon keeps its "no
internet" mark.

Without these, the page checks the internet itself every 30 seconds (and whenever the connection changes) by loading
`connectivity-check.txt` from its own server, and takes Wi-Fi or mobile data from Capacitor's Network plugin when the
app has one (`Capacitor.Plugins.Network`, or one passed to `RestroConnectivity.attachNetworkSource(plugin)`).

## Battery: `RESTRODevice.getBatteryStatus()` and `subscribeBatteryStatus(callback)`

The battery in the top bar (Settings › Display › Battery: Percentage or Fill). 20% or less and not charging, it turns
red; charging, green with a bolt.

| Member | Returns | Notes |
| --- | --- | --- |
| `getBatteryStatus()` | a status (or a Promise of it) | Read at start and whenever the page comes back on screen |
| `subscribeBatteryStatus(callback)` | a function that stops it | Call `callback(status)` on every change (`ACTION_BATTERY_CHANGED`) |

Or dispatch `restro:battery-status` with the status as `detail` (or call `RestroBattery.update(status)`). A status:
`{ percentage: 78, plugged: false }`, where `percentage` is 0–100 (or `level`, 0–1) and `plugged` is `true` / `false`
or `BatteryManager.EXTRA_PLUGGED` (more than 0: plugged in; or `charging`, `true` / `false`). `{ hasBattery: false }`
hides the battery. Without any of these the page uses the browser's battery, when it has one.

## Brightness: `RESTRODevice.setBrightness(level)`

Optional. `level` is 20–100 from the Brightness sliders (Settings › Display and quick controls). Set the screen's
brightness: the window's `screenBrightness` (`level / 100`), or `Settings.System.SCREEN_BRIGHTNESS` with
`WRITE_SETTINGS`. Until it resolves the page dims itself with a black layer; once it has resolved, the page's layer
goes and the real brightness does the work. Reject, and the page keeps its own layer.

## Sound: `RESTRODevice.setVolume(level)`

Optional. `level` is 0–100 from the Volume sliders (Settings › Sound and quick controls).
Map it to `AudioManager.setStreamVolume(STREAM_MUSIC, level * max / 100, 0)`.

## Android's own settings screens: `RESTRODevice.openSettings(kind)`

Opens one of Android's (or a hardware maker's) settings screens over RESTRO:

| `kind` | Where staff tap it |
| --- | --- |
| `"wifi"` | **Open Android Wi-Fi settings**, under the networks (Settings › Wi-Fi, quick controls › Wi-Fi) |

Return `false` (or throw) when it couldn't open: the screen then shows "Device settings could not be opened. Please
try again." (or the `Error`'s message). Without it, the screen says to open these controls in the Android app.

## Notifications: `RESTRODevice.getNotifications()` and `subscribeNotifications(callback)`

Android's notifications, listed in quick controls (pull down from the top banner) with their count. Each is plain data:

```js
{ id: 'n-42', title: 'Low storage', message: 'Free up space ...', source: 'System', appId: 'orders', timestamp: 1762510680000 }
```

`title` is needed (up to 240 characters); `message` (or `body`, up to 2,400), `source` (up to 80, "System" when left
out), `appId` (one of RESTRO's apps, to show its icon; otherwise a bell) and `timestamp` (or `receivedAt`: milliseconds
or a date string; now when left out) are optional. `id` replaces the one with the same id; without it each is new.

| Member | Returns | Notes |
| --- | --- | --- |
| `getNotifications()` | every notification now, `[...]` | Replaces the list. Read at start and each time quick controls open |
| `subscribeNotifications(callback)` | a function that stops it | `callback(notification)` adds one; `callback({ type: 'remove', id })` takes one off; `callback([...])` or `callback({ type: 'snapshot', notifications: [...] })` replaces them all |

Or dispatch `restro:notification` (`detail`: one), `restro:notification-removed` (`detail`: `{ id }` or the id) and
`restro:notifications` (`detail`: all of them).

## Uninstalling an app: `RESTRODevice.uninstallApp(id)`

On the home screen, while the apps are being arranged (hold an app), staff can uninstall an app: "Uninstall "…"?" ·
Yes. With this method the app removes the app's package first: `id` is RESTRO's id for the app. Return `false` or
`{ success: false }` (or throw) when it couldn't: the page shows "The app could not be uninstalled. Please try again."
(or the `Error`'s message) and keeps it. Otherwise the app goes from the home screen. Without this method it just goes
from the home screen.

## Sync between tablets: `RESTRODevice.localSync`

Lets the restaurant's tablets sync over its own Wi-Fi or Bluetooth, with or without the internet (see SYNC.md). The page
seals every message itself; the app only finds the other tablets and carries text between them.

| Method | Returns | What the app does |
| --- | --- | --- |
| `start(info, onMessage, onPeers)` | a `stop()` function (or an object with `stop()`) | Nearby Connections with `Strategy.P2P_STAR` and `info.service` as the service id: the main system (`info.main`) advertises and accepts, the other tablets discover and connect to it. Put `{ deviceId, name, main }` in the endpoint info so each side knows the other's device id. Calling `start` again replaces the previous session (the device name or role changed) |
| `send(text, toDeviceId)` | — (may be a promise) | Sends `text` to one tablet, or to every connected tablet when `toDeviceId` is `null`. Messages can reach about 300 kB: use `Payload.Type.STREAM`, or split into 32 kB byte payloads and join them before `onMessage`. Reject when it can't send |

`info` is `{ deviceId, name, main, service, protocol }`.

- `onMessage(fromDeviceId, text)`: call it for every whole message received, with the sender's device id.
- `onPeers([{ id, name, main }])`: call it with the connected tablets whenever that list changes (`[]` for none).

The page calls `start` when it loads, and again when this tablet's name, its Main system switch or its pairing changes
(Settings › Devices). Settings › Devices also shows **Printer device** (owner, 16 Nov 2026): "Yes · Counter (USB)" for
this device's own printers (`printer.list()`, `own`), "No · no printer is connected to it" without; a tap opens Settings
› Printers. The Main system switch is only about syncing: "The other tablets sync through it, with or without the
internet." Accept connections automatically: the page drops anything not sealed with the restaurant's key. Keep the
session running while the app is open (a foreground service) and reconnect after network changes. A LAN version (NSD
discovery and a WebSocket) can sit behind the same two methods.

Permissions: `NEARBY_WIFI_DEVICES` (Android 13+); `BLUETOOTH_ADVERTISE`, `BLUETOOTH_CONNECT`, `BLUETOOTH_SCAN`
(Android 12+); `ACCESS_FINE_LOCATION` (older); `ACCESS_WIFI_STATE`, `CHANGE_WIFI_STATE`.

## Texting customers and buzzing pagers: `RESTRODevice.sms` and `RESTRODevice.pager`

Optional. Orders has a **Notify** button and a **Buzz** button on every order, whatever the payment status (a delivery
app's order has **Ready** in Notify's place): Notify texts the customer, on WhatsApp or SMS, when the order has their
phone number; Buzz buzzes the order's pager while it is out. Without these, the buttons say that messages or pagers
start with the Android app.

**Notify sends at once** (Update Pack 8, A3: no pop-up anywhere, in Orders, Bookings or on the Floor): the "Order
ready" text (below), or "Order scheduled" while a scheduled order's KOT waits, on the restaurant's channel. The channel
is chosen in Settings › Messages & notifications, Order-ready message (`restro.readyMessage.v1`):
WhatsApp, falling back to SMS when the number has no WhatsApp or WhatsApp fails, else SMS. The Bill and Running late
texts were choices in the pop-up, so they don't go for now. The result is the line under the button (green sent, red
failed) and the bar at the bottom, as before.

| Method | Returns | What the app does |
| --- | --- | --- |
| `sms.send({ to, code, text, order })` | `true` / `false` (may be a promise) | Sends `text` to `+code to` (`code` is the country code, `"91"` unless the customer's number has another), **through the restaurant's SMS service with DLT registration, from the backend (Phase 2); never from the tablet's own SIM** (owner, 12 Nov 2026). `order` is the order's id (`uid`), for a log. Resolve `true` once the service accepted it: "Sent to ‹name› on SMS · Order #1028 ready for pickup", and the short line under Notify is **green** (kept on the order as `notifiedAt`). `false` (or an error): "Couldn’t send the SMS to ‹name› · Order #1028 · the SMS service didn’t answer" with RETRY, and the line under Notify is **red** (`notifyFailedAt`) until a message goes (owner, 12 Nov 2026: by hand or by itself) |
| `pager.buzz(number)` | `true` / `false` (may be a promise) | Buzzes pager `number` through the restaurant's paging transmitter (USB, Bluetooth or the network, depending on the pager system). **Resolve only once the pager system confirms the pager buzzed** (Update Pack 4): until then Orders shows "Buzzing pager 12… · ‹customer or table›, Order #1015" and keeps the Buzz button from being tapped again; `true` shows "Pager 12 buzzed · …" and the short green line under Buzz (kept on the order as `buzzedAt`, synced to every tablet); `false` (or an error) shows "Pager 12 didn’t respond · check it’s charged and in range" with RETRY, and the line under Buzz turns **red** (`buzzFailedAt`, synced) until a buzz goes (owner, 12 Nov 2026). Pager Hub's tiles on the home screen buzz it too ("Pager 12 buzzed" / "Pager 12 didn’t buzz") |

The texts (Orders › Notify), with the restaurant's name (Settings › Business details):
- **Order ready:** "Hi <name>, your order #1015 from <restaurant> is ready." (dine-in); "… is ready and will be with
  you soon." (delivery); "… is ready for pickup. Please show this message at the counter." (takeaway, phone orders).
- **Bill:** "Hi <name>, the bill for your order #1015 from <restaurant> is ₹837."
- **Running late:** "Hi <name>, your order #1015 from <restaurant> is running a little late. We’ll message you as soon as
  it’s ready."
- **Order scheduled** (Update Pack 4; first in the pop-up while a scheduled order's KOT waits): "Hi <name>, your order
  #1015 from <restaurant> is booked for 8:30 pm today. We’ll have it ready on time." ("tomorrow", or "on Wed 11 Nov",
  for another day.)

("Hi," when the order has no name; no "from …" without a restaurant name.)

These wordings, with the name, the order number, the restaurant's name, the amount and the time as their variables, are
what gets registered on DLT for SMS (Service category) and with Meta as WhatsApp templates. DLT blocks any message that
doesn't match its registered template exactly, so a word changed here has to be registered again before it can go.

**When the kitchen marks an order complete** (with the kitchen screen, to build), both go out on their own: the text
if the order has a phone number, the buzz if it has a pager out. With neither, nothing happens. The main system sends
them (a tablet working on its own sends its own), so each goes out once however many tablets there are (orders.js,
built 12 Nov 2026, tried with a pretend Done mark):
- **The text** is Notify's "Order ready" (below), by **Settings › Messages & notifications › Order-ready message**: SMS (the default),
  WhatsApp (falls back to SMS) or Off (`restro.readyMessage.v1`, the restaurant's, synced). Off stops only the text;
  the pager still buzzes.
- **Once for each Done mark:** the order keeps which Done mark it handled (`readyAutoFor`, the `kitchenDoneAt` it
  went out for) and when (`readyAutoAt`), written before anything goes out, so a tablet that stops halfway doesn't send
  twice. A delivery app's order is left out (it has Ready instead of Notify), and so is a Done mark more than 30 minutes
  old (a main system that was off when the kitchen marked it).
- **The result** shows in the bar at the bottom of the sending tablet, as for Notify and Buzz by hand: in Orders if it
  is open, else on the Counter, with RETRY when it didn't go. A failure no one saw waits for Orders or the Counter to
  open there; a success never covers a failure still showing. On every tablet the line under Notify or Buzz turns
  green when it went, red when it didn't.
- **Dishes added after the order was ready** (owner, 13 Nov 2026): only an order that isn't paid yet can take more
  dishes. They go to the kitchen on a new KOT, and the order is In kitchen again (`kitchenDoneAt` is cleared). The
  dishes the kitchen already finished stay finished: with 5 dishes done and 2 added, the kitchen screen keeps the 5
  ticked and shows only the 2 new ones as not done (a dish's done mark, once set, is never cleared, and merging keeps
  it). When the 2 are ticked, the order is done again: the "ready" text goes again, and the pager buzzes again if the
  customer still has it, even when the customer paid while the new dishes were cooking. A paid order doesn't open on the Counter: more food
  for that customer is a new order with its own number, its own "ready" text, and the pager taken back from the first
  order and given to the new one.
- **Trying it without a SIM or a pager:** a stand-in `RESTRODevice` whose `sms.send`, `whatsapp.send` and `pager.buzz`
  only record what they were given and return `true` or `false`, and a `kitchenDoneAt` written on an order followed by
  `restro:data-changed` (`{ collections: ['orders'] }`), the way the kitchen screen's mark arrives.

The two buttons stay, to send again by hand: Text whenever the order has the customer's phone number, whatever its status,
until 1 hour 15 minutes after the order is done on every side (Closed, and its pager docked back when it had one);
Buzz until the pager is docked back (below), then greyed out with the pager's number kept on it, for the record. The
kitchen screen also marks the order `kitchenDoneAt` (the time) when the whole order is complete, cleared when more
items go to the kitchen. Orders shows Open with In kitchen under it once the order goes to the kitchen, then Ready,
and Closed once the order is also paid and, when it had a pager, the pager is docked back (owner, 10 Nov 2026; at once
when it was paid upfront and had no pager). Every restaurant has the kitchen screen for now; subscription levels will
decide it later, and without it orders are just Open, then Closed when paid (and the pager docked).

**When a pager is docked back** in its docking station (connected to the main system), dispatch on the main system:

```js
window.dispatchEvent(new CustomEvent('restro:pager-docked', { detail: { number: 12 } }));
```

Only then is the pager released from its orders: every order that has it is marked `pagerBackAt`, its Buzz button goes
grey with the number kept on it, and the pager shows as free in Pager Hub. The mark syncs to the other
tablets. Opened again in Counter, the order shows no pager: whatever pager is on it when it is saved again is its
pager, the same one handed back or another (then out with the customer, `pagerAt`), or none (then it keeps the old
number, still back, for the record). A pager still out with another order, picked in Pager Hub or tapped on the NFC
spot, asks first (Update Pack 3): **Same customer** (they kept it for this order too: both orders have it,
`pagerShared` on the newer one, and docking it releases both) or **Handed back** (it moves to this order and is marked
back from the other). A held order's pager is released when it is held. The question names the other order and how it
stands: "Pager 7 is still with #1031", then "‹customer› · Due · In kitchen". Its payment is in Orders' words and colours
(owner, 12 Nov 2026): **Due** orange, **Part paid** red, **Paid** black (Midnight: the same orange, red and white as
Orders' Midnight), in every menu display style of the Counter and every theme; see "Orders and the Counter (Update
Pack 5)" below.

**When a pager is tapped on the tablet's NFC spot** (Update Pack 3), dispatch on that tablet:

```js
window.dispatchEvent(new CustomEvent('restro:pager-tapped', { detail: { number: 12 } }));
```

With Counter open, the pager goes on the order on screen at once, with Undo (or the question above, when another order
still has it; not an Out of use or Missing one, see Pick mode below). Anywhere else it opens that pager's order: in
Counter while it isn't paid, in Orders once it is; "Pager 12 isn't out" when no order has it.

## Pager Hub (Update Pack 11): the dock and every pager

Pager Hub, the app on the home screen, shows every pager of the docking station on one page, each in its state:
**Free** (in the dock), **In use** (with an order, a waitlist guest or a reservation, from Save or Pay until it is
docked back; paying never frees it), **Not docked** (with the kitchen screen only: the order Closed, paid and marked
ready, and the pager not back; a waitlist guest seated and the pager not back), **Out of use** (staff marked it
broken), **Missing** (staff marked it missing) and **Not reachable** (in use, and its last buzz got no answer: a red
"!" on its tile).

**The dock: `RESTRODevice.pager.dock()`.** Optional. Return `{ size, connected }` (not a promise): `size`, how many
pagers the docking station holds, 30 or 50 (anything else counts as 30); `connected`, whether the main system reaches
it now. Pager Hub draws 6 × 5 tiles for 30 and 10 × 5 for 50, and with `connected: false` a red line "Pager dock not
connected · Please connect it" over its tiles, dimmed (they may be out of date). Pager numbers everywhere (the
Counter's pager pop-up too) come from it. When either changes, dispatch on every tablet:

```js
window.dispatchEvent(new CustomEvent('restro:pager-dock', { detail: { size: 30, connected: false } }));
```

Without it (a browser): 30 pagers, connected.

**Docked:** a pager docked back (`restro:pager-docked`, above) turns Free at once, a Missing one too. Pager Hub's
**Free pager** (staff saying it is back) sends the same event itself, `{ number, at, by: 'hub' }`: the orders and
bookings that had it let it go as when it is docked (`pagerBackAt` is `at`), with Undo for 2 seconds.

**Buzz** is on every pager, in the dock or out: `pager.buzz(number)`, as Orders' Buzz. Every buzz from any app (Orders,
Bookings, Home's Pager Hub card, Pager Hub) is kept with its pager for the pager's history and Insights' "buzz to
pick-up" (the last buzz to the pager back in the dock: the POS can't know when the customer picked it up).

**Notify** sends at once, on the restaurant's channel (above): with the pager in use, Orders' "Order ready" text or
Bookings' "your table is ready"; with the pager not back (Not docked or Missing): "Hi ‹first›, please return pager 20
to ‹restaurant›." ("Hi," without a name; no "to …" without a restaurant name), with `order` or `booking` as the other
texts. This wording has to be registered on DLT and with Meta like the others before it can go.

**NFC:** a pager tapped on the NFC spot (`restro:pager-tapped`) while Pager Hub is open opens that pager's pop-up (in
pick mode it picks it); the Counter and Bookings leave the tap to Pager Hub then.

**Pick mode:** the Counter's Pager button and the pager button (and Change) on the Waitlist and Reservation forms open
Pager Hub over them, to pick one; with a pager on them already too (owner, 8 Dec 2026): that pager is ticked, tapping it
keeps it, and **Remove pager** (top right, beside Open hub mode) takes it off, with no toast. A free pager is theirs at
once; one in use asks first, "Pager 3 is with Order #1042 · move it to this order instead?": **Same customer** (both
keep it, `pagerShared`, as above; owner, 9 Dec 2026) or **Move to this order** (Handed back), with "Pager 3 moved to
this order · Undo" for 2 seconds. Out of use and Missing pagers can't be picked, and one tapped on the NFC spot isn't
taken anywhere (the Counter, the Bookings forms, pick mode; owner, 8 Dec 2026): "Pager 26 is missing · dock it first"
or "Pager 29 is out of use · put it back in use in Pager Hub" (`RestroPagers.offText(n)`). Only Pager Hub picks a
pager: the old Assign pager list (a placeholder) is gone (owner, 9 Dec 2026).

**What is kept:** `restro.pagers.v1`, one record a pager, synced (SYNC.md): staff's Missing or Out of use mark and
what happened to the pager. No battery levels yet: that needs the dock to report each pager's battery (Pack 11, H).

## Bookings and the Floor (Update Pack 8): messages to guests, pagers, Help bell requests

**Messages to guests.** Bookings (reservations and the waitlist) uses the same `sms.send` and `whatsapp.send` as
Notify, on the same channel (above), with `booking` (the reservation's or waitlist guest's id, for a log) in place of
`order`: `send({ to, code, text, booking })`, `true` / `false` (may be a promise). A guest with no phone number gets no
messages (Notify is greyed for them). Every message is kept on its booking (`msgs`: `{ kind, ok, at, ch }`, synced) for
its Messages line, green sent, red failed. Messages that go by themselves go once, from the main system (or a tablet
working on its own), as the order-ready text does.

| Kind | When | Default text (‹first›: the guest's first name; "Hi," without one; no "at …" without a restaurant name) |
| --- | --- | --- |
| `confirm` | By itself, as soon as a reservation is saved | "Hi ‹first›, your table for 4 at ‹restaurant› is booked for 8:30 PM today." ("tomorrow", or "on Wed 25 Nov") |
| `reminder` | By itself, 1 hour before the reservation (not for one booked less than an hour ahead) | "Hi ‹first›, a reminder: your table for 4 at ‹restaurant› is at 8:30 PM today." |
| `added` | By itself, when a guest with a phone number is added to the waitlist | "Hi ‹first›, you're on the waitlist at ‹restaurant›. We'll message you as soon as your table is ready." |
| `notify` | Notify, by hand (a reservation or the waitlist; on the Floor's Reserved pop-up too) | "Hi ‹first›, your table at ‹restaurant› is ready. Please come to the front desk." |
| `cancelled` | By itself, when a layout is saved with a table deleted in Floor › Edit layout and its bookings cancelled with it (Update Pack 9, EL11: Delete, cancel bookings) | "Hi ‹first›, we're sorry, we've had to cancel your table for 4 at ‹restaurant› for 8:30 PM today." |

These wordings are RESTRO's defaults until Settings › Messages (each place Default or Custom) is drawn; like the order
texts, they have to be registered on DLT and with Meta before they can go.

**Pagers.** One pool of pagers for every app (A6): a pager given to a waitlist guest or a reservation is out until it
is docked (`restro:pager-docked`, above), and giving it to an order or another guest takes it back from whoever had
it. Every pager button opens Pager Hub's pick mode (Update Pack 11, below), where the pagers out with an order, a
reservation or a waitlist guest show In use. A pager tapped on the NFC spot (`restro:pager-tapped`, above) while a New or
Edit reservation, or an Add or Edit waitlist, is on screen goes on it at once, with Undo. One someone else has, tapped
or picked (owner, 27 Nov 2026), first asks the Counter's question, "Pager 7 is still with ‹first name›": Same customer (they
keep it too: `pagerShared`) or Handed back (it comes back from the order, guest or booking that had it); the Counter
asks the same when a booking or a waitlist guest has it. On the Bookings lists with nothing open (A6) it picks the
waitlist guest or the reservation holding that pager ("Pager 7 isn't with anyone on the lists" when none has it).
Elsewhere it does what it did before (the Counter, Orders). Buzz on the waitlist calls `pager.buzz(number)`, as
Orders' Buzz does, and keeps the result on the guest (`msgs`, kind `buzz`): the short green or red bar under Buzz.

**Help bell requests on the Floor** (Pack 7 H1: the bell on a Table QR). When the cloud reports a request, dispatch on
every tablet:

```js
window.dispatchEvent(new CustomEvent('restro:qr-request', { detail: { id: 'rq123', table: 'T7', kind: 'water', note: '', at: Date.now() } }));
```

`kind` is `waiter`, `water`, `bill` or `other` (shown "Waiter", "Water", "Bill", "Help"); `table` is the table's id.
The table glows red on the Floor (Needs attention) with a white pill naming the request, until a captain takes it
(`restro:qr-request-taken`, `{ id }`) or the customer cancels it (`restro:qr-request-cancelled`, `{ id }` or
`{ table }`). A tablet keeps requests for 3 hours at most (`restro.requests.v1`).

**The Floor's tables** are the floor plan set in Floor › Edit layout (Update Pack 9, B; `floor-plan.js`), kept in
`restro.floorPlan.v1` and shared by every tablet like the settings (SYNC.md). Until a layout is saved, the sample of
`floor-data.js` stands in. A plan has areas (in the Floor's tab order), each with its number of pages and its tables:
name (up to 8 characters, unique in the restaurant), seats (1 to 30), shape (`round`, `oval` or `rect`), page and place
on the page (x, y, w, h in the design's pixels of the 1920 × 1080 screen). A table's id is what orders, bookings, QRs and
requests use (`table`), so it never changes when a table is renamed or moved; a table renamed or deleted keeps its
earlier names in the plan (`names`), so its old orders keep the name they had, and a renamed table notes when and by
whom (`renamed: { at, by }`, for QR Studio). A layout saved on one tablet reaches the
others at once (the page hears `restro:floor-plan`), with no restart. A layout being edited stays on its tablet only
(`restro.floorEdit.draft.v1`) until Save layout.

Edit layout is one tablet at a time (B1, EL15): the tablet editing holds it (`restro.floorEdit.lock.v1`, shared like the
settings: `{ open, device, dev (its name), by (the staff's initials), at (the last touch), changes }`) until it saves or
cancels, or 10 minutes pass with no touches; another tablet tapping Edit layout meanwhile gets "Layout is being edited
by ‹initials› on ‹device› · try again when they finish". After the 10 minutes the next tablet takes it over and the
changes left behind are discarded (both tablets are told). Every layout saved goes in the activity log
(`restro.floorLog.v1`, the collection `floorLog`: `{ id, at, by, device, changes, kept }`), for Analytics › Activity
later. At Save layout: a table deleted there that got guests or a booking meanwhile is kept, and so are seats a booking
made meanwhile needs; the bookings cancelled with a deleted table are cancelled then (the guests get the `cancelled`
message above); a deleted table's QR is switched off (its QR record goes, so the cloud stops taking its code), and the
table leaves the events that haven't ended (Update Pack 9, B5: Delete asks first, "Table 9 is in the ‹event›" ·
"Remove it from the event and delete?" with Keep table · Remove and delete; so do Delete page and Delete area with
Delete the tables too, and the last area, for their free tables in such an event: "3 tables are in the ‹event›" ·
"Tables 9, 11 and 13 · remove them from the event and delete?" with Keep tables (back to the Delete pop-up, nothing
deleted) · Remove and delete; tables in use or booked always move), so its event QR stops working too; and a
Replace QR chosen after a rename (EL13) gives the table's QR a new code ready to print, the printed one kept working
(`prev: { code, path, name }` on the QR) until the new one is printed or sent, when the cloud stops taking it. A paid
order shows its table by the name the table had when it was paid (`RestroFloor.tableNameAt(id, at)`).

**Event tables on the Floor and in Bookings** (Update Pack 9, D4, EVT5). A Floor table picked for an event (QR Studio,
"Event tables" below) keeps its colours, its states and its due amount, and staff open it and order as usual. From 1
hour before each of the event's sessions until the session ends (the event's window: `events.js`,
`RestroEvents.liveOn(table)`) it wears a solid blue **Event** tag on its bottom edge. It takes no reservation from 1
hour before each session until 1 hour after it ends (`RestroEvents.blocksBooking(table, at)`): Pick a table shows it
faded with "Event", and it can't be picked; the reservation's auto-pick and the waitlist's "Potential table for N"
leave it. Seating guests there is never stopped. The Floor's menu has no Events shortcut.

## Orders (Update Pack 3): WhatsApp, the paper roll, delivery apps

| Method or event | |
| --- | --- |
| `RESTRODevice.whatsapp.send({ to, code, text, order })` | Optional, like `sms.send`: Notify's WhatsApp, **through the WhatsApp Business Platform (Meta) from the backend (Phase 2)**, the texts registered and approved as its message templates (owner, 12 Nov 2026). Return `true` / `false` (may be a promise); `false` falls back to SMS |
| `RESTRODevice.printer.newRoll()` | Staff confirmed a new paper roll in the bill printer: reset its paper level to 100% (and tell the other tablets through `restro:printer-paper`) |
| `restro:printer-cover`, `{ printer, level }` | Dispatch when the bill printer's cover was opened and closed: Orders asks "New paper roll?" (`printer`: its name; `level`: the level before) |
| `RESTRODevice.integrations.markReady({ platform, id, order })` | A delivery app's order marked ready in Orders (Ready → Marked): tell the platform (`"swiggy"`, `"zomato"`; `id` its order number; `order` RESTRO's id for the order), once the integrations exist. **Return `true` once the platform accepted it, `false` if it didn't** (may be a promise; Update Pack 4): `true` turns the button to Marked and shows "Order ready sent to Swiggy · Swiggy #4521 · Order #1029"; `false` (or an error) keeps Ready and shows "Swiggy didn’t receive “Ready” · Swiggy #4521 · Order #1029" with RETRY. Offline, Orders doesn't call it and shows "Offline · couldn’t send “Ready” to Swiggy · Order #1029" with RETRY. There is no "are you sure" |
| `restro:platform-cancelled`, `{ platform, id, payout, payoutAmount }` | Update Pack 4. Dispatch when a delivery app cancels one of its orders: `platform` (`"swiggy"`, `"zomato"`), `id` (the app's order number, `"4521"`), and when the app gives them `payout` (`"awaiting"`, `"paid"` or `"unpaid"`) and `payoutAmount` (paise). The order stays and Orders shows it as **Cancelled by Swiggy**. If its KOT has printed, the page prints the **ORDER CANCELLED** slip by itself (the kitchen printer, below: `"By: Swiggy"`, `"Reason: Cancelled by Swiggy"`); if it hasn't, nothing prints. Sending it again for the same order does nothing. Dispatch it on one tablet only, the one that runs the delivery-app integrations: the other tablets get the change through sync |

## Orders and the Counter (Update Pack 5): payment status names, order-type icons, QR orders, readability, QR payment Pending, home-screen badges

Nothing here asks anything new of the app: it is what staff see, the options they have and the data behind it, for the
Android app and the backend to match. Every Orders change is in **all 8 layouts**: Classic, Classic pills, Split and
Split pills, each in **Light and Midnight**, with one value per theme (identical across that theme's 4 layouts). (Update
Pack 4's third view, Cards, is dropped for now: owner, 9 Dec 2026, to come back after going live; a tablet that had it
shows Classic. What this document says of Cards is for when it comes back.) Built 12 Nov 2026 (Update Pack 5, part 1); QR payment Pending and the home-screen badges 13 Nov
2026 (part 3).

### Payment status names (Update 4.1: names only; workflows, rules and colours unchanged)

Each order shows one payment status, worked out from the order (orders.js `payOf`):

| Status | When | Light | Midnight | Counts in |
| --- | --- | --- | --- | --- |
| **Paid - UPI** (the method; several joined: "Paid - UPI + Cash") | `paidAt` set. Methods: Cash, UPI, Card, Net banking, Wallet, Swiggy, Zomato (`method`, or `methods` for several) | black `#1C1917` | `#F1F4FA` | Total, on the day it was paid |
| **Due** (was "Not paid") | not paid | orange `#C2410C` | `#FFA066` | Due |
| **Part paid** (was "Partially paid"; no method) | `paidAmount` (paise) more than 0 and less than the total, `paidAt` not set. "₹X due" under it | red `#D92D20` | `#FF9C9C` | what was paid in Total, the rest in Due |
| **Refunded - Cash** | `refundedAt` set, the whole amount | red | `#FF9C9C` | neither |
| **Partial refund - Card** | `refundAmount` less than the total ("₹X refunded" under it; `refundMethod`) | red | `#FF9C9C` | what was kept, in Total |
| **Complimentary** | paid, total ₹0 | black | `#F1F4FA` | neither |
| **Awaiting Swiggy** | a delivery app cancelled it, `payout: 'awaiting'` | grey `#78716C` | `#8D97AB` | neither |
| **Paid - Swiggy** | cancelled, `payout: 'paid'` (`payoutAmount`) | black | `#F1F4FA` | Total |
| **Unpaid - Swiggy** (was "Not paid - Swiggy") | cancelled, `payout: 'unpaid'`: the app refused to pay, so the money will never be collected | red | `#FF9C9C` | **not** Due |
| **Pending** (a QR order, Update Pack 5 H1) | `qr: true`, `qrPay: 'pending'`: its payment hasn't reached us and the cloud can't be reached | Due's orange `#C2410C` | `#FFA066` | Due |
| **Refunded** (a QR order staff cancelled) | `qrPay: 'refund'`; "Refunded - UPI" once the cloud has refunded it | red | `#FF9C9C` | neither |
| **Payment failed** (a QR order, owner 13 Nov 2026) | `qrPay: 'failed'`, `paidAt` not set: staff saw it paid, the cloud found no payment | red | `#FF9C9C` | Due |

Where the names show and what staff can do:
- **Orders, the payment status column** in every layout, with the amount under it.
- **Payment status filter** (tick one or more): Paid · Due · Part paid · Pending · Payment failed · Refunded · Partial
  refund · Complimentary · Awaiting payout · **Unpaid by platform** (was "Not paid by platform"). The pill names the
  first ticked, "+1" for more.
- **Tapping Due** in the totals ticks Due and Part paid (with Pending and Payment failed) and lists exactly the orders
  behind the Due number; the pill reads just **"Due"** (not "Due +1"), because the Due total is all of them.
- **Sort › Payment status:** **"Due first"** (was "Not paid first"): Pending, Payment failed, Due, Part paid, Awaiting,
  Unpaid by platform, Paid, Complimentary, Partial refund, Refunded; or "Paid first", the other way.
- **Deleting** (long-press an order): only Due orders that aren't a delivery app's. Other rows say why they can't be
  picked ("Part paid", "Paid", "Pending", "Payment failed", "Swiggy · cancel on Swiggy"). The summary: "Due · 3 orders ₹2,345"; the pop-up's line:
  "#1031 · #1027 · ₹3,759 due".
- **The Counter** shows a payment word in one place: the pager question ("Pager 7 is still with #1031 · ‹customer› · **Due** ·
  In kitchen", above), Due orange, Part paid red, Paid black (Midnight: `#FFA066`, `#FF9C9C`, `#F1F4FA`), in all three
  menu display styles (Category grid, Pills on top, Vertical rail) and every theme. (The Counter's own Orders list,
  shown only when the Orders app isn't there, uses the same words and colours.)
- **For the dev chat:** rename "Not paid" to **Due** and "Partially paid" to **Part paid** in the Pager / Buzz / Text
  workflow document too. The Pay screen (still to design) uses the new names from the start.

### Order-type icons (Icon Pack 1): one set for every app

| Meaning | Icon | Code name (order-type-icons.js) | Android (Icon Pack 1) |
| --- | --- | --- | --- |
| Dine-in, and "Dine-in + Takeaway" | fork & knife | `dineIn` | `ic_order_dine_in` |
| The table number (only) | table | `table` | `ic_table` |
| Takeaway | bag with the smile handle | `takeaway` | `ic_order_takeaway` |
| Delivery (our own riders) | motorbike | `delivery` | `ic_order_delivery` |
| Online (our website or app) | globe, outline (stroke 2 on a 24 grid) | `online` | `ic_order_online` |
| Phone call | phone handset (unchanged) | `phone` | (unchanged) |
| Event (Update Pack 6, Icon Pack 1.1) | calendar with a star, outline with a filled star | `event` | `ic_order_event` |
| Swiggy, Zomato | their app marks (unchanged) | — | — |

- **Rules:** the table icon only ever stands for a table number (the Counter's "Table 6" button), never for Dine-in.
  Online never uses the Takeaway bag. Gone everywhere: the round table, the second Takeaway bag Orders used, the
  scooter and the old Online phone (Icon Pack 1, `04_do-not-use`).
- **The Counter:** the icon is plain, in its label's colour, with no tint or tile: the order-type button, the order-type
  picker, Modify's type groups and "Serve as" buttons, and Track history's "Order opened" (a Dine-in order showed the
  table there; now the fork & knife). The same in all three menu display styles, in Light and Midnight.
- **Orders:** a tile in the type's colour, in every layout's list, Split's order header and the Order type filter:

  | Type | Light icon / tile | Midnight icon / tile |
  | --- | --- | --- |
  | Dine-in | `#9A6B1F` / `#9A6B1F1A` | `#B49A6E` / `#18223A` |
  | Takeaway | `#2E7D4F` / `#2E7D4F1A` | `#7FAA92` / `#18223A` |
  | Delivery | `#6D4BC4` / `#6D4BC41A` | `#9890BE` / `#18223A` |
  | Phone call | `#2F5FB3` / `#2F5FB31A` | `#8396BF` / `#18223A` |
  | Online | sky blue `#0284C7` / `#0284C71A` | rose `#C98BA5` / `#18223A` |
  | Event | teal `#0F766E` / `#0F766E1A` | `#6FB5A8` / `#18223A` |

  Online is sky blue in Light and rose in Midnight on purpose (the owner's choice): the only type whose colour changes
  between themes. Event's icon is a little smaller on a tile and a little bigger in the filter, as `OE1` and `OE2` draw
  it: 27 where the others are 32 (the other layouts' tiles in proportion), and 22 in the Order type filter where the
  others are 20. The Counter draws it the same size as the other types.
- **In code, one place:** every order type's icon is drawn only by `order-type-icons.js`
  (`window.RestroOrderTypeIcons.svg(key, className)`, `.has(key)`, `.keyOf(orderType)`); the Counter and Orders both
  take theirs from it. `python3 tools/check_order_icons.py` fails if any file draws one itself or an old icon comes
  back: run it before every publish. The Android app keeps its own single list the same way (`OrderTypeIcon.kt` in the
  pack) with a UI test that fails on any other icon.

### QR orders in Orders (K)

- **On the order** (from the cloud, once QR ordering is built): `qr: true`; a Table QR's order is Dine-in on its table
  (`type: 'dine-in'`, `table`: the table's permanent id, so renaming or renumbering a table never breaks it, `guests`
  and the table's `server` when known); a Takeaway QR's is `type: 'takeaway'` with `customer: { name, mobile, code }`
  and no cashier (`server: ''`). Every QR order is **paid first**: `paidAt`, and `method` `'upi'` or `'card'` (the
  payment page offers only UPI and cards, Update Pack 7, D2; orders paid at the Counter keep every method). Its KOT
  prints only once the payment is confirmed.
- **When an order closes** (Update Pack 7, I1, SYNC.md): as soon as it is fully paid. A round by QR at a table whose
  order still has something due joins that order (its dishes, its payment in `payments`, `qrRoundAt`): the printer
  device sends its KOT (ADD-ON +, "Round 2 · QR · Paid · 7:40 PM") and the order shows **Part paid** until the rest is
  paid. Otherwise a round at the table starts a new order.
- **How it shows:** a small blue **QR** tag right after the order type ("Dine-in [QR]", "Takeaway [QR]") in Classic,
  Split's list and Cards, and "Dine-in · QR · 2 guests · Server: …" in Split's order header. The tag: 24 tall, rounded
  7, a 1-wide border, the QR glyph 11 and "QR" 12.5 bold; Light `#EEF4FF` with border `#C7D7F6` and text `#1E4FB8`,
  Midnight `#1B2A47`, `#34507F` and `#A9C2FF`. The same in all 8 layouts.
- **Payment:** the method it was paid with ("Paid - UPI" or "Paid - Card"; Update Pack 7, D2), never Due; the bill
  button shows **Receipt**; it counts in Total, not Due. A Takeaway QR's row shows no cashier.
- **Never Part paid** (owner, 13 Nov 2026): a paid QR order always shows the method it was paid with (an order with a
  round still due that a QR round joined is Part paid until the rest is paid: I1, above). A paid order
  doesn't open on the Counter: more food is a new order with its own number, and a pager goes to the new order. (The
  pack's line "If staff later add dishes at the Counter, those are unpaid, so the order becomes Part paid" is
  withdrawn.)
- **Its payment while the restaurant is offline:** QR payment Pending, below.

### Event orders (Update Pack 6, I)

- **On the order** (from the cloud, once event QR ordering is built; the customer pages aren't built yet): `type:
  'event'`, `qr: true`, `event: { id, name, mode, table, floor }`: `name` the event's (`"Live music night"`), `mode`
  `'dine-in'` or `'takeaway'` (one QR for the whole event: the customer's pick; a QR per event table: `'dine-in'`),
  `table` the event table on a per-table QR (`"3"`, or a Floor table's permanent id with `floor: true`), `null`
  otherwise; one QR for the whole event also has `customer: { name, mobile }` (always asked). Paid first, as every QR
  order. Event orders are normal orders: in Orders and in every total.
- **Its dishes, as the customer ordered them** (Update Pack 6 F, 7 D4; owner, 18 Nov 2026): each line, besides `id`,
  `name`, `price` and `qty`, carries `ev: { name, price, gst, veg }`: the dish as the event sold it, `price` the
  event's price for one (rupees: Veg biryani ₹199 at the event, ₹220 on the menu), `gst` its GST in percent (the
  menu's, or an event-only dish's own, as typed in New event), and for an event-only dish (its id isn't on the menu)
  its name and veg mark. The Counter's order panel, Pay, the KOT, the bill, the receipt and Orders use these, never
  the menu's; GST is worked out for each rate (CGST and SGST for each). A dish added on the Counter (`here: true`) is
  the menu's, at the menu's price and GST. An event-only dish never goes into the menu, Availability or Inventory.
- **Orders** (`OE1`, Classic Light drawn; the same in all 8 layouts): the Event tile (above) and **Event** with the QR
  tag; then **"Live music night · Dine-in"** (or Takeaway), and under it the customer and their phone ("‹customer› ·
  ‹phone›") or "Event table 3". **Notify** is greyed on an event's order, as drawn (staff call the name). Split's
  order header: "Live music night · Order #1033" and "Event · Dine-in · QR · ‹customer› · ‹phone›". The search
  finds it by the event's name as well.
- **Order type filter** (`OE2`): **Event** after Delivery, with its count; **QR** counts every order placed by QR,
  events too; its foot reads "Tick one or more · QR shows every order placed by QR: Dine-in, Takeaway or Event".
- **The Counter** (owner, 16 Nov 2026): an event's order that isn't paid (its QR payment failed) opens there to be
  paid like any other. The type tile at the top reads **Event** with the plain icon, and a tap on it changes nothing.
  Event isn't one of the four types to pick. An online order (the restaurant's own website or app: `online: true`)
  works the same way, with **Online** on the tile. Beside the tile: the customer's name, or on a per-table event QR's
  order the event table ("Event table 3"); a tap on it changes nothing either. **Pager** works. **Modify** works only
  for dishes added on the Counter (saved with `here: true` on their line, and never merged with the dishes the order
  came with). **Schedule** and **Hold** are greyed. Saved or paid there, the order keeps its type, `event`, `online`
  and `source`, and its customer as sent (`{ name, mobile }`, with no Customers id).
- **KOT:** its band reads **EVENT · DINE-IN** or **EVENT · TAKEAWAY** (`band`); the rest of the event's slip (the
  event's name, then the customer or the event table) is still to be drawn (Pack 6, K).
- **On an event's Floor table** (Update Pack 9, D3). In the event's window (from 1 hour before each session until it
  ends) a new order on the table is an Event order, whoever starts it (the Counter, the Floor, a captain, the table's
  own QR or its event QR): `type: 'event'`, `table` the Floor table's id, `event: { id, name, mode: 'dine-in', table, floor: true }`
  (and `qr: true` only when placed by QR). It is on the table as a Dine-in order is (the Floor, Move, Merge, the bill)
  and counted in the event. On the Counter the menu side keeps the menu's prices; a dish the event sells goes on at the
  event's price (`ev`, above), any other dish at the menu's (`here: true`). Staff still see the whole menu. Guests
  already at the table with an open order when the window starts carry on with it as normal: the Counter opens their
  order, and the table's own QR shows them the regular menu and their bill (a round from it joins their order) until
  it is paid. An event QR card is only ever the event's: its orders are Event orders. Move takes an Event order
  to its new table (`event.table` follows); a regular order moved onto an event table stays regular. Merging tables
  while an event is on one of them makes the group one Event order: what was ordered keeps its price, the kitchen
  what it has.

### The Order type filter (K)

- In this order: Dine-in · Takeaway · Online · Phone call · Delivery · Event (Update Pack 6) · Swiggy · Zomato (other
  partners after them as they are added) · **QR**. There is no "Dine-in + Takeaway" entry any more.
- Each order counts once, under its own type; **QR** counts every order placed by QR, whatever its type (so a Table
  QR order is in both Dine-in and QR). Tick one or more: an order shows when its type is ticked, or when QR is ticked
  and it was placed by QR. The footnote (Update Pack 6): "Tick one or more · QR shows every order placed by QR: Dine-in,
  Takeaway or Event".
  The QR row's tile: the QR glyph in `#1E4FB8` on `#1E4FB81A` (Midnight `#A9C2FF` on `#18223A`).

### Mixed order types (K)

The first type chosen in the Counter is the order's own (`type`); Modify adds others line by line (`split: true`, each
line's `type`). Orders shows both, the order's own first: "Dine-in + Takeaway" (the others after it in the order
Dine-in, Takeaway, Online, Phone call, Delivery), with its own type's icon and colour. The Order type filter counts it
only under its own type, and the "Order ready" text follows its own type.

### Today scrolls back (H3)

- **The day picker** stays Today · Yesterday · Tomorrow plus the calendar, with Today first. There is no "All time".
- **Only Today scrolls back.** Past today's last order comes a band across the list, "**YESTERDAY** · Sun 8 Nov", then
  yesterday's orders; then "**SATURDAY** · Sat 7 Nov" and so on, a day at a time, newest day first. The search, the
  filters, the tab (All, Open, Closed) and the sort apply to every day, each day's orders in the sort chosen. A day with
  nothing to show has no band. An order taken one day for another is listed once, on the later day.
- **Picking** Yesterday, a date or a range shows only that day or range, as before.
- **Today's numbers stay today's** while the list scrolls: the totals ("**TODAY · MON 9 NOV**" over Classic's totals
  card; "**Today's orders**" on Split's and Cards' bars, "Orders" for another day or a range), the tab counts and
  Split's "41 orders". Tapping Due lists today's Due orders only, with no days before.
- **Earlier days' orders** are past: only Bill / Receipt works on them (KOT, Notify and Buzz are greyed); Split's list
  and Cards show their date.
- **No order yet today** (and nothing searched or filtered): the "No orders yet today" screen, as before, with New
  order on the Counter and See yesterday. When today's orders are only hidden by the search or filters, the matching
  orders of the days before still show.
- **The band:** Light `#F3F4F7` between two 1-wide lines `#E4E6EB`, Midnight `#0E1626` between `#22304A`; 43 high in
  Classic, 41 in Split; "YESTERDAY" 14 extra-bold, spaced .07em, then "· Sun 8 Nov" 14 semi-bold, both `#57534E` (Midnight
  `#A8B3C7` and `#7E8AA0`), lined up with the rows' first column. Cards have no band: the words alone, across the grid.
  "TODAY · MON 9 NOV" is 13 extra-bold, spaced .05em, `#57534E` (Midnight `#8A96AD`).
- **4 days on each device:** a device keeps today and the 3 days before (by the day an order was taken, or the day it
  was taken for), every order not paid yet whatever its day, and every order with a change still to send
  (`RestroSync.keepOrders`; it replaces "the latest 500 paid orders"). Older ones are only cleared from that device: the
  cloud keeps them (SYNC.md).
- **Further back** comes from the cloud, 4 days at a time, as the end of the list comes into view
  (`RestroSync.olderOrders({ from, to })`, the cloud's `GET /orders?from=&to=`: SYNC.md), kept in memory only while
  Orders is open. Offline, or before the cloud is set up, the list ends with "**Older orders need internet**" (a cloud
  with a line through it, grey). A day or range picked from before the kept days is read the same way.
- **A receipt for an older order** prints as any other: the order comes back onto the device with the print noted,
  goes up to the cloud, and is cleared again once it has.

### Readability (H2): colour and text size only, no layout or width changes

- **Light, all 6 layouts:** the FILTERS heading `#66605B`; the search boxes' hint `#78716C`; **one orange `#C2410C`**
  for Due (the totals, the payment status, the delete list) and for a late "Open · In kitchen · N min"; "Closed" green
  `#2F7A4C`; in Split, the picked order's grey lines `#57534E` (its coloured lines, late, Ready and Scheduled, keep
  their colours); the grey column headings `#625C57` (the sorted one stays dark); the "N orders · Sort" line `#625C57`.
- **Midnight, all 6 layouts:** its colours stay, with its one orange `#FFA066`.
- **Both themes:** the side rail's counts 13; **Held in the Split and Cards rail has no arrow**, like All, Open and
  Closed. (Classic's Held link in the sidebar keeps its arrow.)

### QR payment Pending (H1): the Customer paid? pop-up

Nothing new is asked of the app: the KOT prints through `printer.printKot` and the bill, receipt and refund slip
through `printer.printBill` as before. This is how the page handles a QR order whose payment hasn't reached us, and what the cloud must do once it
is back (Phase 2). Screens: `05_screens/03_Orders_Pending-QR-payment_12-layouts` (PQ1–PQ6, with and without the
pop-up, Light and Midnight), `04_Orders_Pending-flow` (OR0–OR3) and `05_Counter_Pending-popup` (CT1).

- **When an order is Pending:** a QR order reaches the restaurant before the customer pays (the cloud waits for a
  device's "got it" before the payment page opens, I1). When no payment confirmation arrives within **30 s** and this
  system can't reach the cloud, the order is **Pending**. With the internet working a slow bank never makes an order
  Pending: the cloud answers in the end. Any tablet may mark it (`orders.js` checks every 5 s and when the connection
  changes; `RestroCounter.qrMark(uid, 'pending')`); the mark is the same on all.
- **On the order** (`qr: true`), `qrPay`:

  | `qrPay` | What it means | Orders shows |
  | --- | --- | --- |
  | `'waiting'` | the customer is on the payment page | nothing: it isn't listed, counted or on the home screen, and has no KOT |
  | `'pending'` | 30 s, no confirmation, no cloud | **Pending** · "Not in kitchen yet", **Pending** and the amount, red **Confirm !** |
  | `'matching'` | staff answered **Customer paid**: `paidAt` is when the customer paid, its KOT went | **Open** · "In kitchen · N min", **Paid · matching** |
  | `'refund'` | staff answered **Cancel and refund**: no `paidAt`, no KOT | **Closed**, **Refunded** (red, as any refund; its Receipt prints the refund slip) |
  | `'failed'` | staff answered **Customer paid**, but once online the cloud found no payment: no `paidAt`, `qrFailedAt` (ms) | **Open** as its kitchen has it, **Payment failed** (red) and the amount, red **Bill !** (below) |
  | none | paid as usual, or matched once online (`method`, `paidAt`, `payRef` from the payment) | **Paid - UPI** and the rest, as any QR order |

  With it: `qrPayAt` (ms), when the customer paid ("paid today around 7:25 PM"; the order's time when missing),
  `qrChoice: { choice: 'paid' | 'refund', by, at }`, who answered and when (also in the Track history, `events`:
  `qr-paid` or `qr-refund` with `by`), and for a failed payment `qrFailSeen: { by, at }`, who first answered its pop-up
  (the Track history's `qr-fail-seen` for Not now, ✕ or Back, `qr-fail-bill` for each Print bill), for Analytics ›
  Activity › Payments and the Payments app (both to come).
- **The row, in all 8 layouts:** the order status **"Pending"** with "Not in kitchen yet" under it (Split's list: on
  one line, then a red line with the alert icon, **"Payment pending · tap Confirm !"**, as "KOT failed · tap the order
  to reprint"); the payment status **"Pending"** and the amount; **Receipt, Notify and Buzz greyed** in their places;
  the red **Confirm !** where KOT is, styled as KOT ! (the KOT icon). Split's header ends "· Not in kitchen yet". Pending
  is in **Due's orange**, the one Due and late orders use (owner, 13 Nov 2026), in both columns: Light `#C2410C`,
  Midnight `#FFA066` (the designs' amber is not used). "Not in kitchen yet" is the grey of the line under any status.
  **Paid · matching:** "Paid" as any payment status, then "· matching" in the same orange, 600, 16 beside Classic's 19
  (the same share of the line in Split and Cards: 0.842 em).
- **Counts:** in **Due**, not in Total ("Due · 7 orders ₹9,532"); tapping Due lists it (Due, Part paid, Pending and
  Payment failed together, the pill reading "Due"); **Pending** in the All payments filter, after Part paid, and
  **Payment failed** after it; **Due first** puts Pending first, then Payment failed; it is in the Open tab. Confirmed,
  it moves to Total (Total ₹41,238, "Due · 6 orders ₹8,272"); cancelled and refunded, it is in neither; a payment that
  failed is back in Due.
- **The pop-up "Customer paid?"** opens from tapping the order (Classic, Cards) or its **Confirm !** (every layout); in
  Split tapping the order picks it as any order, and **Open** opens the pop-up. It sits 122 under the status bar (170 on
  the screen), centred, 700 wide, `#F3F4F7` rounded 34, over the usual dim (`rgba(15,23,42,.30)`; Midnight
  `rgba(0,0,0,.58)`):
  - the head: a 52 tile rounded 16, `#FFF4E0`, with an orange "?" (26, 800, `#C2410C`); 14 from it **"Customer
    paid?"** (26, 800) and under it "Order #1032 · Table 3 · QR · ₹1,260.00" (17, `#57534E`; a Takeaway QR's: the
    customer's name); a white ✕, 46 round, its glyph `#57534E`;
  - the orange words (16.5, 600, `#C2410C`, 24 a line; Due's orange, as the "?": one orange): "The payment hasn’t reached us yet. Check the customer’s
    payment screen and choose one:";
  - a white card (rounded 22, 20 in) with the two choices, 54 a row, a line `#EEECE9` between: "**₹1,260.00** paid
    today around **7:25 PM** · shows **Successful**" and "**Cancel and refund** · the customer gets their money back"
    (19; the parts in bold 700), each with a 26 box (rounded 8, a 2 border `#A8A29E`; ticked `#1E4FB8` with a white
    tick). Tick one; ticking the other moves the tick; tapping the ticked one again unticks it. (Another day: "paid
    yesterday around", "paid on Sun 8 Nov around".)
  - the grey note (15, `#57534E`): "We match the payment as soon as the internet is back. A cancelled order is refunded
    once we’re online.";
  - the buttons, 64 tall, rounded 20, 19: **Not now** (250 wide, white) and the action filling the rest: **Choose
    one**, greyed (`#E7E5E4`, `#A8A29E`), doing nothing until a choice is ticked; **Customer paid · print KOT** (blue
    `#1E4FB8`, 800); **Cancel and refund** (red `#D92D20`, 800).
  - Midnight (PQ1–PQ6 _popup_midnight): `#141E33`, the tile `#3A2A10` with `#FFA066` (the "?" and the orange words: Due's Midnight orange), the title `#F1F4FA`, the grey
    lines `#A8B3C7`, the ✕ and Not now `#22304A`, the card `#1B2742` with its line `#2A3754`, the boxes' border
    `#5B6680`, Choose one `#22304A` with `#5B6680`; ticked, and the two actions, as the other Midnight pop-ups' blue
    (`#2F6FDE`) and red (`#DC2626`).
  - **Not now**, ✕ and Back close it: the order stays Pending. A tap outside it does nothing (it waits for an answer).
  - The PIN, for staff without the access, comes with access levels.
- **Customer paid · print KOT:** the order is paid (when the customer paid), `qrPay: 'matching'`, and its KOT goes to
  the kitchen at once (its number as it prints). The bar: "**KOT sent for Order #1032** · payment will be matched when
  the internet is back" (online: just the first part). It is treated as paid: tapping it opens its receipt (its details
  page to come), Receipt and KOT work as for any paid order, and the receipt reads "PAID · QR ₹1,260" until the payment
  is matched. The kitchen printer down: the row shows **KOT !**, the badge keeps counting it, and the bar says
  "Kitchen printer offline · KOT 162 didn’t print · Order #1032" with RETRY.
- **Cancel and refund:** `qrPay: 'refund'`: Closed, **Refunded** at once (red, as any refund; owner, 13 Nov 2026: not
  "Refund pending": the customer is given the refund slip and doesn't wait), its table free. **Receipt** prints the
  refund slip, "REFUND · NOT A TAX INVOICE" with a boxed "REFUNDED ₹1,260" (Printing the bill, below); KOT, Notify and
  Buzz as for any closed order. The bar: "**Order #1032 cancelled** · refunded once we’re online". The money goes back
  when the cloud can reach the payment provider (the table below); then the row reads "Refunded - UPI" and the slip
  "REFUNDED · UPI ₹1,260".
- **The first answer wins (K):** the answer is the Counter's (`RestroCounter.qrChoice(uid, 'paid' | 'refund')`). On a
  tablet whose pop-up is open when another tablet answers, the pop-up goes and the bar says "**Already confirmed by
  ‹name›** · 7:28 pm" ("Already cancelled by …"); an answer sent after another is refused the same way. Two answers made
  at the same moment on two tablets: when their versions merge, the earlier answer stays, with what it set
  (SYNC.md, Merging).
- **The Counter (CT1):** picking Dine-in and a table that has a Pending QR order (Choose table; a table tapped on the
  Floor or on the home screen's Floor widget) shows the same pop-up first, over the Counter, the table shown picked
  behind it: "**Table 3 has a pending QR order**" · "Order #1032 · QR · ₹1,260.00 · confirm or cancel it first". The
  table is taken once a choice is made (Customer paid or Cancel and refund; the message goes in the Counter's bar);
  **Not now**, ✕ and Back put back the table there was. A Pending order never opens on the Counter, is never merged into
  another table's order and can't be deleted; its table counts as in use (Floor); a waiting or cancelled one's doesn't.
- **The sound:** while any order is Pending, a sound (`RestroSound.play('alert')`) at once and every minute until
  someone answers, on every tablet (not the kitchen screen); a new Pending order sounds at once.
- **Protection:** a Pending order can't be deleted: in delete mode it is dimmed with its **"Pending"** chip, and tapping
  it says "Pending orders can’t be deleted". End Day is never blocked by it (End Day comes later).
- **When the internet is back (the cloud, Phase 2):** the cloud settles each one and the change reaches the tablets
  through sync:

  | Answered | The money | The cloud | The tablets |
  | --- | --- | --- | --- |
  | Customer paid (`'matching'`) | arrived | matches it: takes off `qrPay`, sets `method`, `paidAt`, `payRef` | "Paid - UPI" (and the rest) |
  | not yet (`'pending'`) | arrived | takes off `qrPay`, sets `method`, `paidAt`, `payRef` | the main system prints its KOT by itself, as for any QR order paid as usual; the pop-up, the badge and Confirm ! clear (an open pop-up: "Payment received for Order #1032 · its KOT goes to the kitchen") |
  | Cancel and refund (`'refund'`) | arrived | refunds it: sets `paidAt`, `method`, `refundedAt`, `refundMethod`, takes off `qrPay` | "Refunded - UPI" |
  | not yet, or Cancel and refund | never | deletes the order (a tombstone) | it disappears, with its badge count |
  | Customer paid (`'matching'`) | never | marks it failed: `qrPay: 'failed'`, `qrFailedAt`, takes off `paidAt` | **Payment failed**, in Due, red **Bill !**, the badge and the sound (below) |

  A payment made twice is refunded by itself. There is no refund timer.
- **A QR order paid with its KOT not gone yet** (the payment arrived after all, or the order came in paid as usual):
  the main system (or a tablet on its own) sends its KOT by itself, once (`RestroCounter.sendKitchen`), on its day.
- **Not built yet:** the Floor app's side (designed later), the Payments app, Analytics › Activity, the PIN.

### Payment failed: a QR payment staff confirmed that never reached us (owner, 13 Nov 2026)

The pack says only "confirmed but no money → the owner is told"; the owner set how (13 Nov 2026). Rare: what staff saw
wasn't a real, finished payment for this order (a fake payment app or an edited screenshot, an old "Successful"
screen, or a payment still processing that then failed and went back to the customer). The food has gone out; the
money is due again. There is no design: it is built from the Pending pieces.

- **The row, in all 8 layouts:** the order status as its kitchen has it ("Open · In kitchen · N min", "Ready"); the
  payment status **"Payment failed"** in red (as Part paid and Refunded: Light `#D92D20`, Midnight `#FF9C9C`) and the
  amount; where Bill is, a red **Bill !** styled as KOT ! (Light `#FDECEC` with `#B42318`; Midnight `#4A1414` with
  `#FFB0B0`; the printer icon); KOT, Notify and Buzz as for any order. Split's list: a red line with the alert icon,
  **"Payment failed · tap Bill !"**. It is Bill, not Receipt: the order is unpaid again.
- **Counts:** in **Due**, not in Total, as Pending (above). It can't be deleted: in delete mode its chip reads
  **"Payment failed"** ("Payment failed orders can’t be deleted").
- **Bill !** opens the pop-up **"Payment failed for this order"**: the Customer paid? frame (700 wide, 122 under the
  status bar, the same type sizes), in red: the 52 tile `#FDECEC` with a "!" (26, 800, `#B42318`); the title (26,
  800); "Order #1032 · Table 3 · QR · ₹1,260.00" (17, `#57534E`); the ✕; then the words (16.5, 600, `#B42318`, the
  bold parts 800): "**₹1,260.00** was confirmed as paid by **‹name›** at **7:27 PM**, but the payment never reached us.
  Please ask the customer to pay again." (`qrChoice.by`, `qrChoice.at`; without a name: "was confirmed as paid at
  7:27 PM"); the buttons: **Not now** (250, white) and **Print bill** (blue `#1E4FB8`, 800). Midnight: `#141E33`, the
  tile `#4A1414` with `#FFB0B0`, the words `#FFB0B0`, Print bill `#2F6FDE`, the rest as Customer paid?'s Midnight.
  - **Not now**, ✕ and Back close it; a tap outside does nothing; it stays Payment failed, with Bill ! and the badge.
  - **Print bill** prints the bill (`printer.printBill`, `kind` `"bill"`, a tax invoice with its number, as any bill
    not paid yet).
  - Whichever is tapped (Not now, ✕, Back or Print bill) is an answer: someone has seen it
    (`RestroCounter.qrFailSeen(uid, 'later' | 'bill')`: the first answer's `qrFailSeen`; Track history `qr-fail-seen` or
    `qr-fail-bill`).
- **The sound:** `RestroSound.play('alert')` at once when an order turns Payment failed, and every minute until someone
  answers its pop-up on any tablet (Not now, ✕, Back or Print bill: owner, 13 Nov 2026, so the restaurant isn't
  disturbed once someone has seen it), on every tablet but the kitchen screen. **Bill !** and the **badge** stay until
  it is paid. (A Pending QR order's sound is unchanged: it goes on until Customer paid? is answered; Not now doesn't
  stop it.)
- **The badge:** Orders' badge counts it until it is paid.
- **Paying it:** tapping the order (Classic, Cards; Split's Open) opens it on the Counter, as any order still to pay;
  paid there (or on the Pay screen, to come), it is paid as any order and shows how it was paid: "Paid - UPI", "Paid -
  Card", "Paid - Cash" (the Counter takes cash only until the Pay screen comes). `qrPay` goes; `qr`, `qrPayAt`,
  `qrChoice`, `qrFailedAt` and `qrFailSeen` stay; its KOT doesn't go again; Bill ! and the badge go. Saved there
  without paying, it stays Payment failed. The customer paying again through the table QR comes with the customer
  pages.

### Settings (Update Pack 5, I2 and I3) and the Availability label

The pack's only two new settings (everything else has fixed defaults); there are no screens for them in the pack, so
they are built as the other Settings cards.

- **Settings › Printers › a kitchen printer › Use as backup printer** (I2; its words and place from Update Pack 6,
  ST1: the printer pop-up, below): "For the restaurant. Only printers that print KOTs can be the backup. Event printers
  back up each other by themselves." One printer at most: turning it on (and Save) turns it off on any other; a Bills
  and receipts only printer never is one (the switch greyed). Kitchen printers says "· Backup printer" after its job.
  Kept in `restro.printers.v1` as `backup: true` (shared by every tablet) and sent with every slip in `printers`
  (above).
  **What the app does with it:** a kitchen printer is down only after **30 s** without printing (a grace); its dishes
  then print on the backup printer, with the backup's own, and nothing says they moved; with no backup, or the backup
  down too, on the first kitchen printer that works. A KOT not confirmed as printed reprints on the backup with the
  REPRINT box. Kitchen printers only: a bill or receipt printer never takes KOTs.
- **Settings › Business details › Last order time** (I3): a card under Business hours (after Break hours, below),
  "For QR ordering, Swiggy, Zomato, other delivery apps and your own online ordering. Orders your staff take work as
  usual until closing.", with five tiles: **At closing · 15 min before · 30 min before** (the default: the designs'
  "last orders 10:30 PM" for an 11:00 PM close) **· 45 min before · 1 hour before**, and under them today's: "Today:
  last orders 10:30 pm · closes 11:00 pm" ("Closed today."). Kept in `restro.hours.v1` as `lastOrder` (minutes before
  closing; shared by every tablet); `RestroPrefs.lastOrderOn(day)` gives a business day's time in milliseconds (`null`
  when closed). The cloud (Phase 2) stops QR ordering, Swiggy, Zomato, any other delivery app and the restaurant's own
  online ordering at it, until opening: from then to closing customers see the menu, and checkout says "QR ordering is
  paused. Please reach out to staff."; a customer who reached the payment page before it can finish paying.
  Staff-taken orders (dine-in, takeaway, walk-in, phone) work until closing. QR Studio shows it (QR Studio, below).
- **Settings › Business details › Break hours** (owner, 14 Nov 2026; optional): a card under Business hours, "Optional.
  A break in the day when you're closed, for example 3:30 pm to 7:00 pm. QR ordering, Swiggy, Zomato, other delivery
  apps and your own online ordering stop for it, and scheduled orders can't be ready during it." A row a day as Business
  hours: the day ("Break", "No break" or "Closed"), a switch, then from and to. Off on every day until turned on;
  turning it on gives 3:30 pm to 7:00 pm when the day has room for it (the designs' break), otherwise an hour in the
  middle of its hours. Its times are in 15s, inside that day's hours with time open before and after the break; while
  a day has a break, its opening and closing can only be set around it. Kept in `restro.hours.v1` on each day as
  `break: { from, to }` (minutes after midnight; a time at or before the opening is the next morning's) or `break:
  null`; `Prefs` drops a break that doesn't fit its day. `RestroPrefs.breakOn(day)` gives a business day's break in
  milliseconds (`null`: none); `RestroPrefs.openAt(ms)` is `false` in a break. A break doesn't move the business day.
  **During a break** the restaurant is closed: the cloud stops QR ordering and the delivery and online channels as
  after the last order time, and turns them back on at the break's end; customers see "QR ordering is paused. Please
  reach out to staff." at checkout. The Counter's Schedule can't set a ready time inside a break (greyed on the wheels,
  as closed hours). Orders staff take are not stopped.
- **Settings › Business details › Last order before break** (owner, 14 Nov 2026): shown only while a day has a break,
  under Last order time: "For QR ordering, Swiggy, Zomato, other delivery apps and your own online ordering. Orders
  your staff take aren't affected.", tiles **At the break · 15 min before · 30 min before** (the default) **· 45 min
  before · 1 hour before**, and today's: "Today: last orders 3:00 pm · break 3:30 pm – 7:00 pm" ("No break today.").
  Kept in `restro.hours.v1` as `lastOrderBreak` (minutes before a break; one value for every day);
  `RestroPrefs.lastOrderBreakOn(day)` gives a business day's time (`null` without a break). The cloud stops the same
  channels at it, until the break ends.
- **The home screen:** the app that was "Menu" reads **"Availability"** (K: renamed; its icon unchanged). The
  Availability app itself (store hours, what each channel sells, pausing a channel) comes later.

### Home-screen badges (J)

- **The look (OR0):** an amber circle `#D97706`, 40 across in the home's units (44 on the 1920 screen), with its
  number in white bold (18 home units: 20), its middle 8.5 in from the icon's top-right corner, and a 6 gap round it cut
  through the icon and its shadow, so the home background shows (any theme, any wallpaper or Mirror picture). The same
  in the dock and on the pages, wherever the app is put (`launcher.css`, `home-widgets.js`).
- **Orders' badge** counts each order showing **KOT !** (on the day's list), each **Pending QR payment** (Confirm !,
  whatever its day kept) and each **Payment failed** (Bill !, until it is paid): `RestroOrders.attention()`. Each
  clears by itself once fixed (reprinted, answered, settled by the cloud, paid); there is no "fixed" notice and no SMS
  or WhatsApp. "99+" past 99.
- **QR Studio's badge** counts each table renamed since its card was printed, each quiet QR and QR ordering paused by
  itself: `RestroQrStudio.attention()` (QR Studio, below). Each clears by itself once fixed.
- **Other apps:** Availability's badge comes with Availability; the others have none until the owner defines them.
- **The home's Orders widget:** a Pending order is listed as open, its chip **"Pending"** (`#FFEDD5`, Due's orange `#C2410C`);
  tapping it opens Orders on the day's list with its Customer paid? pop-up.

## QR Studio (Update Pack 5): `printer.printQr`, `qr.send`, `restro:qr-path`, `restro:qr-scan`

Built 13 Nov 2026 (Update Pack 5, part 6: the Light screens QS1–QS6 and QS16–QS53, with E, G, I1, I3, I4 and J), in
`qr-studio.js` and `qr-studio.css`; changed 14 Nov 2026 by the owner's answers: who did something by name (since 17
Nov 2026 the first name only),
break hours (QS48), See devices on the sidebar card while a step is down, the bar's pill Online or Offline only, the
links on a page of our own GitHub Pages site until the domain is decided, and the Menu design pill. The QR codes are
made by `vendor/qrcode-generator.js` (Kazuhiko Arase, MIT, unchanged), error correction H, so the table's number in
the middle still scans. Every method here is optional, as noted.

**Light and Midnight** (Update Pack 7, L1, 17 Nov 2026): QR Studio follows the apps' theme as the Counter and Orders do
(Home on Aurora Dark gives Midnight): `qr-studio-midnight.css`, written from `qr-studio.css` by `tools/qr_midnight.py`
with the colours of the pack's Midnight screens (`01_QR-Studio_Midnight`, `02_Event-QR_Midnight`). What prints stays
paper: the card previews stay white, and every QR code is on white so it scans (a table's on its white plate, an event
table's on a white plate drawn only in Midnight). The lock button and the swipe handle are as in the Counter's and
Orders' Midnight.

### What QR Studio holds

- **The QRs:** one per table of the floor plan (Table QRs, listed by area), one **Takeaway** QR and one **Menu** QR
  (the menu only, no ordering), in `restro.qr.v1` (synced, SYNC.md): `{ id, kind: 'table' | 'takeaway' | 'menu', table,
  code, path, name, createdAt, createdBy, replacedAt, replacedBy, printedAt, printedBy, sentAt, sentBy, quietOk }`.
  - `table`: a table QR's table, Floor's permanent id. Renaming or renumbering a table never breaks its printed QR.
  - `code`: 6 characters from `ABCDEFGHJKMNPQRSTUVWXYZ23456789` (no 0, O, 1, I or L, so it is easy to type).
  - `path`: `<restaurant>/<T7 | TK | MN>-<code>`; `<restaurant>` is the restaurant's name in small letters with "-"
    between words ("hotel-sri-sai"). The QR holds `https://<our website>/<path>`. The domain is still to be decided
    (J); until then our website is RESTRO's GitHub Pages site, `sandeepdonavalli-droid.github.io/restro`, whose page for
    these links shows the customer's menu and pages (below, "Our website for now").
  - `name`: the table's name as on the card printed or sent last.
  - `printedAt` / `printedBy`: Print (in colour when the printer can). `sentAt` / `sentBy`: Send, the colour PDF.
  - `createdBy`, `replacedBy`, `printedBy`, `sentBy` (and QR ordering's `by`, below): the staff's full names. QR Studio
    shows "by ‹name›" with the first name only (owner, 17 Nov 2026: everywhere a person is named, Orders, the Counter's
    Change server and the lock screen too, and since the same day the KOTs, the bills' REPRINT box and the Counter's
    history, which had initials; an avatar circle keeps them).
  - `quietOk`: the quiet warning hidden until then (ms).
- **Replace** gives the QR a new code, so the old card stops working. **Delete** removes the QR. The cloud (Phase 2)
  keeps which codes work, from these records as they sync. Delete, Send and Test scan need the cloud (greyed while
  `cloudAvailable` is false; Delete says "Needs internet"). Replace works offline: the new code starts working once the change reaches
  the cloud, and QR ordering is paused anyway while there is no internet. The cloud finds a table QR's table by its
  code, so the card of a renamed table keeps working; reprinting it prints the same QR with the new name.
- **Menu by area** (Update Pack 9, C; QM0–QM2): which menu categories guests see when they scan a table QR, area by area
  (the Floor's areas), in `restro.menuByArea.v1` (synced, SYNC.md): `{ off: { ‹area id›: [category ids] }, at, by }`;
  every category is on until switched off, and an area added or copied in Edit layout starts with all of them on. **The
  cloud (Phase 2)** leaves the categories off for the area of the table scanned out of that guest's QR menu (the table's
  area at the time of the scan), and only there: the Counter always shows the whole menu, a captain (captain mode) is
  staff and sees it whole too, the Takeaway and Menu QRs are not by area, and during an event the event's menu takes its
  place on the event's tables, from 1 hour before the start until the event ends. Sold-out dishes still follow
  Availability. The QR link's page does the same now where RESTRO runs in the same browser (customer-data.js).
- **The card** (the screens' preview, the print and the PDF): the restaurant's name; "Scan · Order · Pay" (Menu: "Scan
  to see our menu"); the QR, with a table's number on a rounded tile in the middle; the title ("Table 7", "Takeaway",
  "Menu"); two lines; a table card's "Need a waiter or the bill? Tap the bell on the menu"; then "QR not scanning? Type
  this link" and the link. Colours (the PDF): Table `#9A6B1F`, Takeaway `#2E7D4F`, Menu `#8E1E3C`.
- **Event QRs** (Update Pack 6, D–E; the screens EV1, EV2 and EV7): the 4th pill, before Menu design, with the
  Event order type's calendar and star and the count of events live now and coming up. Kept in `restro.events.v1`
  (synced, SYNC.md): `{ id, name, start, end, daily, qrs, mode, code, path, tablesFrom, tables, menu, soldOut, endedAt,
  endedBy, hadOrders, createdAt, createdBy, replacedAt, replacedBy, printedAt, printedBy, sentAt, sentBy }`.
  - `start`, `end` (ms): it works only between them, even outside business hours, and stops by itself. `daily: true`
    ("Open only these hours each day"): open from the start's time to the end's time on each day.
  - `qrs: 'whole'`: one QR for the whole event, `code` and `path` `<restaurant>/EV-<code>`; `mode` what customers can
    do with it: `'both'` (Dine-in + Takeaway), `'takeaway'` (Takeaway only) or `'menu'` (Menu only). `replacedAt`,
    `replacedBy`: its QR replaced (a new `code` and `path`).
  - `qrs: 'tables'`: one QR per event table, `tables: [{ id, name, floor, own, code, path, replacedAt, replacedBy,
    printedAt, printedBy, sentAt, sentBy }]`, `path` `<restaurant>/E3-<code>` (the table's name: `E51-`, `EW3-`);
    `tablesFrom: 'event'` (Temporary numbers, for events outside the restaurant) or `'floor'` (From Floor, the
    restaurant's tables: `floor` is the Floor table's id). A Floor table with its own Table QR keeps it (`own: true`, no
    `code`); the others get a new event QR each (Update Pack 9, D2). Each table keeps when its own card was last printed
    or sent (Print all and Send all set them on every table) and when its QR was replaced.
  - `menu: { items, own }` (New event, steps 2 and 3): `items: [{ id, price, printers }]`, the dishes from the menu in
    the menu's order (`id` the dish's; `price` in rupees only when changed for the event; `printers` only when picked
    for the event: the kitchen printers' ids, `RESTRODevice.printer.list()`; without it the dish's KOT prints where
    KOTs print now, every kitchen printer), and `own: [{ id, cat, name, price, gst, veg, printers }]`, the event-only
    dishes. A whole category is kept as its dishes (dishes added to the category later don't join).
  - `soldOut: { ‹dish id›: { at, by } }` (Update Pack 7, K1): the event's dishes turned off with **Availability**, a dish
    from the menu by its `id`, an event-only dish by its own; a dish turned back on leaves it. Only this event: the
    regular menu's sold-out dishes (`restro.menu.availability.v1`, the Availability app) are a separate list. The
    customer pages (with the cloud) show these dishes greyed with "Sold out" where + / Add is, on every QR of the event
    (a Menu only QR shows the "Sold out" tag), and they can't be added.
  - `endedAt`, `endedBy`: End now. `hadOrders`: set once it has an order (never cleared), so Delete stays off after its
    orders leave this device.
  - Two tabs at the top of the event list, above New event (owner, 16 Nov 2026; at the top of the list since Update
    Pack 7, as the header's buttons need its whole width), as the area chips, with their counts: **Events** lists **New
    event** and the events under **LIVE NOW** and **UPCOMING** (an event between its days stays live: "Opens 6:00 PM");
    **History** lists every event that has ended, newest first, under one label a month ("NOVEMBER 2026"). An event
    moves to History by itself when it ends or is ended. The Event QRs pill opens on Events; each tab keeps its pick.
    Before the first event the page is EV1 as drawn, without the tabs; with none live or coming up, Events shows New
    event, "No live or upcoming events" and EV1's three cards; History with none: "No past events yet".
  - Picked: one QR for the whole event shows its card and **This event** (status, dates and times, QRs, order type,
    menu, where KOTs go, orders so far and their takings as Orders' Total counts them, created) and **When it ends**;
    one QR per event table shows its tables' QRs with their numbers. **Edit** opens the steps still to be built (it says
    "Coming soon" until then).
  - **New event**, step 1 (Pack 6 E, the screens EV3–EV3d): "Step 1 of 3 · details and tables. Then the menu and the
    printers." (one QR for the whole event: "details and QR"; Menu only: "Step 1 of 2 · details and QR. Then the
    menu.", without the Printers step), the steps 1 Details · 2 Menu · 3 Printers, then:
    - **Event name** (up to 60 letters); **Starts** and **Ends**, each a date and a time. A date opens a month's
      calendar (days before today, or before the start for the end, greyed); a time opens three wheels, hour · minutes
      in 5s · AM / PM, as the Counter's Schedule picker, in teal. A new start keeps the event's length. It starts at the
      next whole hour and runs 4 hours until changed.
    - Once it runs over more than a day: **Open only these hours each day** (on), the days ("Fri 13, Sat 14, Sun 15 Nov ·
      closed in between"; more than 4: "Fri 13 – Tue 24 Nov · 12 days") and its two times, which are the start's and
      the end's (`daily`). Off: "Open the whole time, Fri 6:00 PM to Sun 11:00 PM".
    - **QRs**: One QR per event table, then **Event tables** (Update Pack 9, D1, below: From Floor or Temporary
      numbers, both empty to start), or One QR for the whole event (what customers can do: Dine-in + Takeaway, Takeaway
      only or Menu only; then "Customers give name and phone", or for Menu only "No orders, no printers").
    - **Card preview**: the card as it will print, with the code its QR will get: with no tables yet "CARD PREVIEW ·
      NEW EVENT QR" (a sample, "Event table 3"); From Floor, the first table getting a new event QR ("CARD PREVIEW ·
      TABLE 51 (NEW EVENT QR)"), or with every table keeping its own QR, the first one's card ("TABLE 9 (OWN QR)");
      Temporary numbers, its third table ("CARD PREVIEW · TABLE W3", or its first while it has fewer); or the whole
      event's.
    - Next is greyed without a name or a table, and while it ends before it starts or has already ended ("It ends
      before it starts"). **Next: choose the menu** opens step 2. **Cancel**, Back, another pill or closing QR Studio
      leave the form (Back first closes an open calendar or wheels); nothing is kept until the event is created.
  - **New event**, step 2, the menu (Pack 6 F, the screens EV4–EV6): "‹event› · menu", Back (to step 1, everything
    kept) and **Next: printers** (step 3; Menu only: **Create event**, "Step 2 of 2", as step 3's), greyed with no dish
    picked. "Step 2 of 3 · every category from your menu. Tick a whole category or single dishes; add event-only
    dishes inside a category."
    - Left: **YOUR MENU · N CATEGORIES**, every category of the menu (`RestroMenu`, as the Menu app has it) with how
      many of its dishes are on the event ("0 of 17", "6 of 17 + 1" with event-only dishes, "All 17"; teal once any).
    - Middle, the category on show: **‹category› · whole category** ticks all its dishes ("New dishes added to
      ‹category› later don't join by themselves": the event keeps the dishes, not the category), then each dish: tick,
      its photo (none yet: "Add photo"), veg mark, name, "Menu price ₹260 · GST 5%" (and "· event price ₹280" once
      changed), where its KOT prints and its price for the event. A dish sold out in Availability
      (`restro.menu.availability.v1`) says "Sold out today" and "Sold out in Availability · still on this event while
      ticked": it can be ticked (stock kept aside for the event) and stays sold out for regular orders. Unticked
      dishes are dimmed. Last: **Add event-only dish to ‹category›**.
    - A tap on a dish (EV6): "‹dish› · for this event · Changes apply to ‹event› only. Your regular menu stays the
      same.": its photo (none yet: "Add photo") with Add photo for this event (Scan to add · Device camera · Device
      gallery), **Event price** ("Menu price ₹230"), GST "5% · from your menu", **KOT goes to** · usually ‹where› ·
      pick one or more (the kitchen printers, all ticked at first), Cancel · **Save for this event** (greyed without a
      price, or with no printer ticked while there are kitchen printers). Saving ticks the dish; the same price and
      every printer is no change. The regular menu, its prices and its dishes' printers never change here.
    - **Add event-only dish to ‹category›** (EV5): "Only for ‹event› · ends with the event": Dish name, Price (₹,
      digits and a point), GST (a percent, typed: 0–100, the menu's to start; owner, 16 Nov 2026), Veg or non-veg, KOT
      goes to (pick one or more; the only kitchen printer is ticked at first), Photos, Cancel · **Add dish** (greyed
      until a name, a price and a printer and a GST, while there are kitchen printers). It shows after the category's
      dishes with an Event-only tag; a tap opens it again with **Take it off** · Save dish. Event-only dishes never
      show in Availability or Inventory.
    - Right: **Event-only dishes · N** (each with its category, veg, GST, printers and price; a tap opens it), **Sold out
      today** (a note) and what the menu comes to: "29 dishes on this menu · 27 from your menu (7 of 14 categories) · 2
      event-only · 1 price and 1 printer changed".
    - Dishes have no photos or printers of their own yet (the Menu app): each shows "Add photo" where its photo goes
      (owner, 16 Nov 2026: never another picture in its place), and its KOT prints where KOTs print now, every kitchen
      printer ("All kitchen printers"; with one, its name; with none, "No kitchen printer yet", and a dish can be
      added without a printer). The kitchen printers are those `RESTRODevice.printer.list()` gives whose job (Settings
      › Printers, `restro.printers.v1`) is KOTs or both. Adding a photo waits for the photo checks in the cloud
      (Update Pack 5's photo upload rules), so the photo buttons say "Coming soon".
    - The draft, kept on the form only: `menu: { picked: Set(dish id), changes: Map(dish id → { price?, printers? }),
      own: [{ id, cat, name, price, gst, veg, printers }] }`, prices in rupees as the menu; it becomes the event's
      `menu` when the event is created.
  - **New event**, step 3, the printers (Pack 6 G, the screen EV8): "‹event› · printers", Back (to step 2, everything
    kept; the device Back too) and **Create event**. "Step 3 of 3 · select dishes, tick the printers they go to, then
    Apply. Repeat for the next group." Built for groups, for this event only:
    - Left: **ON THIS EVENT**, the categories with dishes on the event, in the menu's order, each with how many of its
      dishes are selected (a blue "3 ✓").
    - Middle, the category on show: **Select all ‹category›** ("Or tick single dishes. Ticks in other categories
      stay."), then its dishes (from the menu, then event-only): a blue tick (a tap anywhere on the row; Enter or Space),
      "Add photo", veg mark, name (Sold out today, Event-only), "‹category› · ₹‹event price›" and where its KOT goes
      now (the printers picked for the event in teal; else where KOTs print now: "All kitchen printers"; an
      event-only dish shows its own printers, never teal). A selected row is tinted blue.
    - Right: **Send the N selected dishes to** · "Tick one or more printers.": each kitchen printer with a blue tick and
      "12 dishes print here now"; **Apply to N dishes** (greyed until a dish and a printer are ticked; with none:
      "No kitchen printers yet. Settings › Printers lists them once the Android app finds them." and the event
      can still be created) · "Only for this event. Dishes you didn't select keep their printer." Apply sets the
      selected dishes' printers ("3 dishes now go to Tandoor"; every kitchen printer is the same as no change) and
      clears the ticks for the next group. Then the **Tip** card.
    - **Create event** (greyed while step 1's checks fail, as when its end has passed): the event is kept in
      `restro.events.v1` (synced) with its QRs as the card preview showed them (one per event table, or one for the
      whole event with its mode) and its menu (above), `createdAt` and `createdBy`; then Event QRs shows it picked,
      with "‹event› created". Nothing is kept before this: the bookings chosen to be cancelled while picking tables on
      the Floor (EVT2b) are cancelled now, their guests getting the `cancelled` message.
  - Buttons: Test scan · See devices · Reprint · Send · Replace QR · Availability · Edit · End now · Delete for one QR
    for the whole event; Test scan · See devices · Print all · Send all · Availability · Edit · End now · Delete for one
    per event table. End now is greyed before the event starts and after it ends; Delete is greyed once it has had an
    order, so takings never disappear; Availability is greyed before the event starts. Once the event has ended (History)
    every button is greyed. Greyed buttons are never hidden. Test scan, Send, End now and Delete need the cloud ("Needs
    internet"), as Delete QR.
  - **Availability** (Update Pack 7, K1, the screen EV12): while the event is live, it shows in place of the event's
    card and This event (or its tables), pressed until tapped again (or another event, the other tab or another page is
    picked): "‹event› · dish availability" · "Turn a dish off when it runs out. Only this event changes; your regular
    menu and Availability stay as they are.", with "2 sold out" (red) while any is; then every dish on the event's menu,
    category by category in the menu's order (the menu's dishes, then the event-only ones), each with its photo ("Add
    photo" while dishes have none), its name, its category ("Event-only · Starters" for an event-only dish), and
    **Available** (green) with its switch on, or **Sold out** (red, by its name too, the row tinted red) with it off.
    A tap on the switch keeps it at once in `soldOut` (synced; works offline, as it is only this event's record). Under
    the list: "Customers see “Sold out” on that dish and can’t add it. Turn it back on any time. 12 dishes on this
    event." (Menu only: "Customers see “Sold out” on that dish. …"). The list scrolls when it is longer than the page.
  - **Replace QR** (owner, 16 Nov 2026) works as the Takeaway QR's: it asks first ("You'll get a new QR. The ‹event› QR
    printed now will stop working. Links you posted online stop working too."), then gives the QR a new code (the old
    one stops working; the cloud keeps which codes work) and says "‹event› has a new QR · the old one no longer works"
    with Print now. Its card is then not printed or sent until printed or sent again.
  - **An event table's card** (owner, 16 Nov 2026), until the event ends: a tap opens "Event table 3" with its history
    ("Created 8 Nov by ‹name› · last printed today by ‹name›"), its card as it prints, and **Reprint · Send · Replace QR
    · Delete**, as a table QR's panel, with the same note. Reprint and Send print or send that table's card only;
    Replace QR gives that table a new code (`E3-<new code>`), the others keep theirs; Delete asks first ("The printed QR
    and link on Event table 3 stop working. Customers at that table can't order by QR.") and takes the table off the
    event (needs the internet; greyed for the event's only table: "Only table left"). Send, Replace QR's question and
    Delete's question go back to the table when closed without doing it; once done, all close and the toast says so
    ("Event table 3 QR printed", "Event table 3 has a new QR · the old one no longer works" with Print now).
  - Event QRs and the restaurant's QRs never pause each other (H1), so the restaurant's banners aren't shown there; an
    event paused by itself shows its own (EV9: An event's own path, below).
- **What needs looking at** (the home badge, J: `RestroQrStudio.attention()`). Each clears by itself once fixed.
  - Each table renamed in Floor since its card was printed or sent: "Now Table 11 · reprint the card". QR Studio
    compares the names. Floor notes the change on the table as `renamed: { at, by }` for "Renamed today by ‹name›".
  - Each quiet QR: no scan in 3 open business days, for a QR the cloud says usually gets scans (`usual`, below).
    "Card is fine · hide for 7 days" sets `quietOk`.
  - QR ordering paused by itself (not while the restaurant is closed).
  - Each event paused by itself (Update Pack 6, H3: below).

### Event tables (Update Pack 9, D; EVT1–EVT5)

New event's **Event tables** (one QR per event table) has two choices, both empty to start:

- **From Floor** (the first, picked to begin with; EVT1): "No tables picked yet. Pick tables from any area, or select
  a whole area." and **Pick tables on the Floor** (blue), with "Tables that already have a QR keep it: from 1 hour
  before the event it shows the event menu, afterwards the regular menu." under it.
  - **The Floor picker** (EVT2; `RestroFloor.pickEventTables(opts)`, floor.js): "‹ New event", the title "Event
    tables", the Floor's area tabs (a blue dot on the areas holding picks), the area's tables (a tap picks or unpicks;
    picked: the blue ring and tick, as Move / Merge). Bottom left, what is picked ("Table 9, 10, 11, 13 AC hall + all
    6 tables Terrace · ‹event›"); bottom right **Select whole area** (white with a blue outline: every table in the area
    on show, a tap again unpicks them) and **Save N tables** (solid blue, greyed with none). Nothing is applied until
    Save; ‹ New event (or the system's Back) leaves the picks as they were.
  - **Bookings in the event's time** (EVT2b): a table with an upcoming booking from 1 hour before a session until 1
    hour after it ends shows an orange "1 booking" tag. Picking it asks first ("Table 9 has a booking during the
    event", the bookings, "The event runs ‹when›, so Table 9 can't take bookings from ‹time› to ‹time›."): **Don't use
    this table** · **Cancel the booking** (light red; cancelled when the event is created, the guest getting the
    `cancelled` message) · **Move the booking** (Pick a table for it, then back to the picker with the table picked).
    Select whole area asks about each booked table in turn.
  - **After Save** (EVT3): the picked tables by area ("AC hall · Table 9, 10, 11, 13 · 2 keep their QR · 2 new event
    QRs"; 4 or more in a row "51 – 56"; "(whole area)"), the summary ("10 tables · 4 use their own QR, 6 get event
    QRs") and **Edit tables** (the picker again, with these picks), then "From 5:00 PM each day (1 hour before the 6:00
    PM start) these QRs show the event menu. Event QRs stop working when the event ends."
  - A dedicated event area is added in Edit layout first (Add area and its tables), then picked with Select whole
    area.
- **Temporary numbers** (EVT4), "For events outside the restaurant only": the names card, Prefix (optional, up to 6),
  Start from and How many (1–99), "Tables will be W1 – W30". These tables are not on the Floor.
- **QRs** (D2). A Floor table with its own Table QR keeps it: from 1 hour before each session until it ends, that QR
  shows the event's menu (not Menu by area) and the table's Event order (guests seated before then carry on with their
  regular order, D3: the QR shows them the regular menu and their bill until it is paid); between sessions and after
  the event, the regular menu again, with nothing reprinted. A Floor table without a QR, and every temporary number, gets a new event
  QR card ("Table 51"; temporary numbers "Event table 3", or "Table W3" with a prefix), made new for every event. Before the event its page says "This event opens today
  at 6:00 PM" ("tomorrow", "on Fri, 13 Nov"; between a day's sessions "opens again"); after it ends, "This event has
  ended", with no new orders but the menu page's bill bar ("Table 11 · ₹462 due · Pay bill ›", Pack 7 I3) while its
  bill has something due. A table's own QR scanned after the
  event shows the regular menu and starts a regular order. The QR link's page does this now where RESTRO runs in the
  same browser (customer-data.js); **the cloud (Phase 2)** does the same from `restro.events.v1`.
- **The event's page** in Event QRs lists its tables' event QRs, and for the others "Table 9, 10 keep their own QR: from
  1 hour before the event it shows the event menu"; Print all, Send all and Test scan are greyed while it has no event
  QR.
- A table deleted in Floor › Edit layout leaves the events that haven't ended (asked first, above).
- `events.js` (`RestroEvents`): `list()`, `sessions(e)` (`[{ from, to }]`, one a day with "Open only these hours each
  day", cut short by End now), `windows(e)` (from 1 hour before each session until it ends), `floorTables(e)` (the
  Floor tables' ids), `liveOn(table, now)` (the event whose window is on that table now) and `blocksBooking(table, at)`.

### Menu design: the 7 templates (Update Pack 7, B; QS7, QS8)

Built 18 Nov 2026 in `qr-studio.js` (the page) and `customer-menu.js` / `customer-menu.css` (the customers' menu).

- **The choice**, in `restro.menuDesign.v1` (synced, SYNC.md: a setting): `{ template, accent, logo, at, by }`.
  - `template`: `'night' | 'fresh-grid' | 'cafe' | 'editorial'` (with dish photos) or `'chalkboard' | 'classic-list' |
    'minimal'` (without), or `null` until the restaurant picks one. There is no default (B3).
  - `accent`: `'#RRGGBB'` for the buttons, tabs and cart bar, or `null` for the template's own (the first of the 7
    swatches; the others are `#1F5E3A`, `#B45309`, `#DC2626`, `#1E4FB8`, `#7C3AED`, `#1C1917`). Words on it are white
    on a dark accent, dark on a light one.
  - `logo`: `{ id, url, sq }`, the restaurant's logo, square (Update Pack 14), picked from the Gallery; `null` until
    there is one. It shows in the Gallery and QR Studio (Make it yours), and on bills only if the restaurant chooses
    (not built yet).
  - `cover`: `{ id, url }`, the cover photo across the top of the Table, Takeaway and Menu QR pages, behind the name
    (B2; Update Pack 14); `null` until there is one (the top is then a plain dark band). A design saved before Pack 14
    has no `cover` key: its `logo` is shown there. Only an `https://` address is used.
  - `at`, `by`: when and by whom it last changed (the staff's full name).
- **QS7, all 7:** With dish photos (4) and Without dish photos (3), each a phone showing the restaurant's own menu in
  that template, as a customer at a table sees it (one dish in the cart), with its name, "Best with photos · ‹N›
  missing" (the dishes without a photo) or "No dish photos needed", and Use this template; the one in use has a green
  edge and "In use". Tapping a phone opens it full size.
- **QS8, one full size:** ‹ All templates, its name, Send me a preview, Use this template (or In use); the Table QR /
  Takeaway QR / Menu QR switch (the Takeaway QR has no Help bell; the Menu QR is view only: no buttons, cart or bell,
  C6); the phone (it scrolls, and its category bar works); ‹ › step through all 7 round ("‹ Fresh grid · 3 of 7 ·
  Editorial ›"). Make it yours: the Logo (square), the Cover photo (wide) and Dish photos (Change, Manage; a place with
  no photo shows the dashed Add photo slot, Update Pack 14), Accent colour (applies at once), and Same in every
  template.
- **Not yet:** tapping a dish on the preview for its photo (QS15) and Send me a preview say "Coming soon" (the preview
  is sent by the cloud).
- **B3:** while there is no template, making a QR (a table's, all tables', the Takeaway or Menu QR, a new event) says
  "Pick a menu design first" with Pick a template, which opens Menu design; nothing is made.
- **The customers' menu** (`RestroCustomerMenu.page(options)`, the same page the QR link shows customers): the
  restaurant's photo and name on top with the pill (Table 7, Takeaway, Menu); the category bar sticks and marks the
  category on show, search at its end; the dishes as in the menu, with the dish's photo in the 4 photo templates (its
  place kept, with a plain plate, while a dish has none); a sold-out dish (the Availability app's Restaurant menu
  switch, `restro.menu.availability.v1`) stays greyed, with "Sold out" for its button (C4); the Menu button, the Help
  bell (Table QR and event-table QR only: H1) and the cart bar ("1 item · ₹260 · View cart ›"). The page is the same
  whatever the tablet's theme (B1): in Midnight only QR Studio around it turns dark. Fonts (SIL Open Font License, in
  `assets/fonts` with their licences): DM Sans in all 7, Playfair Display (Night), Cormorant Garamond (Editorial),
  Yatra One (Chalkboard); the ₹ sign is Inter's in every template, as drawn.
- **The restaurant's name** (the owner, 18 Nov 2026): always in capitals, as Business details keeps it (the designs
  draw it in small letters), and never cut with "…": `RestroCustomerMenu.fit(page)`, once the page is on screen (QR
  Studio does it for its phones; pages on screen are fitted again when the fonts arrive), sets it at the template's
  size when it fits beside the pill; otherwise smaller on one line, down to 60% of that size; a longer name on two
  lines, as large as they fit (up to the template's size); longer still, three lines at 60% or less, down to 40% (12 px
  at the least). Lines break between words. The first line's middle stays where the template has it. A name in words
  of up to 48 letters (the most Business details takes) fits whole in all 7 templates, whatever the pill; only one of
  words too long even for three small lines (48 W's, say) is broken inside a word, and cut with "…" after three lines.
- **A QR's page** (below, "Our website for now") shows the restaurant's `template` with its `accent` and `logo`, the
  menu and what is sold out, live; no template yet: the neutral page, "Our menu is coming soon. Please ask staff."
  (B3). Today only in a browser where RESTRO runs; with the cloud (Phase 2), on any phone. Changing the template never
  needs a reprint: the QRs keep their links.

### QR ordering (I1, I3)

The sidebar's card, kept in `restro.qrOrdering.v1` (synced): `{ off: { until, choice, by, at } | null, late: { by, at,
until } | null }`. The cloud (Phase 2) reads it to take or refuse QR orders; while QR ordering is not on, customers
see the menu, and checkout says "QR ordering is paused. Please reach out to staff."

| State | When | `restro.qrOrdering.v1` |
| --- | --- | --- |
| On | Within business hours, until the last order time, and until the last order before a break (Settings, above) | `off: null` |
| Paused for a while | **30 min · 1 hour · 1 business day** (back on at the next day's opening time, not when a break ends) | `off: { until (ms), choice: '30m' \| '1h' \| 'day', by, at }` |
| Off until turned on | **Until turned on**: off until someone turns it on in QR Studio, on any device (no reminder, never by itself) | `off: { until: null, choice: 'hand', by, at }` |
| Closed | Outside business hours, a weekly day off, after the last order time, during a break, or after the last order before a break | nothing: from Settings › Business details |
| Staying open late | The switch turned on while closed (a break too): on until the next opening time (a break's end too), then the business hours take over again, so it stays on until that day's last orders. Paused by itself as usual | `late: { by, at, until (the next opening) }` |
| Paused by itself | No path for a QR order to reach a working kitchen printer (below). Back on once the path has worked for 10 s | nothing: each device works it out |

The sidebar's card and the banner (QS37, QS48, QS53 and the like):
- On: "On · last orders 10:30 PM"; before a break, "On · last orders before the break 3:00 PM".
- After the last order before a break: banner "QR ordering closed · last orders before the break were at 3:00 PM", card
  "Closed · last orders before the break were 3:00 PM", then the hours and "Opens today 7:00 PM." (as QS53).
- During a break (QS48): banner "QR ordering closed for a break · opens today at 7:00 PM", "Turns on by itself at
  opening time."; card "Closed for a break · opens 7:00 PM", "Business hours 11:00 AM – 3:30 PM, 7:00 PM – 11:00 PM
  · last orders 10:30 PM."
- **See devices** (owner, 14 and 15 Nov 2026): on the card, above Pause for a while, all the time QR ordering is on (or
  staying open late), so it is always in the same place, and while it is paused by itself (QS46). With every step
  working it shows them all green: "QR ordering is on · every step works", "Nothing to do."; on a handheld's mobile
  data or with a kitchen printer down, how the orders get through (QS45, QS47). Not while closed, paused or turned off
  by hand. In a web browser, with no path from the Android app, it shows the internet only and adds "The printer device
  and the kitchen printers show here in the Android app."
- **Menu design**: its pill reads "Menu design" with the chosen template's name under it, and "Pick a template" until
  one is chosen (Update Pack 7, B3: no template is ever chosen for a restaurant; "Night" in the designs is only the
  sample restaurant's). Its page is below ("Menu design: the 7 templates").
- **What the customer gets** (Update Pack 7, L2): Table QRs (before any QR, and its help): "Help bell: waiter, water,
  bill, receipt" and "pay the table’s bill on the phone"; the Menu QR: "The live menu: sold-out dishes greyed as “Sold
  out”, prices always current".

`RestroQrStudio.ordering()` returns `{ state: 'on' | 'paused' | 'hand' | 'closed' | 'late' | 'auto', reason }`
(`reason`: why it paused by itself, below).

### The path for QR orders: `restro:qr-path` or `RestroQrStudio.path(status)`

QR ordering pauses by itself while a QR order can't reach a kitchen printer. Only the app knows the path, so send it
at start-up and whenever any of it changes, as the event's `detail` or as the call's argument (an object or its JSON):

```
{ internet, wifiInternet, mobileVia, since, printers: [{ id, name, link, state, paper, backup, device }] }
```

- `internet`: QR orders can reach the restaurant (its Wi-Fi's internet or a handheld's mobile data).
- `wifiInternet`: the restaurant's Wi-Fi has internet. `false` with `mobileVia` set means a handheld's mobile data is
  carrying the QR orders.
- `mobileVia`: that device's name ("Handheld 1"), or `null`.
- `since`: when the path broke (ms), so the pause is timed from then. 0 when not known.
- `printers`: the kitchen printers (their job includes KOTs: Settings › Printers, below).
  - `link`: `'wired'` (USB to a printer device), `'bluetooth'` (paired with a printer device; Update Pack 6, C: it
    works like a wired one) or `'wifi'`.
  - `state`: `'ok'` or `'down'`. `paper`: `'ok'`, or `null` when not known.
  - `backup`: `true` for the backup printer (Settings › Printers, above).
  - `device`: a wired or Bluetooth printer's printer device, `{ name, on, lastSeen (ms) }`.
  - A name given in Settings › Printers shows instead of `name`.

**See devices** with a Bluetooth printer: Internet → Printer device ("Kitchen printer paired here") → the printer, with
"Bluetooth" on its card; down, "Check power, paper and that it’s near Handheld 2" (its device), and the Try line "check
the printer is on, has paper and is near Handheld 2." (as the event's EV10 says it).

It pauses when there is no internet, or no kitchen printer works (a wired one needs its printer device on). The
reason, checked in this order:

| `reason` | When | The banner: "QR ordering paused · …" |
| --- | --- | --- |
| `internet` | `internet` is false | no internet in the restaurant |
| `device` | the one kitchen printer is wired and its printer device is off | the printer device is off |
| `wired` | the one kitchen printer is wired and not connected | kitchen printer not connected |
| `wifi` | the one kitchen printer is on Wi-Fi and can't be reached | kitchen printer not reachable |
| `printers` | several kitchen printers and none works | no kitchen printer is working |

It turns back on by itself once the path has worked for 10 s. **See devices** shows the path, from the internet
through each printer device to each kitchen printer. The cloud (Phase 2) must pause the restaurant's QR ordering in
the same way for customers: when it can't reach the restaurant, and when the restaurant reports no kitchen printer
working.

Without the app, a device knows only its own internet. It counts the internet gone after 30 s without it (not while
it starts up, not for a blip) and takes the kitchen printers as working. Send `null` to go back to that.

**The bar's pill:** "Online" or "Offline", as in every app: this device's own internet (Connectivity, above; owner,
14 Nov 2026). The pack's "No internet" and amber "No internet · orders via Handheld 1" are not shown. A tablet whose
Wi-Fi has no internet says "Offline" while a handheld's mobile data carries the orders (QS45); QR ordering stays on,
Send and Test scan stay usable (they follow `cloudAvailable`), and See devices on the sidebar's card shows how the
orders are coming in.

### An event's own path, backup and pause (Update Pack 6, H; EV9–EV11)

Each live event that takes orders checks **only its own path**: the internet at the event (mobile data or Wi-Fi on its
printer devices) → its printer devices → the printers its dishes print on. Send it in the same status, as `events`
(one entry per such event; send it again whenever any of it changes):

```
{ internet, wifiInternet, mobileVia, since, printers: [...],
  events: [{ id, internet, since, printers: [{ id, name, link, state, paper, device: { name, on, lastSeen, internet, away } }] }] }
```

- `id`: the event's id (`restro.events.v1`). Send the events that are live and open now and take orders (not Menu only).
- `internet`: the event's QR orders can reach it (its printer devices' mobile data or Wi-Fi). `since`: when its path
  broke (ms), 0 when not known.
- `printers`: the printers the event's dishes print on: the ones picked for them in step 3 (`menu.items[].printers`,
  `menu.own[].printers`), else each dish's own printers. Fields as the restaurant's printers, plus on `device`:
  `internet` (`'mobile'`, `'wifi'` or `null`: how that device is online) and `away` (`true`: the device is at the event,
  not at the restaurant). Report a printer `down` only after its 30 s grace (H2).
- The restaurant's own `printers` are the restaurant's kitchen printers. A printer used by both (an event held in the
  restaurant printing on Main kitchen) is in both lists and keeps working for both; a printer only an event uses is never
  in the restaurant's list.

The page works out each event's state by itself (`RestroQrStudio.attention()` counts each paused event):

| `reason` | When | The banner: "‹event› paused · …" | See devices: "‹event› …" |
| --- | --- | --- | --- |
| `internet` | the event's `internet` is false | no internet at the event | can’t take QR orders · no internet at the event |
| `device` | its only printer is wired or Bluetooth and its printer device is off | event printer device is off | can’t print KOTs · its printer device is off |
| `wired` | its only printer is wired or Bluetooth and not connected | event printer not connected | can’t print KOTs · its only printer is not connected |
| `wifi` | its only printer is on Wi-Fi and can't be reached | event printer not reachable | can’t print KOTs · its only printer is not reachable |
| `printers` | two or more printers and none works | no event printer is working | can’t print KOTs · no event printer is working |

- **One failing never pauses the other (H1).** The restaurant's QR ordering keeps its own check (above); a paused event
  never pauses the restaurant's QRs, and the restaurant pausing (or closing) never pauses an event.
- **Two or more event printers (H2):** while one still works the event stays on, and the app prints a down printer's
  KOTs on the first event printer still working, along with its own (no "moved" label). See devices says "‹event› is
  on · Event printer 2 is printing", and on that printer "Printing all event KOTs" (or "Printing Event printer 1’s
  dishes too").
- **Its only printer down (H3)**, or no internet at the event: the event pauses by itself (EV9). Event QRs shows the
  banner "Live music night paused · event printer not connected", "Paused by itself at 7:24 PM · turns back on by itself.
  Event customers see “QR ordering is paused. Please reach out to staff.” Your restaurant QRs are not affected." with
  **See devices**; the event's card shows a red **Paused**; This event's Status reads "Paused · event printer not
  connected"; the home badge counts it. It turns back on by itself once its path has worked for 10 s, with no notice.
  Upcoming, ended and Menu only events, and an event between its days, never pause.
- **Event KOTs never print at the restaurant, and restaurant KOTs never print on an event's printer** (the app's job):
  the restaurant's backup printer never takes an event's KOTs, and an event's printers back up only each other.
- **See devices** (EV10, EV11): the event's own **See devices** button, right after Test scan with its other buttons
  on Event QRs (owner, 17 Nov 2026), and the paused banner's. The button can be tapped while the event takes orders
  (live, within its hours, and not Menu only); before it starts, between its days, once it ends and for Menu only it
  is greyed. "KOTs go to" is plain words. Internet ("Mobile data on Handheld 2", one line per printer device) → each
  printer device ("At the event" while `away`) → each printer. With one printer it is "Event printer" with what it
  prints (Settings › Printers: "Prints KOTs, bills and receipts"); down: "Check power, paper and that it’s near
  Handheld 2". Paused: "**Only this event is paused.** Your restaurant’s QRs keep working. **Try:** turn the printer
  on, check the paper and keep it near Handheld 2. The event turns back on by itself." Backing up: "Event printer 1’s
  dishes print on Event printer 2 along with its own until printer 1 is back. An event’s printers only back up each
  other: event KOTs never print at the restaurant, and restaurant KOTs never print at the event." In a web browser,
  with no path: the internet only and "Nothing to do. The event’s printer devices and printers show here in the RESTRO
  Android app."
- **KOTs go to** (This event): "Each dish’s own printer" while no dish has printers picked for the event; else its
  printers, "Event printer 1 + Event printer 2" (one: "Event printer · its only printer").
- **The cloud (Phase 2)** must refuse a paused event's QR orders (customers see "QR ordering is paused. Please reach out
  to staff.") while the restaurant's QRs keep working, and the other way round. Event orders reach every device
  through the cloud with the sync rules (SYNC.md); an event device without internet keeps its orders and syncs them
  when it's back, with the Pending QR payment rules on that device (H4).
- Nothing about it is kept or synced: each device works it out from the path it gets, as the restaurant's pause.
- **Not built yet:** the activity log of pauses (the event, the reason, from–to and how long), with Analytics › Activity.

### Scans: `restro:qr-scan` or `RestroQrStudio.scanned(scan)`

Dispatch every scan of the restaurant's QRs that the cloud reports, on every tablet: `{ code, at, today, usual }`.
- `code`: the QR's code. `at`: when (ms).
- `today`: the QR's scans so far this business day. Optional; without it the page counts the scans it receives.
- `usual`: how many scans the QR usually gets on an open day. 0 or left out until the cloud has a normal history; quiet
  warnings come only for a QR with `usual` above 0.

Each device keeps the latest per code in `restro.qrScans.v1` (not synced: each tablet gets them from the cloud).
**Test scan** waits 1 minute for a scan of that QR's code (from 2 s before the button was tapped) and shows "Table 7
QR works" when one comes, "Didn’t get a scan" when none does. A scan clears a quiet warning by itself. An event's Test
scan takes its QR's code, or any of its event tables' codes ("Event table 3 QR works").

### Printing a card: `RESTRODevice.printer.printQr({ cards })`

Print, Print all, Reprint and the toast's Print now print the cards on this device's **receipt printer** (Settings ›
Printers › This device: its own, its job including bills and receipts), one card after another, cut between them. **In
colour when the printer can print colour** (owner, 9 Dec 2026), as the card on screen: `heading`, `title`, the number
tile and `link` in the card's `accent`, the QR's squares always black (so it scans); a printer that prints black only
(every thermal receipt printer) prints the whole card in black. Return `true` (or nothing) once printed; `false`, or throwing, keeps them not printed and says "Table 7 didn’t
print · check the receipt printer". Without it the browser's printing opens, one 72 mm card a page, in colour (a
black-only printer prints it in black and grey; the QR's squares are black either way).

Each card is `{ kind, accent, restaurant, logo, logoBw, heading, qr, mark, title, lines, note, linkLabel, link, url }`,
printed in this order (`accent` is the card's colour on screen: for a printer that prints colour, and for the colour PDF
below):
- `logoBw` (Theros Update Pack 16, LG16): the restaurant's own black & white logo, the address of its picture (square,
  black on white), printed as it is (nothing made black or grey by the app) in a rounded square left of the name, the
  two centred together on one line: the square 46 of the card's 426 wide (about 7.8 mm on a 72 mm card, 2.3 times the
  name's letter size), its corners rounded by a quarter of it, no border or line round it (owner, 11 Dec 2026), 14 from
  the name; the card 12 of the 426 taller for it. `null`: no logo, the name alone,
  centred, the card as before (LG17). The colour `logo` is never printed (it is the sent PDF's, below), and no letter or
  made-up badge is ever printed in its place.
- `restaurant`: the restaurant's name, large and bold.
- `heading`: "Scan · Order · Pay", or "Scan to see our menu".
- `qr`: `{ size, rows, tile }`.
  - `size`: modules a side.
  - `rows`: `size` strings of `'1'` (black) and `'0'` (white), the square round the mark already cleared.
  - `tile`: `{ x, y, size }` in modules, or `null`. Fill it black with rounded corners (16% of its size) and print
    `mark` on it in white bold, centred.
  - Print the QR about 56 mm square, with white round it (the quiet zone).
- `mark`: the table's name ("7"); `null` for Takeaway and Menu.
- `title`: "Table 7", "Takeaway" or "Menu", large and bold.
- `lines`: two short lines.
- `note`: the table card's bell note, bold; `null` on the others.
- `linkLabel` ("QR not scanning? Type this link") then `link`
  (`sandeepdonavalli-droid.github.io/restro/<restaurant>/T7-<code>` for now), small, at the bottom. A link too long for
  one line goes on after a "/" on the next (the screens' card puts it on two lines, after `github.io/restro/`).
- `kind` (`'table'`, `'takeaway'`, `'menu'` or `'event'`) and `url` (the full link the QR holds) are for the app.
- An event's card (Update Pack 6, `kind: 'event'`; teal `#0F766E` in the PDF, with the Event order type's icon,
  `ic_order_event`, before the title): one QR for the whole event has `heading` "Scan · Order · Pay" (Menu only: "Scan to
  see the menu"), `title` the event's name, `mark: null` and `lines` its dates and times, then what customers can do
  ("Eat here or take it away. Collect at the counter when it’s ready."; Takeaway only: "Order, pay and collect at the
  counter when it’s ready."; Menu only: "See our dishes and prices. Order with our staff."; Update Pack 7, K4: never
  "we call your name"). Each event table's card,
  as EV3's card preview: `heading` its hours ("6:00 PM – 11:00 PM daily"; one day "4:00 PM – 10:00 PM"; straight
  through several days "Fri 6:00 PM – Sun 11:00 PM"), `title` "Event table 3", `mark` "3" and `lines` the event and its
  days ("‹event› · Fri 13 – Sun 15 Nov"), then "Scan, order and pay. Your food comes to your table." Print
  all prints every event table's card; an event table's own Reprint, only its card.

### Our website for now: `404.html` on GitHub Pages

Until the domain is decided, the QRs hold `https://sandeepdonavalli-droid.github.io/restro/<restaurant>/<T7 | TK |
MN>-<code>` (owner, 14 Nov 2026). There is no page at that address, so GitHub Pages serves the repository's `404.html`
(with status 404, which browsers and phone cameras show as usual). It reads the link and shows the customer the
restaurant's menu in its menu design, with everything on it working (owner, 18 Nov 2026: "the page has to read my
menu", "I want them to work as is"): Update Pack 7's customer pages, below. When the domain is chosen, `HOST` in
`qr-studio.js` changes, and this page can send the cards already printed on to the new address.

- **The link:** `<restaurant>/T7-<code>` a table (the pill "Table 7"), `TK-` Takeaway, `MN-` the Menu QR, `EV-` a
  whole event ("Event"), `E3-` an event table ("Event table 3"; or the name given for that table, as its card: a Floor
  table's "Table 51", "Table W3"). Anything else shows "Page not found".
- **What it shows, from where** (`customer-data.js`, `RestroCustomerData.read(link)`): the restaurant's name, its menu
  (`menu-data.js`, as on the Counter), what's sold out (`restro.menu.availability.v1`), its menu design
  (`restro.menuDesign.v1`: template, accent colour, logo photo) and, for an event's QR, the event's dishes, prices and
  sold out (`restro.events.v1`, Update Pack 6 EV4 and 7 EV12). Also (Update Pack 7, G, H, I3): whether the QR still
  works (`restro.qr.v1`, an event's code), whether QR ordering is on, paused or closed and when it opens
  (`restro.qrOrdering.v1` and the business hours, `restro.hours.v1`, through `prefs.js`, which the page loads too: the
  same rules as QR Studio's card), an event's start and end, the receipt's address, GSTIN, FSSAI and footer
  (`restro.business.v1`) and, for a table's QR or an event table's, the table's open order
  (`restro.counter.orders.v1`: its rounds, who sent each, the first name or "QR", what is paid and what is due).
  - Today it reads them from **this browser's RESTRO**: the website's own storage, so only a browser where RESTRO runs
    for the same restaurant (its name gives the link's `<restaurant>`) has them, as the tablet's own browser. It is
    live: whatever RESTRO changes in another tab (a dish sold out, the template) shows at once (`watch`).
  - With the cloud (Phase 2), the same from the **cloud's copy** of the restaurant, on any customer's phone: the
    tablet keeps that copy up to date (SYNC.md, "The QR page's copy").
  - Neither, or no menu design picked yet: B3's neutral page, the restaurant's name (from the link, in capitals:
    hotel-sri-sai shows "HOTEL SRI SAI"), "Our menu is coming soon." and "Please ask staff.".
- **The pages** (`customer-menu.js`, `customer-pages.js`, `customer-pages.css`; the same as QR Studio's previews): the
  menu (C1) with Add / Added and the cart bar, every + / Add with an invisible 44 px tap area (C3); the first time a
  phone opens a Table QR or an event table's menu, "Need help? Tap here" above the Help bell, gone at the first tap or
  after 5 seconds and never again on that phone (C5, `restro.cp.bellHint`); tapping a dish, its dish page (photo,
  name, words, the stepper and "Add · ₹320"; a dish already in the cart opens at its quantity: "Update", or "Remove" at
  0; a sold-out dish as in the list (C4): its photo grey and "Sold out" where Add goes, nothing to add; the Menu QR's
  says "To order, please ask our staff.", C6); the Menu button's list of categories with how many dishes; search
  (C2); the cart, "Your order · Table 7", with the bill (D4: CGST and SGST for each GST rate, an event-only dish at its
  own, each to the paisa, then rounded to the rupee, "Round off" when it isn't 0; a dish that sells out while it is in
  the cart leaves it); checkout (D3: the table's card; Takeaway and a whole event's QR ask the name and a valid mobile
  number, an event "How do you want it?" too, and Pay stays off until then; "Note for the kitchen"); "Sending your
  order to ‹name›…" then "Order received by ‹name›" (D5); the payment step (a takeaway or event customer's name with
  their phone on it, D3); Order placed (E1, E2: with no kitchen display, no status; Takeaway and events: the order
  number to show at the counter); "Payment didn't go through" (E3: Try again, Back to cart). The phone's Back closes
  whatever is open. With a kitchen display, the status: the steps reached in the template's colour, the latest bold
  with a halo ("Sent to the kitchen" just after ordering), the ones to come hollow and grey.
- **The Help bell** (H1, a table's QR and an event table's, on the menu and on Order placed): "How can we help? ·
  Table 7 · the staff get it right away": Call a waiter, Water, Ask for the bill, Get a receipt ("Paid so far ₹1,260",
  greyed "Nothing paid yet"), Cancel request ("Water · sent 7:41 PM · not taken yet", greyed "No request waiting"),
  Other help (a short note) and ← Back. Greyed rows stay. Sending one: "Water · request sent · We've told the staff.
  7:41 PM" above the bottom bar; the same request again within 5 minutes isn't sent twice; after 5 minutes it goes out
  again. Cancel request cancels every request not taken yet: "Request cancelled · Water · the staff won't come for
  it." A request a captain took (the cloud tells the page: `update({ taken: [{ id, takenBy, takenAt }] })`) shows
  "‹first name› is on the way · Water · 7:42 PM" for 10 minutes, the first name only. The phone keeps its requests for a day
  (`restro.cp.requests.v1`, by the QR).
- **Receipts** (H2, H3): Takeaway's and a whole event's Order placed have **Receipt** where a table's has the bell:
  "Your receipt · Order #1046 · ₹1,407 · ‹name› · ‹phone›" with Save as photo and Email. A table's is the bell's Get a
  receipt: the table's open order (its PAID boxes and a black "DUE ₹798 · Pay on your phone or at the counter") and
  the orders paid from this phone today (`restro.cp.orders.v1`). **Save as photo** draws the receipt and saves it as a
  picture: "Receipt saved · In your phone's photos". **Email**: "Email your receipt", the address and Send receipt:
  "Receipt sent · To ‹email›".
  - **The receipt is the printed one** (owner, 18 Nov 2026: "the receipt should have the bill number and all
    details"): `receipt.js` makes the document from the order, the same one `printer.printBill` gets (below, "Printing
    the bill"), and draws it as Update Pack 7's e-receipts (Inter, black on white, 808 px wide): the restaurant, its
    address, phone · email and GSTIN · FSSAI; the title; "Bill #B-45 · Order #07" and the date and time; "Dine-in ·
    Table 7 · 4 guests" with "Server: ‹first name›", or the customer and their phone with "QR order"; each dish with its
    choices and its dish discount under it; Subtotal, Discount, Service charge, Packaging, Delivery, CGST and SGST for
    each rate, Round off, GRAND TOTAL; a PAID box for each payment (its time and reference), a REFUND box for a dish
    that sold out as the customer paid ("Sold out as you paid · back in 3–5 days", E4), the black DUE box; the footer.
    Never a REPRINT box: it's the customer's own copy.
  - A table's comes from its open order as the POS keeps it (`RestroReceipt.copy`: its numbers, dishes and choices,
    sums, payments and prints; no kitchen notes, no staff but the server's first name): its bill number once the POS
    has printed the bill or taken a payment, otherwise "BILL · NOT A TAX INVOICE" and no bill number, as the POS prints
    a bill before its number; "TAX INVOICE" while part paid; "TAX INVOICE · RECEIPT" once paid in full; the time of the
    bill's first print, as on the paper. What this phone paid of it is on it as a payment of its own.
  - This phone's own order is kept the same way (`rec` in `restro.cp.orders.v1`, an order as the POS keeps one): QR
    order, its customer, its dishes and sums, its payment and its refund; its order number and bill number are the
    restaurant's once the cloud gives them (until then the phone's own order number and no bill number).
- **The table's bill** (I3): while the table's open order has something due and the cart is empty, the bar reads
  "Table 7 · ₹798 due · Pay bill ›" (dishes in the cart: the cart bar). "Table 7 bill": the paid rounds greyed in one
  box, "Still due · Round 1 · ordered by ‹first name›" with its dishes, Items, CGST, SGST, Due now, Pay ₹798 (the same payment
  step) and "Or pay at the counter as usual."; paid: "Table 7 bill paid · Paid ₹798 · UPI · nothing due now", the
  rounds and the total paid, "Need a receipt? Tap the bell, then “Get a receipt”." What this phone paid is kept for a
  day (`restro.cp.billsPaid.v1`, by the order's `uid`) until the cloud records it.
- **Instead of ordering** (G), checked again each minute so opening and closing times come by themselves: paused (by
  hand, for a while, or after the last order time): the menu without ordering and "QR ordering is paused. Please reach
  out to staff." at the bottom, where the Menu button was. Closed: "We're closed for today. We open tomorrow at
  11:00 AM." (after hours), "We're closed for a break. We open again today at 7:00 PM.", "We're closed today. We open
  Wednesday at 11:00 AM." (a weekly day off), each with "You can still look at the menu and prices." and See the
  menu (the menu with no ordering). A QR replaced or deleted: "This QR no longer works. Please ask staff." with no
  pill and no buttons. An event: "This event begins on Fri 13 Nov at 6:00 PM." with its name, or "This event has
  ended." with its name and date and "Thank you for coming.". An event table's QR (Update Pack 9, D2): "This event
  opens today at 6:00 PM." ("tomorrow", "on Fri, 13 Nov", "opens again" between its days), from 1 hour before each
  session its menu; after it ends "This event has ended." with the bill bar at the bottom, "Table 7 · ₹798 due · Pay
  bill ›" as on the menu (no bell beside it, so it runs the full width), while the table's bill has something due. A
  table's own QR in its event's window shows the event (Event tables, above).
- **Sold out while paying** (E4): Order placed with "Refund ₹168" in its line, the amber note "‹dish› sold out as you
  paid · ₹168 (₹160 + GST) is refunded to your UPI by itself…" and the dish struck through.
- **Paid while the restaurant is offline** (E5, Pack 5 Pending): the cloud calls the page's `paidOffline(method)` after
  30 s with no confirmation: "Paid · ₹1,260 · UPI · today at 7:25 PM · Successful", the coloured box "Show this screen
  to our staff…", the order number and the order.
- **Captain mode** (Update Pack 7, J; below, "Captain mode: `RESTROCaptain`"): a Table QR, an event table's or a
  whole event's QR opened in the Captain app. The bar "Captain mode · ‹first name›" and "Table 7 · no payment" over
  the top of every page in the template's colour; no Help bell, no Pay bill bar; ordering works while QR ordering is
  paused or closed (staff orders, J4; a QR that no longer works or an event not on still shows its message). A dish in
  the cart gets "+ Note" under it on the menu (30 px, 44 px to tap): "Note for ‹dish› · Prints on the KOT under this
  dish", the quick picks Less spicy · More spicy · No onion · No garlic · Jain (one or more), "Type your own note",
  Save note and ← Back; a saved note shows as a pencil and the note. View cart › opens **Send to kitchen** instead of
  checkout: "Round 1 · Dine-in" (an event table's "‹event› · Round 1"), "Server ‹first name›" (the order's first
  captain) and Guests (the table's guests so far, or its seats on the floor plan); this round's dishes with their notes
  (still editable, a tap on a dish changes how many); "This round · incl. GST" and "Table 7 · Due after this"; Send to
  kitchen and "No payment here · collected at the counter". A whole event's (not drawn in the pack): "‹event› · Event
  order", How do you want it?, the customer's name and phone (the KOT needs them), Send to kitchen once they're there.
  Then "Sending to the kitchen…" and **Sent to the kitchen**: "Table 7 · Round 1 · by ‹first name›", the table's bill
  (each round, paid by QR or due, and "Table 7 bill · Due ₹798"), the round's dishes and notes, "Guests: 4 · the
  table's next rounds join this bill until it's paid.", Back to my tables · Print bill ("Bill sent to the printer") ·
  Add more (the menu again, for the next round). Not reached, or a dish sold out meanwhile: "Not sent to the kitchen"
  and the round stays to send again.
- **Not yet:** nothing leaves the phone. The restaurant doesn't get the order and no money is taken (owner, 18 Nov
  2026: "now no order comes in, and for now only for testing"), so the payment step is a plain page saying so, with
  Pay by UPI, Pay by card and Cancel (a cancelled payment: "Payment didn't go through"). With the cloud and a payment
  provider (D2) the order goes to the restaurant first and the provider's own page takes the payment. The order
  number counts up on the phone (`restro.cp.lastOrder`, from #1001) until the cloud gives the real one. The same for
  the Help bell's requests, a receipt by email and paying the table's bill: shown as drawn, sent nowhere until the
  cloud (SYNC.md, "A table's QR"). Paused by itself (no path to a working kitchen printer) needs the device's own
  check, so the page shows it once the cloud tells it.
- It holds no restaurant data of its own, keeps the customer's name and number only on the open page, and sends
  nothing anywhere; it loads only RESTRO's own files from the site. What the phone keeps (its requests, orders and
  what it paid on a table's bill, each for a day) is its own, never the restaurant's.

### Captain mode: `RESTROCaptain` (Update Pack 7, J)

Captains log in on their own phones with an OTP to the mobile number the owner added in Settings (the Captain app and
Settings › Captains come after Floor, Pack 7 M); the Captain app runs on the POS too. To take a table's order the
captain scans the table's QR **inside the Captain app** or picks the table from their list (a torn or missing QR); the
app then opens the QR's link (the page above) in its own window, with `window.RESTROCaptain` there before the page's
scripts run. A phone's camera opens the same link as a customer's: no `RESTROCaptain`, so the customer's pages with
payment. The page never sees the captain's sign-in; the app sends what the page gives it.

| Member | What it is |
| --- | --- |
| `name` | the captain's name (first name shown: "Captain mode · ‹first name›") |
| `sendRound(round)` | sends a round to the restaurant and resolves its answer. `round`: `{ code, kind, captain, guests, lines: [{ id, qty, note }], customer, how }` (`code` the QR's; `note` as the KOT prints it under the dish; `customer: { name, mobile, code: '91' }` and `how` (`'dine-in'` or `'takeaway'`) for a whole event's). The answer, `RestroCounter.captainRound(round)` on the restaurant's main device (through the cloud: SYNC.md, "Captain mode"; on the POS itself, directly): `{ ok: true, uid, number, round, by, server, guests, total, paid, due }` (paise; `by` and `server` first names) or `{ ok: false, why, dishes }` |
| `printBill({ code, uid, captain })` | Print bill: the table's open order (or a whole event's order, by `uid`) printed on the restaurant's bill printer, `RestroCounter.captainBill`; resolves `{ ok }` |
| `tables()` | Back to my tables: the app's list of the captain's tables |

**On the POS** (`counter.js`):
- `RestroCounter.captainRound(round)`: the QR's code gives the place (`restro.qr.v1`: a Table QR's table;
  `restro.events.v1`: an event table, or a whole event; a replaced or deleted QR, a Takeaway or Menu QR: `why: 'qr'`).
  The round joins the table's open order while anything on it is due (I1), or starts a new one: Dine-in on the table (an
  event table's: `type: 'event'`, `event: { id, name, mode: 'dine-in', table, floor }`; a whole event's: its own order
  with `customer` and `mode`), `server` the captain (the first captain stays the server, J4), its `guests`. Each dish
  as the menu prices it (an event's at the event's price and GST, `ev`), with its `note`; the totals worked out again
  (`bill.js`). Due: nothing paid here, settled at the Counter, where discounts, voids and removing a dish are done too
  (J4). Its KOT goes at once with the notes under the dishes, `{ by: ‹captain›, captain: true }` (the slip's `info`
  above). A new order takes its number as Save does (from the main system or the cloud with other tablets: `why:
  'number'` without one). Not stopped by QR ordering's pause, hours or switch (staff orders, J4); stopped by a dish
  sold out (`why: 'sold-out'`, `dishes`), an event not on (`'event'`) or a whole event's customer without a name or a
  valid mobile number (`'customer'`). The Counter showing that order unchanged shows the round at once; with changes
  there, Save keeps both (as for another tablet's change). The table is in use on Floor while the order is due (I2).
- `RestroCounter.captainBill({ code, uid, captain })`: Print bill, as Orders' Bill prints it (`printBill`, below; a
  bill number at its first print, or "BILL · NOT A TAX INVOICE" with Bill number "At payment"), the captain as who
  printed it (`bills`, and "Reprinted … · by ‹first name›" on a later one). `{ ok: false, why: 'none' }` with no open
  order there.

### Sending the colour PDF: `RESTRODevice.qr.send({ to, size, language, cards })`

Send and Send all send the cards as a colour, print-ready PDF made by the cloud (Phase 2), to the business's registered
email or WhatsApp (Settings › Business details; the pop-up shows them masked). Pass it on to the cloud, which makes the
PDF and sends it with the backend's own email and WhatsApp service: no keys on the tablet.

- `to`: `'email'` or `'whatsapp'`.
- `size`: `'a6'` (Table card, A6), `'sticker'` (Sticker, 10 × 10 cm) or `'a4'` (A4 sheet, 4 per page).
- `language`: one language's code, or English with one (`'en+'` and its code): `'en'` (English), `'hi'` (हिन्दी),
  `'te'` (తెలుగు), `'ta'` (தமிழ்), `'kn'` (ಕನ್ನಡ), `'ml'` (മലയാളം), `'mr'` (मराठी), `'gu'` (ગુજરાતી), `'bn'` (বাংলা),
  `'pa'` (ਪੰਜਾਬੀ), `'or'` (ଓଡ଼ିଆ), `'as'` (অসমীয়া), `'ur'` (اردو), `'kok'` (कोंकणी); `'en+te'` is English + తెలుగు.
  The texts in `cards` are in English; the cloud prints them in the language chosen. The restaurant's name and the
  link stay as they are.

  **Card language** in the pop-up, as every language choice (owner, 17 Nov 2026): **English** first (picked to start
  with), then the region's language, then **हिन्दी**, then **More languages ▾**, a list of every other choice (each
  language alone, then with English) to scroll through; a language picked from it shows on that chip. The region's
  language comes from the GSTIN in Settings › Business details, whose first two digits are the state (36, 37, 28
  తెలుగు; 33, 34 தமிழ்; 29 ಕನ್ನಡ; 32, 31 മലയാളം; 27 मराठी; 24, 25, 26 ગુજરાતી; 19, 16 বাংলা; 03, 04 ਪੰਜਾਬੀ; 21 ଓଡ଼ିଆ;
  18 অসমীয়া; 30 कोंकणी; 01 اردو; 02, 05 to 10, 20, 22, 23, 35 हिन्दी), else from the state the tablet is in (below, "The
  region's language"), else from the business address (a state or city named in it, `regionLanguage()` in
  `prefs.js`); none when none tells, and when it is Hindi, Hindi shows once.
  Nothing is stored: the choice goes with the job.
- `cards`: as for printing, above. The PDF draws them in colour, as the screens' preview does: each card in its
  `accent` (Table QRs `#9A6B1F`, Takeaway `#2E7D4F`, Menu `#8E1E3C`, events `#0F766E`), the QR's dark squares and its
  number tile in that colour on white. Beside the name, the restaurant's colour `logo` (Update Pack 16, LG15), in the
  same rounded square left of it as on paper, the two centred together; `null`: the name alone (LG17).
  `logoBw` is for paper only.
- **HD, print-ready:** the QR is drawn from `qr.rows` as vector squares and every word as text (never a picture of the
  screen), so it stays sharp at any size; at the exact print sizes (A6 card 105 × 148 mm, sticker 100 × 100 mm, A4 with
  4 cards), with any picture at 300 dpi or more.

Return `true` (or nothing) once the cloud has it: the page marks them sent and says "Table 7 sent to email ‹masked›".
`false`, or throwing, says "Table 7 not sent · try again". Without the method: "Sending starts with the Android
app". Download comes with the web dashboard.

### Send me a preview: `RESTRODevice.qr.send({ to, preview })`

QR Studio › Menu design's **Send me a preview** (QS7: the design in use; QS8: the design on show) sends a link to see
the menu in that design on a phone, as customers see it. It goes to the business's registered email or WhatsApp, as
Send does (Update Pack 5: on the device it is Send, never Download). The same method, with `preview` in place of
`cards`: pass it on to the cloud, which makes the link and sends it with the backend's own email and WhatsApp service.

- `to`: `'email'` or `'whatsapp'`.
- `preview`: `{ template, accent, as }`: the design's id (`RestroCustomerMenu.templates`: `'night'`, `'fresh-grid'`,
  `'cafe'`, `'editorial'`, `'chalkboard'`, `'classic-list'`, `'minimal'`), the accent colour picked (`'#RRGGBB'`, or
  `null` for the design's own), and the QR it is seen as: `'table'`, `'takeaway'` or `'menu'`.

The link opens the restaurant's menu page in that design as that QR shows it, with its name, logo photo, dishes,
prices, photos and sold-out dishes as they are now (synced, SYNC.md). It is only a preview: nothing can be ordered or
paid from it, and nothing changes for customers, who keep the design in use. Return values as for the colour PDF: the
page says "Café preview sent to email ‹masked›", or "Café preview not sent · try again"; without the method, "Sending
starts with the Android app".

## The Gallery app (Update Pack 14): nothing new on the bridge

`gallery.js`, `gallery.css`; the photos and the photo server as SYNC.md, Photos. It needs nothing new from Android:

- **Add photos** is the same pop-up as QR Studio's (`photo-picker.js`): the phone's QR, and Device camera (the file
  input above). It has no Device gallery: you're already in the Gallery. QR Studio's Device gallery opens this app.
- **Back:** the system Back closes the innermost first (the question, a pop-up, the Details sheet, Edit, the photo, the
  picker, selecting, an album: `RestroGallery.goBack()`), then the app, as every app.
- **Touch:** a long-press on a photo (500 ms without moving) starts selecting, so the WebView must not show its own
  long-press menu or text selection there (the page stops `contextmenu`); a swipe left or right in the photo view goes
  to the next photo or the one before, and dragging the crop's box or a corner sizes it (pointer events; the WebView
  must not take horizontal swipes for itself).
- **Photos shown** are only the photo server's rebuilt ones, from its image address (`https://`), as everywhere.
- **Delete** asks nothing (the photo goes to Deleted for 30 days); **Delete forever** is the Gallery's one question.

## Screen lock: `restro:device-locked` and `restro:device-unlocked`

Dispatch these as window events when the tablet's power button locks the screen (`ACTION_SCREEN_OFF`) and when it is
unlocked (`ACTION_USER_PRESENT`). With staff accounts set up, locking signs the person out and the lock screen asks for
a PIN.

## The keyboard: RESTRO's own (and `restro:keyboard`)

**Nothing moves the navigation bar or the lock, the keyboard included** (owner, 12 and 13 Nov 2026; see Back, Home and
Recent apps). Both stay in view in every app, so staff can always go back or lock, even in the middle of typing.
Android draws its own keyboard over every app, and no app can draw over it or move it. So **RESTRO types with its own
keyboard** (owner, 13 Nov 2026: `keyboard.js`, `keyboard.css`). Until 12 Nov the page lifted the bar, and in the swipe
mode the lock, to sit on top of the tablet's keyboard.

- **The tablet's keyboard never opens in RESTRO.** Every field that takes typing gets `inputmode="none"` as soon as it
  is in the page: text, search, email, tel, url, number, password and boxes of several lines. What the field asked for
  is kept in `data-osk-mode`, for RESTRO's keyboard. Don't open the system keyboard from the app (no `showSoftInput`, no
  forced IME). A physical keyboard still types.
- **Where it opens:** just above the navigation bar, the full width, 430 tall (1920 × 1080 design pixels). In the swipe
  mode it reaches the bottom of the screen, with a strip 88 tall under the keys for the handle and the lock, which stay
  over it. It sits in the window on top, just under the bar.
- **The keys:**
  - Letters, with a row of numbers on top: q–p and Clear; a–l and Done; Shift, z–m, comma, full stop, Shift; ?123,
    comma, Space, full stop, and Close. An email field has @ in place of the bottom row's comma.
  - ?123: @ # ₹ _ & - + ( ) / and Clear; * " ' : ; ! ? % = and Done; ~ ` | \ < > [ ] { } ^; ABC goes to the letters.
  - A number pad for number fields (inputmode numeric, decimal or tel): 1–9, 0, Clear, Done and Close, with a point for
    decimals (amounts) and + for phone numbers.
  - The keys that do things are written, not drawn, in the owner's words (13 Nov 2026): **Done** is Enter, **Clear**
    is Backspace, **Close** puts the keyboard away.
- **Shift:** one tap for one capital, two quick taps to keep capitals on. Capitals come by themselves where the field
  asks (`autocapitalize`): a field of characters (GSTIN, the pairing code, the restaurant's name) starts in capitals; a
  field of sentences starts with one, and after a full stop.
- **Done** finishes the typing and always closes the keyboard (owner, 13 Nov 2026), on every field, a box of several
  lines too (no new lines: an address is typed on one line, with commas). The field gets Enter first (`keydown` and
  `keyup`), so its own handling still works: the Counter's search adds the dish found by its code, and a list of quick
  picks adds one. If the field doesn't handle it, a form sends itself as Enter would send it.
- **Clear** deletes the letter before the cursor; held down, it keeps deleting.
- **It goes away** with Done, with Close, with the navigation bar's Back (which only closes the keyboard, the first
  time), when the field is left, and when a key on a physical keyboard is pressed (until a
  field is tapped again). A tap anywhere outside the keyboard puts it away too (owner, 13 Nov 2026), and the tap
  still does what it does (a dish tapped on the Counter is added). Except: a tap on the field being typed in or its own
  box (its ✕ clears it, and the typing goes on), a tap on another field (the typing goes there), and the navigation
  bar (its Back puts the keyboard away first, as before). A finger that moves (scrolling a list) is not a tap.
- **It opens on any field that takes the focus**, so a screen that puts the focus in a field by itself opens it too.
  The Counter doesn't (owner, 17 Nov 2026): Pay opens with nothing typed into (a quick amount is tapped, or the Cash
  received box to type one), and after Save, or Pay's New order, the Counter is back on its order page with the search
  empty and the keyboard down.
- **The field stays in view:** where the keyboard would cover it, the list it is in scrolls it up, with room added under
  the list while the keyboard is up. The Counter's pop-ups go to the top while typing, as before.
- **Look:** Light: #E9ECEF behind, white keys, #CDD2D8 for the keys that do things, Enter in RESTRO blue #2F6FDE.
  Midnight (while the Counter or Orders is open in it): #121B2D behind, #1E2A42 keys, Enter #5B8EF0. Touch sounds play
  on the keys as on any button.
- On a computer (no touch screen), RESTRO's keyboard doesn't show, and the computer's own keyboard types.

No keyboard may resize the page: keep the page full height, and don't let a keyboard resize the WebView. A page that a
keyboard makes shorter would end at the keyboard, with the navigation bar on top of it. Every size on the screen would
also shrink, because the design's unit (`--fu`) follows the page's height.

If the tablet's keyboard ever opens all the same (it shouldn't), the RESTRO Android app can tell the page how much it
covers, whenever that changes. Take it from `WindowInsetsCompat.Type.ime()` (its bottom inset, in CSS pixels: device
pixels ÷ the WebView's density):

```js
window.dispatchEvent(new CustomEvent('restro:keyboard', { detail: { height: 386 } })); // CSS pixels; 0 when it goes down
```

## Printing the bill: `RESTRODevice.printer.printBill(bill)`

Counter's **Print bill** button (the printer, at the end of the order panel's top row) prints the bill; Orders' Bill /
Receipt button prints a saved order's bill (not paid yet) or receipt (paid). With this method present, the bill goes to
it, to print on this device's receipt printer (its own printer whose job includes bills and receipts: Settings ›
Printers › This device); without it, the browser's own printing opens. Return `false` (or throw) if it didn't print:
Counter says "The bill didn’t print", Orders offers Retry. After each bill the page reads the paper level again (below).

**Copies** (owner, 16 Nov 2026): `printers` is `[{ id, copies }]`, every receipt printer's **Copies per bill** (1–3,
Settings › Printers › This device › a printer). Print that many of the bill, receipt or refund slip on this device's
receipt printer, cut between them; 1 when it isn't listed.

`receipt.js` makes this object from the order as it is kept (owner, 18 Nov 2026): the QR page makes the customer's
e-receipt with the same file, so the paper and the phone always say the same (above, "Our website for now").

Print it as `25_printed-bill` (Counter Update 7, the customer's copy, the same for every kind of order), 80 mm,
**black only**:

- **Header:** `restaurant` (large, in capitals as everywhere a customer sees it), `address`, then the restaurant's phone · email (`phone`, printed `+91 98765
  43210`, and `email`, Settings › Business details; Update Pack 3), then `GSTIN …` · `FSSAI …` (`gstin`, `fssai`: the
  FSSAI licence number is required on bills in India). Each is `""` when not set: leave its line out. A dashed rule,
  **TAX INVOICE**, then `Bill #B-2045 · Order #1015` (`bill`: the bill's own number, `"B-2045"`, one series for the
  restaurant starting again at B-1 each financial year (1 April), given at the first print or at the payment, `null`
  before; `number`: the order's ticket, e.g. `"#1015"`, or `null` for an order not saved yet) and the date and time
  (`at`, milliseconds, printed `7 Nov 2026 11:58 AM`), then `type` (`"Dine-in"`, `"Takeaway"`, `"Delivery"`,
  `"Phone call"`, `"Event"`) · the event's name (`event`, `""` for any other order) · `Table …` (`table`, `""` for
  none) or the event table (`eventTable`, `"Event table 3"`) · `… guests` (`guests`, 0 for none) · a takeaway, phone,
  delivery or event customer and their phone together (`customer`: `{ name, phone }`, `"‹customer› · +91 98480
  21734"`, `null` for none; Update Pack 7, D3), and on the right `Server: ‹first name›` (the first name of `server`,
  the full name; owner, 17 Nov 2026), or **QR order** for an order placed by QR (`qr: true`; it has no server of its
  own: Update Pack 7, H2's receipt).
- **Dishes:** each of `lines`, `{ name, qty, each, total, modifiers, note, discount }`: `2 × Sweet lassi` and its
  `total` (`each` is one's price); its `modifiers` under it on one line (`"Half · Medium spicy"`); its dish discount,
  when it has one, as an indented minus line: `discount.label` and −`discount.amount` (`"10% off"` −26.00, `"100% off ·
  Complaint"` −180.00; `discount` also has `percent` and, for 100% off, `reason`). Dish notes (`note`) are for the
  kitchen and are not on the customer's bill. A custom item is a line like any other.
- **Sums, in this order:** Subtotal (`subtotal`: after the dish discounts); the order discount (`discount`:
  `{ label, percent, amount }`, `"Discount 10%"`, printed as −84.40); the service charge (`serviceCharge`:
  `{ label, percent, amount }`, `"Service charge 5% (optional)"`); `packaging` and `delivery` (`{ label, amount }`);
  each of `taxes` on its own line (`"CGST 2.5%"` and `"SGST 2.5%"`, with their amounts; an order with dishes at more
  than one GST rate, an event's own, has CGST and SGST for each rate, lowest first: Update Pack 7 D4); `roundOff` when it isn't 0
  (`"Round off −0.46"`; `+` when it rounds up); then **GRAND TOTAL** `total` (to the rupee). `discount`,
  `serviceCharge`, `packaging` and `delivery` are `null` when the order hasn't got them; `roundOff` is 0. (`tax` and
  `taxLabel` are the two taxes together, `"GST 5%"`, or `"GST"` with more than one rate.)
- **Footer:** each of `footer` on its own line, centred: the service-charge line when there is a service charge
  (`"Service charge is optional — ask us to remove it."`), then the bill footer
  (`"Thank you! Visit again."`, Settings › Business details).
- **Theros** (Update Pack 14, `03_THEROS-STARTUP-AND-RECEIPT.md`; the Theros package's `03-Receipt`): the receipt above
  stays exactly as it is; these only add to it, on the bill, the receipt and the refund slip alike, and on the
  customer's e-receipt from the QR page, which ends the same way (owner, 10 Dec 2026: it is the copy of the receipt).
  - `promo`: the restaurant's promo / offer box, `[]` or up to 3 lines (32 characters each fit a 58 mm roll, 48 an 80 mm
    one): after the totals and the boxes under them, a dashed box with its lines centred, above `footer`. `[]`: no box
    and no space for it.
  - `theros`: `["Powered by THEROS", "www.theros.com"]` (the Theros website, owner 10 Dec 2026: 32 characters at most, so
    it never wraps on a 58 mm roll), or `[]` when the restaurant has switched **Show Powered by Theros** off. The very last lines, after one blank
    line under the footer (no blank line when nothing is printed above them since the dashed rule), each centred **as
    text in the printer's normal font** (the standard 12 × 24-dot Font A): normal size, never bold or double size, never
    an image, so it prints on every thermal printer.
  - `logo` (Theros Update Pack 16, LG13): the restaurant's own black & white logo, the address of its picture (square,
    black on white), at the very top, centred over the name (under the REPRINT box of a reprint), about a third of the
    paper wide (192 dots on an 80 mm roll, 128 on 58 mm), printed as it is: black on white, no shading added, its
    corners rounded a little (27 dots on 80 mm, 18 on 58 mm), **no border or line round it** (owner, 11 Dec 2026). It is
    there only when the restaurant has switched **Print logo on bills** on (Settings › Receipts & bills, off by default,
    greyed until it has a black & white logo; to be drawn with that page) and has a black & white logo; otherwise
    `null`, nothing above the name, the name first (LG14). The colour logo is never printed: the app never makes a
    black & white one from it. (The customer's e-receipt from the same document has the colour logo there, LG11.)
  - Anything empty or switched off is skipped completely: never a blank line or space in its place.
  - The customer's e-receipt on the QR page ends the same way, promo box and Theros lines included (owner, 10 Dec 2026).
- **Top and bottom:** a little blank paper above the first line (the REPRINT box, the logo or the name) and after the
  last, as receipts leave (owner, 11 Dec 2026): about 5 mm each (40 dots on a 203 dpi printer, either roll), then the printer's own
  feed to its cutter. No line, bar or border at the top or the bottom.

Amounts are in rupees.

**Reprints and receipts** (Update Pack 3, `PS01_bill-and-receipt-reprint`; black only):

| Field | |
| --- | --- |
| `kind` | `"bill"` (not paid yet) or `"receipt"` (paid: a document of its own, not a reprint of the bill); or `"refund"`, a QR order cancelled and refunded (below) |
| `title` | `"TAX INVOICE"` or `"TAX INVOICE · RECEIPT"`, printed where TAX INVOICE is; or `"BILL · NOT A TAX INVOICE"` (below); or `"REFUND · NOT A TAX INVOICE"` |
| `at` | the bill's first print; a receipt keeps the bill's date and time when a bill (a tax invoice) was printed first, otherwise the time it was paid (owner, 18 Nov 2026: the real times, the same on paper and on the customer's phone however late it prints); a reprint keeps it |
| `reprint` | `null` on a first print; on every later print of the same bill or receipt `{ at, by }`: a bold black outlined box at the very top, **REPRINT** in large letters, and under it `"Reprinted 7 Nov 2026 12:20 PM · by ‹first name›"` (`by`: the staff's first name; owner, 17 Nov 2026, not initials) |
| `payments` | Update Pack 7 (H2; it was `paid`, one payment): every payment taken on the order, `[{ method, amount, at, ref }]`, each a boxed line above the footer, `"PAID · UPI ₹1,260"` and under it `"16 Nov 2026 7:25 PM · Ref 4318 9920 1032"`, in the order paid, 8 apart (`method`: `"Cash"`, `"UPI"`, `"Card"`, `"Net banking"`, `"Wallet"`, `"Swiggy"` or `"Zomato"`, several joined `"UPI + Cash"`, or `"QR"` for a QR order staff saw paid and not matched yet; `ref` only when the payment has one). A receipt has them all; a bill of an order paid in part (a round paid by QR, the rest due) has those paid so far; `[]` for none |
| `due` | Update Pack 7 (H2): what is still to pay on an order paid in part (rupees), `0` otherwise: a black box under the PAID boxes, white on black, **"DUE ₹798"** and under it "Pay on your phone or at the counter" |
| `refunded` | refund slips only: `{ method, amount, at }`, the same boxed line where PAID goes, `"REFUNDED ₹1,260"` and under it `"9 Nov 2026 7:28 PM · Order cancelled"` (`at`: when staff cancelled it); `method` is `""` until the cloud has refunded it, then `"UPI"` and the rest: `"REFUNDED · UPI ₹1,260"` |
| `refunds` | Update Pack 7 (E4; owner, 18 Nov 2026): only on an order with a dish that sold out as the customer paid, refunded by itself: `[{ method, amount, at, lines: [{ name, qty }] }]`, each a boxed line under the PAID boxes, `"REFUND · UPI ₹168"` and under it `"Sold out as you paid · back in 3–5 days"`; the dish is not on the bill (the order is for the rest). The cloud puts them on the order (`refunds`, amounts in paise) |

Each print is kept on the order (`bills`, `receipts`, `refundSlips`: `{ at, by, total }`), so the next one is a REPRINT
on every tablet.

**The refund slip** (owner, 13 Nov 2026): a QR order staff answered **Cancel and refund** for (QR payment Pending,
above) shows **Refunded**, and its Receipt button prints a slip for the customer to take: `kind`
`"refund"`, `title` `"REFUND · NOT A TAX INVOICE"` (nothing was sold), `bill` `null` (it takes no bill number), the
dishes and the sums as on any bill, then the `refunded` box. The refund itself goes once the cloud can reach the
payment provider; the customer doesn't wait for it.

**Bill number "At payment"** (Update Pack 4, Settings › Business details › Bill number; `restro.billNumber.v1`). The
owner chooses when a bill gets its number: **When the bill is first printed** (the default, as above) or **At
payment**. At payment, a bill printed before the payment comes with `title` `"BILL · NOT A TAX INVOICE"` and `bill`
`null`: print it as any bill, with that title where TAX INVOICE is and `Order #07` alone where `Bill #B-45 · Order #07`
is. The order gets its number when it is paid, and the page then sends the receipt (`kind` `"receipt"`, `title` `"TAX
INVOICE · RECEIPT"`, its `bill`) to `printBill` by itself, straight after the payment; if it returns `false` the
Counter shows "Receipt not printed" with RETRY. A pre-payment bill's prints are kept among `bills` as `{ at, by, total,
tax: false }` and count for its own REPRINT box only: the first tax invoice of the same order prints plain. A bill that
already has its number keeps it when the setting changes, and prints as the tax invoice.

## The kitchen printer: `RESTRODevice.printer.printKot(slip)`

Counter Update 7. **Save sends the KOT, and so does Pay**; each KOT has only the dishes the kitchen doesn't have yet
(a later KOT has only what was added after the earlier ones). KOT numbers run through the business day for the whole
restaurant: the day's first KOT is #1, starting again with the order numbers when the business day ends (the minute
after closing time: Settings › Business details › Business hours). A KOT gets its number as it prints, from the restaurant's one
sequence kept by the main system or the cloud (Update Pack 4; SYNC.md › KOT numbers), so `kot` is on every KOT slip. After a KOT has gone, taking a
dish off or reducing it prints a **VOID** slip, deleting the order prints **ORDER CANCELLED** (both with the reason
staff gave), changing a dish's choices or note prints a **CHANGED** slip, and marking the order as priority prints a
short **★★ PRIORITY ★★** notice. Counter's **Reprint KOT** (the order menu) sends the order's last KOT again, as it was.
Orders' KOT button reprints the KOTs staff tick, each with the REPRINT box (`reprint`, below); a KOT that never printed
prints as it was. Orders can also send the dishes the kitchen doesn't have yet as a new KOT.

**Scheduled orders** (Update Pack 4, Counter scheduling). An order with a ready-by time is saved either with **Schedule
KOT** (`kotMode: "queue"`: its KOT prints by itself at the kitchen time, ready-by less that order type's prep time in
Settings › Kitchen; if the prep time is changed later the KOT can only move earlier, never later) or **Instant KOT**
(`kotMode: "now"`: its KOT prints with Save or Pay, as for any order). A queued KOT has no number until it prints; it
takes the day's next KOT number then. It is printed by the tablet that saved the order last, at the kitchen time; if
that tablet hasn't printed it 30 seconds later, the main system prints it, and 2 minutes later any tablet that is on,
so it prints even when the tablet that saved it is off (and the moment one comes on). While the order is on hold
nothing prints. Deleting it before its KOT has printed prints nothing in the kitchen. Once the KOT has printed, a new
ready-by time prints a **TIME CHANGED** slip (`kind: "time"`, below) and dishes added later go on a new KOT.
Every KOT of a scheduled order carries the red box **SCHEDULED · READY 10:00 PM** (in `boxes`, below), and its
`info` says when it printed: `"9:30 PM (scheduled)"` when it printed by itself at the kitchen time, `"7:27 PM (sent
early)"` when it went before the kitchen time (Instant KOT, or Orders' Send now). A KOT printed after the kitchen time
(dishes added later) shows only the time.

**Delivery apps** (Update Pack 4, `SL1_kot-slips-scheduled-platform`; Update Pack 5, C2). A Swiggy or Zomato order's
band is the app's name (`"SWIGGY"`, `"ZOMATO"`), never DELIVERY; the first row is the customer and the app's order number
(`"‹customer› · Swiggy #4521"`), and `info` the app's time and when it was placed: `"Pickup 7:25 PM · placed 7:11 PM"` (the
rider picks it up at 7:25) or `"Ready by 7:05 PM · placed …"` (the customer collects it). When the app cancels the
order after its KOT printed (`restro:platform-cancelled`, Orders above), the ORDER CANCELLED slip has the same first
row, `title` `"KOT #153 · Order #1029"`, `info` `"Pickup 7:25 PM · VOID ALL · 7:40 PM · By: Swiggy"`, the dishes with
minus quantities and `footer` `"Reason: Cancelled by Swiggy"`; `by` is `null`.

**The slip, top to bottom** (Update Pack 5, C1–C5; `05_screens/07_KOT-slips` SL1–SL3), on every slip:

1. **The band** (black, white letters): `band`.
2. **The boxes** (`boxes`, in this order, each as wide as the band, outlined, red on a two-colour printer): **★★ PRIORITY ★★**
   (C3: every slip of an order marked as priority, and the priority notice; it replaces Counter Update 7's single
   star), **ADD-ON +** (C4: every KOT after the order's first, the plus on the right only), **SCHEDULED · READY 10:00
   PM** (every KOT of a scheduled order), then what the slip is: **TIME CHANGED**, **ORDER CANCELLED**, **VOID** or
   **CHANGED**. None on a plain first KOT.
   Then an event's order (Update Pack 7, K3, `SL4_event-kot-slips`): the event's name (`event`), bold, small, on a line
   of its own.
3. **The first row** (`first`), the largest on the slip, bold, **black** (owner, 13 Nov 2026: the designs' red isn't
   used; it is never red, an event's too though SL4 draws its customer's name red): who the order is for (C2): Dine-in
   `"Table 6"`; a delivery app's `"‹customer› · Swiggy #4521"`; Takeaway and Phone order `"‹customer› · Pager 18"`, with
   no pager the customer's phone number, `"‹customer› · +91 9xxxx xxxxx"` (the country code, then 5 + 5 digits; Update
   Pack 7, D3; or as a delivery app sends it); own delivery the same; an event's `"Event table 3"` or `"‹customer› ·
   +91 9xxxx xxxxx"` (K3). The designs draw a
   table 31 tall and a customer 26 (on the 420-wide slip). `""` when there is nothing to show (a walk-in with no name):
   leave the row out.
4. **The second row**, bold: `title`, `"KOT #163 · Order #1033"` (C2: always KOT # · Order #; on VOID and CHANGED the KOT
   the dish was on; on ORDER CANCELLED the order's KOTs, `"KOT #141, #152 · Order #1015"`; on TIME CHANGED the KOT it
   is about, C5; the priority notice `"Order #1033"`), then on a line of its own, bold, `when` when there is one: a
   phone order's pickup, `"Pickup 8:30 PM"`, or TIME CHANGED's new time, `"Ready by 10:30 PM"`.
5. **The small plain line**: `info` (round, guests, times, server…; below).
6. The order note in its red box (`note`), then a dashed line and the dishes (`lines`), then `footer` after a dashed
   line.

On a **black-only printer** the same slip prints all in black: nothing else changes, and there is no design of its own
(owner, 13 Nov 2026: the designs say only what is red on a two-colour printer). (Whether a printer has red will be a
setting in Settings › Printers, to come.)

Print each slip on every printer whose job includes KOTs (Settings › Printers: **KOTs only** or **KOTs, bills and
receipts**). Return `true` (or a Promise of it) when it
printed, `false` (or throw, or reject) when it didn't: Counter then shows "Kitchen printer offline / KOT #3 not sent"
with **Retry**, and calls `printKot` again with the same slip. Without this method (a browser) the slips are kept on
the order only.

Update Pack 3: say why it didn't print with `{ ok: false, reason }` (or reject with an error carrying `reason`):
`"paper"` (out of paper), `"offline"` (the printer doesn't answer) or `"cover"` (its cover is open). A KOT that didn't
print is kept as failed on its order (`failed`, `failWhy`): Orders shows **KOT !** with the reason, and the tablet
that sent it tries again by itself every 30 seconds until it prints.

`slip` is plain data:

| Field | |
| --- | --- |
| `kind` | `"kot"`, `"void"`, `"changed"`, `"cancel"`, `"priority"`, `"time"` (TIME CHANGED, Update Pack 4), `"moved"`, `"merged"`, `"items"` (TABLE MOVED, TABLES MERGED, ITEMS MOVED, Update Pack 8: below) or `"cancel-bulk"` (below) |
| `band` | the black band at the top: `"DINE-IN"`, `"TAKEAWAY"`, `"DELIVERY"`, `"PHONE ORDER"`, `"EVENT · DINE-IN"` / `"EVENT · TAKEAWAY"` (an event's order, Update Pack 6), or a delivery app's name in capitals, `"SWIGGY"`, `"ZOMATO"` (Update Pack 4) (`type` is the order type: `"dine-in"`, `"takeaway"`, `"delivery"`, `"phone"`) |
| `boxes` | Update Pack 5 (C1): the boxes under the band, in order (above): `["★★ PRIORITY ★★", "ADD-ON +", "SCHEDULED · READY 10:00 PM", "TIME CHANGED"]`, any of them, or `[]` |
| `event` | Update Pack 7 (K3, `SL4_event-kot-slips`): an event's order, the event's name, `"Live music night"`, bold and small on a line of its own under the band and the boxes; `""` for any other order |
| `first` | Update Pack 5 (C2): the first row, black, the largest (above): `"Table 6"`, `"‹customer› · Swiggy #4521"`, `"‹customer› · Pager 18"`, `"‹customer› · +91 9xxxx xxxxx"`; an event's (K3), `"Event table 3"` (a QR per event table) or `"‹customer› · +91 9xxxx xxxxx"` (one QR for the whole event); `""` for none. The customer's phone number is in full, every digit, never masked (Update Pack 4), with the country code before it (Update Pack 7, D3: the name and the phone together, everywhere) |
| `title`, `when` | the second row, bold (above): `"KOT #3 · Order #1015"` (`kot` is the KOT's number, `null` on TIME CHANGED; `order` the ticket), then `when`, `"Pickup 1:15 PM"` or `"Ready by 10:30 PM"`, or `""` |
| `round`, `addOn` | Update Pack 5 (C4): the KOT's round, `2`, `3`…, and `true`, on every KOT after the order's first (ADD-ON +); `null` and `false` on the first |
| `info` | small: an order placed by QR (Update Pack 7, K3) `"QR · Paid · 7:31 PM"` (its KOT prints once it is paid), with the day for an event that runs over several days, `"QR · Paid · Fri 13 Nov · 7:31 PM"`, and a later round `"Round 2 · QR · Paid · 7:40 PM"`; dine-in `"4 guests · 11:46 AM · Server: ‹first name›"`, a later round `"Round 2 · 4 guests · 7:40 PM · Server: ‹first name›"`; a round a captain sent (Update Pack 7, J) the same, with `"by ‹first name›"` before the server when that captain isn't the order's server, `"Round 3 · 4 guests · 8:05 PM · by ‹first name› · Server: ‹first name›"`, and an event table's order by a captain as dine-in, with the day for an event over several days; takeaway, phone and own delivery `"7:58 PM · ‹first name›"` (a pager is in the first row; with none, nothing is said of it); on VOID and CHANGED `"11:52 AM · By: ‹first name›"`; on ORDER CANCELLED `"VOID ALL · 12:05 PM · By: ‹first name›"`; on TIME CHANGED (C5) `"was 10:00 PM · KOT sent 9:30 PM · changed 9:41 PM · ‹first name›"` (the ready-by time before, when the KOT went, when it changed, who); a scheduled order's KOT `"2 guests · 9:30 PM (scheduled) · Server: ‹first name›"` or `"… 7:27 PM (sent early) …"`; a delivery app's `"Pickup 7:25 PM · placed 7:11 PM"` (above). Times are in capitals, `"9:30 PM"` (Update Pack 4). People are named by their first name (owner, 17 Nov 2026; initials before) |
| `at` | when it happened, milliseconds |
| `note` | the order note, in a red box (`"ORDER NOTE: …"`), on every KOT and the priority notice; `""` for none |
| `lines` | (none on TIME CHANGED: the dishes don't change) `{ qty, name, names, mods, note }`: `qty × name` bold (minus quantities on VOID and ORDER CANCELLED: `−8 ×`), quantities right-aligned in a fixed column; then every one of `mods` on its own line, right-aligned, red (on a CHANGED slip these are the changes: `"Medium spicy → Less spicy"`, `"+ No onion"`, `"− Less oil"`, `"+ Note: …"`); the dish's `note` last, red italic, right-aligned (`"Note: …"`). `names` is the dish's names in other languages, set on the dish in Inventory (`{ te: "…" }`), or `null`. The priority notice has no lines |
| `footer` | small, at the end: `"Priority · cook this order first"`, `"No dish changes · cook as already sent"` (TIME CHANGED), `"Reason: Customer changed mind"`, `"Table 7 is now free"` (TABLE MOVED, Update Pack 8), or `""` (a KOT has none: no "earlier KOT" line, C4) |
| `serve` | Update Pack 8 (F), on TABLE MOVED, TABLES MERGED and ITEMS MOVED only: what the kitchen does now, bold, the largest after the band, after a dashed line: `"Serve everything for this order at Table 13"` (above) |
| `reason`, `by` | the reason staff gave (`""` for none) and who did it (their full name, or `null`) |
| `priority` | true when the ★★ PRIORITY ★★ box is on it |
| `printers` | Settings › Printers: `[{ id, language, copies, backup }]` for the kitchen printers; `backup: true` on the backup printer only (Update Pack 5, I2: Settings, below) |
| `reprint` | KOTs reprinted from Orders (Update Pack 3): `{ at, by }` (`by`: the first name; owner, 17 Nov 2026), the red **REPRINT** box with the time and the first name, and **(R)** after every dish (Update Pack 1); `undefined` otherwise |

- **Red** (modifiers, dish notes, the order note, the boxes, the **REPRINT** box) prints red on two-colour printers
  (red/black ribbon or two-colour thermal paper), and black on black-only printers, as everything else (above). The
  first row is always black.
- **Language:** each printer's KOT language, by its English name: `"English"`, `"Hindi"`, `"Telugu"`, `"Tamil"`,
  `"Kannada"`, `"Malayalam"`, `"Marathi"`, `"Gujarati"`, `"Bengali"`, `"Punjabi"`, `"Odia"`, `"Assamese"`, `"Urdu"` or
  `"Konkani"`. Anything but English is printed as an image (raster), as thermal printers have no Indic fonts (Urdu
  right to left); a dish's name in that language comes from `names`, keyed by the language's code (`hi`, `te`, `ta`,
  `kn`, `ml`, `mr`, `gu`, `bn`, `pa`, `or`, `as`, `ur`, `kok`), falling back to English. (KOTs are in one language:
  no English + another, as the QR cards have.)
- **Copies:** `copies` (1–3) of each slip on that printer.

The page keeps every slip on its order (`kots`: `{ id, at, kind, no, lines, reason, by }`; Update Pack 4: `how`,
`"queue"` or `"early"`, on a scheduled order's KOT, and `byApp`, `"Swiggy"`, on a delivery app's cancel), with who did
it and why (no PIN asked for now: "PIN required" comes with the access levels).

**Move / Merge tables and Move items** (Update Pack 8, F; `06_Kitchen-slips` K1, K2). A slip prints for every table
moved, tables merged and dishes moved (the Floor's Move / Merge, the Counter's Move items), in the same layout, while
the kitchen has something of those orders (a KOT has printed; before that, the first KOT has the new table): the black
band `"DINE-IN"`; the red outlined box in `boxes` (`"TABLE MOVED"`, `"TABLES MERGED"`, `"ITEMS MOVED"`; after **★★
PRIORITY ★★** on a priority order's); `first` and `title` in bold, both about the second row's size here (the designs
draw them 20 on the 420-wide slip, not the first row's 31), each on its own line (`title` may be `""`); `info` small; a
dashed line; ITEMS MOVED's dishes (`lines`, as on a KOT: their choices one per line right-aligned in red, the note in
red italics); a dashed line; **`serve`**, new, the largest text after the band and its box, bold, wrapping (drawn 22);
then a dashed line and `footer`, small. `kot` is `null`. The dishes of a move or a merge aren't listed: the KOTs on the
kitchen rail stay as they are, the slip only redirects them.

- TABLE MOVED (`kind: "moved"`): `first` `"Order #1015"`, `title` `"Table 7 → Table 13"`, `info` `"ALL ITEMS · KOT #1–#3 ·
  8:14 PM · By: ‹first name›"` (the order's KOTs, a range when their numbers run on, otherwise `"KOT #141, #152"`),
  `serve` `"Serve everything for this order at Table 13"`, `footer` `"Table 7 is now free"`. A merged group moves whole:
  `"Table 7 + 8 + 55 → Table 13"`, `"Tables 7, 8 and 55 are now free"`.
- TABLES MERGED (`kind: "merged"`): `first` `"Table 7 + Table 8"`, `title` `""`, `info` `"Order #1015 + #1019 · 8:16 PM ·
  By: ‹first name›"`, `serve` `"One party now · serve both orders at Table 7 + 8"` (`"this order"` with one, `"all the
  orders"` with three or more), `footer` `"KOTs already sent for Table 7 and Table 8 stay as they are"`.
- ITEMS MOVED (`kind: "items"`): `first` `"Order #1015 → Order #1021"` (the order they joined, or the new one made for
  them), `title` `"Table 12 → Table 13"`, `info` `"7 items · 8:16 PM · By: ‹first name›"`, `lines` the dishes moved,
  `serve` `"Serve these at Table 13"`, `footer` `"The rest of Order #1015 stays at Table 12"` (or `"Table 12 is now
  free"` when every dish went).

Each is kept on its order (`kots`, with its own `kind`; ITEMS MOVED on both orders) and isn't a KOT: it has no number
and isn't reprinted with the KOTs. One that doesn't print shows the Counter's printer error with **Retry**.

**Bulk cancel** (Update Pack 3, `PS02_bulk-cancel-slip`): orders deleted together in Orders print one compact slip
instead of one ORDER CANCELLED each: `kind: "cancel-bulk"`, `band` (`"ORDERS CANCELLED"`, the black band), `action`
(`"BULK DELETE · 5 ORDERS"`, the red outlined box), `at` (printed `Mon 9 Nov 2026 · 11:58 PM`), `info` (`"By: ‹first
name› · Reason: End of day – not collected"`), `orders` (`{ order, kots, at }` each, newest first, as a table ORDER · KOT ·
TIME: `"#1031"`, `"141 · 152"` or `"—"` for an order that never reached the kitchen, `7:24 pm`), `footer` (`"— = order
never reached the kitchen."`), `reason`, `by` (as above) and `printers`. A single order deleted prints its ORDER
CANCELLED slip as before; none prints when none of the orders reached the kitchen.

## The printers: `RESTRODevice.printer.list()`

Settings › Printers lists the printers the app knows: this device's own and the rest of the restaurant's (the other
devices' printers, through the restaurant's network or the cloud); QR Studio's New event (the menu step) lists the
kitchen printers from it too. Return `[{ id, name, connection, own, device, connected }]` (or a Promise of it):
- `connection`: as it should read, e.g. `"Bluetooth"`, `"Wi-Fi"`, `"USB"`, `"Built in"`. `"Bluetooth"` marks a
  Bluetooth printer.
- `own`: `true` for this device's own printers: built in, or set up on this device (USB, Bluetooth or Wi-Fi). Left
  out or `false` for the rest.
- `device`: the name of its Printer device, the device it's plugged into or paired with (`"Handheld 2"`); left out for
  a Wi-Fi printer.
- `connected`: `true` while it answers, `false` while it doesn't; left out when not known.

**Bluetooth** (Update Pack 6, C): a Bluetooth printer pairs with one device at a time, so it works exactly like a wired
one: it belongs to the device it's paired with, that device is its Printer device, and only that device prints to it
(the others send it their KOTs through that device, as for wired). It shows on every device that lists it like any
other printer. **Please check on every device model we support:** telling wired, Wi-Fi and Bluetooth apart,
reconnecting after the printer or the device sleeps, and the 30 s grace (Update Pack 5, I2) for Bluetooth too.

**What this printer prints** (Update Pack 6, B; kept as `role`): **KOTs only** (`"kitchen"`: kitchen tickets, never
bills or receipts), **Bills and receipts only** (`"bills"`: never KOTs, so it never counts for QR ordering) or **KOTs,
bills and receipts** (`"both"`: one printer for everything, for example at an outdoor event). KOTs go only to printers
whose job includes KOTs, bills and receipts only to printers whose job includes them; only printers whose job includes
KOTs count for the QR ordering path and can be the backup printer. With the KOT language, copies per KOT (`copies`),
copies per bill (`billCopies`), the backup printer (`backup`) and a name given to it (`name`, shown instead of the
app's), it's kept in `restro.printers.v1` (`{ <id>: { role, language, copies, billCopies, backup, name } }`, the same on
every device), which the page passes with each slip and each bill.

**A new printer** (owner, 16 Nov 2026): it has no job until someone picks one, so it prints nothing: no KOTs, no bills
(it isn't in any slip's or bill's `printers`). When a printer is connected to a device (plugged in, paired over
Bluetooth or added over Wi-Fi), dispatch on that device:

```js
window.dispatchEvent(new CustomEvent('restro:printer-connected', { detail: { id: 'printer-id' } }));
```

The page opens Settings › Printers and that printer's pop-up, with no job picked and **Save** greyed until one is.
Cancel leaves it not set up: This device lists it as "Choose what it prints", and a tap opens the pop-up again. Once
saved it takes English and 1 copy of each, as picked in the pop-up.

The page has two sections, with no line at the top (owner, 16 Nov 2026):
- **This device:** this device's own printers whose job includes bills and receipts (its receipt printers), on this
  device only, and its printers not set up yet ("Choose what it prints · USB"). A row reads "Bills and receipts only · 1
  copy · USB" (the copies of each bill). None: "No receipt printer", with "This device hasn’t found a printer yet." when
  it has no printer at all ("Printers connect through the Android app." in a web browser).
- **Kitchen printers:** every printer whose job includes KOTs, from any device, the same list on every device. A row
  reads "KOTs only · Backup printer · KOT in Telugu · 1 copy · Wi-Fi". None: "No kitchen printers".

A printer for KOTs, bills and receipts shows in both. Another device's receipt printer (Bills and receipts only) shows
on that device only.

**The printer pop-up** (Update Pack 6, `ST1_printer-jobs`): a tap on a printer, in either section, opens it over the
page. Its name as the title; under it "Settings › Printers · Bluetooth · paired with Handheld 2 · **Connected**" (the
connection, then "paired with" a Bluetooth printer's device or "on" another's, then **Connected** in green or **Not
connected** in red, from `connected`). Then **Printer name**; **What this printer prints**, the three jobs as option
cards with their lines; (not drawn: the settings each printer had before) **KOT language**, on its own row, as every
language choice (owner, 17 Nov 2026): **English**, the region's language (as the QR cards' **Card language**: the
GSTIN, else the state the tablet is in, else the address; none when none tells), **हिन्दी**, then **More languages ▾**,
a list of every other language
to scroll through (each in its own script and in English, the current one ticked); a language picked from it shows on
that chip; then **Copies per KOT** and **Copies per bill** side by side; each greyed while the job leaves it out; **Use as backup printer**, "For the restaurant.
Only printers that print KOTs can be the backup. Event printers back up each other by themselves.", greyed for Bills
and receipts only; for a Bluetooth printer, "Bluetooth works like a cable: the printer belongs to the one device it’s
paired with, and that device is its Printer device."; then **Cancel** and **Save**. Nothing changes until Save; Cancel,
✕, Back or a tap outside it drop the changes. An empty name goes back to the app's.

## The region's language: `RESTRODevice.location.state()`, `restro:location-state`

Every language choice (QR Studio's **Card language**, Settings › Printers' **KOT language**) shows English, the region's
language, Hindi, then **More languages ▾** (owner, 17 Nov 2026). The page finds the region's language from the GSTIN in
Settings › Business details (its state code), else from **the state the tablet is in**, else from the business address
(`regionLanguage()` in `prefs.js`).

- `location.state()`: return the name of the Indian state the tablet is in, in English, as Android's `Geocoder` gives
  it (`Address.getAdminArea()`: `"Telangana"`, `"Tamil Nadu"`, `"West Bengal"`), or `""` while it isn't known. Find it
  from a coarse location (`ACCESS_COARSE_LOCATION`; `FusedLocationProviderClient` at a low-power priority) the first
  time the page asks, asking for the permission then with Android's own prompt; if it is refused, return `""` and don't
  ask again. Keep only the state's name, never the location itself.
- Answer at once with what the app knows (`""` until it is found); when it is found later, dispatch
  `restro:location-state` with `{ state: "Telangana" }`.
- The page asks on load and on `restro:device-ready`, only while no device has found it, and keeps the first state
  found as Business details' `deviceState` (synced, SYNC.md), so every device shows the same languages. The GSTIN, when
  there is one, comes first. Without the method (a web browser) the address is used.

## Messages: `RESTRODevice.recommendedTimeout(ms, hasControls)`

Counter's messages go after 2 s (a confirmation) or 4 s (one with Undo); errors stay. Return Android's
`AccessibilityManager.getRecommendedTimeoutMillis(ms, flags)` (with `FLAG_CONTENT_TEXT`, plus `FLAG_CONTENT_CONTROLS`
when `hasControls` is true), so the "Time to take action" accessibility setting is respected. Return the number
straight away (not a Promise); one shorter than `ms` is not used. Without it the times are as above.

## The bill printer's paper: `RESTRODevice.printer.paperStatus()` and `subscribePaperStatus(callback)`

The Print bill button (Counter) and the Bill / Receipt buttons (Orders) show how much paper the bill printer has left:
the light blue drains from the top as the roll is used; at 20% or less (or when the printer's near-end sensor says so)
the button turns amber (in Orders only the paper left is amber, with an amber edge: Update Pack 4, P07) and Orders
shows "Bill printer paper low · 18% left · keep a new roll ready" once, as it runs low; out of paper (or the cover
open) the button turns red with a "!"; with the printer offline it is grey, crossed out. A tap still prints; when it
doesn't, Orders says why from this status: "Bill printer offline · check its power and cable" with RETRY (C5), or
"Bill printer is out of paper" (C6).

Report it for this device's receipt printer (its own printer whose job includes bills and receipts: Settings › Printers
› This device); a KOTs-only printer is never shown. Each status is plain data, `{ level, state }`: `level` the paper
left, 0–100 (%); `state` one of `"ok"`, `"low"`, `"out"`, `"offline"`.

| Member | Returns | Notes |
| --- | --- | --- |
| `paperStatus()` | `{ level, state }` (or a Promise of it) | Read when the page starts, each time Orders opens, and after each bill |
| `subscribePaperStatus(callback)` | a function that stops it | Call `callback({ level, state })` on every change |

Or dispatch a `restro:printer-paper` window event with the same `detail`. Without any of these the button shows a full
roll.

Work the level out as `PaperEstimator` does (Counter Update 5, `CounterUpdate5.kt`):

- The roll's size is set in the printer's settings (e.g. 80 mm × 50 m). After every print, take off what was printed
  (its lines × the line height, plus the feed and the cut). A **Both** printer counts bills and kitchen tickets.
- Poll the printer's status (ESC/POS `DLE EOT`) every 10 seconds and after every job: near-end means `"low"`, paper-end
  or the cover open `"out"`, no answer `"offline"`.
- Start again at 100% when paper-end was reported and the cover was then opened and closed, or when staff tap **New roll
  fitted** in the printer's settings (or confirm "New paper roll?" in Orders: `printer.newRoll()`, above).

## Back, Home and Recent apps: `RestroSystem.back()`, `.home()`, `.recents()`

RESTRO runs end to end on the 1920 × 1080 panel as the tablet's home app in lock-task (kiosk) mode: hide Android's own
status bar and navigation bar. RESTRO draws its own navigation (Settings › Display › Navigation): **swipe** (the
default: a black pill at the bottom centre; swipe up from the bottom edge for Home, swipe up and hold for Recent apps,
swipe in from the left or right edge for Back) or a **navigation bar** (56 px, black: Back, Home and Recent apps, Back on
the left or the right), with a lock button in both. When Android's gesture navigation still reaches the app first,
forward it: the back gesture (`OnBackPressedCallback`) to `RestroSystem.back()`, Home (`onNewIntent` with
`CATEGORY_HOME`) to `RestroSystem.home()`, and Recent apps to `RestroSystem.recents()`. Each does exactly what RESTRO's
own navigation does.

**The navigation bar and the lock never move** (owner, 12 and 13 Nov 2026). On every screen but the lock screen, the
bar stays at the bottom and the lock in its place (on the bar, or in the swipe mode 16 from the right and 14 from the
bottom). Both stay in view over every app, every pop-up and the keyboard (see The keyboard), so staff can always go back
or lock. How the page does it: the bar sits inside the window on top, because an HTML modal dialog makes everything
outside it untappable. While that window moves or fades as a whole (an app going into its icon, Recent apps going, the
quick controls coming down), the bar waits in its own layer instead (`#system-bar-layer`, in the browser's top layer):
over everything, in its place. In the swipe mode only the lock waits there: the strip keeps the finger, and the handle
goes with the app as before. Nothing for the Android app to do here, except never opening the tablet's own keyboard
(see The keyboard: RESTRO types with its own, which opens above the bar).

Going the other way, the page calls these when the app provides them:

- `goBack()`: when Back has nothing left to do in RESTRO (no keyboard, pop-up or app open, on the first home page).
- `goHome()`: after RESTRO has gone to its home screen.
- `openRecentApps()`: first, whenever Recent apps is asked for. Anything but `false` means the app showed its own
  Recent apps and RESTRO doesn't show its; in kiosk mode leave it out (or return `false`) so RESTRO's own shows.

## Going dark: `RESTRODevice.setScreenDark(on)`

After the idle time in Settings › Display › Navigation (Go dark after, 5 minutes unless changed) the screen locks and goes black;
a double tap wakes it to the PIN pad. The black is the page's own, so it works on every device; call
`setScreenDark(true)` to turn the backlight down to its minimum and `setScreenDark(false)` to bring it back. The power
button still turns the display fully off (see Screen lock above).
