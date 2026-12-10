"""The photo server's records: restaurants and their devices, the batches (a phone QR's session or a device's upload),
each uploaded file's progress, the rebuilt photos, and the log (R7.6, R9.1). SQLite, one file under RESTRO_DATA.
Device tokens, sign-in codes and phone links are kept only as SHA-256 hashes."""
import hashlib
import json
import os
import sqlite3
import threading
import time

SCHEMA = """
CREATE TABLE IF NOT EXISTS restaurants (id TEXT PRIMARY KEY, name TEXT NOT NULL, created INTEGER NOT NULL,
  blocked_at INTEGER, blocked_why TEXT);
CREATE TABLE IF NOT EXISTS devices (token_hash TEXT PRIMARY KEY, restaurant TEXT NOT NULL, device TEXT NOT NULL,
  created INTEGER NOT NULL, revoked_at INTEGER);
CREATE TABLE IF NOT EXISTS sign_in_codes (code_hash TEXT PRIMARY KEY, restaurant TEXT NOT NULL, expires INTEGER NOT NULL,
  used_at INTEGER);
CREATE TABLE IF NOT EXISTS batches (id TEXT PRIMARY KEY, restaurant TEXT NOT NULL, via TEXT NOT NULL,
  user_id TEXT NOT NULL, user_name TEXT NOT NULL, user_role TEXT NOT NULL, device TEXT NOT NULL,
  created INTEGER NOT NULL, expires INTEGER NOT NULL, closed_at INTEGER,
  link_hash TEXT UNIQUE, claim_hash TEXT, claimed_at INTEGER, phone TEXT,
  rights_at INTEGER, files INTEGER NOT NULL DEFAULT 0);
CREATE INDEX IF NOT EXISTS batches_by_restaurant ON batches (restaurant, created);
CREATE TABLE IF NOT EXISTS files (id TEXT PRIMARY KEY, batch TEXT NOT NULL, restaurant TEXT NOT NULL,
  state TEXT NOT NULL, reason TEXT, photo TEXT, created INTEGER NOT NULL, done INTEGER);
CREATE INDEX IF NOT EXISTS files_by_batch ON files (batch, created);
CREATE TABLE IF NOT EXISTS photos (id TEXT PRIMARY KEY, restaurant TEXT NOT NULL, batch TEXT NOT NULL,
  added INTEGER NOT NULL, by_id TEXT NOT NULL, by_name TEXT NOT NULL, w INTEGER NOT NULL, h INTEGER NOT NULL,
  variants TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS photos_by_restaurant ON photos (restaurant, added);
CREATE TABLE IF NOT EXISTS log (n INTEGER PRIMARY KEY AUTOINCREMENT, at INTEGER NOT NULL, restaurant TEXT NOT NULL,
  batch TEXT, file TEXT, user_id TEXT, device TEXT, phone TEXT, sha256 TEXT, size INTEGER, type TEXT,
  result TEXT NOT NULL, why TEXT, reason TEXT);
CREATE INDEX IF NOT EXISTS log_by_restaurant ON log (restaurant, at);
"""


def sha(text):
    return hashlib.sha256(text.encode('utf-8')).hexdigest()


def now_ms():
    return int(time.time() * 1000)


class DB:
    def __init__(self, folder):
        os.makedirs(folder, exist_ok=True)
        self.lock = threading.RLock()
        self.cx = sqlite3.connect(os.path.join(folder, 'photos.db'), check_same_thread=False, isolation_level=None)
        self.cx.row_factory = sqlite3.Row
        self.cx.execute('PRAGMA journal_mode=WAL')
        self.cx.execute('PRAGMA foreign_keys=ON')
        self.cx.executescript(SCHEMA)

    def q(self, sql, args=()):
        with self.lock:
            return [dict(r) for r in self.cx.execute(sql, args).fetchall()]

    def one(self, sql, args=()):
        rows = self.q(sql, args)
        return rows[0] if rows else None

    def run(self, sql, args=()):
        with self.lock:
            return self.cx.execute(sql, args).rowcount

    # ---------- restaurants and their devices ----------
    def restaurant(self, rid):
        return self.one('SELECT * FROM restaurants WHERE id = ?', (rid,))

    def add_restaurant(self, rid, name):
        self.run('INSERT INTO restaurants (id, name, created) VALUES (?, ?, ?)', (rid, name, now_ms()))

    def add_sign_in_code(self, rid, code, hours=24):
        self.run('INSERT INTO sign_in_codes (code_hash, restaurant, expires) VALUES (?, ?, ?)',
                 (sha(code), rid, now_ms() + hours * 3600_000))

    def use_sign_in_code(self, code):
        """A sign-in code works once, before it expires: its restaurant, or None."""
        with self.lock:
            row = self.one('SELECT * FROM sign_in_codes WHERE code_hash = ?', (sha(code),))
            if not row or row['used_at'] or row['expires'] < now_ms():
                return None
            self.run('UPDATE sign_in_codes SET used_at = ? WHERE code_hash = ?', (now_ms(), row['code_hash']))
            return row['restaurant']

    def add_device(self, rid, device, token):
        self.run('INSERT INTO devices (token_hash, restaurant, device, created) VALUES (?, ?, ?, ?)',
                 (sha(token), rid, device, now_ms()))

    def device_of(self, token):
        return self.one('SELECT * FROM devices WHERE token_hash = ? AND revoked_at IS NULL', (sha(token),))

    def revoke_devices(self, rid, device=None):
        if device:
            return self.run('UPDATE devices SET revoked_at = ? WHERE restaurant = ? AND device = ?', (now_ms(), rid, device))
        return self.run('UPDATE devices SET revoked_at = ? WHERE restaurant = ?', (now_ms(), rid))

    def block(self, rid, why):
        self.run('UPDATE restaurants SET blocked_at = ?, blocked_why = ? WHERE id = ? AND blocked_at IS NULL', (now_ms(), why, rid))

    def unblock(self, rid):
        return self.run('UPDATE restaurants SET blocked_at = NULL, blocked_why = NULL WHERE id = ?', (rid,))

    # ---------- batches ----------
    def add_batch(self, b):
        cols = ', '.join(b)
        self.run(f'INSERT INTO batches ({cols}) VALUES ({", ".join("?" for _ in b)})', tuple(b.values()))

    def batch(self, bid):
        return self.one('SELECT * FROM batches WHERE id = ?', (bid,))

    def batch_by_link(self, link):
        return self.one('SELECT * FROM batches WHERE link_hash = ?', (sha(link),))

    def batches_since(self, rid, since):
        return self.one('SELECT COUNT(*) AS n FROM batches WHERE restaurant = ? AND created >= ?', (rid, since))['n']

    def claim(self, bid, claim, phone):
        """The first phone to open a QR's link has it (R3.1): True, or False when another already has."""
        with self.lock:
            return self.run('UPDATE batches SET claim_hash = ?, claimed_at = ?, phone = ? WHERE id = ? AND claim_hash IS NULL',
                            (sha(claim), now_ms(), phone, bid)) == 1

    def set_rights(self, bid):
        self.run('UPDATE batches SET rights_at = ? WHERE id = ? AND rights_at IS NULL', (now_ms(), bid))

    def close_batch(self, bid):
        self.run('UPDATE batches SET closed_at = ? WHERE id = ? AND closed_at IS NULL', (now_ms(), bid))

    def count_file(self, bid, limit):
        """One more file in a batch, if it has room for it (R4: 50 a batch)."""
        with self.lock:
            return self.run('UPDATE batches SET files = files + 1 WHERE id = ? AND files < ?', (bid, limit)) == 1

    # ---------- files ----------
    def add_file(self, fid, bid, rid, state='waiting', reason=None):
        self.run('INSERT INTO files (id, batch, restaurant, state, reason, created) VALUES (?, ?, ?, ?, ?, ?)',
                 (fid, bid, rid, state, reason, now_ms()))

    def set_file(self, fid, state, reason=None, photo=None):
        done = now_ms() if state in ('added', 'failed') else None
        self.run('UPDATE files SET state = ?, reason = ?, photo = ?, done = ? WHERE id = ?', (state, reason, photo, done, fid))

    def files_of(self, bid):
        return self.q('SELECT id, state, reason, photo FROM files WHERE batch = ? ORDER BY created, id', (bid,))

    def unfinished(self):
        return self.q("SELECT * FROM files WHERE state IN ('waiting', 'checking') ORDER BY created")

    # ---------- photos ----------
    def add_photo(self, p):
        self.run('INSERT INTO photos (id, restaurant, batch, added, by_id, by_name, w, h, variants) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
                 (p['id'], p['restaurant'], p['batch'], p['added'], p['by_id'], p['by_name'], p['w'], p['h'], json.dumps(p['variants'])))

    def photos_of(self, rid):
        rows = self.q('SELECT * FROM photos WHERE restaurant = ? ORDER BY added DESC, id', (rid,))
        for r in rows:
            r['variants'] = json.loads(r['variants'])
        return rows

    # ---------- the log (R7.6, R9.1) ----------
    def log(self, **e):
        e.setdefault('at', now_ms())
        cols = ', '.join(e)
        self.run(f'INSERT INTO log ({cols}) VALUES ({", ".join("?" for _ in e)})', tuple(e.values()))

    def strikes_since(self, rid, since):
        return self.one("SELECT COUNT(*) AS n FROM log WHERE restaurant = ? AND at >= ? AND why IN ('malware', 'content')",
                        (rid, since))['n']
