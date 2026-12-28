# Skin of the student: head with ears and neck, both arms down to the finger tips. World bind space.
from st_head import *
HEAD = J['head']
def to_head(p): return tuple(c / F(HS) for c in loc(p, HEAD))
def wrist(s): return euler(rz=s * ARM) @ euler(rx=-BEND)
def hand_local(p, s):
    q = loc(p, J['hand_' + ('r' if s < 0 else 'l')], wrist(s)); return (-q[0], q[1], q[2]) if s < 0 else q
HAND = hand()
def neck_skin(p):
    d = stack(p, [(1.070, .0515, .0485, -.012, 2.0), (1.100, .0520, .0490, -.012, 2.0), (1.130, .0485, .0470, -.010, 2.0), (1.165, .0490, .0480, -.004, 2.0), (1.205, .0540, .0560, .004, 2.0), (1.250, .058, .062, .010, 2.0)], .004)
    return d
def headneck(female=False):
    def f(p): return smin(headears(to_head(p), female) * F(HS), neck_skin(p), .030)
    return f
def armhand(s):
    k = 'r' if s < 0 else 'l'; S, E, W = J['arm_' + k], J['fore_' + k], J['hand_' + k]; d = E - S; d = d / np.linalg.norm(d); cutp = S + d * .118
    def f(p):
        a = capsule(p, S, E, .0325, .0352); fo = smin(capsule(p, E, E + (W - E) * .42, .0340, .0350), capsule(p, E + (W - E) * .42, W + (W - E) * .03, .0350, .0215), .022)
        a = smin(a, fo, .018); a = smin(a, HAND(hand_local(p, s)), .012); return smax(a, -plane(p, cutp, d), .004)
    return f
