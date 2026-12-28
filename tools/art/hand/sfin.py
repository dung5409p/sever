# System Python: simulated sleeve -> closed cuff, sewing details, low mesh on the same grid, normal + shade map. Args: names
import sys, os, time; sys.path[:0] = [os.path.dirname(os.path.abspath(__file__)), os.path.dirname(os.path.dirname(os.path.abspath(__file__)))]
from sleeve import *
from PIL import Image
from pack import write_glb
from paths import SITE
S_ = 1024
def sm(a, b, v): t = np.clip((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)
def line(d, w): return np.exp(-(d / w) ** 2)
def edge(d, w): return 1 / (1 + np.exp(np.clip(-d / w * 2.2, -40, 40)))
def stitch(d, along, w=.00055, pitch=.0030): return line(d, w) * (.25 + .75 * (np.sin(along * TAU / pitch) > -.45))
def unitv(v): return v / np.maximum(np.linalg.norm(v, axis=-1, keepdims=True), 1e-12)

@njit(parallel=True, fastmath=True, cache=True)
def shade(P, N, dirs, vox, lo, h, reach):
    out = np.zeros(len(P)); nx, ny, nz = vox.shape; k = int(reach / h)
    for i in prange(len(P)):
        s = 0.; m = 0.
        for j in range(len(dirs)):
            dx = dirs[j, 0] + N[i, 0] * 1.02; dy = dirs[j, 1] + N[i, 1] * 1.02; dz = dirs[j, 2] + N[i, 2] * 1.02; l = math.sqrt(dx * dx + dy * dy + dz * dz) + 1e-9; dx /= l; dy /= l; dz /= l; m += 1
            x = P[i, 0] + N[i, 0] * h * 2.1; y = P[i, 1] + N[i, 1] * h * 2.1; z = P[i, 2] + N[i, 2] * h * 2.1
            for t in range(1, k):
                a = int((x + dx * t * h - lo[0]) / h); b = int((y + dy * t * h - lo[1]) / h); c = int((z + dz * t * h - lo[2]) / h)
                if a < 0 or b < 0 or c < 0 or a >= nx or b >= ny or c >= nz: break
                if vox[a, b, c]: s += 1 - (t / k) ** .8; break
        out[i] = 1 - s / m
    return out

def rows_of(name, nth, th):
    """Cuff rows as (outward offset, distance from the cuff edge) and which of them the low mesh keeps."""
    S = STYLE[name]; L = S['cuff']
    if name == 'shirt': return [(-.0034, .018), (-.0032, .006), (-.0024, .0008), (-.0010, .0), (.0002, .0009), (.0005, .006), (.0006, .020), (.0005, .036), (.0003, L - .0035), (-.0002, L - .0008), (-.0012, L + .0004)]
    if name == 'knit': return [(-.0052, .018), (-.0050, .006), (-.0036, .0010), (-.0014, .0), (.0004, .0016), (.0011, .008), (.0014, .022), (.0011, .038), (.0004, L - .0035), (-.0003, L - .0006), (-.0007, L + .0006)]
    return [(-.0022, .012), (-.0021, .004), (-.0015, .0004), (-.0006, .0), (.0001, .0006), (.0002, .003), (.0002, .006), (.0001, L - .002), (-.0001, L)]

def details(name, th, s, z):
    """Sewing: heights in metres over the draped cloth. s = arc length from the cuff edge."""
    S = STYLE[name]; L = S['cuff']; ra, rb = S['ring']; r = (ra + rb) / 2; h = np.zeros_like(s); out = s > -.0005; body_ = s > L + .001; far = np.where(body_, r + (s - L) * .10, r); rng = np.random.default_rng(12)
    def fine(sig, seed, aniso=1.): W = nd.gaussian_filter(np.random.default_rng(seed).normal(size=s.shape), (sig, sig * aniso), mode=('nearest', 'wrap')); return W / W.std()
    if name == 'shirt':
        t0 = -math.radians(58); d = (th - t0) * far                                                     # closing edge of the cuff, on the little finger side
        cu = out & (s < L + .0004); lap = (d > 0) * (1 - sm(0, .046, d)); h += .0015 * lap * edge(d, .0004) * cu
        inn = np.minimum(np.minimum(s, L - s), np.where(d > 0, d, 9.)); h -= .00036 * stitch(inn - .0032, np.where(np.abs(s - L / 2) < L / 2 - .004, s, th * r)) * cu * (inn > .0008)
        h -= .0010 * line(s - L - .0008, .0008) * out
        bx, by = d - .0125, s - L * .33; hole = np.maximum(np.abs(bx) - .0062, np.abs(by) - .0005); h -= .0007 * edge(-hole, .0004) * cu; h += .0003 * line(np.maximum(np.abs(bx) - .0068, np.abs(by) - .0012), .0006) * cu
        pl = body_ & (s < L + .088); w = np.abs(d - .0065); inside = np.minimum(.0065 - w, L + .086 - s - .55 * np.maximum(0, w - .001)); h += (.0011 * edge(inside, .0005) - .0003 * stitch(inside - .0016, s)) * pl                 # placket above it
        h += body_ * (.00022 * fine(9, 22, 2.2) * sm(-.6, 1.1, fine(60, 23)) + .00020 * fine(20, 24, 1.6)); h += cu * .00012 * fine(16, 27, 1.8)
    elif name == 'knit':
        cu = out & (s < L + .0010); n = 58; a = th * n; rib = np.abs(np.cos(a / 2)); fade = sm(-.001, .002, s) * 1.
        h += cu * fade * (.0011 * (rib ** .75 - .6) + .00016 * np.cos(s * TAU / .00150 + np.pi * (np.floor(a / TAU) % 2) + 1.6 * np.abs(np.sin(a / 2))) * rib)
        h -= .0013 * line(s - L - .0010, .0010) * out; h -= .00030 * stitch(s - L - .0052, th * far, .0007, .0034) * body_
        h += body_ * (.00007 * fine(3.2, 31, 1.) + .00020 * fine(18, 32, 1.4))
    else:
        h += .0007 * edge(.0125 - s, .0005) * out - .00032 * stitch(s - .0108, th * r, .0005, .0026) * out - .00025 * line(s - .0136, .0006) * out
        h += body_ * (.00010 * fine(12, 41, 1.8))
    u = (th + math.radians(96)) * far; h -= .0007 * line(u, .0009) * body_; h += .0003 * line(np.abs(u) - .0024, .0010) * body_                     # sleeve seam underneath
    return h

def nrm_(n, k): return np.concatenate([n * k, np.zeros((len(n), 1))], 1)
def finish(name):
    D = np.load(name + '_sim.npz'); X = D['x']; th = D['th']; nth = len(th); S = STYLE[name]; ra, rb = S['ring']; c, s_ = np.cos(th), np.sin(th)
    nrm = np.stack([c / rb, s_ / ra], 1); nrm /= np.linalg.norm(nrm, axis=1, keepdims=True); R = []
    for o, dz in rows_of(name, nth, th): P = np.zeros((nth, 3)); P[:, 0] = rb * c + nrm[:, 0] * o; P[:, 1] = ra * s_ + nrm[:, 1] * o; P[:, 2] = S['z0'] + dz; R.append(P)
    k = len(R); keep = X[:, :, 2].mean(1) < .312; X = X[1:][keep[1:]]; soft_ = nd.gaussian_filter(X, (1.15, 1.3, 0), mode=('nearest', 'wrap', 'nearest')); near_ = nd.gaussian_filter(X, (.5, 1.3, 0), mode=('nearest', 'wrap', 'nearest')); g_ = sm(0, 9, np.arange(len(X)))[:, None, None]; X = near_ + (soft_ - near_) * g_                      # the jitter of the solver goes, the folds stay
    G = np.concatenate([np.array(R), X]); arc = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(G, axis=0), axis=2).mean(1))]); zero = arc[3]; arc = arc - zero
    # rows laid out evenly along the cloth
    from scipy.interpolate import CubicSpline, PchipInterpolator
    total = arc[-1] - arc[0]; sv = arc[0] + (np.arange(S_) + .5) / S_ * total; Hrow = PchipInterpolator(arc, G, axis=0)(sv)
    pad = np.concatenate([Hrow, Hrow[:, :1]], 1); tu = (np.arange(S_) + .5) / S_; grid_u = np.linspace(0, 1, nth + 1); base = CubicSpline(grid_u, pad, axis=1, bc_type='periodic')
    B0 = base(tu); TH, SV = np.meshgrid(-math.pi + tu * TAU, sv); circ = np.linalg.norm(np.roll(B0, -1, 1) - B0, axis=2).sum(1).mean(); du, dv = circ / S_, total / S_; print(name, 'cloth %.3f x %.3f m' % (circ, total), 'texel %.2f x %.2f mm' % (du * 1e3, dv * 1e3))
    def normals(P): a = (np.roll(P, -1, 1) - np.roll(P, 1, 1)); b = np.gradient(P, axis=0); return unitv(np.cross(a, b))
    N0 = normals(B0); out = np.sign((N0[S_ // 2, :, :2] * B0[S_ // 2, :, :2]).sum()); N0 *= out; h = details(name, TH, SV, B0[..., 2]); H = B0 + N0 * h[..., None]; N1 = normals(H) * out
    # low mesh: same grid, fewer lines; more of them where the cuff turns
    cols = 44; key = [arc[i] for i in range(k)]; last = key[-1]; fold_ = .056 if name == 'shirt' else .036 if name == 'knit' else .012; n1 = 15 if name == 'shirt' else 10 if name == 'knit' else 3; key += list(last + fold_ * np.arange(1, n1 + 1) / n1) + list(last + fold_ + (arc[-1] - last - fold_) * np.arange(1, 29) / 28.); key = np.array(key); lu = np.linspace(0, 1, cols + 1)
    row = CubicSpline(grid_u, np.concatenate([PchipInterpolator(arc, G, axis=0)(key), PchipInterpolator(arc, G, axis=0)(key)[:, :1]], 1), axis=1, bc_type='periodic')(lu); vv = (key - arc[0]) / total
    soft = nd.gaussian_filter(N0, (5, 9, 0), mode=('nearest', 'wrap', 'nearest')); iy = np.clip((vv * S_ - .5), 0, S_ - 1); ix = lu * S_ - .5; pn = np.stack([nd.map_coordinates(soft[..., j], np.meshgrid(iy, ix, indexing='ij'), order=1, mode='grid-wrap') for j in range(3)], -1); pn = unitv(pn); pn[:, -1] = pn[:, 0]
    m, n = row.shape[:2]; id_ = lambda i, j: i * n + j; i, j = (a.ravel() for a in np.meshgrid(np.arange(m - 1), np.arange(n - 1), indexing='ij')); A, B_, C_, D_ = id_(i, j), id_(i, j + 1), id_(i + 1, j + 1), id_(i + 1, j); alt = (i + j) % 2 == 0
    T = np.concatenate([np.where(alt[:, None], np.stack([A, B_, C_], 1), np.stack([A, B_, D_], 1)), np.where(alt[:, None], np.stack([A, C_, D_], 1), np.stack([B_, C_, D_], 1))]); Pl, Nl = row.reshape(-1, 3), pn.reshape(-1, 3); UV = np.stack(np.meshgrid(lu, vv), -1).reshape(-1, 2)
    f = np.cross(Pl[T[:, 1]] - Pl[T[:, 0]], Pl[T[:, 2]] - Pl[T[:, 0]]); flip = (f * Nl[T].sum(1)).sum(1).sum() < 0
    if flip: T = T[:, [0, 2, 1]]
    # what the shader will have at every texel: smooth normal, and tangents along u and v of the low triangle
    U, V = np.meshgrid(tu, (np.arange(S_) + .5) / S_); cj = np.clip((U * cols).astype(int), 0, cols - 1); ci = np.clip(np.searchsorted(vv, V, side='right') - 1, 0, m - 2); fu = U * cols - cj; fv = (V - vv[ci]) / (vv[ci + 1] - vv[ci]); w = [(1 - fu) * (1 - fv), fu * (1 - fv), fu * fv, (1 - fu) * fv]
    Ns = unitv(sum(pn[a, b] * q[..., None] for (a, b), q in zip([(ci, cj), (ci, cj + 1), (ci + 1, cj + 1), (ci + 1, cj)], w)))
    eu = row[ci, cj + 1] * (1 - fv)[..., None] + row[ci + 1, cj + 1] * fv[..., None] - row[ci, cj] * (1 - fv)[..., None] - row[ci + 1, cj] * fv[..., None]; ev = row[ci + 1, cj] * (1 - fu)[..., None] + row[ci + 1, cj + 1] * fu[..., None] - row[ci, cj] * (1 - fu)[..., None] - row[ci, cj + 1] * fu[..., None]
    Tn = np.cross(ev, Ns); Tn *= np.sign((Tn * eu).sum(-1, keepdims=True)); Bn = np.cross(Ns, eu); Bn *= np.sign((Bn * ev).sum(-1, keepdims=True)); Tn, Bn = unitv(Tn), unitv(Bn)
    tn = np.stack([(N1 * Tn).sum(-1), (N1 * Bn).sum(-1), np.maximum((N1 * Ns).sum(-1), .12)], -1); tn = unitv(tn)
    # shade in the folds: rays through a voxel copy of the cloth and the arm
    hv = .0013; lo = np.array((-.10, -.10, 0.)); vox = np.zeros((154, 154, 262), np.uint8); q = ((H.reshape(-1, 3) - lo) / hv).astype(int); vox[tuple(q.T)] = 1
    gx = np.stack(np.meshgrid(*[np.arange(n_) for n_ in vox.shape], indexing='ij'), -1).reshape(-1, 3); inside = attr(forearm, gx * hv + lo) < -.001; vox.reshape(-1)[inside] = 1
    rng = np.random.default_rng(2); dirs = unitv(rng.normal(size=(72, 3))); st = 4; ps, ns = H[::st, ::st].reshape(-1, 3), unitv(nd.gaussian_filter(N1, (2, 2, 0)))[::st, ::st].reshape(-1, 3); ao = shade(ps, ns, dirs, vox, lo, hv, .036).reshape(S_ // st, S_ // st)
    ao = nd.zoom(nd.gaussian_filter(ao, 1.0, mode=('nearest', 'wrap')), st, order=1, mode='nearest')[:S_, :S_]; cav = np.clip(1 + np.minimum(0, h - nd.gaussian_filter(h, 5, mode=('nearest', 'wrap'))) / .0007 * .55, .35, 1); ao = np.clip(ao * cav, 0, 1)
    img = np.dstack([tn[..., 0] * .5 + .5, tn[..., 1] * .5 + .5, ao]); q8 = lambda a: Image.fromarray((np.clip(a, 0, 1)[::-1] * 255 + .5).astype(np.uint8)); q8(img).save(SITE + f'textures/sleeve_{name}_n.webp', quality=88, method=6)
    pbr = np.zeros((len(Pl), 4)); pbr[:, 0] = 1
    if name == 'shirt':                                    # the button
        t0 = -math.radians(58) + .0125 / ((ra + rb) / 2); r = .0056; c0 = np.array((rb * math.cos(t0), ra * math.sin(t0), S['z0'] + S['cuff'] * .33)); nb = unitv(np.array((math.cos(t0) / rb, math.sin(t0) / ra, 0))); ta = np.cross((0, 0, 1), nb); tb = np.array((0, 0, 1.)); a = np.arange(16) / 16 * TAU
        prof = [(1., .0008), (1., .0024), (.92, .0031), (.70, .0029), (.60, .0022), (0., .0021)]; pv, pt = [], []
        for i, (q, z) in enumerate(prof): pv += [c0 + (ta * math.cos(x) + tb * math.sin(x)) * r * q + nb * (.0014 + z) for x in a]
        for i in range(len(prof) - 1):
            for j in range(16): u0, u1, w0, w1 = i * 16 + j, i * 16 + (j + 1) % 16, (i + 1) * 16 + j, (i + 1) * 16 + (j + 1) % 16; pt += [(u0, u1, w1), (u0, w1, w0)]
        for hx, hy in ((-.0011, -.0011), (.0011, -.0011), (.0011, .0011), (-.0011, .0011)):              # four holes as small dark discs
            k0 = len(pv); cc = c0 + ta * hx + tb * hy + nb * (.0014 + .00235); pv += [cc + (ta * math.cos(x) + tb * math.sin(x)) * .00062 for x in a[::2]] + [cc]; pt += [(k0 + j, k0 + (j + 1) % 8, k0 + 8) for j in range(8)]
        pv, pt = np.array(pv), np.array(pt); fn = np.cross(pv[pt[:, 1]] - pv[pt[:, 0]], pv[pt[:, 2]] - pv[pt[:, 0]]); nv = np.zeros_like(pv); [np.add.at(nv, pt[:, q], fn) for q in range(3)]; nv = unitv(nv)
        if (nv[:16] @ nb).mean() < 0 and (nv[80:96] @ nb).mean() < 0: pt = pt[:, [0, 2, 1]]; nv = -nv
        nv[96:] = nb; mark = np.zeros((len(pv), 4)); mark[:, 0] = 1; mark[:, 1] = 1; mark[96:, 0] = .12; T = np.concatenate([T, pt + len(Pl)]); Pl = np.concatenate([Pl, pv]); Nl = np.concatenate([Nl, nv]); UV = np.concatenate([UV, np.full((len(pv), 2), .5)]); pbr = np.concatenate([pbr, mark])
    # past the elbow the sleeve goes on, mirrored and stretched, so a raised arm never shows a cut end
    E, reach = 9, .46; t_ = np.arange(1, E + 1) / E; src = np.interp(1 - .6 * t_, vv, np.arange(m)); i0 = np.clip(src.astype(int), 0, m - 2); w_ = (src - i0)[:, None, None]; er = row[i0] * (1 - w_) + row[i0 + 1] * w_; en = unitv(pn[i0] * (1 - w_) + pn[i0 + 1] * w_)
    er[..., :2] *= (1 + .32 * t_)[:, None, None]; er[..., 2] = row[-1, :, 2].mean() + reach * t_[:, None]; base_ = len(Pl); ring = lambda r: ((m - 1) * n if r == 0 else base_ + (r - 1) * n) + np.arange(n)
    ext = [];
    for r in range(E): a_, b_ = ring(r), ring(r + 1); ext += [np.stack([a_[:-1], a_[1:], b_[1:]], 1), np.stack([a_[:-1], b_[1:], b_[:-1]], 1)]
    ext = np.concatenate(ext); ext = ext[:, [0, 2, 1]] if flip else ext; T = np.concatenate([T, ext]); Pl = np.concatenate([Pl, er.reshape(-1, 3)]); Nl = np.concatenate([Nl, en.reshape(-1, 3)]); UV = np.concatenate([UV, np.stack(np.meshgrid(lu, 1 - .6 * t_), -1).reshape(-1, 2)]); pbr = np.concatenate([pbr, np.tile([1., 0, 0, 0], (E * n, 1))])
    print(name, len(Pl), 'verts', len(T), 'tris', 'cuff ends at v = %.4f' % ((S['cuff'] + .0006 - arc[0]) / total), 'KB', os.path.getsize(SITE + f'textures/sleeve_{name}_n.webp') // 1024, flush=True)
    return dict(name=name, p=Pl, n=Nl, uv=UV, i=T, pbr=pbr)
if __name__ == '__main__':
    M = [finish(n) for n in sys.argv[1].split(',')]
    if len(M) == 3: print(write_glb(SITE + 'models/sleeves.glb', M))
