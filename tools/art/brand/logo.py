"""Biểu trưng trường: dò lại từ ảnh chụp thành vector sạch, chữ đặt lại bằng phông của game. Ghi site/school-logo.svg."""
import math, os, sys
sys.path[:0] = [os.path.dirname(os.path.abspath(__file__)), os.path.dirname(os.path.dirname(os.path.abspath(__file__)))]
import numpy as np
from scipy import ndimage as nd
import glyphs as G, trace as T
from paths import PAGE

WHITE, BLUE, RED, CREAM = (255, 255, 255), (22, 74, 131), (182, 46, 49), (255, 245, 218)
PHOTO = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'student', 'school_logo.jpg')
BOX = (0, 90, 1040, 930)
VIEW = (-22, -14, 1064, 868)                                     # khung nhìn, chừa chỗ cho viền trắng


def biggest(m, k=1):
    lab, n = nd.label(m); s = nd.sum(m, lab, range(1, n + 1)); return [lab == i + 1 for i in np.argsort(-s)[:k]]


def shapes():
    U = T.UP; four = T.regions(PHOTO, (WHITE, BLUE, RED, CREAM), BOX); inked = T.regions(PHOTO, (WHITE, BLUE), BOX) == 1; warm = T.regions(PHOTO, (BLUE, CREAM), BOX) == 1; red = T.regions(PHOTO, (BLUE, RED), BOX) == 1
    ring = biggest((four == 2) & red)[0]; small = (four == 2) & ~ring; letters = nd.binary_dilation(small, iterations=6)      # chữ và ngôi sao cũ: trả lại nền kem rồi đặt chữ mới
    solid = nd.binary_opening((four == 3) | letters, iterations=8); dove, book, banner = [m for m in biggest(solid & ~nd.binary_dilation(ring, iterations=2), 3)]
    grow = lambda m: nd.binary_fill_holes(biggest(nd.binary_dilation(m, iterations=10) & (((four == 3) | warm) & ~inked | letters) | m)[0])
    dove, book, banner = [grow(m) for m in (dove, book, banner)]
    def straight(m, a, b):                                       # hàng a..b: hai mép nối thẳng, bỏ chỗ chữ cũ đè lên viền
        a, b = round(a * U), round(b * U); e = [(np.nonzero(m[y])[0].min(), np.nonzero(m[y])[0].max()) for y in (a, b)]
        for y in range(a, b): k = (y - a) / (b - a); m[y] = False; m[y, round(e[0][0] + (e[1][0] - e[0][0]) * k):round(e[0][1] + (e[1][1] - e[0][1]) * k) + 1] = True
    straight(book, 176, 288); t = banner.T; a, b = 440 * U, 660 * U; e = np.array([np.nonzero(t[x])[0].min() for x in range(a, b)]); xs = np.arange(a, b); clear = ~nd.binary_dilation(small, iterations=10)[:, a:b][:int(130 * U)].any(0)
    top = np.polyval(np.polyfit(xs[clear], e[clear], 2), xs); top += np.interp(xs, (a, b), (e[:9].mean() - top[0], e[-9:].mean() - top[-1]))
    for x, y in zip(xs, top): low = np.nonzero(t[x])[0].max(); t[x] = False; t[x, round(y):low + 1] = True
    eye = [m for m in biggest(small, 6) if np.argwhere(m)[:, 1].mean() > 860 * U][0]; r = np.nonzero(eye.any(1))[0]; tip = np.nonzero(eye[:, np.nonzero(eye.any(0))[0].max() - 6])[0].mean() / U
    for y in range(round((tip - 7) * U), round((tip + 7) * U)): k = (y / U - tip + 7) / 14; q = [np.nonzero(dove[round((tip + s * 7) * U)])[0].max() for s in (-1, 1)]; right = round(q[0] + (q[1] - q[0]) * k); dove[y, right + 1:right + 12 * U] = False; dove[y, right - 12 * U:right + 1] = True
    base = biggest(nd.binary_closing(inked | ring | dove | book | banner, iterations=3))[0]; return base, ring, book, banner, dove, eye


def star(cx, cy, r, turn=0., inner=.382):
    return 'M' + 'L'.join(f'{cx + math.sin(t) * q:.1f} {cy - math.cos(t) * q:.1f}' for i in range(10) for t, q in [(turn + i * math.pi / 5, r if i % 2 == 0 else r * inner)]) + 'z'


def draw():
    base, ring, book, banner, dove, st = shapes(); d = lambda m, least=60, **k: ''.join(T.path(T.curves(q, **k)) for q in T.loops(m) if len(q) > least * T.UP)
    whole = d(nd.binary_fill_holes(base)); parts = dict(base=d(base), ring=d(ring), book=d(book), banner=d(banner), dove=d(dove))
    yx = np.argwhere(st) / T.UP; lo, hi = yx.min(0), yx.max(0); r = (hi[1] - lo[1]) / (2 * math.sin(math.radians(72))); parts['star'] = star((lo[1] + hi[1]) / 2 - 3, lo[0] + r + 1, r)
    # 1965 nằm gọn trong trang sách, nghiêng theo sách
    segs, w = G.line('1965', 'Black', 88, track=1.5); m = np.argwhere(book) / T.UP; row = lambda y: (lambda q: ((q.min() + q.max()) / 2))(m[np.abs(m[:, 0] - y) < .3][:, 1]); mid, slant = row(232), (row(290) - row(176)) / 114; k = 262 / w
    parts['year'] = G.svg(segs, lambda x, y: ((x - w / 2) * k + mid + slant * (y * k + 40), y * k + 272))
    # tên trường uốn theo dải băng
    m = np.argwhere(banner) / T.UP; xs = np.arange(436, 950, 6.); mids = np.array([(lambda q: (q.min() + q.max()) / 2)(m[np.abs(m[:, 1] - x) < .3][:, 0]) for x in xs]); c = np.polyfit(xs, mids, 3); y_, t_ = np.poly1d(c), np.poly1d(c).deriv()
    segs, w = G.line('THPT NGUYỄN TRÃI', 'Black', 35, track=2.); X0 = 697 - w / 2
    def bend(x, y): X = X0 + x; a = math.atan(t_(X)); return X - (y + 17.5) * math.sin(a), y_(X) + 4 + (y + 17.5) * math.cos(a)
    parts['name'] = G.svg(G.dense(segs, 12), bend); return whole, parts


def markup(whole, p, halo=26, extra=''):
    hexa = lambda c: '#%02x%02x%02x' % c
    return (f'<path fill="#fff" stroke="#fff" stroke-width="{halo}" stroke-linejoin="round" d="{whole}"/>' if halo else '') + f'<path fill="{hexa(BLUE)}" d="{p["base"]}"/><path fill="{hexa(RED)}" d="{p["ring"]}"/><path fill="{hexa(CREAM)}" d="{p["book"]}{p["banner"]}{p["dove"]}"/><path fill="{hexa(RED)}" d="{p["year"]}{p["name"]}{p["star"]}"/>'


if __name__ == '__main__':
    art = markup(*draw()); f = PAGE + 'school-logo.svg'
    open(f, 'w', encoding='utf8', newline='\n').write(f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{" ".join(map(str, VIEW))}">{art}</svg>\n'); print(f, os.path.getsize(f), 'byte')
