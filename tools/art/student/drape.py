# System Python: drape every garment of a set over the body. Args: module in out steps [names]
import sys, os, time; sys.path[:0] = [os.path.dirname(os.path.abspath(__file__)), os.path.dirname(os.path.dirname(os.path.abspath(__file__)))]
from importlib import import_module
from st_body import *
import clothnb as C
mod, src, dst, steps = sys.argv[1:5]; m = import_module(mod); D = np.load(src); steps = int(steps); only = sys.argv[5].split(',') if len(sys.argv) > 5 else None
names = [k[:-2] for k in D.files if k.endswith('_v')]; out = {}; t = time.time()
if only and os.path.exists(dst): out = dict(np.load(dst))
under = getattr(m, 'UNDER', {}); under = {k: f for k, f in under.items()}
base = C.Grid(body, (-.50, -.04, -.26), (.50, 1.24, .26), .004)
print('field', round(time.time() - t, 1), flush=True)
for n in names:
    if only and n not in only: continue
    v, q = D[n + '_v'].astype(float), D[n + '_q']
    v = C.fair_border(C.smooth(v, q, 6), q, 60)
    pin, loose, o = m.sim(n, v)
    grid = base
    if n in under: grid = C.Grid(lambda p, f=under[n]: np.minimum(body(p), f(p)), (-.50, -.04, -.30), (.50, 1.24, .30), .004)
    run = dict(gap=.0035, friction=.45, thick=.011, iters=50, dt=1 / 100, label=n); run.update(o.pop('run', {})); st = int(steps * o.pop('time', 1.))
    c = C.Cloth(v, q, pin, loose, **o)
    if hasattr(m, 'tune'): m.tune(n, c, v)
    x = c.run(grid, st, **run); print(n, len(v), 'strain', np.round(c.strain(), 3), round(time.time() - t, 1), 's', flush=True)
    x = C.smooth(x.astype(float), q, 4); out[n + '_v'] = x.astype(np.float32); out[n + '_q'] = q; out[n + '_r'] = v.astype(np.float32)
np.savez(dst, **out)
