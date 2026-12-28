"""Biểu tượng ứng dụng: site/icon-192.png, icon-512.png (bo góc), icon-maskable.png (tràn nền, chừa vùng an toàn)."""
import math, os, sys
sys.path[:0] = [os.path.dirname(os.path.abspath(__file__)), os.path.dirname(os.path.dirname(os.path.abspath(__file__)))]
import numpy as np
from PIL import Image, ImageDraw, ImageFilter
from paths import PAGE
from stage import emblem, shadow
S = 1024


def tile(logo, corner):
    y, x = (np.mgrid[0:S, 0:S] + .5) / S * 2 - 1; r = np.hypot(x * .92, y + .30); t = np.clip(r / 1.55, 0, 1)[..., None]; c = (np.array([64, 124, 196.]) * (1 - t) ** 1.6 + np.array([14, 32, 66.]) * (1 - (1 - t) ** 1.6))
    a = np.arctan2(y + .06, x); rays = (np.sin(a * 12) > 0) * np.clip(1.15 - np.hypot(x, y), 0, 1) * 15; im = Image.fromarray(np.uint8(np.clip(c + rays[..., None], 0, 255))).filter(ImageFilter.GaussianBlur(1.2)).convert('RGBA')
    e = emblem(round(S * logo)); at = ((S - e.width) // 2, (S - e.height) // 2 + round(S * .012)); layer = Image.new('RGBA', (S, S)); layer.paste(e, at); d = shadow(layer.getchannel('A'), 26, 22, .55); im.paste((5, 12, 30), (0, 0), d); im.alpha_composite(layer)
    if corner:
        m = Image.new('L', (S * 2, S * 2)); ImageDraw.Draw(m).rounded_rectangle((8, 8, S * 2 - 9, S * 2 - 9), corner * S * 2, fill=255); m = m.resize((S, S), Image.LANCZOS)
        ring = Image.new('L', (S * 2, S * 2)); ImageDraw.Draw(ring).rounded_rectangle((26, 26, S * 2 - 27, S * 2 - 27), corner * S * 2 - 18, outline=255, width=14); g = Image.new('RGBA', (S, S), (246, 192, 84, 255)); g.putalpha(ring.resize((S, S), Image.LANCZOS)); im.alpha_composite(g); im.putalpha(m)
    return im


if __name__ == '__main__':
    any_, full = tile(.80, .215), tile(.645, 0).convert('RGB')
    for im, n, name in ((any_, 192, 'icon-192'), (any_, 512, 'icon-512'), (full, 512, 'icon-maskable')): f = PAGE + name + '.png'; im.resize((n, n), Image.LANCZOS).save(f, optimize=True); print(f, os.path.getsize(f) // 1024, 'KB')
