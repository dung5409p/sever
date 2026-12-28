# npz of a finished outfit -> game file. Args: name
import sys, os; sys.path[:0] = [os.path.dirname(os.path.abspath(__file__)), os.path.dirname(os.path.dirname(os.path.abspath(__file__)))]
import numpy as np, shutil
from pack import write_glb
from paths import SITE
from cuffs import cuffs

name = sys.argv[1]; D = np.load(name + '_2.npz')
out = SITE + f'models/student_{name}.glb'
t, n = write_glb(out, [dict(name='fit', p=D['p'], n=D['n'], uv=D['uv'], i=D['i'], joints=D['joints'], weights=D['weights'], slot=D['slot'])])
if name in ('shirt', 'jacket', 'sport', 'hoodie', 'vest', 'aodai'): cuffs(out)          # trouser hems follow the shoes
for k in 'nm': shutil.copy(f'out/student_{name}_{k}.webp', SITE + f'textures/student_{name}_{k}.webp')
print(name, t, 'tris', n // 1024, 'KB')
