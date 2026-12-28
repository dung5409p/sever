# System Python: raw bakes -> the two textures of an outfit + its game mesh. Args: module in.npz outdir name
import sys, os; sys.path[:0] = [os.path.dirname(os.path.abspath(__file__)), os.path.dirname(os.path.dirname(os.path.abspath(__file__)))]
from importlib import import_module
import numpy as np
from numba import njit
from PIL import Image
from scipy import ndimage as nd

@njit(cache=True)
def _fill(uv, tri, val, size, out):
    for k in range(len(tri)):
        a, b, c = uv[tri[k, 0]] * size - .5, uv[tri[k, 1]] * size - .5, uv[tri[k, 2]] * size - .5
        d = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])
        if abs(d) < 1e-9: continue
        for y in range(max(0, int(min(a[1], b[1], c[1])) - 1), min(size, int(max(a[1], b[1], c[1])) + 3)):
            for x in range(max(0, int(min(a[0], b[0], c[0])) - 1), min(size, int(max(a[0], b[0], c[0])) + 3)):
                u = ((x - a[0]) * (c[1] - a[1]) - (y - a[1]) * (c[0] - a[0])) / d; v = ((b[0] - a[0]) * (y - a[1]) - (b[1] - a[1]) * (x - a[0])) / d
                if u >= -.004 and v >= -.004 and u + v <= 1.004: out[y, x] = val[k]

def line(d, w): return np.exp(-(d / w) ** 2)
def edge(d, w=.0007): return 1 / (1 + np.exp(np.clip(-d / w * 2.2, -40, 40)))       # 1 where d > 0, soft over w
def stitch(d, along, w=.0008, pitch=.0052): return line(d, w) * (.35 + .65 * (np.sin(along * 2 * np.pi / pitch) > -.35))

class Sheet:
    """Everything known about each texel, and the layers painted on it."""
    def __init__(self, D):
        s = self.size = D['NORMAL'].shape[0]; keep = D['tp'] < 90; self.names = [str(n) for n in D['names']]
        lipless = keep.copy(); uv = D['uv']; t = D['i']; e1, e2 = uv[t[:, 1]] - uv[t[:, 0]], uv[t[:, 2]] - uv[t[:, 0]]; ar = np.abs(e1[:, 0] * e2[:, 1] - e1[:, 1] * e2[:, 0]); lipless &= ar > 1e-9
        self.id = np.full((s, s), -1, np.int16); _fill(uv.astype(np.float64), t[lipless].astype(np.int64), D['tp'][lipless].astype(np.int16), s, self.id)
        self.solid = (D['NORMAL'][..., 3] > .5) & (self.id >= 0); self.P = (D['REST'][..., :3].astype(np.float32) - .5) * 2
        self.n = D['NORMAL'][..., :3].astype(np.float32) * 2 - 1; self.ao = D['AO'][..., 0].astype(np.float32); self.h = np.zeros((s, s), np.float32); self.M = np.zeros((s, s, 3), np.float32); self.shade = np.ones((s, s), np.float32); self.spare = D['spare'] * s - .5
        p = D['p']; A = np.linalg.norm(np.cross(p[t[:, 1]] - p[t[:, 0]], p[t[:, 2]] - p[t[:, 0]]), axis=1); self.scale = np.ones((s, s), np.float32) * 600
        for i in range(len(self.names)):
            m = lipless & (D['tp'] == i)
            if m.any(): self.scale[self.id == i] = s * np.sqrt(ar[m].sum() / max(A[m].sum(), 1e-12))
    def at(self, *names):
        """Boolean mask of the named pieces with their rest coordinates (x, y, z)."""
        m = np.isin(self.id, [i for i, n in enumerate(self.names) if n in names or any(n.startswith(k[:-1]) for k in names if k.endswith('*'))]); return m, self.P[m].T
    def raise_(self, m, h): self.h[m] += h.astype(np.float32)
    def finish(self, strength=1.):
        s = self.size; m = self.solid
        i = nd.distance_transform_edt(~m, return_distances=False, return_indices=True)         # spread the islands outwards
        h, sc = self.h[tuple(i)], self.scale[tuple(i)]; gx = np.zeros_like(h); gy = np.zeros_like(h); gx[:, 1:-1] = (h[:, 2:] - h[:, :-2]) * .5; gy[1:-1] = (h[2:] - h[:-2]) * .5
        n = self.n[tuple(i)].copy(); n /= np.maximum(np.linalg.norm(n, axis=2, keepdims=True), 1e-6); z = np.maximum(n[..., 2:3], .15); xy = n[..., :2] / z * strength
        xy -= np.stack([gx, gy], 2) * sc[..., None]; n = np.concatenate([xy, np.ones_like(z)], 2); n /= np.linalg.norm(n, axis=2, keepdims=True)
        ao = np.clip(nd.gaussian_filter(self.ao[tuple(i)], .7), 0, 1) * self.shade[tuple(i)]; N = np.dstack([n[..., 0] * .5 + .5, n[..., 1] * .5 + .5, ao]); M = np.clip(self.M[tuple(i)], 0, 1); assert np.isfinite(N).all() and np.isfinite(M).all(), 'not a number in the paint'
        x, y = (int(round(float(v))) for v in self.spare); r = 7; k = (slice(max(0, y - r), y + r + 1), slice(max(0, x - r), x + r + 1)); N[k] = (.5, .5, 1.); M[k] = 0.; return N, M          # the spare square stays plain

def ink(S, m, d):
    """Printed colour from a signed distance in metres (positive inside): a ramp three texels wide, sharpened again by the shader."""
    return np.clip(.5 + d * S.scale[m] / 3., 0, 1)
def signed(A):
    """Signed distance in pixels to the .5 outline of an image, positive inside."""
    i = A > .5; return (nd.distance_transform_edt(i) - nd.distance_transform_edt(~i)).astype(np.float32) - np.where(i, .5, -.5)
def print_(S, m, img, u, v, cx, cy, w):
    """A picture or a line of text (bottom row first) `w` metres wide, centred on (cx, cy)."""
    if img.ndim == 3: return np.stack([print_(S, m, img[..., c], u, v, cx, cy, w) for c in range(img.shape[2])], -1)
    H, W = img.shape; D_ = signed(img); x = ((u - cx) / w + .5) * W - .5; y = ((v - cy) / (w * H / W) + .5) * H - .5; return ink(S, m, nd.map_coordinates(D_, [y, x], order=1, cval=-99.) * w / W)

def logo():
    im = np.asarray(Image.open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'school_logo.jpg')).convert('RGB').crop((0, 90, 1040, 930)), np.float32); d = lambda c: np.linalg.norm(im - np.array(c, np.float32), axis=2)
    r, b, w = d((182, 46, 49)), d((22, 74, 131)), np.minimum(d((255, 245, 218)), d((255, 255, 255))); r, b, w = (np.exp(-(x / 60) ** 2) for x in (r, b, w)); t = r + b + w + 1e-4; return np.dstack([r / t, b / t])[::-1]
def place(img, u, v, cx, cy, w):
    """Sample img (bottom row first) centred on (cx, cy), `w` wide, at coordinates u, v."""
    H, W = img.shape[:2]; x = ((u - cx) / w + .5) * W; y = ((v - cy) / (w * H / W) + .5) * H; ok = (x > 0) & (x < W - 1) & (y > 0) & (y < H - 1); k = max(1, int(W / 160)); img = nd.uniform_filter(img, (k, k, 1)) if img.ndim == 3 else nd.uniform_filter(img, k)
    out = np.zeros((len(u),) + img.shape[2:], np.float32); out[ok] = img[y[ok].astype(int), x[ok].astype(int)]; return out

if __name__ == '__main__':
    mod, src, outdir, name = sys.argv[1:5]; m = import_module(mod); D = np.load(src); S = Sheet(D); m.paint(S); N, M = S.finish()
    q = lambda a: Image.fromarray((np.clip(a, 0, 1)[::-1] * 255 + .5).astype(np.uint8))
    q(N).save(f'{outdir}/student_{name}_n.webp', quality=90, method=6); used = M.max() > .02
    q(M).save(f'{outdir}/student_{name}_m.webp', quality=86, method=6)
    if len(sys.argv) > 5: q(np.concatenate([N, M], 1)).save(sys.argv[5], quality=88)
    print(name, [os.path.getsize(f'{outdir}/student_{name}_{k}.webp') // 1024 for k in 'nm'], 'KB')
