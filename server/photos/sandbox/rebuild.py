"""One uploaded file, in a fresh process with tight memory, CPU and time limits, inside the sandbox (no network,
read-only system): open it, rebuild a new photo from its pixels only and prove the rebuild looks the same.
(Pack 5, 02_PHOTO-UPLOAD-SECURITY-SPEC: R6.4, R7.1–R7.3.)

    python3 -I rebuild.py JOB      reads JOB/in; writes JOB/out/‹variant›.webp and .jpg, and JOB/result.json

The worker (worker.py) deletes JOB/in the moment this process ends, whatever happened (R7.4, R7.5).

An edit (Update Pack 14, the Gallery's Edit: Crop, Rotate, Brightness) is a job like any other: JOB/in is the photo's own
largest rebuilt file, and JOB/edit.json says what to change; the new photo is rebuilt and cross-checked the same way."""
import io
import json
import os
import sys

import numpy as np
from PIL import Image, ImageCms, ImageEnhance, ImageOps

MAX_PIXELS = 40_000_000
MAX_SIDE = 8000
TYPES = {'JPEG', 'PNG', 'WEBP', 'HEIF'}
SIZES = {'1600': 1600, '800': 800, '400': 400}          # the long edge
SQUARES = {'sq800': 800, 'sq400': 400}                 # a dish's tile
BANNER = ('banner', 1600, 2.5)                          # the logo photo across the top of a menu (5 : 2)
SSIM_MIN = 0.95
PHASH_MAX = 6                                           # steady bits that may differ
ASPECT_MAX = 0.01                                       # ± 1 %

NOT_A_PHOTO, TOO_LARGE, UNREADABLE = 'Not a photo file', 'Too large', "Photo couldn't be read"


def answer(job, ok, **info):
    with open(os.path.join(job, 'result.json'), 'w') as f:
        json.dump({'ok': ok, **info}, f)
    return 0


def to_srgb(im):
    """RGB in sRGB: transparency onto white, the photo's own colour profile turned into sRGB, then no profile at all."""
    icc = im.info.get('icc_profile')
    if im.mode in ('RGBA', 'LA', 'PA') or (im.mode == 'P' and 'transparency' in im.info):
        im = im.convert('RGBA')
        white = Image.new('RGBA', im.size, (255, 255, 255, 255))
        white.alpha_composite(im)
        im = white.convert('RGB')
    elif im.mode not in ('RGB', 'CMYK', 'L'):
        im = im.convert('RGB')
    if icc:
        try:
            im = ImageCms.profileToProfile(im, ImageCms.ImageCmsProfile(io.BytesIO(icc)), ImageCms.createProfile('sRGB'), outputMode='RGB')
        except Exception:  # noqa: BLE001  (a profile that doesn't fit the pixels: plain RGB)
            im = im.convert('RGB')
    return im.convert('RGB')


def fit(im, long_edge):
    w, h = im.size
    k = long_edge / max(w, h)
    return im if k >= 1 else im.resize((max(1, round(w * k)), max(1, round(h * k))), Image.LANCZOS)


def crop(im, ratio):
    w, h = im.size
    if w / h > ratio:
        nw = round(h * ratio)
        return im.crop(((w - nw) // 2, 0, (w - nw) // 2 + nw, h))
    nh = round(w / ratio)
    return im.crop((0, (h - nh) // 2, w, (h - nh) // 2 + nh))


def edit_of(job):
    """The edit asked for, checked: { rotate: 0 | 90 | 180 | 270 (clockwise), crop: { x, y, w, h } (parts of the turned
    photo, 0–1), brightness: -1 (darker) – 1 (brighter) }; None for a new upload."""
    path = os.path.join(job, 'edit.json')
    if not os.path.exists(path):
        return None
    with open(path) as f:
        e = json.load(f)
    rotate = int(e.get('rotate') or 0)
    if rotate not in (0, 90, 180, 270):
        raise ValueError('rotate')
    c = e.get('crop')
    if c is not None:
        c = {k: float(c[k]) for k in ('x', 'y', 'w', 'h')}
        if not (0 <= c['x'] < 1 and 0 <= c['y'] < 1 and 0 < c['w'] <= 1 and 0 < c['h'] <= 1 and c['x'] + c['w'] <= 1.0001 and c['y'] + c['h'] <= 1.0001):
            raise ValueError('crop')
    b = float(e.get('brightness') or 0)
    if not -1 <= b <= 1:
        raise ValueError('brightness')
    return {'rotate': rotate, 'crop': c, 'brightness': b}


def apply_edit(im, e):
    if e['rotate']:
        im = im.rotate(-e['rotate'], expand=True)          # (PIL turns anticlockwise)
    c = e['crop']
    if c:
        w, h = im.size
        x0, y0 = round(c['x'] * w), round(c['y'] * h)
        x1, y1 = min(w, round((c['x'] + c['w']) * w)), min(h, round((c['y'] + c['h']) * h))
        if x1 - x0 < 16 or y1 - y0 < 16:
            raise ValueError('crop')
        im = im.crop((x0, y0, x1, y1))
    if e['brightness']:
        im = ImageEnhance.Brightness(im).enhance(1 + 0.6 * e['brightness'])   # (Darker 0.4x – Brighter 1.6x)
    return im


def encode(im, fmt):
    out = io.BytesIO()
    if fmt == 'webp':
        im.save(out, 'WEBP', quality=86, method=4)                       # no EXIF, XMP or ICC: none given
    else:
        im.save(out, 'JPEG', quality=90, optimize=True, progressive=True)  # JFIF only
    return out.getvalue()


def _gauss(size=11, sigma=1.5):
    x = np.arange(size) - size // 2
    k = np.exp(-(x ** 2) / (2 * sigma ** 2))
    return k / k.sum()


def _blur(x, k):
    x = np.apply_along_axis(lambda r: np.convolve(r, k, mode='valid'), 1, x)
    return np.apply_along_axis(lambda c: np.convolve(c, k, mode='valid'), 0, x)


def ssim(a, b):
    """The mean structural similarity of two greyscale pictures of one size (Gaussian 11 x 11, sigma 1.5)."""
    a = a.astype(np.float64)
    b = b.astype(np.float64)
    k = _gauss()
    c1, c2 = (0.01 * 255) ** 2, (0.03 * 255) ** 2
    mu_a, mu_b = _blur(a, k), _blur(b, k)
    va = _blur(a * a, k) - mu_a ** 2
    vb = _blur(b * b, k) - mu_b ** 2
    cov = _blur(a * b, k) - mu_a * mu_b
    m = ((2 * mu_a * mu_b + c1) * (2 * cov + c2)) / ((mu_a ** 2 + mu_b ** 2 + c1) * (va + vb + c2))
    return float(m.mean())


def dct_low(im):
    """The low frequencies of a 32 x 32 greyscale picture (a perceptual hash's 63 values, without the average)."""
    g = np.asarray(im.convert('L').resize((32, 32), Image.LANCZOS), dtype=np.float64)
    n = 32
    c = np.cos(np.pi * (2 * np.arange(n)[None, :] + 1) * np.arange(n)[:, None] / (2 * n))
    return (c @ g @ c.T)[:8, :8].flatten()[1:]


def phash_distance(original, rebuilt):
    """How many bits of the perceptual hash differ (each bit: a low frequency above or below their median), counting
    only the original's steady bits: a value right at the median flips with any re-encoding, as on a plain wall."""
    lo, lr = dct_low(original), dct_low(rebuilt)
    mo, mr = np.median(lo), np.median(lr)
    steady = np.abs(lo - mo) > 0.1 * np.std(lo)
    return int(np.count_nonzero(((lo > mo) != (lr > mr)) & steady))


def same(original, rebuilt):
    """R7.3: the same shape (± 1 %), SSIM 0.95 or more at a common size, and a perceptual hash within the limit."""
    ow, oh = original.size
    rw, rh = rebuilt.size
    aspect = abs((rw / rh) / (ow / oh) - 1)
    common = fit(rebuilt, 512)
    a = np.asarray(original.resize(common.size, Image.LANCZOS).convert('L'))
    b = np.asarray(common.convert('L'))
    s = ssim(a, b) if min(a.shape) >= 11 else 1.0 if np.array_equal(a, b) else 0.0
    d = phash_distance(original, rebuilt)
    return aspect <= ASPECT_MAX and s >= SSIM_MIN and d <= PHASH_MAX, {'aspect': round(aspect, 5), 'ssim': round(s, 4), 'phash': d}


def main(job):
    src = os.path.join(job, 'in')
    out = os.path.join(job, 'out')
    os.makedirs(out, exist_ok=True)
    try:
        import pillow_heif
        pillow_heif.register_heif_opener()
    except Exception:  # noqa: BLE001
        pass
    Image.MAX_IMAGE_PIXELS = MAX_PIXELS
    try:
        im = Image.open(src)                    # reads the header only: nothing is decoded yet
    except Image.DecompressionBombError:
        return answer(job, False, reason=TOO_LARGE, why='pixels')
    except Exception:  # noqa: BLE001
        return answer(job, False, reason=NOT_A_PHOTO, why='open')
    if im.format not in TYPES:
        return answer(job, False, reason=NOT_A_PHOTO, why='type')
    w, h = im.size
    if w * h > MAX_PIXELS or max(w, h) > MAX_SIDE or min(w, h) < 1:
        return answer(job, False, reason=TOO_LARGE, why='pixels')   # (a "decompression bomb" stops here, undecoded)
    try:
        im.seek(0)                              # (an animated one: its first frame)
        im.load()
        im = ImageOps.exif_transpose(im)
        rgb = to_srgb(im)
    except Exception:  # noqa: BLE001
        return answer(job, False, reason=UNREADABLE, why='decode')
    try:
        edit = edit_of(job)
        if edit:
            rgb = apply_edit(rgb, edit)
        pixels = np.array(rgb, dtype=np.uint8)
    except Exception:  # noqa: BLE001
        return answer(job, False, reason=UNREADABLE, why='edit')
    # The rebuild: a new image made from the pixels alone; nothing else of the upload goes with it (R7.1, R7.2)
    clean = Image.frombytes('RGB', (pixels.shape[1], pixels.shape[0]), pixels.tobytes())
    variants = {name: fit(clean, edge) for name, edge in SIZES.items()}
    square = crop(clean, 1.0)
    variants.update({name: fit(square, edge) for name, edge in SQUARES.items()})
    variants[BANNER[0]] = fit(crop(clean, BANNER[2]), BANNER[1])
    files = {}
    for name, img in variants.items():
        for fmt in ('webp', 'jpg'):
            files[f'{name}.{fmt}'] = encode(img, fmt)
    if os.environ.get('RESTRO_TEST') == '1' and os.path.exists(os.path.join(job, 'simulate-mismatch')):
        bad = variants['1600'].transpose(Image.FLIP_TOP_BOTTOM).rotate(7)       # (the tests: a rebuild that doesn't match)
        files['1600.webp'] = encode(bad, 'webp')
    # The cross-check: each rebuilt file, read back, against the original pixels (R7.3)
    checks = {}
    for name in ('1600.webp', '1600.jpg'):
        back = Image.open(io.BytesIO(files[name])).convert('RGB')
        ok, info = same(clean, back)
        checks[name] = info
        if not ok:
            return answer(job, False, reason=UNREADABLE, why='mismatch', checks=checks)
    for name, data in files.items():
        with open(os.path.join(out, name), 'wb') as f:
            f.write(data)
    return answer(job, True, w=pixels.shape[1], h=pixels.shape[0], checks=checks,
                  variants={name: list(img.size) for name, img in variants.items()})


if __name__ == '__main__':
    sys.exit(main(sys.argv[1]))
