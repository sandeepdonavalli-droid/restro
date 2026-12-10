"""The limits (R4) and the real file type from the file's own bytes (R6.1, R6.2). Nothing here decodes an image."""

MAX_BYTES = 20 * 1024 * 1024        # 20 MB a file
MAX_FILES = 50                      # photos a batch
MAX_BATCHES_HOUR = 10               # batches an hour, a restaurant
MAX_PIXELS = 40_000_000             # 40 megapixels (the sandbox checks it before decoding)
MAX_SIDE = 8000                     # px, either side
LINK_MINUTES = 10                   # a phone QR's link (R3.2)
STRIKES_TO_BLOCK = 3                # malicious or flagged files in 24 hours (R9.3)
ROLES = ('owner', 'manager')        # who may add photos (R2.1)

# What the owner and the phone are told (R10): never which check caught a photo
NOT_A_PHOTO = 'Not a photo file'
TOO_LARGE = 'Too large'
UNREADABLE = "Photo couldn't be read"
CANT_USE = "This photo can't be used"

HEIF_BRANDS = {b'heic', b'heix', b'hevc', b'hevx', b'heim', b'heis', b'hevm', b'hevs', b'mif1', b'msf1'}


def real_type(head):
    """The file's type from its first bytes: 'jpeg', 'png', 'webp', 'heif', or None for anything else (SVG, GIF, PDF,
    TIFF, BMP, RAW, AVIF, text, ... are all refused)."""
    if len(head) < 12:
        return None
    if head[:3] == b'\xff\xd8\xff':
        return 'jpeg'
    if head[:8] == b'\x89PNG\r\n\x1a\n':
        return 'png'
    if head[:4] == b'RIFF' and head[8:12] == b'WEBP':
        return 'webp'
    if head[4:8] == b'ftyp':
        brands = {head[8:12]}
        size = int.from_bytes(head[:4], 'big')
        for i in range(16, min(size, len(head)) - 3, 4):   # the compatible brands
            brands.add(head[i:i + 4])
        if head[8:12] in HEIF_BRANDS or (brands & HEIF_BRANDS and b'avif' not in brands and b'avis' not in brands):
            return 'heif'
    return None
