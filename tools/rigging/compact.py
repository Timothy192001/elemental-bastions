# Rewrite a GLB keeping only bufferViews/accessors that are still referenced (drops dead bytes).
import sys, json, struct
sys.path.insert(0, sys.argv[1]); from gltf import GLB
g = GLB(sys.argv[2]); j = g.json
used_acc = set()
def walk(o):
    if isinstance(o, dict):
        for k, v in o.items():
            if k in ('input', 'output', 'indices', 'inverseBindMatrices') and isinstance(v, int): used_acc.add(v)
            elif k == 'attributes': used_acc.update(v.values())
            else: walk(v)
    elif isinstance(o, list):
        for v in o: walk(v)
for key in ('meshes', 'skins', 'animations'): walk(j.get(key, []))
used_bv = {j['accessors'][a]['bufferView'] for a in used_acc}
for im in j.get('images', []):
    if 'bufferView' in im: used_bv.add(im['bufferView'])
bvmap = {}; out = bytearray(); bvs = []
for i in sorted(used_bv):
    bv = dict(j['bufferViews'][i]); data = g.bin[bv.get('byteOffset', 0): bv.get('byteOffset', 0) + bv['byteLength']]
    bv['byteOffset'] = len(out); out.extend(data)
    while len(out) % 4: out.append(0)
    bvmap[i] = len(bvs); bvs.append(bv)
accmap = {}; accs = []
for i in sorted(used_acc):
    a = dict(j['accessors'][i]); a['bufferView'] = bvmap[a['bufferView']]; accmap[i] = len(accs); accs.append(a)
def fix(o):
    if isinstance(o, dict):
        for k, v in list(o.items()):
            if k in ('input', 'output', 'indices', 'inverseBindMatrices') and isinstance(v, int): o[k] = accmap[v]
            elif k == 'attributes': o[k] = {kk: accmap[vv] for kk, vv in v.items()}
            else: fix(v)
    elif isinstance(o, list):
        for v in o: fix(v)
for key in ('meshes', 'skins', 'animations'): fix(j.get(key, []))
for im in j.get('images', []):
    if 'bufferView' in im: im['bufferView'] = bvmap[im['bufferView']]
j['bufferViews'] = bvs; j['accessors'] = accs; j['buffers'] = [{'byteLength': len(out)}]
js = json.dumps(j, separators=(',', ':')).encode()
while len(js) % 4: js += b' '
open(sys.argv[3], 'wb').write(struct.pack('<III', 0x46546C67, 2, 28 + len(js) + len(out)) + struct.pack('<II', len(js), 0x4E4F534A) + js + struct.pack('<II', len(out), 0x004E4942) + bytes(out))
print(sys.argv[3], 28 + len(js) + len(out))
