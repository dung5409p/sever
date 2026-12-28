# Fields -> light meshes with chart UVs. blender -P carmesh.py -- out.npz
import sys, os, time
sys.path[:0] = [os.path.dirname(os.path.abspath(__file__)), os.path.dirname(os.path.dirname(os.path.abspath(__file__)))]
import bpy, bmesh
from layout import *
L = charts(); print('atlas height', L['height'], flush=True)


def simplify(v, q, tris, half=True):
    """Quads -> decimated triangles; half keeps x >= 0 with the seam exactly on the mirror plane."""
    ob = make_object('t', v, q); me = ob.data
    if half:
        bm = bmesh.new(); bm.from_mesh(me)
        bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], dist=1e-5, plane_co=(0, 0, 0), plane_no=(1, 0, 0), clear_inner=True)
        bm.to_mesh(me); bm.free()
    decimate(ob, tris); bm = bmesh.new(); bm.from_mesh(me); bmesh.ops.triangulate(bm, faces=bm.faces[:]); bmesh.ops.remove_doubles(bm, verts=bm.verts[:], dist=2e-4)
    bmesh.ops.delete(bm, geom=[f for f in bm.faces if f.calc_area() < 1e-9], context='FACES'); bm.to_mesh(me); bm.free()
    P = verts_of(ob).astype(float); T = np.empty(len(me.polygons) * 3, np.int32); me.polygons.foreach_get('vertices', T); T = T.reshape(-1, 3); bpy.data.objects.remove(ob)
    return P, T


def fnormal(P, T):
    n = np.cross(P[T[:, 1]] - P[T[:, 0]], P[T[:, 2]] - P[T[:, 0]]); return n / np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-12)


class Out:
    def __init__(s): s.p, s.n, s.uv, s.i, s.k = [], [], [], [], 0
    def add(s, p, n, uv, i, flip=False):
        i = np.asarray(i).reshape(-1, 3); s.p.append(p); s.n.append(n / np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-9)); s.uv.append(uv); s.i.append((i[:, ::-1] if flip else i) + s.k); s.k += len(p)
    def mirrored(s, p, n, uv, i):
        m = np.array([-1, 1, 1.]); s.add(p, n, uv, i); s.add(p * m, n * m, uv, i, True)
    def done(s): return dict(p=np.concatenate(s.p), n=np.concatenate(s.n), uv=np.concatenate(s.uv), i=np.concatenate(s.i))


def swatch(b, name, n): x, y, w, h, *_ = b['sw_' + name]; return np.tile([(x + w / 2) / A, 1 - (y + h / 2) / A], (n, 1))


def split(P, T, group, normal_of, uv_of_):
    """Give every (vertex, group) pair its own normal and uv."""
    key = T.ravel().astype(np.int64) * 16 + np.repeat(group, 3); u, inv = np.unique(key, return_inverse=True); v, g = u // 16, u % 16
    p = P[v]; return p, normal_of(p, g), uv_of_(p, g), inv.reshape(-1, 3)


def body(c, b, tris, vox, out):
    t0 = time.time(); fld = lambda p: smax(c.shell(p), -c.recess(p), .006) if c.pockets else c.shell(p)
    v, q = Field(c.body, (-1.05, .1, -2.5), (1.05, 1.85, 2.4), vox).mesh(); P, T = simplify(v, q, tris)
    seam = np.abs(P[:, 0]) < 2e-3; P[seam, 0] = 0
    def dist(f, X): return attr(f, X).astype(float)
    for _ in range(4):
        d, g = dist(fld, P), gradient(fld, P, .002).astype(float); a = dist(c.arch, P); onarch = np.abs(a) < vox * 1.2; deep = d < -vox * 1.2   # inside: belongs to the wheel well only
        step_ = np.where(deep, 0, np.clip(d, -.01, .01))[:, None] * g; P = P - step_
        ga = gradient(c.arch, P, .002).astype(float); P = P - (np.where(onarch, np.clip(a, -.01, .01), 0)[:, None] * ga); P[seam, 0] = 0
    keep = np.linalg.norm(np.cross(P[T[:, 1]] - P[T[:, 0]], P[T[:, 2]] - P[T[:, 0]]), axis=1) > 1e-8; T = T[keep]
    C = P[T].mean(1); N = fnormal(P, T); gC = gradient(fld, C, .003).astype(float); agree = (N * gC).sum(1); well = (dist(fld, C) < -.006) | ((np.abs(dist(c.arch, C)) < .012) & (agree < .5))
    under = ~well & (N[:, 1] < -.80) & (C[:, 1] < c.B(C[:, 2]) + .03)
    nx, ny, nz = gC.T; W = np.stack([nx * 1.10, ny * 1.0, nz * 1.05, -nz * 1.05], 1); tail = (C[:, 2] < -1.4) & (C[:, 1] < (.86 if c.name == 'sedan' else 1.05)); W[tail, 1] = -1; nose = (C[:, 2] > 1.5) & (C[:, 1] < .62); W[nose, 1] = -1
    # smooth the chart choice over neighbours so the seams stay simple
    e = np.sort(np.concatenate([T[:, [0, 1]], T[:, [1, 2]], T[:, [2, 0]]]), 1); f = np.tile(np.arange(len(T)), 3); o = np.lexsort((e[:, 1], e[:, 0])); e, f = e[o], f[o]; s = np.nonzero((e[1:] == e[:-1]).all(1))[0]; fa, fb = f[s], f[s + 1]
    w0 = W.copy()
    for _ in range(6): acc = w0 * 1.; np.add.at(acc, fa, W[fb] * .55); np.add.at(acc, fb, W[fa] * .55); W = acc / 2.65
    g = W.argmax(1); g[under] = 4; g[well] = 5; names = ('side', 'top', 'front', 'rear')
    def nrm(p, k):
        n = gradient(fld, p, .003).astype(float); n[p[:, 0] == 0, 0] = 0; w = k == 5; n[w] = -gradient(c.arch, p[w], .003); n[k == 4] = (0, -1, 0); return n
    def uvs(p, k):
        r = np.zeros((len(p), 2)); co = dict(side=(p[:, 2], p[:, 1]), top=(p[:, 2], p[:, 0]), front=(p[:, 0], p[:, 1]), rear=(p[:, 0], p[:, 1]))
        for j, m in enumerate(names): s = k == j; r[s] = uv_of(b[m], co[m][0][s], co[m][1][s])
        s = k >= 4; r[s] = swatch(b, 'under', s.sum()); return r
    p, n, uv, i = split(P, T, g, nrm, uvs); out.mirrored(p, n, uv, i)
    print(c.name, 'body', len(i) * 2, 'tris', {m: int((g == j).sum()) for j, m in enumerate(names + ('under', 'well'))}, round(time.time() - t0, 1), 's', flush=True)


def solid(fn, lo, hi, vox, tris, out, uv, at=(0, 0, 0), mirror_=True, half=False, h=.0015):
    """A small part from its own field; uv(p, n, face centroid normals) -> swatch per face."""
    v, q = Field(fn, lo, hi, vox).mesh(); P, T = simplify(v, q, tris, half); P = P - (np.clip(attr(fn, P), -.004, .004)[:, None] * gradient(fn, P, h)).astype(float)
    g = uv[1](P[T].mean(1), fnormal(P, T)); p, n, t, i = split(P, T, g, lambda p, k: gradient(fn, p, h).astype(float), lambda p, k: np.array([swatch(uv[0], SWATCH[j], 1)[0] for j in k]))
    (out.mirrored if mirror_ else out.add)(p + np.asarray(at), n, t, i)


def wheel(c, b, tris, segs, out, far=False):
    Rr = RIM[c.name][0]; W = []; s = b['wheel_s']; plan = lambda p: uv_of(b['wheel'], p[:, 2], p[:, 1], s)
    if not far:
        fn = rim_field(c.name, c.r); v, q = Field(fn, (-.075, -Rr - .02, -Rr - .02), (.02, Rr + .02, Rr + .02), .0028).mesh(); P, T = simplify(v, q, tris * 2, False); keep = fnormal(P, T)[:, 0] > -.15; T = T[keep]
        u = np.unique(T); re = np.zeros(len(P), int); re[u] = np.arange(len(u)); P, T = P[u], re[T]; P = P - np.clip(attr(fn, P), -.003, .003)[:, None] * gradient(fn, P, .0012)
        N = gradient(fn, P, .002).astype(float); W.append((P.astype(float), N, plan(P), T))
    a = np.linspace(0, 2 * np.pi, segs + 1); prof = np.array(tyre_profile(c)); prof = prof[[0, 2, 4, 5, 6, 8]] if far else prof; tan = np.gradient(prof, axis=0); pn = np.column_stack([tan[:, 1], -tan[:, 0]]) * -1; m = len(prof)
    pn = pn / np.linalg.norm(pn, axis=1, keepdims=True); cx, cr = prof[:, 0].mean(), prof[:, 1].mean(); pn *= np.sign((pn * (prof - [cx, cr])).sum(1))[:, None]
    def ring(j0, j1, uvf):
        P, N, U, T = [], [], [], []
        for k in range(segs):
            for j in range(j0, j1):
                base = len(P)
                for kk, jj in ((k, j), (k + 1, j), (k + 1, j + 1), (k, j + 1)):
                    r, x = prof[jj, 1], prof[jj, 0]; P.append((x, r * np.cos(a[kk]), r * np.sin(a[kk]))); N.append((pn[jj, 0], pn[jj, 1] * np.cos(a[kk]), pn[jj, 1] * np.sin(a[kk]))); U.append(uvf(P[-1], kk - k, jj))
                T += [(base, base + 1, base + 2), (base, base + 2, base + 3)]
        P, N, U, T = np.array(P), np.array(N), np.array(U), np.array(T); f = fnormal(P, T); bad = (f * N[T].mean(1)).sum(1) < 0; T[bad] = T[bad][:, ::-1]
        key = np.round(np.concatenate([P, U], 1) * 1e5).astype(np.int64); _, fi, inv = np.unique(key, axis=0, return_index=True, return_inverse=True); return P[fi], N[fi], U[fi], inv.ravel()[T]
    tr = b['tread']; side_n = 3 if far else 5
    W.append(ring(0, side_n - 1, lambda p, e, j: plan(np.array([p]))[0]))
    W.append(ring(side_n - 1, side_n + 1 if not far else side_n, lambda p, e, j: ((tr[0] + 2 + e * 60) / A, 1 - (tr[1] + 2 + 60 * ((-p[0]) / c.tw)) / A)))
    W.append(ring(side_n + 1 if not far else side_n, m - 1, lambda p, e, j: swatch(b, 'rubber', 1)[0]))
    # disc behind the spokes and the closing back
    ns = segs if not far else segs
    for x, R0, name, sgn in ((-.070 if not far else -.012, Rr - (.002 if not far else -.002), None, 1), (-c.tw + .012, Rr + .004, 'rubber', -1)):
        P = np.vstack([[x, 0, 0], np.column_stack([np.full(ns, x), R0 * np.cos(a[:-1]), R0 * np.sin(a[:-1])])]); T = np.array([(0, 1 + (k + 1) % ns, 1 + k) for k in range(ns)])
        if fnormal(P, T)[0, 0] * sgn < 0: T = T[:, ::-1]
        W.append((P, np.tile([sgn, 0, 0.], (len(P), 1)), plan(P) if name is None else swatch(b, name, len(P)), T))
    for zc in (c.zf, c.zr):
        for P, N, U, T in W: out.mirrored(P + np.array([c.hw - .022, c.r, zc]), N, U, T)
    print('  wheel', sum(len(w[3]) for w in W), 'tris each', flush=True)


def quad(out, uvrect, centre, w, h, normal, up=(0, 1, 0), t=.006, b=None):
    n = np.asarray(normal, float); n /= np.linalg.norm(n); r = np.cross(up, n); r /= np.linalg.norm(r); u = np.cross(n, r); c = np.asarray(centre, float); x, y, W, H, *_ = uvrect
    co = [(-1, -1), (1, -1), (1, 1), (-1, 1)]; P = np.array([c + n * t + r * a * w / 2 + u * e * h / 2 for a, e in co]); U = np.array([((x + (a + 1) / 2 * W) / A, 1 - (y + (1 - e) / 2 * H) / A) for a, e in co]); out.add(P, np.tile(n, (4, 1)), U, [(0, 1, 2), (0, 2, 3)])
    for a, e in ((co[0], co[1]), (co[1], co[2]), (co[2], co[3]), (co[3], co[0])):
        A0, B0 = (c + r * a[0] * w / 2 + u * a[1] * h / 2), (c + r * e[0] * w / 2 + u * e[1] * h / 2); m = r * (a[0] + e[0]) / 2 + u * (a[1] + e[1]) / 2; out.add(np.array([A0, B0, B0 + n * t, A0 + n * t]), np.tile(m, (4, 1)), swatch(b, 'silver', 4), [(0, 1, 2), (0, 2, 3)])


def rod(out, b, a, c, r, name, n=5, mirror_=True):
    a, c = np.asarray(a, float), np.asarray(c, float); d = (c - a) / np.linalg.norm(c - a); x = np.cross(d, (0, 1, 0) if abs(d[1]) < .9 else (1, 0, 0)); x /= np.linalg.norm(x); y = np.cross(d, x); t = np.arange(n) * 2 * np.pi / n
    N = np.cos(t)[:, None] * x + np.sin(t)[:, None] * y; P = np.concatenate([a + N * r, c + N * r]); I = []
    for k in range(n): j = (k + 1) % n; I += [(k, j, n + j), (k, n + j, n + k)]
    I = np.array(I); f = fnormal(P, I); I = I[:, ::-1] if (f[0] * N[0]).sum() < 0 else I; (out.mirrored if mirror_ else out.add)(P, np.concatenate([N, N]), swatch(b, name, 2 * n), I)


def parts(c, b, D, out, far=False):
    one = lambda name: (b, lambda C, N: np.full(len(C), SWATCH.index(name))); f1 = lambda fn, *a: float(np.asarray(fn(*[np.array([v], F) for v in a]))[0]); u2 = lambda x: (x / c.hw)
    zA = D['dlo'][0][0] - .055; yb = D['dlo'][0][1] + .075; xb = f1(c.HG, yb) * f1(c.HP, zA)
    mc = (xb + .165, yb + .012, zA - .02)
    def mirror_f(p):
        x, y, z = loc(p, mc); d = box((x, y - x * F(.10), z + x * F(.12)), (0, 0, 0), (.108, .066, .062), .052); d = smax(d, -(z + F(.050)) + 0 * z, .008); return smin(d, capsule(p, (xb - .03, yb - .055, zA + .01), (xb + .085, yb - .028, zA - .01), .022, .018), .02)
    pick = lambda C, N: np.where((N[:, 2] < -.86) & (C[:, 2] < mc[2] - .04), SWATCH.index('mirror'), np.where((C[:, 1] < mc[1] - .038) | (C[:, 0] < xb + .05), SWATCH.index('black'), SWATCH.index('paint')))
    solid(mirror_f, (xb - .05, yb - .12, zA - .12), (xb + .30, yb + .12, zA + .09), .005, 90 if far else 260, out, (b, pick))
    if not far:
        for hz, hy in D['handles']:
            hx = f1(lambda y, z: c.side_x(y, z), hy, hz); bend = lambda p, hz=hz, hy=hy, hx=hx: box((p[0] + F(1.6) * (p[2] - F(hz)) ** 2 - F(.0), p[1], p[2]), (hx + .013, hy, hz), (.008, .0115, .088), .007)
            solid(bend, (hx - .03, hy - .03, hz - .11), (hx + .04, hy + .03, hz + .11), .0035, 84, out, one('chrome' if c.name != 'hatch' else 'paint'))
        yw = c.ycowl + .028
        for x0, x1, dy in ((-.60, -.02, .0), (.06, .56, .0)):
            pts = [np.array([x * c.hw / .865, yw + dy + .02 * i, f1(c.WS, yw + dy + .02 * i) - c.wc * (x * c.hw / .865 / c.hw) ** 2 + .018]) for i, x in enumerate(np.linspace(x0, x1, 4))]
            for a_, c_ in zip(pts[:-1], pts[1:]): rod(out, b, a_, c_, .0065, 'black', 4, False)
        zr = float(c.ZR(np.array([.26]))[0]); rod(out, b, (.52 * c.hw / .865, .255 if c.name != 'suv' else .33, zr + .10), (.52 * c.hw / .865, .245 if c.name != 'suv' else .32, zr - .012), .027, 'chrome', 10)
        zf_ = -1.02 if c.name == 'sedan' else c.spoil[0] + .34; ya = f1(c.R, zf_)
        solid(lambda p: smax(ell(p, (0, ya - .004, zf_ - .015 + 0), (.013, .046, .082)), F(ya - .012) - p[1], .004), (-.04, ya - .03, zf_ - .14), (.04, ya + .08, zf_ + .11), .004, 70, out, one('paint'), mirror_=False)
    if c.name == 'suv':
        for z0, z1 in ((.02, -1.62),):
            zs = np.linspace(z0, z1, 7); pts = [np.array([f1(c.HG, 1.60) * f1(c.HP, z) - .012, f1(c.R, z) - .052 + .050 * (1 - abs(2 * i / 6 - 1) ** 6), z]) for i, z in enumerate(zs)]
            for a_, c_ in zip(pts[:-1], pts[1:]): rod(out, b, a_, c_, .015, 'silver', 6 if not far else 4)
    y = D['plate_f']; z = f1(c.ZF, y); quad(out, b['plate_f'], (0, y, z + .004), .47, .11, (0, -(f1(c.ZF, y + .05) - f1(c.ZF, y - .05)) / .1, 1), b=b)
    y = D['plate_r'][1]; z = f1(c.ZR, y); quad(out, b['plate_r'], (0, y, z - .003 - (0 if c.pockets and len(c.pockets) < 3 else -.012)), .33, .165 if c.name != 'sedan' else .14, (0, (f1(c.ZR, y + .05) - f1(c.ZR, y - .05)) / .1, -1), b=b)


if __name__ == '__main__':
    from paint import DESIGN
    dst = sys.argv[sys.argv.index('--') + 1]; res = {}
    for n in ORDER:
        c = Car(**SPECS[n]); b = L[n]; D = DESIGN[n]
        near = Out(); body(c, b, 4700, .0072, near); wheel(c, b, 430, 26, near); parts(c, b, D, near); far = Out(); body(c, b, 1150, .010, far); wheel(c, b, 0, 14, far, True); parts(c, b, D, far, True)
        for tag, o in (('', near), ('_far', far)):
            r = o.done(); print(n + tag, len(r['i']), 'tris', len(r['p']), 'verts', flush=True)
            for k, v in r.items(): res[f'{n}{tag}/{k}'] = v
    np.savez(dst, **res)
