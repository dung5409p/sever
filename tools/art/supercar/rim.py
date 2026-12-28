# Forged wheel in wheel space: a points out of the car, (y, z) is the wheel plane. Built for the front, scaled for the rear.
# Ten thin legs in five pairs: each pair leaves the hub side by side around a bolt, bends at an elbow and runs out to the rim as a blade.
import math
from body import J, clip, step, smin, smax, hinge, rint2, rint3
RT, RR, HALF = .3305, .2455, .1275        # tyre radius, rim radius, half the tyre's width
SEG = 2 * math.pi / 5
EU, EV, TU, TV = .118, .0272, (RR - .004) * math.cos(SEG / 4), (RR - .004) * math.sin(SEG / 4)          # elbow and tip of a leg


@J
def seg2(u, v, ax, ay, bx, by): ex, ey = bx - ax, by - ay; t = clip(((u - ax) * ex + (v - ay) * ey) / (ex * ex + ey * ey), 0., 1.); return math.sqrt((u - ax - ex * t) ** 2 + (v - ay - ey * t) ** 2)
@J
def face(r): return -.010 - .040 * (1 - clip(r / RR, 0., 1.)) ** 1.5
@J
def fold(y, z): r = math.sqrt(y * y + z * z); f = math.atan2(z, y); f -= SEG * math.floor(f / SEG + .5); return r, r * math.cos(f), abs(r * math.sin(f))
@J
def blade(u, v, r): return seg2(u, v, EU, EV - .0010, TU, TV) - (.0132 - .0076 * clip((r - .118) / (RR - .126), 0., 1.))          # outer half of a leg, negative inside
@J
def shank(u, v): return seg2(u, v, .034, .0262, EU - .004, EV) - (.0092 + .0034 * step(.050, .114, u))


@J
def rim(a, y, z):
    r, u, v = fold(y, z); t = a - face(r)
    b = blade(u, v, r); bar = max(rint2(.0012, b, t + .62 * hinge(b + .0058, .0012)), max(-t - .022, (b + t + .0085) * .7071))          # its long edges are bevelled
    s = shank(u, v); root = max(rint2(.0012, s, t - .0042 + .35 * hinge(s + .0040, .001)), max(-t - .026, .8 * (u - EU - .0040 - .55 * (v - EV))))
    lip = rint3(.003, abs(r - RR + .005) - .0065, abs(a + .022) - .022, r - RR - .004); hub = rint2(.003, r - .0560, max(t - .0008, -t - .030)); d = smin(min(max(bar, r - RR + .004), root), lip, .004); d = smin(d, hub, .004)
    q = math.sqrt((u - .0485) ** 2 + v * v); d = smax(d, -max(q - .0112, -(t + .0150)), .001); bolt = max(max(rint2(.0012, q - .0082, t + .0050), -t - .028), -max(q - .0046, -(t + .0110)))
    cap = max(max(rint2(.0020, r - .0265, t - .0062), -t - .030), -max(abs(r - .0215) - .0012, -(t - .0052))); return min(d, min(bolt, cap))


@J
def paint(a, y, z):
    """0 dark lacquer, 1 diamond cut, 2 bolt, 3 gold ring of the cap."""
    r, u, v = fold(y, z); t = a - face(r)
    if r < .0300: return 3 if abs(r - .0215) < .0030 and t > .0030 else 0
    if (u - .0485) ** 2 + v * v < .0100 ** 2: return 2
    if r > RR - .0085: return 1 if a > -.0035 else 0
    b = blade(u, v, r); return 1 if r > .126 and -.0052 < b < -.0014 and t > -.0062 else 0


@J
def line1(a, y, z): r, u, v = fold(y, z); return max(max(blade(u, v, r) + .0014, face(r) - .0062 - a), .126 - r)      # borders of the cut edge
@J
def line2(a, y, z): r, u, v = fold(y, z); return max(max(blade(u, v, r) + .0052, face(r) - .0062 - a), .126 - r)
@J
def line3(a, y, z): return max(RR - .0085 - math.sqrt(y * y + z * z), -.0035 - a)
@J
def line4(a, y, z): r = math.sqrt(y * y + z * z); return max(abs(r - .0215) - .0030, face(r) + .0030 - a)
