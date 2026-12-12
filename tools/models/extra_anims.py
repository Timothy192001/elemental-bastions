"""Extra captain clips (realism stage 7): copy chosen clips from a Quaternius UAL2 .glb onto the captains'
skeleton (node list of public/models/rigged/captain_anims.glb), unchanged, as an animation-only .glb.
Pack it after with pack_anims.py. Same space as rig_samurai.py's clips (it copies them the same way).

usage: python3 tools/models/extra_anims.py UAL2_Standard.glb public/models/rigged/captain_anims.glb out.glb Clip [Clip ...]
"""
import json, struct, sys
import numpy as np
from pack_anims import read_glb, accessor_array


def main(src, ref, dst, want):
    us, ub = read_glb(src)
    cs, _ = read_glb(ref)
    nodes = cs['nodes']
    byname = {n.get('name'): i for i, n in enumerate(nodes)}
    sname = {i: n.get('name') for i, n in enumerate(us['nodes'])}
    out = bytearray()
    views, accs, anims = [], [], []

    def put(arr, typ, minmax=False):
        nonlocal out
        while len(out) % 4:
            out.append(0)
        arr = np.ascontiguousarray(arr, dtype=np.float32)
        data = arr.tobytes()
        views.append({'buffer': 0, 'byteOffset': len(out), 'byteLength': len(data)})
        out += data
        a = {'bufferView': len(views) - 1, 'componentType': 5126, 'count': int(arr.shape[0]), 'type': typ}
        if minmax:
            a['min'] = [float(arr.min())]
            a['max'] = [float(arr.max())]
        accs.append(a)
        return len(accs) - 1

    found = set()
    for an in us.get('animations', []):
        if an['name'] not in want:
            continue
        found.add(an['name'])
        samplers, channels, cache = [], [], {}
        for ch in an['channels']:
            nm = sname.get(ch['target'].get('node'))
            tp = ch['target']['path']
            if nm not in byname or tp == 'scale':
                continue
            sp = an['samplers'][ch['sampler']]
            key = (sp['input'], sp['output'])
            if key not in cache:
                inp = accessor_array(us, ub, sp['input']).reshape(-1)
                outp = accessor_array(us, ub, sp['output'])
                ia = put(inp, 'SCALAR', True)
                oa = put(outp, 'VEC4' if tp == 'rotation' else 'VEC3')
                samplers.append({'input': ia, 'output': oa, 'interpolation': sp.get('interpolation', 'LINEAR')})
                cache[key] = len(samplers) - 1
            channels.append({'sampler': cache[key], 'target': {'node': byname[nm], 'path': tp}})
        anims.append({'name': an['name'], 'samplers': samplers, 'channels': channels})
    missing = sorted(set(want) - found)
    assert not missing, f'clips not found: {missing}'
    g = {'asset': {'version': '2.0', 'generator': 'extra_anims.py'}, 'scene': 0, 'scenes': cs['scenes'], 'nodes': nodes,
         'animations': anims, 'accessors': accs, 'bufferViews': views, 'buffers': [{'byteLength': len(out)}]}
    js = json.dumps(g, separators=(',', ':')).encode()
    while len(js) % 4:
        js += b' '
    while len(out) % 4:
        out.append(0)
    total = 12 + 8 + len(js) + 8 + len(out)
    blob = struct.pack('<III', 0x46546C67, 2, total) + struct.pack('<II', len(js), 0x4E4F534A) + js + struct.pack('<II', len(out), 0x004E4942) + bytes(out)
    open(dst, 'wb').write(blob)
    print(json.dumps({'clips': sorted(found), 'bytes': len(blob)}))


if __name__ == '__main__':
    main(sys.argv[1], sys.argv[2], sys.argv[3], sys.argv[4:])
