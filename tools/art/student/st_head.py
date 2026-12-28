# Head of the student in the frame of the head joint (before its .94 scale): y up, z to the face.
from st_parts import *
HS = .94
EYE = (.0800, .2180)                                      # eye centre (x, y)
#        y     half width  front   back
PROFILE = [(.4990, .004, -.022, -.030), (.4960, .040, .020, -.066), (.4860, .078, .055, -.103), (.4660, .118, .094, -.142), (.4320, .157, .131, -.181), (.3820, .190, .161, -.211), (.3220, .210, .181, -.227),
           (.2620, .2170, .1895, -.228), (.2100, .2145, .1905, -.219), (.1620, .2010, .1885, -.200), (.1180, .1800, .1840, -.170), (.0800, .1520, .1765, -.128), (.0490, .1200, .1650, -.080), (.0260, .0850, .1490, -.032), (.0110, .0530, .1290, .016), (.0030, .0180, .1000, .062)]
def rows(female):
    R = []
    for y, a, f, b in PROFILE:
        if female:                                        # softer, shorter jaw and a smaller chin
            t = float(np.clip((.17 - y) / .15, 0, 1)); a = a * (1 - .075 * t); f -= .006 * t; y = y + .006 * t
        R.append((y, a, (f - b) / 2, (f + b) / 2, 2.0 + .28 * math.exp(-((y - .21) / .13) ** 2)))
    return R
_ROWS = {f: rows(f) for f in (False, True)}

def skull(q, female=False):
    d = stack(q, _ROWS[female], .006, .95)
    # cheeks: a soft fullness under the eyes
    a = np.minimum(ell(q, (.0900, .1360, .1080), (.0680, .0600, .0640)), ell(q, (-.0900, .1360, .1080), (.0680, .0600, .0640))); x, y, z = q
    return smin(d, a + F(.05) * step(.050, .0, np.abs(x)), .080)
def features(q, d, female=False):
    x, y, z = mirror(q); q = (x, y, z)
    d = d + F(.0075) * np.exp(-((x - F(EYE[0] - .004)) / F(.052)) ** 2 - ((y - F(EYE[1] + .010)) / F(.040)) ** 2) * (z > 0)      # shallow sockets
    d = d - F(.0042) * np.exp(-((x - F(EYE[0])) / F(.031)) ** 2 - ((y - F(EYE[1] - .004)) / F(.030)) ** 2) * (z > 0)            # the eye rounds forward again
    d = smin(d, capsule(q, (0, .214, .1800), (0, .1660, .1940), .0050, .0072), .034)
    d = smin(d, ell(q, (0, .1585, .1930), (.0125, .0098, .0105)), .020)
    lip = .1050
    d = d - F(.0030) * np.exp(-(x / F(.026)) ** 2 - ((y - F(lip + .0065)) / F(.0062)) ** 2) * (z > 0) - F(.0040) * np.exp(-(x / F(.020)) ** 2 - ((y - F(lip - .0085)) / F(.0070)) ** 2) * (z > 0)
    d = d + F(.0036) * np.exp(-(x / F(.030)) ** 4 - ((y - F(lip) - F(2.2) * x * x) / F(.0030)) ** 2) * (z > 0)
    return d
def head(q, female=False): return features(q, skull(q, female), female)
def ear(q, s=1):
    """Left ear (x > 0): shell, rim and lobe."""
    c = (.2130, .1960, -.0160); R = euler(ry=-24, rz=-7); p = loc(q, c, R)
    d = ell(p, (0, 0, 0), (.0115, .0415, .0265)); d = smin(d, ell(p, (-.0010, -.0325, .0065), (.0092, .0145, .0125)), .012)
    d = smin(d, torus(p, (.0045, .0045, -.0010), .0280, .0050, euler(rz=90), squash=.62), .006)
    d = smax(d, -ell(p, (.0130, .0010, .0040), (.0095, .0215, .0115)), .006); return smin(d, ell(p, (.0045, -.0060, .0180), (.0052, .0085, .0052)), .005)
def headears(q, female=False):
    x, y, z = q; e = ear((np.abs(x), y, z)); return smin(head(q, female), e, .012)
