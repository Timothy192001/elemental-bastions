"""Shrink an animation-only .glb (speed pass): rotation keys become normalized 16-bit (glTF core allows it; three.js
GLTFLoader decodes them, error ~3e-5 per component), identical key-time lists are stored once, and the buffer is
rebuilt with only what is used. Nothing is dropped or resampled: every track keeps its keys.

usage: python3 tools/models/pack_anims.py in.glb out.glb
"""
import json, struct, sys
import numpy as np

COMP = {5126: (np.float32, 4), 5122: (np.int16, 2), 5123: (np.uint16, 2), 5121: (np.uint8, 1), 5120: (np.int8, 1), 5125: (np.uint32, 4)}
NCOMP = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4, 'MAT4': 16}


def read_glb(path):
    b = open(path, 'rb').read()
    magic, ver, total = struct.unpack('<III', b[:12])
    assert magic == 0x46546C67
    off = 12
    js = binc = None
    while off < total:
        ln, typ = struct.unpack('<II', b[off:off + 8])
        chunk = b[off + 8:off + 8 + ln]
        if typ == 0x4E4F534A:
            js = json.loads(chunk)
        elif typ == 0x004E4942:
            binc = chunk
        off += 8 + ln
    return js, binc


def accessor_array(js, binc, i):
    a = js['accessors'][i]
    bv = js['bufferViews'][a['bufferView']]
    dt, size = COMP[a['componentType']]
    n = NCOMP[a['type']]
    start = bv.get('byteOffset', 0) + a.get('byteOffset', 0)
    stride = bv.get('byteStride', 0)
    assert stride in (0, size * n), 'interleaved data not handled'
    arr = np.frombuffer(binc, dtype=dt, count=a['count'] * n, offset=start).reshape(a['count'], n)
    if a.get('normalized'):
        arr = np.maximum(arr.astype(np.float64) / np.iinfo(dt).max, -1.0)
    return arr


def main(src, dst):
    js, binc = read_glb(src)
    assert not js.get('meshes'), 'animation-only files'
    out = bytearray()
    views = []
    accs = []

    def put(arr, comp, typ, normalized=False, minmax=False):
        nonlocal out
        while len(out) % 4:
            out.append(0)
        data = arr.tobytes()
        views.append({'buffer': 0, 'byteOffset': len(out), 'byteLength': len(data)})
        out += data
        a = {'bufferView': len(views) - 1, 'componentType': comp, 'count': int(arr.shape[0]), 'type': typ}
        if normalized:
            a['normalized'] = True
        if minmax:
            a['min'] = [float(v) for v in arr.min(axis=0)]
            a['max'] = [float(v) for v in arr.max(axis=0)]
        accs.append(a)
        return len(accs) - 1

    times = {}
    for anim in js['animations']:
        for s in anim['samplers']:
            t = accessor_array(js, binc, s['input']).astype(np.float32)
            key = t.tobytes()
            if key not in times:
                times[key] = put(t, 5126, 'SCALAR', minmax=True)  # input accessors need min / max
            v = accessor_array(js, binc, s['output'])
            path = None
            for ch in anim['channels']:
                if anim['samplers'][ch['sampler']] is s:
                    path = ch['target']['path']
            s['input'] = times[key]
            if path == 'rotation':
                q = np.clip(np.round(v.astype(np.float64) * 32767), -32767, 32767).astype(np.int16)
                s['output'] = put(q, 5122, 'VEC4', normalized=True)
            else:
                s['output'] = put(v.astype(np.float32), 5126, js_type(v))
    js['accessors'] = accs
    js['bufferViews'] = views
    while len(out) % 4:
        out.append(0)
    js['buffers'] = [{'byteLength': len(out)}]
    jb = json.dumps(js, separators=(',', ':')).encode()
    while len(jb) % 4:
        jb += b' '
    total = 12 + 8 + len(jb) + 8 + len(out)
    with open(dst, 'wb') as f:
        f.write(struct.pack('<III', 0x46546C67, 2, total))
        f.write(struct.pack('<II', len(jb), 0x4E4F534A) + jb)
        f.write(struct.pack('<II', len(out), 0x004E4942) + bytes(out))
    print(f'{src}: {sum(1 for _ in open(src, "rb").read())} -> {total} bytes, {len(times)} distinct key-time lists, {len(accs)} accessors')


def js_type(v):
    return {1: 'SCALAR', 2: 'VEC2', 3: 'VEC3', 4: 'VEC4'}[v.shape[1]]


if __name__ == '__main__':
    main(sys.argv[1], sys.argv[2])
