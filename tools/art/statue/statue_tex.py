import os, sys; sys.path[:0] = [os.path.dirname(os.path.abspath(__file__)), os.path.dirname(os.path.dirname(os.path.abspath(__file__)))]
import numpy as np
from PIL import Image
from scipy import ndimage as nd
from pack import write_glb
from paths import SITE
R = SITE
rd = lambda k: np.asarray(Image.open(f'statue_{k}.png').convert('RGB'), np.float32) / 255
N, AO, D = rd('normal'), rd('ao')[..., 0], rd('data'); S = AO.shape[0]
fine, broad = D[..., 0], D[..., 1]
rng = np.random.default_rng(4)
def cloud(s, o=4):
    out = np.zeros((S, S), np.float32); a = 1; t = 0
    for i in range(o):
        n = max(2, int(S / s * 2 ** i)); g = rng.random((n, n)).astype(np.float32)
        out += a * np.asarray(Image.fromarray(g).resize((S, S), Image.BICUBIC)); t += a; a *= .55
    out /= t; return (out - out.mean()) / out.std()
smooth = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))
mix = lambda a, b, t: a + (b - a) * t[..., None]
c1, c2, c3 = cloud(180), cloud(60), cloud(14, 3)
base = np.array((.300, .165, .072)); warm = np.array((.420, .240, .105)); gold = np.array((.780, .500, .215)); dark = np.array((.060, .036, .022)); verd = np.array((.115, .205, .160))
col = np.broadcast_to(base, (S, S, 3)).copy(); col = mix(col, warm, np.clip(.45 + .30 * c1, 0, 1))
wear = np.clip(smooth(.545, .72, fine) * .55 + smooth(.60, .86, broad) * .55 + .05 * c2, 0, 1) * smooth(.35, .85, AO)
col = mix(col, gold, wear * .62)
grime = np.clip((1 - smooth(.28, .80, AO)) * .85 + (1 - smooth(.30, .47, fine)) * .55 + .06 * c2, 0, 1)
col = mix(col, dark, grime * .78)
pat = np.clip((1 - smooth(.22, .66, AO + .05 * c2)) * .75 + smooth(.9, 2.2, c1 + .5 * c2) * .30, 0, 1) * (1 - wear)
col = mix(col, verd, pat * .42)
col *= (1 + .045 * c3 + .05 * c2)[..., None]
srgb = np.where(col <= .0031308, col * 12.92, 1.055 * np.clip(col, 1e-6, 1) ** (1 / 2.4) - .055)
rough = np.clip(.44 + .20 * grime + .22 * pat - .13 * wear + .030 * c3 + .03 * c1, .22, .92); metal = np.clip(.96 - .50 * pat - .22 * grime, .25, 1)
ao = np.clip(AO ** 1.15, 0, 1)
def save(a, name, size, q):
    im = Image.fromarray((np.clip(a, 0, 1) * 255 + .5).astype(np.uint8)).resize((size, size), Image.LANCZOS); im.save(R + 'textures/' + name, quality=q, method=6); return im
import os
save(srgb, 'statue_albedo.webp', 1024, 86); save(np.stack([ao, rough, metal], -1), 'statue_orm.webp', 1024, 88)
save(N, 'statue_normal.webp', 2048, 90)
G = np.load('statue.npz')
i = G['i']; pot = G['p'][i].mean(1)[:, 0] > .95; P2 = G['p'] - np.array((1.4, 0, 0))
print(write_glb(R + 'models/statue.glb', [dict(name='statue', p=G['p'], n=G['n'], uv=G['uv'], i=i[~pot]), dict(name='censer', p=P2, n=G['n'], uv=G['uv'], i=i[pot])]))
for f in ('textures/statue_albedo.webp', 'textures/statue_orm.webp', 'textures/statue_normal.webp', 'models/statue.glb'): print(f, os.path.getsize(R + f) // 1024, 'KB')
