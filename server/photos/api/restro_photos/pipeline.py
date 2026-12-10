"""What happens to each uploaded file, in this order (Pack 5's photo security rules):

  1. at upload: the limits (R4) and its real type from its own bytes (R6.1, R6.2) — app.py
  2. the malware scan (R6.3)
  3. the sandbox opens it in a fresh process, rebuilds it from its pixels and cross-checks the rebuild (R6.4, R7.1–R7.3);
     the upload is deleted the moment that process ends (R7.4, R7.5)
  4. the inappropriate-content check, on the rebuilt photo (R6.5)
  5. the rebuilt photo goes to the image address's folder under a random name (R8.1); everything left in the quarantine
     goes

Every file ends in the log: the original's hash, size and type, the result, who, when, the device or phone (R7.6,
R9.1). Malware and content hits, cross-check failures and limit abuse raise an alert (R9.2); three malicious or flagged
files in 24 hours block the restaurant's uploads until our team unblocks it (R9.3).

The Gallery (Update Pack 14): an edit is rebuilt by the sandbox from the photo's own largest rebuilt file, under a new
random name, and the old files go (edit); a photo deleted 30 days ago, or deleted forever, goes with its files
(forget, purge). Each is logged."""
import hashlib
import json
import os
import queue
import secrets
import shutil
import sys
import threading
import time
import urllib.request

from . import checks, safety, scan
from .db import now_ms


class Pipeline:
    def __init__(self, settings, db):
        self.s = settings
        self.db = db
        self.incoming = os.path.join(settings.quarantine, 'incoming')
        self.jobs = os.path.join(settings.quarantine, 'jobs')
        for d in (self.incoming, self.jobs, settings.photos):
            os.makedirs(d, exist_ok=True)
        self.todo = queue.Queue()
        for _ in range(2):
            threading.Thread(target=self.work, daemon=True).start()

    # ---------- the queue ----------
    def path_of(self, fid):
        return os.path.join(self.incoming, fid)

    def submit(self, fid):
        self.todo.put(fid)

    def resume(self):
        """After a restart: files still to check go on (their upload is still in the quarantine), or fail."""
        for f in self.db.unfinished():
            if os.path.exists(self.path_of(f['id'])):
                self.submit(f['id'])
            else:
                self.db.set_file(f['id'], 'failed', checks.UNREADABLE)

    def work(self):
        while True:
            fid = self.todo.get()
            try:
                self.process(fid)
            except Exception as e:  # noqa: BLE001  (never leaves an upload behind)
                self.alert('error', None, f'{fid}: {e!r}')
                self.finish(fid, None, 'failed', checks.UNREADABLE, 'error')

    # ---------- one file ----------
    def process(self, fid):
        f = self.db.one('SELECT * FROM files WHERE id = ?', (fid,))
        if not f or f['state'] not in ('waiting', 'checking'):
            return
        batch = self.db.batch(f['batch'])
        path = self.path_of(fid)
        if not os.path.exists(path):
            return self.finish(fid, batch, 'failed', checks.UNREADABLE, 'missing')
        self.db.set_file(fid, 'checking')
        info = self.describe(path)
        # 2. the malware scan
        try:
            clean = self.retry(lambda: scan.test_scan(path) if self.s.test and self.s.scanner == 'test' else scan.clamd_scan(path, self.s.clamd_host, self.s.clamd_port), scan.ScannerDown)
        except scan.ScannerDown as e:
            self.alert('scanner-down', batch['restaurant'], str(e))
            return self.finish(fid, batch, 'failed', checks.UNREADABLE, 'scanner-down', info)
        if not clean:
            return self.finish(fid, batch, 'failed', checks.CANT_USE, 'malware', info)
        # 3. the sandbox: open, rebuild, cross-check; the upload is deleted there
        result, job = self.sandbox(fid, path)
        if not result.get('ok'):
            return self.finish(fid, batch, 'failed', result.get('reason') or checks.UNREADABLE, result.get('why') or 'sandbox', info, job)
        # 4. the content check, on the rebuilt photo
        try:
            with open(os.path.join(job, 'out', '800.jpg'), 'rb') as rf:
                rebuilt = rf.read()
            ok = self.retry(lambda: safety.check(self.s.safety, rebuilt), safety.SafetyDown)
        except safety.SafetyDown as e:
            self.alert('content-check-down', batch['restaurant'], str(e))
            return self.finish(fid, batch, 'failed', checks.UNREADABLE, 'safety-down', info, job)
        if not ok:
            return self.finish(fid, batch, 'failed', checks.CANT_USE, 'content', info, job)
        # 5. the rebuilt photo, under a random name, to the image address's folder
        pid = secrets.token_hex(16)
        names = sorted(os.listdir(os.path.join(job, 'out')))
        for name in names:
            dest = os.path.join(self.s.photos, f'{pid}-{name}')
            shutil.copyfile(os.path.join(job, 'out', name), dest + '.part')
            os.replace(dest + '.part', dest)
        self.db.add_photo({'id': pid, 'restaurant': batch['restaurant'], 'batch': batch['id'], 'added': now_ms(),
                           'by_id': batch['user_id'], 'by_name': batch['user_name'], 'w': result['w'], 'h': result['h'],
                           'variants': result['variants'], 'source': 'phone' if batch['via'] == 'phone' else batch.get('source') or 'device'})
        self.finish(fid, batch, 'added', None, 'added', info, job, photo=pid)

    def describe(self, path):
        h = hashlib.sha256()
        with open(path, 'rb') as rf:
            head = rf.read(64)
            h.update(head)
            for chunk in iter(lambda: rf.read(1024 * 1024), b''):
                h.update(chunk)
        return {'sha256': h.hexdigest(), 'size': os.path.getsize(path), 'type': checks.real_type(head)}

    def retry(self, fn, down, tries=6, wait=2.0):
        for n in range(tries):
            try:
                return fn()
            except down:
                if n == tries - 1:
                    raise
                time.sleep(wait * (n + 1))

    def sandbox(self, fid, path):
        job = os.path.join(self.jobs, fid)
        os.makedirs(job, exist_ok=True)
        os.replace(path, os.path.join(job, 'in'))
        if self.s.test and self.marked(os.path.join(job, 'in')):
            open(os.path.join(job, 'simulate-mismatch'), 'w').close()   # (the tests only: R11 "Mismatch (simulated)")
        open(os.path.join(job, 'ready'), 'w').close()
        end = time.time() + self.s.sandbox_wait
        while time.time() < end:
            if os.path.exists(os.path.join(job, 'done')):
                try:
                    with open(os.path.join(job, 'result.json')) as rf:
                        return json.load(rf), job
                except (OSError, ValueError):
                    break
            time.sleep(0.05)
        self.alert('sandbox-timeout', None, fid)
        return {'ok': False, 'reason': checks.UNREADABLE, 'why': 'sandbox-timeout'}, job

    @staticmethod
    def marked(path):
        with open(path, 'rb') as rf:
            return b'RESTRO-TEST-MISMATCH' in rf.read()

    def finish(self, fid, batch, state, reason, why, info=None, job=None, photo=None):
        # nothing of the upload stays: its file, its job, any part of a rebuild (R7.4–R7.6)
        for p in (self.path_of(fid), os.path.join(job or os.path.join(self.jobs, fid), 'in')):
            try:
                os.remove(p)
            except FileNotFoundError:
                pass
        shutil.rmtree(job or os.path.join(self.jobs, fid), ignore_errors=True)
        self.db.set_file(fid, state, reason, photo)
        if batch is None:
            f = self.db.one('SELECT batch FROM files WHERE id = ?', (fid,))
            batch = self.db.batch(f['batch']) if f else None
        if batch:
            self.record(batch, fid, 'added' if state == 'added' else 'rejected', why, reason, info)
            if why in ('malware', 'content', 'mismatch'):
                self.alert(why, batch['restaurant'], fid)
            if why in ('malware', 'content'):
                self.strike(batch['restaurant'])

    def record(self, batch, fid, result, why, reason, info=None):
        info = info or {}
        e = {'restaurant': batch['restaurant'], 'batch': batch['id'], 'file': fid, 'user_id': batch['user_id'],
             'device': batch['device'], 'phone': batch.get('phone'), 'sha256': info.get('sha256'), 'size': info.get('size'),
             'type': info.get('type'), 'result': result, 'why': why, 'reason': reason}
        self.db.log(**e)
        print(json.dumps({'upload': e, 'at': now_ms()}), file=sys.stdout, flush=True)

    def strike(self, rid):
        if self.db.strikes_since(rid, now_ms() - 24 * 3600_000) >= checks.STRIKES_TO_BLOCK:
            r = self.db.restaurant(rid)
            if r and not r['blocked_at']:
                self.db.block(rid, 'three malicious or flagged files in 24 hours')
                self.alert('blocked', rid, 'uploads blocked until unblocked by hand')

    # ---------- the Gallery: edit, delete forever, and the 30 days of the Deleted album (Update Pack 14) ----------
    KEEP_DELETED = 30 * 24 * 3600_000

    def files_of(self, p):
        return [os.path.join(self.s.photos, f'{p["file"]}-{name}.{fmt}') for name in p['variants'] for fmt in ('webp', 'jpg')]

    def edit(self, p, change, user):
        """The photo, edited (change: rotate, crop, brightness), rebuilt by the sandbox under a new name. Returns the
        photo as it is now, or None when it couldn't be done (it stays as it was)."""
        jid = 'e' + secrets.token_hex(12)
        job = os.path.join(self.jobs, jid)
        os.makedirs(job)
        try:
            shutil.copyfile(os.path.join(self.s.photos, f'{p["file"]}-1600.webp'), os.path.join(job, 'in'))
            with open(os.path.join(job, 'edit.json'), 'w') as f:
                json.dump(change, f)
            open(os.path.join(job, 'ready'), 'w').close()
            end = time.time() + self.s.sandbox_wait
            result = None
            while time.time() < end:
                if os.path.exists(os.path.join(job, 'done')):
                    with open(os.path.join(job, 'result.json')) as rf:
                        result = json.load(rf)
                    break
                time.sleep(0.05)
            if not result or not result.get('ok'):
                self.db.log(restaurant=p['restaurant'], batch=p['batch'], file=p['id'], user_id=user.get('id'), result='edit-failed', why=(result or {}).get('why') or 'timeout')
                return None
            stem = secrets.token_hex(16)
            for name in sorted(os.listdir(os.path.join(job, 'out'))):
                dest = os.path.join(self.s.photos, f'{stem}-{name}')
                shutil.copyfile(os.path.join(job, 'out', name), dest + '.part')
                os.replace(dest + '.part', dest)
            old = self.files_of(p)
            self.db.edited(p['id'], stem, result['w'], result['h'], result['variants'])
            for path in old:
                try:
                    os.remove(path)
                except FileNotFoundError:
                    pass
            self.db.log(restaurant=p['restaurant'], batch=p['batch'], file=p['id'], user_id=user.get('id'), result='edited', why=json.dumps(change)[:200])
            return self.db.photo(p['restaurant'], p['id'])
        finally:
            shutil.rmtree(job, ignore_errors=True)

    def forget(self, p, why, user_id=None):
        """Deleted forever: its files and its record go; only the log keeps that it was there."""
        for path in self.files_of(p):
            try:
                os.remove(path)
            except FileNotFoundError:
                pass
        self.db.forget_photo(p['id'])
        self.db.log(restaurant=p['restaurant'], batch=p['batch'], file=p['id'], user_id=user_id, result='deleted-forever', why=why)

    def purge(self, now=None):
        """Photos deleted 30 days ago or more are deleted forever by themselves."""
        gone = self.db.deleted_before((now or now_ms()) - self.KEEP_DELETED)
        for p in gone:
            self.forget(p, '30 days in Deleted')
        return len(gone)

    def alert(self, kind, rid, detail):
        line = {'alert': kind, 'restaurant': rid, 'detail': detail, 'at': now_ms()}
        print(json.dumps(line), file=sys.stderr, flush=True)
        if self.s.alert_webhook.startswith('https://'):
            def send():
                try:
                    req = urllib.request.Request(self.s.alert_webhook, data=json.dumps(line).encode('utf-8'), method='POST',
                                                 headers={'Content-Type': 'application/json'})
                    urllib.request.urlopen(req, timeout=10).close()
                except Exception:  # noqa: BLE001  (an alert that can't go out is still in the log above)
                    pass
            threading.Thread(target=send, daemon=True).start()
