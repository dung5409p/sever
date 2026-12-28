# Blender: áo đã rủ + tay, đầu, đai, bệ -> một khối kín. Args: robe.npz out.npz voxel [ảnh]
import sys, os, time; sys.path[:0] = [os.path.dirname(os.path.abspath(__file__)), os.path.dirname(os.path.dirname(os.path.abspath(__file__)))]
import bpy, openvdb
for o in list(bpy.data.objects): bpy.data.objects.remove(o)
from nt_parts import *
src, out, vox, *look = sys.argv[sys.argv.index('--') + 1:]; vox = float(vox); D = np.load(src); t = time.time()
LO, HI = np.array((-.66, -.05, -.66)), np.array((.66, 1.32, .74))
shells = []; thick = max(.010, vox * 2.6)
for a, b, w in (('v', 'q', 'h'), ('sv', 'sq', 'sh')):
    ob = make_object(a, D[a], D[b]); activate(ob)
    vg = ob.vertex_groups.new(name='hem'); hd = D[w]; high = D[a][:, 1] > 1.15; W_ = np.where((hd < .026) & ~high, 1., .52)
    for val in np.unique(W_): vg.add([int(i) for i in np.nonzero(W_ == val)[0]], float(val), 'REPLACE')
    m = ob.modifiers.new('s', 'SUBSURF'); m.levels = 1; bpy.ops.object.modifier_apply(modifier=m.name)
    if a == 'v':
        me = ob.data; cv = verts_of(ob); cq = np.array([p.vertices[:] for p in me.polygons])
    m = ob.modifiers.new('t', 'SOLIDIFY'); m.thickness = thick / .52; m.offset = 0; m.vertex_group = 'hem'; bpy.ops.object.modifier_apply(modifier=m.name)
    v = verts_of(ob); n4 = np.array([p.vertices[:] for p in ob.data.polygons if len(p.vertices) == 4], np.uint32)
    shells.append((v, n4)); bpy.data.objects.remove(ob)
print('shells', [len(v) for v, _ in shells], round(time.time() - t, 1), flush=True)
belt = np.nonzero((cv[:, 1] > .79) & (cv[:, 1] < .835) & (np.abs(cv[:, 0]) < .30) & (cv[:, 2] < .25))[0]
extras = build(cv, cq, belt)
fld = Field(extras, LO, HI, vox); print('extras', fld.dims, round(time.time() - t, 1), flush=True)
arr = fld.array
for v, q in shells:
    g = openvdb.FloatGrid.createLevelSetFromPolygons((v - fld.lo).astype(np.float32), quads=q, transform=openvdb.createLinearTransform(vox), halfWidth=4.0)
    b = np.empty(arr.shape, np.float32); g.copyToArray(b)
    np.clip(b, -fld.band, fld.band, out=b)
    k = np.float32(2.5 * vox); h = np.maximum(k - np.abs(arr - b), 0) / k
    arr = np.minimum(arr, b) - h * h * k * .25
    np.clip(arr, -fld.band, fld.band, out=arr)
fld.array = arr
v, q = fld.mesh(); print('body', len(v), round(time.time() - t, 1), flush=True)
hf = Field(head_field, (-.44, 1.03, -.21), (.44, 1.72, .22), vox * .62); hv, hq = hf.mesh(); print('head', len(hv), round(time.time() - t, 1), flush=True)
np.savez(out, v=v, q=q, hv=hv, hq=hq)
if look:                                                    # ảnh xem thử
    out = look[0]; obs = [make_object('body', v, q), make_object('head', hv, hq)]
    for e, n in zip(((1.6, 1.4, 3.9), (0, 1.1, 4.3), (-1.9, 1.7, 3.6), (-3.8, 1.5, .9)), 'abcd'): shot(out + '_' + n + '.jpg', (0, .82, .02), e, 60, (1000, 1300), obs)
    shot(out + '_e.jpg', (0, 1.12, .05), (.35, 1.2, 2.1), 70, (1300, 1300), obs)
    shot(out + '_f.jpg', (0, .72, .2), (-.5, 1.15, 1.9), 60, (1300, 1300), obs)
print('done', round(time.time() - t, 1))
