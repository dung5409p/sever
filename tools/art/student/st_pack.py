# School backpack: padded body with a zip around it, front pocket, badge, mesh pockets with a bottle, straps over the shoulders.
from st_x import *
GARMENTS = {}
C = np.array([0, .9150, -.1880])
def wear(p): return np.minimum(shirt(p), trousers(p))
def OCC(p): return np.minimum(body(p), shirt(p) + F(.004))
OCCLUDER = (OCC, (-.45, -.02, -.2), (.45, 1.25, .2))
def face(x, y, half=.1180, top=.0360, low=-.1500):
    """Distance to the front outline: arched top, soft bottom corners."""
    a = length(x, np.maximum(y - F(top), 0)) - F(half) + F(.004) * step(0, -.15, y); return smax(a, F(low) - y, .055)
def puffed(d, z, half, r): a, b = d + F(r), np.abs(z) - half + F(r); return length(np.maximum(a, 0), np.maximum(b, 0)) + np.minimum(np.maximum(a, b), 0) - F(r)
def main(p):
    x, y, z = loc(p, C); half = F(.0470) + F(.0110) * step(.10, -.12, y); return puffed(face(x, y), z, half, .030) - F(.0035) * np.exp(-((np.hypot(x / F(.075), (y - F(.045)) / F(.055)))) ** 2)
def pocket(p):
    x, y, z = loc(p, C + (0, 0, -.0640)); return puffed(face(x, y + F(.0560), .0900, .0100, -.0800), z, F(.0225) + F(.0050) * step(.02, -.10, y), .0190)
def back_of(x, y, fn=None, z0=-.40):
    """Outer face (towards -z) of the pack at x, y."""
    x, y = np.broadcast_arrays(np.asarray(x, float), np.asarray(y, float)); fn = fn or (lambda p: np.minimum(main(p), pocket(p))); lo, hi = np.full(x.size, z0), np.full(x.size, C[2])
    for _ in range(26): m = (lo + hi) / 2; d = attr(fn, np.stack([x.ravel(), y.ravel(), m], 1)); lo, hi = np.where(d > 0, m, lo), np.where(d > 0, hi, m)
    return np.stack([x.ravel(), y.ravel(), hi], 1)
def strap_path(s):
    P = np.array([(.036, 1.012, -.156), (.042, 1.050, -.150), (.054, 1.092, -.118), (.0690, 1.118, -.078), (.0800, 1.120, -.036), (.0870, 1.106, .012), (.0890, 1.066, .062), (.0900, 1.010, .098), (.0960, .945, .118), (.1090, .880, .112), (.1290, .832, .066), (.1400, .806, .004), (.1370, .796, -.058), (.1220, .800, -.118), (.1040, .806, -.158)]) * (s, 1, 1)
    Q, _ = resample(P, 85); a, b = 18, 12; gap = np.interp(Q[a:-b, 1], [.80, .90, .97, 1.05], [.0210, .0190, .0110, .0085]); K = Q[a:-b].copy()
    for _ in range(8): K = K - gradient(shirt, K) * np.clip(attr(shirt, K) - gap, -.02, .02)[:, None]
    Q[a:-b] = K; Q = smooth_rows(Q, 6); n = np.array(gradient(shirt, Q)); u = np.linspace(1, 0, a)[:, None]; n[:a] = n[:a] * (1 - u) + np.array([0, .25, -1.]) * u; w = np.linspace(0, 1, b)[:, None]; n[-b:] = n[-b:] * (1 - w) + np.array([s * .9, -.2, .1]) * w; return Q, smooth_rows(n, 6)
def outfit(D, piece, flat, decimated, copy):
    v, q = meshed(main, (-.14, .74, -.27), (.14, 1.09, -.10), .0022); piece('main', (v, q), 900, SLOT['top'], rest=v - C, bone='torso', k=8, protect=lambda p: np.exp(-((p[:, 2] - C[2] + .012) / .02) ** 2) * .3)
    v, q = meshed(pocket, (-.11, .77, -.30), (.11, .99, -.20), .0018); f = q[(v[:, 2] < C[2] - .040)[q].all(1)]; u = np.unique(f); re = np.full(len(v), -1); re[u] = np.arange(len(u)); piece('pocket', (v[u], re[f]), 480, SLOT['top'], rest=v[u] - C, bone='torso', k=4)
    for s, k in ((-1, 'r'), (1, 'l')):
        P, N = strap_path(s); L = np.linspace(0, 1, len(P)); half = np.interp(L, [0, .06, .55, .66, 1], [.0150, .0195, .0185, .0085, .0085]); th = np.interp(L, [0, .06, .55, .66, 1], [.0040, .0062, .0056, .0016, .0016]); g, r = band(P, N, half, th, 12, .5, .8); loft(piece, 'strap_' + k, g, 'top', r, 'torso', True, 5, rows=3, cols=1, cage=.003)
        i = int(.635 * len(P)); T = P[i + 1] - P[i - 1]; T /= np.linalg.norm(T); n = N[i] / np.linalg.norm(N[i]); w = np.cross(T, n); Rm = np.stack([w, T, n], 1); lumps(flat, 'slider_' + k, lambda p: cut(box(p, (0, 0, .0010), (.0170, .0095, .0026), .0018), box(p, (0, 0, .0010), (.0110, .0026, .0090), .001), .001), (-.02, -.012, -.004), (.02, .012, .006), .0009, 120, 'metal', decimated, to=lambda v, Rm=Rm, P0=P[i]: v @ Rm.T + P0 + 0)
    lumps(flat, 'handle', lambda p: ribbon(p, [(-.030, 1.060, -.196), (-.028, 1.083, -.200), (-.012, 1.094, -.202), (.012, 1.094, -.202), (.028, 1.083, -.200), (.030, 1.060, -.196)], .0085, .0036, (0, 0, 1), n=26), (-.05, 1.03, -.23), (.05, 1.11, -.17), .0016, 200, 'leather', decimated)
    # side pockets, a bottle in the right one
    for s, k in ((-1, 'r'), (1, 'l')):
        fn = lambda p, s=s: smax(puffed(length(np.maximum(np.abs(loc(p, C + (s * .121, -.088, .004))[2]) - F(.020), 0), np.maximum(-loc(p, C + (s * .121, -.088, .004))[1] - F(.030), 0)) - F(.024), loc(p, C + (s * .121, -.088, .004))[0] * F(s), F(.0190 if s < 0 else .0130), .0110), loc(p, C)[1] + F(.0420), .003)
        lo, hi = np.sort([s * .095, s * .152]); v, q = meshed(fn, (lo, .765, -.24), (hi, .90, -.13), .0016); piece('net_' + k, (v, q), 170, SLOT['trim'], rest=v - C, bone='torso', k=5)
    b = C + (-.1290, -.0330, .004); bottle = lambda p: smin(cyl(p, b + (0, -.004, 0), .0215, .0620, .009), cyl(p, b + (0, .0580, 0), .0125, .0100, .002), .008); lumps(flat, 'bottle', bottle, b - (.03, .08, .03), b + (.03, .085, .03), .0019, 260, 'badge', decimated); lumps(flat, 'lid', lambda p: cyl(p, b + (0, .0720, 0), .0150, .0110, .003), b + (-.02, .05, -.02), b + (.02, .09, .02), .0014, 120, 'button', decimated)
    # zip pullers with short cords
    for n_, (x, y, tilt) in enumerate(((.040, 1.036, 14), (-.034, .905, -10))):
        p0 = back_of([x], [y])[0]; Rm = euler(rz=tilt); lumps(flat, f'puller{n_}', lambda p: np.minimum(box(p, (0, -.004, -.0028), (.0034, .0058, .0016), .0012), capsule(p, (0, -.009, -.0030), (0, -.026, -.0036), .0019, .0024)), (-.007, -.032, -.009), (.007, .006, .003), .0009, 110, 'metal', decimated, to=lambda v, p0=p0, Rm=Rm: v @ Rm.T + p0)
    a, c = np.meshgrid(np.linspace(-1, 1, 9), np.linspace(-1, 1, 9)); X, Y = a * .0330, .8580 + c * .0250; B = back_of(X, Y) - (0, 0, .0014); q = grid_faces(9, 9)[:, ::-1]; U = np.stack([(1 - a.ravel()) / 2, (c.ravel() + 1) / 2, 0 * a.ravel()], 1); g = piece('badge', (B, q), 0, SLOT['badge'], rest=U, bone='torso', low=(B, q), k=1, density=1.9); g['cage'] = .003
def paint(S):
    from paint import line, edge, stitch, place, ink
    m, V = S.at('main'); x, y, z = V; h = np.zeros(m.sum()); R = S.M[..., 0]; al = np.arctan2(x, y + .02) * .15; bk = z < -.030; sd = np.abs(z + .012) < .030
    d = np.abs(z + .0135); zp = y > -.095; h += (.0014 * edge(.0068 - d, .0008) - .0009 * edge(.0030 - d, .0005) + .0009 * (np.sin(al * 2 * np.pi / .0036) > 0) * edge(.0024 - d, .0004) - .0004 * stitch(d - .0092, al)) * zp * (np.maximum(np.abs(x) / .118, np.abs(y) / .15) > .55); R[m] = ink(S, m, .0024 - d) * zp * (np.maximum(np.abs(x) / .118, np.abs(y) / .15) > .55)
    out_ = np.maximum(length(x, np.maximum(y - .036, 0)) - .100, -.132 - y); h -= (.0010 * line(out_, .0012) + .0004 * stitch(out_ + .0040, al)) * bk
    e = y + .0700; h += (.0011 * edge(.0075 - np.abs(y - .0300), .0008) - .0004 * (stitch(y - .0355, x) + stitch(y - .0245, x))) * bk * 1.; R[m] = np.maximum(R[m], edge(.0012 - np.abs(np.abs(y - .0300) - .0100), .0004) * bk * .0); S.raise_(m, h)
    m, V = S.at('pocket'); x, y, z = V; h = np.zeros(m.sum()); w = np.maximum(length(x, np.maximum(y + .056 - .010, 0)) - .0900, -.136 - y); d = np.abs(w + .0145); on = (y > -.075) & (z < -.075); al = np.arctan2(x, y + .07) * .085; h += (.0012 * edge(.0056 - d, .0007) - .0008 * edge(.0026 - d, .0005) + .0008 * (np.sin(al * 2 * np.pi / .0034) > 0) * edge(.0020 - d, .0004)) * on; R[m] = ink(S, m, .0022 - d) * on
    h -= (.0009 * line(w + .0040, .0010) + .0004 * stitch(w + .0070, al)) * (z < -.07); S.raise_(m, h)
    m, V = S.at('strap*'); u, t, s = V; b = np.interp(t, [0, .25, .30], [.0190, .0180, .0085]); q = b - np.abs(u); S.raise_(m, -.0008 * line(q - .0038, .0008) - .0004 * stitch(q - .0056, t) - .0010 * line((t + .004) % .034 - .017, .0012) * (t < .25) * (q > .006)); R[m] = ink(S, m, .0013 - np.abs(q - .0018)) * (s > 0) * (t < .27)
    m, V = S.at('net*'); x, y, z = V; S.raise_(m, .0010 * (np.maximum(np.abs(np.sin((z + y) * np.pi / .0056)), np.abs(np.sin((z - y) * np.pi / .0056))) ** 3 - .5) * (y < -.050) + .0012 * edge(y + .0495, .0008)); S.shade[m] *= 1 - .55 * (1 - np.maximum(np.abs(np.sin((z + y) * np.pi / .0056)), np.abs(np.sin((z - y) * np.pi / .0056))) ** 3) * (y < -.050); paint_badge(S)
