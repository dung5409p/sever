"""Đóng dải khung vụ nổ và cụm khói thành ảnh cho game. R = nhiệt (căn bậc hai), G = độ sáng khói, B = độ đặc."""
import os, sys; sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
import numpy as np
from PIL import Image
from paths import SITE
def fade(n, a, b):
    v = np.abs((np.arange(n) + .5) / n * 2 - 1); X, Y = np.meshgrid(v, v); t = np.clip((b - np.maximum(X, Y)) / (b - a), 0, 1); return t * t * (3 - 2 * t)
f = np.load('boom.npy'); n = f.shape[1]; m = fade(n, .86, .985)
print('E max theo khung', [round(float(x), 2) for x in f[::8, ..., 0].max((1, 2))])
S = np.zeros((8 * n, 8 * n, 3))
for i, q in enumerate(f):
    E, C, A = q[..., 0] * m, q[..., 1], q[..., 2] * m
    late = i / 63; A = A * (1 - .25 * late ** 3)
    # Vùng trong suốt mang màu của viền gần nhất để nén không loang tối vào mép khói
    w = A > .02; C = np.where(w, C, C[w].mean() if w.any() else .5)
    S[(i // 8) * n:(i // 8 + 1) * n, (i % 8) * n:(i % 8 + 1) * n] = np.stack([np.sqrt(np.clip(E / 5, 0, 1)), C, A], -1)
im = Image.fromarray((np.clip(S, 0, 1) * 255 + .5).astype('u1')); im.save(SITE + 'textures/fx_boom.webp', quality=86, method=6); im.resize((1024, 1024), Image.LANCZOS).save(SITE + 'textures/fx_boom_1k.webp', quality=84, method=6)
P = np.zeros((512, 512, 3)); m = fade(256, .72, .97)
for i, (sd, k) in enumerate(((21, 12), (34, 16), (21, 46), (34, 52))):
    q = np.load(f'puff_{sd}.npy')[k]; A = q[..., 2] * m; w = A > .02; C = np.where(w, q[..., 1], q[..., 1][w].mean()); P[(i // 2) * 256:(i // 2 + 1) * 256, (i % 2) * 256:(i % 2 + 1) * 256] = np.stack([np.zeros_like(A), C, A], -1)
Image.fromarray((np.clip(P, 0, 1) * 255 + .5).astype('u1')).save(SITE + 'textures/fx_puffs.webp', quality=90, method=6)
