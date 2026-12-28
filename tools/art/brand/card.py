"""Nền thẻ học sinh: giấy ngà, vân chìm, dải đầu thẻ, ảnh sân trường mờ dần vào giấy. Chữ và ảnh chân dung do trang đặt lên. Ghi site/school-card.webp."""
import math, os, sys
sys.path[:0] = [os.path.dirname(os.path.abspath(__file__)), os.path.dirname(os.path.dirname(os.path.abspath(__file__)))]
import numpy as np
from PIL import Image, ImageDraw, ImageFilter
import glyphs as G
from paths import PAGE
from stage import fill, ramp
W, H, U = 1536, 1024, 2
SCENE = os.path.join(os.path.dirname(os.path.abspath(__file__)), '../../../site/assets/textures/loading_day.webp')
w, h = W * U, H * U
ease = lambda t: np.clip(t, 0, 1) ** 2 * (3 - 2 * np.clip(t, 0, 1))
mix = lambda a, b, k: a + (np.asarray(b, np.float32) - a) * (k if np.ndim(k) == 0 else k[..., None])


def edge(x): return .238 + .022 * np.sin((x - .06) * 4.4) + .020 * x                         # mép dưới dải đầu thẻ, 0..1


def strokes(curves, width):
    m = Image.new('L', (w, h)); d = ImageDraw.Draw(m)
    for c in curves: d.line([(float(x) * w, float(y) * h) for x, y in c], fill=255, width=width, joint='curve')
    return np.asarray(m, np.float32) / 255


def waves(n, y0, y1, amp, turns, phase):
    x = np.linspace(-.02, 1.02, 420); return [np.column_stack([x, y0 + (y1 - y0) * i / (n - 1) + amp * np.sin(x * turns * 2 * math.pi + phase + i * .16) * (.35 + .65 * np.sin(x * math.pi + i * .05) ** 2)]) for i in range(n)]


def rosette(cx, cy, r, petals, n=26):
    t = np.linspace(0, 2 * math.pi, 900); return [np.column_stack([cx + (r * (.52 + .48 * i / n) * (1 + .16 * np.sin(petals * t + i * .23))) * np.cos(t) * h / w, cy + (r * (.52 + .48 * i / n) * (1 + .16 * np.sin(petals * t + i * .23))) * np.sin(t)]) for i in range(n)]


def main():
    y, x = np.mgrid[0:h, 0:w].astype(np.float32); x /= w; y /= h
    im = ramp(w, h, [(0, (255, 253, 246)), (.55, (250, 244, 229)), (1, (240, 229, 205))], 58).astype(np.float32)
    # vân chìm hai màu mực
    im = mix(im, (30, 90, 160), strokes(waves(34, .24, 1.02, .040, 1.5, .4), 2) * .13); im = mix(im, (196, 54, 46), strokes(waves(26, .30, 1.06, .055, 1.1, 2.6), 2) * .09)
    im = mix(im, (30, 90, 160), strokes(rosette(.455, .66, .30, 12), 2) * .11); im = mix(im, (214, 150, 40), strokes(rosette(.455, .66, .17, 9, 16), 2) * .20)
    # sân trường: in nhạt, tan dần sang trái và lên trên
    s = Image.open(SCENE).convert('RGB').crop((700, 60, 1600, 660)); sw = round(w * .53); sh = round(sw * s.height / s.width); s = np.asarray(s.resize((sw, sh), Image.LANCZOS).filter(ImageFilter.UnsharpMask(3, 60, 2)), np.float32); X0, Y0 = w - sw, h - sh + round(h * .02)
    grey = s.mean(2, keepdims=True); s = np.clip((grey + (s - grey) * 1.05) * .92 + 26, 0, 255); yy, xx = np.mgrid[0:sh, 0:sw].astype(np.float32); xx /= sw; yy /= sh
    k = ease((xx - .10 - .10 * (1 - np.sin(yy * 3))) / .44) * ease((yy - .02) / .34) * .94; k = k[:h - Y0]; s = s[:h - Y0]; block = im[Y0:Y0 + len(s), X0:]; im[Y0:Y0 + len(s), X0:] = mix(block, s, k)
    # chân thẻ
    foot = .955 - .012 * np.sin(x * 3.1); a = np.clip((y - foot) * h / 1.5, 0, 1); navy = ramp(w, h, [(0, (22, 58, 108)), (.5, (17, 42, 82)), (1, (11, 28, 58))], 12); im = mix(im, (236, 178, 66), np.clip((y - foot + .0085) * h / 1.5, 0, 1)); im = im + (navy - im) * a[..., None]
    # dải đầu thẻ: xanh đậm, tia nắng, chỉ vàng và đỏ
    top = edge(x); head = ramp(w, h, [(0, (15, 38, 78)), (.45, (24, 66, 122)), (1, (12, 30, 64))], 20); ang = np.arctan2((y + .10) * h, (x - .115) * w); ray = (np.sin(ang * 34) > .25) * np.clip(1 - np.hypot((x - .115) * w, (y - .12) * h) / (w * .62), 0, 1); head = head + (ray * 20)[..., None]
    lace = strokes(waves(20, -.02, .30, .030, 2.2, 1.0), 2); head = mix(head, (150, 196, 246), lace * .13)
    def band(im, lift, col): return mix(im, col, np.clip((top + lift - y) * h / 1.5, 0, 1))
    soft = np.clip((top + .040 - y) / .034, 0, 1) ** 2 * (y > top); im = im * (1 - .16 * soft[..., None]); im = band(im, .0185, (196, 44, 42)); im = band(im, .0105, (247, 196, 92)); im = band(im, .0045, (255, 232, 170)); a = np.clip((top - y) * h / 1.5, 0, 1); im = im + (head - im) * a[..., None]
    out = Image.fromarray(np.uint8(np.clip(im, 0, 255)))
    # chữ siêu nhỏ chạy theo chân thẻ
    seg, tw = G.line('THPT NGUYỄN TRÃI · 1965 · HỌC TẬP – RÈN LUYỆN – SÁNG TẠO · ' * 3, 'Bold', 15 * U, track=2.4 * U); m = fill(G.svg(seg, lambda px, py: (px, py)), (w, h), lambda px, py: (px + .045 * w, py + (.9835 - .012 * math.sin((px / w + .045) * 3.1) * .55) * h)); out.paste((170, 200, 238), (0, 0), m.point(lambda v: int(v * .75)))
    # mã vạch dưới ảnh
    d = ImageDraw.Draw(out); r = np.random.default_rng(1965); q = .066 * w; end = .272 * w
    while q < end:
        b = int(r.choice([1, 1, 2, 3])) * 5 * U / 2; d.rectangle((q, .835 * h, min(q + b, end), .905 * h), fill=(26, 40, 74)); q += b + int(r.choice([1, 1, 2])) * 5 * U / 2
    out = out.resize((W, H), Image.LANCZOS); f = PAGE + 'school-card.webp'; out.save(f, quality=88, method=6); print(f, os.path.getsize(f) // 1024, 'KB')


if __name__ == '__main__': main()
