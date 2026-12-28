# Quantised GLB writer (KHR_mesh_quantization): int16 positions, int8 (or, with fine, int16) normals, uint16 uv, uint8 colour.
import json, struct, numpy as np

def morton(p):
    q = ((p - p.min(0)) / np.maximum(np.ptp(p, axis=0).max(), 1e-9) * 1023).astype(np.uint64); k = np.zeros(len(p), np.uint64)
    for b in range(10):
        for a in range(3): k |= ((q[:, a] >> np.uint64(b)) & np.uint64(1)) << np.uint64(3 * b + a)
    return k

def write_glb(path, meshes):
    """meshes: list of dict(name, p, n, i, uv=None, color=None (n,3|4 0..1), pbr=None (n,2 0..1), at=(0,0,0))"""
    js = dict(asset=dict(version='2.0', generator='nguyentrai-forge'), extensionsUsed=['KHR_mesh_quantization'], extensionsRequired=['KHR_mesh_quantization'],
              scene=0, scenes=[dict(nodes=list(range(len(meshes))))], nodes=[], meshes=[], accessors=[], bufferViews=[], buffers=[])
    blob = bytearray()
    def view(a, target, stride=None):
        while len(blob) % 4: blob.append(0)
        v = dict(buffer=0, byteOffset=len(blob), byteLength=a.nbytes, target=target)
        if stride: v['byteStride'] = stride
        blob.extend(a.tobytes()); js['bufferViews'].append(v); return len(js['bufferViews']) - 1
    def acc(a, kind, ctype, norm, target=34962, stride=None, mm=False):
        d = dict(bufferView=view(a, target, stride), componentType=ctype, count=len(a) if kind != 'SCALAR' else a.size, type=kind)
        if norm: d['normalized'] = True
        if mm: d['min'] = a[:, :3].min(0).tolist(); d['max'] = a[:, :3].max(0).tolist()
        js['accessors'].append(d); return len(js['accessors']) - 1
    for m in meshes:
        p = np.asarray(m['p'], float); n = np.asarray(m['n'], float); i = np.asarray(m['i']).reshape(-1, 3)
        # triangles in spatial order, vertices in first-use order: kinder to both caches
        o = np.argsort(morton(p[i].mean(1)), kind='stable'); i = i[o]
        u, first = np.unique(i.ravel(), return_index=True); order = u[np.argsort(first)]; re = np.empty(len(p), np.int64); re[order] = np.arange(len(order)); i = re[i]; p, n = p[order], n[order]
        lo, hi = p.min(0), p.max(0); c = (lo + hi) / 2; s = float(max((hi - lo).max() / 2, 1e-6))
        q = np.zeros((len(p), 4), np.int16); q[:, :3] = np.round((p - c) / s * 32767)
        wide = bool(m.get('fine'))      # glossy skins need 16-bit normals, reflections show the steps of 8
        nq = np.zeros((len(p), 4), np.int16 if wide else np.int8); nq[:, :3] = np.round(n / np.maximum(np.linalg.norm(n, axis=1, keepdims=True), 1e-9) * (32767 if wide else 127))
        at = dict(POSITION=acc(q, 'VEC3', 5122, True, stride=8, mm=True), NORMAL=acc(nq, 'VEC3', 5122 if wide else 5120, True, stride=8 if wide else 4))
        if m.get('uv') is not None:
            uv = np.clip(np.asarray(m['uv'], float)[order], 0, 1).copy(); uv[:, 1] = 1 - uv[:, 1]
            at['TEXCOORD_0'] = acc(np.round(uv * 65535).astype(np.uint16), 'VEC2', 5123, True)
        if m.get('color') is not None:
            k = np.asarray(m['color'], float)[order]; k4 = np.full((len(k), 4), 255, np.uint8); k4[:, :k.shape[1]] = np.round(np.clip(k, 0, 1) * 255); at['COLOR_0'] = acc(k4, 'VEC4', 5121, True)
        if m.get('pbr') is not None:
            k = np.asarray(m['pbr'], float)[order]; k4 = np.zeros((len(k), 4), np.uint8); k4[:, :k.shape[1]] = np.round(np.clip(k, 0, 1) * 255); at['_PBR'] = acc(k4, 'VEC4', 5121, True)
        if m.get('flow') is not None:
            k = np.round(np.clip(np.asarray(m['flow'], float)[order], -1, 1) * 127).astype(np.int8); at['_FLOW'] = acc(k, 'VEC4', 5120, True)
        for key, attr_ in (('blink', '_BLINK'), ('smile', '_SMILE')):        # độ dời của nét mặt
            if m.get(key) is not None: at[attr_] = acc(np.round(np.clip(np.asarray(m[key], float)[order], -1, 1) * 127).astype(np.int8), 'VEC4', 5120, True)
        for key, attr_, width in (('joints', 'JOINTS_0', 4), ('weights', 'WEIGHTS_0', 4), ('slot', '_SLOT', 4)):
            if m.get(key) is not None:
                k = np.asarray(m[key])[order]; k4 = np.zeros((len(k), width), np.uint8); k = k.reshape(len(k), -1); k4[:, :k.shape[1]] = k; at[attr_] = acc(k4, 'VEC4', 5121, key == 'weights')
        idx = i.astype(np.uint16 if len(p) < 65536 else np.uint32).ravel()
        prim = dict(attributes=at, indices=acc(idx, 'SCALAR', 5123 if idx.dtype == np.uint16 else 5125, False, 34963))
        js['meshes'].append(dict(name=m['name'], primitives=[prim]))
        js['nodes'].append(dict(name=m['name'], mesh=len(js['meshes']) - 1, translation=(c + np.asarray(m.get('at', (0, 0, 0)))).tolist(), scale=[s] * 3))
    while len(blob) % 4: blob.append(0)
    js['buffers'].append(dict(byteLength=len(blob)))
    j = json.dumps(js, separators=(',', ':')).encode(); j += b' ' * (-len(j) % 4)
    with open(path, 'wb') as f:
        f.write(struct.pack('<III', 0x46546C67, 2, 12 + 8 + len(j) + 8 + len(blob))); f.write(struct.pack('<II', len(j), 0x4E4F534A)); f.write(j)
        f.write(struct.pack('<II', len(blob), 0x004E4942)); f.write(blob)
    return sum(len(np.asarray(m['i']).reshape(-1, 3)) for m in meshes), 28 + len(j) + len(blob)
