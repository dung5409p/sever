# Fields -> lattice samples (numba), for the Blender side to polygonise. python grid.py out.npz
import sys, time
import numpy as np
from numba import njit, prange
import body as B, inside as I, rim as W


@njit(fastmath=True)
def skin(x, y, z): return B.shell(x, y, z) + .0030
@njit(fastmath=True)
def tub(x, y, z): return I.cavity(x, y, z)
@njit(fastmath=True)
def seats(x, y, z): return min(I.seat(x, y, z), I.seat(-x, y, z))


# name: field, low corner, high corner, voxel, triangles, mirrored half?
# The car itself is measured from the middle of the wheelbase, the cabin (seats to visor) from the seat (see inside.py).
PARTS = dict(
    body=(B.body, (-.024, .05, -2.34), (1.05, 1.17, 2.58), .0036, 56000, True),
    lens=(skin, (.53, .46, 1.78), (.85, .71, 2.25), .0040, 700, False),
    splitter=(B.splitter, (-.024, .05, 1.68), (1.02, .45, 2.58), .0028, 3600, True),
    skirt=(B.skirt, (.58, .06, -1.00), (1.03, .14, 1.00), .0028, 1500, False),
    diffuser=(B.diffuser, (-.024, .08, -2.26), (.97, .48, -1.46), .0028, 4200, True),
    wing=(B.wing, (-.024, .76, -2.36), (.74, 1.14, -2.00), .0024, 4200, True),
    mirror=(B.mirror_head, (.82, .77, .71), (1.08, .94, .90), .0018, 1700, False),
    arm=(B.mirror_arm, (.85, .66, .66), (.95, .85, .86), .0022, 420, False),
    wiper=(B.wiper, (.04, .74, 1.27), (.66, .88, 1.60), .0016, 900, False),
    rim=(W.rim, (-.090, -.256, -.256), (.030, .256, .256), .0018, 9000, False),
    exhaust=(B.exhaust, (-.024, .24, -2.32), (.27, .39, -1.94), .0020, 700, True),
    slats=(B.slats, (-.024, .74, -1.90), (.47, 1.12, -.78), .0030, 2800, True),
    tub=(tub, (-.024, .17, -.72), (.86, 1.14, 1.52), .0070, 2800, True),
    seats=(seats, (-.62, .14, -.68), (.62, 1.00, .22), .0060, 5200, False),
    dash=(I.dash, (-.90, .12, -.42), (.90, .88, 1.34), .0060, 4400, False),
    steer=(I.wheel, (.12, .44, .26), (.57, .84, .54), .0034, 2200, False),
    torso=(I.torso, (.06, .22, -.54), (.63, .80, -.06), .0060, 1100, False),
    arms=(I.arms, (.04, .42, -.44), (.65, .78, .34), .0050, 1100, False),
    hands=(I.hands, (.12, .58, .22), (.57, .75, .43), .0040, 700, False),
    legs=(I.legs, (.12, .22, -.28), (.57, .56, .72), .0060, 900, False),
    helmet=(I.helmet, (.18, .70, -.54), (.51, 1.03, -.12), .0036, 2600, False),
    visor=(I.visor, (.18, .76, -.40), (.51, .97, -.16), .0024, 700, False))


def sampler(fn):
    @njit(fastmath=True, parallel=True)
    def run(lx, ly, lz, h, nx, ny, nz, band):
        """Coarse cells first; only cells the surface may cross are sampled finely."""
        a = np.empty((nx, ny, nz), np.float32); S = 8; r = S * h * 1.45 + band
        for i0 in prange((nx + S - 1) // S):
            for j0 in range((ny + S - 1) // S):
                for k0 in range((nz + S - 1) // S):
                    i1, j1, k1 = min((i0 + 1) * S, nx), min((j0 + 1) * S, ny), min((k0 + 1) * S, nz)
                    c = fn(lx + (i0 + .5) * S * h, ly + (j0 + .5) * S * h, lz + (k0 + .5) * S * h)
                    if abs(c) > r * 1.6 + .02: a[i0 * S:i1, j0 * S:j1, k0 * S:k1] = band if c > 0 else -band; continue
                    for i in range(i0 * S, i1):
                        for j in range(j0 * S, j1):
                            for k in range(k0 * S, k1): a[i, j, k] = min(max(fn(lx + i * h, ly + j * h, lz + k * h), -band), band)
        return a
    return run


def grid(name):
    fn, lo, hi, h, tris, half = PARTS[name]; lo = np.floor(np.array(lo) / h) * h; n = np.ceil((np.array(hi) - lo) / h).astype(int) + 1
    return sampler(fn)(*lo, h, *n, 4 * h).astype(np.float16), lo


if __name__ == '__main__':
    out = {}; only = sys.argv[2:] or list(PARTS)
    for n in only:
        t = time.time(); a, lo = grid(n); s = (a[:-1] > 0) != (a[1:] > 0)
        open_ = [k for k, f in (('x0', a[0]), ('x1', a[-1]), ('y0', a[:, 0]), ('y1', a[:, -1]), ('z0', a[:, :, 0]), ('z1', a[:, :, -1])) if f.min() <= 0 and not (k == 'x0' and PARTS[n][5])]
        if open_: print('  !! runs out of its box:', n, open_)
        print(n, a.shape, 'crossings', int(s.sum()), round(time.time() - t, 1), 's', flush=True)
        out[n + '/a'] = a; out[n + '/lo'] = lo; out[n + '/m'] = np.array([PARTS[n][3], PARTS[n][4], PARTS[n][5]], float)
    np.savez(sys.argv[1], **out)
