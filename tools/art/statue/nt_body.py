# Seated body of the statue: mannequin, simulated robe, belt, hands, seat. Metres, y up, z front.
import sys, os, time; sys.path[:0] = [os.path.dirname(os.path.abspath(__file__)), os.path.dirname(os.path.dirname(os.path.abspath(__file__)))]
import numpy as np
from sdf import *

SEAT = .47
ARMS = {  # shoulder, elbow, wrist
    -1: np.array([(-.235, 1.170, -.070), (-.385, .905, -.030), (-.262, .757, .270)]),
    +1: np.array([(.235, 1.170, -.070), (.375, .890, .005), (.190, .775, .275)]),
}
KNEE = {-1: (-.245, .575, .425), 1: (.245, .575, .425)}
ANKLE = {-1: (-.250, .110, .435), 1: (.250, .110, .435)}

def seat(p):
    d = box(p, (0, SEAT / 2, -.130), (.330, SEAT / 2, .250), .018)
    return d

def limbs(p, fat=0.):
    d = capsule(p, (-.205, 1.170, -.075), (.205, 1.170, -.075), .070 + fat)
    d = smin(d, ell(p, (0, 1.02, -.060), (.185 + fat, .200, .130 + fat)), .08)
    d = smin(d, ell(p, (0, .80, -.045), (.170 + fat, .190, .140 + fat)), .08)
    d = smin(d, ell(p, (0, .610, -.080), (.205 + fat, .135, .170 + fat)), .08)
    d = smin(d, capsule(p, (0, 1.17, -.07), (0, 1.34, -.045), .062 + fat * .5), .05)
    for s in (-1, 1):
        d = smin(d, capsule(p, (s * .105, .585, -.04), KNEE[s], .092 + fat, .080 + fat), .05)
        d = smin(d, capsule(p, KNEE[s], ANKLE[s], .078 + fat, .056 + fat), .02)
    return d

def arms(p, fat=0.):
    d = None
    for s, A in ARMS.items():
        e = smin(capsule(p, A[0], A[1], .064 + fat, .050 + fat), capsule(p, A[1], A[2], .050 + fat, .034 + fat), .02)
        d = e if d is None else np.minimum(d, e)
    return d

def boots(p):
    """Court boots: thick layered soles, lifted cloud toes."""
    d = None
    for s in (-1, 1):
        q = loc(p, (s * .255, 0, .455), euler(0, s * 8, 0)); x, y, z = q
        up = np.clip((z - F(.07)) / F(.13), 0, 1) ** 2 * F(.034)
        w = F(.046) + F(.007) * step(-.03, .07, z) - F(.016) * step(.10, .185, z)
        body_ = capsule(q, (0, .062, -.03), (0, .060, .090), .046, .044)
        body_ = smin(body_, ell((x, y - up, z), (0, .054, .118), (.047, .034, .068)), .03)
        body_ = smin(body_, capsule(q, (0, .06, -.03), (0, .21, -.015), .052, .062), .04)
        seam = np.abs(x) / F(.0016)
        body_ = body_ - F(.0016) * np.exp(-seam * seam) * (z > .03) * (y > .05)
        a = np.abs(x) - w + F(.012); c = np.maximum(-(z + F(.075)), z - F(.185)) + F(.012)
        plan = length(np.maximum(a, 0), np.maximum(c, 0)) + np.minimum(np.maximum(a, c), 0) - F(.012)
        yy = y - up
        sole = smax(plan, np.abs(yy - F(.015)) - F(.015), .004)
        sole = sole + F(.0012) * np.sin(yy * F(900)) * (np.abs(yy - F(.015)) < .012)
        body_ = smax(body_, F(.022) - yy, .004)
        curl = tube(q, [(-.030, .070, .150), (-.012, .086, .168), (0, .091, .172), (.012, .086, .168), (.030, .070, .150)], [.0030, .0046, .0052, .0046, .0030], 12)
        e = smin(np.minimum(body_, sole), curl, .006)
        d = e if d is None else np.minimum(d, e)
    return d

def robe0(p):
    """Loose garment the simulation starts from."""
    x, y, z = p
    d = limbs(p, .040)
    d = smin(d, ell(p, (0, .72, -.09), (.270, .19, .200)), .10)
    d = smin(d, box(p, (0, .575, .175), (.345, .097, .325), .090), .09)
    t = np.clip((F(.60) - y) / F(.60), 0, 1)
    back = z < F(.02)
    hx, hz = F(.345) + F(.095) * t, np.where(back, F(.420) + F(.050) * t, F(.440) + F(.090) * t)
    a = np.abs(x) - hx + F(.13); b = np.abs(z - F(.045)) - hz + F(.13)
    side = length(np.maximum(a, 0), np.maximum(b, 0)) + np.minimum(np.maximum(a, b), 0) - F(.13)
    ang = np.arctan2(x, z - F(.045))
    side = side + F(.024) * t * np.sin(ang * F(15) + F(1.7) * np.sin(ang * 3 + F(.6)))
    return smin(d, smax(side, y - F(.60), .08), .06)

def sleeve0(p):
    d = None
    for s, A in ARMS.items():
        g = np.array([s * .90, -.36, -.10 if s < 0 else .02]); g /= np.linalg.norm(g)
        for i in range(19):
            t = i / 18
            c = A[0] + (A[1] - A[0]) * (t / .46) if t < .46 else A[1] + (A[2] + (A[2] - A[1]) * .16 - A[1]) * ((t - .46) / .54)
            L = .345 * np.clip((t - .05) / .80, 0, 1) ** .9
            e = capsule(p, c, c + g * L, .096 - .036 * t, .046)
            d = e if d is None else smin(d, e, .045)
    return d

def sleeve_end(v):
    """Positive beyond the cuff opening."""
    out = np.full(len(v), -1.)
    for s, A in ARMS.items():
        n = A[2] - A[1]; n = n / np.linalg.norm(n)
        k = v[:, 0] * s > 0
        out[k] = ((v - A[2]) @ n)[k] + (.030 if s < 0 else .010)
    return out

def hands_block(p):
    """Coarse hands for the cloth to rest on."""
    a = ell(p, (-.250, .722, .340), (.046, .024, .070), euler(24, 0, 0))
    b = ell(p, (.150, .775, .345), (.050, .045, .055))
    return np.minimum(a, b)

def body(p):
    return np.minimum(np.minimum(np.minimum(limbs(p), arms(p)), np.minimum(seat(p), boots(p))), hands_block(p))

def drop_faces(v, q, keep):
    k = keep[q].all(1); q = q[k]
    used = np.zeros(len(v), bool); used[q.ravel()] = True
    idx = np.cumsum(used) - 1
    return v[used], idx[q]
