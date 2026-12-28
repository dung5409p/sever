# Trouser hems ride on the shoes. The drape leaves the cloth a few millimetres off the heel and skinned to the shin,
# so any bend of the ankle pushed the heel through it. Hands the hem over to the foot and opens it slightly.
# Edits finished outfits in place:  python cuffs.py student_shirt.glb [student_vest.glb ...]
import json, struct, sys, numpy as np
KIND = {5120: 'i1', 5121: 'u1', 5122: 'i2', 5123: 'u2', 5125: 'u4', 5126: 'f4'}; WIDE = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4}
TROUSERS, FOOT, ANKLE = 1, (11, 14), .1222                  # palette slot, joints foot_r and foot_l, |x| of the ankle
ramp = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))


def cuffs(path, open_=.003):
    raw = bytearray(open(path, 'rb').read()); n = struct.unpack('<I', raw[12:16])[0]; js = json.loads(raw[20:20 + n]); base = 28 + n
    if js['asset'].get('extras', {}).get('cuffs'): return print(path, 'already done')
    node = next(x for x in js['nodes'] if 'mesh' in x); at = js['meshes'][node['mesh']]['primitives'][0]['attributes']
    def cells(name):                                       # the accessor's bytes: row offsets and element type
        a = js['accessors'][at[name]]; v = js['bufferViews'][a['bufferView']]; t = np.dtype('<' + KIND[a['componentType']]); c = WIDE[a['type']]
        return base + v.get('byteOffset', 0) + a.get('byteOffset', 0) + np.arange(a['count'])[:, None] * (v.get('byteStride') or t.itemsize * c) + np.arange(t.itemsize * c), t, c
    def get(name): i, t, c = cells(name); return np.frombuffer(np.frombuffer(raw, np.uint8)[i].tobytes(), t).reshape(-1, c).copy()
    def put(name, x): i, t, _ = cells(name); np.frombuffer(raw, np.uint8)[i] = np.frombuffer(x.astype(t).tobytes(), np.uint8).reshape(i.shape)
    q = get('POSITION').astype(float); s = np.array(node['scale']); o = np.array(node['translation']); p = q / 32767 * s + o
    j, w, slot = get('JOINTS_0'), get('WEIGHTS_0').astype(float) / 255, get('_SLOT')[:, 0]
    near = np.nonzero((slot == TROUSERS) & (p[:, 1] < .15))[0]; side = p[near, 0] > 0; y = p[near, 1]
    d = np.stack([p[near, 0] - np.where(side, ANKLE, -ANKLE), p[near, 2]], 1); r = np.maximum(np.linalg.norm(d, axis=1, keepdims=True), 1e-6)
    p[near[:, None], [0, 2]] += d / r * (open_ * ramp(.11, .05, y))[:, None]; put('POSITION', np.concatenate([np.round((p - o) / s * 32767)[:, :3], q[:, 3:]], 1))
    share = .95 * ramp(.150, .070, y); w[near] *= (1 - share)[:, None]; k = np.argmin(w[near], 1)
    j[near, k] = np.where(side, FOOT[1], FOOT[0]); w[near, k] = share
    b = np.floor(w * 255); short = (255 - b.sum(1)).astype(int); b[np.arange(len(b)), np.argmax(b, 1)] += short; put('JOINTS_0', j); put('WEIGHTS_0', b)
    js['asset'].setdefault('extras', {})['cuffs'] = 1; head = json.dumps(js, separators=(',', ':')).encode(); head += b' ' * (-len(head) % 4); body = bytes(raw[20 + n:])
    open(path, 'wb').write(struct.pack('<4sII', b'glTF', 2, 20 + len(head) + len(body)) + struct.pack('<I4s', len(head), b'JSON') + head + body); print(path, len(near), 'hem vertices')


if __name__ == '__main__':
    for f in sys.argv[1:]: cuffs(f)
