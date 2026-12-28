"""Người thật: lưới MakeHuman (CC0) nắn về tư thế dựng của khung xương trong game.

Đơn vị là đơn vị của khung xương (character.js); trong game cả khung được phóng lên k lần cho đúng chiều cao thật.
Chỉ lấy đầu, cổ và hai tay: phần còn lại của người nằm trong quần áo nên không có trong tệp.
"""
import json
from mh import *

HIPY, U, L_ = .69935, .19273, .21534
D2R = np.pi / 180; ARM, BEND = 22 * D2R, 6 * D2R
JOINTS = json.load(open(DATA + 'rigs/default.mhskel'))['joints']
WEIGHTS = json.load(open(DATA + 'rigs/default_weights.mhw'))['weights']
PEOPLE = {                                       # shoulder: khớp vai trong game, hẹp hơn lưới gốc cho ra dáng học sinh
    'm': dict(gender='male', tall=1.69, k=1.27, dz=-.020, shoulder=.1400, macro=dict(young=.80, weight=.38, muscle=.5), curl=(10, 8, 4), face={
        'head/head-fat-decr': .45, 'head/head-scale-horiz-decr': .10, 'chin/chin-width-decr': .40, 'chin/chin-jaw-drop-decr': .20, 'cheek/@-cheek-volume-decr': .15,
        'nose/nose-width2-decr': .35, 'nose/nose-width3-decr': .40, 'nose/nose-nostrils-width-decr': .30, 'nose/nose-volume-decr': .15,
        'mouth/mouth-scale-horiz-decr': .30, 'mouth/mouth-lowerlip-volume-decr': .70, 'mouth/mouth-upperlip-volume-decr': .55, 'mouth/mouth-scale-vert-decr': .25, 'mouth/mouth-angles-up': .25, 'eyebrows/eyebrows-trans-up': .10,
        'eyes/@-eye-scale-incr': .30, 'eyes/@-eye-bag-decr': .5, 'eyes/@-eye-height2-incr': .20}),
    'f': dict(gender='female', tall=1.58, k=1.19, dz=-.018, shoulder=.1210, macro=dict(young=.76, weight=.40, muscle=.45), curl=(10, 8, 4), face={
        'head/head-oval': .30, 'head/head-fat-decr': .25, 'head/head-scale-horiz-decr': .20, 'chin/chin-width-decr': .65, 'chin/chin-jaw-drop-decr': .30, 'chin/chin-triangle': .20,
        'nose/nose-width2-decr': .45, 'nose/nose-width3-decr': .50, 'nose/nose-nostrils-width-decr': .45, 'nose/nose-scale-horiz-decr': .25, 'nose/nose-volume-decr': .35, 'nose/nose-hump-decr': .20,
        'mouth/mouth-scale-horiz-decr': .42, 'mouth/mouth-angles-up': .30, 'mouth/mouth-lowerlip-volume-decr': .20, 'mouth/mouth-upperlip-volume-decr': .10, 'eyebrows/eyebrows-trans-up': .20,
        'eyes/@-eye-scale-incr': .55, 'eyes/@-eye-bag-decr': .6, 'eyes/@-eye-height2-incr': .30, 'eyes/@-eye-corner2-up': .15}),
}
# Hai gương mặt nữa cho mỗi giới: chỉ đổi mặt, da đầu và cổ giữ nguyên nên dùng chung tóc, áo, ảnh da
FACES = {
    'm': dict(b={'head/head-fat-decr': .80, 'cheek/@-cheek-bones-incr': .40, 'cheek/@-cheek-volume-decr': .55, 'chin/chin-height-incr': .30, 'chin/chin-width-decr': .38, 'chin/chin-prominent-incr': .20, 'nose/nose-scale-horiz-decr': .40, 'nose/nose-scale-vert-incr': .30, 'nose/nose-scale-depth-incr': .30,
                      'eyes/@-eye-height2-incr': 0, 'eyes/@-eye-height2-decr': .35, 'eyes/@-eye-scale-incr': .10, 'eyes/@-eye-corner2-up': .35, 'mouth/mouth-lowerlip-volume-decr': .95, 'mouth/mouth-upperlip-volume-decr': .85, 'mouth/mouth-scale-horiz-decr': .15, 'eyebrows/eyebrows-trans-up': 0, 'eyebrows/eyebrows-trans-down': .25},
              c={'head/head-fat-decr': 0, 'head/head-round': .30, 'cheek/@-cheek-volume-incr': .45, 'cheek/@-cheek-volume-decr': 0, 'chin/chin-width-decr': .25, 'chin/chin-height-decr': .35, 'nose/nose-width3-decr': .10, 'nose/nose-scale-vert-decr': .30, 'nose/nose-point-up': .25, 'eyes/@-eye-scale-incr': .75, 'eyes/@-eye-height2-incr': .55, 'mouth/mouth-scale-horiz-decr': .55}),
    'f': dict(b={'head/head-fat-decr': 0, 'head/head-round': .30, 'head/head-oval': .05, 'cheek/@-cheek-volume-incr': .40, 'chin/chin-height-decr': .40, 'chin/chin-width-decr': .50, 'chin/chin-triangle': 0, 'nose/nose-scale-vert-decr': .35, 'nose/nose-point-up': .30, 'eyes/@-eye-scale-incr': .85, 'eyes/@-eye-height2-incr': .55, 'eyes/@-eye-corner2-up': 0, 'eyes/@-eye-corner2-down': .15, 'mouth/mouth-scale-horiz-decr': .60},
              c={'head/head-fat-decr': .65, 'cheek/@-cheek-bones-incr': .45, 'cheek/@-cheek-volume-decr': .45, 'chin/chin-height-incr': .25, 'chin/chin-width-decr': .75, 'nose/nose-scale-horiz-decr': .45, 'nose/nose-scale-depth-incr': .30, 'nose/nose-scale-vert-incr': .20, 'eyes/@-eye-scale-incr': .30, 'eyes/@-eye-height2-incr': .05, 'eyes/@-eye-corner2-up': .50, 'mouth/mouth-lowerlip-volume-decr': 0, 'mouth/mouth-lowerlip-volume-incr': .20, 'mouth/mouth-scale-horiz-decr': .20}),
}
# Xương của MakeHuman -> xương của game
FINGERS = {**{f'finger{n}-{j}': f'fin{j}' for n in range(2, 6) for j in (1, 2, 3)}, 'finger1-1': 'thu1', 'finger1-2': 'thu2', 'finger1-3': 'thu2'}

def rot(axis, a):
    c, s = np.cos(a), np.sin(a); return np.array(dict(x=[[1, 0, 0], [0, c, -s], [0, s, c]], y=[[c, 0, s], [0, 1, 0], [-s, 0, c]], z=[[c, -s, 0], [s, c, 0], [0, 0, 1]])[axis])
def unit(v): return v / np.linalg.norm(v)
def frame(y, x=None, z=None):
    y = unit(y)
    if x is not None: x = unit(x - y * (x @ y)); return np.stack([x, y, np.cross(x, y)], 1)
    z = unit(z - y * (z @ y)); return np.stack([np.cross(y, z), y, z], 1)
def ramp(a, b, v): t = np.clip((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)

@functools.lru_cache(None)
def weight_of():
    out = {}
    for n, l in WEIGHTS.items():
        w = np.zeros(19158); a = np.array(l, float).reshape(-1, 2); w[a[:, 0].astype(int)] = a[:, 1]; out[n] = w
    return out

class Person:
    def __init__(s, g, face='a'):
        s.g = g; o = s.o = PEOPLE[g]; w = macro(o['gender'], **o['macro']); both = lambda d: {n.replace('@', c): v for n, v in d.items() for c in 'lr'}
        s.weights = {**w, **both(o['face'])}; P = morph(s.weights); F, G = base()[2], base()[4]
        skin = np.array(sorted({i for f, k in zip(F, G) if k == 'body' for i in f})); lo, hi = P[skin][:, 1].min(), P[skin][:, 1].max()
        s.scale = o['tall'] / (hi - lo) / o['k']; s.raw = P; s.lo = lo; Q = (P - [0, lo, 0]) * s.scale; sh = Q[JOINTS['upperarm01.L____head']].mean(0)
        s.shift = np.array([0, HIPY + .34364 - sh[1], -sh[2] + o['dz']]); s.Q = Q + s.shift; s.shoulder = o['shoulder']; s.skin = skin
        s.head = s.J('head'); s.eye = s.J('eye.L')
        if face != 'a':
            from scalp import hairline
            keep = (1 - hairline(s.Q, s, 16.)) * ramp(1.118, 1.150, s.Q[:, 1]) * (np.abs(s.Q[:, 0]) < .12); s.weights = {**s.weights, **both(FACES[g][face])}; s.raw = P + (morph(s.weights) - P) * keep[:, None]; s.Q = (s.raw - [0, lo, 0]) * s.scale + s.shift; s.eye = s.J('eye.L')
    def J(s, n, V=None): return (s.Q if V is None else V)[JOINTS[n + '____head']].mean(0)
    def clo(s, path): c = Clo(path); return c, (c.fit(s.raw) - [0, s.lo, 0]) * s.scale + s.shift
    def clo_moved(s, c, delta): return (c.fit(s.raw + delta) - [0, s.lo, 0]) * s.scale + s.shift
    def move(s, parts):
        """Độ dời của lưới gốc (đơn vị MakeHuman) khi thêm các nét mặt."""
        d = np.zeros((19158, 3))
        for n, w in parts.items(): i, v = target(n); d[i] += v * w
        return d
    # ------------------------------------------------------------ tay trái: từ dáng MakeHuman về dáng dựng
    def arm(s, show=False):
        J, w = s.J, weight_of(); S, E, W = J('upperarm01.L'), J('lowerarm01.L'), J('wrist.L'); K = {(n, j): J(f'finger{n}-{j}.L') for n in range(1, 6) for j in (1, 2, 3)}
        S1 = np.array([s.shoulder, HIPY + .34364, 0.]); Ra = rot('z', ARM); Rf = Ra @ rot('x', -BEND); E1 = S1 + Ra @ [0, -U, 0]; W1 = E1 + Rf @ [0, -L_, 0]
        hinge = -np.cross(E - S, W - E); Fa, Ff = frame(S - E, x=hinge), frame(E - W, x=hinge); Fh = frame(W - K[3, 1], z=K[2, 1] - K[5, 1])
        twist = Ff.T @ Fh; a = np.arctan2(twist[0, 2] - twist[2, 0], twist[0, 0] + twist[2, 2]); V = s.Q
        up = (V - S) @ Fa * [1, U / np.linalg.norm(E - S), 1] @ Ra.T + S1
        q = (V - E) @ Ff; L0 = np.linalg.norm(W - E); t = ramp(.10, 1.0, -q[:, 1] / L0) * a; c, n = np.cos(-t), np.sin(-t)      # cẳng tay xoắn dần theo bàn tay
        low = np.stack([q[:, 0] * c + q[:, 2] * n, q[:, 1] * L_ / L0, -q[:, 0] * n + q[:, 2] * c], 1) @ Rf.T + E1
        h = (V - W) @ Fh; k = {i: (p - W) @ Fh for i, p in K.items()}; local = {}
        # ngón tay: gập thêm ở từng khớp cho dáng buông tự nhiên
        curl = s.o['curl']; hand = [(w['wrist.L'] + sum(w[f'metacarpal{i}.L'] for i in range(1, 5)), h)]
        for n in range(1, 6):
            R, o_, p_ = np.eye(3), np.zeros(3), np.zeros(3); extra = [c_ * (1 + .12 * (n - 2)) for c_ in curl] if n > 1 else (0, 0, 0)
            for j in (1, 2, 3):
                at = R @ (k[n, j] - p_) + o_; R = R @ rot('z', -extra[j - 1] * D2R); o_, p_ = at, k[n, j]; local[n, j] = at; hand.append((w[f'finger{n}-{j}.L'], (h - k[n, j]) @ R.T + at))
        tot = sum(m for m, _ in hand); hx = sum(m[:, None] * p for m, p in hand) / np.maximum(tot, 1e-9)[:, None]
        wa, wf = w['upperarm01.L'] + w['upperarm02.L'], w['lowerarm01.L'] + w['lowerarm02.L']; sum_ = np.maximum(wa + wf + tot, 1e-9)[:, None]
        out = (up * wa[:, None] + low * wf[:, None] + (hx @ Rf.T + W1) * tot[:, None]) / sum_
        if show:
            for n in range(1, 6): d = [unit(local[n, j + 1] - local[n, j]) for j in (1, 2)]; print('finger', n, 'at', local[n, 1].round(4), 'dir', [x.round(2).tolist() for x in d], 'angle', [round(float(np.degrees(np.arctan2(-x[0], -x[1]))), 1) for x in d])
            print('twist', round(np.degrees(a), 1), 'fore', round(L0, 4), 'upper', round(np.linalg.norm(E - S), 4))
        mean = lambda j: np.mean([local[n, j] for n in range(2, 6)], 0)
        s.fin = [mean(1), mean(2), mean(3)]; s.thu = [local[1, 1], local[1, 2]]; s.tip = np.array([hx[w[f'finger{n}-3.L'] > .9][:, 1].min() for n in range(2, 6)])
        s.armspace = dict(S=S1, E=E1, W=W1, Ra=Ra, Rf=Rf); part = wa + wf + tot; names = {**{'arm_l': wa, 'fore_l': wf, 'hand_l': hand[0][0]}}
        for n in range(1, 6):
            for j in (1, 2, 3): b = FINGERS[f'finger{n}-{j}'] + '_l'; names[b] = names.get(b, 0) + w[f'finger{n}-{j}.L']
        return out, part, names
    def rig(s):
        """Số đo cho student-model.js."""
        f, t = s.fin, s.thu; r = lambda v: [round(float(x), 5) for x in v]
        return dict(scale=s.o['k'], shoulder=round(float(s.shoulder), 5), head=r(s.head - [0, HIPY, 0]), fin=[r(f[0]), r(f[1] - f[0]), r(f[2] - f[1])], thu=[r(t[0]), r(t[1] - t[0])], eye=r(s.eye - s.head))

if __name__ == '__main__':
    F, G = base()[2], base()[4]; W = weight_of()
    for g in 'mf':
        p = Person(g); A, part, names = p.arm(True); print(g, 'scale', round(p.scale, 5), 'head', p.head.round(4), 'eye', p.eye.round(4), 'top', p.Q[p.skin][:, 1].max().round(4)); print(json.dumps(p.rig())); print('tips', p.tip.round(4))
    hw = sum(v for n, v in W.items() if n.startswith(('head', 'jaw', 'neck', 'levator', 'oculi', 'orbicularis', 'oris', 'risorius', 'special', 'temporalis')))
    hd = [f for f, k in zip(F, G) if k == 'body' and hw[f].min() > .5]; a_ = sum(names.values()); hn = names['hand_l'] + sum(v for k, v in names.items() if k[:3] in ('fin', 'thu')); print('head faces', len(hd), 'hand faces', sum(1 for f, k in zip(F, G) if k == 'body' and hn[f].min() > .3), 'arm faces', sum(1 for f, k in zip(F, G) if k == 'body' and a_[f].min() > .5))
