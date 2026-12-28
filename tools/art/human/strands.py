"""Ảnh sợi tóc cho thẻ tóc: real_hair.webp, sáu cột từ lọn đặc đến sợi con, chân tóc ở trên, ngọn ở dưới.

Ảnh xám một kênh: 0 là khe hở, từ 0.7 đến 1 là sắc độ của sợi. Thân lọn luôn kín, chỉ mép và ngọn mới tơi,
nên khi thu nhỏ mái tóc không bị lấm tấm.
"""
import os, sys; sys.path[:0] = [os.path.dirname(os.path.abspath(__file__)), os.path.dirname(os.path.dirname(os.path.abspath(__file__)))]
import numpy as np
from PIL import Image, ImageDraw
from paths import SITE

W, H, S = 768, 1024, 4
# số lọn, chỗ bắt đầu vuốt nhọn, độ dài ngọn (từ, đến), bề rộng phủ của cột, sợi mỗi lọn, sợi lạc
COLS = [(1, .72, (.99, 1.), .96, 420, .0), (5, .50, (.82, 1.), .95, 90, .012), (3, .36, (.74, 1.), .93, 130, .014), (2, .22, (.78, 1.), .88, 150, .016), (1, .08, (.97, 1.), .74, 190, .02), (3, .0, (.55, 1.), .66, 9, .0)]
SOLID = (752, 1008)                              # góc đặc cho dây buộc tóc

def column(k, seed):
    n, narrow, (lo, hi), cover, count, stray = COLS[k]; w = W // len(COLS); r = np.random.default_rng(seed); im = Image.new('L', (w * S, H * S)); d = ImageDraw.Draw(im); t = np.linspace(0, 1, 60); bottom = (H - 8) * S
    X = lambda x: (np.clip(x, -.985, .985) * .5 + .5) * w * S
    place = (np.arange(n) + .5) / n * 2 - 1; ends = np.linspace(lo, hi, n); r.shuffle(ends); lines = []
    for c in range(n):
        c0 = place[c] * cover * (1 - .5 / n) if n > 1 else 0; c1 = c0 * r.uniform(.55, .95) + r.uniform(-.10, .10) * (n > 1 or k == 4); half = cover / n * (1.22 if n > 1 else 1.); phase, bend = r.uniform(0, 6.3), r.uniform(.6, 1.) * (.0 if k == 0 else .045); shade = r.normal(0, .05)
        def axis(s): return c0 + (c1 - c0) * s ** 1.5 + bend * np.sin(s * 4.2 + phase) * s
        def wide(s): q = np.clip((s - narrow) / max(ends[c] - narrow, .01), 0, 1); return half * (1 - q ** 1.5 * (.93 if k else .22))
        if k < 5:
            s = np.linspace(0.012, ends[c] * (.985 if k else .74), 60); a, b = axis(s) - wide(s), axis(s) + wide(s); jag = r.normal(0, .010, (2, 60)); d.polygon(list(zip(X(a + jag[0]), s * bottom)) + list(zip(X(b + jag[1])[::-1], s[::-1] * bottom)), fill=int(255 * (.7 + .3 * .32)))
        for i in range(count):
            u = r.uniform(-.97, .97); lost = r.uniform() < stray; e = ends[c] * (r.uniform(.90, 1.004) if k in (1, 2, 3, 4) else r.uniform(.72, 1.) if k == 0 else r.uniform(.8, 1.)); s = r.uniform(0, .02) + e * t; s = np.minimum(s, 1); body = wide(s) if k < 5 else np.full_like(s, .05) * (1 - .6 * s)
            x = axis(s) + (u * body if not lost else u * (half * (1 - .45 * s) if k < 5 else .22 * (.3 + s))) + r.uniform(.002, .009) * np.sin(s * r.uniform(4, 11) + r.uniform(0, 6.3)); tone = np.clip(r.normal(.60, .115) + shade + .05 * np.sin(u * 9 + phase), .22, .98); lines.append((x, s, tone, lost))
    r.shuffle(lines)
    for x, s, tone, lost in lines:
        px, py = X(x), s * bottom
        for j in range(len(t) - 1): d.line([(px[j], py[j]), (px[j + 1], py[j + 1])], fill=int(255 * (.7 + .3 * tone)), width=max(1, int(round((1.55 if k < 5 else 2.4) * S * (1 - .55 * (j / len(t)) ** 3) * (.75 if lost else 1)))))
    return np.asarray(im, np.float32).reshape(H, S, w, S).mean((1, 3)) / 255

if __name__ == '__main__':
    a = np.concatenate([column(k, 40 + k) for k in range(len(COLS))], 1); x, y = SOLID; a[y - 15:, x - 15:] = .85; w = W // len(COLS)
    Image.fromarray((np.clip(a, 0, 1) * 255 + .5).astype(np.uint8)).convert('RGB').save(SITE + 'textures/real_hair.webp', quality=86, method=6); print('real_hair', os.path.getsize(SITE + 'textures/real_hair.webp') // 1024, 'KB', 'phủ', [round(float((a[:, k * w:(k + 1) * w] > .3).mean()), 2) for k in range(len(COLS))])
