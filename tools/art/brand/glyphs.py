"""Chữ -> đường viền SVG lấy thẳng từ phông Be Vietnam Pro, có thể uốn theo một đường cong."""
import os
import numpy as np
from fontTools.pens.basePen import BasePen
from fontTools.ttLib import TTFont

FONTS = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'fonts')
_open = {}


def font(weight):
    if weight not in _open:
        f = TTFont(os.path.join(FONTS, f'BeVietnamPro-{weight}.ttf'))
        _open[weight] = (f, f.getGlyphSet(), f.getBestCmap(), f['head'].unitsPerEm, f['OS/2'].sCapHeight, kerning(f))
    return _open[weight]


def kerning(f):
    """Cặp chữ kéo sát nhau trong bảng GPOS."""
    out = {}
    if 'GPOS' not in f: return out
    g = f['GPOS'].table; want = {i for r in g.FeatureList.FeatureRecord if r.FeatureTag == 'kern' for i in r.Feature.LookupListIndex}
    for i in sorted(want):
        for st in g.LookupList.Lookup[i].SubTable:
            st = getattr(st, 'ExtSubTable', st)
            if st.LookupType != 2: continue
            if st.Format == 1:
                for a, ps in zip(st.Coverage.glyphs, st.PairSet):
                    for r in ps.PairValueRecord:
                        if r.Value1 and getattr(r.Value1, 'XAdvance', 0): out.setdefault((a, r.SecondGlyph), r.Value1.XAdvance)
            else:
                c1, c2 = st.ClassDef1.classDefs, st.ClassDef2.classDefs; back = {}
                for n, c in c2.items(): back.setdefault(c, []).append(n)
                for a in st.Coverage.glyphs:
                    for c, r in enumerate(st.Class1Record[c1.get(a, 0)].Class2Record):
                        if r.Value1 and getattr(r.Value1, 'XAdvance', 0):
                            for b in back.get(c, []): out.setdefault((a, b), r.Value1.XAdvance)
    return out


class Points(BasePen):
    """Mọi nét về dạng bậc ba, để uốn được từng điểm điều khiển."""
    def __init__(s, gs): super().__init__(gs); s.out = []
    def _moveTo(s, p): s.out.append(['M', p])
    def _lineTo(s, p): s.out.append(['L', p])
    def _curveToOne(s, a, b, c): s.out.append(['C', a, b, c])
    def _closePath(s): s.out.append(['z'])


def line(text, weight, cap, track=0., bend=None, stretch=1.):
    """Trả về (đường SVG, bề rộng). cap = chiều cao chữ hoa; gốc ở chân chữ bên trái; bend(x, y) -> điểm mới."""
    f, gs, cmap, upm, caph, kern = font(weight); k = cap / caph; x = 0.; out = []; last = None; adv = f['hmtx']
    for ch in text:
        g = cmap[ord(ch)]; x += kern.get((last, g), 0) * k * stretch if last else 0; pen = Points(gs); gs[g].draw(pen); out += [[q[0]] + [(x + a * k * stretch, -b * k) for a, b in q[1:]] for q in pen.out]; x += adv[g][0] * k * stretch + track; last = g
    return out, x - track


def svg(segs, place=lambda x, y: (x, y), digits=1):
    f = lambda v: (f'{v:.{digits}f}'.rstrip('0').rstrip('.') or '0').replace('-0.', '-.') if abs(v) >= .5 * 10 ** -digits else '0'
    return ''.join(q[0] + ' '.join(f(v) for p in q[1:] for v in place(*p)) for q in segs)


def dense(segs, step=30.):
    """Chẻ nét thẳng dài ra để uốn cong được."""
    out = []; at = first = None
    for q in segs:
        if q[0] == 'M': at = first = q[1]; out.append(q)
        elif q[0] in 'Lz':
            end = q[1] if q[0] == 'L' else first; n = max(1, int(np.ceil(np.hypot(end[0] - at[0], end[1] - at[1]) / step)))
            out += [['L', (at[0] + (end[0] - at[0]) * i / n, at[1] + (end[1] - at[1]) * i / n)] for i in range(1, n + (q[0] == 'L'))]
            if q[0] == 'z': out.append(q)
            at = end
        else: out.append(q); at = q[3]
    return out
