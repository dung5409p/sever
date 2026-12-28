"""Dòng chữ THPT NGUYỄN TRÃI trên thanh đầu trang. Ghi site/wordmark.svg."""
import os, sys
sys.path[:0] = [os.path.dirname(os.path.abspath(__file__)), os.path.dirname(os.path.dirname(os.path.abspath(__file__)))]
import glyphs as G
from paths import PAGE


def words(cap=40., gap=15.):
    a, w1 = G.line('THPT', 'Black', cap, track=1.4); b, w2 = G.line('NGUYỄN TRÃI', 'Black', cap, track=1.0)
    return G.svg(a), G.svg(b, lambda x, y: (x + w1 + gap, y)), w1 + gap + w2


if __name__ == '__main__':
    a, b, w = words(); f = PAGE + 'wordmark.svg'; ramp = lambda i, *c: f'<linearGradient id="{i}" x1="0" y1="-58" x2="0" y2="2" gradientUnits="userSpaceOnUse">' + ''.join(f'<stop offset="{o}" stop-color="{k}"/>' for o, k in c) + '</linearGradient>'
    open(f, 'w', encoding='utf8', newline='\n').write(f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="-1 -65 {w + 2:.0f} 68"><defs>{ramp("g", (0, "#ffe3a1"), (.55, "#f6bb45"), (1, "#e2932a"))}{ramp("w", (.2, "#fff"), (1, "#dfe8f6"))}</defs><path fill="url(#g)" d="{a}"/><path fill="url(#w)" d="{b}"/></svg>\n'); print(f, os.path.getsize(f), 'byte')
