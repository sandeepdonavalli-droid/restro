"""The tests Pack 5's photo rules ask for (02_PHOTO-UPLOAD-SECURITY-SPEC, section 11), and more. On a computer:

    cd server/photos && python3 -m unittest discover -s tests -v

They make their own test photos in a temporary folder; none is kept. The scanner and the content check are the
test ones (RESTRO_TEST=1): the EICAR test string is "malware", and a photo with magenta corners is "inappropriate".
The sandbox's worker runs for real, each file in its own process."""
import io
import json
import os
import shutil
import sys
import tempfile
import threading
import time
import unittest
import zlib

HERE = os.path.dirname(os.path.abspath(__file__))
TMP = tempfile.mkdtemp(prefix='restro-photos-')
ENV = {'RESTRO_TEST': '1', 'RESTRO_SCANNER': 'test', 'RESTRO_CONTENT_SAFETY': 'test', 'RESTRO_DATA': f'{TMP}/data',
       'RESTRO_QUARANTINE': f'{TMP}/quarantine', 'RESTRO_PHOTOS': f'{TMP}/photos', 'RESTRO_APP_BASE': 'http://testserver',
       'RESTRO_IMAGE_BASE': 'http://img.test', 'RESTRO_SANDBOX_WAIT': '60', 'RESTRO_INTERNAL_KEY': os.urandom(24).hex()}
os.environ.update(ENV)
sys.path.insert(0, os.path.join(HERE, '..', 'api'))
sys.path.insert(0, os.path.join(HERE, '..', 'sandbox'))

import numpy as np                                    # noqa: E402
import pillow_heif                                    # noqa: E402
from PIL import Image                                 # noqa: E402
from starlette.testclient import TestClient           # noqa: E402

import worker                                         # noqa: E402
from restro_photos import checks                      # noqa: E402
from restro_photos.app import create_app              # noqa: E402
from restro_photos.db import now_ms                   # noqa: E402
from restro_photos.scan import EICAR                  # noqa: E402

pillow_heif.register_heif_opener()
threading.Thread(target=worker.loop, daemon=True).start()     # the sandbox, as on a server
APP = create_app()
DB = APP.state.db
OWNER = {'id': 'st1', 'name': 'Owner', 'role': 'owner'}


# ---------- test photos (made here, never kept) ----------
def photo(w=1200, h=800, seed=1, fmt='JPEG', mode='RGB', **save):
    rng = np.random.default_rng(seed)
    y, x = np.mgrid[0:h, 0:w]
    base = np.stack([(x * 255 // max(1, w - 1)), (y * 255 // max(1, h - 1)), ((x + y) * 127 // max(1, w + h))], -1)
    img = np.clip(base + rng.normal(0, 18, (h, w, 3)), 0, 255).astype(np.uint8)
    im = Image.fromarray(img)
    if mode == 'RGBA':
        im = im.convert('RGBA')
        im.putalpha(Image.fromarray((np.indices((h, w))[1] * 255 // w).astype(np.uint8)))
    out = io.BytesIO()
    im.save(out, fmt, **save)
    return out.getvalue()


def with_exif():
    im = Image.open(io.BytesIO(photo()))
    exif = Image.Exif()
    exif[0x010F] = 'TESTCAMERA-SECRET'                 # Make
    exif[0x9286] = 'GPS-SECRET-PLACE'                  # (a comment, as a stand-in for a place)
    out = io.BytesIO()
    im.save(out, 'JPEG', exif=exif.tobytes(), comment=b'COMMENT-SECRET')
    return out.getvalue()


def magenta_corners():
    im = Image.open(io.BytesIO(photo(seed=7))).convert('RGB')
    w, h = im.size
    for (x0, y0) in ((0, 0), (w - 80, 0), (0, h - 80), (w - 80, h - 80)):
        im.paste((255, 0, 255), (x0, y0, x0 + 80, y0 + 80))
    out = io.BytesIO()
    im.save(out, 'JPEG', quality=95)
    return out.getvalue()


def png_bomb(w=20000, h=20000):
    """A PNG that says it is 400 megapixels: tiny on disk, huge if decoded."""
    def chunk(kind, data):
        return len(data).to_bytes(4, 'big') + kind + data + zlib.crc32(kind + data).to_bytes(4, 'big')
    raw = zlib.compress(b'\0' * (w + 1) * 4)
    return b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', w.to_bytes(4, 'big') + h.to_bytes(4, 'big') + bytes([8, 0, 0, 0, 0])) + \
        chunk(b'IDAT', raw) + chunk(b'IEND', b'')


# ---------- helpers ----------
class Base(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.c = TestClient(APP)
        cls.rid, cls.token = cls.restaurant('Test kitchen')

    @classmethod
    def restaurant(cls, name):
        """A restaurant and its tablet, as the cloud registers them when the tablet signs in to the restaurant."""
        rid, token = 'r' + os.urandom(6).hex(), os.urandom(24).hex()
        r = cls.c.post('/v1/internal/devices', json={'restaurantId': rid, 'name': name, 'device': 'tablet-1', 'token': token},
                       headers={'X-Restro-Internal': ENV['RESTRO_INTERNAL_KEY']})
        assert r.status_code == 201, r.text
        return rid, token

    def h(self, token=None, device='tablet-1'):
        return {'Authorization': f'Bearer {token or self.token}', 'X-Restro-Device': device}

    def batch(self, via='device', user=OWNER, rid=None, token=None):
        return self.c.post(f'/v1/restaurants/{rid or self.rid}/photos/batches', json={'user': user, 'via': via}, headers=self.h(token))

    def send(self, bid, data, rid=None, token=None):
        return self.c.post(f'/v1/restaurants/{rid or self.rid}/photos/batches/{bid}/files', content=data, headers=self.h(token))

    def done(self, bid, rid=None, token=None, wait=90):
        end = time.time() + wait
        while time.time() < end:
            b = self.c.get(f'/v1/restaurants/{rid or self.rid}/photos/batches/{bid}', headers=self.h(token)).json()
            if all(f['state'] in ('added', 'failed') for f in b['files']):
                return b
            time.sleep(0.1)
        self.fail('the checks took too long')

    def one(self, data):
        b = self.batch().json()
        self.send(b['id'], data)
        return self.done(b['id'])['files'][0]

    def assert_clean_quarantine(self):
        q = ENV['RESTRO_QUARANTINE']
        left = [os.path.join(d, f) for d, _, fs in os.walk(q) for f in fs]
        self.assertEqual(left, [], 'nothing of an upload stays in the quarantine')


# ---------- section 11 ----------
class RealPhotos(Base):
    def test_jpeg_png_webp_heic_are_rebuilt(self):
        for fmt, data in (('jpeg', photo()), ('png', photo(fmt='PNG', mode='RGBA')), ('webp', photo(fmt='WEBP', quality=90)),
                          ('heic', photo(fmt='HEIF', quality=90))):
            with self.subTest(fmt=fmt):
                f = self.one(data)
                self.assertEqual(f['state'], 'added', f)
                names = [n for n in os.listdir(ENV['RESTRO_PHOTOS']) if n.startswith(f['photo'])]
                self.assertEqual(len(names), 12)          # 1600, 800, 400, 2 squares, a banner: WebP and JPEG each
                for n in names:
                    im = Image.open(os.path.join(ENV['RESTRO_PHOTOS'], n))
                    self.assertIn(im.format, ('WEBP', 'JPEG'))
                    self.assertNotIn('exif', im.info)
                    self.assertNotIn('icc_profile', im.info)
        self.assert_clean_quarantine()

    def test_metadata_is_gone(self):
        f = self.one(with_exif())
        self.assertEqual(f['state'], 'added')
        for n in os.listdir(ENV['RESTRO_PHOTOS']):
            if n.startswith(f['photo']):
                with open(os.path.join(ENV['RESTRO_PHOTOS'], n), 'rb') as rf:
                    data = rf.read()
                for secret in (b'TESTCAMERA-SECRET', b'GPS-SECRET-PLACE', b'COMMENT-SECRET', b'Exif'):
                    self.assertNotIn(secret, data, n)

    def test_gallery_lists_rebuilt_photos_at_the_image_address(self):
        f = self.one(photo(seed=3))
        g = self.c.get(f'/v1/restaurants/{self.rid}/photos', headers=self.h()).json()['photos']
        mine = [p for p in g if p['id'] == f['photo']][0]
        self.assertTrue(mine['urls']['800']['webp'].startswith('http://img.test/'))
        self.assertEqual(mine['by'], 'Owner')


class WrongTypes(Base):
    def test_disguised_not_a_photo(self):
        b = self.batch().json()
        r = self.send(b['id'], b'just some text, saved as photo.jpg ' * 20)
        self.assertEqual(r.json()['state'], 'failed')
        self.assertEqual(r.json()['reason'], checks.NOT_A_PHOTO)
        self.assert_clean_quarantine()

    def test_svg_pdf_gif_refused(self):
        gif = io.BytesIO()
        Image.new('RGB', (10, 10)).save(gif, 'GIF')
        for name, data in (('svg', b'<?xml version="1.0"?><svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>'),
                           ('pdf', b'%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF'), ('gif', gif.getvalue())):
            with self.subTest(name=name):
                b = self.batch().json()
                r = self.send(b['id'], data).json()
                self.assertEqual((r['state'], r['reason']), ('failed', checks.NOT_A_PHOTO))
        self.assert_clean_quarantine()

    def test_polyglot_rebuilt_without_the_hidden_part(self):
        payload = b'<script>alert("hidden")</script>PK\x03\x04ZIPPED-SECRET-PAYLOAD'
        f = self.one(photo(seed=5) + payload)
        self.assertEqual(f['state'], 'added')
        for n in os.listdir(ENV['RESTRO_PHOTOS']):
            if n.startswith(f['photo']):
                with open(os.path.join(ENV['RESTRO_PHOTOS'], n), 'rb') as rf:
                    data = rf.read()
                self.assertNotIn(b'<script>', data)
                self.assertNotIn(b'ZIPPED-SECRET-PAYLOAD', data)

    def test_bomb_refused_before_decoding(self):
        start = time.time()
        f = self.one(png_bomb())
        self.assertEqual((f['state'], f['reason']), ('failed', checks.TOO_LARGE))
        self.assertLess(time.time() - start, 20)
        self.assert_clean_quarantine()

    def test_too_wide(self):
        f = self.one(photo(w=8100, h=60))
        self.assertEqual((f['state'], f['reason']), ('failed', checks.TOO_LARGE))

    def test_mismatch_rejected_and_both_deleted(self):
        before = set(os.listdir(ENV['RESTRO_PHOTOS']))
        f = self.one(photo(seed=9) + b'RESTRO-TEST-MISMATCH')
        self.assertEqual((f['state'], f['reason']), ('failed', checks.UNREADABLE))
        self.assertEqual(set(os.listdir(ENV['RESTRO_PHOTOS'])), before)
        self.assert_clean_quarantine()
        why = DB.one('SELECT why FROM log WHERE file = ?', (f['id'],))['why']
        self.assertEqual(why, 'mismatch')


class Checks(Base):
    def test_content_flagged_rejected_without_saying_why(self):
        f = self.one(magenta_corners())
        self.assertEqual((f['state'], f['reason']), ('failed', checks.CANT_USE))
        self.assert_clean_quarantine()

    def test_malware_rejected_without_saying_why(self):
        rid, token = self.restaurant('Scan kitchen')
        b = self.batch(rid=rid, token=token).json()
        self.send(b['id'], photo(seed=2) + EICAR, rid=rid, token=token)
        f = self.done(b['id'], rid=rid, token=token)['files'][0]
        self.assertEqual((f['state'], f['reason']), ('failed', checks.CANT_USE))
        self.assertEqual(DB.one('SELECT why FROM log WHERE file = ?', (f['id'],))['why'], 'malware')

    def test_three_bad_files_block_the_restaurant(self):
        rid, token = self.restaurant('Block kitchen')
        b = self.batch(rid=rid, token=token).json()
        for seed in (11, 12, 13):
            self.send(b['id'], photo(seed=seed) + EICAR, rid=rid, token=token)
        self.done(b['id'], rid=rid, token=token)
        self.assertTrue(DB.restaurant(rid)['blocked_at'])
        self.assertEqual(self.batch(rid=rid, token=token).status_code, 423)
        DB.unblock(rid)
        self.assertEqual(self.batch(rid=rid, token=token).status_code, 201)

    def test_every_upload_is_logged(self):
        f = self.one(photo(seed=21))
        e = DB.one('SELECT * FROM log WHERE file = ?', (f['id'],))
        self.assertEqual((e['result'], e['type'], e['user_id'], e['device']), ('added', 'jpeg', 'st1', 'tablet-1'))
        self.assertEqual(len(e['sha256']), 64)
        self.assertTrue(e['size'] > 0)


class Who(Base):
    def test_everyone_for_now_and_who_is_kept(self):
        # (owner, 9 Dec 2026: anybody adds photos, no new access levels until the owner defines them; who did it is kept)
        for user in ({'id': 's9', 'name': 'Server', 'role': 'server'}, {'id': 'm1', 'name': 'Manager', 'role': 'manager'},
                     {'id': 'device:d1', 'name': 'Tablet 1', 'role': 'device'}):
            r = self.batch(user=user)
            self.assertEqual(r.status_code, 201, user)
            row = DB.batch(r.json()['id'])
            self.assertEqual((row['user_id'], row['user_name'], row['user_role']), (user['id'], user['name'], user['role']))
        self.assertEqual(self.batch(user={'name': 'No id'}).status_code, 400)

    def test_bad_token_and_other_restaurant(self):
        self.assertEqual(self.c.get(f'/v1/restaurants/{self.rid}/photos', headers=self.h('nope')).status_code, 404)
        rid2, token2 = self.restaurant('Other kitchen')
        self.assertEqual(self.c.get(f'/v1/restaurants/{self.rid}/photos', headers=self.h(token2)).status_code, 404)
        b = self.batch().json()
        self.assertEqual(self.c.get(f'/v1/restaurants/{rid2}/photos/batches/{b["id"]}', headers=self.h(token2)).status_code, 404)

    def test_devices_come_from_the_cloud_only(self):
        # (no sign-in of its own: only the cloud's key registers a device; a wrong or missing key is "not found")
        body = {'restaurantId': 'r' + os.urandom(6).hex(), 'device': 't', 'token': os.urandom(24).hex()}
        self.assertEqual(self.c.post('/v1/internal/devices', json=body).status_code, 404)
        self.assertEqual(self.c.post('/v1/internal/devices', json=body, headers={'X-Restro-Internal': 'wrong'}).status_code, 404)
        self.assertEqual(self.c.post('/v1/sign-in', json={'code': 'ABCDE-23456', 'device': 't'}).status_code in (404, 405), True)
        ok = self.c.post('/v1/internal/devices', json=body, headers={'X-Restro-Internal': ENV['RESTRO_INTERNAL_KEY']})
        self.assertEqual(ok.status_code, 201)
        self.assertEqual(self.c.get(f'/v1/restaurants/{body["restaurantId"]}/photos', headers=self.h(body['token'], 't')).status_code, 200)
        # (the device signed out of the restaurant: its token stops working)
        out = self.c.request('DELETE', '/v1/internal/devices', json={'restaurantId': body['restaurantId'], 'device': 't'},
                             headers={'X-Restro-Internal': ENV['RESTRO_INTERNAL_KEY']})
        self.assertEqual(out.status_code, 200)
        self.assertEqual(self.c.get(f'/v1/restaurants/{body["restaurantId"]}/photos', headers=self.h(body['token'], 't')).status_code, 404)


class PhoneLink(Base):
    def link(self):
        b = self.batch(via='phone').json()
        self.assertTrue(b['link'].startswith('http://testserver/v1/up/'))
        return b, b['link'][len('http://testserver'):]

    def test_page_upload_and_progress(self):
        b, path = self.link()
        phone = TestClient(APP)
        page = phone.get(path)
        self.assertEqual(page.status_code, 200)
        self.assertIn("script-src 'self'", page.headers['content-security-policy'])
        self.assertNotIn('<script>', page.text.replace('<script src="/v1/up/static/upload.js"></script>', ''))
        self.assertEqual(phone.post(path + '/files', content=photo()).status_code, 403)     # the rights tick first
        self.assertEqual(phone.post(path + '/rights').status_code, 200)
        self.assertTrue(DB.batch(b['id'])['rights_at'])
        r = phone.post(path + '/files', content=photo(seed=31)).json()
        self.assertEqual(r['state'], 'waiting')
        f = self.done(b['id'])['files'][0]
        self.assertEqual(f['state'], 'added')
        self.assertEqual(phone.get(path + '/status').json()['files'][0]['state'], 'added')

    def test_reused_link_refused(self):
        b, path = self.link()
        self.assertEqual(TestClient(APP).get(path).status_code, 200)
        other = TestClient(APP)
        self.assertEqual(other.get(path).status_code, 410)
        self.assertEqual(other.post(path + '/rights').status_code, 410)

    def test_expired_link_refused(self):
        b, path = self.link()
        DB.run('UPDATE batches SET expires = ? WHERE id = ?', (now_ms() - 1, b['id']))
        self.assertEqual(TestClient(APP).get(path).status_code, 410)

    def test_closed_on_the_tablet_refused(self):
        b, path = self.link()
        phone = TestClient(APP)
        phone.get(path)
        self.c.delete(f'/v1/restaurants/{self.rid}/photos/batches/{b["id"]}', headers=self.h())
        self.assertEqual(phone.post(path + '/rights').status_code, 410)

    def test_other_restaurant_or_user_refused(self):
        b, path = self.link()
        rid2, _ = self.restaurant('Elsewhere')
        self.assertEqual(TestClient(APP).get(path.replace(self.rid, rid2)).status_code, 404)
        self.assertEqual(TestClient(APP).get(path[:-3] + 'xyz').status_code, 404)

    def test_expires_in_ten_minutes(self):
        b, _ = self.link()
        self.assertAlmostEqual((b['expiresAt'] - now_ms()) / 60000, 10, delta=0.1)


class Limits(Base):
    def test_51st_photo_refused(self):
        b = self.batch().json()
        DB.run('UPDATE batches SET files = 50 WHERE id = ?', (b['id'],))
        self.assertEqual(self.send(b['id'], photo()).status_code, 409)

    def test_11th_batch_in_an_hour_refused(self):
        rid, token = self.restaurant('Busy kitchen')
        for _ in range(10):
            self.assertEqual(self.batch(rid=rid, token=token).status_code, 201)
        self.assertEqual(self.batch(rid=rid, token=token).status_code, 429)

    def test_over_20_mb_refused(self):
        b = self.batch().json()
        big = b'\xff\xd8\xff\xe0' + os.urandom(checks.MAX_BYTES)
        r = self.send(b['id'], big)
        self.assertEqual(r.status_code, 413)
        self.assert_clean_quarantine()


class Storage(Base):
    def test_no_original_anywhere(self):
        f = self.one(with_exif())
        self.assertEqual(f['state'], 'added')
        self.assert_clean_quarantine()
        for d, _, fs in os.walk(ENV['RESTRO_DATA']):
            for n in fs:
                with open(os.path.join(d, n), 'rb') as rf:
                    self.assertNotIn(b'TESTCAMERA-SECRET', rf.read(), n)


class Server(unittest.TestCase):
    """The server refuses to start without what the rules need, and speaks clamd's INSTREAM correctly."""
    def test_fail_closed_settings(self):
        from restro_photos.config import Settings, SettingsError
        good = {'RESTRO_APP_BASE': 'https://api.example.com', 'RESTRO_IMAGE_BASE': 'https://img.example.com',
                'RESTRO_CONTENT_SAFETY': 'rekognition', 'RESTRO_SCANNER': 'clamd', 'RESTRO_INTERNAL_KEY': 'k' * 40}
        Settings(good)
        for bad in ({'RESTRO_APP_BASE': 'http://api.example.com'}, {'RESTRO_IMAGE_BASE': 'https://api.example.com'},
                    {'RESTRO_CONTENT_SAFETY': ''}, {'RESTRO_CONTENT_SAFETY': 'test'}, {'RESTRO_SCANNER': 'test'},
                    {'RESTRO_INTERNAL_KEY': ''}, {'RESTRO_INTERNAL_KEY': 'short'}):
            with self.subTest(bad=bad), self.assertRaises(SettingsError):
                Settings({**good, **bad})

    def test_clamd_instream(self):
        import socket
        import struct
        from restro_photos.scan import clamd_scan, ScannerDown
        srv = socket.socket()
        srv.bind(('127.0.0.1', 0))
        srv.listen(4)
        port = srv.getsockname()[1]

        def serve():
            for _ in range(2):
                conn, _ = srv.accept()
                with conn:
                    data = b''
                    while not data.startswith(b'zINSTREAM\0') or len(data) < 10:
                        data += conn.recv(65536)
                    body, rest = b'', data[10:]
                    while True:
                        while len(rest) < 4:
                            rest += conn.recv(65536)
                        n = struct.unpack('!L', rest[:4])[0]
                        rest = rest[4:]
                        if n == 0:
                            break
                        while len(rest) < n:
                            rest += conn.recv(65536)
                        body, rest = body + rest[:n], rest[n:]
                    conn.sendall(b'stream: Eicar-Test-Signature FOUND\0' if EICAR in body else b'stream: OK\0')
        threading.Thread(target=serve, daemon=True).start()
        clean_path, bad_path = os.path.join(TMP, 'clean.bin'), os.path.join(TMP, 'bad.bin')
        with open(clean_path, 'wb') as f:
            f.write(photo() * 3)
        with open(bad_path, 'wb') as f:
            f.write(photo() + EICAR)
        self.assertTrue(clamd_scan(clean_path, '127.0.0.1', port))
        self.assertFalse(clamd_scan(bad_path, '127.0.0.1', port))
        srv.close()
        with self.assertRaises(ScannerDown):
            clamd_scan(clean_path, '127.0.0.1', port, timeout=2)


# ---------- the Gallery app (Update Pack 14): where photos came from, Deleted, Restore, Delete forever, Edit ----------
class Gallery(Base):
    def url(self, path=''):
        return f'/v1/restaurants/{self.rid}/photos{path}'

    def listed(self, pid):
        g = self.c.get(self.url(), headers=self.h()).json()['photos']
        return next((p for p in g if p['id'] == pid), None)

    def files(self, p):
        return sorted(n for n in os.listdir(ENV['RESTRO_PHOTOS']) if any(n == u.rsplit('/', 1)[1] for v in p['urls'].values() for u in v.values()))

    def added(self, seed, source=None, w=1200, h=800):
        b = self.c.post(self.url('/batches'), json={'user': OWNER, 'via': 'device', **({'source': source} if source else {})}, headers=self.h()).json()
        self.send(b['id'], photo(w=w, h=h, seed=seed))
        f = self.done(b['id'])['files'][0]
        self.assertEqual(f['state'], 'added', f)
        return self.listed(f['photo'])

    def test_where_each_photo_came_from(self):
        self.assertEqual(self.added(21, 'camera')['source'], 'camera')
        self.assertEqual(self.added(22, 'gallery')['source'], 'gallery')
        self.assertEqual(self.added(23)['source'], 'device')
        b = self.batch('phone').json()
        self.assertEqual(DB.batch(b['id'])['source'], 'phone')

    def test_delete_restore_and_delete_forever(self):
        p = self.added(24)
        uses = [{'kind': 'dish', 'id': 'd12'}, {'kind': 'cover'}]
        r = self.c.request('DELETE', self.url(f'/{p["id"]}'), json={'user': OWNER, 'uses': uses}, headers=self.h())
        self.assertEqual(r.status_code, 200, r.text)
        d = self.listed(p['id'])
        self.assertTrue(d['deletedAt'])
        self.assertEqual(d['uses'], uses)
        self.assertEqual(d['deletedBy'], 'Owner')
        self.assertEqual(len(self.files(d)), 12, 'kept for 30 days: still shown in Deleted')
        r = self.c.post(self.url(f'/{p["id"]}/restore'), json={'user': OWNER}, headers=self.h()).json()
        self.assertEqual(r['uses'], uses)
        self.assertNotIn('deletedAt', self.listed(p['id']))
        r = self.c.request('DELETE', self.url(f'/{p["id"]}/forever'), json={'user': OWNER}, headers=self.h())
        self.assertEqual(r.status_code, 409, 'only from the Deleted album')
        self.c.request('DELETE', self.url(f'/{p["id"]}'), json={'user': OWNER, 'uses': []}, headers=self.h())
        names = self.files(self.listed(p['id']))
        r = self.c.request('DELETE', self.url(f'/{p["id"]}/forever'), json={'user': OWNER}, headers=self.h())
        self.assertEqual(r.status_code, 200)
        self.assertIsNone(self.listed(p['id']))
        for n in names:
            self.assertFalse(os.path.exists(os.path.join(ENV['RESTRO_PHOTOS'], n)), n)

    def test_deleted_forever_after_30_days(self):
        old, recent = self.added(25), self.added(26)
        for p in (old, recent):
            self.c.request('DELETE', self.url(f'/{p["id"]}'), json={'user': OWNER, 'uses': []}, headers=self.h())
        DB.run('UPDATE photos SET deleted_at = ? WHERE id = ?', (now_ms() - 31 * 24 * 3600_000, old['id']))
        DB.run('UPDATE photos SET deleted_at = ? WHERE id = ?', (now_ms() - 29 * 24 * 3600_000, recent['id']))
        names = self.files(self.listed(old['id']))
        self.assertGreaterEqual(APP.state.pipe.purge(), 1)
        self.assertIsNone(self.listed(old['id']))
        self.assertIsNotNone(self.listed(recent['id']), '29 days: still in Deleted')
        for n in names:
            self.assertFalse(os.path.exists(os.path.join(ENV['RESTRO_PHOTOS'], n)), n)

    def test_edit_turn_crop_and_brightness(self):
        p = self.added(27, w=1200, h=800)
        before = self.files(p)
        r = self.c.post(self.url(f'/{p["id"]}/edit'), json={'user': OWNER, 'rotate': 90}, headers=self.h())
        self.assertEqual(r.status_code, 200, r.text)
        e = r.json()['photo']
        self.assertEqual((e['w'], e['h']), (800, 1200), 'turned right')
        self.assertEqual(e['id'], p['id'], 'the same photo, so everything that uses it keeps it')
        self.assertNotEqual(e['urls']['800']['webp'], p['urls']['800']['webp'], 'at a new address')
        self.assertEqual(len(self.files(e)), 12)
        for n in before:
            self.assertFalse(os.path.exists(os.path.join(ENV['RESTRO_PHOTOS'], n)), 'the old files go')
        r = self.c.post(self.url(f'/{p["id"]}/edit'), json={'user': OWNER, 'crop': {'x': 0, 'y': 0.25, 'w': 1, 'h': 0.5}, 'brightness': 0.4}, headers=self.h())
        e2 = r.json()['photo']
        self.assertEqual(r.status_code, 200, r.text)
        self.assertAlmostEqual(e2['w'] / e2['h'], 4 / 3, delta=0.02, msg='cropped 4:3')
        im = Image.open(os.path.join(ENV['RESTRO_PHOTOS'], e2['urls']['1600']['webp'].rsplit('/', 1)[1]))
        self.assertNotIn('exif', im.info)
        self.assert_clean_quarantine()

    def test_edit_refuses_what_it_cant_do(self):
        p = self.added(28)
        for bad in ({'rotate': 45}, {'brightness': 3}, {'crop': {'x': 0.5, 'y': 0, 'w': 0.9, 'h': 1}}, {'crop': {'x': 'a'}}):
            with self.subTest(bad=bad):
                r = self.c.post(self.url(f'/{p["id"]}/edit'), json={'user': OWNER, **bad}, headers=self.h())
                self.assertEqual(r.status_code, 400, r.text)
        self.c.request('DELETE', self.url(f'/{p["id"]}'), json={'user': OWNER, 'uses': []}, headers=self.h())
        r = self.c.post(self.url(f'/{p["id"]}/edit'), json={'user': OWNER, 'rotate': 90}, headers=self.h())
        self.assertEqual(r.status_code, 409)

    def test_another_restaurants_photo_is_not_found(self):
        p = self.added(29)
        rid2, token2 = self.restaurant('Another kitchen')
        for method, path in (('DELETE', ''), ('POST', '/restore'), ('DELETE', '/forever'), ('POST', '/edit')):
            r = self.c.request(method, f'/v1/restaurants/{rid2}/photos/{p["id"]}{path}', json={'user': OWNER, 'rotate': 90}, headers=self.h(token2))
            self.assertEqual(r.status_code, 404, (method, path))
        self.assertNotIn('deletedAt', self.listed(p['id']))


def tearDownModule():
    shutil.rmtree(TMP, ignore_errors=True)


if __name__ == '__main__':
    unittest.main()
