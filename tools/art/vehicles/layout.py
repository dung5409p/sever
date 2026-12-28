# Shared atlas layout: every car owns a horizontal block of a 2048 atlas.
from car import *
A, S = 2048, 286.          # atlas size, texels per metre
ORDER = ('sedan', 'suv', 'hatch')
WHEEL_PX = dict(sedan=324, suv=300, hatch=252)
RIM = dict(sedan=(.205, 5), suv=(.240, 6), hatch=(.187, 7))
PLATES = dict(sedan=('17A', '286.19'), suv=('17A', '552.68'), hatch=('17A', '073.45'))
OVER = .022
SWATCH = ('paint', 'black', 'chrome', 'glass', 'rubber', 'silver', 'under', 'mirror')


def extents(c):
    y0 = float(c.B(np.array([0.]))[0]) - .03; top = float(c.R(np.linspace(-1, 0, 50)).max()) + .03
    z1 = float(c.ZF(np.linspace(.2, 1, 80)).max()) + .02; z0 = float(c.ZR(np.linspace(.2, 1, 80)).min()) - .02
    return y0, top, z0, z1, c.hw + .03


def charts():
    """name -> dict(chart -> (px x0, y0 from the top, w, h, u-origin, v-origin)); u right, v up, metres."""
    out = {}; row = 2
    for n in ORDER:
        c = Car(**SPECS[n]); y0, top, z0, z1, hw = extents(c); px = lambda m: int(np.ceil(m * S))
        w, hs, ht = px(z1 - z0), px(top - y0), px(hw); b = {}
        e = -OVER; ht += px(OVER); b['side'] = (2, row, w, hs, z0, y0); b['top'] = (2, row + hs + 4, w, ht, z0, e)      # charts run past the mirror plane: no seam on the centre line
        fx = 2 + w + 6; fh = px(1.02 if n == 'suv' else .86); rtop = dict(sedan=1.17, suv=1.70, hatch=1.50)[n]; rh = px(rtop - y0)
        fw = px(hw + OVER); b['front'] = (fx, row, fw, fh, e, y0); b['rear'] = (fx + fw + 4, row, fw, rh, e, y0)
        ry = row + max(fh, rh) + 6; k = WHEEL_PX[n]; b['wheel'] = (fx, ry, k, k, -c.r - .006, -c.r - .006); b['wheel_s'] = k / (2 * c.r + .012)
        sx = fx + k + 6; b['plate_f'] = (sx, ry, 258, 60, 0, 0); b['plate_r'] = (sx, ry + 66, 160, 82, 0, 0); b['tread'] = (sx + 168, ry + 66, 64, 64, 0, 0)
        for i, q in enumerate(SWATCH): b['sw_' + q] = (sx + (i % 8) * 26, ry + 154, 22, 22, 0, 0)
        b['row'] = (row, hs + 4 + ht); out[n] = b; row += hs + 4 + ht + 6
    out['height'] = row
    return out


def uv_of(rect, u, v, s=S):
    x0, y0, w, h, u0, v0 = rect
    return np.column_stack([(x0 + (u - u0) * s) / A, 1 - (y0 + h - (v - v0) * s) / A])


def rim_field(n, r_tyre):
    """Alloy wheel in wheel space: a = outward axis, (y, z) = wheel plane, outer lip at a = 0."""
    Rr, k = RIM[n]

    def f(p):
        a, y, z = p; r = length(y, z); ph = np.arctan2(z, y); seg = F(2 * np.pi / k); loc_ = (ph + seg / 2) % seg - seg / 2
        t = r / F(Rr); face = F(-.010) - F(.030) * (1 - np.clip(t, 0, 1) ** 2)
        lip = length(np.maximum(np.abs(r - F(Rr - .002)) - F(.008), 0), np.maximum(np.abs(a + F(.026)) - F(.024), 0)) - F(.004)
        if n == 'sedan':    # five twin spokes
            off = np.abs(loc_) - F(.115) - F(.085) * t; w = F(.0125) + F(.006) * t
        elif n == 'suv':    # six flared spokes with a slot
            off = np.abs(loc_) - F(.0); w = F(.017) + F(.024) * np.clip(t - .25, 0, 1)
        else:               # seven slim spokes
            off = np.abs(loc_) - F(.0); w = F(.0145) + F(.010) * np.clip(t - .3, 0, 1)
        across = np.abs(r * np.sin(off)) - w
        if n == 'suv': across = np.maximum(across, -(np.maximum(np.abs(r * np.sin(loc_)) - F(.010) * np.clip((t - .42) * 4, 0, 1), F(.45) - t)))
        spoke = smax(smax(across, np.maximum(a - face, face - F(.026) - a), .010), r - F(Rr), .002)
        hub = rint(.008, r - F(.050), a - face, face - F(.03) - a); cap = rint(.005, r - F(.027), a - (face + F(.008)), face - F(.02) - a)
        d = smin(smin(spoke, lip, .012), hub, .014); an = (ph + F(np.pi / 5)) % F(2 * np.pi / 5) - F(np.pi / 5)
        lug = np.maximum(length(r * np.cos(an) - F(.037), r * np.sin(an)) - F(.0065), -(a - face + F(.012)))
        return np.minimum(np.maximum(d, -lug), cap)
    return f


def tyre_profile(c):
    Rr = RIM[c.name][0]; R0, w = c.r, c.tw; m = (Rr + R0) / 2
    return [(-.006, Rr + .000), (.004, Rr + .012), (.0125, m), (.006, R0 - .022), (-.008, R0 - .006), (-.026, R0), (-w + .026, R0), (-w + .006, R0 - .008), (-w, m), (-w + .01, Rr)]


def tyre_field(c):
    P = tyre_profile(c)

    def f(p):
        a, y, z = p; r = length(y, z); poly = [(q[0], q[1]) for q in P]; from paint import sd_poly
        return sd_poly(a, r, poly)
    return f


def wheel_field(c):
    rim, ty = rim_field(c.name, c.r), tyre_field(c); Rr = RIM[c.name][0]

    def f(p):
        a, y, z = p; r = length(y, z)
        back = np.maximum(a + F(.070), r - F(Rr - .008)); drum = np.maximum(np.maximum(a + F(.058), r - F(Rr * .72)), -(r - F(.055)))
        return np.minimum(np.minimum(rim(p), ty(p)), np.minimum(back, drum))
    return f
