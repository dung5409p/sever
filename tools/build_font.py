"""Phông chữ của game: cắt "Be Vietnam Pro" (OFL) còn đúng bộ chữ Việt + Latin, xuất woff2.

  pip install fonttools brotli
  python tools/build_font.py tools/art/fonts site/assets/fonts

- Thu nhỏ 3.5% và lấy độ cao dòng của Arial nên thay vào giao diện cũ không xô lệch.
- Chữ số rộng bằng nhau: đồng hồ, tiền, phần trăm không nhảy khi đổi số.
- Vẽ thêm các ký hiệu game dùng mà phông gốc không có; thiếu thì trình duyệt phải dò phông khác,
  lần đầu dò trên Windows làm trang khựng gần nửa giây.
- "Sriracha" (OFL) là chữ viết phấn trên bảng lớp, chỉ cắt bớt chứ không sửa nét.
"""
import math
import os
import sys

from fontTools import subset
from fontTools.pens.ttGlyphPen import TTGlyphPen
from fontTools.ttLib import TTFont

WEIGHTS = {"Regular": 400, "SemiBold": 600, "Bold": 700, "ExtraBold": 800, "Black": 900}
UPM = 1036  # 1000 / 0.965
STROKE = {400: 74, 600: 104, 700: 124, 800: 146, 900: 168}

CHARS = [*range(0x20, 0x7F), *range(0xA0, 0x100), 0x102, 0x103, 0x110, 0x111, 0x128, 0x129, 0x168, 0x169,
         0x1A0, 0x1A1, 0x1AF, 0x1B0, *range(0x1EA0, 0x1EFA), 0x300, 0x301, 0x302, 0x303, 0x306, 0x309, 0x31B, 0x323,
         *range(0x2010, 0x2016), *range(0x2018, 0x201F), 0x2022, 0x2026, 0x2039, 0x203A, 0x20AB, 0x20AC, 0x2122, 0x2212]


def stroke_line(points, t):
    """Đường gấp khúc có bề dày t, góc nối nhọn -> một đa giác."""
    left, right = [], []
    n = len(points)
    for i, (x, y) in enumerate(points):
        dirs = []
        if i:
            dirs.append((x - points[i - 1][0], y - points[i - 1][1]))
        if i < n - 1:
            dirs.append((points[i + 1][0] - x, points[i + 1][1] - y))
        norms = [(-dy / math.hypot(dx, dy), dx / math.hypot(dx, dy)) for dx, dy in dirs]
        nx, ny = sum(a for a, _ in norms), sum(b for _, b in norms)
        k = t / 2 * len(norms) / (nx * nx + ny * ny)
        left.append((x + nx * k, y + ny * k))
        right.append((x - nx * k, y - ny * k))
    return left + right[::-1]


def ring(cx, cy, r, t, n=40):
    outer = [(cx + (r + t / 2) * math.cos(-i * 2 * math.pi / n), cy + (r + t / 2) * math.sin(-i * 2 * math.pi / n)) for i in range(n)]
    inner = [(cx + (r - t / 2) * math.cos(i * 2 * math.pi / n), cy + (r - t / 2) * math.sin(i * 2 * math.pi / n)) for i in range(n)]
    return [(outer, True), (inner, False)]


def symbols(t):
    """ký tự -> (bề rộng, [đa giác])"""
    star = [((420 if i % 2 == 0 else 172) * math.sin(i * math.pi / 5) + 430, (420 if i % 2 == 0 else 172) * math.cos(i * math.pi / 5) + 330) for i in range(10)]
    head, shaft = 250, t / 2

    def arrow(turn):
        # mũi tên hướng lên rồi xoay quanh (400, 350)
        pts = [(0, 340), (head, 50), (shaft, 50), (shaft, -340), (-shaft, -340), (-shaft, 50), (-head, 50)]
        c, s = math.cos(turn), math.sin(turn)
        return [(400 + x * c - y * s, 350 + x * s + y * c) for x, y in pts]

    r = 176
    return {
        0x2605: (860, [star]),
        0x25B2: (760, [[(60, 90), (380, 650), (700, 90)]]),
        0x25BC: (760, [[(60, 650), (700, 650), (380, 90)]]),
        0x25B6: (760, [[(110, 50), (110, 690), (670, 370)]]),
        0x25C0: (760, [[(650, 50), (90, 370), (650, 690)]]),
        0x25B4: (560, [[(60, 170), (280, 520), (500, 170)]]),
        0x25BE: (560, [[(60, 500), (500, 500), (280, 150)]]),
        0x2713: (800, [stroke_line([(100, 350), (310, 120), (700, 620)], t)]),
        0x276F: (560, [stroke_line([(140, 640), (410, 350), (140, 60)], t)]),
        0x26A1: (680, [[(430, 790), (90, 310), (300, 310), (220, -70), (590, 440), (375, 440)]]),
        0x2191: (800, [arrow(0)]),
        0x2193: (800, [arrow(math.pi)]),
        0x2190: (800, [arrow(math.pi / 2)]),
        0x2192: (800, [arrow(-math.pi / 2)]),
        0x221E: (1000, ring(290, 330, r, t * 0.86) + ring(290 + 2 * r + 40, 330, r, t * 0.86)),
    }


def area(pts):
    return sum(a[0] * b[1] - b[0] * a[1] for a, b in zip(pts, pts[1:] + pts[:1])) / 2


def build(src, dst, weight):
    font = TTFont(src)
    options = subset.Options(hinting=False, layout_features=["kern", "mark", "mkmk", "ccmp", "locl", "liga"], name_IDs=["*"], notdef_outline=True, flavor="woff2")
    cut = subset.Subsetter(options)
    cut.populate(unicodes=CHARS)
    cut.subset(font)

    glyf, hmtx, cmap = font["glyf"], font["hmtx"], font.getBestCmap()
    # Số đều cột
    digits = [cmap[ord(c)] for c in "0123456789"]
    wide = max(hmtx[g][0] for g in digits)
    for g in digits:
        adv, lsb = hmtx[g]
        shift = round((wide - adv) / 2)
        glyph = glyf[g]
        if shift and glyph.numberOfContours > 0:
            glyph.coordinates.translate((shift, 0))
            glyph.recalcBounds(glyf)
        hmtx[g] = (wide, lsb + shift)

    order = font.getGlyphOrder()
    for code, (adv, shapes) in symbols(STROKE[weight]).items():
        pen = TTGlyphPen(None)
        for shape in shapes:
            pts, clockwise = shape if isinstance(shape, tuple) and isinstance(shape[1], bool) else (shape, True)
            pts = [(round(x), round(y)) for x, y in pts]
            if (area(pts) < 0) != clockwise:
                pts = pts[::-1]
            pen.moveTo(pts[0])
            for q in pts[1:]:
                pen.lineTo(q)
            pen.closePath()
        name = f"uni{code:04X}"
        glyph = pen.glyph()
        order.append(name)
        glyf[name] = glyph
        glyph.recalcBounds(glyf)
        hmtx[name] = (adv, glyph.xMin)
        for table in font["cmap"].tables:
            if table.isUnicode():
                table.cmap[code] = name
    font.setGlyphOrder(order)

    # Độ cao dòng như Arial
    font["head"].unitsPerEm = UPM
    font["hhea"].ascent, font["hhea"].descent, font["hhea"].lineGap = round(0.905 * UPM), -round(0.212 * UPM), round(0.033 * UPM)
    os2 = font["OS/2"]
    os2.sTypoAscender, os2.sTypoDescender, os2.sTypoLineGap = font["hhea"].ascent, font["hhea"].descent, font["hhea"].lineGap
    font.flavor = "woff2"
    font.save(dst)
    print(f"{os.path.basename(dst)}: {os.path.getsize(dst) / 1024:.1f} KB, {len(order)} glyphs")


def hand(src, dst):
    font = TTFont(src)
    cut = subset.Subsetter(subset.Options(hinting=False, layout_features=["kern", "mark", "mkmk", "ccmp", "locl"], notdef_outline=True))
    cut.populate(unicodes=[*CHARS, 0xB2, 0xB3, 0xD7, 0xF7, 0x2192, 0x221A, 0x2248, 0x2260, 0x2264, 0x2265])
    cut.subset(font)
    font.flavor = "woff2"
    font.save(dst)
    print(f"{os.path.basename(dst)}: {os.path.getsize(dst) / 1024:.1f} KB, {len(font.getGlyphOrder())} glyphs")


if __name__ == "__main__":
    source, target = sys.argv[1], sys.argv[2]
    for style, weight in WEIGHTS.items():
        build(os.path.join(source, f"BeVietnamPro-{style}.ttf"), os.path.join(target, f"be-vietnam-{weight}.woff2"), weight)
    hand(os.path.join(source, "Sriracha-Regular.ttf"), os.path.join(target, "sriracha.woff2"))
