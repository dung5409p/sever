# Signed-distance sculpting for Blender: fields in numpy, surfaces through OpenVDB.
# Points travel as a tuple of three float32 arrays; y is up and z faces the viewer.
import math, os
import numpy as np
from concurrent.futures import ThreadPoolExecutor

F = np.float32
WORKERS = max(4, (os.cpu_count() or 8) // 2)


# ---------------------------------------------------------------- transforms
def euler(rx=0, ry=0, rz=0):
    """Rotation matrix, degrees, applied X then Y then Z."""
    rx, ry, rz = (math.radians(a) for a in (rx, ry, rz))
    cx, sx, cy, sy, cz, sz = math.cos(rx), math.sin(rx), math.cos(ry), math.sin(ry), math.cos(rz), math.sin(rz)
    X = np.array([[1, 0, 0], [0, cx, -sx], [0, sx, cx]])
    Y = np.array([[cy, 0, sy], [0, 1, 0], [-sy, 0, cy]])
    Z = np.array([[cz, -sz, 0], [sz, cz, 0], [0, 0, 1]])
    return Z @ Y @ X


def frame(z, up=(0, 1, 0)):
    """Rotation whose local z axis is `z` and whose y axis leans to `up`."""
    z = np.asarray(z, float); z = z / np.linalg.norm(z)
    x = np.cross(up, z)
    if np.linalg.norm(x) < 1e-6: x = np.cross((0, 0, 1), z)
    x /= np.linalg.norm(x)
    return np.stack([x, np.cross(z, x), z], 1)


def loc(p, c=(0, 0, 0), R=None):
    x, y, z = p[0] - F(c[0]), p[1] - F(c[1]), p[2] - F(c[2])
    if R is None: return (x, y, z)
    R = np.asarray(R, F)
    return tuple(R[0, i] * x + R[1, i] * y + R[2, i] * z for i in range(3))


def mirror(p):
    return (np.abs(p[0]), p[1], p[2])


# ---------------------------------------------------------------- primitives
def length(*v):
    s = v[0] * v[0]
    for c in v[1:]: s = s + c * c
    return np.sqrt(s)


def sphere(p, c, r):
    return length(*loc(p, c)) - F(r)


def ell(p, c, r, R=None):
    x, y, z = loc(p, c, R)
    a, b, d = (F(v) for v in r)
    k0 = length(x / a, y / b, z / d)
    k1 = length(x / (a * a), y / (b * b), z / (d * d))
    return np.where(k0 < 1e-3, -F(min(r)), k0 * (k0 - 1) / np.maximum(k1, 1e-6))


def box(p, c, h, r=0., R=None):
    x, y, z = loc(p, c, R)
    x, y, z = np.abs(x) - F(h[0] - r), np.abs(y) - F(h[1] - r), np.abs(z) - F(h[2] - r)
    return length(np.maximum(x, 0), np.maximum(y, 0), np.maximum(z, 0)) + np.minimum(np.maximum(x, np.maximum(y, z)), 0) - F(r)


def cyl(p, c, r, h, e=0., R=None, squash=1.):
    """Cylinder on the local y axis: radius r, half height h, edge rounding e, z scaled by squash."""
    x, y, z = loc(p, c, R)
    a = length(x, z / F(squash)) - F(r - e)
    b = np.abs(y) - F(h - e)
    return length(np.maximum(a, 0), np.maximum(b, 0)) + np.minimum(np.maximum(a, b), 0) - F(e)


def capsule(p, a, b, ra, rb=None):
    rb = ra if rb is None else rb
    a = np.asarray(a, F); b = np.asarray(b, F); d = b - a
    x, y, z = p[0] - a[0], p[1] - a[1], p[2] - a[2]
    t = np.clip((x * d[0] + y * d[1] + z * d[2]) / F(max(1e-9, float(d @ d))), 0, 1)
    return length(x - t * d[0], y - t * d[1], z - t * d[2]) - (F(ra) + t * F(rb - ra))


def torus(p, c, R0, r, R=None, squash=1.):
    x, y, z = loc(p, c, R)
    return length(length(x, z / F(squash)) - F(R0), y) - F(r)


def plane(p, c, n):
    n = np.asarray(n, float); n = n / np.linalg.norm(n)
    x, y, z = loc(p, c)
    return x * F(n[0]) + y * F(n[1]) + z * F(n[2])


def spline(points, n):
    """Centripetal-ish Catmull-Rom through `points` (any width), n samples."""
    P = np.asarray(points, float); m = len(P)
    if m == 2: return P[0] + np.linspace(0, 1, n)[:, None] * (P[1] - P[0])
    Q = np.vstack([2 * P[0] - P[1], P, 2 * P[-1] - P[-2]])
    out = []
    for u in np.linspace(0, m - 1 - 1e-9, n):
        i = int(u); t = u - i
        a, b, c, d = Q[i:i + 4]
        out.append(.5 * ((2 * b) + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3))
    return np.array(out)


def tube(p, points, radii, n=14, k=0.):
    """Tapered tube along a spline. radii: list matched to the points."""
    P = spline(np.column_stack([np.asarray(points, float), np.asarray(radii, float)]), n)
    lo, hi = P[:, :3].min(0) - P[:, 3].max(), P[:, :3].max(0) + P[:, 3].max()

    def body(q):
        d = None
        for a, b in zip(P[:-1], P[1:]):
            e = capsule(q, a[:3], b[:3], a[3], b[3])
            d = e if d is None else smin(d, e, k) if k else np.minimum(d, e)
        return d
    return bounded(p, lo, hi, body)


def ribbon(p, points, half, thick, normal=(0, 0, 1), n=24, e=.4):
    """Flat band along a spline: half width, half thickness, facing `normal` (one or per point)."""
    pts = np.asarray(points, float); m = len(pts)
    nrm = np.broadcast_to(np.asarray(normal, float), (m, 3))
    half = np.broadcast_to(np.asarray(half, float), (m,)); thick = np.broadcast_to(np.asarray(thick, float), (m,))
    P = spline(np.column_stack([pts, nrm, half, thick]), n)
    grow = P[:, 6].max() + P[:, 7].max()
    lo, hi = P[:, :3].min(0) - grow, P[:, :3].max(0) + grow

    def body(q):
        best = None
        for a, b in zip(P[:-1], P[1:]):
            d = b[:3] - a[:3]; L = np.linalg.norm(d)
            if L < 1e-7: continue
            t = d / L; mid = (a[3:6] + b[3:6]) / 2; w = np.cross(mid, t); w /= np.linalg.norm(w); u = np.cross(t, w)
            x, y, z = loc(q, a[:3])
            s = np.clip((x * F(t[0]) + y * F(t[1]) + z * F(t[2])) / F(L), 0, 1)
            x, y, z = x - s * F(d[0]), y - s * F(d[1]), z - s * F(d[2])
            hw = F(a[6]) + s * F(b[6] - a[6]); ht = F(a[7]) + s * F(b[7] - a[7])
            r = ht * F(e)
            A = np.abs(x * F(w[0]) + y * F(w[1]) + z * F(w[2])) - hw + r
            B = np.abs(x * F(u[0]) + y * F(u[1]) + z * F(u[2])) - ht + r
            C = np.abs(x * F(t[0]) + y * F(t[1]) + z * F(t[2]))
            e_ = length(np.maximum(A, 0), np.maximum(B, 0), C) + np.minimum(np.maximum(A, B), 0) - r
            best = e_ if best is None else np.minimum(best, e_)
        return best
    return bounded(p, lo, hi, body)


def bounded(p, lo, hi, fn, m=.035):
    """Evaluate fn only near its box; elsewhere return a safe positive distance."""
    lo = np.asarray(lo, F); hi = np.asarray(hi, F)
    q = [np.maximum(np.maximum(lo[i] - p[i], p[i] - hi[i]), 0) for i in range(3)]
    d = length(*q)
    near = d < m
    out = d + F(m * .35)
    if near.any(): out[near] = fn(tuple(c[near] for c in p))
    return out


# ---------------------------------------------------------------- operators
def smin(a, b, k):
    if np.isscalar(k):
        if k <= 0: return np.minimum(a, b)
        k = F(k)
    h = np.maximum(k - np.abs(a - b), 0) / k
    return np.minimum(a, b) - h * h * k * F(.25)


def smax(a, b, k):
    return -smin(-a, -b, k)


def cut(a, b, k=0.):
    """a without b."""
    return smax(a, -b, k)


def union(k, *ds):
    out = ds[0]
    for d in ds[1:]: out = smin(out, d, k)
    return out


def step(e0, e1, x):
    t = np.clip((x - F(e0)) / F(e1 - e0), 0, 1)
    return t * t * (3 - 2 * t)


# ---------------------------------------------------------------- noise
_rng = np.random.default_rng(7)
_LAT = _rng.random((64, 64, 64)).astype(F)


def noise(x, y, z):
    """Tri-cubic-ish value noise in -1..1, period 64."""
    xi, yi, zi = np.floor(x), np.floor(y), np.floor(z)
    u, v, w = x - xi, y - yi, z - zi
    u, v, w = u * u * (3 - 2 * u), v * v * (3 - 2 * v), w * w * (3 - 2 * w)
    a, b, c = xi.astype(np.int32) & 63, yi.astype(np.int32) & 63, zi.astype(np.int32) & 63
    a1, b1, c1 = (a + 1) & 63, (b + 1) & 63, (c + 1) & 63
    L = _LAT
    x0 = (L[a, b, c] * (1 - u) + L[a1, b, c] * u) * (1 - v) + (L[a, b1, c] * (1 - u) + L[a1, b1, c] * u) * v
    x1 = (L[a, b, c1] * (1 - u) + L[a1, b, c1] * u) * (1 - v) + (L[a, b1, c1] * (1 - u) + L[a1, b1, c1] * u) * v
    return (x0 * (1 - w) + x1 * w) * 2 - 1


def fbm(p, s, octaves=3):
    out = 0; a = .5; q = [c * F(s) for c in p]
    for i in range(octaves):
        out = out + a * noise(q[0] + 11 * i, q[1] + 5 * i, q[2] + 3 * i)
        q = [c * F(2.03) for c in q]; a *= .5
    return out


# ---------------------------------------------------------------- sampling
class Field:
    """A field sampled on a dense lattice, only refined near the surface."""

    def __init__(self, fn, lo, hi, voxel, slack=1.7, block=8):
        self.voxel = voxel
        self.lo = np.floor(np.asarray(lo, float) / voxel) * voxel
        n = np.ceil((np.asarray(hi, float) - self.lo) / voxel / block).astype(int)
        self.dims = n * block
        self.band = 4 * voxel
        size = block * voxel
        g = np.stack(np.meshgrid(*[np.arange(k) for k in n], indexing='ij'), -1).reshape(-1, 3)
        centre = (self.lo + (g + .5) * size - voxel * .5).astype(F)
        d = self._run(fn, centre, 200000)
        reach = size * .5 * math.sqrt(3) * slack + self.band
        near = np.abs(d) < reach
        self.array = np.repeat(np.repeat(np.repeat(np.where(d > 0, F(self.band), F(-self.band)).reshape(n), block, 0), block, 1), block, 2)
        act = g[near]
        off = np.stack(np.meshgrid(*[np.arange(block)] * 3, indexing='ij'), -1).reshape(-1, 3)
        step_ = 4096

        def job(s):
            b = act[s:s + step_]
            pts = (self.lo + ((b[:, None] * block + off[None]).reshape(-1, 3)) * voxel).astype(F)
            v = np.clip(fn((pts[:, 0], pts[:, 1], pts[:, 2])), -self.band, self.band).astype(F).reshape(len(b), block, block, block)
            for (i, j, k), cell in zip(b * block, v):
                self.array[i:i + block, j:j + block, k:k + block] = cell
        with ThreadPoolExecutor(WORKERS) as pool: list(pool.map(job, range(0, len(act), step_)))
        self.active = len(act) * block ** 3

    @staticmethod
    def _run(fn, pts, chunk):
        parts = range(0, len(pts), chunk)
        with ThreadPoolExecutor(WORKERS) as pool:
            return np.concatenate(list(pool.map(lambda s: fn((pts[s:s + chunk, 0], pts[s:s + chunk, 1], pts[s:s + chunk, 2])), parts)))

    def grid(self):
        import openvdb
        g = openvdb.FloatGrid(self.band)
        g.copyFromArray(self.array)
        g.transform = openvdb.createLinearTransform(self.voxel)
        g.gridClass = openvdb.GridClass.LEVEL_SET
        return g

    def mesh(self):
        points, quads = self.grid().convertToQuads()
        return points + self.lo, quads[:, ::-1]


def attr(fn, pts, chunk=200000):
    """Field values at (n,3) points."""
    return Field._run(fn, np.asarray(pts, F), chunk)


def gradient(fn, pts, h=.002):
    pts = np.asarray(pts, F); out = np.zeros_like(pts)
    for i in range(3):
        e = np.zeros(3, F); e[i] = h
        out[:, i] = attr(fn, pts + e) - attr(fn, pts - e)
    return out / np.maximum(np.linalg.norm(out, axis=1, keepdims=True), 1e-9)


# ---------------------------------------------------------------- Blender glue
# Fields are y-up; Blender is z-up. (x, y, z) -> (x, -z, y) keeps the hand and matches the glTF exporter.
def to_blender(v): return np.column_stack([v[:, 0], -v[:, 2], v[:, 1]])
def from_blender(v): return np.column_stack([v[:, 0], v[:, 2], -v[:, 1]])


def make_object(name, verts, faces, smooth=True):
    import bpy
    me = bpy.data.meshes.new(name)
    v = to_blender(np.asarray(verts, float)).astype(F)
    faces = np.asarray(faces, np.int32); k = faces.shape[1]
    me.vertices.add(len(v)); me.vertices.foreach_set('co', v.ravel())
    me.loops.add(faces.size); me.loops.foreach_set('vertex_index', faces.ravel())
    me.polygons.add(len(faces))
    me.polygons.foreach_set('loop_start', np.arange(0, faces.size, k, dtype=np.int32))
    me.polygons.foreach_set('loop_total', np.full(len(faces), k, np.int32))
    if smooth: me.polygons.foreach_set('use_smooth', np.ones(len(faces), bool))
    me.update(calc_edges=True)
    ob = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(ob)
    return ob


def verts_of(ob, evaluated=False):
    import bpy
    me = ob.evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh() if evaluated else ob.data
    v = np.empty(len(me.vertices) * 3, F); me.vertices.foreach_get('co', v)
    return from_blender(v.reshape(-1, 3))


def set_verts(ob, v):
    ob.data.vertices.foreach_set('co', to_blender(np.asarray(v, float)).astype(F).ravel()); ob.data.update()


def activate(ob, *others):
    import bpy
    bpy.ops.object.select_all(action='DESELECT')
    for o in others: o.select_set(True)
    ob.select_set(True); bpy.context.view_layer.objects.active = ob


def decimate(ob, tris):
    import bpy
    activate(ob)
    n = sum(len(p.vertices) - 2 for p in ob.data.polygons)
    if n > tris:
        m = ob.modifiers.new('d', 'DECIMATE'); m.ratio = tris / n; m.use_collapse_triangulate = True
        bpy.ops.object.modifier_apply(modifier=m.name)
    return ob


def shot(path, target, eye, lens=50, size=(1100, 1100), objects=None, cavity=True, matcap='ceramic_dark.exr', color=None):
    """Quick clay render through the Workbench engine."""
    import bpy
    from mathutils import Vector
    sc = bpy.context.scene
    cam = bpy.data.objects.get('_cam')
    if not cam:
        cam = bpy.data.objects.new('_cam', bpy.data.cameras.new('_cam')); sc.collection.objects.link(cam)
    e, t = Vector((eye[0], -eye[2], eye[1])), Vector((target[0], -target[2], target[1]))
    cam.location = e; cam.rotation_euler = (t - e).to_track_quat('-Z', 'Y').to_euler(); cam.data.lens = lens; cam.data.clip_start = .01
    sc.camera = cam
    sc.render.engine = 'BLENDER_WORKBENCH'
    s = sc.display.shading
    s.light = 'STUDIO'; s.color_type = color if color else 'SINGLE'; s.single_color = (.62, .50, .38)
    s.show_shadows = True; s.show_cavity = cavity; s.cavity_type = 'BOTH'; s.show_specular_highlight = True
    sc.display.light_direction = (-.35, -.45, .82)
    sc.render.resolution_x, sc.render.resolution_y = size; sc.render.resolution_percentage = 100
    sc.render.image_settings.file_format = 'JPEG'; sc.render.image_settings.quality = 90
    hidden = []
    if objects is not None:
        for o in sc.objects:
            if o.type == 'MESH': hidden.append((o, o.hide_render)); o.hide_render = o not in objects
    sc.render.filepath = path; bpy.ops.render.render(write_still=True)
    for o, h in hidden: o.hide_render = h
