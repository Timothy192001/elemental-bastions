# Make a phone-friendly game rock from a Poly Haven glTF: simplify the mesh (vertex clustering that
# keeps texture seams), recompute smooth normals, shrink the textures, and pack one GLB.
# usage: rock_lod.py <raw dir> <id> <target triangles> <texture px> <out.glb>
import sys, os, io, json, struct, numpy as np
from PIL import Image

raw, rid, target, tex_px, out = sys.argv[1], sys.argv[2], int(sys.argv[3]), int(sys.argv[4]), sys.argv[5]
g = json.load(open(os.path.join(raw, f'{rid}_1k.gltf')))
binb = open(os.path.join(raw, f'{rid}.bin'), 'rb').read()
CT = {5126: np.float32, 5125: np.uint32, 5123: np.uint16}
NC = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3}


def acc(i):
    a = g['accessors'][i]; v = g['bufferViews'][a['bufferView']]
    off = v.get('byteOffset', 0) + a.get('byteOffset', 0)
    dt = np.dtype(CT[a['componentType']]); n = NC[a['type']]
    return np.frombuffer(binb, dtype=dt, count=a['count'] * n, offset=off).reshape(a['count'], n).astype(np.float64)


prim = g['meshes'][0]['primitives'][0]
P = acc(prim['attributes']['POSITION']); UV = acc(prim['attributes']['TEXCOORD_0'])
I = acc(prim['indices']).astype(np.int64).reshape(-1, 3)
# Centre on the ground contact and scale to 1 m across (the game scales instances itself).
lo, hi = P.min(0), P.max(0)
size = (hi - lo).max()
P = (P - np.array([(lo[0] + hi[0]) / 2, lo[1], (lo[2] + hi[2]) / 2])) / size


def cluster(grid):
    lo, hi = P.min(0), P.max(0)
    cell = np.floor((P - lo) / ((hi - lo).max() / grid + 1e-9)).astype(np.int64)
    uvk = np.floor(UV * 8).astype(np.int64)  # keep separate texture islands apart
    key = cell[:, 0] * 1_000_003 + cell[:, 1] * 10_007 + cell[:, 2] + (uvk[:, 0] * 131 + uvk[:, 1]) * 7_919_000_003
    uniq, inv = np.unique(key, return_inverse=True)
    T = inv[I]
    keep = (T[:, 0] != T[:, 1]) & (T[:, 1] != T[:, 2]) & (T[:, 0] != T[:, 2])
    T = T[keep]
    first = np.unique(np.sort(T, axis=1), axis=0, return_index=True)[1]
    T = T[np.sort(first)]  # drop duplicate triangles, keep winding
    n = len(uniq)
    cnt = np.bincount(inv, minlength=n)[:, None]
    # Position: the mean over the whole grid cell (ignoring texture islands), so points split at a
    # texture seam stay welded together and no cracks open.
    ckey = cell[:, 0] * 1_000_003 + cell[:, 1] * 10_007 + cell[:, 2]
    _, cinv = np.unique(ckey, return_inverse=True)
    CP = np.zeros((cinv.max() + 1, 3)); np.add.at(CP, cinv, P)
    CP /= np.bincount(cinv)[:, None]
    NP = np.zeros((n, 3)); NP[inv] = CP[cinv]
    NU = np.zeros((n, 2)); np.add.at(NU, inv, UV); NU /= cnt
    return NP, NU, T


best = None
for grid in range(6, 60):
    NP, NU, T = cluster(grid)
    best = (grid, NP, NU, T)
    if len(T) >= target: break
grid, NP, NU, T = best
# Drop vertices no triangle uses.
used = np.unique(T); remap = -np.ones(len(NP), np.int64); remap[used] = np.arange(len(used))
NP, NU, T = NP[used], NU[used], remap[T]
# Smooth normals shared across texture seams (by position), area-weighted.
fn = np.cross(NP[T[:, 1]] - NP[T[:, 0]], NP[T[:, 2]] - NP[T[:, 0]])
# Keep the original winding: flip if most faces point inward.
centre = NP.mean(0)
if np.sum(((NP[T].mean(1) - centre) * fn).sum(1)) < 0:
    T = T[:, [0, 2, 1]]; fn = -fn
pk = np.round(NP * 2000).astype(np.int64); pk = pk[:, 0] * 1_000_003 + pk[:, 1] * 10_007 + pk[:, 2]
_, pinv = np.unique(pk, return_inverse=True)
acc_n = np.zeros((pinv.max() + 1, 3))
for k in range(3): np.add.at(acc_n, pinv[T[:, k]], fn)
NN = acc_n[pinv]; NN /= np.linalg.norm(NN, axis=1, keepdims=True) + 1e-12
# no zero-area triangles or zero normals (a zero normal lights to NaN, which bloom turns into black boxes)
_ar = np.linalg.norm(np.cross(NP[T[:, 1]] - NP[T[:, 0]], NP[T[:, 2]] - NP[T[:, 0]]), axis=1)
T = T[_ar > 1e-9]
_bad = np.linalg.norm(NN, axis=1) < 0.5
NN[_bad] = (NP[_bad] - NP.mean(0)) / (np.linalg.norm(NP[_bad] - NP.mean(0), axis=1, keepdims=True) + 1e-12)
print(f'{rid}: {len(I)} -> {len(T)} triangles (grid {grid}), {len(NP)} vertices')

# ---- textures ----
def jpg(name, px, q):
    im = Image.open(os.path.join(raw, name)).convert('RGB').resize((px, px), Image.LANCZOS)
    b = io.BytesIO(); im.save(b, 'JPEG', quality=q, optimize=True); return b.getvalue()
imgs = [jpg(f'{rid}_diff_1k.jpg', tex_px, 84), jpg(f'{rid}_nor_gl_1k.jpg', tex_px, 90), jpg(f'{rid}_arm_1k.jpg', tex_px // 2, 84)]

# ---- GLB ----
blob = bytearray(); views = []
def add(data, target=None):
    while len(blob) % 4: blob.append(0)
    off = len(blob); blob.extend(data); v = {'buffer': 0, 'byteOffset': off, 'byteLength': len(data)}
    if target: v['target'] = target
    views.append(v); return len(views) - 1
pos = NP.astype(np.float32); nor = NN.astype(np.float32); uv = NU.astype(np.float32); idx = T.astype(np.uint16).ravel()
accs = [
    {'bufferView': add(pos.tobytes(), 34962), 'componentType': 5126, 'count': len(pos), 'type': 'VEC3', 'min': pos.min(0).tolist(), 'max': pos.max(0).tolist()},
    {'bufferView': add(nor.tobytes(), 34962), 'componentType': 5126, 'count': len(nor), 'type': 'VEC3'},
    {'bufferView': add(uv.tobytes(), 34962), 'componentType': 5126, 'count': len(uv), 'type': 'VEC2'},
    {'bufferView': add(idx.tobytes(), 34963), 'componentType': 5123, 'count': len(idx), 'type': 'SCALAR'},
]
images = [{'bufferView': add(b), 'mimeType': 'image/jpeg'} for b in imgs]
gl = {
    'asset': {'version': '2.0', 'generator': 'elemental-bastions rock_lod.py (Poly Haven CC0 source)'},
    'scene': 0, 'scenes': [{'nodes': [0]}], 'nodes': [{'mesh': 0, 'name': rid}],
    'meshes': [{'name': rid, 'primitives': [{'attributes': {'POSITION': 0, 'NORMAL': 1, 'TEXCOORD_0': 2}, 'indices': 3, 'material': 0}]}],
    'materials': [{'name': rid, 'pbrMetallicRoughness': {'baseColorTexture': {'index': 0}, 'metallicRoughnessTexture': {'index': 2}, 'metallicFactor': 1, 'roughnessFactor': 1},
                   'normalTexture': {'index': 1}, 'occlusionTexture': {'index': 2}}],
    'textures': [{'source': 0, 'sampler': 0}, {'source': 1, 'sampler': 0}, {'source': 2, 'sampler': 0}],
    'samplers': [{'magFilter': 9729, 'minFilter': 9987, 'wrapS': 10497, 'wrapT': 10497}],
    'images': images, 'accessors': accs, 'bufferViews': views, 'buffers': [{'byteLength': len(blob)}],
}
while len(blob) % 4: blob.append(0)
gl['buffers'][0]['byteLength'] = len(blob)
js = json.dumps(gl, separators=(',', ':')).encode()
while len(js) % 4: js += b' '
open(out, 'wb').write(struct.pack('<III', 0x46546C67, 2, 28 + len(js) + len(blob)) + struct.pack('<II', len(js), 0x4E4F534A) + js + struct.pack('<II', len(blob), 0x004E4942) + bytes(blob))
print('wrote', out, (28 + len(js) + len(blob)) // 1024, 'KB')
