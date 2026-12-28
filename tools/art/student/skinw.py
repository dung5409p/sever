# Bone weights by diffusion: hard labels on an even mesh, then relaxed along its edges.
from st_body import *
BONES = ['pelvis', 'torso', 'head', 'arm_r', 'fore_r', 'hand_r', 'arm_l', 'fore_l', 'hand_l', 'thigh_r', 'calf_r', 'foot_r', 'thigh_l', 'calf_l', 'foot_l', 'flap_fr', 'flap_fl', 'flap_br', 'flap_bl', 'hair',
         'fin1_r', 'fin2_r', 'fin3_r', 'thu1_r', 'thu2_r', 'fin1_l', 'fin2_l', 'fin3_l', 'thu1_l', 'thu2_l', 'hem_fr', 'hem_fl', 'hem_br', 'hem_bl']
B = {k: i for i, k in enumerate(BONES)}
def edges(q):
    n = q.shape[1]; e = np.concatenate([q[:, [i, (i + 1) % n]] for i in range(n)]); return np.unique(np.sort(e, 1), axis=0)
def diffuse(v, q, W, sigma):
    """Relax weights W (n,k) over the mesh so a step becomes a ramp of about 4 sigma."""
    e = edges(q); N = len(v); deg = np.bincount(e.ravel(), minlength=N).clip(1)[:, None]; h = np.linalg.norm(v[e[:, 0]] - v[e[:, 1]], axis=1).mean()
    for _ in range(int(round((sigma / h) ** 2 / .42)) + 1):
        A = np.zeros_like(W)
        for j in range(W.shape[1]): A[:, j] = np.bincount(e[:, 0], W[e[:, 1], j], N) + np.bincount(e[:, 1], W[e[:, 0], j], N)
        W = W * .2 + A / deg * .8
    return W
def ramp(a, b, v): t = np.clip((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)
def bend(v, k, up, mid, low):
    """True past the plane that halves the angle at joint `mid`."""
    a = J[mid] - J[up]; b = J[low] - J[mid]; n = a / np.linalg.norm(a) + b / np.linalg.norm(b); return (v - J[mid]) @ n > 0
def arm_line(y):
    """How far from the middle a sleeve starts, at each height: between the sleeve and the side of the coat."""
    return np.interp(y, [.60, .70, .80, .84, .87, .90, .93, .95], [.230, .205, .182, .172, .166, .158, .150, .147])
def label_top(v, flaps=False, waist=(.770, .885)):
    W = np.zeros((len(v), len(BONES))); x, y, z = v.T; t = ramp(*waist, y)
    armed = np.zeros(len(v), bool)
    for s, k in ((-1, 'r'), (1, 'l')):
        a = (x * s > arm_line(y)) & (y > .55); f = a & bend(v, k, 'arm_' + k, 'fore_' + k, 'hand_' + k); W[a & ~f, B['arm_' + k]] = 1; W[f, B['fore_' + k]] = 1; armed |= a
    W[~armed, B['torso']] = t[~armed]; W[~armed, B['pelvis']] = 1 - t[~armed]
    return W
def add_flaps(v, W, top=.745, low=.600, most=.85):
    """Give the free hem to the four flap bones that ride on the thighs."""
    x, y, z = v.T; f = ramp(top, low, y) * most * (W[:, B['pelvis']] + W[:, B['torso']]); W[:, B['pelvis']] *= 1 - ramp(top, low, y) * most; W[:, B['torso']] *= 1 - ramp(top, low, y) * most
    l = ramp(-.055, .055, x); fr = ramp(-.050, .050, z)
    for k, w in (('flap_fr', fr * (1 - l)), ('flap_fl', fr * l), ('flap_br', (1 - fr) * (1 - l)), ('flap_bl', (1 - fr) * l)): W[:, B[k]] += f * w
    return W
def add_panels(v, W, top=.780, low=.640, knee=.345):
    """Long front and back panels: flap bones down to the knee, hem bones below it."""
    x, y, z = v.T; trunk = [B['pelvis'], B['torso']]; f = ramp(top, low, y); W = W.copy(); share = W[:, trunk].sum(1); W[:, trunk] *= (1 - f)[:, None]; f = f * share; l = ramp(-.050, .050, x); fr = z > 0; h = ramp(knee + .05, knee - .05, y)
    for a, side in (('f', fr), ('b', ~fr)):
        for b, w in (('r', 1 - l), ('l', l)): W[:, B['flap_' + a + b]] += f * side * w * (1 - h); W[:, B['hem_' + a + b]] += f * side * w * h
    return W
def label_legs(v):
    W = np.zeros((len(v), len(BONES))); x, y, z = v.T; line = .628 + .075 * np.clip(np.abs(x) / .12, 0, 1.2) - .012 * (z < 0); leg = y < line
    W[~leg, B['pelvis']] = 1
    for s, k in ((-1, 'r'), (1, 'l')):
        a = leg & (x * s >= 0); c = a & bend(v, k, 'thigh_' + k, 'calf_' + k, 'foot_' + k); W[a & ~c, B['thigh_' + k]] = 1; W[c, B['calf_' + k]] = 1
    return W
def top4(W):
    i = np.argsort(-W, 1)[:, :4]; w = np.take_along_axis(W, i, 1); w[w < .02] = 0; w /= w.sum(1, keepdims=True); i[w == 0] = 0
    q = np.floor(w * 255).astype(int); q[np.arange(len(q)), np.argmax(q, 1)] += 255 - q.sum(1); return i.astype(np.uint8), q.astype(np.uint8)
