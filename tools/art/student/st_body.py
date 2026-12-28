# Student body and bind pose. Fields are y-up, z faces the viewer, metres, right hand at -x.
import sys, os; sys.path[:0] = [os.path.dirname(os.path.abspath(__file__)), os.path.dirname(os.path.dirname(os.path.abspath(__file__)))]
from sdf import *

# ---- joints of the game rig (character.js), arms and legs opened for the bind pose
ARM, LEG, BEND = 22., 5., 6.
U, L_ = .19273, .21534          # upper arm, forearm
TH, SH = .35372, .29698         # thigh, shin
HIPY = .69935
rad = math.radians
def armdir(s, a=ARM): return np.array([s * math.sin(rad(a)), -math.cos(rad(a)), 0.])
def joints():
    J = dict(pelvis=(0, HIPY, 0), torso=(0, HIPY, 0), head=(0, HIPY + .46913, 0))
    for s, k in ((-1, 'r'), (1, 'l')):
        S = np.array([s * .15652, HIPY + .34364, 0.]); d = armdir(s)
        E = S + d * U; f = d * math.cos(rad(BEND)) + np.array([0, 0, math.sin(rad(BEND))]); W = E + f * L_
        H = np.array([s * .065462, HIPY, 0.]); g = np.array([s * math.sin(rad(LEG)), -math.cos(rad(LEG)), 0.])
        K = H + g * TH; A = K + g * SH
        J.update({'clav_' + k: (s * .02982, HIPY + .36364, 0), 'arm_' + k: S, 'fore_' + k: E, 'hand_' + k: W, 'thigh_' + k: H, 'calf_' + k: K, 'foot_' + k: A})
    return {k: np.asarray(v, float) for k, v in J.items()}
J = joints()

_TABLES = {}
def stack(p, rows, k=.0, sq=.92):
    """Superelliptic column: rows of (y, half width, half depth, z centre, squareness), joined by a spline."""
    key = tuple(map(tuple, rows)); y = p[1]
    if key not in _TABLES: R = np.asarray(sorted(rows), float); D = spline(R, 40 * len(R)); _TABLES[key] = R, D[np.argsort(D[:, 0], kind='stable')]
    R, D = _TABLES[key]
    a, b, z0, e = (np.interp(y, D[:, 0], D[:, c]).astype(F) for c in (1, 2, 3, 4))
    x, z = np.abs(p[0]) / a, np.abs(p[2] - z0) / b
    r = (x ** e + z ** e) ** (1 / e)
    side = (r - 1) * np.minimum(a, b) * F(sq)
    cap = np.maximum(R[0, 0] - y, y - R[-1, 0]).astype(F)
    return smax(side, cap, k) if k else np.maximum(side, cap)

TORSO = [(.612, .050, .045, -.006, 2.0), (.640, .098, .074, -.006, 2.1), (.690, .118, .092, -.008, 2.2), (.745, .110, .082, -.004, 2.2), (.810, .099, .072, .003, 2.2),
         (.880, .107, .077, .006, 2.2), (.950, .122, .085, .008, 2.25), (1.010, .134, .080, .002, 2.3), (1.050, .122, .064, -.006, 2.2), (1.085, .072, .050, -.010, 2.0), (1.110, .046, .044, -.010, 2.0)]

def torso(p): return stack(p, TORSO, .03)
def neck(p): return capsule(p, (0, 1.05, -.010), (0, 1.215, .006), .046, .043)
def arm(p, s):
    k = 'r' if s < 0 else 'l'; S, E, W = J['arm_' + k], J['fore_' + k], J['hand_' + k]
    up = capsule(p, S, E, .043, .0355)
    fo = smin(capsule(p, E, E + (W - E) * .45, .0345, .0355), capsule(p, E + (W - E) * .45, W, .0355, .0235), .02)
    return smin(up, fo, .018)
def leg(p, s):
    k = 'r' if s < 0 else 'l'; H, K, A = J['thigh_' + k], J['calf_' + k], J['foot_' + k]
    t = capsule(p, H, K, .066, .047)
    c = smin(capsule(p, K, K + (A - K) * .36, .046, .047), capsule(p, K + (A - K) * .36, A, .047, .030), .03)
    return smin(t, c, .02)
def body(p):
    d = smin(torso(p), neck(p), .035)
    for s in (-1, 1):
        k = 'r' if s < 0 else 'l'
        d = smin(d, capsule(p, (s * .030, 1.082, -.012), J['arm_' + k] + np.array([-s * .012, -.002, -.002]), .040, .042), .03)
        d = smin(d, arm(p, s), .022); d = smin(d, leg(p, s), .022)
    return d

# ---- shoes, in the frame of a straight foot joint (y up from the ankle, toes to +z), carried by the opened leg
FOOTH = .0486
def to_foot(p, s):
    k = 'r' if s < 0 else 'l'; return loc(p, J['foot_' + k], euler(rz=s * LEG))
def shoe0(q):
    x, y, z = q; y = y + F(FOOTH)                     # y = 0 is the ground
    q = (x, y, z)
    bed = smin(capsule(q, (0, .034, -.034), (0, .031, .040), .0385, .0385), ell(q, (0, .028, .078), (.0415, .030, .050)), .030)
    collar = capsule(q, (0, .052, -.026), (0, .078, -.030), .0370, .0365)
    d = smin(bed, collar, .035)
    return smax(d, -y, .006)
def shoes(p):
    return np.minimum(shoe0(to_foot(p, -1)), shoe0(to_foot(p, 1)))
