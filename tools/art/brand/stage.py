"""Đổ biểu trưng ra ảnh: đường Bézier -> đa giác -> tô ở cỡ lớn rồi thu nhỏ."""
import math, re
import numpy as np
from PIL import Image, ImageChops, ImageDraw, ImageFilter
from logo import BLUE, CREAM, RED, VIEW, draw

_art = None


def art():
    global _art
    if _art is None: _art = draw()
    return _art


def polygons(d):
    """Đường SVG chỉ gồm M L C z -> danh sách đa giác."""
    out, at = [], None
    for cmd, arg in re.findall(r'([MLCz])([^MLCz]*)', d):
        v = [float(t) for t in re.findall(r'-?\d*\.?\d+', arg)]; q = list(zip(v[::2], v[1::2]))
        if cmd == 'M': out.append([q[0]]); at = q[0]
        elif cmd == 'L': out[-1] += q; at = q[-1]
        elif cmd == 'C':
            for a, b, c in zip(q[::3], q[1::3], q[2::3]):
                n = max(3, int(math.dist(at, c) / 6) + 3); t = np.linspace(0, 1, n)[1:, None]; p = (1 - t) ** 3 * np.array(at) + 3 * t * (1 - t) ** 2 * np.array(a) + 3 * t * t * (1 - t) * np.array(b) + t ** 3 * np.array(c); out[-1] += [tuple(r) for r in p]; at = c
    return out


def fill(d, size, place):
    m = Image.new('1', size)
    for p in polygons(d): one = Image.new('1', size); ImageDraw.Draw(one).polygon([place(*q) for q in p], fill=1); m = ImageChops.logical_xor(m, one)
    return m.convert('L')


def emblem(width, halo=26, up=4):
    """Biểu trưng viền trắng, nền trong, rộng `width` điểm ảnh."""
    k = width * up / VIEW[2]; size = (width * up, round(VIEW[3] * k)); place = lambda x, y: ((x - VIEW[0]) * k, (y - VIEW[1]) * k); whole, p = art()
    im = Image.new('RGB', size, 'white'); a = fill(whole, size, place)
    for keys, col in ((('base',), BLUE), (('ring',), RED), (('book', 'banner', 'dove'), CREAM), (('year', 'name', 'star'), RED)):
        for n in keys: im.paste(col, (0, 0), fill(p[n], size, place))
    r = halo / 2 * k; g = Image.fromarray(np.uint8(255 * (__import__('scipy.ndimage', fromlist=['x']).distance_transform_edt(np.asarray(a) < 128) <= r))); im.putalpha(g)
    return im.resize((width, round(size[1] / up)), Image.LANCZOS)


def ramp(w, h, stops, angle=90.):
    """Dải màu thẳng: stops = [(0..1, (r, g, b))]."""
    y, x = np.mgrid[0:h, 0:w].astype(np.float32); t = math.radians(angle); c, s = math.cos(t), math.sin(t); u = (x / w - .5) * c + (y / h - .5) * s; u = (u - u.min()) / (u.max() - u.min()); k = [q[0] for q in stops]
    return np.stack([np.interp(u, k, [q[1][i] for q in stops]) for i in range(3)], -1)


def shadow(a, blur, dy, k): return ImageChops.offset(a.filter(ImageFilter.GaussianBlur(blur)), 0, dy).point(lambda v: int(v * k))
