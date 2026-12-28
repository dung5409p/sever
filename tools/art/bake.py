# High mesh -> game mesh + texture bakes. Reused for every sculpted model.
import bpy, sys, os, time, math
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree
from sdf import *

def tri_mesh(ob):
    me = ob.data; me.calc_loop_triangles()
    v = np.empty(len(me.vertices) * 3, F); me.vertices.foreach_get('co', v); v = v.reshape(-1, 3)
    t = np.empty(len(me.loop_triangles) * 3, np.int32); me.loop_triangles.foreach_get('vertices', t)
    return v, t.reshape(-1, 3)

def cull_hidden(ob, others=(), rays=40, far=3., grow=2):
    """Delete faces that no outside viewpoint can see."""
    me = ob.data; v, t = tri_mesh(ob); vs, ts = [v], [t]; k = len(v)
    for o in others:
        a, b = tri_mesh(o); vs.append(a); ts.append(b + k); k += len(a)
    tree = BVHTree.FromPolygons([Vector(p) for p in np.concatenate(vs)], np.concatenate(ts).tolist())
    n = len(me.polygons); c = np.empty(n * 3); me.polygons.foreach_get('center', c); c = c.reshape(-1, 3)
    nr = np.empty(n * 3); me.polygons.foreach_get('normal', nr); nr = nr.reshape(-1, 3)
    i = np.arange(rays) + .5; ph = np.arccos(1 - 2 * i / rays); th = np.pi * (1 + 5 ** .5) * i
    D = np.stack([np.cos(th) * np.sin(ph), np.sin(th) * np.sin(ph), np.cos(ph)], 1)
    order = np.argsort(-D[:, 2]); D = D[order]
    seen = np.zeros(n, bool); Dv = [Vector(d) for d in D]
    for f in range(n):
        o = Vector(c[f] + nr[f] * .0015); dots = D @ nr[f]
        for j in np.argsort(-dots):
            if dots[j] < .08: break
            if tree.ray_cast(o, Dv[j], far)[0] is None: seen[f] = True; break
    verts = np.empty(len(me.loops), np.int32); me.loops.foreach_get('vertex_index', verts)
    start = np.empty(n, np.int32); me.polygons.foreach_get('loop_start', start); tot = np.empty(n, np.int32); me.polygons.foreach_get('loop_total', tot)
    fid = np.repeat(np.arange(n), tot)
    for _ in range(grow):
        vm = np.zeros(len(me.vertices), bool); vm[verts[seen[fid]]] = True
        cnt = np.zeros(n, bool); np.logical_or.at(cnt, fid, vm[verts]); seen = cnt
    import bmesh
    bm = bmesh.new(); bm.from_mesh(me); bm.faces.ensure_lookup_table()
    bmesh.ops.delete(bm, geom=[bm.faces[i] for i in np.nonzero(~seen)[0]], context='FACES'); bm.to_mesh(me); bm.free(); me.update()
    print('cull', n, '->', int(seen.sum()), flush=True)

def curvature(ob, passes=(2, 9)):
    """Signed convexity in 0..1 per vertex at two scales (R fine, G broad)."""
    me = ob.data; n = len(me.vertices); v = np.empty(n * 3); me.vertices.foreach_get('co', v); v = v.reshape(-1, 3)
    nr = np.empty(n * 3); me.vertices.foreach_get('normal', nr); nr = nr.reshape(-1, 3)
    e = np.empty(len(me.edges) * 2, np.int32); me.edges.foreach_get('vertices', e); e = e.reshape(-1, 2)
    deg = np.bincount(e.ravel(), minlength=n).clip(1)[:, None]; L = np.linalg.norm(v[e[:, 0]] - v[e[:, 1]], axis=1).mean()
    out = []; a = v.copy(); done = 0
    for p in passes:
        for _ in range(p - done): a = np.stack([np.bincount(e[:, 0], a[e[:, 1], j], n) + np.bincount(e[:, 1], a[e[:, 0], j], n) for j in range(3)], 1) / deg
        done = p; h = ((v - a) * nr).sum(1) / (L * p ** .5); out.append(np.clip(.5 + h * (1.6 if p < 5 else 1.1), 0, 1))
    return out

def paint_high(ob, extra=None):
    me = ob.data; n = len(me.vertices); f, b = curvature(ob)
    col = np.ones((n, 4), F); col[:, 0] = f; col[:, 1] = b; col[:, 2] = 0 if extra is None else extra
    at = me.color_attributes.new('data', 'FLOAT_COLOR', 'POINT'); at.data.foreach_set('color', col.ravel())

def emit_material(name, attribute):
    m = bpy.data.materials.new(name); m.use_nodes = True; nt = m.node_tree; nt.nodes.clear()
    o = nt.nodes.new('ShaderNodeOutputMaterial'); e = nt.nodes.new('ShaderNodeEmission'); a = nt.nodes.new('ShaderNodeVertexColor'); a.layer_name = attribute
    nt.links.new(a.outputs['Color'], e.inputs['Color']); nt.links.new(e.outputs[0], o.inputs[0])
    return m

def unwrap(ob, weights=None, margin=.0022, angle=62):
    """Smart projection; vertex group `dense` islands may be scaled before packing."""
    activate(ob); bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.smart_project(angle_limit=np.radians(angle), island_margin=margin, area_weight=.2, correct_aspect=True, scale_to_bounds=False)
    bpy.ops.object.mode_set(mode='OBJECT')
    if weights is not None:
        me = ob.data; uv = np.empty(len(me.loops) * 2, F); me.uv_layers.active.data.foreach_get('uv', uv); uv = uv.reshape(-1, 2)
        li = np.empty(len(me.loops), np.int32); me.loops.foreach_get('vertex_index', li)
        uv *= weights[li][:, None]                 # islands never mix the two groups
        me.uv_layers.active.data.foreach_set('uv', uv.ravel())
        bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.uv.select_all(action='SELECT')
        bpy.ops.uv.pack_islands(rotate=True, margin=margin, margin_method='FRACTION', shape_method='AABB')
        bpy.ops.object.mode_set(mode='OBJECT')

def bake(low, highs, size, path, kinds=('normal', 'ao', 'data'), extrude=.010, ray=.028, ao_dist=.35, samples=48):
    sc = bpy.context.scene; sc.render.engine = 'CYCLES'; sc.cycles.device = 'CPU'; sc.cycles.use_denoising = False
    m = bpy.data.materials.new('low'); m.use_nodes = True; img = m.node_tree.nodes.new('ShaderNodeTexImage'); m.node_tree.nodes.active = img
    low.data.materials.clear(); low.data.materials.append(m)
    em = emit_material('data', 'data')
    for h in highs: h.data.materials.clear(); h.data.materials.append(em)
    w = sc.world or bpy.data.worlds.new('w'); sc.world = w; w.light_settings.distance = ao_dist
    b = sc.render.bake; b.use_selected_to_active = True; b.cage_extrusion = extrude; b.max_ray_distance = ray; b.margin = 10; b.margin_type = 'EXTEND'
    b.normal_space = 'TANGENT'; b.normal_r, b.normal_g, b.normal_b = 'POS_X', 'POS_Y', 'POS_Z'
    for k in kinds:
        t = time.time(); im = bpy.data.images.new(k, size, size, alpha=False, float_buffer=False, is_data=True); img.image = im
        sc.cycles.samples = {'normal': 16, 'ao': samples, 'data': 8}[k]
        activate(low, *highs)
        bpy.ops.object.bake(type={'normal': 'NORMAL', 'ao': 'AO', 'data': 'EMIT'}[k])
        im.filepath_raw = os.path.abspath(path + '_' + k + '.png'); im.file_format = 'PNG'; im.save()
        print('bake', k, round(time.time() - t, 1), 's', flush=True)

def export_npz(ob, path, **more):
    """Split vertices on UV seams, y-up, ready for the packer."""
    me = ob.data; me.calc_loop_triangles(); n = len(me.loops)
    uv = np.empty(n * 2, F); me.uv_layers.active.data.foreach_get('uv', uv); uv = uv.reshape(-1, 2)
    nr = np.empty(n * 3, F); me.corner_normals.foreach_get('vector', nr); nr = nr.reshape(-1, 3)
    vi = np.empty(n, np.int32); me.loops.foreach_get('vertex_index', vi); v = np.empty(len(me.vertices) * 3, F); me.vertices.foreach_get('co', v); v = v.reshape(-1, 3)
    t = np.empty(len(me.loop_triangles) * 3, np.int32); me.loop_triangles.foreach_get('loops', t)
    key = np.concatenate([vi[:, None], np.round(uv * 65535).astype(np.int64), np.round(nr * 80).astype(np.int64)], 1)
    _, first, inv = np.unique(key, axis=0, return_index=True, return_inverse=True); inv = inv.ravel()
    np.savez(path, p=from_blender(v[vi[first]]), n=from_blender(nr[first]), uv=uv[first], i=inv[t].reshape(-1, 3), **more)
    print('export', len(first), 'verts', len(t) // 3, 'tris', flush=True)

def charts(ob, ks, part=None, iters=7, spread=.35):
    """Variational shape clustering: compact, nearly flat, connected charts. Marks UV seams.
    `ks` is the number of charts, or one number per value of the face array `part`."""
    import heapq
    me = ob.data; n = len(me.polygons)
    c = np.empty(n * 3); me.polygons.foreach_get('center', c); c = c.reshape(-1, 3)
    nr = np.empty(n * 3); me.polygons.foreach_get('normal', nr); nr = nr.reshape(-1, 3)
    ar = np.empty(n); me.polygons.foreach_get('area', ar); ar = np.maximum(ar, 1e-10)
    li = np.empty(len(me.loops), np.int32); me.loops.foreach_get('edge_index', li)
    tot = np.empty(n, np.int32); me.polygons.foreach_get('loop_total', tot); fid = np.repeat(np.arange(n), tot)
    o = np.argsort(li, kind='stable'); ls, fs = li[o], fid[o]; same = np.nonzero(ls[1:] == ls[:-1])[0]
    A, B, E = fs[same], fs[same + 1], ls[same]
    ok = np.r_[True, np.diff(E) > 0]; A, B, E = A[ok], B[ok], E[ok]
    adj = [[] for _ in range(n)]
    for a, b in zip(A.tolist(), B.tolist()): adj[a].append(b); adj[b].append(a)
    # smooth the normals a little so creases do not splinter the charts
    s = nr * ar[:, None]
    for _ in range(3):
        t = s.copy(); np.add.at(t, A, s[B]); np.add.at(t, B, s[A]); s = t / 2
    s /= np.maximum(np.linalg.norm(s, axis=1, keepdims=True), 1e-12)
    lab = np.full(n, -1); base = 0; ks = [ks] if part is None else ks; part = np.zeros(n, int) if part is None else part; Cl, Sl = c.tolist(), s.tolist()
    for pi, k in enumerate(ks):
        I = np.nonzero(part == pi)[0]
        if not len(I): continue
        # connected pieces each need a seed; a closed one needs at least two
        comp = np.full(n, -1); m = 0
        for f in I.tolist():
            if comp[f] < 0:
                st = [f]; comp[f] = m
                while st:
                    a = st.pop()
                    for b in adj[a]:
                        if comp[b] < 0 and part[b] == pi: comp[b] = m; st.append(b)
                m += 1
        cc, ss, aa, co = c[I], s[I], ar[I], comp[I]; size = math.sqrt(aa.sum() / k); feat = np.concatenate([cc / size * spread, ss * .8], 1)
        seeds = [int(np.nonzero(co == i)[0][np.argmax(aa[co == i])]) for i in range(m)]; d = np.min([((feat - feat[i]) ** 2).sum(1) for i in seeds], 0) if m < 400 else np.zeros(len(I))
        while len(seeds) < max(k, m): i = int(np.argmax(d * aa ** .25)); seeds.append(i); d = np.minimum(d, ((feat - feat[i]) ** 2).sum(1))
        N, C = ss[seeds].copy(), cc[seeds].copy(); seeds = I[seeds].tolist()
        for it in range(iters):
            L = {}; heap = []
            for j, f in enumerate(seeds): heapq.heappush(heap, (-1., f, j))
            Nl, Ol = N.tolist(), C.tolist()
            while heap:
                w, f, j = heapq.heappop(heap)
                if f in L: continue
                L[f] = j; q = Nl[j]; r = Ol[j]
                for b in adj[f]:
                    if b not in L and part[b] == pi:
                        u = Sl[b]; v = Cl[b]; dn = (u[0] - q[0]) ** 2 + (u[1] - q[1]) ** 2 + (u[2] - q[2]) ** 2
                        dc = ((v[0] - r[0]) ** 2 + (v[1] - r[1]) ** 2 + (v[2] - r[2]) ** 2) / size ** 2; heapq.heappush(heap, (dn * (1 if dn < 1.1 else 3) + spread * .5 * dc, b, j))
            lb = np.array([L[f] for f in I.tolist()]); K = len(seeds); N = np.zeros((K, 3)); C = np.zeros((K, 3)); W = np.zeros(K)
            np.add.at(N, lb, ss * aa[:, None]); np.add.at(C, lb, cc * aa[:, None]); np.add.at(W, lb, aa); N /= np.maximum(np.linalg.norm(N, axis=1, keepdims=True), 1e-12); C /= np.maximum(W, 1e-12)[:, None]
            cost = ((ss - N[lb]) ** 2).sum(1) + spread * .5 * ((cc - C[lb]) ** 2).sum(1) / size ** 2; o = np.lexsort((cost, lb)); first = np.r_[True, np.diff(lb[o]) > 0]; at = o[first]; N, C = N[lb[at]], C[lb[at]]; seeds = I[at].tolist()
        lab[I] = np.unique(lb, return_inverse=True)[1].ravel() + base; base = lab[I].max() + 1; print('  charts of part', pi, ':', len(np.unique(lb)), 'pieces', m, flush=True)
    seam = np.zeros(len(me.edges), bool); seam[E[lab[A] != lab[B]]] = True; me.edges.foreach_set('use_seam', seam); me.update()
    return lab

def unwrap_charts(ob, k, scale=None, margin=.0025, part=None):
    """Seams from `charts`, conformal unwrap, equal texel density (times `scale` per vertex), tight packing."""
    lab = charts(ob, k, part); activate(ob)
    if not ob.data.uv_layers: ob.data.uv_layers.new(name='UVMap')
    bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.unwrap(method='ANGLE_BASED', fill_holes=True, correct_aspect=False, margin=.001); bpy.ops.uv.select_all(action='SELECT'); bpy.ops.uv.average_islands_scale()
    bpy.ops.object.mode_set(mode='OBJECT')
    if scale is not None:
        me = ob.data; uv = np.empty(len(me.loops) * 2, F); me.uv_layers.active.data.foreach_get('uv', uv); uv = uv.reshape(-1, 2)
        li = np.empty(len(me.loops), np.int32); me.loops.foreach_get('vertex_index', li)
        tot = np.empty(len(me.polygons), np.int32); me.polygons.foreach_get('loop_total', tot); cl = np.repeat(lab, tot)
        mean = np.bincount(cl, scale[li]) / np.bincount(cl).clip(1); uv *= mean[cl][:, None].astype(F); me.uv_layers.active.data.foreach_set('uv', uv.ravel())
    bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.uv.select_all(action='SELECT')
    me = ob.data
    def cover():
        bpy.ops.object.mode_set(mode='OBJECT'); u = np.empty(len(me.loops) * 2, F); me.uv_layers.active.data.foreach_get('uv', u); u = u.reshape(-1, 2); me.calc_loop_triangles()
        t = np.empty(len(me.loop_triangles) * 3, np.int32); me.loop_triangles.foreach_get('loops', t); q = u[t.reshape(-1, 3)]; a = q[:, 1] - q[:, 0]; b = q[:, 2] - q[:, 0]
        return u.copy(), (a[:, 0] * b[:, 1] - a[:, 1] * b[:, 0]) / 2
    best = None
    for shape, turn in (('CONCAVE', 'ANY'), ('CONCAVE', 'AXIS_ALIGNED'), ('CONVEX', 'ANY'), ('AABB', 'AXIS_ALIGNED')):
        bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.uv.select_all(action='SELECT')
        bpy.ops.uv.pack_islands(rotate=True, rotate_method=turn, scale=True, margin=margin, margin_method='ADD', shape_method=shape)
        u, ar = cover(); k = float(np.abs(ar).sum()); print('  pack', shape, turn, round(k, 3), flush=True)
        if best is None or k > best[0]: best = (k, u, ar)
    k, u, ar = best; me.uv_layers.active.data.foreach_set('uv', u.ravel()); me.update()
    print('uv coverage %.2f' % np.abs(ar).sum(), 'flipped', int((ar < 0).sum()), flush=True)
