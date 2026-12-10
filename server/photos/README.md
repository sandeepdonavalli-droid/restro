# RESTRO photo server

The Gallery's photos: the logo photo and dish photos (QR Studio › Menu design, and events' dishes). Every photo is
checked as **Pack 5's photo security rules** say (`02_PHOTO-UPLOAD-SECURITY-SPEC.md`, decided by the owner on 11 Nov
2026). Nothing in this folder holds a password, key or token: they are set on the server only (`.env`, never
committed).

**No sign-in of its own** (owner, 9 Dec 2026): every device of the restaurant reaches its Gallery through the
restaurant's cloud sign-in, the one sync uses. When a device signs in to the restaurant, the cloud gives it its token
and registers the same token here (`POST /v1/internal/devices`, with the cloud's key, `X-Restro-Internal`). Nothing is
set up on any device, and staff never see a server address or a code.

## What it does, rule by rule

| Rule | Where |
|---|---|
| R1 Ways in: the phone by QR, the tablet's camera and gallery. No upload on the web dashboard | `app.py` (`/v1/up/…` for the phone, `…/photos/batches/<b>/files` for the tablet) |
| R2 Who adds photos: everyone, no new access levels (the owner defines them once the whole software is built, 9 Dec 2026; the ones already live stay as they are); who added each is logged | `app.py` |
| R3 The phone link: works once (the first phone has it), 10 minutes, one restaurant / person / tablet, HTTPS only, no outside scripts, the rights tick recorded | `app.py`, `static/upload.js`, `Caddyfile` |
| R4 20 MB a file, 50 a batch, 10 batches an hour, 40 MP and 8,000 px, refused before processing | `checks.py`, `app.py`, `sandbox/rebuild.py` |
| R5 Quarantine: its own store (in memory, never executable, never served, never backed up), seen only by the API and the sandbox | `docker-compose.yml` (`quarantine`) |
| R6.1–6.2 The real type from the file's bytes: JPEG, PNG, WebP, HEIC only | `checks.py` |
| R6.3 Malware scan: ClamAV, kept up to date by itself | `scan.py`, the `clamav` service |
| R6.4 Opened only in the sandbox: no network, read-only, memory / CPU / time limits, a fresh process for each file | `sandbox/worker.py`, `docker-compose.yml` |
| R6.5 Inappropriate-content check (Amazon Rekognition or Azure Content Safety), on the rebuilt photo | `safety.py` |
| R7 Rebuilt from its pixels (WebP and JPEG, sRGB; 1600 / 800 / 400 px, square and banner), every bit of metadata gone, cross-checked (shape ± 1 %, SSIM ≥ 0.95, perceptual hash), the upload deleted at once, pass or fail | `sandbox/rebuild.py`, `sandbox/worker.py`, `pipeline.py` |
| R8 Served from a separate address with random names and strict headers, no listing | `Caddyfile` |
| R9 Every upload logged; alerts; 3 malicious or flagged files in 24 hours block the restaurant until unblocked by hand | `pipeline.py`, `admin.py` |
| R10 What the owner sees: each photo as it is checked; only "Not a photo file", "Too large", "Photo couldn't be read" or "This photo can't be used" | `checks.py`, `app.py` |
| R11 The tests | `tests/test_photos.py` (34 tests) |
| The Gallery app (Update Pack 14): where each photo came from (Phone (QR), Camera, Device gallery); the Deleted album, kept 30 days with where each photo was used, then deleted forever by itself (every hour); Restore; Delete forever; Edit (Crop, Rotate, Brightness), rebuilt by the sandbox from the photo's own largest rebuilt file under a new random name, the old files gone. An edit isn't scanned or content-checked again: it's made from a photo that already passed | `app.py`, `pipeline.py`, `db.py`, `sandbox/rebuild.py` |

## What you need

- **A Linux server** on your cloud account (for example 2 CPUs, 4 GB memory, 40 GB disk) with Docker.
- **Two web addresses** pointing at it, for example `photos-api.yourdomain.com` (the app) and `photos-img.yourdomain.com`
  (the photos). The certificates come by themselves (Caddy).
- **The content check:** an Amazon Web Services account with Rekognition (a key for this server only, allowed only
  `rekognition:DetectModerationLabels`), or an Azure Content Safety resource.
- **The cloud's key** (`RESTRO_INTERNAL_KEY`): 32 or more random characters, the same on the cloud, which uses it to
  register the restaurant's devices here.

## Start it

```
cd server/photos
cp .env.example .env        # then fill it in, on the server only
docker compose up -d --build
```

Devices then come from the cloud by themselves. For a test before the cloud is there, add a device by hand; its
token goes into that device's cloud sign-in (`RestroSync.configureCloud({ endpoint, restaurantId, token, photos })`,
SYNC.md):

```
docker compose exec api python3 -m restro_photos.admin add-device <restaurantId> <device> "‹restaurant name›"
```

## Our team's commands

```
docker compose exec api python3 -m restro_photos.admin blocked
docker compose exec api python3 -m restro_photos.admin log <restaurantId> 50
docker compose exec api python3 -m restro_photos.admin unblock <restaurantId>
docker compose exec api python3 -m restro_photos.admin revoke <restaurantId> [<device>]
docker compose exec api python3 -m restro_photos.admin add-device <restaurantId> <device> ["‹restaurant name›"]
```

## Keep it safe

- **Patching (R9.4):** `docker compose pull && docker compose up -d --build` at least monthly, and within 72 hours of a
  security fix to Pillow, pillow-heif, libheif or ClamAV. ClamAV updates its own virus list.
- **Backups:** the `data` and `photos` volumes only. The quarantine is in memory and is never backed up (R7.6).
- **Alerts (R9.2):** set `RESTRO_ALERT_WEBHOOK` to receive them; they are also in `docker compose logs api`.
- **Before launch (R9.5):** an outside security test of the whole upload path.
- **The tablets (R1):** the RESTRO Android app keeps file downloads, USB file transfer and Bluetooth file sharing off
  (ANDROID-BRIDGE.md).

## On a computer (development)

```
pip install -r api/requirements.txt -r sandbox/requirements.txt httpx
python3 -m unittest discover -s tests -v
```
