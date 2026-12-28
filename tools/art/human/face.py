"""Ảnh da hoàn chỉnh từ ảnh nướng thô: làm đều màu, tô môi, lông mày, mắt, mi, chân tóc.  python face.py m|f

real_face_<g>.webp  màu da, tròng mắt
real_mask_<g>.webp  R lông mày / lông mi   G độ bóng   B chân tóc
"""
import os, sys; sys.path[:0] = [os.path.dirname(os.path.abspath(__file__)), os.path.dirname(os.path.dirname(os.path.abspath(__file__)))]
from skin import *
from scalp import hairline
from paths import SITE

lin = lambda c: np.where(c <= .04045, c / 12.92, ((np.maximum(c, 0) + .055) / 1.055) ** 2.4)
srgb = lambda c: np.where(c <= .0031308, c * 12.92, 1.055 * np.maximum(c, 1e-9) ** (1 / 2.4) - .055)
MEAN = {'m': (.640, .392, .268), 'f': (.700, .452, .325)}              # màu da trung bình của má (tuyến tính); game nhân tỉ lệ theo màu da đã chọn
LASH_INK = {'m': (.72, .085), 'f': (.80, .10)}                              # độ đậm, bề dày viền chân mi (phần của ô)
BROW = {'m': (.0100, .0390, .0180, .0110, -.0010), 'f': (.0105, .0375, .0186, .0108, .0004)}      # đầu trong, dài, cao hơn mắt, bề cao, độ chúc của đuôi
bump = lambda d, r: np.exp(-(d / r) ** 2)
def blur(a, m, s):
    w = ndimage.gaussian_filter(m.astype(np.float32), s); return np.stack([ndimage.gaussian_filter(a[..., k] * m, s) for k in range(a.shape[-1])], -1) / np.maximum(w, 1e-4)[..., None]

def lashline(lash, part):
    """Thêm viền liền ở chân hàng mi trên: nhìn xa vẫn ra một đường mi, không thành chấm."""
    h, w = lash.shape; low = np.array([np.nonzero(c > .35)[0].max() if (c > .35).any() else np.nan for c in lash.T]); i = np.arange(w); ok = ~np.isnan(low); low = ndimage.gaussian_filter1d(ndimage.percentile_filter(np.interp(i, i[ok], low[ok]), 75, 41, mode='nearest'), 9, mode='nearest')
    y = np.arange(h)[:, None]; tall = part * h * np.interp(i / w, [0, .12, .7, 1.], [.35, .8, 1.15, .5]); return np.maximum(lash, np.clip((y - (low - tall)) / 2.5, 0, 1) * np.clip((low + 3 - y) / 2., 0, 1))

def paint(g):
    p = Person(g); D = np.load(f'atlas_{g}.npz'); col, pos, part, got = lin(D['col'].astype(np.float64)), D['pos'].astype(np.float64), D['part'], D['got']; head = part == 0; e = p.eye; x, y, z = np.moveaxis(pos, -1, 0); ax = np.abs(x)
    # ---- đều màu: bớt mảng tối ám trong ảnh chụp, giữ lỗ chân lông và nét môi
    luma = col @ [.3, .55, .15]; cheek = head & (np.abs(y - (e[1] - .036)) < .014) & (np.abs(ax - .034) < .012) & (z > .03); ref = np.median(col[cheek], 0); print(g, 'cheek', srgb(ref).round(3))
    for m, k in ((head | (part == 1), .52 if g == 'm' else .45), (part >= 2, .60)):
        low = blur(col, m, 34); col[m] *= ((ref / np.maximum(low, 1e-3)) ** k)[m]
    fine = blur(col, got, 1.2); lines = np.clip(col / np.maximum(blur(col, got, 5), 1e-3), .6, 1.5); col = np.where(got[..., None], fine * lines ** .25 * .55 + col * .45, col)
    col *= np.array(MEAN[g]) / np.median(col[cheek], 0)
    face = head & (z > .0)
    mouth = np.array([0, p.Q[JOINTS['oris05____head']].mean(0)[1], p.Q[JOINTS['oris05____head']].mean(0)[2]]); print('  mouth', mouth.round(4), 'nose', p.J('special03').round(4))
    # ---- quầng mắt, chóp mũi, má
    under = bump(ax - e[0], .016) * bump(y - (e[1] - .013), .008) * face; col *= (1 + under * (.16 if g == 'm' else .22))[..., None]
    nose = bump(ax, .013) * bump(y - (e[1] - .034), .013) * (z > .085); red = col[..., 0] / np.maximum(col[..., 1], 1e-3); calm = np.clip((red - MEAN[g][0] / MEAN[g][1]) / red, 0, .4) * nose * .7; col[..., 0] *= 1 - calm; col *= (1 + nose * (.10 if g == 'm' else .02))[..., None]
    blush = bump(ax - .041, .020) * bump(y - (e[1] - .030), .016) * face; col *= 1 + blush[..., None] * np.array([.03, -.05, -.04]) * (1 if g == 'f' else .45)
    # ---- môi: theo chính vùng đỏ của ảnh gốc
    ratio = blur(col, got, 1.6); ratio = ratio[..., 0] / np.maximum(ratio[..., 1], 1e-3); near = bump(np.maximum(ax - .016, 0), .008) * bump(y - mouth[1], .0125) * (z > .05) * head; lips = np.clip((ratio / (MEAN[g][0] / MEAN[g][1]) - 1.10) / .28, 0, 1) * np.clip(near * 1.8, 0, 1); lips = ndimage.gaussian_filter(lips, .8)
    want = np.array([.400, .180, .135] if g == 'm' else [.500, .155, .135]); lum = (col @ [.3, .55, .15]) / (np.array([.3, .55, .15]) @ want); shade_ = np.clip(lum / np.median(lum[lips > .6]) if (lips > .6).any() else lum, .45, 1.5) ** .8; col += (want * shade_[..., None] - col) * lips[..., None] * (.50 if g == 'm' else .72)
    # ---- da đầu: màu da trơn, tóc phủ bằng mặt nạ
    hair = np.zeros((N, N)); hair[head] = hairline(pos[head], p); soft = blur(col, head, 10); col = np.where(head[..., None], col + (soft - col) * np.clip(hair * 1.2, 0, 1)[..., None], col)
    # ---- lông mày: chép từ miếng dán theo đúng gờ mày
    brow = np.zeros((N, N)); al = np.asarray(Image.open(f"{SYS}eyebrows/{PICK[g]['brow']}/{PICK[g]['brow']}.png").convert('RGBA'), np.float32)[..., 3] / 255; rows = np.nonzero(np.diff(np.concatenate([[0], (al > .15).sum(1) > 3, [0]]).astype(int)))[0].reshape(-1, 2); by0, by1 = next(r for r in rows if r[1] - r[0] > 30); xs = np.nonzero((al[by0:by1] > .15).any(0))[0]; bx0, bx1 = xs.min(), xs.max()        # tệp gốc có hai bên mày, lấy một
    inner, long_, up, tall, tip = BROW[g]; along = ax + .55 * np.maximum(e[2] + .016 - z, 0)                                                     # đi vòng theo gờ mày ra thái dương
    s_ = (along - inner) / long_; t_ = .5 - (y - (e[1] + up) + tip * s_) / tall; zone = head & (z > .02) & (s_ > -.05) & (s_ < 1.05) & (t_ > -.1) & (t_ < 1.1)
    brow[zone] = ndimage.map_coordinates(ndimage.gaussian_filter(al, 1.1), [by0 + t_[zone] * (by1 - by0), bx0 + s_[zone] * (bx1 - bx0)], order=1); brow = np.clip(brow * (1.75 if g == 'm' else 1.80), 0, 1)
    # ---- mắt
    iris = lin(rgb(SYS + 'eyes/materials/brown_eye.png').astype(np.float64)); gx, gy = np.meshgrid(np.arange(N) + .5, np.arange(N) + .5); dx, dy = (gx - EYE_AT[0]) / EYE_R, (gy - EYE_AT[1]) / EYE_R; r = np.hypot(dx, dy); eye = (np.abs(dx) < 1.08) & (np.abs(dy) < 1.08); src = np.stack([(298 + dx * 270) / 1024, 1 - (727 + dy * 270) / 1024], -1); s = sample(iris, np.clip(src, 0, 1)); s = blur(s, np.ones((N, N)), .6)
    ir = 1 - ramp(.415, .445, r); grey = s @ [.45, .45, .1]; dark = np.stack([grey * 1.10, grey * .52, grey * .26], -1) + [.007, .004, .003]; glow = np.clip(dy * 1.6, 0, 1) * bump(r - .27, .09); dark = dark * (1 + glow[..., None] * 1.5); dark *= (1 - .80 * bump(r - .43, .035))[..., None]; dark *= ramp(.135, .175, r)[..., None] * .97 + .03
    white = np.array([.62, .585, .555]) * (.72 + .28 * (grey / np.median(grey[eye & (r > .5) & (r < .8)])))[..., None] * (1 - .32 * ramp(.62, 1.0, r))[..., None]; white *= 1 - np.array([0, .12, .13]) * ramp(.62, .95, np.abs(dx))[..., None]; col = np.where(eye[..., None], white + (dark - white) * ir[..., None], col); got = got | eye
    # ---- mi mắt
    sheet = Image.open(f"{SYS}eyelashes/{PICK[g]['lash']}/{PICK[g]['lash']}.png").convert('RGBA').getchannel('A'); W_, H_ = sheet.size; box = np.unique(lashes(p.clo(f"{SYS}eyelashes/{PICK[g]['lash']}/{PICK[g]['lash']}.mhclo")[0])[2], axis=0)
    for x0, y0, x1, y1, a0, b0, a1, b1 in box[box[:, 5] > 880]:
        a0, b0, a1, b1 = map(int, (a0, b0, a1, b1)); lash = np.asarray(sheet.transform((a1 - a0, b1 - b0), Image.EXTENT, (x0 * W_, (1 - y1) * H_, x1 * W_, (1 - y0) * H_), Image.BICUBIC), np.float64) / 255; inside = np.zeros((N, N), bool); inside[b0 - 4:b1 + 4, a0 - 4:a1 + 4] = True; col[inside] = [.016, .012, .010]; brow[b0:b1, a0:a1] = lashline(lash, LASH_INK[g][1]) * LASH_INK[g][0]; got |= inside
    lipin = np.zeros((N, N), bool); lipin[LIP_AT[1] - 26:LIP_AT[1] + 26, LIP_AT[0] - 70:LIP_AT[0] + 70] = True; col[lipin] = [.090, .022, .022]; got |= lipin
    # ---- độ bóng: vùng chữ T, môi; tai và cổ lì hơn
    gloss = .40 + .16 * bump(ax, .016) * (y > mouth[1] + .010) * face + .10 * bump(ax - e[0], .02) * bump(y - e[1] + .02, .012) * face + .30 * lips - .10 * hair; gloss = np.where(head, gloss, .34); grain = lines @ [.3, .55, .15]; gloss = np.clip(gloss - (grain - 1) * .5, 0, 1)
    # ---- lấp mép
    i = ndimage.distance_transform_edt(~got, return_indices=True)[1]; col = col[i[0], i[1]]; hair, gloss = hair[i[0], i[1]], gloss[i[0], i[1]]
    Image.fromarray((np.clip(srgb(col), 0, 1) * 255 + .5).astype(np.uint8)).save(SITE + f'textures/real_face_{g}.webp', quality=90, method=6); Image.fromarray((np.clip(np.stack([brow, gloss, hair], -1), 0, 1) * 255 + .5).astype(np.uint8)).save(SITE + f'textures/real_mask_{g}.webp', quality=86, method=6)
    print('  ', {k: os.path.getsize(SITE + f'textures/real_{k}_{g}.webp') // 1024 for k in ('face', 'mask')}, 'KB', flush=True)

if __name__ == '__main__':
    for g in sys.argv[1:] or 'mf': paint(g)
