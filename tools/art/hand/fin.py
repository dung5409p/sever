# Blender: hand -> game mesh, atlas, bakes, bone weights. Args: out.npz size tris [shots prefix]
import sys, os, time; sys.path[:0] = [os.path.dirname(os.path.abspath(__file__)), os.path.dirname(os.path.dirname(os.path.abspath(__file__)))]
from hand import *
import bpy, bake as BK
for o in list(bpy.data.objects): bpy.data.objects.remove(o)
a = sys.argv[sys.argv.index('--') + 1:]; SIZE, TRIS = int(a[1]), int(a[2]); t0 = time.time()
def tris_of(ob):
    me = ob.data; me.calc_loop_triangles(); t = np.empty(len(me.loop_triangles) * 3, np.int32); me.loop_triangles.foreach_get('vertices', t); return t.reshape(-1, 3)
def sm(a_, b_, v): t = np.clip((v - a_) / (b_ - a_), 0, 1); return t * t * (3 - 2 * t)
def keep_faces(v, q, ok): f = q[ok[q].all(1)]; u = np.unique(f); re = np.full(len(v), -1); re[u] = np.arange(len(u)); return v[u], re[f]

# ---- where a point sits along each digit
def along(q, bones):
    best = np.full(len(q), 9.); at = np.zeros(len(q)); s0 = 0.
    for j, b in enumerate(bones):
        r = (q - b.a) @ b.d; tt = np.clip(r, 0, b.L); dd = np.linalg.norm(q - b.a - tt[:, None] * b.d, axis=1) / (b.r0 + (b.r1 - b.r0) * tt / b.L); m = dd < best; at[m] = s0 + (np.minimum(r, b.L) if j == 0 else tt)[m]; best = np.minimum(best, dd); s0 += b.L
    return best, at
def joint_focus(q):
    """1 near a joint, on a finger tip or on a nail: keep the triangles there."""
    f = np.zeros(len(q))
    for ch in CHAINS + [THUMB_B]:
        for j, b in enumerate(ch):
            d = np.linalg.norm(q - b.a, axis=1); f = np.maximum(f, np.exp(-(d / (b.r0 * 1.35)) ** 2) * (.55 if j == 0 else .85))
        b = ch[-1]; f = np.maximum(f, np.exp(-(np.linalg.norm(q - b.b - b.n * b.r1 * .5, axis=1) / (b.r1 * 1.5)) ** 2))
    return np.maximum(f, .30 * sm(.03, .0, q[:, 2]))

# ---- low mesh
v, q = Field(plain, LO, HI, .0008).mesh(); v = np.asarray(v, float); v, q = keep_faces(v, q, v[:, 2] < .281); low = make_object('low', v, q)
g = low.vertex_groups.new(name='keep'); w = np.round(1 - .92 * np.clip(joint_focus(v), 0, 1), 1)
for x in np.unique(w): g.add(np.nonzero(w == x)[0].tolist(), float(x), 'REPLACE')
activate(low); n = sum(len(p.vertices) - 2 for p in low.data.polygons); m = low.modifiers.new('d', 'DECIMATE'); m.ratio = TRIS / n; m.use_collapse_triangulate = True; m.vertex_group = 'keep'; m.vertex_group_factor = .7; bpy.ops.object.modifier_apply(modifier=m.name)
lv = verts_of(low).astype(float)
for _ in range(3): lv = lv - gradient(plain, lv, .0006) * np.clip(attr(plain, lv), -.002, .002)[:, None]
lt = tris_of(low); E_ = np.unique(np.sort(np.concatenate([lt[:, [0, 1]], lt[:, [1, 2]], lt[:, [2, 0]]]), 1), axis=0); dg = np.bincount(E_.ravel(), minlength=len(lv)).clip(1)[:, None]
for _ in range(12):                                       # folded slivers: relax their corners, then back onto the surface
    c = lv[lt].mean(1); fn = np.cross(lv[lt[:, 1]] - lv[lt[:, 0]], lv[lt[:, 2]] - lv[lt[:, 0]]); fn /= np.maximum(np.linalg.norm(fn, axis=1, keepdims=True), 1e-12); bad = (fn * gradient(plain, c, .0006)).sum(1) < .35
    if not bad.any(): break
    u = np.unique(lt[bad]); av = np.stack([np.bincount(E_[:, 0], lv[E_[:, 1], j], len(lv)) + np.bincount(E_[:, 1], lv[E_[:, 0], j], len(lv)) for j in range(3)], 1) / dg; lv[u] += (av[u] - lv[u]) * .7
    for _ in range(2): lv[u] = lv[u] - gradient(plain, lv[u], .0006) * np.clip(attr(plain, lv[u]), -.002, .002)[:, None]
print('folded', int(bad.sum()), flush=True); set_verts(low, lv); print('low', len(lv), len(lt), round(time.time() - t0, 1), 's', flush=True)

# ---- unwrap: more texels on the hand, most on the finger ends
dens = .50 + .55 * sm(.045, -.005, lv[:, 2]); ff = np.zeros(len(lv))
for ch in CHAINS + [THUMB_B]: d_, s_ = along(lv, ch); ff = np.maximum(ff, (d_ < 1.5) * sm(.02, .05, s_))
dens = dens + .35 * ff; bpy.context.view_layer.update()
ce = lv[lt].mean(1); part = np.zeros(len(lt), int)
for b in [c[-1] for c in CHAINS] + [THUMB_B[-1]]: o_, h_ = nail_parts(tuple(ce.T.astype(F)), b); part[(o_ < .0011) & (np.abs(h_) < .0035)] = 1
BK.unwrap_charts(low, [24, 5], scale=dens, margin=.0030, part=part)

# ---- high meshes and bakes
hv, hq = Field(skin, LO, HI, .00042).mesh(); hv = np.asarray(hv, float); hv, hq = keep_faces(hv, hq, hv[:, 2] < .283); high = make_object('high', hv, hq); print('high', len(hv), round(time.time() - t0, 1), 's', flush=True); highs = [high]
def mark(ob, nail):
    cur = BK.curvature(ob, (2, 12)); at = ob.data.color_attributes.new('data', 'FLOAT_COLOR', 'POINT'); c = np.ones((len(ob.data.vertices), 4), F); c[:, 0] = cur[0]; c[:, 1] = cur[1]; c[:, 2] = nail; at.data.foreach_set('color', c.ravel())
mark(high, 0.)
for b in [c[-1] for c in CHAINS] + [THUMB_B[-1]]:
    hw, L, c, R = nail_frame(b); nv, nq = Field(nails, c - .0125, c + .0125, .00018).mesh(); o = make_object('nail_' + b.name, np.asarray(nv, float), nq); mark(o, 1.); highs.append(o)
BK.bake(low, highs, SIZE, a[0].replace('.npz', ''), extrude=.0016, ray=.0045, ao_dist=.030, samples=64)

# ---- weights
def edges(t): e = np.concatenate([t[:, [0, 1]], t[:, [1, 2]], t[:, [2, 0]]]); return np.unique(np.sort(e, 1), axis=0)
def diffuse(W, sigma):
    e = edges(lt); N = len(lv); deg = np.bincount(e.ravel(), minlength=N).clip(1)[:, None]; h = np.linalg.norm(lv[e[:, 0]] - lv[e[:, 1]], axis=1).mean()
    for _ in range(int(round((sigma / h) ** 2 / .42)) + 1): A = np.stack([np.bincount(e[:, 0], W[e[:, 1], j], N) + np.bincount(e[:, 1], W[e[:, 0], j], N) for j in range(W.shape[1])], 1); W = W * .3 + A / deg * .7
    return W
K = {k: i for i, k in enumerate(BONES)}; W = np.zeros((len(lv), len(BONES))); D_, S_ = zip(*[along(lv, ch) for ch in CHAINS + [THUMB_B]]); D_, S_ = np.stack(D_, 1), np.stack(S_, 1)
h = sm(.024, -.020, lv[:, 2]); W[:, K['forearm']] = 1 - h; W[:, K['palm']] = h
near = np.argmin(D_[:, :4], 1)
for i, ch in enumerate(CHAINS):
    s = S_[:, i]; front = np.clip(-((lv - ch[0].a) @ ch[0].n) / ch[0].r0, 0, 1); l0, l1 = ch[0].L, ch[0].L + ch[1].L; k = l0 / .040
    g1 = sm(-.0080, .0085, s - front * .0105 * k); g2 = sm(-.0062, .0062, s - l0); g3 = sm(-.0050, .0050, s - l1); on = (near == i) & (D_[:, i] < 1.75) & (s > -.0085)
    w3 = np.stack([g1 * (1 - g2), g1 * g2 * (1 - g3), g1 * g2 * g3], 1); w3[~on] = 0; ids = [K[b.name] for b in ch]; W[:, ids] += w3; W[:, K['palm']] *= 1 - w3.sum(1)
m, p1, p2 = THUMB_B; s = S_[:, 4]; dist = np.linalg.norm(lv - m.a - np.clip((lv - m.a) @ m.d, 0, m.L)[:, None] * m.d, axis=1); tip = (D_[:, 4] < 1.7) & (D_[:, 4] < D_[:, :4].min(1))
root = sm(.0270, .0125, dist) * sm(-.0020, .0240, (lv - m.a) @ m.d); g2 = sm(-.0080, .0080, s - m.L) * tip; g3 = sm(-.0058, .0058, s - m.L - p1.L) * tip; root = np.maximum(root, g2)
w3 = np.stack([root * (1 - g2), root * g2 * (1 - g3), root * g2 * g3], 1); W *= (1 - root)[:, None]; W[:, [K[b.name] for b in THUMB_B]] += w3
palmish = diffuse(W, .0040); fing = diffuse(W, .0016); mix = np.maximum(sm(1.35, 1.05, D_[:, :4].min(1)) * sm(.010, .020, S_[np.arange(len(lv)), near]), sm(1.30, 1.05, D_[:, 4]) * sm(m.L - .004, m.L + .006, S_[:, 4]))[:, None]; W = palmish * (1 - mix) + fing * mix; W /= W.sum(1, keepdims=True)
i4 = np.argsort(-W, 1)[:, :4]; w4 = np.take_along_axis(W, i4, 1); w4[w4 < .015] = 0; w4 /= w4.sum(1, keepdims=True); i4[w4 == 0] = 0; qn = np.floor(w4 * 255).astype(int); qn[np.arange(len(qn)), np.argmax(qn, 1)] += 255 - qn.sum(1)

# ---- split on seams and store
me = low.data; me.calc_loop_triangles(); n = len(me.loops); uv = np.empty(n * 2, F); me.uv_layers.active.data.foreach_get('uv', uv); uv = uv.reshape(-1, 2); li = np.empty(n, np.int32); me.loops.foreach_get('vertex_index', li)
vn = np.empty(len(me.vertices) * 3, F); me.vertex_normals.foreach_get('vector', vn); vn = from_blender(vn.reshape(-1, 3)); lt3 = np.empty(len(me.loop_triangles) * 3, np.int32); me.loop_triangles.foreach_get('loops', lt3)
key = np.concatenate([li[:, None], np.round(uv * 65535).astype(np.int64)], 1); _, first, inv = np.unique(key, axis=0, return_index=True, return_inverse=True); src = li[first]
bones = np.array([np.concatenate([b.a, b.d, b.n, [b.L, b.r0, b.r1]]) for b in ALL])
np.savez(a[0], p=lv[src], n=vn[src], uv=uv[first], i=inv.ravel()[lt3].reshape(-1, 3), joints=i4[src].astype(np.uint8), weights=qn[src].astype(np.uint8), bones=bones, W=W[src], src=src)
print('export', len(first), 'verts', round(time.time() - t0, 1), 's', flush=True)
if len(a) > 3:
    from mathutils import Vector
    at = low.data.color_attributes.new('w', 'FLOAT_COLOR', 'POINT'); rng = np.random.default_rng(5); pal = np.array([[.35, .35, .4], [.75, .7, .6]] + [[.9, .35, .3], [.35, .8, .4], [.35, .45, .95]] * 5); c = np.ones((len(lv), 4), F); c[:, :3] = W @ pal; at.data.foreach_set('color', c.ravel()); low.data.color_attributes.active_color = at
    C = (-.006, .008, -.075)
    for w_, e in dict(back=(.62, .22, .10), palm=(-.62, .10, .10), thumb=(.10, .62, .25), front=(-.35, .15, -.6)).items(): shot(a[3] + '_' + w_, C, e, lens=70, size=(900, 900), objects=[low], color='VERTEX')
