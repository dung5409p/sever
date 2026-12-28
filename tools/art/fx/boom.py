"""Mô phỏng vụ nổ: khí nóng giãn nở, cháy, nguội thành khói. Xuất ba kênh nhiệt / sáng / đặc cho từng khung."""
import numpy as np, numba as nb, scipy.fft as sf, scipy.ndimage as nd, sys, time
from numba import njit, prange
N = int(sys.argv[2]) if len(sys.argv) > 2 else 144
OUT = sys.argv[1]
SEED = int(sys.argv[3]) if len(sys.argv) > 3 else 3
MODE = sys.argv[4] if len(sys.argv) > 4 else 'boom'     # boom | puff
FR = 64
L = 6.4 if MODE == 'boom' else 2.6
h = L / N
DT = (1.7 if MODE == 'boom' else 1.6) / FR
SUB = 3
EXPAND = float(sys.argv[5]) if len(sys.argv) > 5 else 1.7
rng = np.random.default_rng(SEED)

@njit(inline='always', cache=True)
def tri(f, x, y, z, n):
    x = min(max(x, 0.0), n - 1.001); y = min(max(y, 0.0), n - 1.001); z = min(max(z, 0.0), n - 1.001)
    i = int(x); j = int(y); k = int(z); a = x - i; b = y - j; c = z - k
    return ((f[i, j, k] * (1 - c) + f[i, j, k + 1] * c) * (1 - b) + (f[i, j + 1, k] * (1 - c) + f[i, j + 1, k + 1] * c) * b) * (1 - a) + \
           ((f[i + 1, j, k] * (1 - c) + f[i + 1, j, k + 1] * c) * (1 - b) + (f[i + 1, j + 1, k] * (1 - c) + f[i + 1, j + 1, k + 1] * c) * b) * a

@njit(parallel=True, fastmath=True, cache=True)
def advect(f, u, v, w, s, ox, oy, oz, out):
    # f nằm lệch (ox,oy,oz) so với tâm ô; u,v,w là vận tốc tại tâm ô
    n = f.shape[0]
    for i in prange(n):
        for j in range(n):
            for k in range(n):
                X = i + ox; Y = j + oy; Z = k + oz
                x = X - .5 * s * tri(u, X, Y, Z, n); y = Y - .5 * s * tri(v, X, Y, Z, n); z = Z - .5 * s * tri(w, X, Y, Z, n)
                out[i, j, k] = tri(f, X - s * tri(u, x, y, z, n) - ox, Y - s * tri(v, x, y, z, n) - oy, Z - s * tri(w, x, y, z, n) - oz, n)

@njit(parallel=True, fastmath=True, cache=True)
def correct(f, fwd, back, u, v, w, s, ox, oy, oz, out):
    n = f.shape[0]
    for i in prange(n):
        for j in range(n):
            for k in range(n):
                X = i + ox; Y = j + oy; Z = k + oz
                x = min(max(X - s * tri(u, X, Y, Z, n) - ox, 0.0), n - 1.001); y = min(max(Y - s * tri(v, X, Y, Z, n) - oy, 0.0), n - 1.001); z = min(max(Z - s * tri(w, X, Y, Z, n) - oz, 0.0), n - 1.001)
                a = int(x); b = int(y); c = int(z); lo = 1e9; hi = -1e9
                for p in range(2):
                    for q in range(2):
                        for r in range(2):
                            t = f[a + p, b + q, c + r]; lo = min(lo, t); hi = max(hi, t)
                out[i, j, k] = min(max(fwd[i, j, k] + .5 * (f[i, j, k] - back[i, j, k]), lo), hi)

A, B = np.zeros((N,) * 3, 'f4'), np.zeros((N,) * 3, 'f4')
def move(f, c, s, o=(0., 0., 0.), sharp=True):
    advect(f, *c, s, *o, A)
    if not sharp: return A.copy()
    advect(A, *c, -s, *o, B)
    out = np.empty_like(f); correct(f, A, B, *c, s, *o, out); return out

def centre(u, v, w):
    up = np.empty_like(u); up[:-1] = u[1:]; up[-1] = 0; vp = np.empty_like(v); vp[:, :-1] = v[:, 1:]; vp[:, -1] = 0; wp = np.empty_like(w); wp[:, :, :-1] = w[:, :, 1:]; wp[:, :, -1] = 0
    return (.5 * (u + up)).astype('f4'), (.5 * (v + vp)).astype('f4'), (.5 * (w + wp)).astype('f4')

@njit(parallel=True, fastmath=True, cache=True)
def diverge(u, v, w, h, d):
    n = u.shape[0]
    for i in prange(n):
        for j in range(n):
            for k in range(n):
                d[i, j, k] = ((u[i + 1, j, k] if i < n - 1 else 0.) - (u[i, j, k] if i else 0.) + (v[i, j + 1, k] if j < n - 1 else 0.) - (v[i, j, k] if j else 0.) + (w[i, j, k + 1] if k < n - 1 else 0.) - (w[i, j, k] if k else 0.)) / h

@njit(parallel=True, fastmath=True, cache=True)
def project(u, v, w, p, h):
    n = u.shape[0]
    for i in prange(n):
        for j in range(n):
            for k in range(n):
                u[i, j, k] = u[i, j, k] - (p[i, j, k] - p[i - 1, j, k]) / h if i else 0.
                v[i, j, k] = v[i, j, k] - (p[i, j, k] - p[i, j - 1, k]) / h if j else 0.
                w[i, j, k] = w[i, j, k] - (p[i, j, k] - p[i, j, k - 1]) / h if k else 0.

@njit(parallel=True, fastmath=True, cache=True)
def confine(u, v, w, eps, h):
    n = u.shape[0]
    cx = np.zeros_like(u); cy = np.zeros_like(u); cz = np.zeros_like(u); m = np.zeros_like(u)
    for i in prange(1, n - 1):
        for j in range(1, n - 1):
            for k in range(1, n - 1):
                x = (w[i, j + 1, k] - w[i, j - 1, k] - v[i, j, k + 1] + v[i, j, k - 1]); y = (u[i, j, k + 1] - u[i, j, k - 1] - w[i + 1, j, k] + w[i - 1, j, k]); z = (v[i + 1, j, k] - v[i - 1, j, k] - u[i, j + 1, k] + u[i, j - 1, k])
                cx[i, j, k] = x; cy[i, j, k] = y; cz[i, j, k] = z; m[i, j, k] = np.sqrt(x * x + y * y + z * z)
    for i in prange(2, n - 2):
        for j in range(2, n - 2):
            for k in range(2, n - 2):
                gx = m[i + 1, j, k] - m[i - 1, j, k]; gy = m[i, j + 1, k] - m[i, j - 1, k]; gz = m[i, j, k + 1] - m[i, j, k - 1]
                g = np.sqrt(gx * gx + gy * gy + gz * gz) + 1e-4; gx /= g; gy /= g; gz /= g
                u[i, j, k] += eps * (gy * cz[i, j, k] - gz * cy[i, j, k]); v[i, j, k] += eps * (gz * cx[i, j, k] - gx * cz[i, j, k]); w[i, j, k] += eps * (gx * cy[i, j, k] - gy * cx[i, j, k])

# Poisson bằng DCT
q = np.arange(N); lam = (2 * np.cos(np.pi * q / N) - 2) / h ** 2
LAP = (lam[:, None, None] + lam[None, :, None] + lam[None, None, :]).astype('f4'); LAP[0, 0, 0] = 1
def solve(d):
    s = sf.dctn(d, type=2, workers=-1, overwrite_x=True); s /= LAP; s[0, 0, 0] = 0
    return sf.idctn(s, type=2, workers=-1, overwrite_x=True).astype('f4')

def noise(scale, seed):
    r = np.random.default_rng(seed); out = np.zeros((N,) * 3, 'f4'); amp = 1; tot = 0
    for o in range(4):
        m = max(3, int(scale * 2 ** o) + 1); g = r.standard_normal((m,) * 3).astype('f4')
        out += amp * nd.zoom(g, N / m, order=1, mode='nearest', grid_mode=True)[:N, :N, :N]; tot += amp * amp; amp *= .55
    return out / np.sqrt(tot)

X, Y, Z = np.meshgrid(*(((np.arange(N) + .5) * h - np.array(c)) for c in (L / 2, 0, L / 2)), indexing='ij')
X, Y, Z = (a.astype('f4') for a in (X, Y, Z))
u, v, w = (np.zeros((N,) * 3, 'f4') for _ in range(3)); T = np.zeros_like(u); S = np.zeros_like(u); F = np.zeros_like(u)
n1, n2 = noise(9, SEED), noise(5, SEED + 1)
if MODE == 'boom':
    y0 = .50; r = np.sqrt(X * X + ((Y - y0) * 1.12) ** 2 + Z * Z) + 1e-4
    n3, n4 = noise(17, SEED + 2), noise(4, SEED + 3)
    # Lõi thuốc nổ: cầu sần sùi, chỗ dày chỗ mỏng để lửa và muội xen nhau
    F = np.clip((.62 + .20 * n4 + .15 * n1 + .07 * n3 - r) / .12, 0, 1) * np.clip(1 + .75 * n1 + .4 * n3, .15, 2)
    # Ngòi lửa văng ra quanh nửa cầu trên
    for q0 in range(26):
        a = q0 * 2.39996 + rng.uniform(-.3, .3); e = np.arcsin(rng.uniform(.06, .97)); dr = np.array([np.cos(a) * np.cos(e), np.sin(e), np.sin(a) * np.cos(e)]); at = dr * rng.uniform(.45, .80) + np.array([0, y0, 0]); rad = rng.uniform(.07, .15)
        q1 = np.sqrt((X - at[0]) ** 2 + (Y - at[1]) ** 2 + (Z - at[2]) ** 2); b = np.clip((rad * (1 + .5 * n1 + .3 * n3) - q1) / .05, 0, 1); F = np.maximum(F, b * rng.uniform(.8, 1.7))
        sp = rng.uniform(9, 21); u += b * dr[0] * sp; v += b * dr[1] * sp; w += b * dr[2] * sp
    F = np.clip(F, 0, 2.0).astype('f4'); T = np.clip(F * 3, 0, 1).astype('f4')
    near = np.clip(1.5 - r, 0, 1); sp = 9.0 * near * np.clip(1 + .55 * n4 + .35 * n1, .1, 2.2); u += X / r * sp; v += np.maximum(-.2, (Y - y0) / r) * sp; w += Z / r * sp
    # Rối: xoáy nhiều cỡ, để viền khói cuộn như súp lơ
    for sc, am in ((6, 3.4), (13, 2.6)):
        p1, p2, p3 = (noise(sc, SEED * 7 + sc + i) for i in range(3)); g = lambda f, ax: np.gradient(f, axis=ax) * N / sc / 5
        u += am * near * (g(p3, 1) - g(p2, 2)); v += am * near * (g(p1, 2) - g(p3, 0)); w += am * near * (g(p2, 0) - g(p1, 1))
else:
    y0 = 1.15; r = np.sqrt(X * X + (Y - y0) ** 2 + Z * Z) + 1e-4
    S = np.clip((.36 + .10 * n1 + .05 * n2 - r) / .10, 0, 1).astype('f4')
    sp = 1.5 * np.clip(.7 - r, 0, 1); u += X / r * sp + .45 * n2 * (r < .55); v += (Y - y0) / r * sp + .45 * np.roll(n2, 31, 0) * (r < .55); w += Z / r * sp + .45 * np.roll(n2, 47, 2) * (r < .55)
u, v, w = u.astype('f4'), v.astype('f4'), w.astype('f4')

@njit(inline='always', cache=True)
def wrap(V, x, y, z):
    m = V.shape[0]; x = (x % 1.0) * m; y = (y % 1.0) * m; z = (z % 1.0) * m
    i = int(x) % m; j = int(y) % m; k = int(z) % m; a = x - int(x); b = y - int(y); c = z - int(z); i1 = (i + 1) % m; j1 = (j + 1) % m; k1 = (k + 1) % m
    return ((V[i, j, k] * (1 - c) + V[i, j, k1] * c) * (1 - b) + (V[i, j1, k] * (1 - c) + V[i, j1, k1] * c) * b) * (1 - a) + ((V[i1, j, k] * (1 - c) + V[i1, j, k1] * c) * (1 - b) + (V[i1, j1, k] * (1 - c) + V[i1, j1, k1] * c) * b) * a

@njit(parallel=True, fastmath=True, cache=True)
def render(S, T, P1, P2, P3, V, dw, res, elev, lx, ly, lz, ks, half, cy, h, L, fire):
    n = S.shape[0]; img = np.zeros((res, res, 3), np.float32)
    ce, se = np.cos(elev), np.sin(elev); st = h * .85; steps = int(L * 1.35 / st); ls = h * 2.2
    for py in prange(res):
        for px in range(res):
            a = ((px + .5) / res * 2 - 1) * half; b = (1 - (py + .5) / res * 2) * half
            # máy quay nhìn từ +z, chúc xuống elev
            ox = a; oy = cy + b * ce + se * L * .68; oz = -b * se + ce * L * .68
            tr = 1.0; E = 0.0; C = 0.0
            for q in range(steps):
                d = q * st; x = (ox + L / 2) / h - .5; y = (oy - se * d) / h - .5; z = (oz - ce * d + L / 2) / h - .5
                if x < 0 or y < 0 or z < 0 or x > n - 1 or y > n - 1 or z > n - 1: continue
                s = tri(S, x, y, z, n); t = tri(T, x, y, z, n)
                if s < .004 and t < .05: continue
                a1 = tri(P1, x, y, z, n); a2 = tri(P2, x, y, z, n); a3 = tri(P3, x, y, z, n)
                g = .60 * wrap(V, a1 * 2.1, a2 * 2.1, a3 * 2.1) + .40 * wrap(V, a1 * 5.3 + .37, a2 * 5.3 + .11, a3 * 5.3 + .73)
                s = max(0.0, s * (1 + dw * 1.25 * g) - dw * .16 * (1 - g) * min(1.0, 2.2 / (s + .5)) * .5); t = t * (1 + dw * .85 * g)
                if fire:
                    e = max(0.0, t - .24); E += tr * e * e * st * fire * (.7 + 2.4 * t)
                if s >= .004:
                    da = 1 - np.exp(-ks * s * st)
                    o = 0.0; gx = x; gy = y; gz = z
                    for m in range(22):
                        gx += lx * ls / h; gy += ly * ls / h; gz += lz * ls / h
                        if gx < 0 or gy < 0 or gz < 0 or gx > n - 1 or gy > n - 1 or gz > n - 1: break
                        o += tri(S, gx, gy, gz, n) * ls
                    sky = 0.0; gy = y
                    for m in range(8):
                        gy += 3.2
                        if gy > n - 1: break
                        sky += tri(S, x, gy, z, n) * 3.2 * h
                    li = .72 * np.exp(-ks * .55 * o) + .10 * np.exp(-ks * .12 * o) + .18 * np.exp(-ks * .35 * sky)
                    C += tr * da * li; tr *= 1 - da
                if tr < .006: break
            al = 1 - tr
            img[py, px, 0] = E; img[py, px, 1] = C / max(al, 1e-4) if al > .002 else 0.0; img[py, px, 2] = al
    return img

l = np.array([-.50, .78, .42]); l /= np.linalg.norm(l)
# Khối nhiễu lặp được 64³, 4 quãng
m = 64; g = np.random.default_rng(SEED + 99).standard_normal((m,) * 3); fq = np.fft.fftn(g); kk = np.fft.fftfreq(m) * m
rad = np.sqrt(kk[:, None, None] ** 2 + kk[None, :, None] ** 2 + kk[None, None, :] ** 2); VOL = np.real(np.fft.ifftn(fq * np.where((rad > 2.5) & (rad < 26), rad ** -1.55, 0))); VOL = np.clip(VOL / VOL.std() * .55, -1.4, 1.4).astype('f4')
P = [((c + o) / L).astype('f4') for c, o in ((X, 0), (Y, 0), (Z, 0))]
boom = MODE == 'boom'
d = np.zeros((N,) * 3, 'f4'); t0 = time.time(); frames = []; SP = 256
for fr in range(FR):
    for sb in range(SUB):
        dt = DT / SUB; s = dt / h; div = None
        if boom:
            burn = np.minimum(F, F * (1 - np.exp(-13.0 * dt))); F -= burn
            T += burn * 2.4; S += burn * 1.5; np.minimum(T, 1.35, out=T)
            div = burn / dt * EXPAND; force = dt * (9.5 * T - .30 * S)
        else: force = dt * .55 * np.minimum(S, 1)
        v[:, 1:] += .5 * (force[:, 1:] + force[:, :-1])
        confine(u, v, w, (.022 if boom else .014), h)
        diverge(u, v, w, h, d)
        if div is not None: d -= div
        p = solve(d.copy()); project(u, v, w, p, h)
        c = centre(u, v, w); drag = np.exp(-dt * (2.4 if boom else 1.5))
        u2, v2, w2 = move(u, c, s, (-.5, 0., 0.)), move(v, c, s, (0., -.5, 0.)), move(w, c, s, (0., 0., -.5))
        T = move(T, c, s); S = move(S, c, s); F = move(F, c, s, sharp=False); P = [move(q1, c, s, sharp=False) for q1 in P]
        u, v, w = (u2 * drag).astype('f4'), (v2 * drag).astype('f4'), (w2 * drag).astype('f4')
        if boom: T = np.maximum(0, T - dt * (1.5 * T * T + .60)); S *= np.exp(-dt * (.25 + 3.2 * max(0, fr / FR - .35) ** 1.5))
        else: S *= np.exp(-dt * .55)
    dw = min(1.45, .40 + fr / 14)
    img = render(S, T, *P, VOL, dw, SP, .21 if boom else 0., l[0], l[1], l[2], 5.2 if boom else 11., 2.45 if boom else L / 2 * .50, 2.08 if boom else 1.24, h, L, 3.0 if boom else 0.)
    frames.append(img)
    if fr % 8 == 0: print(fr, f'{time.time() - t0:.1f}s', 'umax', float(np.abs(v).max()).__round__(1), 'T', float(T.max()).__round__(2), 'S', float(S.max()).__round__(2), 'E', float(img[..., 0].max()).__round__(2), 'wide', float((img[..., 2].max(0) > .1).mean()).__round__(2), flush=True)
np.save(OUT, np.array(frames, 'f4'))
