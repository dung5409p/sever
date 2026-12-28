# Blender: skin meshes of the student -> student_skin.npz (head_m, head_f, hands, arms). Args: out.npz [shots prefix]
import sys, os; sys.path[:0] = [os.path.dirname(os.path.abspath(__file__)), os.path.dirname(os.path.dirname(os.path.abspath(__file__)))]
from st_skin import *
from skinw import *
import bpy
from mathutils.bvhtree import BVHTree
for o in list(bpy.data.objects): bpy.data.objects.remove(o)
a = sys.argv[sys.argv.index('--') + 1:]
def tris_of(ob):
    me = ob.data; me.calc_loop_triangles(); t = np.empty(len(me.loop_triangles) * 3, np.int32); me.loop_triangles.foreach_get('vertices', t); return t.reshape(-1, 3)
def reduce(v, q, tris, protect):
    ob = make_object('lo', v, q); g = ob.vertex_groups.new(name='keep'); w = np.round(1 - .9 * np.clip(protect(v), 0, 1), 1)
    for x in np.unique(w): g.add(np.nonzero(w == x)[0].tolist(), float(x), 'REPLACE')
    activate(ob); n = sum(len(p.vertices) - 2 for p in ob.data.polygons); m = ob.modifiers.new('d', 'DECIMATE'); m.ratio = tris / n; m.use_collapse_triangulate = True; m.vertex_group = 'keep'; m.vertex_group_factor = .6; bpy.ops.object.modifier_apply(modifier=m.name)
    return verts_of(ob).astype(float), tris_of(ob), ob
def settle(fn, v, n=4):
    """Back onto the surface; returns points and field normals."""
    for _ in range(n): v = v - gradient(fn, v, .0010) * np.clip(attr(fn, v), -.004, .004)[:, None]
    return v, gradient(fn, v, .0014)
_rng = np.random.default_rng(3); DIRS = _rng.normal(size=(110, 3)); DIRS /= np.linalg.norm(DIRS, axis=1, keepdims=True)
def shade(P, N, tree, far=.14):
    from mathutils import Vector
    out = np.zeros(len(P))
    for i, (p, n) in enumerate(zip(P, N)):
        d = DIRS + n * 1.02; d /= np.linalg.norm(d, axis=1, keepdims=True); o = Vector(p + n * .0012); s = 0.
        for r in d:
            h = tree.ray_cast(o, Vector(r), far)
            if h[0] is not None: s += 1 - (h[3] / far) ** .8
        out[i] = 1 - s / len(d)
    return out
def smooth01(a, b, v): t = np.clip((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)

def face_uv(v):
    x, y, z = to_head(v.T.astype(F)); phi = np.arctan2(x, z + .004); a = np.abs(phi); u = .5 + .5 * np.clip(phi / 1.309, -1, 1); w = np.clip(y / .42, 0, 1); back = smooth01(1.309, 1.92, a); return np.stack([u, w + (1 - w) * back], 1)
R = {}
def head_part(fem):
    fn = headneck(fem); hv, hq = Field(fn, (-.27, 1.07, -.26), (.27, 1.70, .27), .0024).mesh(); hv = np.asarray(hv, float); keep = hv[:, 1] > 1.0745; f = hq[keep[hq].all(1)]; used = np.unique(f); re = np.full(len(hv), -1); re[used] = np.arange(len(used)); hv, hq = hv[used], re[f]
    def protect(v):
        x, y, z = to_head(v.T.astype(F)); face = (z > .05) * smooth01(.150, .110, np.abs(x)) * smooth01(.285, .255, y) * smooth01(.045, .075, y); nose = np.exp(-(x / .022) ** 2 - ((y - .165) / .030) ** 2) * (z > 0); lip = np.exp(-(x / .036) ** 2 - ((y - .105) / .018) ** 2) * (z > 0); ears = np.exp(-((np.abs(x) - .222) / .020) ** 2 - ((y - .196) / .045) ** 2)
        return np.maximum(.45 * face, np.maximum(np.maximum(nose, lip), ears * .75))
    v, t, ob = reduce(hv, hq, 2700, protect); v, n = settle(fn, v); tree = BVHTree.FromPolygons(hv.tolist(), hq.tolist())
    ao = shade(v, n, tree) * (.25 + .75 * smooth01(1.075, 1.135, v[:, 1])); hp = to_head(v.T.astype(F)); x, y, z = hp
    hd, nd = attr(lambda p: headears(p, fem), np.stack(hp, 1)) * HS, attr(neck_skin, v); w = np.maximum(smooth01(1.105, 1.185, v[:, 1]), smooth01(.002, -.006, hd - nd) * smooth01(1.150, 1.176, v[:, 1])); W = np.zeros((len(v), len(BONES))); W[:, B['head']] = w; W[:, B['torso']] = 1 - w; W = diffuse(v, t, W, .010)
    red = np.maximum(np.exp(-((np.abs(x) - .224) / .010) ** 2) * (np.abs(y - .196) < .055) * .75, np.exp(-(x / .015) ** 2 - ((y - .160) / .013) ** 2) * (z > .15) * .55)
    return dict(p=v, n=n, i=t, uv=face_uv(v), ao=ao, red=red, W=W), ob, (hv, hq)
def arm_part(s):
    k = 'r' if s < 0 else 'l'; fn = armhand(s); lo, hi = ((.10, .50, -.16), (.46, 1.02, .18)); lo, hi = (lo, hi) if s > 0 else ((-hi[0], lo[1], lo[2]), (-lo[0], hi[1], hi[2]))
    hv, hq = Field(fn, lo, hi, .0013).mesh(); hv = np.asarray(hv, float); S, E, Wr = J['arm_' + k], J['fore_' + k], J['hand_' + k]; d = (Wr - E) / np.linalg.norm(Wr - E)
    q0 = np.stack(hand_local(hv.T.astype(F), s), 1)
    v, t, ob = reduce(hv, hq, 1500, lambda p: smooth01(.03, .0, q0[:, 1]) * (.45 + .4 * smooth01(-.030, -.045, q0[:, 1]))); v, n = settle(fn, v, 3)
    keep = (v[t].mean(1) - (S + (E - S) / np.linalg.norm(E - S) * .1195)) @ ((E - S) / np.linalg.norm(E - S)) > 0; t = t[keep]
    tree = BVHTree.FromPolygons(hv.tolist(), hq.tolist()); ao = shade(v, n, tree, .05); q = np.stack(hand_local(v.T.astype(F), s), 1).astype(float); W = np.zeros((len(v), len(BONES)))
    # along the arm
    f = bend(v, k, 'arm_' + k, 'fore_' + k, 'hand_' + k); W[~f, B['arm_' + k]] = 1; h = f & (q[:, 1] < .002); W[f & ~h, B['fore_' + k]] = 1; W[h, B['hand_' + k]] = 1; W = diffuse(v, t, W, .016)
    # fingers: chain coordinate from the nearest bone segment
    def chain(P0, dirs, lens):
        pts = [np.array(P0, float)]
        for g, L in zip(dirs, lens): pts.append(pts[-1] + np.array(g, float) / np.linalg.norm(g) * L)
        return pts
    def nearest(pts):
        best = np.full(len(q), 9.); at = np.zeros(len(q)); s0 = 0.
        for j, (a_, b_) in enumerate(zip(pts[:-1], pts[1:])):
            e = b_ - a_; L = np.linalg.norm(e); r = (q - a_) @ e / L; tt = np.clip(r, 0, L); dd = np.linalg.norm(q - a_ - np.outer(tt / L, e), axis=1); m = dd < best; at[m] = s0 + (np.minimum(r, L) if j == 0 else tt)[m]; best = np.minimum(best, dd); s0 += L
        return best, at
    dist, arc, first, second = np.full(len(q), 9.), np.zeros(len(q)), np.zeros(len(q)), np.zeros(len(q))
    for i, (z, y, r, kk) in enumerate([(.0188, .0340, .0084, .98), (.0063, .0370, .0088, 1.04), (-.0065, .0355, .0085, 1.0), (-.0184, .0310, .0075, .84)]):
        a_ = 0.; dirs = []; sp = 5. * (1.5 - i) / 1.5
        for c in (18, 22, 16): a_ += c * (1 + .10 * i); dirs.append(euler(rx=-sp) @ np.array([-math.sin(rad(a_)), -math.cos(rad(a_)), 0]))
        lens = [L * kk for L in (.0215, .0150, .0125)]; dd, at = nearest(chain((-.0005, -.0365 - (.0015 if i in (1, 2) else 0), z), dirs, lens)); m = dd < dist; dist[m], arc[m], first[m], second[m] = dd[m], at[m], lens[0], lens[0] + lens[1]
    td, ta = nearest(chain((.0010, -.0100, .0175), [(-.10, -.55, .83), (-.18, -.86, .48), (-.20, -.95, .22)], (.0225, .0175, .0140)))
    H = B['hand_' + k]; fi = [B[f'fin{j}_' + k] for j in (1, 2, 3)]; th = [B[f'thu{j}_' + k] for j in (1, 2)]; isf = (dist < td) & (q[:, 1] < -.030); ist = (td <= dist) & (q[:, 2] > .0205)
    F_ = np.zeros((len(q), len(BONES))); g1, g2, g3 = smooth01(-.0065, .0055, arc), smooth01(-.0040, .0040, arc - first), smooth01(-.0035, .0035, arc - second)
    F_[:, fi[0]] = g1 * (1 - g2); F_[:, fi[1]] = g2 * (1 - g3); F_[:, fi[2]] = g2 * g3; F_[:, H] = 1 - F_[:, fi].sum(1)
    T_ = np.zeros((len(q), len(BONES))); h1, h2 = smooth01(-.004, .012, ta), smooth01(-.005, .005, ta - .0225); T_[:, th[0]] = h1 * (1 - h2); T_[:, th[1]] = h1 * h2; T_[:, H] = 1 - h1
    W[isf] = F_[isf] * W[isf][:, [H]] + W[isf] * (np.arange(len(BONES)) != H); W[ist] = T_[ist] * W[ist][:, [H]] + W[ist] * (np.arange(len(BONES)) != H); W = diffuse(v, t, W, .0016); W /= W.sum(1, keepdims=True)
    knuckle = np.maximum(np.exp(-(arc / .006) ** 2), np.exp(-((arc - first) / .004) ** 2) * .8) * isf * (n @ (wrist(s) @ np.array([s * 1., 0, 0])) > 0); tips = isf * smooth01(.030, .046, arc) + ist * smooth01(.030, .050, ta); red = np.maximum(knuckle * .55, tips * .5)
    hand_ = q[t].mean(1)[:, 1] < .0430; return dict(p=v, n=n, i=t, uv=np.tile((0., 1.), (len(v), 1)), ao=ao, red=red, W=W, hand=hand_), ob
def put(name, parts):
    P, N, I, U, C, W_ = [], [], [], [], [], []; k = 0
    for g, sel in parts:
        t = g['i'][sel] if sel is not None else g['i']; u = np.unique(t); re = np.full(len(g['p']), -1); re[u] = np.arange(len(u)) + k; k += len(u); P.append(g['p'][u]); N.append(g['n'][u]); I.append(re[t]); U.append(g['uv'][u]); C.append(np.stack([g['ao'][u], g['red'][u]], 1)); W_.append(g['W'][u])
    j, w = top4(np.concatenate(W_)); R.update({name + '_' + a_: b_ for a_, b_ in dict(p=np.concatenate(P), n=np.concatenate(N), i=np.concatenate(I), uv=np.concatenate(U), pbr=np.concatenate(C), joints=j, weights=w).items()}); print(name, k, 'verts', sum(map(len, I)), 'tris', flush=True)
obs = []
for fem, name in ((False, 'head_m'), (True, 'head_f')):
    g, ob, hi = head_part(fem); put(name, [(g, None)]); obs.append(ob)
A = [arm_part(s) for s in (-1, 1)]; put('hands', [(g, g['hand']) for g, _ in A]); put('arms', [(g, ~g['hand']) for g, _ in A]); np.savez(a[0], **R)
if len(a) > 1:
    c = (0, 1.37, 0); shot(a[1] + '_a', c, (.9, 1.45, 2.0), lens=95, size=(800, 900), objects=[obs[0]]); shot(a[1] + '_b', c, (.3, 1.4, 2.2), lens=95, size=(800, 900), objects=[obs[1]]); W0 = J['hand_l'] + (.01, -.035, 0)
    shot(a[1] + '_c', W0, W0 + (-.50, .10, .45), lens=120, size=(800, 900), objects=[A[1][1]]); shot(a[1] + '_d', W0, W0 + (.55, .10, .35), lens=120, size=(800, 900), objects=[A[1][1]])
