"""Ảnh thô vừa chụp -> cắt, viền, đổ bóng, thu nhỏ. Args: items|emotes|badges|picks|trees|covers <thư mục ảnh thô>"""
import os, sys; sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
import glob
import numpy as np
from PIL import Image, ImageChops, ImageEnhance, ImageFilter
from scipy import ndimage as nd
from paths import SITE
S = 512
flat = lambda col, a: Image.merge('RGBA', [Image.new('L', (S, S), v) for v in col] + [a])
def cut(f, top=1.):
    im = Image.open(f).convert('RGBA'); im.putalpha(im.getchannel('A').point(lambda v: 0 if v < 10 else v)); x0, y0, x1, y1 = im.getchannel('A').getbbox()
    im = im.crop((x0, y0, x1, y0 + int((y1 - y0) * top))); return im.crop(im.getchannel('A').getbbox())
def dress(im, name, fill, size, colour, contrast, edge=(9, 2.2, .72, (24, 28, 42)), drop=(13, .42), sharp=1., foot=None, quality=88):
    k = S * fill / max(im.size); im = im.resize((max(1, round(im.width * k)), max(1, round(im.height * k))), Image.LANCZOS)
    c = Image.new('RGBA', (S, S)); c.alpha_composite(im, ((S - im.width) // 2, (S - im.height) // 2 if foot is None else S - im.height - foot)); A = c.getchannel('A')
    rgb = ImageEnhance.Contrast(ImageEnhance.Color(c.convert('RGB')).enhance(colour)).enhance(contrast).convert('RGBA'); rgb.putalpha(A); out = Image.new('RGBA', (S, S))
    if drop:
        d = ImageChops.offset(A.filter(ImageFilter.GaussianBlur(11)), 0, drop[0]).point(lambda v: int(v * drop[1])); d.paste(0, (0, 0, S, drop[0] + 2)); out.alpha_composite(flat((14, 20, 36), d))   # offset cuộn vòng: bỏ vệt tràn lên mép trên
    w, blur, a, col = edge; out.alpha_composite(flat(col, A.filter(ImageFilter.MaxFilter(w)).filter(ImageFilter.GaussianBlur(blur)).point(lambda v: int(v * a)))); out.alpha_composite(rgb)
    f = SITE + f'icons/{name}.webp'; out.resize((size, size), Image.LANCZOS).filter(ImageFilter.UnsharpMask(sharp, 60, 0)).save(f, quality=quality, method=6, alpha_quality=92); print(name, os.path.getsize(f))
def items(src):
    for f in sorted(glob.glob(src + '/*.png')): dress(cut(f), os.path.basename(f)[:-4].replace('hunt_', ''), .90, 160, 1.12, 1.06)
def emotes(src):                                           # vẫy tay chỉ lấy nửa người cho thấy rõ bàn tay
    for n, top, foot in (('wave', .56, 0), ('dance', 1., 20), ('meditate', 1., 20)): dress(cut(f'{src}/{n}.png', top), 'emote-' + n, .92, 144, 1.12, 1.05, drop=(10, .36), foot=foot, quality=90)
def badges(src):
    for n in ('book', 'ball', 'star', 'leaf'): dress(cut(f'{src}/badge-{n}.png'), 'badge-' + n, .94, 112, 1.15, 1.08, edge=(7, 2, .6, (22, 26, 40)), drop=None, sharp=.9)
def picks(src):                                            # ô chọn nhân vật: cắt sát mặt, gấp đôi cỡ hiện để nét trên màn mịn
    for f in sorted(glob.glob(src + '/pick_*.png')):
        im = Image.open(f).convert('RGB'); w, h = im.size; toon = 'toon' in f; cw = w * (.86 if toon else .70); ch = cw * 19 / 22; y = h * (.015 if toon else .055); x = (w - cw) / 2
        im = im.crop((round(x), round(y), round(x + cw), round(y + ch))).resize((264, 228), Image.LANCZOS).filter(ImageFilter.UnsharpMask(.7, 40, 1))
        o = SITE + f'textures/{os.path.basename(f)[:-4]}.webp'; im.save(o, quality=84, method=6); print(os.path.basename(o), os.path.getsize(o) // 1024, 'KB')
def trees(src):
    m = np.asarray(Image.open(src + '/trees.png').convert('RGBA'), np.float32) / 255; h, w = m.shape[0] // 2, m.shape[1] // 2
    half = lambda q: q.reshape(q.shape[0] // 2, 2, q.shape[1] // 2, 2, -1).mean((1, 3)); a = m[..., 3:]; pm, al = half(m[..., :3] * a), half(a)
    rgb = np.where(al > .02, pm / np.maximum(al, .02), 0); al = al[..., 0]; out = np.zeros_like(rgb); q = h // 2
    for x, y, cw in [(i * q, 0, q) for i in range(4)] + [(0, q, q * 2), (q * 2, q, q * 2)]:
        s = (slice(y, y + q), slice(x, x + cw)); C, A = rgb[s], al[s].copy(); A[:4] = 0; A[:, :3] = 0; A[:, -3:] = 0
        res = np.where(A[..., None] > .02, C, 0); fill = C * A[..., None]
        for sg in (2, 5, 12, 30, 80, 160):                 # vùng trong suốt mang màu lá gần nhất, thu nhỏ không bị viền tối
            bc, bw = nd.gaussian_filter(fill, (sg, sg, 0), mode='nearest', truncate=3), nd.gaussian_filter(A, sg, mode='nearest', truncate=3); hole = (A < .02) & (res.sum(2) == 0) & (bw > .003); res[hole] = (bc / np.maximum(bw, 1e-5)[..., None])[hole]
        out[s] = res; al[s] = A
    A2 = half(al[..., None]); rgba = np.dstack([np.where(A2 > .03, half(out * al[..., None]) / np.maximum(A2, .03), half(out)), A2]); f = SITE + 'textures/tree_far.webp'
    Image.fromarray(np.clip(rgba * 255 + .5, 0, 255).astype(np.uint8)).save(f, quality=82, method=6); print('tree_far', os.path.getsize(f) // 1024, 'KB')
def covers(src):                                           # bìa hồ sơ: kệ sách dựng trong Blender, ba ảnh còn lại chụp thẳng trong game
    for f in sorted(glob.glob(src + '/cover_*.png')):
        im = Image.open(f).convert('RGB'); h = round(im.width * 640 / 1520); y = round((im.height - h) * float(os.environ.get('COVER_TOP', .5))); im = im.crop((0, y, im.width, y + h)).resize((1520, 640), Image.LANCZOS)
        o = SITE + f'textures/{os.path.basename(f)[:-4]}.webp'; im.filter(ImageFilter.UnsharpMask(.8, 45, 2)).save(o, quality=80, method=6); print(os.path.basename(o), os.path.getsize(o) // 1024, 'KB')
if __name__ == '__main__': globals()[sys.argv[1]](sys.argv[2])
