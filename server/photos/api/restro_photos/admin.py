"""Our team's commands on the server (never on a tablet):

  python3 -m restro_photos.admin create-restaurant "‹name›"   a restaurant, and a sign-in code for its first tablet
  python3 -m restro_photos.admin sign-in-code ‹restaurant›     another tablet's sign-in code (works once, for 24 hours)
  python3 -m restro_photos.admin blocked                       restaurants whose uploads are blocked (R9.3)
  python3 -m restro_photos.admin unblock ‹restaurant›          unblock by hand, after looking at its log
  python3 -m restro_photos.admin log ‹restaurant› [‹n›]        its last uploads: who, when, result, why
  python3 -m restro_photos.admin revoke ‹restaurant› [‹device›]  sign out its devices (or one)
"""
import json
import secrets
import sys

from .config import Settings
from .db import DB

CHARS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'   # (none that read alike: I L O 0 1)


def code():
    c = ''.join(secrets.choice(CHARS) for _ in range(10))
    return f'{c[:5]}-{c[5:]}'


def main(args):
    s = Settings()
    db = DB(s.data)
    if not args:
        print(__doc__)
        return 1
    cmd, rest = args[0], args[1:]
    if cmd == 'create-restaurant' and rest:
        rid = 'r' + secrets.token_hex(8)
        db.add_restaurant(rid, rest[0].strip()[:80])
        c = code()
        db.add_sign_in_code(rid, c)
        print(json.dumps({'restaurantId': rid, 'signInCode': c}))
    elif cmd == 'sign-in-code' and rest and db.restaurant(rest[0]):
        c = code()
        db.add_sign_in_code(rest[0], c)
        print(json.dumps({'restaurantId': rest[0], 'signInCode': c}))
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
