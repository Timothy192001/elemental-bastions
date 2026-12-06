# Render the Fire Samurai's hands in test poses on the real skeleton: relaxed, fist, pointing, the
# sword-grip frame and an attack frame from the game's own clips. Side and back views, close up.
# usage: hands_test.py <toolsdir> <Fire.glb> <captain_anims.glb> <out.png> [r|l]
import sys, io, numpy as np
sys.argv = sys.argv  # kata.py reads argv[1] as the tools dir
import kata
from kata import Skel, qnorm, quat_mat
from gltf import GLB
import matplotlib; matplotlib.use('Agg'); import matplotlib.pyplot as plt
from matplotlib.collections import PolyCollection
from PIL import Image

model, anims_path, out = sys.argv[2], sys.argv[3], sys.argv[4]
side = sys.argv[5] if len(sys.argv) > 5 else 'r'
ga = GLB(anims_path); sk = Skel(ga)
m = GLB(model); mj = m.json; mn = mj['nodes']
skin = mj['skins'][0]; joints = skin['joints']; IBM = m.acc(skin['inverseBindMatrices']).reshape(-1, 4, 4).transpose(0, 2, 1)
names = [mn[j]['name'] for j in joints]
COL = {'fire_hand_skin': (0.80, 0.58, 0.46), 'fire_hand_nail': (0.88, 0.72, 0.66), 'fire_gauntlet_lacquer': (0.55, 0.07, 0.09),
       'fire_gauntlet_gold': (0.80, 0.62, 0.32), 'fire_gauntlet_leather': (0.18, 0.16, 0.15)}
prims = []
for p in mj['meshes'][0]['primitives']:
    mat = mj['materials'][p['material']].get('name', 'body')
    a = p['attributes']
    prims.append(dict(P=m.acc(a['POSITION']).astype(float), J=m.acc(a['JOINTS_0']).astype(int), W=m.acc(a['WEIGHTS_0']).astype(float),
                      T=m.acc(p['indices']).astype(int).reshape(-1, 3), C=(m.acc(a['COLOR_0']).astype(float) if 'COLOR_0' in a else None), mat=mat))
body_tex = None
bi = mj['materials'][0].get('pbrMetallicRoughness', {}).get('baseColorTexture')
if bi:
    v = mj['bufferViews'][mj['images'][mj['textures'][bi['index']]['source']]['bufferView']]
    body_tex = np.asarray(Image.open(io.BytesIO(m.bin[v.get('byteOffset', 0):v.get('byteOffset', 0) + v['byteLength']])).convert('RGB')) / 255
body_uv = m.acc(mj['meshes'][0]['primitives'][0]['attributes']['TEXCOORD_0']).astype(float)

def sample(clip, t):
    a = {x['name']: x for x in ga.json['animations']}[clip]
    for ch in a['channels']:
        sp = a['samplers'][ch['sampler']]; T = ga.acc(sp['input'])[:, 0]; O = ga.acc(sp['output'])
        i = int(np.searchsorted(T, t)); i = min(max(i, 0), len(T) - 1); nd = ch['target']['node']
        if ch['target']['path'] == 'rotation': sk.R[nd] = qnorm(O[i].astype(float))
        elif ch['target']['path'] == 'translation': sk.T[nd] = O[i].astype(float)
    sk.update()

def curl(fingers, degs):
    H = sk.pos(f'hand_{side}')
    k = {f: sk.pos(f'{f}_01_{side}') for f in ['index', 'middle', 'ring', 'pinky']}
    across = k['index'] - k['pinky']; along = np.mean(list(k.values()), 0) - H
    n = np.cross(along, across); n /= np.linalg.norm(n)
    if n @ (sk.pos(f'thumb_03_{side}') - H) < 0: n = -n
    for f, dd in zip(fingers, degs):
        d = sk.pos(f'{f}_02_{side}') - sk.pos(f'{f}_01_{side}'); ax = np.cross(d / np.linalg.norm(d), n)
        for seg, deg in zip(('01', '02', '03'), dd):
            if deg: sk.rot(f'{f}_{seg}_{side}', ax, deg)

POSES = {
    'relaxed': lambda: (sk.reset(), curl(['index', 'middle', 'ring', 'pinky', 'thumb'], [(10, 16, 10), (12, 18, 10), (14, 20, 12), (16, 22, 12), (0, 8, 8)])),
    'fist': lambda: (sk.reset(), curl(['index', 'middle', 'ring', 'pinky', 'thumb'], [(82, 98, 62)] * 4 + [(-10, -30, -35)])),
    'point': lambda: (sk.reset(), curl(['index', 'middle', 'ring', 'pinky', 'thumb'], [(0, 0, 0)] + [(82, 98, 62)] * 3 + [(-10, -30, -35)])),
    'sword grip': lambda: (sk.reset(), sample('Sword_Idle', 0.6)),
    'attack': lambda: (sk.reset(), sample('Sword_Regular_A', 0.22)),
}

fig, axes = plt.subplots(2, len(POSES), figsize=(3.1 * len(POSES), 6.6))
light = np.array([0.35, 0.75, 0.55]); light /= np.linalg.norm(light)
for col, (pname, fn) in enumerate(POSES.items()):
    fn()
    M = []
    for k, nm in enumerate(names):
        i = sk.i(nm); X = np.eye(4); X[:3, :3] = quat_mat(sk.Q[i]) * sk.SW[i]; X[:3, 3] = sk.P[i]; M.append(X @ IBM[k])
    M = np.stack(M)
    hc = sk.pos(f'hand_{side}') + (np.mean([sk.pos(f'middle_02_{side}')], 0) - sk.pos(f'hand_{side}')) * 0.6
    # Camera frame locked to the hand: look at the back of the hand, and from the thumb side.
    Hh = sk.pos(f'hand_{side}'); kI = sk.pos(f'index_01_{side}'); kP = sk.pos(f'pinky_01_{side}')
    al = (kI + kP) / 2 - Hh; al /= np.linalg.norm(al); ac = kI - kP; ac -= al * (ac @ al); ac /= np.linalg.norm(ac)
    pn = np.cross(al, ac); pn /= np.linalg.norm(pn)
    if pn @ (sk.pos(f'thumb_03_{side}') - Hh) < 0: pn = -pn
    VIEWS = [np.stack([ac, -al, -pn]), np.stack([-pn, -al, -ac])]  # rows: screen x, screen y, depth (toward camera)
    polys, cols, deps = {0: [], 1: []}, {0: [], 1: []}, {0: [], 1: []}
    for pi, pr in enumerate(prims):
        Vh = np.c_[pr['P'], np.ones(len(pr['P']))]; Q = np.zeros_like(pr['P'])
        for c in range(4): Q += pr['W'][:, c:c + 1] * np.einsum('nij,nj->ni', M[pr['J'][:, c]], Vh)[:, :3]
        T = pr['T']
        if pr['mat'] == 'body' or pr['mat'] not in COL: continue  # hands only
        near = np.linalg.norm(Q[T].mean(1) - hc, axis=1) < 0.16
        T = T[near]
        if not len(T): continue
        for view in (0, 1):
            X = (Q - hc) @ VIEWS[view].T
            a, b, c = X[T[:, 0]], X[T[:, 1]], X[T[:, 2]]; nrm = np.cross(b - a, c - a); nrm /= np.linalg.norm(nrm, axis=1, keepdims=True) + 1e-12
            sh = 0.35 + 0.65 * np.clip(np.abs(nrm @ light), 0, 1)
            if pr['mat'] == 'body' or pr['mat'] not in COL:
                if body_tex is not None:
                    uv = body_uv[T].mean(1); px = (np.clip(uv, 0, 0.999) * [body_tex.shape[1], body_tex.shape[0]]).astype(int); base = body_tex[px[:, 1], px[:, 0]]
                else: base = np.full((len(T), 3), 0.5)
            else:
                base = np.tile(COL[pr['mat']], (len(T), 1))
                if pr['C'] is not None: base = base * pr['C'][T].mean(1)
            polys[view].append(X[T][:, :, :2]); cols[view].append(np.clip(base * sh[:, None], 0, 1)); deps[view].append(X[T].mean(1)[:, 2])
    for view in (0, 1):
        ax = axes[view, col]
        Pp = np.concatenate(polys[view]); Cc = np.concatenate(cols[view]); Dd = np.concatenate(deps[view]); o = np.argsort(Dd)
        ax.add_collection(PolyCollection(Pp[o], facecolors=Cc[o], edgecolors='none'))
        ax.set_xlim(-0.1, 0.1); ax.set_ylim(-0.11, 0.09); ax.set_aspect('equal'); ax.axis('off')
        ax.set_title(f'{pname} ({"back of hand" if view == 0 else "thumb side"})', fontsize=9)
plt.tight_layout(); plt.savefig(out, dpi=90)
print('wrote', out)
