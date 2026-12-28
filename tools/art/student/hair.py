# System Python: the six hair styles -> student_hair.glb. Args: [names]
import sys, os; sys.path[:0] = [os.path.dirname(os.path.abspath(__file__)), os.path.dirname(os.path.dirname(os.path.abspath(__file__)))]
from hairkit import *
def curve_line(xs, ys): return lambda p: float(np.interp(abs(p), xs, ys))
LINE_M = curve_line([0, 28, 48, 62, 76, 92, 112, 140, 180], [44, 44, 38, 24, 4, 6, -14, -31, -37])
LINE_F = curve_line([0, 30, 50, 66, 80, 95, 115, 140, 180], [45, 44, 35, 20, 4, 2, -16, -31, -37])
W0 = (180, 70)                                             # the whorl
def u(h, a): return h.rng.uniform(-a, a)

def short_m(h):
    h.cap(LINE_M)
    for p in np.linspace(76, 284, 17):                     # under layer: sides and nape
        q = abs(p - 180); e = float(np.interp(q, [0, 40, 70, 88, 104], [-35, -31, -14, 1, -2])); h.lock(h.arc((p + u(h, 3), 34), (p + u(h, 4), e + u(h, 2)), (.010, .015, .005), n=5), .034, .009, n=6, root=.8, tip=.16, peak=.45)
    for p in np.linspace(70, 290, 17):                     # over layer from the whorl down
        q = abs(p - 180); e = float(np.interp(q, [0, 45, 75, 110], [-12, -8, 12, 14])) + u(h, 6); h.lock(h.arc((180 + (p - 180) * .35, 74), (p + u(h, 5), e), (.012, .027, .025, .010), bend=u(h, 5)), .035, .011, n=10, root=.4, tip=.04, peak=.55)
    for p in np.linspace(100, 260, 9): h.lock(h.arc((180 + (p - 180) * .3, 78), (p + u(h, 8), 24 + u(h, 6)), (.014, .036, .032, .017), bend=u(h, 8)), .030, .010, n=8, root=.35, tip=.03, peak=.55)
    for s in (-1, 1):
        for d, e, w in ((80, 0, .022), (71, 6, .024), (63, 14, .026)): h.lock(h.arc((s * (d + 14), 48), (s * d, e), (.012, .020, .004), n=5), w, .009, n=6, root=.7, tip=.06, peak=.4)
    # the top runs forward from the whorl and falls to one side
    for p0, p1, e1, b, w in ((62, 67, 19, 6, .032), (50, 50, 22, 5, .034), (37, 41, 24, 2, .030), (24, 20, 19.5, -4, .037), (9, 8, 23, -7, .032), (-6, -10, 17, -10, .038), (-22, -20, 20.5, -10, .031), (-38, -39, 15, -11, .037), (-54, -50, 16, -9, .031), (-68, -66, 11, -5, .034)):
        h.lock(h.arc((p0 * 1.2, 82), (p1 + u(h, 2), e1 + u(h, 1.5)), (.018, .034, .038, .012), bend=b), w, .012, n=12, root=.5, tip=.02, peak=.50)
    for p1, e1, b, w in ((30, 20, -6, .012), (-2, 16, -12, .013), (-30, 14, -13, .012), (-58, 11, -9, .012)): h.lock(h.arc((p1 + 14, 80), (p1, e1), (.018, .038, .042, .012), bend=b), w, .007, n=11, root=.5, tip=.02, peak=.4)
    for p1, e1, b, w in ((44, 36, 8, .028), (16, 34, -8, .030), (-14, 35, -12, .031), (-44, 33, -12, .030), (-70, 32, -8, .028)): h.lock(h.arc((180, 80), (p1, e1), (.016, .044, .052, .026), bend=b), w, .011, n=11, root=.4, tip=.02, peak=.55)

def long_m(h):
    h.cap(LINE_M)
    for p in np.linspace(66, 294, 21):                     # down over the ears to the nape
        q = abs(p - 180); e = float(np.interp(q, [0, 40, 70, 114], [-46, -44, -36, -20])) + u(h, 3); h.lock(h.arc((180 + (p - 180) * .8, 45), (p + u(h, 3), e), (.012, .022, .020, .016)), .038, .011, n=9, root=.65, tip=.08, peak=.45, sway=(0, .35))
    for p in np.linspace(62, 298, 19):
        q = abs(p - 180); e = float(np.interp(q, [0, 50, 80, 118], [-32, -28, -18, -8])) + u(h, 6); h.lock(h.arc((180 + (p - 180) * .35, 75), (p + u(h, 5), e), (.012, .031, .032, .020), bend=u(h, 5)), .036, .012, n=11, root=.4, tip=.03, peak=.58, sway=(0, .25))
    for p in np.linspace(88, 272, 9): h.lock(h.arc((180 + (p - 180) * .3, 79), (p + u(h, 8), 6 + u(h, 8)), (.014, .038, .038, .024), bend=u(h, 8)), .030, .010, n=9, root=.35, tip=.03, peak=.55)
    # curtain fringe: parted a little off centre, bowing out and falling to the cheekbones
    for s, k in ((1, 1.), (-1, 1.08)):
        for p1, e1, b, w in ((72, -8, 4, .034), (63, -2, 7, .033), (54, 6, 9, .032), (45, 13, 11, .031), (35, 19, 11, .030), (24, 25, 9, .027)):
            h.lock(h.arc((10 * s + 5, 77), (p1 * k * s, e1 + u(h, 2)), (.016, .034, .038, .015), bend=-b * s), w, .0115, n=12, root=.5, tip=.02, peak=.52)
        for p1, e1, b, w in ((66, 10, 8, .027), (48, 20, 12, .025), (32, 29, 11, .022)): h.lock(h.arc((12 * s + 5, 80), (p1 * k * s, e1 + u(h, 2)), (.018, .042, .046, .022), bend=-b * s), w, .010, n=11, root=.45, tip=.02, peak=.5)
        for p1, e1, w in ((58, 0, .012), (38, 15, .011)): h.lock(h.arc((12 * s + 5, 78), (p1 * k * s, e1), (.018, .044, .044, .012), bend=-12 * s), w, .007, n=11, root=.5, tip=.02, peak=.4)

def pony_m(h):
    h.cap(LINE_M); tie = (180, 22)
    for p in np.linspace(78, 282, 17):                     # short sides and nape
        q = abs(p - 180); e = float(np.interp(q, [0, 40, 70, 88, 104], [-34, -30, -13, 1, -1])); h.lock(h.arc((p + u(h, 3), 30), (p + u(h, 4), e + u(h, 2)), (.007, .010, .004), n=5), .034, .008, n=6, root=.8, tip=.16, peak=.45)
    for s in (-1, 1):
        for d, e, w in ((78, 1, .022), (68, 9, .024)): h.lock(h.arc((s * (d + 8), 42), (s * d, e), (.009, .013, .004), n=5), w, .008, n=6, root=.7, tip=.06, peak=.4)
    for p, e in zip(np.linspace(-84, 84, 17), [18, 24, 31, 37, 41, 43, 44, 45, 45, 45, 44, 43, 41, 37, 31, 24, 18]):      # top combed back into the tie
        h.lock(h.arc((p, e), (180 + p * .06, 24 + abs(p) * -.03), (.008, .034, .034, .014), bend=p * .06), .034, .011, n=11, root=.75, tip=.25, peak=.30, power=1.6)
    for p in (-30, 0, 30): h.lock(h.arc((p, 52), (180 + p * .05, 25), (.026, .044, .042, .016), bend=p * .05), .028, .010, n=10, root=.2, tip=.25, peak=.45, power=1.6)
    for p0, p1, e1, b in ((22, 34, 20, -8), (-26, -40, 22, 8)): h.lock(h.arc((p0, 50), (p1, e1), (.018, .036, .010), bend=b), .013, .006, n=8, root=.5, tip=.02, peak=.35)
    knot(h, h.on(180, 23, .020)[0], (0, .35, -1), .034)
    c = h.on(180, 23, .020)[0]
    for i, a in enumerate(np.linspace(0, 360, 9, endpoint=False)):
        d = np.array([math.cos(rad(a)), math.sin(rad(a))]); L = 1 + u(h, .15); pts = [c + (d[0] * .012, d[1] * .012, -.004), c + (d[0] * .030, .030 + d[1] * .022, -.040 * L), c + (d[0] * .036, .012 + d[1] * .020, -.078 * L), c + (d[0] * .030, -.036 + d[1] * .014, -.098 * L), c + (d[0] * .020, -.086 * L, -.092)]
        h.lock(pts, .026, .010, n=8, root=.6, tip=.04, peak=.4, clear=None, sway=(.4, 1.), out=(d[0], d[1] * .8 + .2, -.35))
def knot(h, c, axis, r, thick=.012):
    """Hair tie: a fat scrunchie ring, kind 1 takes the ribbon colour."""
    R = frame(axis); n, m = 18, 7; a = np.linspace(0, 2 * np.pi, n, endpoint=False); b = np.linspace(0, 2 * np.pi, m, endpoint=False); A, B_ = np.meshgrid(a, b, indexing='ij'); w = thick * (1 + .16 * np.sin(A * 9)); x = (r + w * np.cos(B_)) * np.cos(A); y = (r + w * np.cos(B_)) * np.sin(A); z = w * 1.25 * np.sin(B_)
    V = np.stack([x, y, z], -1).reshape(-1, 3) @ R.T + c; N = np.stack([np.cos(B_) * np.cos(A), np.cos(B_) * np.sin(A), np.sin(B_)], -1).reshape(-1, 3) @ R.T; i = np.arange(n * m).reshape(n, m); q = np.stack([i, np.roll(i, -1, 0), np.roll(np.roll(i, -1, 0), -1, 1), np.roll(i, -1, 1)], -1).reshape(-1, 4); T = np.concatenate([q[:, [0, 1, 2]], q[:, [0, 2, 3]]])
    fl = np.stack([np.cos(A + 1.57), np.sin(A + 1.57), 0 * A], -1).reshape(-1, 3) @ R.T; h.locks.append(dict(v=V, n=N, t=T, uv=np.stack([A.ravel() * 2, B_.ravel() * .02], 1), flow=fl, s=np.full(n * m, .5), sway=np.full(n * m, .3), id=np.full(n * m, .5), kind=1.))

def bangs(h, spread=62, e0=16.5, drop=8., n=10, lifts=(.016, .036, .037, .010), wisps=5):
    """Fringe in uneven clusters: tips lean together in twos and threes, a few thin strands cross them."""
    ph = np.linspace(spread, -spread, n); g = np.array([(-1) ** i * 2.4 for i in range(n)])
    for i, p1 in enumerate(ph):
        e = e0 - drop * (abs(p1) / spread) ** 2.2 + u(h, 2.2); w = .0335 + u(h, .005) - .004 * (abs(p1) > 50)
        h.lock(h.arc((p1 * .86, 73), (p1 + g[i] + u(h, 1.5), e), lifts, bend=p1 * .06 + u(h, 2)), w, .0115, n=11, root=.6, tip=.03, peak=.52, power=1.5)
    for p1 in np.linspace(spread * .82, -spread * .82, wisps) + h.rng.uniform(-6, 6, wisps):
        h.lock(h.arc((p1 * .7, 77), (p1 + u(h, 6), e0 + 2 + u(h, 3)), (.018, .042, .044, .016), bend=p1 * .10 + u(h, 5)), .015 + u(h, .004), .008, n=11, root=.5, tip=.02, peak=.45)
    for p1 in np.linspace(spread * .66, -spread * .66, 4): h.lock(h.arc((p1 * .7, 79), (p1, 33 + u(h, 4)), (.018, .042, .045, .024), bend=p1 * .08), .030, .010, n=10, root=.45, tip=.02, peak=.55)

def crown(h, reach=40, top=.0455, drop=.021, k=15):
    """A softly ridged dome over the dip at the top. Its rim sinks between the locks, so they seem to grow out of it."""
    n, m = 9, 61; r = np.linspace(0, 1, n); a = np.linspace(-180, 180, m); R_, A = np.meshgrid(r, a, indexing='ij'); ph = h.rng.uniform(0, 6.28, 3)
    ridge = np.cos(np.radians(A) * k + ph[0] + .8 * np.sin(np.radians(A) * 2 + ph[1])); G = h.on(A.ravel(), (90 - reach * R_).ravel(), (top - drop * R_ ** 2 + .0026 * ridge * np.clip(R_ * 1.6, 0, 1)).ravel()).reshape(n, m, 3)
    da = np.roll(G[:, :-1], -1, 1) - np.roll(G[:, :-1], 1, 1); da = np.concatenate([da, da[:, :1]], 1); dr = np.gradient(G, axis=0); N = np.cross(dr, da); g = gradient(h.fn, G.reshape(-1, 3), .006).reshape(n, m, 3); N *= np.sign((N * g).sum(2, keepdims=True) + 1e-12); N /= np.maximum(np.linalg.norm(N, axis=2, keepdims=True), 1e-9); N[0] = g[0]; N = N * .75 + g * .25; N /= np.linalg.norm(N, axis=2, keepdims=True)
    P, N = G.reshape(-1, 3), N.reshape(-1, 3); w = h.on(180, 77, top)[0]; d = P - w; t = d - N * (d * N).sum(1, keepdims=True); t /= np.maximum(np.linalg.norm(t, axis=1, keepdims=True), 1e-6); q = grid_faces(n, m); T = np.concatenate([q[:, [0, 1, 2]], q[:, [0, 2, 3]]]); f = np.cross(P[T[:, 1]] - P[T[:, 0]], P[T[:, 2]] - P[T[:, 0]]); ok = np.linalg.norm(f, axis=1) > 1e-10; T, f = T[ok], f[ok]
    if (f * N[T[:, 0]]).sum() < 0: T = T[:, ::-1]
    L = np.linalg.norm(d, axis=1); h.locks.append(dict(v=P, n=N, t=T, uv=np.stack([(A.ravel() + 180) / 360 * 15.9, L / .5], 1), flow=t, s=np.clip(L / .3, 0, 1), sway=np.zeros(len(P)), id=np.full(len(P), .5), dark=1.))
def short_f(h):
    h.cap(LINE_F)
    for p in np.linspace(66, 294, 21):                     # bob: even length, tips turned in
        q = abs(p - 180); d = h.arc((180 + (p - 180) * .8, 46), (p + u(h, 2), float(np.interp(q, [0, 60, 114], [-34, -30, -24]))), (.012, .030, .034), n=5); e = d[-1]; k = np.array([e[0], 0, e[2]]); k /= np.linalg.norm(k); y = .040 + .012 * math.cos(rad(q)) + u(h, .006)
        h.lock(np.vstack([d, [k[0] * .218, .085, k[2] * .200 - .012], [k[0] * .186, y, k[2] * .168 - .012]]), .040, .013, n=11, root=.6, tip=.40, peak=.55, power=2.6, clear=None if False else .010, sway=(0, .45))
    for p in np.linspace(60, 300, 19):
        q = abs(p - 180); d = h.arc((180 + (p - 180) * .32, 76), (p + u(h, 2.4), float(np.interp(q, [0, 60, 120], [-24, -20, -14])) + u(h, 5)), (.012, .038, .046, .042), bend=u(h, 3), n=6); e = d[-1]; k = np.array([e[0], 0, e[2]]); k /= np.linalg.norm(k); h.lock(np.vstack([d, [k[0] * .216, .072 + u(h, .012), k[2] * .20 - .010]]), .040, .012, n=13, root=.45, tip=.10, peak=.60, power=2., sway=(0, .4))
    crown(h)
    for s in (-1, 1):                                      # locks that frame the face
        d = h.arc((s * 60, 44), (s * 64, 0), (.014, .026, .022), n=5); h.lock(np.vstack([d, [s * .196, .120, .070], [s * .172, .052, .082]]), .027, .011, n=11, root=.6, tip=.12, peak=.5, power=2., sway=(0, .4))
    bangs(h)

def long_back(h, y1=-.265, dense=1.):
    """Straight hair down to the middle of the back."""
    for i, p in enumerate(np.linspace(94, 266, 17)):
        q = (p - 180) / 86; d = h.arc((180 + (p - 180) * .8, 44), (p + u(h, 2), -12 - 8 * (1 - abs(q))), (.012, .028, .030), n=5); x = math.sin(rad(p)) ; X = q * -1; X = d[-1][0]
        z1 = -.176 + .050 * abs(q) ** 2; y = y1 + .030 * abs(q) + u(h, .018); h.lock(np.vstack([d, [X * .96, .055, d[-1][2] * .97], [X * .86, -.075, z1 - .010], [X * .80, -.185, z1], [X * .72, y, z1 + .012]]), .036, .013, n=15, root=.55, tip=.16, peak=.62, power=2.4, clear=None, sway=(-.35, 1.), up=((0, 0, -1), np.interp(np.linspace(0, 1, 15), [.35, .6], [0, .55])[:, None]))
    for i, p in enumerate(np.linspace(102, 258, 13)):
        q = (p - 180) / 78; d = h.arc((180 + (p - 180) * .32, 76), (p + u(h, 4), -4), (.012, .040, .046, .044), bend=u(h, 4), n=6); X = d[-1][0]; z1 = -.192 + .052 * abs(q) ** 2; y = y1 + .055 + .03 * abs(q) + u(h, .035)
        h.lock(np.vstack([d, [X * .97, .070, d[-1][2] * .985], [X * .86, -.070, z1 - .010], [X * .78, y, z1 + .004]]), .034, .012, n=17, root=.35, tip=.05, peak=.6, power=1.9, clear=None, sway=(-.35, 1.), up=((0, 0, -1), np.interp(np.linspace(0, 1, 17), [.45, .7], [0, .55])[:, None]))
def long_f(h):
    h.cap(LINE_F); long_back(h); crown(h)
    for s in (-1, 1):
        for d0, d1, x, z, y, w in ((74, 82, .214, .012, .020, .034), (62, 70, .200, .062, -.060, .031), (56, 60, .176, .102, -.140, .027)):   # over the ears, then in front of the shoulders
            d = h.arc((s * d0, 46), (s * d1, 0), (.014, .030, .030), n=5); h.lock(np.vstack([d, [s * x, .105, z], [s * x * .93, .105 + (y - .105) * .6, z + .012], [s * x * .84, y, z + .018]]), w, .012, n=14, root=.55, tip=.06, peak=.5, power=1.9, clear=None, sway=(-.2, .8))
    for p in np.linspace(66, 100, 3):
        for s in (-1, 1): h.lock(h.arc((s * (180 - (180 - p) * .32), 76), (s * p, 2 + u(h, 4)), (.012, .040, .044, .030), bend=u(h, 4)), .036, .012, n=11, root=.35, tip=.06, peak=.6)
    bangs(h)

def pony_f(h):
    h.cap(LINE_F); tie = h.on(180, 38, .030)[0]
    ends = [(p, LINE_F(p if p <= 180 else p - 360) + 1) for p in np.linspace(62, 298, 23)]
    for p, e in ends:                                      # combed up into the tie
        q = abs(p - 180); h.lock(h.arc((p, e), (180 + (p - 180) * .06, 34 + 6 * (q / 118)), (.004, .020, .026, .018), bend=0), .036, .010, n=10, root=.8, tip=.30, peak=.30, power=1.8)
    for p in np.linspace(-66, 66, 11): h.lock(h.arc((p, 46 - abs(p) * .28), (180 + p * .08, 42), (.012, .034, .036, .020), bend=p * .05), .036, .011, n=11, root=.7, tip=.28, peak=.35, power=1.7)
    knot(h, tie, (0, .42, -1), .036, .014)
    for i, a in enumerate(np.linspace(0, 360, 13, endpoint=False)):
        c_, s_ = math.cos(rad(a)), math.sin(rad(a)); L = 1 + u(h, .10); o = np.array([c_, .55 * s_ + .25, .2 - .5 * s_]); y = -.150 - .035 * (1 - abs(c_)) + u(h, .022)
        h.lock([tie + (c_ * .014, s_ * .012, .004), tie + (c_ * .034, .044 + s_ * .026, -.050), tie + (c_ * .054, .020 + s_ * .020, -.104 - .020 * s_), tie + (c_ * .058, -.090, -.128 - .030 * s_), (c_ * .056, .180, tie[2] - .118 - .030 * s_), (c_ * .044, .020, tie[2] - .092 - .024 * s_), (c_ * .020, y, tie[2] - .062 - .010 * s_)], .032, .013, n=16, root=.5, tip=.05, peak=.5, power=1.8, clear=None, sway=(.35, 1.), out=o / np.linalg.norm(o))
    for s in (-1, 1):                                      # loose locks by the ears
        for d0, d1, x, z, y, w in ((66, 72, .204, .050, .030, .020), (60, 64, .192, .084, -.030, .017)):
            d = h.arc((s * d0, 40), (s * d1, 0), (.012, .024, .024), n=5); h.lock(np.vstack([d, [s * x, .110, z], [s * x * .90, y, z + .016]]), w, .009, n=11, root=.6, tip=.03, peak=.4, clear=.006, sway=(0, .5))
    bangs(h)

STYLES = dict(short_m=(short_m, False, 3), long_m=(long_m, False, 4), pony_m=(pony_m, False, 5), short_f=(short_f, True, 6), long_f=(long_f, True, 7), pony_f=(pony_f, True, 8))
if __name__ == '__main__':
    from pack import write_glb
    from paths import SITE
    want = sys.argv[1].split(',') if len(sys.argv) > 1 else list(STYLES); M = []; os.makedirs('hair', exist_ok=True)
    for k, (fn, fem, seed) in STYLES.items():
        if k in want: h = Hair(fem, seed); fn(h); D = h.build(); print(k, len(h.locks), 'locks', len(D['i']), 'tris', len(D['p']), 'verts'); np.savez(f'hair/{k}.npz', **D)
        D = dict(np.load(f'hair/{k}.npz')); D['uv'] = D['uv'] / 16.; M.append(dict(name=k, **D))
    t, n = write_glb(SITE + 'models/student_hair.glb', M); print(t, 'tris', n // 1024, 'KB')
