import sys, os; sys.path[:0] = [os.path.dirname(os.path.abspath(__file__)), os.path.dirname(os.path.dirname(os.path.abspath(__file__)))]
import numpy as np
from pack import write_glb
from paths import SITE
R = SITE + 'models/bikes.glb'
G = np.load('bikes.npz'); names = sorted({k.split('/')[0] for k in G}); print(write_glb(R, [dict(name=k, **{q: G[f'{k}/{q}'] for q in ('p', 'n', 'i', 'color', 'pbr')}) for k in names]), os.path.getsize(R) // 1024, 'KB')
