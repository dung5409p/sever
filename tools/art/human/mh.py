"""Đọc dữ liệu MakeHuman (CC0): lưới gốc, các đích biến dạng, đồ gắn theo lưới (.mhclo)."""
import os, json, gzip, functools, numpy as np
ROOT = os.environ.get('MH') or os.path.dirname(os.path.abspath(__file__)).replace('\\', '/') + '/../mh'
DATA = ROOT + '/src/makehuman/data/'
SYS = ROOT + '/sys/'

def read_obj(path):
    V, VT, F, FT, G, M = [], [], [], [], [], []; g = m = ''
    for line in open(path, encoding='utf8', errors='replace'):
        t = line.split()
        if not t: continue
        if t[0] == 'v': V.append([float(x) for x in t[1:4]])
        elif t[0] == 'vt': VT.append([float(x) for x in t[1:3]])
        elif t[0] == 'g': g = t[1] if len(t) > 1 else ''
        elif t[0] == 'usemtl': m = t[1] if len(t) > 1 else ''
        elif t[0] == 'f':
            q = [x.split('/') for x in t[1:]]; F.append([int(x[0]) - 1 for x in q]); FT.append([int(x[1]) - 1 if len(x) > 1 and x[1] else -1 for x in q]); G.append(g); M.append(m)
    return np.array(V), np.array(VT), F, FT, np.array(G), np.array(M)

@functools.lru_cache(None)
def base(): return read_obj(DATA + '3dobjs/base.obj')

@functools.lru_cache(None)
def target(name):
    p = DATA + 'targets/' + name + '.target'
    rows = [l.split() for l in open(p, encoding='utf8') if l.strip() and l[0] != '#']
    return np.array([int(r[0]) for r in rows], int), np.array([[float(x) for x in r[1:4]] for r in rows], float).reshape(-1, 3)

def macro(gender='male', young=.7, muscle=.5, weight=.4, height=.5, prop=.6, race='asian'):
    """Trọng số các đích vĩ mô, đúng cách nhân của MakeHuman. young: 1 là 25 tuổi, 0 là 10 tuổi."""
    ages = {'young': young, 'child': 1 - young}
    mus = {'maxmuscle': max(0, muscle * 2 - 1), 'minmuscle': max(0, 1 - muscle * 2)}; mus['averagemuscle'] = 1 - sum(mus.values())
    wei = {'maxweight': max(0, weight * 2 - 1), 'minweight': max(0, 1 - weight * 2)}; wei['averageweight'] = 1 - sum(wei.values())
    hei = {'maxheight': max(0, height * 2 - 1), 'minheight': max(0, 1 - height * 2)}
    pro = {'idealproportions': max(0, prop * 2 - 1), 'uncommonproportions': max(0, 1 - prop * 2)}
    races = race if isinstance(race, dict) else {race: 1.}
    out = {}
    for a, wa in ages.items():
        for r, wr in races.items(): out[f'macrodetails/{r}-{gender}-{a}'] = wa * wr
        for m, wm in mus.items():
            for w, ww in wei.items():
                k = wa * wm * ww; out[f'macrodetails/universal-{gender}-{a}-{m}-{w}'] = k
                for h, wh in hei.items(): out[f'macrodetails/height/{gender}-{a}-{m}-{w}-{h}'] = k * wh
                for p, wp in pro.items(): out[f'macrodetails/proportions/{gender}-{a}-{m}-{w}-{p}'] = k * wp
    return {k: v for k, v in out.items() if v > 1e-6}

def morph(weights):
    V = base()[0].copy()
    for k, w in weights.items():
        if abs(w) < 1e-6: continue
        i, d = target(k); V[i] += d * w
    return V

def both(name, w): return {name.replace('@', 'l'): w, name.replace('@', 'r'): w}

def triangles(F): return np.array([[f[0], f[k], f[k + 1]] for f in F for k in range(1, len(f) - 1)])

class Clo:
    """Đồ gắn vào lưới gốc: mỗi đỉnh bám ba đỉnh thân người."""
    def __init__(s, path):
        s.path = path; s.scale = {}; s.ref = []; s.w = []; s.off = []; s.obj = None; s.delete = []; mode = ''
        for line in open(path, encoding='utf8', errors='replace'):
            t = line.split('#')[0].split()
            if not t: continue
            if t[0] in ('x_scale', 'y_scale', 'z_scale'): s.scale['xyz'.index(t[0][0])] = (int(t[1]), int(t[2]), float(t[3])); continue
            if t[0] == 'obj_file': s.obj = t[1]; continue
            if t[0] in ('material', 'vertexboneweights_file'): setattr(s, t[0], ' '.join(t[1:])); continue
            if t[0] == 'verts': mode = 'v'; continue
            if t[0] in ('weights', 'faces', 'delete_verts', 'material_file'): mode = 'd' if t[0] == 'delete_verts' else ''; continue
            if mode == 'v' and t[0].lstrip('-').isdigit():
                if len(t) == 1: s.ref.append([int(t[0])] * 3); s.w.append([1, 0, 0]); s.off.append([0, 0, 0])
                else: s.ref.append([int(x) for x in t[:3]]); s.w.append([float(x) for x in t[3:6]]); s.off.append([float(x) for x in t[6:9]] if len(t) >= 9 else [0, 0, 0])
        s.ref = np.array(s.ref); s.w = np.array(s.w, float); s.off = np.array(s.off, float)
        s.mesh = read_obj(os.path.dirname(path) + '/' + s.obj)
    def fit(s, V):
        k = np.ones(3)
        for a, (i, j, d) in s.scale.items(): k[a] = abs(V[i, a] - V[j, a]) / d
        return (V[s.ref] * s.w[:, :, None]).sum(1) + s.off * k
