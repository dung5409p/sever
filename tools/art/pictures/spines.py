"""Gáy sách cho kệ thư viện: 24 cuốn, chữ và chỉ dập vàng. Args: <ảnh màu> <ảnh mặt nạ vàng>"""
import os, sys; sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
import numpy as np
from PIL import Image, ImageDraw, ImageFont
from scipy.ndimage import gaussian_filter
from paths import FONTS
W, H, N = 256, 1536, 24
NAVY, RED, GREEN, OCHRE, TEAL, BROWN, CREAM, WINE, SLATE = (24, 42, 84), (148, 34, 30), (30, 78, 56), (190, 128, 40), (22, 96, 104), (92, 54, 32), (226, 210, 176), (96, 24, 44), (58, 68, 84)
BOOKS = [('QUỐC ÂM THI TẬP', 'NGUYỄN TRÃI', RED), ('BÌNH NGÔ ĐẠI CÁO', 'NGUYỄN TRÃI', NAVY), ('ỨC TRAI THI TẬP', 'NGUYỄN TRÃI', GREEN), ('DƯ ĐỊA CHÍ', 'NGUYỄN TRÃI', BROWN), ('QUÂN TRUNG TỪ MỆNH TẬP', 'NGUYỄN TRÃI', WINE), ('TRUYỆN KIỀU', 'NGUYỄN DU', OCHRE),
         ('CHINH PHỤ NGÂM', 'ĐẶNG TRẦN CÔN', TEAL), ('HỒNG ĐỨC QUỐC ÂM THI TẬP', '', SLATE), ('ĐẠI VIỆT SỬ KÝ TOÀN THƯ', 'I', RED), ('ĐẠI VIỆT SỬ KÝ TOÀN THƯ', 'II', RED), ('ĐẠI VIỆT SỬ KÝ TOÀN THƯ', 'III', RED), ('TỪ ĐIỂN TIẾNG VIỆT', '', NAVY),
         ('NGỮ VĂN', '12', CREAM), ('TOÁN', '11', TEAL), ('VẬT LÍ', '10', NAVY), ('HÓA HỌC', '11', GREEN), ('SINH HỌC', '12', OCHRE), ('LỊCH SỬ', '10', BROWN),
         ('ĐỊA LÍ', '12', SLATE), ('TIẾNG ANH', '11', WINE), ('TIN HỌC', '10', CREAM), ('ATLAT ĐỊA LÍ VIỆT NAM', '', TEAL), ('CA DAO TỤC NGỮ', '', GREEN), ('THIÊN VĂN HỌC', '', NAVY)]


def spine(i):
    title, by, col = BOOKS[i]; r = np.random.default_rng(100 + i); im = Image.new('RGB', (W, H), col); gold = Image.new('L', (W, H)); g, d = ImageDraw.Draw(gold), ImageDraw.Draw(im); light = sum(col) > 480
    def band(y, t): g.rectangle((0, y, W, y + t), fill=255)
    for y, t in ((70, 9), (92, 3), (H - 80, 9), (H - 98, 3)): band(y, t)
    style = 0 if title.startswith('ĐẠI VIỆT') else i % 4
    if style == 0:                                                    # ô nhãn sậm màu giữa hai gờ
        d.rectangle((0, 250, W, 960), fill=tuple(int(c * (.55 if not light else .30)) for c in col)); [band(y, t) for y, t in ((246, 5), (262, 2), (948, 2), (956, 5))]
    elif style == 1: [band(y, 4) for y in (190, 1040, 1064, 1180)]
    elif style == 2:
        for k in range(5):                                            # hoa văn quả trám
            cy, s = 1080 + k * 62, 26; g.polygon([(W / 2, cy - s), (W / 2 + s, cy), (W / 2, cy + s), (W / 2 - s, cy)], outline=255, width=4)
        [band(y, 3) for y in (1030, 1376)]
    else: d.rectangle((0, 1010, W, 1230), fill=(214, 168, 74) if not light else (150, 34, 32)); [band(y, 5) for y in (1000, 1232)]
    size = 118                                                        # tên sách chạy dọc gáy
    while size > 40 and ImageDraw.Draw(im).textlength(title, font=ImageFont.truetype(FONTS + 'BeVietnamPro-Bold.ttf', size)) > (680 if style == 0 else 790): size -= 2
    t = Image.new('L', (1000, W)); ImageDraw.Draw(t).text((500, W / 2), title, 255, ImageFont.truetype(FONTS + 'BeVietnamPro-Bold.ttf', size), 'mm'); t = t.rotate(-90, expand=True); y = 104 if style == 0 else 110
    if light: im.paste((120, 30, 34) if style else (244, 226, 186), (0, y), t)
    else: gold.paste(255, (0, y), t)
    if by:
        s = Image.new('L', (420, W)); f = ImageFont.truetype(FONTS + 'BeVietnamPro-SemiBold.ttf', 50 if len(by) > 3 else 96); ImageDraw.Draw(s).text((210, W / 2), by, 255, f, 'mm'); s = s.rotate(-90 if len(by) > 3 else 0, expand=True)
        if len(by) > 3:
            if style < 2: im.paste((120, 30, 34), (0, 1015), s) if light else gold.paste(255, (0, 1015), s)
        elif style != 2: im.paste((120, 30, 34) if light and style != 3 else (250, 238, 210), (-82, 1000 if style == 3 else 1060), s)
        else: im.paste((120, 30, 34) if light else (250, 238, 210), (-82, 820), s)
    a = np.asarray(im, np.float32); weave = gaussian_filter(r.normal(0, 1, (H, W)), 1.1) * 2.4
    x = np.linspace(-1, 1, W)[None]; wear = np.clip(np.abs(x) - .90, 0, 1) * 4 + np.clip(.035 - np.minimum(np.arange(H), H - 1 - np.arange(H))[:, None] / H, 0, 1) * 9; wear = wear * (.5 + .5 * np.clip(weave * 2.2, -1, 1))
    a = a * (1 + weave[..., None] * .06); a = a + (np.array((206, 186, 152)) - a) * np.clip(wear, 0, .55)[..., None]
    m = np.asarray(gold, np.float32) / 255 * np.clip(1.02 - np.clip(weave - .42, 0, 1) * 1.6, 0, 1)
    return np.uint8(np.clip(a, 0, 255)), np.uint8(m * 255)


if __name__ == '__main__':
    both = [spine(i) for i in range(N)]; Image.fromarray(np.concatenate([b[0] for b in both], 1)).save(sys.argv[1]); Image.fromarray(np.concatenate([b[1] for b in both], 1)).save(sys.argv[2]); print(N, 'gáy sách')
