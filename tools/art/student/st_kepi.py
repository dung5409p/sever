# Peaked cap of the school guard: flared crown, dark band, patent visor, gold cord, enamel badge.
from st_x import *
GARMENTS = {}; OCCLUDER = HEADBOX
O = np.array([0, .3050, -.0210]); TILT = euler(rx=math.degrees(math.atan(.16))); AX, AZ = .2345, .2295
def out(P): return world(np.asarray(P, float) @ TILT.T + O)
PROF = np.array([(1.000, .0480), (1.010, .0560), (1.040, .0720), (1.110, .1000), (1.185, .1290), (1.228, .1490), (1.240, .1610), (1.222, .1710), (1.120, .1800), (.900, .1950), (.620, .2130), (.320, .2230), (.030, .2250)])
def raise_front(th, y): c = np.maximum(np.cos(th), 0) ** 1.4; return (.0420 * c - .0060 * np.abs(np.sin(th)) ** 2) * np.clip((y - .056) / .10, 0, 1) ** 1.2 * np.where(y > .172, np.clip((.226 - y) / .054, 0, 1) ** .8, 1)
def ringed(P, th, wrap=True): return np.stack([AX * P[:, :1] * np.sin(th), P[:, 1:2] + 0 * th, AZ * P[:, :1] * np.cos(th)], 2)
def crown(rows=69, cols=144):
    P, t = resample(np.column_stack([PROF * [.23, 1], np.zeros(len(PROF))]), rows); th = np.linspace(-np.pi, np.pi, cols, endpoint=False); r = P[:, 0] / .23; G = ringed(np.stack([r, P[:, 1]], 1), th); G[..., 1] += raise_front(th[None], P[:, 1:2]); wob = .0035 * np.sin(th * 3 + 1.1) * np.clip((P[:, 1:2] - .075) / .05, 0, 1) * np.clip((.215 - P[:, 1:2]) / .05, 0, 1); G[..., 1] += wob
    return G, np.stack([np.repeat(th[None] / (2 * np.pi), rows, 0), np.repeat(t[:, None], cols, 1), np.full((rows, cols), .5)], 2)
BAND = np.array([(.966, .0440), (.966, .0100), (.972, -.0110), (.990, -.0148), (1.006, -.0125), (1.010, -.0060), (1.010, .0480), (1.012, .0540), (1.006, .0590), (.990, .0590)])
def visor(cols=57):
    s = np.linspace(-1, 1, cols); ph = rad(60) * s; I = np.stack([AX * 1.0 * np.sin(ph), 0 * s, AZ * 1.0 * np.cos(ph)], 1); xo, wo = I[-1, 0], I[-1, 2]; c = np.cos(s * np.pi / 2); E = np.stack([xo * np.sign(s) * np.abs(np.sin(s * np.pi / 2)) ** .94, 0 * s, wo + (AZ + .082 - wo) * np.maximum(c, 0) ** .70], 1); rows, rest = [], []
    for f, h, side in [(f, .0022, 1) for f in np.linspace(-.02, .965, 13)] + [(.992, .0014, 1), (1.002, 0, 0), (.992, -.0014, -1)] + [(f, -.0022, -1) for f in np.linspace(.965, -.02, 9)]:
        P = I * (1 - f) + E * f; P[:, 1] = -.0060 + f * (.0160 * (1 - (P[:, 0] / xo) ** 2) - .0500) + h; rows.append(P); rest.append(np.stack([s * .5, np.full(cols, f * .5), np.full(cols, side * .5)], 1))
    return np.array(rows), np.array(rest)
def star(x, y, r):
    """Signed distance to a five-pointed star, positive inside."""
    a = np.arctan2(x, y); k = 2 * np.pi / 5; a = np.abs((a + k / 2) % k - k / 2); l = np.hypot(x, y); px, py = l * np.sin(a), l * np.cos(a); q = r * .382; bx, by = q * math.sin(k / 2), q * math.cos(k / 2); ex, ey = bx, by - r; n = math.hypot(ex, ey); return -(px * (-ey) + (py - r) * ex) / n * 1.0
def outfit(D, piece, flat, decimated, copy):
    for name, (G, Q), slot, i in (('crown', crown(), 'top', np.r_[0, 3, 8, 14, 20, 24, 27, 30, 34, 41, 50, 60, 68]), ('band', (lambda P, t, th: (ringed(np.stack([P[:, 0] / .23, P[:, 1]], 1), th), np.stack([np.repeat(th[None] / (2 * np.pi), len(P), 0), np.repeat(t[:, None], 144, 1), np.zeros((len(P), 144))], 2)))(*resample(np.column_stack([BAND * [.23, 1], np.zeros(len(BAND))]), 41), np.linspace(-np.pi, np.pi, 144, endpoint=False)), 'bottom', np.r_[0, 8, 14, 17, 20, 23, 32, 36, 40])):
        M, MR = cut_open(G, Q, (1, 0, 0)); f = grid_faces(*M.shape[:2]); lo = G[i][:, ::4]; lf = grid_faces(len(i), lo.shape[1], True); j = 8 if name == 'crown' else 30; a = np.cross(G[j, 1] - G[j, 0], G[j + 1, 0] - G[j, 0]) @ (G[j, 0] * (1, 0, 1)); f, lf = (f, lf) if a > 0 else (f[:, ::-1], lf[:, ::-1])
        g = piece(name, (out(M.reshape(-1, 3)), f), 0, SLOT[slot], rest=MR.reshape(-1, 3), bone='head', low=(out(lo.reshape(-1, 3)), lf), k=9 if name == 'crown' else 6, sub=1); g['cage'] = .006
    G, Q = visor(); f = grid_faces(*G.shape[:2]); a = np.cross(G[3, 21] - G[3, 20], G[4, 20] - G[3, 20]); f = f if a[1] > 0 else f[:, ::-1]; i = np.unique(np.r_[0:13:3, 12, 13, 14, 15, 16:len(G):3, len(G) - 1]); lo = G[i][:, ::2]; lf = grid_faces(len(i), lo.shape[1]); lf = lf if a[1] > 0 else lf[:, ::-1]
    g = piece('visor', (out(G.reshape(-1, 3)), f), 0, SLOT['leather'], rest=Q.reshape(-1, 3), bone='head', low=(out(lo.reshape(-1, 3)), lf), k=3, sub=1, density=.8); g['cage'] = .004
    th = np.linspace(-rad(63), rad(63), 73); P = np.stack([AX * 1.022 * np.sin(th), .0090 + .0050 * np.cos(th), AZ * 1.022 * np.cos(th)], 1); N = np.stack([np.sin(th), 0 * th, np.cos(th)], 1); g, r = band(out(P), N @ TILT.T, .0068, .0040, 12, .9, .9); loft(piece, 'cord', g, 'metal', r, 'head', True, 3, rows=4, cols=2, density=1.2, cage=.003)
    for s in (-1, 1): lumps(flat, f'button{s}', lambda p, s=s: ell(p, (s * AX * 1.018 * math.sin(rad(63)), .0120, AZ * 1.018 * math.cos(rad(63))), (.0085, .0085, .0070)), (s * .212 - .02, -.01, .08), (s * .212 + .02, .03, .13), .0011, 90, 'metal', decimated, 'head', out)
    a, b = np.meshgrid(np.linspace(-1, 1, 13), np.linspace(-1, 1, 13)); x, y = a * np.sqrt(1 - b * b / 2) * .0400, .1080 + b * np.sqrt(1 - a * a / 2) * .0400; pr, _ = resample(np.column_stack([PROF * [.23, 1], np.zeros(len(PROF))]), 400); k = slice(0, int(np.argmax(pr[:, 0]))); yf = pr[k, 1] + raise_front(0., pr[k, 1]); r_ = np.interp(y, yf, pr[k, 0] / .23); bulge = .0050 * np.sqrt(np.maximum(1 - (a ** 2 + b ** 2) / 2, 0))
    Z = np.stack([x, y, AZ * r_ * np.sqrt(1 - (x / (AX * r_)) ** 2) + .0040 + bulge], 2); q = grid_faces(13, 13); U = np.stack([(x + .043) / .086, (y - .065) / .086, 0 * x], 2).reshape(-1, 3); Z = out(Z.reshape(-1, 3)); lo = np.arange(169).reshape(13, 13)[::2, ::2]; g = piece('badge', (Z, q), 0, SLOT['badge'], rest=U, bone='head', low=(Z[lo.ravel()], grid_faces(7, 7)), k=1, density=2.); g['cage'] = .004
def paint(S):
    from paint import line, edge, stitch, ink
    m, (u, t, s) = S.at('crown'); th = u * 2 * np.pi; P, L = resample(np.column_stack([PROF * [.23, 1], np.zeros(len(PROF))]), 200); r = np.interp(t, L, P[:, 0]); top = L[int(np.argmax(P[:, 0]))]; h = .0012 * line(t - top, .0022) - .0008 * line(np.abs(t - top) - .0055, .0010); c = (th + np.pi / 4) % (np.pi / 2) - np.pi / 4; h += (-.0014 * line(c * r, .0010) + .0008 * edge(.0065 - np.abs(c * r), .0011)) * (t < top); h += (-.0010 * line((t - top) - .020, .0010)) * (t > top)
    S.raise_(m, h); S.M[..., 0][m] = ink(S, m, .0024 - np.abs(t - top))                # piping around the edge
    m, (u, t, s) = S.at('band'); th = u * 2 * np.pi * .23; S.raise_(m, .0004 * np.sin((t + th) * 2 * np.pi / .0040) + .0004 * np.sin((t - th) * 2 * np.pi / .0040)); T0 = t.max(); S.M[..., 0][m] = ink(S, m, .0022 - np.abs(t - (T0 - .0175)))
    m, (u, f, s) = S.at('visor'); f = f * 2; S.raise_(m, -.0011 * line((f - .925) * .082, .0011) + .0006 * edge((f - .945) * .082, .0010)); m, (x, t, s) = S.at('cord'); S.raise_(m, .0016 * np.abs(np.sin((t * 1.0 + x * .9) * np.pi / .0085)) ** .7)
    m, (u, v, _) = S.at('badge'); X, Y = (u - .5) * .086, (v - .5) * .086; q = np.hypot(X, Y); field = ink(S, m, .0275 - q); st = star(X, Y + .0010, .0190); on = ink(S, m, st); S.M[..., 1][m] = field * (1 - on); a = np.arctan2(X, Y); h = .0012 * edge(st, .0010) + .0010 * line(q - .0290, .0012) + .0009 * np.abs(np.sin(a * 17)) ** .6 * edge(q - .0305, .0008) * edge(.0375 - q, .0008); S.raise_(m, h)
