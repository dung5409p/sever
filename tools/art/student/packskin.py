# npz of the skin meshes -> game file
import sys, os; sys.path[:0] = [os.path.dirname(os.path.abspath(__file__)), os.path.dirname(os.path.dirname(os.path.abspath(__file__)))]
import numpy as np
from pack import write_glb
from paths import SITE
D = np.load('skin.npz')
M = [dict(name=k, **{a: D[f'{k}_{a}'] for a in ('p', 'n', 'i', 'uv', 'pbr', 'joints', 'weights')}) for k in ('head_m', 'head_f', 'hands', 'arms')]
t, n = write_glb(SITE + 'models/student_skin.glb', M); print(t, 'tris', n // 1024, 'KB')
