# Blender: level-set meshes of a garment set. Args: module voxel out
from importlib import import_module
import sys, os; sys.path[:0] = [os.path.dirname(os.path.abspath(__file__)), os.path.dirname(os.path.dirname(os.path.abspath(__file__)))]
from st_body import *
a = sys.argv[sys.argv.index('--') + 1:]; m = import_module(a[0]); vox = float(a[1]); out = {}
for name, (fn, lo, hi, keep) in m.GARMENTS.items():
    v, q = Field(fn, lo, hi, vox).mesh()
    ok = keep(v); f = q[ok[q].all(1)]; used = np.unique(f); re = np.full(len(v), -1); re[used] = np.arange(len(used))
    out[name + '_v'] = v[used]; out[name + '_q'] = re[f]; print(name, len(used), 'verts', len(f), 'quads', flush=True)
np.savez(a[2], **out)
