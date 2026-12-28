# Blender: draped garments -> game mesh, one atlas, raw bakes. Args: module draped.npz out size
import sys, os, time; sys.path[:0] = [os.path.dirname(os.path.abspath(__file__)), os.path.dirname(os.path.dirname(os.path.abspath(__file__)))]
from importlib import import_module
from st_parts import *
from skinw import *
import bpy, bmesh, bake as BK
from mathutils.kdtree import KDTree
a = sys.argv[sys.argv.index('--') + 1:]; mod = import_module(a[0]); D = dict(np.load(a[1])) if os.path.exists(a[1]) else {}; out = a[2]; SIZE = int(a[3]) if len(a) > 3 else 1024
for o in list(bpy.data.objects): bpy.data.objects.remove(o)
for n_, src in getattr(mod, 'REUSE', {}).items():          # garments draped for another outfit
    with np.load(src) as Z: D.update({f'{n_}_{k}': Z[f'{n_}_{k}'] for k in 'vqr'})

def attribute(ob, name, val):
    at = ob.data.attributes.new(name, 'FLOAT_COLOR', 'POINT'); c = np.ones((len(ob.data.vertices), 4), F); c[:, :val.shape[1]] = val; at.data.foreach_set('color', c.ravel())
def subdivide(ob, n=1):
    activate(ob); m = ob.modifiers.new('s', 'SUBSURF'); m.levels = m.render_levels = n; m.boundary_smooth = 'ALL'; bpy.ops.object.modifier_apply(modifier=m.name); return ob
def faces_of(ob):
    me = ob.data; me.calc_loop_triangles(); t = np.empty(len(me.loop_triangles) * 3, np.int32); me.loop_triangles.foreach_get('vertices', t); return t.reshape(-1, 3)
def borders(t):
    """Directed border edges of a triangle list."""
    e = np.concatenate([t[:, [0, 1]], t[:, [1, 2]], t[:, [2, 0]]]); k = np.sort(e, 1); _, inv, c = np.unique(k, axis=0, return_inverse=True, return_counts=True); return e[c[inv.ravel()] == 1]
def normals_of(v, t):
    n = np.zeros_like(v); f = np.cross(v[t[:, 1]] - v[t[:, 0]], v[t[:, 2]] - v[t[:, 0]])
    for i in range(3): np.add.at(n, t[:, i], f)
    return n / np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-12)
def lips(v, t, keep, thick=.0034, deep=.022):
    """Turn the chosen open edges inwards so cloth shows an edge and a dark inside, not a hole."""
    e = borders(t); e = e[keep(v[e[:, 0]]) & keep(v[e[:, 1]])]
    if not len(e): return np.zeros((0, 3)), np.zeros((0, 3), int), np.zeros((0, 3))
    n = normals_of(v, t); u, inv = np.unique(e, return_inverse=True); inv = inv.reshape(-1, 2); side = np.zeros((len(u), 3)); d = v[e[:, 1]] - v[e[:, 0]]; o = np.cross(d, n[e[:, 0]])
    np.add.at(side, inv[:, 0], o); np.add.at(side, inv[:, 1], o); side /= np.maximum(np.linalg.norm(side, axis=1, keepdims=True), 1e-9); m = len(u); N = n[u]; P = v[u]
    V = np.concatenate([P, P - N * thick, P - N * (thick + .001) - side * deep]); M = np.concatenate([side, side * .7 - N * .7, -N]); a_, b_ = inv.T; T = []
    for r in range(2): T += [np.stack([b_ + r * m, a_ + r * m, a_ + (r + 1) * m], 1), np.stack([b_ + r * m, a_ + (r + 1) * m, b_ + (r + 1) * m], 1)]
    return V, np.concatenate(T), M

def decimated(v, q, tris):
    o = decimate(make_object('tmp', v, q), tris); r = verts_of(o).astype(float), faces_of(o); bpy.data.objects.remove(o); return r
G = []                                                    # finished low pieces
FLAT = []
def flat(name, v, t, slot, W, n=None):
    """Small geometry that needs no island: it samples the spare square of the atlas."""
    v = np.asarray(v, float); t = np.asarray(t)
    if t.shape[1] == 4: t = np.concatenate([t[:, [0, 1, 2]], t[:, [0, 2, 3]]])
    FLAT.append(dict(name=name, v=v, t=t, n=normals_of(v, t) if n is None else n, slot=slot, W=W)); print(name, 'flat', len(t), flush=True)
def piece(name, high, tris, slot, rest=None, weigh=None, bone=None, density=1., sub=0, protect=None, lip=None, k=6, low=None):
    v, q = high; ob = make_object(name + '_high', v, q); r = v if rest is None else rest
    attribute(ob, 'rest', r * .5 + .5)
    lo = make_object(name, *(low if low is not None else (v, q)))
    if tris:
        if protect is not None and low is None:
            g = lo.vertex_groups.new(name='keep'); w = 1 - .9 * np.clip(protect(v), 0, 1)
            for x in np.unique(np.round(w, 1)):
                g.add(np.nonzero(np.round(w, 1) == x)[0].tolist(), float(x), 'REPLACE')
        activate(lo); n = sum(len(p.vertices) - 2 for p in lo.data.polygons); m = lo.modifiers.new('d', 'DECIMATE'); m.ratio = tris / n; m.use_collapse_triangulate = True
        if protect is not None and low is None: m.vertex_group = 'keep'; m.vertex_group_factor = .55
        bpy.ops.object.modifier_apply(modifier=m.name)
    else:
        activate(lo); m = lo.modifiers.new('t', 'TRIANGULATE'); bpy.ops.object.modifier_apply(modifier=m.name)
    if sub: subdivide(ob, sub)
    lv = verts_of(lo).astype(float); lt = faces_of(lo)
    if weigh is not None: W = weigh(v)
    else: W = np.zeros((len(v), len(BONES))); W[:, B[bone]] = 1
    tree = KDTree(len(v)); [tree.insert(p, i) for i, p in enumerate(v)]; tree.balance()
    def near(P):
        out_ = np.zeros((len(P), W.shape[1]))
        for i, p in enumerate(P):
            hit = tree.find_n(p, 4); w = np.array([1 / (h[2] + 1e-4) for h in hit]); out_[i] = (W[[h[1] for h in hit]] * w[:, None]).sum(0) / w.sum()
        return out_
    g = dict(name=name, high=ob, low=lo, v=lv, t=lt, W=near(lv), slot=slot, density=density, k=k)
    if lip:
        LV, LT, LN = lips(lv, lt, lip); g.update(lv=LV, lt=LT, ln=LN, lw=near(LV))
    G.append(g); print(name, 'high', len(ob.data.vertices), 'low', len(lt), 'lip', len(g.get('lt', ())), flush=True)
    return g
COPY = []
def copy(names, R, a_, b_, bone): COPY.append((names, R, np.asarray(a_), np.asarray(b_), bone))
mod.outfit(D, piece, flat, decimated, copy)

# ---- one mesh, one unwrap; a spare square of the atlas serves the turned-in edges
patch = make_object('patch', np.array([(.5, -.3, 0), (.53, -.3, 0), (.53, -.27, 0), (.5, -.27, 0)]), np.array([(0, 1, 2, 3)])); activate(patch); m = patch.modifiers.new('t', 'TRIANGULATE'); bpy.ops.object.modifier_apply(modifier=m.name)
for i, g in enumerate(G):
    at = g['low'].data.attributes.new('part', 'INT', 'FACE'); at.data.foreach_set('value', np.full(len(g['low'].data.polygons), i, np.int32))
at = patch.data.attributes.new('part', 'INT', 'FACE'); at.data.foreach_set('value', np.full(2, len(G), np.int32))
dens = np.concatenate([np.full(len(g['v']), g['density']) for g in G] + [np.full(4, 1.)])
activate(G[0]['low'], *[g['low'] for g in G[1:]], patch); bpy.ops.object.join(); low = G[0]['low']
_p = np.empty(len(low.data.polygons), np.int32); low.data.attributes['part'].data.foreach_get('value', _p)
BK.unwrap_charts(low, [g['k'] for g in G] + [1], scale=dens, margin=.0035, part=_p)
me = low.data; part = np.empty(len(me.polygons), np.int32); me.attributes['part'].data.foreach_get('value', part); me.calc_loop_triangles()
uv = np.empty(len(me.loops) * 2, F); me.uv_layers.active.data.foreach_get('uv', uv); uv = uv.reshape(-1, 2)
li = np.empty(len(me.loops), np.int32); me.loops.foreach_get('vertex_index', li); nr = np.empty(len(me.loops) * 3, F); me.corner_normals.foreach_get('vector', nr); nr = nr.reshape(-1, 3); vn = np.empty(len(me.vertices) * 3, F); me.vertex_normals.foreach_get('vector', vn); nr = vn.reshape(-1, 3)[li]
lt = np.empty(len(me.loop_triangles) * 3, np.int32); me.loop_triangles.foreach_get('loops', lt); lt = lt.reshape(-1, 3); tp = np.empty(len(me.loop_triangles), np.int32); me.loop_triangles.foreach_get('polygon_index', tp); tp = part[tp]
spare = uv[lt[tp == len(G)].ravel()].mean(0); co = np.empty(len(me.vertices) * 3, F); me.vertices.foreach_get('co', co); co = co.reshape(-1, 3)
texel = SIZE * math.sqrt(float(np.abs(np.cross(uv[lt[:, 1]] - uv[lt[:, 0]], uv[lt[:, 2]] - uv[lt[:, 0]]))[tp == 0].sum() / np.linalg.norm(np.cross(co[li[lt[:, 1]]] - co[li[lt[:, 0]]], co[li[lt[:, 2]]] - co[li[lt[:, 0]]]), axis=1)[tp == 0].sum()))
print('texels per metre (first part)', round(texel), flush=True)

# ---- bakes: every piece from its own sculpt, the others only cast shade
_occ, _lo, _hi = getattr(mod, 'OCCLUDER', (body, (-.45, -.02, -.2), (.45, 1.25, .2))); body_v, body_q = Field(_occ, _lo, _hi, .006).mesh(); occ = make_object('body', body_v, body_q)
cs = [g['v'] for g in G]; sc = bpy.context.scene; sc.render.engine = 'CYCLES'; sc.cycles.device = 'CPU'; sc.cycles.use_denoising = False
b = sc.render.bake; b.use_selected_to_active = True; b.use_clear = False; b.margin = 0; b.margin_type = 'EXTEND'; b.normal_space = 'TANGENT'
w = bpy.data.worlds.new('w'); sc.world = w; w.light_settings.distance = .16
mat = bpy.data.materials.new('low'); mat.use_nodes = True; node = mat.node_tree.nodes.new('ShaderNodeTexImage'); mat.node_tree.nodes.active = node
em = BK.emit_material('rest', 'rest'); T = []
for i in range(len(G)):
    o = low.copy(); o.data = low.data.copy(); sc.collection.objects.link(o); bm = bmesh.new(); bm.from_mesh(o.data); ly = bm.faces.layers.int['part']
    bmesh.ops.delete(bm, geom=[f for f in bm.faces if f[ly] != i], context='FACES'); bm.to_mesh(o.data); bm.free(); o.data.materials.clear(); o.data.materials.append(mat); T.append(o)
low.hide_render = True; low.hide_set(True); maps = {}
for o in T: o.hide_render = True
for kind, samples in (('NORMAL', 16), ('AO', 64), ('EMIT', 16)):
    im = bpy.data.images.new(kind, SIZE, SIZE, alpha=True, float_buffer=True, is_data=True); im.generated_color = (0, 0, 0, 0); px = np.zeros(SIZE * SIZE * 4, F); im.pixels.foreach_set(px); node.image = im; t0 = time.time()
    sc.cycles.samples = samples
    for i, g in enumerate(G):
        h = g['high']; h.data.materials.clear(); h.data.materials.append(em); T[i].hide_render = False
        b.cage_extrusion = g.get('cage', .010); b.max_ray_distance = .030; activate(T[i], h); bpy.ops.object.bake(type=kind); T[i].hide_render = True
    im.pixels.foreach_get(px); maps[kind] = px.reshape(SIZE, SIZE, 4).astype(np.float16 if kind != 'EMIT' else np.float32).copy(); print('bake', kind, round(time.time() - t0, 1), 's', flush=True)

# ---- vertices split on seams, weights, slots
W = np.concatenate([g['W'] for g in G] + [np.zeros((4, len(BONES)))]); keep = tp < len(G); lt, tp = lt[keep], tp[keep]
key = np.concatenate([li[:, None], np.round(uv * 65535).astype(np.int64), np.round(nr * 80).astype(np.int64)], 1); used = np.unique(lt); _, first, inv = np.unique(key[used], axis=0, return_index=True, return_inverse=True)
re = np.zeros(len(key), int); re[used] = inv.ravel(); src = used[first]
P, N, UV, WW, tri = from_blender(co[li[src]]).astype(float), from_blender(nr[src]).astype(float), uv[src], W[li[src]], re[lt]
slot = np.zeros(len(P), np.uint8); sl = np.array([g['slot'] for g in G]); slot[tri.ravel()] = np.repeat(sl[tp], 3)
pid = np.zeros(len(P), np.uint8); pid[tri.ravel()] = np.repeat(tp, 3)
for i, g in enumerate(G):
    if 'lt' in g and len(g['lt']):
        k0 = len(P); P = np.concatenate([P, g['lv']]); N = np.concatenate([N, g['ln']]); UV = np.concatenate([UV, np.tile(spare, (len(g['lv']), 1))]); WW = np.concatenate([WW, g['lw']])
        slot = np.concatenate([slot, np.full(len(g['lv']), g['slot'], np.uint8)]); pid = np.concatenate([pid, np.full(len(g['lv']), i, np.uint8)]); tri = np.concatenate([tri, g['lt'] + k0]); tp = np.concatenate([tp, np.full(len(g['lt']), i)])
for names, R_, a_, b_, bone in COPY:                      # parts that repeat an unwrapped one (left shoe = right shoe)
    ids = [i for i, g in enumerate(G) if g['name'] in names]; t_ = tri[np.isin(tp, ids)]; u_ = np.unique(t_); re_ = np.full(len(P), -1); re_[u_] = np.arange(len(u_)) + len(P); W1 = np.zeros((len(u_), len(BONES))); W1[:, B[bone]] = 1
    tri = np.concatenate([tri, re_[t_]]); tp = np.concatenate([tp, np.full(len(t_), 98)]); P = np.concatenate([P, (P[u_] - a_) @ R_.T + b_]); N = np.concatenate([N, N[u_] @ R_.T]); UV = np.concatenate([UV, UV[u_]]); WW = np.concatenate([WW, W1]); slot = np.concatenate([slot, slot[u_]]); pid = np.concatenate([pid, np.full(len(u_), 98, np.uint8)])
for f in FLAT:
    k0 = len(P); m_ = len(f['v']); P = np.concatenate([P, f['v']]); N = np.concatenate([N, f['n']]); UV = np.concatenate([UV, np.tile(spare, (m_, 1))]); WW = np.concatenate([WW, f['W']])
    slot = np.concatenate([slot, np.full(m_, f['slot'], np.uint8)]); pid = np.concatenate([pid, np.full(m_, 99, np.uint8)]); tri = np.concatenate([tri, f['t'] + k0]); tp = np.concatenate([tp, np.full(len(f['t']), 99)])
ji, jw = top4(WW)
np.savez(out, p=P, n=N, uv=UV, i=tri, joints=ji, weights=jw, slot=slot, pid=pid, tp=tp, spare=spare, texel=texel, names=np.array([g['name'] for g in G]), NORMAL=maps['NORMAL'], AO=maps['AO'], REST=maps['EMIT'])
print('low', len(P), 'verts', len(tri), 'tris', flush=True)
bpy.ops.wm.save_as_mainfile(filepath=os.path.abspath(out.replace('.npz', '.blend')), compress=True)
