"""Chân tóc: đường viền tóc quanh đầu, dùng chung cho ảnh da và cho mái tóc."""
import numpy as np
# góc nhìn từ tâm sọ: 0 là chính diện, 90 là tai, 180 là gáy -> độ cao (độ) mà từ đó trở lên có tóc
LINE = {'m': [(0, 30), (16, 31), (28, 33), (38, 30), (47, 20), (55, 8), (63, 0), (71, -10), (79, -14), (86, 4), (94, 9), (103, 7), (112, -6), (124, -24), (140, -33), (160, -37), (180, -38)],
        'f': [(0, 32), (14, 32), (26, 33), (36, 28), (46, 18), (55, 9), (64, 2), (72, -6), (79, -9), (86, 5), (94, 9), (103, 7), (112, -6), (124, -24), (140, -34), (160, -39), (180, -41)]}
def centre(p): return np.array([0, p.eye[1] + .016, p.eye[2] - .068])
def angles(P, p):
    d = P - centre(p); r = np.linalg.norm(d, axis=-1); return np.degrees(np.arctan2(np.abs(d[..., 0]), d[..., 2])), np.degrees(np.arcsin(np.clip(d[..., 1] / np.maximum(r, 1e-9), -1, 1))), r
def hairline(P, p, soft=7.):
    """0 trên mặt, 1 giữa tóc; mép thưa dần chừng 7 độ."""
    a, e, _ = angles(P, p); t = np.array(LINE[p.g], float); lim = np.interp(a, t[:, 0], t[:, 1]); jitter = 1.6 * np.sin(a * .9) + 1.1 * np.sin(a * 2.3 + 1); k = np.clip((e - lim - jitter + soft * .35) / soft, 0, 1); return k * k * (3 - 2 * k)
