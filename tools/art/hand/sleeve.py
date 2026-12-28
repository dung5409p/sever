# System Python: sleeves for the first-person arm. Same frame as the hand: forearm along +z from the wrist, thumb side +y,
# palm -x. Every sleeve is a grid (around, along), so its texture is simply that grid unrolled and nothing has to be ray baked
# except the shade in the folds. Args: name [steps]
import sys, os, time; sys.path[:0] = [os.path.dirname(os.path.abspath(__file__)), os.path.dirname(os.path.dirname(os.path.abspath(__file__)))]
from hand import *
import clothnb as C
from scipy import ndimage as nd
from numba import njit, prange
TAU = 2 * math.pi; END = .335
def arm_at(z): return [np.interp(z, _AS[:, 0], _AS[:, i]) for i in (1, 2)]
def mixs(a, b, z, x): t = np.clip((x - a[0]) / (b[0] - a[0]), 0, 1); return a[1] + (b[1] - a[1]) * t
# cuff start, cuff length, cuff half axes (y, x), sleeve half axes along z, extra length, extra girth
STYLE = dict(
    shirt=dict(z0=.034, cuff=.054, ring=(.0345, .0285), body=[(.088, .0385, .0325), (.112, .0470, .0425), (.190, .0500, .0465), (.335, .0535, .0505)], long=.135, wide=.02, bend=((.012, .60), (.026, .26)), push=.026, g=2.6, seed=3, amp=.055),
    knit=dict(z0=.032, cuff=.050, ring=(.0312, .0238), body=[(.082, .0400, .0340), (.102, .0545, .0505), (.170, .0565, .0530), (.335, .0600, .0570)], long=.095, wide=.0, bend=((.014, .95), (.034, .75)), push=.022, g=2.6, seed=8, amp=.050),
    slim=dict(z0=.026, cuff=.012, ring=(.0322, .0245), body=[(.038, .0326, .0250), (.100, .0360, .0300), (.190, .0438, .0408), (.335, .0470, .0455)], long=.050, wide=.0, bend=((.013, .85), (.030, .60)), push=.010, g=1.6, seed=5, amp=.030))

def ring_pts(a, b, th): return np.stack([b * np.cos(th), a * np.sin(th)], -1)               # x, y
def simulate(name, steps):
    S = STYLE[name]; nth, dz = 120, .0029; z1 = S['z0'] + S['cuff'] + .0015; zz = np.linspace(z1, END, int((END - z1) / dz) + 1); th = np.arange(nth) / nth * TAU - math.pi; B_ = np.array(S['body'])
    a, b = (np.interp(zz, B_[:, 0], B_[:, i]) for i in (1, 2)); rng = np.random.default_rng(S['seed']); W = nd.gaussian_filter(rng.normal(size=(len(zz), nth)), (2.6, 13), mode=('nearest', 'wrap')); W /= np.abs(W).max()
    X = np.zeros((len(zz), nth, 3)); r = 1 + S['amp'] * W * np.minimum(1, (zz - z1) / .012)[:, None] * np.minimum(1, (END - zz) / .02)[:, None]
    X[..., 0] = b[:, None] * np.cos(th) * r; X[..., 1] = a[:, None] * np.sin(th) * r; X[..., 2] = zz[:, None]
    rest = X.copy(); ra, rb = S['ring']; X[0, :, :2] = ring_pts(ra - .0006, rb - .0006, th); n = len(zz)
    v = X.reshape(-1, 3); j = np.arange(nth); q = np.concatenate([np.stack([i * nth + j, i * nth + (j + 1) % nth, (i + 1) * nth + (j + 1) % nth, (i + 1) * nth + j], 1) for i in range(n - 1)])
    pin = np.zeros(len(v), bool); pin[:nth] = True; pin[-nth:] = True
    def loose(m): g = np.zeros_like(m); g[:, 2] = S['long']; g[:, 0] = g[:, 1] = S['wide']; return g
    c = C.Cloth(rest.reshape(-1, 3), q, pin, loose, bend=S['bend'], reach=(.050,)); c.x[:] = v.astype(np.float32)
    field = C.Grid(forearm, (-.10, -.10, -.02), (.10, .10, END + .03), .0016); k = 10
    for s in range(k):                                     # the elbow end comes closer, the cloth gathers
        c.x[-nth:, 2] = END - S['push'] * (s + 1) / k; c.run(field, max(8, steps // (k + 4)), gravity=S['g'], gap=.0016, friction=.30, thick=.0065, iters=50, dt=1 / 110, label=name)
    c.run(field, steps // 3, gravity=S['g'], gap=.0016, friction=.5, thick=.0065, iters=60, dt=1 / 110, drag=.96, label=name); print(name, len(v), 'strain', np.round(c.strain(), 3), flush=True)
    x = C.smooth(c.x.astype(float), q, 9); np.savez(name + '_sim.npz', x=x.reshape(n, nth, 3), th=th, zz=zz); return x.reshape(n, nth, 3)

if __name__ == '__main__':
    t = time.time(); simulate(sys.argv[1], int(sys.argv[2]) if len(sys.argv) > 2 else 240); print(round(time.time() - t, 1), 's')
