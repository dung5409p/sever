# Shared by the other outfits: ribbed bands, stand collars, tubes along the cloth, lettering.
from st_shirt import *
from paths import FONTS

def cuffed(p, s, r0, r1, r2, cut=.86, end=.955, band=.0305, k=.013):
    """Sleeve that blouses over a tight cuff."""
    a = 'r' if s < 0 else 'l'; S, E, W = J['arm_' + a], J['fore_' + a], J['hand_' + a]
    d = smin(capsule(p, S - armdir(s) * .012, E, r0, r1), capsule(p, E, E + (W - E) * (cut - .06), r1, r2), .02)
    return smin(d, capsule(p, E + (W - E) * cut, E + (W - E) * end, band, band), k)
def shoulders(p, d, r=.050, k=.050, up=.001):
    for s in (-1, 1):
        a = 'r' if s < 0 else 'l'; d = smin(d, capsule(p, (s * .036, 1.086 + up, -.013), J['arm_' + a] + np.array([-s * .014, .001 + up, -.002]), .043, r), k)
    return d
def wrist_dist(v, end):
    """Distance past the sleeve end (negative on the sleeve), very negative elsewhere."""
    return np.maximum(np.where(v[:, 0] > .15, along(v, 1, end), -9), np.where(v[:, 0] < -.15, along(v, -1, end), -9))
def grids_piece(piece, name, G, slot, sub=1, k=4, density=1., bone='torso', wrap=False, cols=2, low=None):
    """A piece given as a grid of points (rows, columns, 3); the game mesh keeps every `cols`-th column."""
    n, m = G.shape[:2]; a_, b_ = G[1, 1:] - G[1, :-1], G[2, :-1] - G[1, :-1]; mid = G[1, :-1] - G.reshape(-1, 3).mean(0)
    if wrap: mid = mid * (1, 0, 1)
    if (np.cross(a_, b_) * mid).sum() < 0: G = G[:, ::-1]                # outside faces out
    lo = G[:, ::cols]; f = grid_faces(n, m, wrap); lf = grid_faces(n, lo.shape[1], wrap)
    return piece(name, (G.reshape(-1, 3), f), 0, SLOT[slot], bone=bone, low=(lo.reshape(-1, 3), lf), sub=sub, k=k, density=density)
def neck_curve(surface, neck, inset, gap, cols, z0=-.010):
    """The edge of the round neck on the cloth, from one side of the front gap around the back to the other."""
    a, bf, bb = neck; p0 = math.asin(gap / a); p = np.linspace(p0, 2 * np.pi - p0, cols); c = np.cos(p); x, z = (a - inset) * np.sin(p), z0 + (np.where(c > 0, bf, bb) - inset) * c
    Y = np.linspace(1.045, 1.138, 94); d = attr(surface, np.stack([np.repeat(x, 94), np.tile(Y, cols), np.repeat(z, 94)], 1)).reshape(cols, 94) < 0; y = np.array([Y[np.nonzero(r)[0].max()] if r.any() else 1.09 for r in d])
    low = y.copy()
    for _ in range(14): y[1:-1] = (y[:-2] + y[1:-1] * 2 + y[2:]) / 4
    low = np.minimum(low, y); low[1:-1] = np.minimum(low[1:-1], (low[:-2] + low[2:]) / 2); out = np.stack([np.sin(p) / a, 0 * p, c / np.where(c > 0, bf, bb)], 1); return np.stack([x, y, z], 1), out / np.linalg.norm(out, axis=1, keepdims=True), y - low
def stand_collar(surface, neck, h=.034, gap=.0045, thick=.0045, cols=73, lean=.004, round_=.0, side=1.):
    """Upright collar standing on the neck edge: outer face up, rim, inner face down. `side` scales its height under the ears."""
    B0, out, sag = neck_curve(surface, neck, .0022, gap, cols); L = np.r_[0, np.cumsum(np.linalg.norm(np.diff(B0, axis=0), axis=1))]; e = np.minimum(L, L[-1] - L); hh = h * (1 - (1 - side) * np.abs(out[:, 0]) ** 2) * (1 - round_ * np.exp(-(e / .0075) ** 2)); up = np.stack([0 * hh, hh, 0 * hh], 1)
    foot = np.stack([0 * hh, sag + .010, 0 * hh], 1); rows = [B0 + out * thick * .35 - foot * 1.6, B0 + out * thick * .75 - foot]
    for f in (.0, .25, .5, .75, .93): rows.append(B0 + out * (thick - lean * f) + up * f)
    rows += [B0 + out * (thick * .5 - lean) + up, B0 + out * (-lean) + up * .94, B0 + out * (-lean * .5) + up * .5, B0 - foot * .8, B0 - out * .001 - foot * 1.7]; return np.array(rows)
def inner_tee(piece, side=1.092, front=1.078, back=1.106, cols=48):
    """The round neck of a white T-shirt, seen inside an open collar; its skirt stays well under the cloth."""
    t = np.linspace(0, 2 * np.pi, cols, endpoint=False); c = np.cos(t); y = side + np.where(c > 0, front - side, back - side) * np.abs(c) ** 1.6; wide = 1 - np.abs(c) ** 2; rows = []
    for r, h, w in ((.0515, -.004, 0), (.0520, .0060, 0), (.0545, .0082, 0), (.0570, .0060, 0), (.0585, -.0050, .002), (.0600, -.0160, .010), (.0610, -.0270, .017)): rows.append(np.stack([np.sin(t) * (r + w * wide), y + h, -.0115 + c * (r + w * wide) * .97], 1))
    return grids_piece(piece, 'tee', np.array(rows), 'inner', k=3, wrap=True, density=.8)
def paint_tee(S):
    """The baked shade of the inner tee is the body's; the open neck lets light in from above."""
    m, (x, y, z) = S.at('tee'); S.ao[m] = np.interp(y - y.max(), [-.050, -.030, -.012, 0], [.30, .55, .85, .95])
def strings(flat, cloth, fn, xs, y0, y1, r=.0024, slot='lace', name='strings'):
    """Two cords hanging on the chest, each with a knotted end."""
    V, T, NN, WW = [], [], [], []; m = 6; a = np.linspace(0, 2 * np.pi, m, endpoint=False)
    for x0, x1 in xs:
        ys = np.linspace(y0, y1, 11); x = x0 + (x1 - x0) * ((ys - y0) / (y1 - y0)) ** 1.5; P, N, W = cloth.at(front(fn, x, ys)); P = P + N * (r + .0012); t = np.gradient(P, axis=0); t /= np.linalg.norm(t, axis=1, keepdims=True); b = np.cross(t, N); k = sum(map(len, V)); R = np.full(11, r); R[-2:] = r * 1.75; R[-1] = r * 1.5
        ring = P[:, None] + (np.cos(a)[None, :, None] * b[:, None] + np.sin(a)[None, :, None] * N[:, None]) * R[:, None, None]; V.append(np.concatenate([ring.reshape(-1, 3), P[-1:] + t[-1:] * .001])); q = grid_faces(11, m, True); f = np.concatenate([q[:, [0, 1, 2]], q[:, [0, 2, 3]]]); j = np.arange(m); f = np.concatenate([f, np.stack([10 * m + j, 10 * m + (j + 1) % m, np.full(m, 11 * m)], 1)])
        C = (P[f[:, 0] // m % 11]); fn_ = np.cross(V[-1][f[:, 1]] - V[-1][f[:, 0]], V[-1][f[:, 2]] - V[-1][f[:, 0]]); mid = V[-1][f].mean(1) - P[np.minimum(f[:, 0] // m, 10)]
        if (fn_ * mid).sum() < 0: f = f[:, ::-1]
        T.append(f + k); WW.append(np.concatenate([np.repeat(W, m, 0), W[-1:]]))
    flat(name, np.concatenate(V), np.concatenate(T), SLOT[slot], np.concatenate(WW))
def lettering(text, size=200, font='BeVietnamPro-ExtraBold.ttf', arc=0.):
    """White text on black, bottom row first; arc bends the whole line upwards (radians across the word)."""
    from PIL import Image, ImageDraw, ImageFont
    F_ = ImageFont.truetype(FONTS + font, size); x0, y0, x1, y1 = F_.getbbox(text); pad = size // 3; W, H = x1 - x0 + pad * 2, y1 - y0 + pad * 2
    im = Image.new('L', (W, H)); ImageDraw.Draw(im).text((pad - x0, pad - y0), text, 255, F_); A = np.asarray(im, np.float32) / 255
    if arc:
        from scipy.ndimage import map_coordinates
        R = (x1 - x0) / arc; rise_ = R * (1 - math.cos(arc * W / (x1 - x0) / 2)); h2 = int(H + rise_) + 2; Y, X = np.mgrid[0:h2, 0:W].astype(np.float32); X -= W / 2; yc = R + H / 2; r = np.hypot(X, yc - Y); A = map_coordinates(A, [yc - r, np.arctan2(X, yc - Y) * R + W / 2], order=1)
    return A[::-1]
def rib(coord, pitch=.0042, h=.0008): return h * (np.abs(np.sin(coord * np.pi / pitch)) ** .7 - .5)
def arm_angle(v, s):
    """Angle around the forearm, times its radius: runs across the ribs of a cuff."""
    k = 'r' if s < 0 else 'l'; E, W = J['fore_' + k], J['hand_' + k]; d = (W - E) / np.linalg.norm(W - E); u = np.cross(d, (0, 0, 1.)); u /= np.linalg.norm(u); w = np.cross(d, u); r = v - E; return np.arctan2(r @ u, r @ w) * .0305
def pants_only(D, piece, **kw): trousers_piece(D, piece, **kw)
