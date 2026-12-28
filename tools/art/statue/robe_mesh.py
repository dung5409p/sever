# Blender: level-set meshes of the garments before the simulation.
import sys, os; sys.path[:0] = [os.path.dirname(os.path.abspath(__file__)), os.path.dirname(os.path.dirname(os.path.abspath(__file__)))]
from nt_body import *
out = sys.argv[sys.argv.index('--') + 1]; vox = float(sys.argv[sys.argv.index('--') + 2])
v, q = Field(robe0, (-.75, -.05, -.75), (.75, 1.45, .9), vox).mesh()
v, q = drop_faces(v, q, (v[:, 1] > .075 + .035 * (v[:, 2] > .35)) & ~((np.hypot(v[:, 0], (v[:, 2] + .055) * .85) < .098) & (v[:, 1] > 1.19)) & (v[:, 1] < 1.30))
sv, sq = Field(sleeve0, (-1., .3, -.6), (1., 1.45, .8), vox).mesh()
sv, sq = drop_faces(sv, sq, (sleeve_end(sv) < 0) & (np.abs(sv[:, 0]) > .165))
print('robe', len(v), 'sleeves', len(sv))
np.savez(out, v=v, q=q, sv=sv, sq=sq)
