"""Kệ sách thư viện, ảnh bìa hồ sơ. blender -b -P library.py -- <gáy sách> <mặt nạ vàng> <ảnh ra> [mẫu tia]"""
import math, os, random, sys
import bpy, bmesh
from mathutils import Matrix, Vector
SPINES, FOIL, OUT, *more = sys.argv[sys.argv.index('--') + 1:]; SPP = int(more[0]) if more else 256; N = 24
R = random.Random(14); bpy.ops.wm.read_factory_settings(use_empty=True); D, C = bpy.data, bpy.context.scene
OUT = os.path.abspath(OUT)


def material(name, build):
    m = D.materials.new(name); m.use_nodes = True; t = m.node_tree; b = next(n for n in t.nodes if n.type == 'BSDF_PRINCIPLED'); build(t, b, lambda kind, **kw: node(t, kind, **kw)); return m
def node(t, kind, **kw):
    n = t.nodes.new(kind)
    for k, v in kw.items(): setattr(n, k, v)
    return n


def cover(t, b, new):
    a, f = new('ShaderNodeTexImage', image=D.images.load(os.path.abspath(SPINES))), new('ShaderNodeTexImage', image=D.images.load(os.path.abspath(FOIL))); f.image.colorspace_settings.name = 'Non-Color'
    mix = new('ShaderNodeMix', data_type='RGBA'); mix.inputs['B'].default_value = (.86, .53, .17, 1); L = t.links.new
    L(f.outputs['Color'], mix.inputs['Factor']); L(a.outputs['Color'], mix.inputs['A']); L(mix.outputs['Result'], b.inputs['Base Color']); L(f.outputs['Color'], b.inputs['Metallic'])
    r = new('ShaderNodeMapRange'); r.inputs['To Min'].default_value, r.inputs['To Max'].default_value = .58, .24; L(f.outputs['Color'], r.inputs['Value']); L(r.outputs['Result'], b.inputs['Roughness'])
    n, u = new('ShaderNodeTexNoise'), new('ShaderNodeBump'); n.inputs['Scale'].default_value = 900; u.inputs['Strength'].default_value = .10; u.inputs['Distance'].default_value = .001; L(n.outputs['Fac'], u.inputs['Height']); L(u.outputs['Normal'], b.inputs['Normal'])
    b.inputs['Coat Weight'].default_value = .18; b.inputs['Coat Roughness'].default_value = .28


def wood(t, b, new):
    c, m = new('ShaderNodeTexCoord'), new('ShaderNodeMapping'); m.inputs['Scale'].default_value = (1.3, 9, 26); L = t.links.new; L(c.outputs['Object'], m.inputs['Vector'])
    w, n = new('ShaderNodeTexNoise'), new('ShaderNodeTexNoise'); w.inputs['Scale'].default_value = 3.2; w.inputs['Detail'].default_value = 9; w.inputs['Distortion'].default_value = 1.1; n.inputs['Scale'].default_value = 26; n.inputs['Detail'].default_value = 6; L(m.outputs['Vector'], w.inputs['Vector']); L(m.outputs['Vector'], n.inputs['Vector'])
    r = new('ShaderNodeValToRGB'); e = r.color_ramp.elements; e[0].position, e[0].color = .30, (.040, .016, .007, 1); e[1].position, e[1].color = .72, (.215, .092, .036, 1); k = e.new(.52); k.color = (.115, .047, .018, 1); L(w.outputs['Fac'], r.inputs['Fac'])
    x = new('ShaderNodeMix', data_type='RGBA', blend_type='MULTIPLY'); x.inputs['Factor'].default_value = .5; L(r.outputs['Color'], x.inputs['A']); L(n.outputs['Fac'], x.inputs['B']); L(x.outputs['Result'], b.inputs['Base Color'])
    u = new('ShaderNodeBump'); u.inputs['Strength'].default_value = .16; u.inputs['Distance'].default_value = .002; L(n.outputs['Fac'], u.inputs['Height']); L(u.outputs['Normal'], b.inputs['Normal']); b.inputs['Roughness'].default_value = .40; b.inputs['Coat Weight'].default_value = .35; b.inputs['Coat Roughness'].default_value = .22


def pages(t, b, new):
    c, m, w = new('ShaderNodeTexCoord'), new('ShaderNodeMapping'), new('ShaderNodeTexNoise'); m.inputs['Scale'].default_value = (900, 3, 3); w.inputs['Scale'].default_value = 1; r = new('ShaderNodeValToRGB'); e = r.color_ramp.elements; e[0].position, e[0].color = .3, (.50, .40, .26, 1); e[1].position, e[1].color = .66, (.86, .78, .62, 1); L = t.links.new
    L(c.outputs['Object'], m.inputs['Vector']); L(m.outputs['Vector'], w.inputs['Vector']); L(w.outputs['Fac'], r.inputs['Fac']); L(r.outputs['Color'], b.inputs['Base Color']); b.inputs['Roughness'].default_value = .85


def plain(col, rough, metal=0, coat=0): return lambda t, b, new: (b.inputs['Base Color'].__setattr__('default_value', (*col, 1)), b.inputs['Roughness'].__setattr__('default_value', rough), b.inputs['Metallic'].__setattr__('default_value', metal), b.inputs['Coat Weight'].__setattr__('default_value', coat))
COVER, WOOD, PAGES, BRASS, JADE, CLAY, LEAF = (material(*a) for a in (('cover', cover), ('wood', wood), ('pages', pages), ('brass', plain((.83, .55, .20), .22, 1)), ('jade', plain((.12, .36, .33), .16, 0, .8)), ('clay', plain((.80, .74, .64), .42, 0, .3)), ('leaf', plain((.075, .20, .055), .46))))


def put(name, bm, mats, at=None, smooth=False):
    me = D.meshes.new(name); bm.to_mesh(me); bm.free(); [me.materials.append(m) for m in mats]
    if smooth: [setattr(p, 'use_smooth', True) for p in me.polygons]
    o = D.objects.new(name, me); C.collection.objects.link(o); o.matrix_world = at or Matrix(); return o


def box(name, lo, hi, mat, bevel=.0015):
    bm = bmesh.new(); bmesh.ops.create_cube(bm, size=1, matrix=Matrix.Translation((Vector(lo) + Vector(hi)) / 2) @ Matrix.Diagonal((*(Vector(hi) - Vector(lo)), 1))); bmesh.ops.bevel(bm, geom=bm.edges[:], offset=bevel, segments=2, affect='EDGES'); return put(name, bm, [mat])


BOOK = {}
def book(kind, w, h, d, at):
    """Gốc ở mép trái dưới của gáy; gáy quay về -Y, chân sách ở z = 0."""
    bm = bmesh.new(); uv = bm.loops.layers.uv.new(); n = 10; bulge = min(.006, w * .22); lip = .0022
    prof = [(w * i / n, -bulge * math.sin(math.pi * i / n) ** .7 if 0 < i < n else 0.) for i in range(n + 1)]
    side = lambda u: (kind + min(max(u, .012), .988)) / N
    def quad(p, uvs, mat=0, s=True):
        f = bm.faces.new([bm.verts.new(q) for q in p]); f.material_index = mat; f.smooth = s
        for l, t in zip(f.loops, uvs): l[uv].uv = t
    for i in range(n):
        (x0, y0), (x1, y1) = prof[i], prof[i + 1]; a, b = side(i / n), side((i + 1) / n); quad([(x0, y0, 0), (x1, y1, 0), (x1, y1, h), (x0, y0, h)], [(a, 0), (b, 0), (b, 1), (a, 1)])
        quad([(x0, y0, h), (x1, y1, h), (x1, .004, h), (x0, .004, h)], [(a, .995)] * 4)
    for x, u, s in ((0, .02, -1), (w, .98, 1)):                        # hai bìa cứng
        x1 = x - s * lip; P = [(x, 0, 0), (x, d, 0), (x, d, h), (x, 0, h)]; T = [(side(u), .085)] * 4; quad(P if s > 0 else P[::-1], T if s > 0 else T[::-1], 0, False)
        top = [(x, 0, h), (x, d, h), (x1, d, h), (x1, 0, h)]; quad(top if s > 0 else top[::-1], [(side(u), .9)] * 4, 0, False); front = [(x, d, 0), (x1, d, 0), (x1, d, h), (x, d, h)]; quad(front, [(side(u), .5)] * 4, 0, False)
        inn = [(x1, .004, 0), (x1, d, 0), (x1, d, h), (x1, .004, h)]; quad(inn[::-1] if s > 0 else inn, [(side(u), .5)] * 4, 0, False)
    lo, hi, k = .004, h - .004, d - .004; e = lip
    quad([(e, .004, hi), (w - e, .004, hi), (w - e, k, hi), (e, k, hi)], [(0, 0)] * 4, 1, False); quad([(e, k, lo), (e, k, hi), (w - e, k, hi), (w - e, k, lo)], [(0, 0)] * 4, 1, False); quad([(e, .004, lo), (e, k, lo), (w - e, k, lo), (w - e, .004, lo)], [(0, 0)] * 4, 1, False)
    bmesh.ops.remove_doubles(bm, verts=bm.verts[:], dist=1e-6); put('book', bm, [COVER, PAGES], at)


def lathe(name, prof, mat, at, n=64):
    bm = bmesh.new(); rings = [[bm.verts.new((r * math.cos(a * math.tau / n), r * math.sin(a * math.tau / n), z)) for a in range(n)] for r, z in prof]
    for a, b in zip(rings, rings[1:]):
        for i in range(n): bm.faces.new((a[i], a[(i + 1) % n], b[(i + 1) % n], b[i]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:]); put(name, bm, [mat], Matrix.Translation(at), True)


# --- kệ: bốn mặt ván, hai vách đứng, lưng kệ ---
PITCH, DEEP, X0, X1 = .335, .27, -1.42, 1.42; ROWS = (-2, -1, 0, 1)
for r in range(-2, 4): box('shelf', (X0, 0, r * PITCH - .026), (X1, DEEP, r * PITCH), WOOD, .003)
box('back', (X0, DEEP, -.9), (X1, DEEP + .012, 1.4), WOOD, .001)
for x in (-.93, .47): box('wall', (x, .002, -.9), (x + .026, DEEP, 1.4), WOOD, .003)
SIZE = {}
for i in range(N): SIZE[i] = (R.uniform(.024, .046), R.uniform(.205, .275), R.uniform(.15, .20))
for i in (8, 9, 10): SIZE[i] = (.050, .272, .20)                       # bộ sử ba tập cùng khổ
SIZE[11] = (.060, .285, .205); order = []


def nxt(room):
    global order
    if not order:
        order = [i for i in range(N) if i not in (8, 9, 10)]; R.shuffle(order)
    for q, i in enumerate(order):
        if SIZE[i][0] <= room: return order.pop(q)
    return None


for r in ROWS:
    z = r * PITCH
    for lo, hi in ((X0 + .01, -.93), (-.904, .47), (.496, X1 - .01)):
        mid = r == 0 and -1 < lo < 0; x = lo + .002; prop = mid or R.random() < .8; order = [q for q in order if q != 8]
        if mid: order[9:9] = [8]                                           # bộ sử ba tập và chiếc cúp nằm giữa ảnh
        while True:
            room = hi - x
            if prop and room < .34 and room > .20:                      # chừa chỗ: chồng sách nằm, cúp, bình, chậu cây
                prop = False; kind = R.choice(('stack', 'cup', 'vase', 'plant')) if not mid else 'cup'; m = x + room * .52
                if kind == 'stack':
                    zz = z + .0004
                    for _ in range(R.choice((3, 4))):
                        i = nxt(1); w, h, d = SIZE[i]; book(i, w, h, d, Matrix.Translation((m - h / 2, .02 + R.uniform(0, .02), zz + w)) @ Matrix.Rotation(R.uniform(-.05, .05), 4, 'Z') @ Matrix.Rotation(math.pi / 2, 4, 'Y')); zz += w + .0004
                elif kind == 'cup':
                    k = [(0, 0), (.052, 0), (.052, .018), (.046, .022), (.046, .040), (.030, .046), (.010, .058), (.008, .088), (.018, .098), (.044, .118), (.058, .150), (.062, .196), (.064, .200), (.060, .200), (.055, .152), (.040, .124), (0, .110)]; lathe('cup', k, BRASS, (m, .11, z))
                    for s in (-1, 1):
                        cu = D.curves.new('ear', 'CURVE'); cu.dimensions = '3D'; cu.bevel_depth = .0042; cu.bevel_resolution = 5; sp = cu.splines.new('BEZIER'); pts = [(.060, .185), (.092, .176), (.084, .136), (.050, .124)]; sp.bezier_points.add(3)
                        for b, (px, pz) in zip(sp.bezier_points, pts): b.co = (s * px, 0, pz); b.handle_left_type = b.handle_right_type = 'AUTO'
                        o = D.objects.new('ear', cu); o.data.materials.append(BRASS); C.collection.objects.link(o); o.location = (m, .11, z)
                elif kind == 'vase': lathe('vase', [(0, 0), (.034, 0), (.040, .008), (.062, .055), (.066, .085), (.052, .128), (.026, .158), (.022, .178), (.032, .200), (.029, .200), (.018, .178), (.020, .16), (0, .15)], JADE, (m, .11, z))
                else:
                    lathe('pot', [(0, 0), (.038, 0), (.052, .078), (.056, .080), (.056, .090), (.050, .090), (.047, .080), (0, .078)], CLAY, (m, .11, z)); bm = bmesh.new()
                    for q in range(46):                                # lá thuôn mọc toả
                        a, t, L = q * 2.4, .25 + (q / 46) * 1.05, R.uniform(.085, .13); base = Matrix.Translation((0, 0, .078)) @ Matrix.Rotation(a, 4, 'Z') @ Matrix.Rotation(t, 4, 'Y'); row = []
                        for s in range(7):
                            f = s / 6; wd = .0125 * math.sin(math.pi * min(.98, f * .86 + .10)) ** .8; bend = f * f * .035 * t; row.append([bm.verts.new(base @ Vector((bend + (0 if v else -.0022), v * wd, L * f))) for v in (-1, 0, 1)])
                        for A, B in zip(row, row[1:]): [bm.faces.new((A[v], A[v + 1], B[v + 1], B[v])) for v in (0, 1)]
                    put('leaves', bm, [LEAF], Matrix.Translation((m, .11, z)), True)
                x += room; break
            i = nxt(room - .004)
            if i is None: break
            for i in ((8, 9, 10) if i == 8 and room > .17 else (i,)):
                w, h, d = SIZE[i]; h *= 1; lean = R.random() < .06 and room > .16 and i != 8
                if lean:
                    a = R.uniform(.10, .16); book(i, w, h, d, Matrix.Translation((x + .001 + math.sin(a) * h * 0, .022 + R.uniform(0, .02), z + .0005 + math.sin(a) * w)) @ Matrix.Rotation(a, 4, 'Y')); x += w * math.cos(a) + h * math.sin(a) + .001
                else: book(i, w, h, d, Matrix.Translation((x, .020 + R.uniform(0, .026), z + .0005))); x += w + R.uniform(.0004, .0016)

# --- ánh sáng: đèn đọc ấm bên trái, trời xanh nhạt bên phải, dải đèn vàng dưới mỗi ván ---
def area(at, to, size, power, col, sy=None):
    l = D.lights.new('l', 'AREA'); l.size = size; l.energy = power; l.color = col
    if sy: l.shape = 'RECTANGLE'; l.size_y = sy
    o = D.objects.new('l', l); C.collection.objects.link(o); o.location = at; o.rotation_euler = (Vector(to) - Vector(at)).to_track_quat('-Z', 'Y').to_euler()
area((-1.5, -1.5, 1.5), (-.1, 0, .1), .55, 46, (1, .74, .46)); area((2.0, -1.9, .6), (.3, 0, .1), 1.2, 13, (.62, .78, 1))
for r in (0, 1, 2):
    for lo, hi in ((X0, -.93), (-.904, .47), (.496, X1)): area(((lo + hi) / 2, .012, r * PITCH - .030), ((lo + hi) / 2, .10, (r - 1) * PITCH), hi - lo - .05, 1.15 * (hi - lo), (1, .62, .30), .010)
W = D.worlds.new('w'); C.world = W; W.use_nodes = True; W.node_tree.nodes['Background'].inputs[0].default_value = (.020, .024, .036, 1); W.node_tree.nodes['Background'].inputs[1].default_value = .8
cam = D.cameras.new('c'); cam.lens = 52; cam.sensor_width = 36; cam.dof.use_dof = True; cam.dof.aperture_fstop = 1.1; eye, look = Vector((.62, -1.72, .30)), Vector((-.10, .02, .165)); cam.dof.focus_distance = (Vector((-.22, .02, .16)) - eye).length
o = D.objects.new('c', cam); C.collection.objects.link(o); o.location = eye; o.rotation_euler = (look - eye).to_track_quat('-Z', 'Y').to_euler(); C.camera = o
C.render.engine = 'CYCLES'; C.cycles.device = 'CPU'; C.cycles.samples = SPP; C.cycles.use_denoising = True; C.cycles.max_bounces = 6; C.render.resolution_x, C.render.resolution_y = 1520, 640; C.view_settings.view_transform = 'AgX'; C.view_settings.look = 'AgX - Medium High Contrast'; C.view_settings.exposure = .55
C.render.image_settings.file_format = 'PNG'; C.render.filepath = OUT; bpy.ops.render.render(write_still=True); print('kệ sách', len(D.objects), 'vật')
