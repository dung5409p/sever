# Six-panel school cap: stitched crown, curved brim, badge, sweatband.
from st_x import *
GARMENTS = {}; OCCLUDER = HEADBOX
O = np.array([0, .3050, -.0210]); TILT = euler(rx=math.degrees(math.atan(.16))); AX, AZ = .2345, .2295
def out(P): return world(np.asarray(P, float) @ TILT.T + O)
PROF = np.array([(1.0, -.0120), (1.0, .0), (.994, .045), (.950, .090), (.840, .135), (.660, .1735), (.440, .2010), (.225, .2155), (.030, .2200)])
def crown(rows=57, cols=144):
    P, t = resample(np.column_stack([PROF * [.23, 1], np.zeros(len(PROF))]), rows); r, v = P[:, 0] / .23, P[:, 1]; th = np.linspace(-np.pi, np.pi, cols, endpoint=False)
    d = np.abs((th + np.pi / 6) % (np.pi / 3) - np.pi / 6); seam = np.exp(-(d / .075) ** 2); g = r[:, None] * (1 - .016 * seam[None] * np.clip(v[:, None] / .05, 0, 1)); G = np.stack([AX * g * np.sin(th), np.repeat(v[:, None], cols, 1), AZ * g * np.cos(th)], 2)
    R = np.stack([np.repeat(th[None] / (2 * np.pi), rows, 0), np.repeat(t[:, None], cols, 1), np.full((rows, cols), .5)], 2)
    inner = [(.965, .034), (.966, .012), (.970, -.010), (.988, -.0142)]; I = np.array([np.stack([AX * a * np.sin(th), np.full(cols, b), AZ * a * np.cos(th)], 1) for a, b in inner]); RI = np.stack([np.repeat(th[None] / (2 * np.pi), 4, 0), np.repeat(np.array([.04, .02, .005, 0])[:, None], cols, 1), np.full((4, cols), -.5)], 2)
    return np.concatenate([I, G]), np.concatenate([RI, R])
def brim(cols=65):
    s = np.linspace(-1, 1, cols); ph = rad(64) * s; I = np.stack([AX * .985 * np.sin(ph), 0 * s, AZ * .985 * np.cos(ph)], 1); xo = I[-1, 0]; wo = I[-1, 2]; c = np.cos(s * np.pi / 2)
    E = np.stack([xo * np.sign(s) * np.abs(np.sin(s * np.pi / 2)) ** .92, 0 * s, wo + (AZ + .120 - wo) * np.maximum(c, 0) ** .72], 1); rows = []; rest = []
    def at(f, h):
        P = I * (1 - f) + E * f; P[:, 1] = -.0080 + f * (.0200 * (1 - (P[:, 0] / xo) ** 2) - .0330) + h; return P
    for f, h, side in [(f, .0026, 1) for f in np.linspace(-.02, .975, 15)] + [(.995, .0016, 1), (1.003, 0, 0), (.995, -.0016, -1)] + [(f, -.0026, -1) for f in np.linspace(.975, -.02, 11)]:
        rows.append(at(f, h)); rest.append(np.stack([s * .5, np.full(cols, f * .5), np.full(cols, side * .5)], 1))
    return np.array(rows), np.array(rest)
def outfit(D, piece, flat, decimated, copy):
    G, R = crown(); k = len(G); H, HR = cut_open(G, R, (1, 0, 0)); f = grid_faces(k, H.shape[1]); i = np.r_[0, 2, 3, np.arange(4, k, 4), k - 1]; lo = G[i][:, ::4]; g = piece('crown', (out(H.reshape(-1, 3)), f), 0, SLOT['top'], rest=HR.reshape(-1, 3), bone='head', low=(out(lo.reshape(-1, 3)), grid_faces(len(i), lo.shape[1], True)), k=9, sub=1); g['cage'] = .006
    G, R = brim(); f = grid_faces(len(G), G.shape[1]); a = np.cross(G[3, 21] - G[3, 20], G[4, 20] - G[3, 20]); f = f if a[1] > 0 else f[:, ::-1]; i = np.r_[0:15:2, 15, 16, 17, 18:len(G):3, len(G) - 1]; i = np.unique(i); lo = G[i][:, ::2]; lf = grid_faces(len(i), lo.shape[1]); lf = lf if a[1] > 0 else lf[:, ::-1]
    g = piece('brim', (out(G.reshape(-1, 3)), f), 0, SLOT['top'], rest=R.reshape(-1, 3), bone='head', low=(out(lo.reshape(-1, 3)), lf), k=3, sub=1); g['cage'] = .004
    lumps(flat, 'button', lambda p: ell(p, (0, .2195, 0), (.0150, .0058, .0150)), (-.02, .20, -.02), (.02, .235, .02), .0014, 110, 'top', decimated, 'head', out)
    # the badge follows the front of the crown
    a, b = np.meshgrid(np.linspace(-1, 1, 11), np.linspace(-1, 1, 9)); x, y = a * np.sqrt(1 - b * b / 2) * .0388, .070 + b * np.sqrt(1 - a * a / 2) * .0318; r = np.interp(y, PROF[:, 1], PROF[:, 0]); B = np.stack([x, y, AZ * r * np.sqrt(1 - (x / (AX * r)) ** 2) + .0034], 2); q = grid_faces(9, 11); U = np.stack([(x + .043) / .086, (y - .036) / .068, 0 * x], 2).reshape(-1, 3); B = out(B.reshape(-1, 3)); g = piece('badge', (B, q), 0, SLOT['badge'], rest=U, bone='head', low=(B, q), k=1, density=2.); g['cage'] = .003
def paint(S):
    from paint import line, edge, stitch, logo, print_, ink
    m, (u, t, s) = S.at('crown'); th = u * 2 * np.pi; o = s > 0; r = np.interp(t, *(lambda P, l: (l, P[:, 0]))(*resample(np.column_stack([PROF * [.23, 1], np.zeros(len(PROF))]), 80))); d = ((th + np.pi / 6) % (np.pi / 3) - np.pi / 6) * r; h = np.zeros(m.sum())
    h[o] += (-.0016 * line(d, .0011) + .0009 * edge(.0075 - np.abs(d), .0012) - .0005 * stitch(np.abs(d) - .0052, t, .0007))[o] * np.clip((r[o] - .02) / .02, 0, 1); band_ = t < .018; h[o] += (-.0005 * stitch(t - .0120, th * .23, .0007) - .0009 * line(t - .0160, .0009))[o]
    for k in range(6):                                     # eyelets
        a = ((th - (k + .5) * np.pi / 3 + np.pi) % (2 * np.pi) - np.pi) * r; q = np.hypot(a, t - .178); h += (.0012 * line(q - .0042, .0013)) * o; S.M[..., 0][m] = np.maximum(S.M[..., 0][m], ink(S, m, .0015 - np.abs(q - .0042)) * o); S.shade[m] *= 1 - .8 * edge(.0029 - q, .0004) * o
    a = ((th + 2 * np.pi) % (2 * np.pi) - np.pi) * .23; q = np.hypot(a, np.maximum(t - .012, 0)); hole = edge(.036 - q, .0007) * edge(t - .0195, .0006) * o; S.shade[m] *= 1 - .86 * hole; h += (-.0016 * hole + .0010 * line(q - .0385, .0022) * (t > .012)) * o; S.M[..., 0][m] = np.maximum(S.M[..., 0][m], np.minimum.reduce([ink(S, m, .0065 - np.abs(a - .012)), ink(S, m, .0165 - t), ink(S, m, t - .0030)]) * o)
    h[~o] += (.0005 * np.sin(th * 260))[~o]; S.raise_(m, h)
    m, (s_, f, side) = S.at('brim'); f = f * 2; h = np.zeros(m.sum())
    for k in range(6): h -= .0008 * stitch((f - (.16 + k * .145)) * .115, s_ * .55, .0010, .0056) + .0004 * line((f - (.16 + k * .145)) * .115, .0022)
    h -= .0010 * line((f - .955) * .115, .0012); S.raise_(m, h)
    m, (u, v, _) = S.at('badge'); w, ht = .086, .068; X, Y = (u - .5) * w, (v - .5) * ht; d = -np.hypot(X / 1.22, Y) + .0318; L = print_(S, m, logo(), X, Y, 0, 0, .064); on = ink(S, m, d - .0022); S.M[..., 1][m] = L[:, 0] * on; S.M[..., 2][m] = np.maximum(L[:, 1] * on, ink(S, m, .0022 - np.abs(d - .0012))); S.raise_(m, .0009 * edge(d, .0006) - .0004 * line(d - .0028, .0007))
