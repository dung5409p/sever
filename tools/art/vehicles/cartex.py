# Paint the car atlas straight from the fields: every texel is a ray hit on the exact surface.
import sys, os, time
from PIL import Image, ImageDraw, ImageFont
from scipy import ndimage as nd
from layout import *
from paint import paint, DESIGN, Coat, lin, BLACK, RUBBER, GLASS, CHROME, sd_line, sd_poly
sys.path[:0] = [os.path.dirname(os.path.abspath(__file__)), os.path.dirname(os.path.dirname(os.path.abspath(__file__)))]
from pack import write_glb
from paths import SITE
PF = 'C:/Windows/Fonts/arialbd.ttf'
L = charts(); print('height', L['height']); assert L['height'] <= A
ALB, ORM, HGT, MASK = np.zeros((A, A, 3), F), np.zeros((A, A, 3), F), np.zeros((A, A, 2), F), np.zeros((A, A), F)
ORM[:] = (1, .6, 0); rng = np.random.default_rng(3)


def trace(f, o, d, far, steps=70, k=.85):
    """Sphere tracing with fixed direction; returns hit points and a validity mask."""
    t = np.zeros(len(o), F); d = np.asarray(d, F); live = np.arange(len(o)); ok = np.zeros(len(o), bool)
    for _ in range(steps):
        q = o[live] + t[live, None] * d; v = attr(f, q); hit = v < 2e-4; ok[live[hit]] = True; t[live[~hit]] += np.maximum(v[~hit] * F(k), 1e-4); live = live[(~hit) & (t[live] < far)]
        if not len(live): break
    ok[live] = attr(f, o[live] + t[live, None] * d) < .004 if len(live) else ok[live]
    for _ in range(14):                       # fields that overestimate let the ray sink in: walk back to the skin
        v = attr(f, o[ok] + t[ok, None] * d); t[ok] += np.clip(v, -.03, .03) * F(.8)
    return o + t[:, None] * d, ok


def occlusion(f, p, n, taps=((.012, .30), (.035, .26), (.09, .22), (.20, .18))):
    a = np.ones(len(p), F)
    for h, w in taps: a -= F(w) * np.clip(1 - attr(f, p + n * F(h)) / F(h), 0, 1)
    return np.clip(a, 0, 1)


def fill(img, ok):
    """Bleed valid texels outwards so filtering never meets the background."""
    if ok.all(): return img
    i = nd.distance_transform_edt(~ok, return_distances=False, return_indices=True); return img[tuple(i)]


def store(rect, w, h, c, r, m, a, pm, H, scale, ok=None):
    x0, y0 = rect[:2]; g = lambda v, k=None: v.reshape((h, w) if k is None else (h, w, k)); arr = [g(c, 3), g(r), g(m), g(a), g(pm), g(H)]
    if ok is not None: ok = ok.reshape(h, w); arr = [fill(v, ok) for v in arr]
    c, r, m, a, pm, H = arr; du = np.gradient(H, axis=1) * scale; dv = -np.gradient(H, axis=0) * scale
    # one ring of padding taken from the edge
    p = 2; ys, xs = np.clip(np.arange(-p, h + p), 0, h - 1), np.clip(np.arange(-p, w + p), 0, w - 1); Y, X = slice(max(0, y0 - p), y0 + h + p), slice(max(0, x0 - p), x0 + w + p); oy, ox = max(0, y0 - p) - (y0 - p), max(0, x0 - p) - (x0 - p)
    pad = lambda v: v[np.ix_(ys, xs)][oy:, ox:]
    ALB[Y, X] = pad(c); ORM[Y, X] = np.stack([pad(a), pad(r), pad(m)], -1); MASK[Y, X] = pad(pm); HGT[Y, X] = np.stack([pad(du), pad(dv)], -1)


for n in ORDER:
    t0 = time.time(); c = Car(**SPECS[n]); b = L[n]; D = DESIGN[n]
    fld = (lambda p, c=c: smax(c.shell(p), -c.recess(p), .006)) if c.pockets else c.shell
    env = lambda p, c=c: np.minimum(np.minimum(np.maximum(c.shell(p), -c.arch(p)), wheel_dist(p, c)), p[1])
    def wheel_dist(p, c): x = np.abs(p[0]); d = np.minimum(length(p[1] - F(c.r), p[2] - F(c.zf)), length(p[1] - F(c.r), p[2] - F(c.zr))) - F(c.r); return np.maximum(d, np.abs(x - F(c.hw - .02 - c.tw / 2)) - F(c.tw / 2))
    for ch in ('side', 'top', 'front', 'rear'):
        x0, y0, w, h, u0, v0 = b[ch]; u, v = np.meshgrid(u0 + (np.arange(w) + .5) / S, v0 + (h - np.arange(h) - .5) / S); u, v = u.ravel().astype(F), v.ravel().astype(F); K0 = np.zeros_like(u)
        if ch == 'side': o, d, far = np.stack([K0 + F(c.hw + .06), v, u], 1), (-1, 0, 0), .75
        elif ch == 'top': o, d, far = np.stack([v, K0 + F(1.85), u], 1), (0, -1, 0), 1.2
        elif ch == 'front': o, d, far = np.stack([u, v, K0 + F(2.45)], 1), (0, 0, -1), 2.2
        else: o, d, far = np.stack([u, v, K0 - F(2.55)], 1), (0, 0, 1), 1.9
        p, ok = trace(fld, o, d, far); nr = gradient(fld, p, .003)
        parts_ = np.array_split(np.arange(len(p)), 40)
        with ThreadPoolExecutor(28) as ex: Ks = list(ex.map(lambda s: paint(c, p[s], nr[s], 1 / S), parts_))
        K = Coat(1, 1 / S)
        for k_ in 'crmph': setattr(K, k_, np.concatenate([getattr(q, k_) for q in Ks]))
        # scoops behind the door handles
        if ch == 'side':
            for hz, hy in D['handles']:
                e = np.sqrt(((u - F(hz)) / F(.062)) ** 2 + ((v - F(hy)) / F(.040)) ** 2); s_ = np.clip(1 - e, 0, 1); s_ = s_ * s_ * (3 - 2 * s_); K.h -= s_ * F(.0085) * K.p; K.c *= (1 - .30 * s_ * K.p)[:, None]
        ao = occlusion(env, p, nr); ao = np.clip(ao, .12, 1)
        # road film: a warm dust veil low on the body and behind the wheels, plus fine tonal variation
        nz_ = fbm((p[:, 0], p[:, 1], p[:, 2]), 5.5, 3) * .5 + .5; fine = fbm((p[:, 0], p[:, 1], p[:, 2]), 46., 2) * .5 + .5; y = p[:, 1]
        spray = np.exp(-np.maximum(length(p[:, 2] - F(c.zf) + F(.30), y - F(.30)) - F(.36), 0) / F(.10)) + np.exp(-np.maximum(length(p[:, 2] - F(c.zr) + F(.30), y - F(.30)) - F(.36), 0) / F(.10))
        dust = np.clip((step(.62, .20, y) * F(.55) + spray * F(.28)) * (F(.35) + nz_ * F(.9)), 0, .62) * F(.55); glassy = (K.r < .07).astype(F); dust = dust * (1 - glassy); dcol = lin(.56, .54, .505); dust = dust * (F(.50) + F(.22) * K.p)
        K.c += (dcol - K.c) * dust[:, None] * (1 - .35 * K.p)[:, None]; K.r = np.clip(K.r + dust * .5 + (fine - .5) * .03 * (1 - glassy), .035, 1); K.m *= 1 - dust * .7; K.p = K.p * (1 - dust * .55)
        store(b[ch], w, h, K.c, K.r, K.m, ao, K.p, K.h, S, ok)
    # ---- wheel face
    x0, y0, w, h, u0, v0 = b['wheel']; s = b['wheel_s']; u, v = np.meshgrid(u0 + (np.arange(w) + .5) / s, v0 + (h - np.arange(h) - .5) / s); u, v = u.ravel().astype(F), v.ravel().astype(F); wf = wheel_field(c); Rr = RIM[n][0]; r = np.sqrt(u * u + v * v); ph = np.arctan2(u, v)
    o = np.stack([np.full_like(u, .05), v, u], 1); p, ok = trace(wf, o, (-1, 0, 0), .16, 60, .7); nr = gradient(wf, p, .0012); rimd = attr(rim_field(n, c.r), p); tyd = attr(tyre_field(c), p); K = Coat(len(u), 1 / s); K.p[:] = 0
    K.c[:] = lin(.10, .102, .108); K.r[:] = .62; K.m[:] = .3
    disc = (p[:, 0] > -.062) & (r < Rr * .73) & (rimd > .002); K.c[disc] = lin(.42, .42, .43); K.r[disc] = .36; K.m[disc] = .85; K.c[disc] *= (.90 + .10 * np.sin(r[disc] * 2600))[:, None]
    on = rimd < np.minimum(tyd, .0018); flat = np.clip((nr[:, 0] - .55) / .30, 0, 1); K.c[on] = (lin(.33, .335, .35) + (lin(.80, .81, .83) - lin(.33, .335, .35)) * flat[on][:, None]); K.r[on] = .46 - .20 * flat[on]; K.m[on] = .9
    rub = tyd < np.minimum(rimd, .0018); t = np.clip((r - Rr) / (c.r - Rr), 0, 1); K.c[rub] = lin(.128, .127, .126); K.r[rub] = .88; K.m[rub] = 0
    ribs = (.5 + .5 * np.sin(ph * 90)) * np.exp(-((t - .86) / .07) ** 2) + np.exp(-((t - .60) / .018) ** 2) + np.exp(-((t - .13) / .025) ** 2); K.h += rub * ribs * F(.0011); K.c[rub] *= (1 + .10 * ribs[rub])[:, None]
    # raised lettering around the sidewall
    im = Image.new('L', (1600, 60)); dr = ImageDraw.Draw(im); ft = ImageFont.truetype('arialbd.ttf', 46); spec_ = dict(sedan='185/60 R15', suv='235/60 R18', hatch='165/65 R14')[n]
    for k_, (s1, x_) in enumerate((('NAM DINH RADIAL', 40), (spec_, 560), ('TUBELESS', 900), ('NAM DINH RADIAL', 1160))): dr.text((x_, 2), s1, fill=255, font=ft)
    txt = np.asarray(im, F) / 255; tu = ((ph / (2 * np.pi)) % 1) * 1599; tv = (1 - (t - .28) / .24) * 59; inside = rub & (tv >= 0) & (tv < 59); T_ = np.zeros(len(u), F); T_[inside] = nd.map_coordinates(txt, [tv[inside], tu[inside]], order=1); K.h += T_ * F(.0010); K.c += (lin(.30, .30, .30) - K.c) * (T_ * .55)[:, None]
    ao = occlusion(wf, p, nr, ((.006, .35), (.018, .34), (.04, .28))); deep = np.clip((-p[:, 0] - .012) / .075, 0, 1); ao = np.clip(ao * (1 - .62 * deep * (1 - on)), .08, 1); dust = np.clip(.10 + .30 * fbm((p[:, 0] * 0, p[:, 1], p[:, 2]), 14, 3) + .22 * deep, 0, .45) * .6; K.c += (lin(.46, .445, .42) - K.c) * (dust * .62)[:, None]; K.r += dust * .4
    store(b['wheel'], w, h, K.c, K.r, K.m, ao, K.p, K.h, s, ok)
    # ---- tread: one pitch, repeated around the tyre
    x0, y0, w, h, *_ = b['tread']; u, v = np.meshgrid((np.arange(w) - 2 + .5) / 60, (np.arange(h) - 2 + .5) / 60); V = np.abs(v - .5); gr = np.minimum(np.abs(V - .14), np.abs(V - .36)) - .022; lam = np.abs(((u + V * 1.4) * 2) % 1 - .5) * .5 - .035 + np.where(V < .14, .06, 0); g_ = np.clip(1 - np.minimum(gr, lam) / .02, 0, 1); K = Coat(w * h, 1 / 300); col = lin(.120, .119, .118)[None] * (1 - .62 * g_.ravel()[:, None]); store(b['tread'], w, h, np.repeat(col, 1, 0).astype(F), np.full(w * h, .92, F), np.zeros(w * h, F), (1 - .5 * g_).ravel().astype(F), np.zeros(w * h, F), (-g_ * .004).ravel().astype(F), 300)
    # ---- number plates
    province, num = PLATES[n]
    for key, two in (('plate_f', 0), ('plate_r', 1)):
        x0, y0, w, h, *_ = b[key]; Q = 4; im = Image.new('RGB', (w * Q, h * Q), (236, 237, 234)); dr = ImageDraw.Draw(im); dr.rounded_rectangle((6, 6, w * Q - 7, h * Q - 7), 18, outline=(22, 24, 30), width=8)
        def text(s_, cy, hh):
            f_ = ImageFont.truetype(PF, 40); bb = dr.textbbox((0, 0), s_, font=f_); f_ = ImageFont.truetype(PF, int(40 * hh / (bb[3] - bb[1]))); bb = dr.textbbox((0, 0), s_, font=f_); dr.text((w * Q / 2 - (bb[0] + bb[2]) / 2, cy - (bb[1] + bb[3]) / 2), s_, font=f_, fill=(20, 22, 28))
        # characters are drawn by the game so every car carries its own number
        a_ = np.asarray(im.resize((w, h), Image.LANCZOS), F) / 255; lum = 1 - a_.mean(-1); a_ = np.where(a_ <= .04045, a_ / 12.92, ((a_ + .055) / 1.055) ** 2.4); q = w * h; store(b[key], w, h, a_.reshape(-1, 3).astype(F), np.full(q, .42, F), np.zeros(q, F), np.ones(q, F), np.zeros(q, F), (lum * .0010).ravel().astype(F), w / .47 if not two else w / .33)
    for name, (col, ro, me, pm) in dict(paint=((1, 1, 1), .34, .28, 1), black=(BLACK, .5, 0, 0), chrome=(CHROME, .14, 1, 0), glass=(GLASS, .05, .6, 0), rubber=(RUBBER, .9, 0, 0), silver=(lin(.62, .63, .65), .34, .9, 0), under=(lin(.07, .068, .065), .95, 0, 0), mirror=(lin(.70, .76, .80), .03, 1, 0)).items():
        x0, y0, w, h, *_ = b['sw_' + name]; q = w * h; store(b['sw_' + name], w, h, np.tile(np.asarray(col, F), (q, 1)), np.full(q, ro, F), np.full(q, me, F), np.full(q, .35 if name == 'under' else 1, F), np.full(q, pm, F), np.zeros(q, F), 1)
    print(n, 'painted', round(time.time() - t0, 1), 's', flush=True)

np.savez('atlas.npz', alb=ALB, orm=ORM, hgt=HGT, mask=MASK)
srgb = np.where(ALB <= .0031308, ALB * 12.92, 1.055 * np.clip(ALB, 1e-7, 1) ** (1 / 2.4) - .055)
N = np.dstack([-HGT[..., 0], -HGT[..., 1], np.ones((A, A), F)]); N /= np.linalg.norm(N, axis=-1, keepdims=True)
R = SITE
u8 = lambda a: (np.clip(a, 0, 1) * 255 + .5).astype(np.uint8)
Image.fromarray(np.dstack([u8(srgb), u8(MASK)]), 'RGBA').save(R + 'textures/vehicle_albedo.webp', quality=88, method=6, alpha_quality=90, exact=True)
Image.fromarray(u8(ORM)).resize((A // 2, A // 2), Image.BOX).save(R + 'textures/vehicle_orm.webp', quality=88, method=6)
small = Image.merge('RGBA', [Image.fromarray(x).resize((A // 2, A // 2), Image.LANCZOS) for x in (*np.moveaxis(u8(srgb), -1, 0), u8(MASK))]); small.save(R + 'textures/vehicle_albedo_1k.webp', quality=86, method=6, alpha_quality=90, exact=True)
Image.fromarray(u8(N * .5 + .5)).save(R + 'textures/vehicle_normal.webp', quality=88, method=6)
G = np.load('cars.npz'); names = sorted({k.split('/')[0] for k in G}); ms = [dict(name=k, **{q: G[f'{k}/{q}'] for q in ('p', 'n', 'uv', 'i')}) for k in names]
print(write_glb(R + 'models/cars.glb', ms))
for f in ('textures/vehicle_albedo.webp', 'textures/vehicle_albedo_1k.webp', 'textures/vehicle_orm.webp', 'textures/vehicle_normal.webp', 'models/cars.glb'): print(f, os.path.getsize(R + f) // 1024, 'KB')
