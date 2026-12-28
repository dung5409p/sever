# Blender: khối thô nhận chi tiết của khối mịn (pháp tuyến, bóng khe, dữ liệu màu). Args: low.npz high.npz out tam_giác_thân tam_giác_đầu cỡ_ảnh
import sys, os, time; sys.path[:0] = [os.path.dirname(os.path.abspath(__file__)), os.path.dirname(os.path.dirname(os.path.abspath(__file__)))]
import bpy
for o in list(bpy.data.objects): bpy.data.objects.remove(o)
from bake import *
import nt_censer as Z
low_src, high_src, out, tb, th, size = sys.argv[sys.argv.index('--') + 1:][:6]; tb, th, size = int(tb), int(th), int(size); t = time.time()
L = np.load(low_src); body = make_object('body', L['v'], L['q']); head = make_object('head', L['hv'], L['hq'])
decimate(body, 170000); decimate(head, 90000); print('pre', round(time.time() - t, 1), flush=True)
cull_hidden(body, (head,)); cull_hidden(head, (body,)); print('culled', round(time.time() - t, 1), flush=True)
decimate(body, tb); decimate(head, th)
zv, zq = Field(Z.field, Z.LO, Z.HI, .003).mesh(); pot = make_object('pot', zv, zq); decimate(pot, 30000); cull_hidden(pot, ()); decimate(pot, 5200)
bv = verts_of(body); wb = np.ones(len(bv)); wb[(np.abs(np.abs(bv[:, 0]) - .33) < .006) & (bv[:, 1] < .48)] = .3; wb[(np.abs(bv[:, 2] - .12) < .006) & (bv[:, 1] < .48) & (np.abs(bv[:, 0]) < .34)] = .3
w = np.concatenate([wb, np.full(len(head.data.vertices), 1.7), np.full(len(pot.data.vertices), .95)]).astype(F)
activate(body, head, pot); bpy.ops.object.join(); low = body
for p in low.data.polygons: p.use_smooth = True
unwrap_charts(low, 250, w); print('unwrapped', round(time.time() - t, 1), flush=True)
H = np.load(high_src); zv, zq = Field(Z.field, Z.LO, Z.HI, .0016).mesh(); highs = [make_object('hb', H['v'], H['q']), make_object('hh', H['hv'], H['hq']), make_object('hz', zv, zq)]
for h in highs: paint_high(h)
print('high', [len(h.data.vertices) for h in highs], round(time.time() - t, 1), flush=True)
export_npz(low, out + '.npz')
bake(low, highs, size, out)
print('all', round(time.time() - t, 1))
