"""The malware scan (R6.3): ClamAV's clamd, kept up to date by freshclam in its own container, over its INSTREAM
command. The file is only streamed to it, never opened here."""
import socket
import struct

EICAR = b'X5O!P%@AP[4\\PZX54(P^)7CC)7}$EICAR-STANDARD-ANTIVIRUS-TEST-FILE!$H+H*'


class ScannerDown(RuntimeError):
    pass


def clamd_scan(path, host, port, timeout=60):
    """True when clean, False when clamd finds something; ScannerDown when it can't answer (the photo waits)."""
    try:
        with socket.create_connection((host, port), timeout=timeout) as s, open(path, 'rb') as f:
            s.sendall(b'zINSTREAM\0')
            while True:
                chunk = f.read(64 * 1024)
                if not chunk:
                    break
                s.sendall(struct.pack('!L', len(chunk)) + chunk)
            s.sendall(struct.pack('!L', 0))
            answer = b''
            while not answer.endswith(b'\0'):
                part = s.recv(4096)
                if not part:
                    break
                answer += part
    except OSError as e:
        raise ScannerDown(str(e)) from e
    text = answer.rstrip(b'\0').decode('utf-8', 'replace')
    if text.endswith('OK'):
        return True
    if text.endswith('FOUND'):
        return False
    raise ScannerDown(text or 'no answer')


def test_scan(path):
    """The tests only (RESTRO_TEST=1): the EICAR test string is "malware"."""
    with open(path, 'rb') as f:
        return EICAR not in f.read()
