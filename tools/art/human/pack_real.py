"""npz -> real_skin.glb (đầu, bàn tay, cánh tay của hai giới) và real_head_<mb mc fb fc>.glb (bốn gương mặt nữa).  python pack_real.py"""
import os, sys; sys.path[:0] = [os.path.dirname(os.path.abspath(__file__)), os.path.dirname(os.path.dirname(os.path.abspath(__file__)))]
import numpy as np
from pack import write_glb
from paths import SITE

def top4(W):
    i = np.argsort(-W, 1)[:, :4]; w = np.take_along_axis(W, i, 1); w[w < .02] = 0; w /= w.sum(1, keepdims=True); i[w == 0] = 0
    q = np.floor(w * 255).astype(int); q[np.arange(len(q)), np.argmax(q, 1)] += 255 - q.sum(1); return i.astype(np.uint8), q.astype(np.uint8)
def meshes(g, folder='.', parts=('head', 'hands', 'arms')):
    D = np.load(f'{folder}/skin_{g}.npz'); out = []
    for nm in parts:
        q = {k: D[f'{nm}_{k}'] for k in ('p', 'n', 'px', 'i', 'W', 'ao', 'kind', 'blink', 'smile')}; j, w = top4(q['W'].copy()); n = len(j); red = np.zeros(n)
        out.append(dict(name=f'{nm}_{g}', p=q['p'], n=q['n'], i=q['i'], uv=np.stack([q['px'][:, 0] / 1024, 1 - q['px'][:, 1] / 1024], 1), pbr=np.stack([q['ao'], red, q['kind'], np.zeros(n)], 1), joints=j, weights=w,
                        blink=np.concatenate([q['blink'], np.zeros((n, 1))], 1) if nm == 'head' else None, smile=np.concatenate([q['smile'], np.zeros((n, 1))], 1) if nm == 'head' else None))
    return out
if __name__ == '__main__':
    M = meshes('m') + meshes('f'); t, n = write_glb(SITE + 'models/real_skin.glb', M); print(t, 'tris', n // 1024, 'KB')
    for g in ('mb', 'mc', 'fb', 'fc'): t, n = write_glb(SITE + f'models/real_head_{g}.glb', meshes(g, parts=('head',))); print(g, t, 'tris', n // 1024, 'KB')
