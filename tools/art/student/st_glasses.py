# Round acetate glasses: rims, bridge, nose pads, temples that follow the head to the ears.
from st_x import *
GARMENTS = {}; OCCLUDER = HEADBOX
CX, CY, CZ, TURN = .0805, .2130, .2010, 17.
def lens(q):
    """Coordinates in the plane of the right-hand lens (x > 0), and the signed distance to its outline."""
    x, y, z = loc(q, (CX, CY, CZ), euler(rx=-3, ry=TURN)); a, b = F(.0580), F(.0515); r = ((np.abs(x) / a) ** F(2.5) + (np.abs(y) / b) ** F(2.5)) ** F(.4); return x, y, z, (r - 1) * F(.0535)
def rims(p):
    q = mirror(p); x, y, z, d = lens(q); a, b = np.abs(d) - F(.0034), np.abs(z) - F(.0042); r = F(.0022); rim = length(np.maximum(a + r, 0), np.maximum(b + r, 0)) + np.minimum(np.maximum(a + r, b + r), 0) - r
    brow = np.abs(d) - F(.0052); rim = smin(rim, smax(np.maximum(brow, np.abs(z) - F(.0040)), F(.018) - y, .004), .002)
    bridge = tube(q, [(-.004, CY + .0215, CZ + .0165), (.012, CY + .0205, CZ + .0160), (.0275, CY + .0120, CZ + .0145)], [.0040, .0040, .0044], 10); d = smin(rim, bridge, .005)
    pad = ell(q, (.0195, CY - .0130, CZ + .0040), (.0036, .0090, .0060), euler(ry=28, rz=8)); lug = box(q, (.1385, CY + .0220, CZ - .0205), (.0075, .0068, .0052), .0026, euler(ry=38)); return smin(smin(d, pad, .005), lug, .004)
def temple():
    a, b = np.array([.1420, CY + .0225, CZ - .0270]), np.array([.2260, CY + .0170, -.0050]); P = [a, a + (.0135, 0, -.0250)]
    for t in np.linspace(.32, 1, 8): P.append(a + (b - a) * t + np.array([.034, 0, .010]) * math.sin(math.pi * t) ** .8)
    P = np.array(P); fit, _ = settled(headears, P[3:], .0060); P[3:] = np.where((fit - P[3:])[:, [0]] > 0, fit, P[3:] * .3 + fit * .7); P[:, 1] = np.linspace(P[0, 1], CY + .0200, len(P)); return np.concatenate([P, [P[-1] + (-.0010, -.0140, -.0230), P[-1] + (-.0060, -.0380, -.0310)]])
TEMPLE = temple()
def temples(p):
    q = mirror(p); return tube(q, TEMPLE, [.0040, .0038] + [.0034] * (len(TEMPLE) - 4) + [.0042, .0036], 40, .002)
def outfit(D, piece, flat, decimated, copy):
    v, q = meshed(rims, (-.155, .145, .150), (.155, .285, .232), .00095); v, t = decimated(v, q, 1700); v, _ = settled(rims, v, 0., 3); flat('rims', world(v), t, SLOT['leather'], one('head', len(v)))
    Q = world(np.array([(-.01, .24, 0), (.01, .24, 0), (.01, .26, 0), (-.01, .26, 0)])); piece('core', (Q, np.array([(0, 1, 2, 3)])), 0, SLOT['leather'], bone='head', k=1, low=(Q, np.array([(0, 1, 2, 3)])))      # hidden in the head: the packer wants one unwrapped part
    v, q = meshed(temples, (-.250, .150, -.060), (.250, .262, .200), .0013); v, t = decimated(v, q, 520); flat('temples', world(v), t, SLOT['leather'], one('head', len(v)))
    hinge = lambda p: ell(mirror(p), (.1445, CY + .0225, CZ - .0215), (.0022, .0022, .0022)); lumps(flat, 'hinges', hinge, (-.15, .22, .165), (.15, .25, .19), .0008, 90, 'metal', decimated, 'head', world)
    # outline of the lenses for the game: 24 points a side, head-joint frame before its scale
    a = np.linspace(0, 2 * np.pi, 24, endpoint=False); c, s = np.cos(a), np.sin(a); L = np.stack([np.sign(c) * np.abs(c) ** .8 * .0580, np.sign(s) * np.abs(s) ** .8 * .0515, 0 * a], 1) @ euler(rx=-3, ry=TURN).T + (CX, CY, CZ); np.save('lens.npy', L)
def paint(S): pass
