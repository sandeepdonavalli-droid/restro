"""The photo server's addresses (Pack 5's photo security rules). The tablet's calls follow SYNC.md's Cloud API: the base
<endpoint>/v1/restaurants/<restaurantId>, with the device's cloud token (Authorization: Bearer) and X-Restro-Device.
There is no sign-in of its own (owner, 9 Dec 2026): the cloud registers each device's token here when the device signs in
to the restaurant, so every device of the restaurant reaches its Gallery with nothing to set up.

  POST   /v1/internal/devices                           the cloud only (X-Restro-Internal): { restaurantId, name, device,
                                                        token } → a device of the restaurant, with its cloud token
  DELETE /v1/internal/devices                           the cloud only: { restaurantId, device? } → signed out
  GET    /v1/restaurants/<r>/photos                     the Gallery: the rebuilt photos only (R8.3), those in the Deleted
                                                        album too (deletedAt)
  DELETE /v1/restaurants/<r>/photos/<p>                 { user, uses } → to the Deleted album, with where it was used
  POST   /v1/restaurants/<r>/photos/<p>/restore         { user } → out of the Deleted album (its uses, to put it back)
  DELETE /v1/restaurants/<r>/photos/<p>/forever         { user } → deleted forever, from the Deleted album only
  POST   /v1/restaurants/<r>/photos/<p>/edit            { user, rotate, crop, brightness } → the photo, edited
  POST   /v1/restaurants/<r>/photos/batches             { user: { id, name, role }, via: 'phone' | 'device', source:
                                                        'camera' | 'gallery' (a device's) } → a batch; a phone one has
                                                        its one-time link for the QR (R3)
  GET    /v1/restaurants/<r>/photos/batches/<b>         its files, as each is checked (R10)
  DELETE /v1/restaurants/<r>/photos/batches/<b>         closed: the sheet closed on the tablet (R3.2)
  POST   /v1/restaurants/<r>/photos/batches/<b>/files   a photo from the device's camera or gallery (the bytes)

  GET    /v1/up/<r>/<link>                              the phone's page (the QR); its first phone has it (R3.1)
  POST   /v1/up/<r>/<link>/rights                       "I own these photos or have the right to use them." (R3.5)
  POST   /v1/up/<r>/<link>/files                        a photo from the phone (the bytes)
  GET    /v1/up/<r>/<link>/status                       its photos, as each is checked

Rebuilt photos are served from the separate image address (R8), by Caddy (Caddyfile), never from here.

The Gallery (Update Pack 14): a deleted photo stays in the Deleted album for 30 days, then is deleted forever by itself
(checked every hour); an edit is rebuilt by the sandbox like any upload (pipeline.py)."""
import asyncio
import html
import os
import re
import secrets
import threading
import time

from starlette.applications import Starlette
from starlette.middleware import Middleware
from starlette.middleware.base import BaseHTTPMiddleware
from starlette.requests import Request
from starlette.responses import HTMLResponse, JSONResponse, Response
from starlette.routing import Route

from . import checks
from .config import Settings
from .db import DB, now_ms, sha
from .pipeline import Pipeline

HERE = os.path.dirname(os.path.abspath(__file__))
STATIC = {'upload.js': 'text/javascript; charset=utf-8', 'upload.css': 'text/css; charset=utf-8'}
PHONE_CSP = ("default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' blob: data:; connect-src 'self'; "
             "form-action 'none'; base-uri 'none'; frame-ancestors 'none'")
DEVICE_HEADERS = 'Authorization, Content-Type, X-Restro-Device, X-Restro-Protocol'


def error(status, text):
    return JSONResponse({'error': text}, status_code=status)


def create_app(settings=None):
    s = settings or Settings()
    db = DB(s.data)
    pipe = Pipeline(s, db)
    pipe.resume()

    def keep_30_days():
        while True:
            try:
                pipe.purge()
            except Exception as e:  # noqa: BLE001  (tried again in an hour)
                pipe.alert('error', None, f'purge: {e!r}')
            time.sleep(3600)
    if not s.test:
        threading.Thread(target=keep_30_days, daemon=True).start()

    # ---------- headers on everything ----------
    class Headers(BaseHTTPMiddleware):
        async def dispatch(self, request, call_next):
            if request.method == 'OPTIONS' and request.url.path.startswith('/v1/restaurants/'):
                response = Response(status_code=204)
            else:
                response = await call_next(request)
            h = response.headers
            h.setdefault('X-Content-Type-Options', 'nosniff')
            h.setdefault('Referrer-Policy', 'no-referrer')
            h.setdefault('X-Frame-Options', 'DENY')
            h.setdefault('Cache-Control', 'no-store')
            if not s.test:
                h.setdefault('Strict-Transport-Security', 'max-age=31536000')
            origin = request.headers.get('origin')
            if request.url.path.startswith('/v1/restaurants/'):
                if origin and (origin in s.origins or s.test):
                    h['Access-Control-Allow-Origin'] = origin
                    h['Vary'] = 'Origin'
                    h['Access-Control-Allow-Headers'] = DEVICE_HEADERS
                    h['Access-Control-Allow-Methods'] = 'GET, POST, DELETE, OPTIONS'
                    h['Access-Control-Max-Age'] = '600'
            return response

    # ---------- the tablet ----------
    def device(request):
        """The calling device, when its token is good for this restaurant (each restaurant's data apart)."""
        auth = request.headers.get('authorization', '')
        if not auth.startswith('Bearer '):
            return None
        d = db.device_of(auth[7:].strip())
        if not d or d['restaurant'] != request.path_params['rid']:
            return None
        said = request.headers.get('x-restro-device')
        return d if not said or said == d['device'] else None

    def batch_of(request, d):
        b = db.batch(request.path_params['bid'])
        # (only the tablet that opened it sees it: R3.3)
        return b if b and b['restaurant'] == d['restaurant'] and b['device'] == d['device'] else None

    def batch_state(b):
        if b['closed_at']:
            return 'closed'
        return 'expired' if b['expires'] < now_ms() else 'open'

    def batch_json(b):
        files = db.files_of(b['id'])
        done = [f for f in files if f['state'] in ('added', 'failed')]
        return {'id': b['id'], 'via': b['via'], 'state': batch_state(b), 'expiresAt': b['expires'],
                'opened': bool(b['claimed_at']), 'rights': bool(b['rights_at']), 'files': files,
                'counts': {'total': len(files), 'checked': len(done), 'added': sum(f['state'] == 'added' for f in files),
                           'failed': sum(f['state'] == 'failed' for f in files)}}

    def photo_json(p):
        stem = p.get('file') or p['id']
        urls = {name: {'webp': f'{s.image_base}/{stem}-{name}.webp', 'jpg': f'{s.image_base}/{stem}-{name}.jpg'}
                for name in p['variants']}
        out = {'id': p['id'], 'addedAt': p['added'], 'by': p['by_name'], 'w': p['w'], 'h': p['h'], 'urls': urls,
               'source': p.get('source') or 'device', 'editedAt': p.get('edited_at')}
        if p.get('deleted_at'):
            out.update({'deletedAt': p['deleted_at'], 'deletedBy': p.get('deleted_by') or '', 'uses': p.get('uses') or []})
        return out

    # ---------- the cloud registers the restaurant's devices (server to server; never a tablet or a phone) ----------
    def internal_ok(request):
        given = request.headers.get('x-restro-internal', '')
        return bool(s.internal_key) and secrets.compare_digest(given.encode(), s.internal_key.encode())

    async def internal_devices(request):
        if not internal_ok(request):
            await asyncio.sleep(0.5)
            return error(404, 'Not found')
        try:
            body = await request.json()
        except ValueError:
            return error(400, 'Send { restaurantId, device, token }.')
        rid, dev = str(body.get('restaurantId', '')).strip()[:80], str(body.get('device', '')).strip()[:80]
        if not rid or not re.fullmatch(r'[A-Za-z0-9_-]{1,80}', rid):
            return error(400, 'Send { restaurantId, device, token }.')
        if request.method == 'DELETE':
            return JSONResponse({'signedOut': db.revoke_devices(rid, dev or None)})
        token = str(body.get('token', ''))
        if not dev or len(token) < 32:
            return error(400, 'Send { restaurantId, device, token }.')
        if not db.restaurant(rid):
            db.add_restaurant(rid, str(body.get('name') or rid).strip()[:80])
        db.add_device(rid, dev, token)
        return JSONResponse({'ok': True}, status_code=201)

    async def gallery(request):
        d = device(request)
        if not d:
            return error(404, 'Not found')
        return JSONResponse({'photos': [photo_json(p) for p in db.photos_of(d['restaurant'])]})

    # ---------- the Gallery: delete, restore, delete forever, edit (Update Pack 14) ----------
    async def body_of(request):
        try:
            body = await request.json()
        except ValueError:
            return {}
        return body if isinstance(body, dict) else {}

    def who(body):
        u = body.get('user') if isinstance(body.get('user'), dict) else {}
        return {'id': str(u.get('id') or '')[:60], 'name': str(u.get('name') or '')[:60]}

    # (where a photo was used, kept as the tablet says: [{ kind: 'dish' | 'logo' | 'cover' | 'event', id? }])
    def uses_of(body):
        out = []
        for u in body.get('uses') if isinstance(body.get('uses'), list) else []:
            if isinstance(u, dict) and u.get('kind') in ('dish', 'logo', 'cover', 'event', 'event-dish'):
                out.append({k: str(u[k])[:80] for k in ('kind', 'id', 'dish') if u.get(k) is not None})
        return out[:200]

    async def photo_one(request):
        d = device(request)
        p = db.photo(d['restaurant'], request.path_params['pid']) if d else None
        if not p:
            return error(404, 'Not found')
        body = await body_of(request)
        u = who(body)
        if request.method == 'DELETE':
            db.delete_photo(p['id'], u['name'], uses_of(body))
            db.log(restaurant=p['restaurant'], batch=p['batch'], file=p['id'], user_id=u['id'], device=d['device'], result='deleted')
        return JSONResponse({'photo': photo_json(db.photo(p['restaurant'], p['id']))})

    async def photo_restore(request):
        d = device(request)
        p = db.photo(d['restaurant'], request.path_params['pid']) if d else None
        if not p:
            return error(404, 'Not found')
        u = who(await body_of(request))
        before = photo_json(p)
        if p.get('deleted_at'):
            db.restore_photo(p['id'])
            db.log(restaurant=p['restaurant'], batch=p['batch'], file=p['id'], user_id=u['id'], device=d['device'], result='restored')
        return JSONResponse({'photo': photo_json(db.photo(p['restaurant'], p['id'])), 'uses': before.get('uses', [])})

    async def photo_forever(request):
        d = device(request)
        p = db.photo(d['restaurant'], request.path_params['pid']) if d else None
        if not p:
            return error(404, 'Not found')
        if not p.get('deleted_at'):
            return error(409, 'Only a photo in Deleted can be deleted forever.')
        u = who(await body_of(request))
        await asyncio.to_thread(pipe.forget, p, 'Delete forever', u['id'])
        return JSONResponse({'ok': True})

    async def photo_edit(request):
        d = device(request)
        p = db.photo(d['restaurant'], request.path_params['pid']) if d else None
        if not p:
            return error(404, 'Not found')
        if p.get('deleted_at'):
            return error(409, 'Restore the photo first.')
        body = await body_of(request)
        try:
            rotate = int(body.get('rotate') or 0)
            crop = body.get('crop')
            crop = None if crop is None else {k: round(float(crop[k]), 5) for k in ('x', 'y', 'w', 'h')}
            bright = round(float(body.get('brightness') or 0), 3)
        except (TypeError, ValueError, KeyError):
            return error(400, 'Send { rotate, crop, brightness }.')
        if rotate not in (0, 90, 180, 270) or not -1 <= bright <= 1 or (crop and not (
                0 <= crop['x'] < 1 and 0 <= crop['y'] < 1 and 0 < crop['w'] <= 1 and 0 < crop['h'] <= 1
                and crop['x'] + crop['w'] <= 1.0001 and crop['y'] + crop['h'] <= 1.0001)):
            return error(400, 'Send { rotate, crop, brightness }.')
        if not rotate and not bright and (not crop or crop == {'x': 0, 'y': 0, 'w': 1, 'h': 1}):
            return JSONResponse({'photo': photo_json(p)})
        done = await asyncio.to_thread(pipe.edit, p, {'rotate': rotate, 'crop': crop, 'brightness': bright}, who(body))
        if not done:
            return error(422, "The photo couldn't be saved. Try again.")
        return JSONResponse({'photo': photo_json(done)})

    async def new_batch(request):
        d = device(request)
        if not d:
            return error(404, 'Not found')
        try:
            body = await request.json()
        except ValueError:
            return error(400, 'Send { user, via }.')
        user, via = body.get('user') or {}, body.get('via')
        if via not in ('phone', 'device') or not isinstance(user, dict) or not user.get('id'):
            return error(400, 'Send { user, via }.')
        # (who: everyone, no new access levels; the owner defines them once the whole software is built, 9 Dec 2026.
        # Who added each photo is still logged, R9.1)
        r = db.restaurant(d['restaurant'])
        if not r or r['blocked_at']:
            return error(423, 'Adding photos is paused for this restaurant. Please contact us.')   # R9.3
        if db.batches_since(d['restaurant'], now_ms() - 3600_000) >= checks.MAX_BATCHES_HOUR:
            pipe.alert('limit', d['restaurant'], 'an 11th batch in an hour')
            return error(429, 'Too many uploads this hour. Try again later.')        # R4
        bid = secrets.token_hex(12)
        link = secrets.token_urlsafe(16) if via == 'phone' else None   # (128 bits; short, so the QR stays easy to scan)
        minutes = checks.LINK_MINUTES if via == 'phone' else 30
        b = {'id': bid, 'restaurant': d['restaurant'], 'via': via, 'user_id': str(user['id'])[:60],
             'user_name': str(user.get('name') or '')[:60], 'user_role': str(user.get('role') or '')[:20], 'device': d['device'],
             'created': now_ms(), 'expires': now_ms() + minutes * 60_000, 'link_hash': sha(link) if link else None,
             # (Update Pack 14: where the Gallery's photos came from, "Added from")
             'source': 'phone' if via == 'phone' else body.get('source') if body.get('source') in ('camera', 'gallery') else 'device'}
        db.add_batch(b)
        out = {'id': bid, 'via': via, 'expiresAt': b['expires']}
        if link:
            out['link'] = f'{s.app_base}/v1/up/{d["restaurant"]}/{link}'
        return JSONResponse(out, status_code=201)

    async def batch(request):
        d = device(request)
        b = batch_of(request, d) if d else None
        if not b:
            return error(404, 'Not found')
        if request.method == 'DELETE':
            db.close_batch(b['id'])
            b = db.batch(b['id'])
        return JSONResponse(batch_json(b))

    async def take(request, b):
        """One photo's bytes into the quarantine, refused before any processing when over a limit (R4.1), and kept
        only when its own first bytes say it is a JPEG, PNG, WebP or HEIC photo (R6.1, R6.2)."""
        if batch_state(b) != 'open':
            return error(410, 'This upload has ended.')
        r = db.restaurant(b['restaurant'])
        if not r or r['blocked_at']:
            return error(423, 'Adding photos is paused for this restaurant. Please contact us.')
        length = request.headers.get('content-length')
        if length and length.isdigit() and int(length) > checks.MAX_BYTES:
            pipe.alert('limit', b['restaurant'], 'a file over 20 MB')
            return error(413, checks.TOO_LARGE)
        if not db.count_file(b['id'], checks.MAX_FILES):
            pipe.alert('limit', b['restaurant'], 'a 51st photo in a batch')
            return error(409, 'An upload takes 50 photos at most.')
        fid = secrets.token_hex(12)
        path = pipe.path_of(fid)
        size, head, too_big = 0, b'', False
        with open(path, 'wb') as f:
            async for chunk in request.stream():
                size += len(chunk)
                if size > checks.MAX_BYTES:
                    too_big = True
                    break
                if len(head) < 64:
                    head += chunk[:64 - len(head)]
                f.write(chunk)
        if too_big or not size or checks.real_type(head) is None:
            os.remove(path)
            reason = checks.TOO_LARGE if too_big else checks.NOT_A_PHOTO
            db.add_file(fid, b['id'], b['restaurant'], 'failed', reason)
            pipe.record(b, fid, 'refused', 'too-large' if too_big else 'type', reason,
                        {'size': size, 'type': checks.real_type(head)})
            if too_big:
                pipe.alert('limit', b['restaurant'], 'a file over 20 MB')
            return JSONResponse({'id': fid, 'state': 'failed', 'reason': reason}, status_code=202)
        db.add_file(fid, b['id'], b['restaurant'])
        pipe.submit(fid)
        return JSONResponse({'id': fid, 'state': 'waiting', 'reason': None}, status_code=202)

    async def device_file(request):
        d = device(request)
        b = batch_of(request, d) if d else None
        if not b or b['via'] != 'device':
            return error(404, 'Not found')
        return await take(request, b)

    # ---------- the phone (the QR) ----------
    def phone_batch(request):
        """The QR's batch and why it can't be used, if it can't: None, 'used', 'ended', 'unknown'."""
        b = db.batch_by_link(request.path_params['link'])
        if not b or b['via'] != 'phone' or b['restaurant'] != request.path_params['rid']:
            return None, 'unknown'
        if batch_state(b) != 'open':
            return b, 'ended'
        cookie = request.cookies.get(f'rp_{b["id"]}', '')
        if b['claim_hash'] and (not cookie or sha(cookie) != b['claim_hash']):
            return b, 'used'
        return b, None

    def page(title, body, status=200, script=False):
        tail = '<script src="/v1/up/static/upload.js"></script>' if script else ''
        doc = ('<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">'
               f'<meta name="referrer" content="no-referrer"><title>{html.escape(title)}</title><link rel="stylesheet" href="/v1/up/static/upload.css"></head>'
               f'<body>{body}{tail}</body></html>')
        return HTMLResponse(doc, status_code=status, headers={'Content-Security-Policy': PHONE_CSP})

    REFUSED = {'unknown': "This link doesn't work.", 'ended': 'This link has ended.',
               'used': 'This link has already been used on another phone.'}

    async def phone_page(request):
        b, why = phone_batch(request)
        if why:
            return page('Add photos', f'<main class="end"><h1>{REFUSED[why]}</h1><p>Show a new QR on the tablet: '
                                      'Add photos to your Gallery.</p></main>', 410 if why != 'unknown' else 404)
        r = db.restaurant(b['restaurant'])
        res = page('Add photos', f'''<main data-base="/v1/up/{html.escape(b["restaurant"])}/{html.escape(request.path_params["link"])}"
 data-max="{checks.MAX_FILES}" data-rights="{1 if b["rights_at"] else 0}">
<h1>Add photos to {html.escape(r["name"])}'s Gallery</h1>
<p class="sub">Logo photo and dish photos all come from your Gallery.</p>
<label class="rights"><input type="checkbox" id="rights"{" checked disabled" if b["rights_at"] else ""}> <span>I own these photos or have the right to use them.</span></label>
<p class="warn"><b>Use photos you took or own.</b> Photos copied from Google, Zomato or other websites usually belong to someone else. You're responsible for the photos you upload, so stick to your own.</p>
<div class="picks"><label class="pick" id="pick-wrap"><input type="file" id="pick" accept="image/jpeg,image/png,image/webp,image/heic,image/heif" multiple><span>Pick photos</span></label>
<label class="pick cam" id="cam-wrap"><input type="file" id="cam" accept="image/*" capture="environment"><span>Take a photo</span></label></div>
<p class="total" id="total" hidden></p>
<ul class="list" id="list"></ul>
<p class="safe">Every photo is checked before it's added: real photo files only, scanned, rebuilt clean, and checked for inappropriate content.</p>
</main>''', script=True)
        if not b['claim_hash']:
            claim = secrets.token_urlsafe(24)
            db.claim(b['id'], claim, (request.headers.get('user-agent') or '')[:120])
            res.set_cookie(f'rp_{b["id"]}', claim, max_age=checks.LINK_MINUTES * 60, httponly=True, secure=not s.test,
                           samesite='strict', path=f'/v1/up/{b["restaurant"]}/{request.path_params["link"]}')
        return res

    async def phone_rights(request):
        b, why = phone_batch(request)
        if why or not b['claim_hash']:
            return error(410, REFUSED.get(why, REFUSED['used']))
        db.set_rights(b['id'])                                          # R3.5: who (the batch's user), when, which session
        pipe.record(b, None, 'rights', 'rights', None)
        return JSONResponse({'ok': True})

    async def phone_file(request):
        b, why = phone_batch(request)
        if why or not b['claim_hash']:
            return error(410, REFUSED.get(why, REFUSED['used']))
        if not b['rights_at']:
            return error(403, 'Tick "I own these photos or have the right to use them." first.')
        return await take(request, b)

    async def phone_status(request):
        b, why = phone_batch(request)
        if why or not b['claim_hash']:
            return error(410, REFUSED.get(why, REFUSED['used']))
        return JSONResponse({'state': batch_state(b), 'files': [{'id': f['id'], 'state': f['state'], 'reason': f['reason']} for f in db.files_of(b['id'])]})

    async def static(request):
        name = request.path_params['name']
        if name not in STATIC:
            return error(404, 'Not found')
        with open(os.path.join(HERE, 'static', name), 'rb') as f:
            return Response(f.read(), media_type=STATIC[name], headers={'Cache-Control': 'public, max-age=3600'})

    async def health(request):
        return JSONResponse({'ok': True})

    app = Starlette(routes=[
        Route('/health', health),
        Route('/v1/internal/devices', internal_devices, methods=['POST', 'DELETE']),
        Route('/v1/restaurants/{rid}/photos', gallery, methods=['GET']),
        Route('/v1/restaurants/{rid}/photos/{pid:str}/restore', photo_restore, methods=['POST']),
        Route('/v1/restaurants/{rid}/photos/{pid:str}/forever', photo_forever, methods=['DELETE']),
        Route('/v1/restaurants/{rid}/photos/{pid:str}/edit', photo_edit, methods=['POST']),
        Route('/v1/restaurants/{rid}/photos/batches', new_batch, methods=['POST']),
        Route('/v1/restaurants/{rid}/photos/batches/{bid}', batch, methods=['GET', 'DELETE']),
        Route('/v1/restaurants/{rid}/photos/batches/{bid}/files', device_file, methods=['POST']),
        Route('/v1/restaurants/{rid}/photos/{pid:str}', photo_one, methods=['GET', 'DELETE']),
        Route('/v1/up/static/{name}', static),
        Route('/v1/up/{rid}/{link}', phone_page),
        Route('/v1/up/{rid}/{link}/rights', phone_rights, methods=['POST']),
        Route('/v1/up/{rid}/{link}/files', phone_file, methods=['POST']),
        Route('/v1/up/{rid}/{link}/status', phone_status),
    ], middleware=[Middleware(Headers)])
    app.state.db, app.state.pipe, app.state.settings = db, pipe, s
    return app
