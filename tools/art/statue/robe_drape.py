# System Python: drape robe and sleeves together.
import sys, os, time; sys.path[:0] = [os.path.dirname(os.path.abspath(__file__)), os.path.dirname(os.path.dirname(os.path.abspath(__file__)))]
import numpy as np
from nt_body import *
import clothnb as C
src, dst = sys.argv[1:3]; steps = int(sys.argv[3]) if len(sys.argv) > 3 else 240
D = np.load(src); t = time.time()
rv = C.fair_border(C.smooth(D['v'], D['q'], 5), D['q'], 60); sv = C.fair_border(C.smooth(D['sv'], D['sq'], 5), D['sq'], 60)
v = np.concatenate([rv, sv]); q = np.concatenate([D['q'], D['sq'] + len(rv)]); isS = np.arange(len(v)) >= len(rv)
grid = C.Grid(lambda p: np.minimum(body(p), p[1] - F(.004)), (-1.05, -.05, -.95), (1.05, 1.45, 1.05), .007)
print('grid', round(time.time() - t, 1), grid.a.shape, flush=True)
pin = np.where(isS, np.abs(v[:, 0]) < .185, (v[:, 1] > 1.225) & (np.abs(v[:, 0]) < .19))
def loose(m):
    g = np.zeros_like(m); x, y, z = m.T
    low = np.clip((.60 - y) / .5, 0, 1); torso = np.clip((y - .78) / .10, 0, 1)
    g[:, 0] = .04 + .34 * low ** .6 + .11 * torso; g[:, 2] = .04 + .26 * low ** .6 + .07 * torso; g[:, 1] = .05 * torso
    return g
def loose_all(m):
    g = loose(m); far = (np.abs(m[:, 0]) > .33) & (m[:, 1] > .60)
    g[far] = (.06, .04, .06)
    return g
c = C.Cloth(v, q, pin, loose_all, bend=((.036, .22), (.075, .05)), reach=(.15,))
belt = ~isS & (v[:, 1] > .775) & (v[:, 1] < .845)
c.snug[belt] = .010
a = attr(sleeve0, v[~isS]) < .015; b = attr(robe0, v[isS]) < .015
c.solid[:len(rv)][a] = 0; c.solid[len(rv):][b] = 0
print('verts', len(v), 'links', c.links, 'ghost', a.sum(), b.sum(), round(time.time() - t, 1), flush=True)
x = c.run(grid, steps, thick=.013, label='drape')
print('strain', c.strain())
x = x.astype(np.float64); R, S = x[:len(rv)], x[len(rv):]
np.savez(dst, v=C.fair_border(R, D['q'], 10), q=D['q'], sv=C.fair_border(S, D['sq'], 10), sq=D['sq'], h=C.hem_weight(R, D['q']), sh=C.hem_weight(S, D['sq']))
