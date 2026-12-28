# Lattices -> light triangle meshes. blender -P mesh.py -- grid.npz mesh.npz
import sys, os, time
sys.path[:0] = [os.path.dirname(os.path.abspath(__file__)), os.path.dirname(os.path.dirname(os.path.abspath(__file__)))]
import bpy, bmesh, openvdb
import numpy as np
from sdf import make_object, verts_of, decimate

src, dst = sys.argv[sys.argv.index('--') + 1:][:2]; Z = np.load(src); out = {}
for n in sorted({k.split('/')[0] for k in Z.files}):
    t = time.time(); a, lo, (h, tris, half) = Z[n + '/a'].astype(np.float32), Z[n + '/lo'], Z[n + '/m']
    g = openvdb.FloatGrid(4 * h); g.copyFromArray(a); g.transform = openvdb.createLinearTransform(h); g.gridClass = openvdb.GridClass.LEVEL_SET
    v, q = g.convertToQuads(); ob = make_object(n, v + lo, q[:, ::-1]); me = ob.data; n0 = len(q) * 2
    if half:
        bm = bmesh.new(); bm.from_mesh(me); bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], dist=1e-5, plane_co=(0, 0, 0), plane_no=(1, 0, 0), clear_inner=True); bm.to_mesh(me); bm.free()
    decimate(ob, tris); bm = bmesh.new(); bm.from_mesh(me); bmesh.ops.triangulate(bm, faces=bm.faces[:]); bmesh.ops.remove_doubles(bm, verts=bm.verts[:], dist=1e-4)
    bmesh.ops.delete(bm, geom=[f for f in bm.faces if f.calc_area() < 1e-10], context='FACES'); bm.to_mesh(me); bm.free()
    P = verts_of(ob).astype(float); T = np.empty(len(me.polygons) * 3, np.int32); me.polygons.foreach_get('vertices', T); T = T.reshape(-1, 3)
    out[n + '/p'], out[n + '/t'] = P, T; bpy.data.objects.remove(ob); print(n, n0, '->', len(T), 'tris', round(time.time() - t, 1), 's', flush=True)
np.savez(dst, **out)
