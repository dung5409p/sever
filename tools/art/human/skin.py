"""Đầu, cổ, tay người thật: lưới MakeHuman -> npz để giảm lưới, ảnh da 1024.  python skin.py [m mb mc f fb fc]

Ảnh trải lại theo ô riêng của game: mặt giữ nguyên độ nét ảnh gốc, da đầu nén lại; phần dưới là cổ, bàn tay, cánh tay, tròng mắt, mi mắt.
"""
import os, sys; sys.path[:0] = [os.path.dirname(os.path.abspath(__file__)), os.path.dirname(os.path.dirname(os.path.abspath(__file__)))]
from body import *
from raster import *
from PIL import Image
from scipy import ndimage
from scipy.spatial import cKDTree

N = 1024
BONES = ['pelvis', 'torso', 'head', 'arm_r', 'fore_r', 'hand_r', 'arm_l', 'fore_l', 'hand_l', 'thigh_r', 'calf_r', 'foot_r', 'thigh_l', 'calf_l', 'foot_l', 'flap_fr', 'flap_fl', 'flap_br', 'flap_bl', 'hair',
         'fin1_r', 'fin2_r', 'fin3_r', 'thu1_r', 'thu2_r', 'fin1_l', 'fin2_l', 'fin3_l', 'thu1_l', 'thu2_l', 'hem_fr', 'hem_fl', 'hem_br', 'hem_bl']
B = {k: i for i, k in enumerate(BONES)}
MORPH = .02                                      # độ dời lớn nhất của nét mặt, đơn vị khung xương
EXPR = 'expression/units/asian/'
BLINK = {EXPR + 'eye-left-closure': 1., EXPR + 'eye-right-closure': 1.}
SMILE = {EXPR + 'mouth-corner-puller': .52, EXPR + 'eye-left-slit': .22, EXPR + 'eye-right-slit': .22, EXPR + 'mouth-elevation': .05}
PICK = {'m': dict(skin='skins/young_asian_male/young_lightskinned_male_diffuse3.png', brow='eyebrow004', lash='eyelashes01'),
        'f': dict(skin='skins/young_asian_female/young_lightskinned_female_diffuse3.png', brow='eyebrow001', lash='eyelashes03')}
EYE_AT, EYE_R = (744, 808), 76
LASH = {'up': (664, 904, 1016, 1016), 'low': (840, 806, 1016, 866)}; LIP_AT = (930, 762)         # mi trên, mi dưới (hai mắt dùng chung; mi dưới bỏ, nhỏ quá chỉ thành chấm), mặt trong môi
rgb = lambda path: np.asarray(Image.open(path).convert('RGB'), np.float32) / 255

def fold(d, flat, k): a = np.abs(d); return np.sign(d) * np.where(a < flat, a, flat + (a - flat) * k)
def head_px(uv):
    """Đảo mặt trong ảnh gốc (nằm ngang) -> ô trên của ảnh game, dựng đứng."""
    X, Y = uv[..., 0] * 2048, (1 - uv[..., 1]) * 2048; f = X - 1580
    return np.stack([512 + fold(Y - 1058, 305, .40) * 1.10, 8 + (np.where(f > 0, f, f * .42) + 113) * 1.10], -1)

def unwrap(a):
    """Ba góc của một tam giác không vắt ngang mép nối."""
    r = a[:, :1]; return r + (a - r + .5) % 1 - .5

class Soup:
    """Tam giác có góc riêng: gộp các góc trùng cả đỉnh lẫn vị trí trên ảnh."""
    def __init__(s): s.parts = []
    def add(s, P, Nr, tri, px, **attr):
        n = tri.shape[0]; key = np.concatenate([tri.reshape(-1, 1), np.round(px.reshape(-1, 2) * 16).astype(int)], 1); u, first, inv = np.unique(key, axis=0, return_index=True, return_inverse=True); v = tri.reshape(-1)[first]
        s.parts.append(dict(p=P[v], n=Nr[v], px=px.reshape(-1, 2)[first], i=inv.reshape(n, 3), **{k: a[v] for k, a in attr.items()}))
    def join(s):
        out = {}; k = 0
        for q in s.parts: q['i'] = q['i'] + k; k += len(q['p'])
        for a in s.parts[0]: out[a] = np.concatenate([q[a] for q in s.parts])
        return out

def lashes(cl):
    """Bốn hàng mi của tệp gốc: tam giác, toạ độ ảnh, và khung (ảnh gốc 0..3 -> ô trong ảnh game 4..7) của từng tam giác."""
    from scipy.sparse import coo_matrix
    from scipy.sparse.csgraph import connected_components
    _, vt, f, ft, *_r = cl.mesh; t, u = triangles(f), vt[triangles(ft)]; n = t.max() + 1; e = np.concatenate([t[:, :2], t[:, 1:]]); lab = connected_components(coo_matrix((np.ones(len(e)), (e[:, 0], e[:, 1])), (n, n)))[1][t[:, 0]]; box = np.zeros((len(t), 8))
    for i in np.unique(lab): q = u[lab == i].reshape(-1, 2); box[lab == i] = [*q.min(0), *q.max(0), *LASH['up' if q[:, 0].min() < .2 else 'low']]
    return t, u, box

def neck_in(V, g):
    """Chân cổ thu gọn trong lòng cổ áo."""
    y = V[:, 1]; w = ramp(1.150, 1.122, y) * (np.abs(V[:, 0]) < .30); a = np.interp(y, [1.05, 1.10, 1.14], [.052, .049, .048] if g == 'm' else [.047, .044, .043]); b = np.interp(y, [1.05, 1.10, 1.14], [.047, .045, .046] if g == 'm' else [.043, .041, .041]); c = np.interp(y, [1.05, 1.10, 1.14], [-.012, -.012, -.010])
    r = np.sqrt((V[:, 0] / a) ** 2 + ((V[:, 2] - c) / b) ** 2); q = np.where(r > .8, .8 + .2 * np.tanh((r - .8) / .2), r) / np.maximum(r, 1e-6); f = 1 + (q - 1) * w; out = V.copy(); out[:, 0] *= f; out[:, 2] = c + (V[:, 2] - c) * f; return out

def build(g, out, look='a'):
    """look: gương mặt a, b, c; tay và ảnh da chỉ lấy ở a."""
    p = Person(g, look); Vb, VT, F, FT, G, _ = base(); W = weight_of(); A, _, names = p.arm(); body_ = np.array([k == 'body' for k in G]); tv = np.array([[f[0], f[k], f[k + 1]] for f, b in zip(F, body_) if b for k in range(1, len(f) - 1)]); tt = np.array([[f[0], f[k], f[k + 1]] for f, b in zip(FT, body_) if b for k in range(1, len(f) - 1)]); uv = VT[tt]; mid = uv.mean(1)
    blink, smile = p.move(BLINK) * p.scale / MORPH, p.move(SMILE) * p.scale / MORPH; src = rgb(SYS + PICK[g]['skin']); print(g, 'blink', np.abs(blink).max().round(2), 'smile', np.abs(smile).max().round(2))
    zero = np.zeros((len(Vb), 3)); S = Soup(); paint = []; one = np.ones(len(Vb))
    # ---- đầu và cổ
    Q = neck_in(p.Q, g); Nq = normals(Q, tv); hw = sum(v for n, v in W.items() if n.startswith(('head', 'jaw', 'levator', 'oculi', 'orbicularis', 'oris', 'risorius', 'special', 'temporalis', 'tongue'))); wh = np.clip(hw + .82 * W['neck03'] + .46 * W['neck02'] + .12 * W['neck01'], 0, 1); wh = np.maximum(wh, 0) * (Q[:, 1] > 1.05)
    X, Y = mid[:, 0], 1 - mid[:, 1]; bag = (X > .752) & (Y > .852) & (np.abs(Q[tv][:, :, 0]).max(1) < .1); disc = (X < .16) & (Y > .36) & (Y < .46); face = (X > .635) & (Y > .175) & (Y < .855) & ~bag & (wh[tv].min(1) > .02) & (np.abs(Q[tv][:, :, 0]).max(1) < .12); low = Q[tv][:, :, 1].min(1); neck = ~face & ~bag & ~disc & (low > 1.062) & (np.abs(Q[tv][:, :, 0]).max(1) < .09) & (Q[tv][:, :, 1].max(1) < 1.20)
    wb = np.zeros((len(Vb), len(BONES))); wb[:, B['head']] = wh; wb[:, B['torso']] = 1 - wh
    ring = Q[tv[neck]]; a = unwrap(np.arctan2(ring[:, :, 0], ring[:, :, 2] + .012) / (2 * np.pi) + .5); npx = np.stack([a * 1024, 716 - (ring[:, :, 1] - 1.060) / .115 * 72], -1); npx[:, :, 0] -= 1024 * np.floor(npx[:, :, 0].mean(1) / 1024)[:, None]
    lips = bag & (Q[tv][:, :, 2].min(1) > Q[tv[bag]][:, :, 2].max() - .034); dark = np.tile(np.array(LIP_AT, float), (lips.sum(), 3, 1)) + (uv[lips] - [.85, .07]) * 40       # mặt trong của môi: một ô màu sẫm
    S.add(Q, Nq, tv[lips], dark, W=wb, blink=blink, smile=smile, kind=0 * one)
    ring = np.intersect1d(np.unique(tv[bag]), np.unique(tv[face])); q = Q[ring]; hw_ = np.abs(q[:, 0]).max() * 1.16; xs = np.linspace(-1, 1, 9) * hw_; near = [np.argsort(np.abs(q[:, 0] - a))[:4] for a in xs]; yf, zf = np.array([q[n, 1].mean() for n in near]), np.array([q[n, 2].min() for n in near]) - .0030 - .0045 * np.clip(np.abs(xs) / hw_ - .8, 0, 1) / .2       # tấm chắn ngay sau khe môi
    Pm = np.concatenate([np.stack([xs, yf + dy, zf], 1) for dy in (-.0050, 0, .0050)]); i = np.arange(8); Tm = np.concatenate([np.concatenate([np.stack([a + i, a + i + 1, a + i + 10], 1), np.stack([a + i, a + i + 10, a + i + 9], 1)]) for a in (0, 9)]); wm = np.zeros((27, len(BONES))); wm[:, B['head']] = 1; grin = np.tile(np.array([smile[ring[n]].mean(0) for n in near]), (3, 1))
    S.add(Pm, np.tile([0, 0, 1.], (27, 1)), Tm, np.tile(np.array(LIP_AT, float), (len(Tm), 3, 1)), W=wm, blink=np.zeros((27, 3)), smile=grin, kind=np.zeros(27))
    for sel, px in ((face, head_px(uv[face])), (neck, npx)): S.add(Q, Nq, tv[sel], px, W=wb, blink=blink, smile=smile, kind=0 * one); paint.append((px, uv[sel], tv[sel], Q))
    # ---- hai tay (tay phải là ảnh gương của tay trái)
    Na = normals(A, tv); wl = np.zeros((len(Vb), len(BONES)))
    for n, v in names.items(): wl[:, B[n]] += v
    tot = wl.sum(1); wl /= np.maximum(tot, 1e-9)[:, None]; sp = p.armspace; h = (A - sp['W']) @ sp['Rf']; along = (A - sp['S']) @ (sp['Ra'] @ [0, -1, 0]); left = tot[tv].min(1) > .5; hand = left & (h[tv][:, :, 1].mean(1) < .046) & (np.linalg.norm(h[tv].mean(1), axis=1) < .30) & (wl[:, B['arm_l']][tv].max(1) < .01); arm = left & ~hand & (along[tv].mean(1) > .1195)
    hb = uv[hand & (Y > .78)]; lo, hi = hb.reshape(-1, 2).min(0), hb.reshape(-1, 2).max(0); onh = hand & (Y > .78); k = 292 / ((hi - lo).max() * 2048)
    hpx = np.stack([10 + (uv[..., 0] - lo[0]) * 2048 * k, 726 + (hi[1] - uv[..., 1]) * 2048 * k], -1); e = (A - sp['E']) @ sp['Rf']; u = (A - sp['S']) @ sp['Ra']; ab = np.where((e[:, 1] < 0)[:, None], e[:, [0, 2]], u[:, [0, 2]]); t = np.where(e[:, 1] < 0, .5 + .5 * -e[:, 1] / L_, .5 * along / U)
    ang = unwrap((np.arctan2(ab[:, 0], ab[:, 1]) / (2 * np.pi) + .5)[tv]); apx = np.stack([332 + ang * 316, 728 + np.clip(t, .2, 1.05)[tv] * 336 - 70], -1); mir = np.array([-1, 1, 1.]); swap = [B[k[:-1] + dict(l='r', r='l')[k[-1]]] if k.endswith(('_l', '_r')) else B[k] for k in BONES]
    groups = {'head': S}
    for nm, sel, px in (('hands', onh, hpx), ('hands', hand & ~onh, apx), ('arms', arm, apx)):
        T = groups.setdefault(nm, Soup()); T.add(A, Na, tv[sel], px[sel], W=wl, blink=zero, smile=zero, kind=0 * one); T.add(A * mir, Na * mir, tv[sel][:, ::-1], px[sel][:, ::-1], W=wl[:, swap], blink=zero, smile=zero, kind=0 * one); paint.append((px[sel], uv[sel], tv[sel], A))
    # ---- mắt: chỏm cầu nhìn thẳng, giác mạc hơi nhô
    ev = np.array(sorted({i for f, k in zip(F, G) if k == 'helper-l-eye' for i in f})); c = p.eye; R = np.linalg.norm(p.Q[ev] - p.Q[ev].mean(0), axis=1).max(); c = p.Q[ev].mean(0); print('  eye radius mm', round(R * p.o['k'] * 1000, 2), 'at', c.round(4))
    th, seg = np.radians([0, 7, 14, 20, 26, 30, 38, 50, 64, 80]), 18; P_, T_ = [], []
    for i, a in enumerate(th):
        r = R * (1 + .070 * max(0, 1 - (a / th[5]) ** 2) ** .8)
        for j in range(seg): b = 2 * np.pi * (j + .5 * (i % 2)) / seg; P_.append([r * np.sin(a) * np.cos(b), r * np.sin(a) * np.sin(b), r * np.cos(a)])
    for i in range(len(th) - 1):
        for j in range(seg):
            q, n_ = i * seg + j, i * seg + (j + 1) % seg; o = i % 2; T_ += [[q, q + seg, n_ + seg], [q, n_ + seg, n_]] if not o else [[q, q + seg, n_], [n_, q + seg, n_ + seg]]
    P_, T_ = np.array(P_), np.array(T_)[seg if 0 else 0:]; keep = np.array([len({tuple(np.round(P_[i], 7)) for i in t}) == 3 for t in T_]); T_ = T_[keep]
    we = np.zeros((len(P_), len(BONES))); we[:, B['head']] = 1; z3 = np.zeros((len(P_), 3)); epx = np.array(EYE_AT) + P_[:, :2] * [1, -1] / R * EYE_R
    for sx in (1, -1):
        E_ = (P_ @ rot('y', 3.5 * D2R).T) * [sx, 1, 1] + c * [sx, 1, 1]; Ne = E_ - c * [sx, 1, 1]; Ne /= np.linalg.norm(Ne, axis=1, keepdims=True); ti = T_ if sx > 0 else T_[:, ::-1]; S.add(E_, Ne, ti, (epx * [1, 1])[ti], W=we, blink=z3, smile=z3, kind=np.full(len(P_), .5))
    # ---- mi mắt
    cl, L0 = p.clo(f"{SYS}eyelashes/{PICK[g]['lash']}/{PICK[g]['lash']}.mhclo"); tl, tlu, box = lashes(cl); up = box[:, 5] > 880; tl, tlu, box = tl[up], tlu[up], box[up]; dl = [(p.clo_moved(cl, p.move(m)) - L0) / MORPH for m in (BLINK, SMILE)]
    lpx = np.stack([box[:, None, 4] + (tlu[..., 0] - box[:, None, 0]) / (box[:, None, 2] - box[:, None, 0]) * (box[:, None, 6] - box[:, None, 4]), box[:, None, 5] + (box[:, None, 3] - tlu[..., 1]) / (box[:, None, 3] - box[:, None, 1]) * (box[:, None, 7] - box[:, None, 5])], -1)
    wl_ = np.zeros((len(L0), len(BONES))); wl_[:, B['head']] = 1; Nl = np.tile(unit(np.array([0, .45, 1.])), (len(L0), 1)); S.add(L0, Nl, tl, lpx, W=wl_, blink=dl[0], smile=dl[1], kind=np.ones(len(L0)))
    # ---- độ che khuất
    solid = np.concatenate([tv[face | neck]]); eyes = [q for q in S.parts if q['kind'][0] == .5]; Vs = np.concatenate([Q] + [q['p'] for q in eyes]); Ts = np.concatenate([solid] + [q['i'] + len(Q) + sum(len(z['p']) for z in eyes[:i]) for i, q in enumerate(eyes)])
    for q in S.parts:
        k = q['kind'][0]; q['ao'] = occlusion(q['p'] + q['n'] * .0012, q['n'], Vs, Ts, RAYS, .030 if k == .5 else .085) if k < 1 else np.ones(len(q['p']))
    for nm in ('hands', 'arms'):
        for q in groups[nm].parts: q['ao'] = np.ones(len(q['p']))
    Th = tv[hand | arm]
    for j, nm in enumerate(('hands', 'hands', 'arms')):
        l, r = groups[nm].parts[2 * (j % 2)], groups[nm].parts[2 * (j % 2) + 1]
        l['ao'] = occlusion(l['p'] + l['n'] * .0010, l['n'], A, Th, RAYS, .045); r['ao'] = occlusion(r['p'] * mir + r['n'] * mir * .0010, r['n'] * mir, A, Th, RAYS, .045)
    if look != 'a': np.savez(f'{out}/skin_{g}{look}.npz', **{f'head_{a}': v for a, v in S.join().items()}); print('  ', g + look, len(S.join()['i']), flush=True); return
    # ---- ảnh da
    col = np.zeros((N, N, 3), np.float32); pos = np.zeros((N, N, 3), np.float32); nor = np.zeros((N, N, 3), np.float32); got = np.zeros((N, N), bool); part = np.full((N, N), -1)
    for j, (px, u_, t_, V_) in enumerate(paint):
        shifts = (0, -1024, 1024) if j == 1 else (0,)
        for d in shifts:
            o, hit = spread((px + [d, 0]).astype(np.float64), np.concatenate([u_, V_[t_], (Nq if j < 2 else Na)[t_]], -1).astype(np.float64), (N, N)); m = (hit > 0) & ~got; col[m] = sample(src, o[m][:, :2]); pos[m] = o[m][:, 2:5]; nor[m] = o[m][:, 5:]; got |= m; part[m] = j
    np.savez(f'{out}/skin_{g}.npz', **{f'{nm}_{a}': v for nm, s_ in groups.items() for a, v in s_.join().items()}); np.savez(f'{out}/atlas_{g}.npz', col=col, pos=pos, nor=nor, part=part, got=got)
    json.dump(p.rig(), open(f'{out}/rig_{g}.json', 'w')); print('  ', {nm: (len(s_.join()['p']), len(s_.join()['i'])) for nm, s_ in groups.items()}, flush=True)

if __name__ == '__main__':
    for g in sys.argv[1:] or ('m', 'mb', 'mc', 'f', 'fb', 'fc'): build(g[0], '.', g[1:] or 'a')
