# Clean a rock GLB made by rock_lod.py: drop zero-area triangles (left where the simplifier merged
# points) and replace any zero-length normal. A zero normal lights to NaN ("not a number"); the bloom
# effect then smears that one pixel into big black boxes on screen.
# usage: rock_fix.py <rock.glb>   (rewrites the file in place)
import sys, json, struct, numpy as np
path = sys.argv[1]
data = open(path, 'rb').read()
jl = struct.unpack_from('<I', data, 12)[0]
j = json.loads(data[20:20 + jl]); bl = struct.unpack_from('<I', data, 20 + jl)[0]
blob = bytearray(data[28 + jl:28 + jl + bl])
def view(ai, dt, n):
    a = j['accessors'][ai]; v = j['bufferViews'][a['bufferView']]
    off = v.get('byteOffset', 0) + a.get('byteOffset', 0)
    return np.frombuffer(blob, dt, a['count'] * n, off).reshape(a['count'], n).copy(), off
p = j['meshes'][0]['primitives'][0]
P, _ = view(p['attributes']['POSITION'], np.float32, 3)
N, noff = view(p['attributes']['NORMAL'], np.float32, 3)
T, ioff = view(p['indices'], np.uint16, 1); T = T.reshape(-1, 3)
ar = np.linalg.norm(np.cross(P[T[:, 1]] - P[T[:, 0]], P[T[:, 2]] - P[T[:, 0]]), axis=1)
keep = ar > 1e-9
T2 = T[keep]
bad = np.linalg.norm(N, axis=1) < 0.5
c = P.mean(0)
for i in np.where(bad)[0]:
    fn = np.zeros(3)
    for t in T2[(T2 == i).any(1)]:
        fn += np.cross(P[t[1]] - P[t[0]], P[t[2]] - P[t[0]])
    if np.linalg.norm(fn) < 1e-12: fn = P[i] - c
    N[i] = fn / (np.linalg.norm(fn) + 1e-12)
# write back: normals in place; indices shrink (pad the dropped ones as a repeat of a valid triangle
# is wrong, so instead shrink the accessor count)
blob[noff:noff + N.nbytes] = N.astype(np.float32).tobytes()
blob[ioff:ioff + T2.nbytes] = T2.astype(np.uint16).tobytes()
j['accessors'][p['indices']]['count'] = int(T2.size)
js = json.dumps(j, separators=(',', ':')).encode()
while len(js) % 4: js += b' '
open(path, 'wb').write(struct.pack('<III', 0x46546C67, 2, 28 + len(js) + len(blob)) + struct.pack('<II', len(js), 0x4E4F534A) + js + struct.pack('<II', len(blob), 0x004E4942) + bytes(blob))
print(f'{path}: dropped {int((~keep).sum())} zero-area triangles, fixed {int(bad.sum())} zero normals')
