# System Python: hand bakes -> hand.glb, hand_n.webp, hand_m.webp, and the bone table for the game.
import sys, os; sys.path[:0] = [os.path.dirname(os.path.abspath(__file__)), os.path.dirname(os.path.dirname(os.path.abspath(__file__)))]
import numpy as np, json
from PIL import Image
from numba import njit
from scipy import ndimage as nd
from pack import write_glb
from paths import SITE

D = np.load('hand.npz'); p, n, uv, t, W, bones = (D[k] for k in ('p', 'n', 'uv', 'i', 'W', 'bones'))
im = {k: np.asarray(Image.open(f'hand_{k}.png').convert('RGB'), np.float32)[::-1] / 255 for k in ('normal', 'ao', 'data')}; S = im['normal'].shape[0]

@njit(cache=True)
def raster(uv, tri, val, S, out, hit):
    for k in range(len(tri)):
        i0, i1, i2 = tri[k]; a, b, c = uv[i0] * S - .5, uv[i1] * S - .5, uv[i2] * S - .5; d = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])
        if abs(d) < 1e-9: continue
        for y in range(max(0, int(min(a[1], b[1], c[1])) - 1), min(S, int(max(a[1], b[1], c[1])) + 3)):
            for x in range(max(0, int(min(a[0], b[0], c[0])) - 1), min(S, int(max(a[0], b[0], c[0])) + 3)):
                u = ((x - a[0]) * (c[1] - a[1]) - (y - a[1]) * (c[0] - a[0])) / d; v = ((b[0] - a[0]) * (y - a[1]) - (b[1] - a[1]) * (x - a[0])) / d
                if u >= -.004 and v >= -.004 and u + v <= 1.004:
                    hit[y, x] = 1
                    for j in range(val.shape[1]): out[y, x, j] = val[i0, j] * (1 - u - v) + val[i1, j] * u + val[i2, j] * v
def sm(a, b, v): q = np.clip((v - a) / (b - a), 0, 1); return q * q * (3 - 2 * q)

# blood under the skin: finger tips, knuckles, the edges of the palm
B = [dict(a=b[:3], d=b[3:6], n=b[6:9], L=b[9], r0=b[10], r1=b[11]) for b in bones]; digits = [B[i:i + 3] for i in range(0, 15, 3)]; red = np.zeros(len(p)); near = np.full(len(p), 9.)
for j, ch in enumerate(digits):
    last = ch[-1]; e = last['a'] + last['d'] * last['L']; red = np.maximum(red, np.exp(-(np.linalg.norm(p - e - last['d'] * .002 + last['n'] * .0025, axis=1) / (last['r1'] * 1.55)) ** 2) * .95)
    for i, b in enumerate(ch):
        if j == 4 and i == 0: continue
        q = p - b['a'] - b['n'] * b['r0'] * .8; red = np.maximum(red, np.exp(-(np.linalg.norm(q, axis=1) / (b['r0'] * (1.15 if i else 1.25))) ** 2) * (.62 if i else .55))
palm = sm(.002, -.010, p[:, 0]) * sm(.004, -.012, p[:, 2]) * sm(-.110, -.085, p[:, 2]); red = np.maximum(red, palm * (.30 + .30 * np.exp(-(((p[:, 1] + .002) / .030) ** 2 + ((p[:, 2] + .078) / .012) ** 2)) + .22 * np.exp(-((p[:, 1] - .026) / .014) ** 2 - ((p[:, 2] + .035) / .022) ** 2) + .22 * np.exp(-((p[:, 1] + .026) / .012) ** 2 - ((p[:, 2] + .035) / .026) ** 2)))
# white rim of the nails: distance to the tip along the last bone
rim = np.full(len(p), -1.)
for ch in digits:
    b = ch[-1]; q = p - b['a']; m = np.linalg.norm(p - b['a'] - b['d'] * b['L'], axis=1) < .017; u = q @ b['d'] - (b['L'] + b['r1'] * .62) + ((q @ np.cross(b['n'], b['d'])) / b['r1']) ** 2 * .0016; rim[m] = u[m]
out = np.zeros((S, S, 2), np.float32); hit = np.zeros((S, S), np.uint8); raster(uv.astype(float), t.astype(np.int64), np.stack([red, rim], 1), S, out, hit)
far = nd.distance_transform_edt(hit == 0, return_distances=False, return_indices=True); far = tuple(far)
N = im['normal'][far]; ao = nd.gaussian_filter(im['ao'][..., 0][far], .6); fine, broad, nail = (im['data'][..., k][far] for k in range(3)); red, rim = out[..., 0][far], out[..., 1][far]
crease = np.clip((.5 - fine) * 1.5 + (.5 - broad) * .7, 0, 1); nail = np.clip(nail, 0, 1); free = nail * sm(-.0019, -.0012, rim)
q8 = lambda a: Image.fromarray((np.clip(a, 0, 1)[::-1] * 255 + .5).astype(np.uint8))
q8(np.dstack([N[..., 0], N[..., 1], ao])).save(SITE + 'textures/hand_n.webp', quality=92, method=6); q8(np.dstack([red, nail * .7 + free * .3, crease])).save(SITE + 'textures/hand_m.webp', quality=88, method=6)

# triangles past the cuff go last, so a sleeve can leave them out
fn = np.cross(p[t[:, 1]] - p[t[:, 0]], p[t[:, 2]] - p[t[:, 0]]); print('faces against their normals', int(((fn * n[t].sum(1)).sum(1) <= 0).sum()))
# the bare arm goes on past the elbow: pull the open end out along z
_, weld = np.unique(np.round(p * 2e5).astype(np.int64), axis=0, return_inverse=True); weld = weld.ravel(); e = np.concatenate([t[:, [0, 1]], t[:, [1, 2]], t[:, [2, 0]]]); k = np.sort(weld[e], 1); _, inv, cnt = np.unique(k, axis=0, return_inverse=True, return_counts=True); rim_ = e[(cnt[inv.ravel()] == 1) & (p[e, 2].min(1) > .2)]
ids = np.unique(rim_); new = {int(v): len(p) + j for j, v in enumerate(ids)}; q = p[ids].copy(); q[:, :2] *= 1.22; q[:, 2] = .74; J, Wt = D['joints'], D['weights']; print('arm end', len(rim_), 'edges')
p = np.concatenate([p, q]); n = np.concatenate([n, n[ids]]); uv = np.concatenate([uv, uv[ids]]); J = np.concatenate([J, J[ids]]); Wt = np.concatenate([Wt, Wt[ids]]); t = np.concatenate([t, np.array([(b, a, new[int(a)]) for a, b in rim_]), np.array([(b, new[int(a)], new[int(b)]) for a, b in rim_])])
fn = np.cross(p[t[:, 1]] - p[t[:, 0]], p[t[:, 2]] - p[t[:, 0]]); print('faces against their normals', int(((fn * n[t].sum(1)).sum(1) <= 0).sum()))
tris, size = write_glb(SITE + 'models/hand.glb', [dict(name='hand', p=p, n=n, uv=uv, i=t, joints=J, weights=Wt)]); print(tris, 'tris', size // 1024, 'KB', [os.path.getsize(SITE + f'textures/hand_{k}.webp') // 1024 for k in 'nm'], 'KB')
names = ['index', 'middle', 'ring', 'pinky', 'thumb']; f = lambda v: '[' + ', '.join(('%.4f' % x).replace('0.', '.', 1) if abs(x) < 1 else '%.4f' % x for x in v) + ']'
for i, b in enumerate(bones): print(f'  [{f(b[:3])}, {f(b[3:6])}, {f(b[6:9])}, {b[9]:.4f}, {b[10]:.4f}, {b[11]:.4f}],   // {names[i // 3]} {i % 3 + 1}')
