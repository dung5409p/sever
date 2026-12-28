# What shows through the glass: tub, seats, dash, wheel, and somebody driving.
# The tub is measured like the body; everything else from the seat, which stands UP and FWD of the middle of the car.
import math
from body import AFT, J, line, tab, clip, step, smin, smax, hinge, rint2, rint3, rint4, capsule, shell, outline, poly
SEAT_W = line([(-.1, .200), (.0, .205), (.25, .215), (.42, .238), (.52, .165), (.60, .108), (.68, .096), (.9, .09)], .05)
DX = .345          # the driver sits on the left
UP, FWD = .045, .070


@J
def cavity(x, y, z): return max(max(shell(x, y, z) + .026, .200 - y), max(max(z - 1.48, -.66 - z), abs(x) - .800))
@J
def around(x, y, z): return cavity(abs(x), y + UP, z + FWD + AFT)          # the same, seen from the seat


@J
def seat(x, y, z):
    u = abs(x - DX); a = (y - .315) * .9256 - (z + .345) * .3797; b = (y - .315) * .3797 + (z + .345) * .9256; w = tab(SEAT_W, a); e = step(.10, .185, u)
    back = rint4(.022, u - w, b - .030 - .055 * e * step(.56, .40, a), -b - .040, max(-a - .02, a - .665)); ear = max(max(abs(u - .062) - .030, abs(a - .515) - .016), abs(b) - .2)
    f = z + .10; base = rint4(.022, u - .212, y - .318 - .050 * e - .10 * f * f, .170 - y, abs(f) - .255)
    return min(smax(back, -ear, .008), base)


@J
def dash(x, y, z):
    ax = abs(x); top = y - .752 + .10 * hinge(.62 - z, .02); face = .505 + .28 * abs(y - .655) + .04 * ax - z
    d = rint3(.025, top, face, .555 - y); u = x - DX
    hood = rint4(.020, abs(u) - .150 + .4 * hinge(y - .775, .01), y - .806 - .16 * (z - .56), .700 - y, max(.515 - z, z - .72)); dial = rint3(.004, abs(u) - .118, abs(y - .752) - .036, z - .535)
    tun = rint4(.020, ax - .118 - .03 * step(.2, .5, z), y - .425 - .42 * hinge(z - .22, .10), .14 - y, max(-.36 - z, z - .66)); vent = max(max(abs(ax - .66) - .040, abs(y - .690) - .022), abs(z - .54) - .07)
    return min(max(max(smax(min(d, smax(hood, -dial, .003)), -vent, .004), shell(ax, y + UP, z + FWD + AFT) + .030), max(z - 1.25, ax - .80)), tun)


@J
def wheel(x, y, z):
    u, v, w = x - DX, y - .640, z - .365; a, b = v * .933 + w * .36, w * .933 - v * .36          # b: along the column, away from the driver
    q = max(a, -.128); r = math.sqrt(u * u + q * q); R = .164; d = math.sqrt((r - R) ** 2 + b * b) - .0145 if a > -.128 else math.sqrt((max(abs(u) - .1025, 0.)) ** 2 + (a + .128) ** 2 + b * b) - .0145
    s = rint3(.006, abs(abs(u) - .10) - .058, abs(a - .006) - .016, abs(b - .004) - .007); t = rint3(.006, abs(u) - .022, abs(a + .080) - .050, abs(b - .004) - .007); h = rint3(.010, math.sqrt(u * u + a * a) - .048, abs(b + .004) - .022, abs(a) - 1.)
    col = capsule(x, y, z, DX, .640, .37, DX, .590, .50, .030, .034); return min(min(d, min(s, t)), min(h, col))


@J
def torso(x, y, z):
    u = x - DX; a = abs(u); d = smin(capsule(x, y, z, DX, .385, -.225, DX, .600, -.325, .112, .128), capsule(a, y, z, .060, .655, -.345, .150, .672, -.345, .074, .062), .09)
    return smax(d, abs(z + .30) - .165, .05)
@J
def arms(x, y, z):
    a = abs(x - DX); return smin(capsule(a, y, z, .168, .668, -.335, .218, .520, -.100, .056, .046), capsule(a, y, z, .218, .520, -.100, .170, .650, .262, .044, .034), .03)
@J
def hands(x, y, z):
    a = abs(x - DX); return smin(capsule(a, y, z, .170, .655, .285, .164, .672, .345, .033, .034), capsule(a, y, z, .164, .690, .350, .158, .640, .385, .026, .022), .02)
@J
def legs(x, y, z):
    a = abs(x - DX); return smin(capsule(a, y, z, .072, .375, -.160, .100, .462, .255, .084, .062), capsule(a, y, z, .100, .462, .255, .085, .300, .640, .058, .046), .03)
@J
def helmet(x, y, z):
    u, v, w = x - DX, y - .862, z + .352; k = math.sqrt((u / .124) ** 2 + (v / .138) ** 2 + (w / .152) ** 2); e = (k - 1) * .128 + 0.; chin = capsule(abs(u), v, w, .0, -.070, .105, .080, -.066, .045, .046, .046)
    d = smin(e, chin, .05); d = smax(d, -.128 - v, .02); port = max(max(abs(v - .012) - .046 - .10 * hinge(-w + .02, .02), .015 - w), abs(u) - .2); return smax(d, -max(port, -(d + .010)), .003)
@J
def visor(x, y, z):
    u, v, w = x - DX, y - .862, z + .352; k = math.sqrt((u / .124) ** 2 + (v / .138) ** 2 + (w / .152) ** 2); return max(abs((k - 1) * .128 + .006) - .003, max(abs(v - .012) - .060, .012 - w))
