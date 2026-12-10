"""Our team's commands on the server (never on a tablet). Devices normally come from the cloud: when a device signs in to
the restaurant, the cloud registers its token here (POST /v1/internal/devices); add-device does the same by hand, for
tests before the cloud is there.

  python3 -m restro_photos.admin add-device ‹restaurant id› ‹device› ["‹name›"]   a device's token (the restaurant made if new)
  python3 -m restro_photos.admin blocked                       restaurants whose uploads are blocked (R9.3)
  python3 -m restro_photos.admin unblock ‹restaurant›          unblock by hand, after looking at its log
  python3 -m restro_photos.admin log ‹restaurant› [‹n›]        its last uploads: who, when, result, why
  python3 -m restro_photos.admin revoke ‹restaurant› [‹device›]  sign out its devices (or one)
"""
import json
import re
import secrets
import sys

from .config import Settings
from .db import DB


def main(args):
    s = Settings()
    db = DB(s.data)
    if not args:
        print(__doc__)
        return 1
    cmd, rest = args[0], args[1:]
    if cmd == 'add-device' and len(rest) >= 2 and re.fullmatch(r'[A-Za-z0-9_-]{1,80}', rest[0]):
        rid, dev = rest[0], rest[1].strip()[:80]
        if not db.restaurant(rid):
            db.add_restaurant(rid, (rest[2] if len(rest) > 2 else rid).strip()[:80])
        token = secrets.token_urlsafe(32)
        db.add_device(rid, dev, token)
        print(json.dumps({'restaurantId': rid, 'device': dev, 'token': token}))
    elif cmd == 'blocked':
        for r in db.q('SELECT id, name, blocked_at, blocked_why FROM restaurants WHERE blocked_at IS NOT NULL'):
            print(json.dumps(r))
    elif cmd == 'unblock' and rest:
        print('unblocked' if db.unblock(rest[0]) else 'no such restaurant')
    elif cmd == 'log' and rest:
        n = int(rest[1]) if len(rest) > 1 else 50
        for e in db.q('SELECT * FROM log WHERE restaurant = ? ORDER BY n DESC LIMIT ?', (rest[0], n)):
            print(json.dumps(e))
    elif cmd == 'revoke' and rest:
        print(db.revoke_devices(rest[0], rest[1] if len(rest) > 1 else None), 'signed out')
    else:
        print(__doc__)
        return 1
    return 0


if __name__ == '__main__':
    sys.exit(main(sys.argv[1:]))
