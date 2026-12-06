# Rig an unrigged samurai GLB with the Quaternius UAL 65-bone skeleton by weight transfer, and
# attach chosen animation clips. Output: one GLB, 1.85 tall, feet at y=0, facing +z.
# usage: rig_samurai.py <toolsdir> <samurai.glb> <UAL1.glb> <UAL2.glb> <out.glb> <report.json>
import sys, json, struct, numpy as np
sys.path.insert(0, sys.argv[1]); from gltf import GLB, world_mats, quat_mat
SAM, U1, U2, OUT, REPORT = sys.argv[2:7]
CLIPS1 = ['Idle_Loop', 'Walk_Loop', 'Jog_Fwd_Loop', 'Sprint_Loop', 'Jump_Start', 'Jump_Loop', 'Jump_Land', 'Roll',
          'Sword_Idle', 'Sword_Attack', 'Hit_Chest', 'Hit_Head', 'Death01',
          'Spell_Simple_Enter', 'Spell_Simple_Idle_Loop', 'Spell_Simple_Shoot', 'Punch_Cross']
CLIPS2 = ['Sword_Block', 'Sword_Dash', 'Sword_Regular_A', 'Sword_Regular_A_Rec', 'Sword_Regular_B', 'Sword_Regular_B_Rec',
          'Sword_Regular_C', 'Sword_Regular_Combo', 'Sword_Heavy_Combo', 'Hit_Knockback', 'NinjaJump_Start',
          'NinjaJump_Idle_Loop', 'NinjaJump_Land', 'Melee_Hook', 'OverhandThrow']
report = {}

def mat_quat(m):
    m = m[:3, :3]; t = np.trace(m)
    if t > 0:
        s = 0.5 / np.sqrt(t + 1); w = 0.25 / s; x = (m[2, 1] - m[1, 2]) * s; y = (m[0, 2] - m[2, 0]) * s; z = (m[1, 0] - m[0, 1]) * s
    elif m[0, 0] > m[1, 1] and m[0, 0] > m[2, 2]:
        s = 2 * np.sqrt(1 + m[0, 0] - m[1, 1] - m[2, 2]); w = (m[2, 1] - m[1, 2]) / s; x = 0.25 * s; y = (m[0, 1] + m[1, 0]) / s; z = (m[0, 2] + m[2, 0]) / s
    elif m[1, 1] > m[2, 2]:
        s = 2 * np.sqrt(1 + m[1, 1] - m[0, 0] - m[2, 2]); w = (m[0, 2] - m[2, 0]) / s; x = (m[0, 1] + m[1, 0]) / s; y = 0.25 * s; z = (m[1, 2] + m[2, 1]) / s
    else:
        s = 2 * np.sqrt(1 + m[2, 2] - m[0, 0] - m[1, 1]); w = (m[1, 0] - m[0, 1]) / s; x = (m[0, 2] + m[2, 0]) / s; y = (m[1, 2] + m[2, 1]) / s; z = 0.25 * s
    q = np.array([x, y, z, w]); return q / np.linalg.norm(q)

def rot_between(a, b):
    a = a / np.linalg.norm(a); b = b / np.linalg.norm(b); v = np.cross(a, b); c = np.dot(a, b)
    if np.linalg.norm(v) < 1e-9: return np.eye(3)
    vx = np.array([[0, -v[2], v[1]], [v[2], 0, -v[0]], [-v[1], v[0], 0]])
    return np.eye(3) + vx + vx @ vx * (1 / (1 + c))

# ---------- samurai mesh, normalised to 1.85 tall, feet at 0 ----------
sam = GLB(SAM); SW, _ = world_mats(sam)
mesh_node = next(i for i, n in enumerate(sam.json['nodes']) if 'mesh' in n)
prim = sam.json['meshes'][sam.json['nodes'][mesh_node]['mesh']]['primitives'][0]
P = sam.acc(prim['attributes']['POSITION']).astype(float)
P = (SW[mesh_node] @ np.c_[P, np.ones(len(P))].T).T[:, :3]
minY = P[:, 1].min(); s = 1.85 / (P[:, 1].max() - minY)
N = (P - [0, minY, 0]) * s
NRM = None
if 'NORMAL' in prim['attributes']:
    R = SW[mesh_node][:3, :3]; NRM = sam.acc(prim['attributes']['NORMAL']).astype(float) @ np.linalg.inv(R)
    NRM /= np.linalg.norm(NRM, axis=1, keepdims=True) + 1e-12

# ---------- UAL skeleton (rest = T pose), mapped into the same space ----------
u1 = GLB(U1); UW, UP = world_mats(u1)
skin = u1.json['skins'][0]; joints = skin['joints']; names = [u1.json['nodes'][j]['name'] for j in joints]
man_node = next(i for i, n in enumerate(u1.json['nodes']) if 'mesh' in n)
MP = u1.acc(u1.json['meshes'][u1.json['nodes'][man_node]['mesh']]['primitives'][0]['attributes']['POSITION']).astype(float)
mprim = u1.json['meshes'][u1.json['nodes'][man_node]['mesh']]['primitives'][0]
MJ = u1.acc(mprim['attributes']['JOINTS_0']).astype(int); MWt = u1.acc(mprim['attributes']['WEIGHTS_0']).astype(float)
MIBM = u1.acc(skin['inverseBindMatrices']).reshape(-1, 4, 4).transpose(0, 2, 1)
mesh_h = (np.linalg.inv(MIBM[names.index('Head')])[1, 3])  # sanity
man_minY = MP[:, 1].min(); k = 1.85 / (MP[:, 1].max() - man_minY)
WRAP = np.diag([k, k, k, 1.0]); WRAP[1, 3] = -man_minY * k
# nodes we copy: every joint and its ancestors
keep = set()
for j in joints:
    x = j
    while x is not None:
        keep.add(x); x = UP.get(x)
keep = sorted(keep)
roots = [i for i in keep if UP.get(i) is None]
local = {i: (u1.json['nodes'][i].get('translation', [0, 0, 0]), u1.json['nodes'][i].get('rotation', [0, 0, 0, 1]), u1.json['nodes'][i].get('scale', [1, 1, 1])) for i in keep}
def mat(t, q, sc):
    m = np.eye(4); m[:3, :3] = quat_mat(q) * np.array(sc); m[:3, 3] = t; return m
def worlds():
    W = {}
    def w(i):
        if i in W: return W[i]
        m = mat(*local[i]); W[i] = (w(UP[i]) @ m) if UP.get(i) is not None else WRAP @ m; return W[i]
    for i in keep: w(i)
    return W
byname = {u1.json['nodes'][i].get('name'): i for i in keep}

# ---------- pose the arms to hang like the samurai's ----------
def arm_targets(sg):
    # elbow / wrist targets measured from the samurai's arm clusters (see HANDOFF)
    A = N[(sg * N[:, 0] > 0.2) & (N[:, 1] > 0.7) & (N[:, 1] < 1.42) & (np.abs(N[:, 2]) < 0.2)]
    mid = A[(A[:, 1] > 0.95) & (A[:, 1] < 1.15)].mean(0); low = A[(A[:, 1] > 0.75) & (A[:, 1] < 0.95)].mean(0)
    return mid, low
for side, sg in (('r', -1), ('l', 1)):
    mid, low = arm_targets(sg)
    W = worlds(); ua, la, hd = byname[f'upperarm_{side}'], byname[f'lowerarm_{side}'], byname[f'hand_{side}']
    sh = W[ua][:3, 3]; d_cur = W[la][:3, 3] - sh; L1 = np.linalg.norm(d_cur)
    target_elbow = sh + (mid - sh) / np.linalg.norm(mid - sh) * L1
    for bone, child, tgt in ((ua, la, target_elbow), (la, hd, None)):
        W = worlds(); p = W[bone][:3, 3]; cur = W[child][:3, 3] - p
        tgt_dir = (tgt - p) if tgt is not None else (low - p)
        Rw = rot_between(cur, tgt_dir) @ W[bone][:3, :3] / np.linalg.norm(W[bone][:3, 0])
        par = W[UP[bone]]; Rp = par[:3, :3] / np.linalg.norm(par[:3, 0])
        t, q, sc = local[bone]; local[bone] = (t, list(mat_quat(np.linalg.inv(Rp) @ Rw)), sc)
    W = worlds(); report[f'arm_{side}'] = {'elbow': W[la][:3, 3].round(3).tolist(), 'wrist': W[hd][:3, 3].round(3).tolist()}
BIND = worlds()

# ---------- pose the mannequin mesh the same way, then transfer weights ----------
Mh = np.c_[MP, np.ones(len(MP))]
Mposed = np.zeros((len(MP), 3))
for c in range(4):
    for ji in range(len(joints)):
        sel = (MJ[:, c] == ji) & (MWt[:, c] > 0)
        if sel.any():
            Mposed[sel] += MWt[sel, c:c + 1] * (BIND[joints[ji]] @ MIBM[ji] @ Mh[sel].T).T[:, :3]
K = 6; nn_i = np.zeros((len(N), K), int); nn_d = np.zeros((len(N), K))
for a in range(0, len(N), 2000):
    d = np.linalg.norm(N[a:a + 2000, None, :] - Mposed[None, :, :], axis=2)
    idx = np.argpartition(d, K, axis=1)[:, :K]; nn_i[a:a + 2000] = idx; nn_d[a:a + 2000] = np.take_along_axis(d, idx, 1)
dense = np.zeros((len(MP), len(joints)))
for c in range(4): dense[np.arange(len(MP)), MJ[:, c]] += MWt[:, c]
wv = 1 / (nn_d + 0.01) ** 2
Wd = (dense[nn_i] * wv[:, :, None]).sum(1) / wv.sum(1, keepdims=True)
near = nn_d.min(1)
# Arm weights only where an arm actually is: above the bottom of the samurai's hands (0.70) and
# close to that side's arm bones. Otherwise the posed mannequin's fingertips, which reach into the
# armour skirt, drag skirt corners up with the hands.
def seg_d(X, a, b):
    ab = b - a; t = np.clip(((X - a) @ ab) / (ab @ ab), 0, 1); return np.linalg.norm(X - (a + t[:, None] * ab), axis=1)
for side in ('l', 'r'):
    ids = [i for i, n in enumerate(names) if n.endswith('_' + side) and any(t in n for t in ('clavicle', 'upperarm', 'lowerarm', 'hand', 'index', 'middle', 'ring', 'pinky', 'thumb'))]
    pts = [BIND[joints[names.index(f'{b}_{side}')]][:3, 3] for b in ('clavicle', 'upperarm', 'lowerarm', 'hand')]
    tip = pts[3] + (pts[3] - pts[2]) / np.linalg.norm(pts[3] - pts[2]) * 0.17
    chain = pts + [tip]
    d = np.min([seg_d(N, chain[i], chain[i + 1]) for i in range(len(chain) - 1)], axis=0)
    bad = (N[:, 1] < 0.70) | (d > 0.17)
    Wd[np.ix_(bad, ids)] = 0
    report['arm_cut_' + side] = int((bad & (Wd[:, ids].sum(1) == 0)).sum())
tot = Wd.sum(1, keepdims=True); empty = tot[:, 0] < 1e-6
Wd[empty, names.index('pelvis')] = 1; Wd = Wd / Wd.sum(1, keepdims=True)
pelvis = names.index('pelvis')
arm_ids = [i for i, n in enumerate(names) if any(t in n for t in ('clavicle', 'upperarm', 'lowerarm', 'hand', 'index', 'middle', 'ring', 'pinky', 'thumb'))]
armish = Wd[:, arm_ids].sum(1) > 0.25   # sleeves and shoulder plates hang low but belong to the arms
far = (near > 0.11) & (N[:, 1] > 0.55) & (N[:, 1] < 1.35) & ~armish        # the sheathed katana and other hip gear: rigid on the pelvis
Wd[far] = 0; Wd[far, pelvis] = 1
# Armour skirt plates hang from the belt: away from the thigh bone they mostly follow the pelvis.
def seg_dist(X, a, b):
    ab = b - a; t = np.clip(((X - a) @ ab) / (ab @ ab), 0, 1); return np.linalg.norm(X - (a + t[:, None] * ab), axis=1)
for side in ('l', 'r'):
    th = names.index(f'thigh_{side}'); a = BIND[joints[th]][:3, 3]; b = BIND[joints[names.index(f'calf_{side}')]][:3, 3]
    zone = (N[:, 1] > 0.55) & (N[:, 1] < 1.05) & ~far
    d = seg_dist(N, a, b); m = zone & (d > 0.13) & (Wd[:, th] > 0.3)
    mix = np.clip((d[m] - 0.13) / 0.08, 0, 1)[:, None] * 0.7
    Wd[m] = Wd[m] * (1 - mix); Wd[m, pelvis] += mix[:, 0]
    report[f'skirt_{side}'] = int(m.sum())
report['vertices'] = int(len(N)); report['far_to_pelvis'] = int(far.sum()); report['near_p50_p95_max'] = np.percentile(near, [50, 95, 100]).round(3).tolist()
# Armour plates are separate pieces of mesh. Make every piece except the main body move as one
# rigid unit (all its vertices share the piece's average weights), so plates never stretch.
tri_idx = sam.acc(prim['indices']).reshape(-1, 3).astype(int)
key = np.round(N / 1e-4).astype(np.int64)                      # weld UV-seam duplicates
_, weld = np.unique(key, axis=0, return_inverse=True); weld = weld.ravel()
par = np.arange(weld.max() + 1)
def find(x):
    while par[x] != x:
        par[x] = par[par[x]]; x = par[x]
    return x
for a, b, c in weld[tri_idx]:
    ra, rb, rc = find(a), find(b), find(c); par[rb] = ra; par[find(rc)] = ra
comp = np.array([find(x) for x in weld])
ids, counts = np.unique(comp, return_counts=True)
main = ids[counts.argmax()]
pieces = 0
for cid, cnt in zip(ids, counts):
    if cid == main or cnt < 4: continue
    m = comp == cid
    if far[m].mean() > 0.5:
        w = np.zeros(Wd.shape[1]); w[pelvis] = 1
    else:
        w = Wd[m].mean(0)
    Wd[m] = w; pieces += 1
# Shoulder guards and sleeves: outside the chest armour's width they hang from the arm alone, so
# raising an arm carries them along instead of stretching them back to the torso.
for sg, side in ((-1, 'r'), (1, 'l')):
    side_ids = [i for i, n in enumerate(names) if n.endswith('_' + side) and any(t in n for t in ('clavicle', 'upperarm', 'lowerarm', 'hand', 'index', 'middle', 'ring', 'pinky', 'thumb'))]
    x = sg * N[:, 0]; y = N[:, 1]
    band = np.clip((x - 0.2) / 0.04, 0, 1)                                    # 0 at x=0.20, 1 at 0.24
    upper = (y > 0.95) & (y < 1.52)
    lower = (y > 0.7) & (y <= 0.95) & (x > 0.25) & (Wd[:, side_ids].sum(1) > 0.2)
    m = (upper | lower) & (band > 0) & ~far
    armw = Wd[m][:, side_ids]; tot = armw.sum(1, keepdims=True)
    fallback = np.zeros_like(armw); fallback[:, side_ids.index(names.index('upperarm_' + side))] = 1
    armw = np.where(tot > 1e-6, armw / np.maximum(tot, 1e-6), fallback)
    full = np.zeros((m.sum(), Wd.shape[1])); full[:, side_ids] = armw
    b = band[m][:, None]; Wd[m] = Wd[m] * (1 - b) + full * b
    report['arm_only_' + side] = int(m.sum())
report['pieces'] = int(pieces); report['main_body_vertices'] = int(counts.max()); report['components'] = int(len(ids))
top = np.argsort(-Wd, axis=1)[:, :4]; tw = np.take_along_axis(Wd, top, 1); tw /= tw.sum(1, keepdims=True)
JOINTS0 = top.astype(np.uint16); WEIGHTS0 = tw.astype(np.float32)

# ---------- write the new GLB ----------
g = json.loads(json.dumps(sam.json)); binbuf = bytearray(sam.bin)
while len(binbuf) % 4: binbuf.append(0)
def add(arr, comp, typ, target=None, minmax=False):
    arr = np.ascontiguousarray(arr); off = len(binbuf); binbuf.extend(arr.tobytes())
    while len(binbuf) % 4: binbuf.append(0)
    bv = {'buffer': 0, 'byteOffset': off, 'byteLength': arr.nbytes}
    if target: bv['target'] = target
    g['bufferViews'].append(bv)
    a = {'bufferView': len(g['bufferViews']) - 1, 'componentType': comp, 'count': int(arr.shape[0]), 'type': typ}
    if minmax: a['min'] = arr.min(0).astype(float).tolist(); a['max'] = arr.max(0).astype(float).tolist()
    g['accessors'].append(a); return len(g['accessors']) - 1
# The sculpt has the hands fused to the armour skirt. Cut the small triangles that bridge an arm
# (hand / finger) to a non-arm part, so the hands can leave the hips without dragging the skirt.
tri_all = sam.acc(prim['indices']).reshape(-1, 3).astype(np.uint32)
armshare = np.zeros(len(N))
arm_all = [i for i, n in enumerate(names) if any(t in n for t in ('upperarm', 'lowerarm', 'hand', 'index', 'middle', 'ring', 'pinky', 'thumb'))]
for c in range(4): armshare += np.where(np.isin(JOINTS0[:, c], arm_all), WEIGHTS0[:, c], 0)
sh = armshare[tri_all]
bridge = (sh.max(1) - sh.min(1) > 0.4) & (N[tri_all][:, :, 1].mean(1) < 1.1)
report['bridges_cut'] = int(bridge.sum())
newprim = dict(prim); attrs = dict(prim['attributes'])
newprim['indices'] = add(tri_all[~bridge].reshape(-1).astype(np.uint32), 5125, 'SCALAR', 34963)
attrs['POSITION'] = add(N.astype(np.float32), 5126, 'VEC3', 34962, True)
if NRM is not None: attrs['NORMAL'] = add(NRM.astype(np.float32), 5126, 'VEC3', 34962)
attrs['JOINTS_0'] = add(JOINTS0, 5123, 'VEC4', 34962); attrs['WEIGHTS_0'] = add(WEIGHTS0, 5126, 'VEC4', 34962)
newprim['attributes'] = attrs
g['meshes'] = [{'name': 'samurai', 'primitives': [newprim]}]
# nodes: [rig wrapper, copied skeleton..., mesh]
remap = {old: n + 1 for n, old in enumerate(keep)}
nodes = [{'name': 'Rig', 'scale': [k, k, k], 'translation': [0, float(-man_minY * k), 0], 'children': [remap[r] for r in roots]}]
for old in keep:
    t, q, sc = local[old]; src = u1.json['nodes'][old]
    nd = {'name': src.get('name', f'n{old}'), 'translation': list(map(float, t)), 'rotation': list(map(float, q)), 'scale': list(map(float, sc))}
    ch = [remap[c] for c in src.get('children', []) if c in remap]
    if ch: nd['children'] = ch
    nodes.append(nd)
mesh_idx = len(nodes); nodes.append({'name': 'samurai', 'mesh': 0, 'skin': 0})
g['nodes'] = nodes; g['scenes'] = [{'nodes': [0, mesh_idx]}]; g['scene'] = 0
IBM = np.stack([np.linalg.inv(BIND[j]).T.reshape(16) for j in joints]).astype(np.float32)
g['skins'] = [{'joints': [remap[j] for j in joints], 'inverseBindMatrices': add(IBM, 5126, 'MAT4'), 'skeleton': 0}]
# animations
g['animations'] = []; clipinfo = {}
for path, want in ((U1, CLIPS1), (U2, CLIPS2)):
    src = u1 if path == U1 else GLB(path)
    sname = {i: n.get('name') for i, n in enumerate(src.json['nodes'])}
    for an in src.json.get('animations', []):
        if an['name'] not in want: continue
        samplers = []; channels = []; cache = {}
        for ch in an['channels']:
            nm = sname.get(ch['target'].get('node')); tp = ch['target']['path']
            if nm not in byname or tp == 'scale': continue
            sp = an['samplers'][ch['sampler']]
            key = (sp['input'], sp['output'])
            if key not in cache:
                inp = src.acc(sp['input']).astype(np.float32); outp = src.acc(sp['output']).astype(np.float32)
                ia = add(inp, 5126, 'SCALAR', None, True)
                oa = add(outp, 5126, 'VEC4' if tp == 'rotation' else 'VEC3')
                samplers.append({'input': ia, 'output': oa, 'interpolation': sp.get('interpolation', 'LINEAR')}); cache[key] = len(samplers) - 1
                clipinfo[an['name']] = max(clipinfo.get(an['name'], 0), float(inp.max()))
            channels.append({'sampler': cache[key], 'target': {'node': remap[byname[nm]], 'path': tp}})
        g['animations'].append({'name': an['name'], 'samplers': samplers, 'channels': channels})
report['clips'] = {k: round(v, 3) for k, v in clipinfo.items()}
ANIM_ONLY = len(sys.argv) > 7 and sys.argv[7] == 'anims'
if ANIM_ONLY:
    # skeleton + clips only: drop the mesh, skin, materials and textures
    g['nodes'] = g['nodes'][:mesh_idx]; g['scenes'] = [{'nodes': [0]}]
    for key in ('meshes', 'skins', 'materials', 'textures', 'images', 'samplers'): g.pop(key, None)
elif not (len(sys.argv) > 7 and sys.argv[7] == 'both'):
    g.pop('animations', None)
g['buffers'] = [{'byteLength': len(binbuf)}]
js = json.dumps(g, separators=(',', ':')).encode()
while len(js) % 4: js += b' '
out = struct.pack('<III', 0x46546C67, 2, 12 + 8 + len(js) + 8 + len(binbuf)) + struct.pack('<II', len(js), 0x4E4F534A) + js + struct.pack('<II', len(binbuf), 0x004E4942) + bytes(binbuf)
open(OUT, 'wb').write(out)
report['bytes'] = len(out); report['missing_clips'] = sorted(set(CLIPS1 + CLIPS2) - set(clipinfo))
json.dump(report, open(REPORT, 'w'), indent=1); print(json.dumps(report)[:1500])
