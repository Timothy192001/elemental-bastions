# Sample clips of a skinned GLB at given times (linear / nlerp) and draw side + front views.
# usage: anim_render.py <toolsdir> <glb> <out.png> clip:t,clip:t,...
import sys, numpy as np, matplotlib; matplotlib.use('Agg'); import matplotlib.pyplot as plt
from matplotlib.collections import PolyCollection
sys.path.insert(0, sys.argv[1]); from gltf import GLB, quat_mat
g = GLB(sys.argv[2]); nodes = g.json['nodes']; prim = g.json['meshes'][0]['primitives'][0]
V = g.acc(prim['attributes']['POSITION']).astype(float); J = g.acc(prim['attributes']['JOINTS_0']).astype(int); Wt = g.acc(prim['attributes']['WEIGHTS_0']).astype(float)
tri = g.acc(prim['indices']).reshape(-1, 3)
skin = g.json['skins'][0]; joints = skin['joints']; IBM = g.acc(skin['inverseBindMatrices']).reshape(-1, 4, 4).transpose(0, 2, 1)
parent = {c: i for i, n in enumerate(nodes) for c in n.get('children', [])}
anims = {a['name']: a for a in g.json.get('animations', [])}
def sample(a, t):
    over = {}
    for ch in a['channels']:
        sp = a['samplers'][ch['sampler']]; T = g.acc(sp['input'])[:, 0]; O = g.acc(sp['output'])
        t2 = min(t, T[-1]); i = np.searchsorted(T, t2); i = min(max(i, 1), len(T) - 1)
        u = 0 if T[i] == T[i - 1] else (t2 - T[i - 1]) / (T[i] - T[i - 1]); v = O[i - 1] * (1 - u) + O[i] * u
        if ch['target']['path'] == 'rotation':
            if np.dot(O[i - 1], O[i]) < 0: v = O[i - 1] * (1 - u) - O[i] * u
            v = v / np.linalg.norm(v)
        over.setdefault(ch['target']['node'], {})[ch['target']['path']] = v
    return over
def pose(over):
    W = {}
    def w(i):
        if i in W: return W[i]
        n = nodes[i]; o = over.get(i, {})
        t = o.get('translation', n.get('translation', [0, 0, 0])); q = o.get('rotation', n.get('rotation', [0, 0, 0, 1])); s = n.get('scale', [1, 1, 1])
        m = np.eye(4); m[:3, :3] = quat_mat(q) * np.array(s); m[:3, 3] = t
        W[i] = (w(parent[i]) @ m) if i in parent else m; return W[i]
    M = np.stack([w(j) @ IBM[k] for k, j in enumerate(joints)])
    Vh = np.c_[V, np.ones(len(V))]; out = np.zeros_like(V)
    for c in range(4): out += Wt[:, c:c + 1] * np.einsum('nij,nj->ni', M[J[:, c]], Vh)[:, :3]
    return out
def draw(ax, P, mode, title):
    sx, sy, dep = (P[:, 2], P[:, 1], P[:, 0]) if mode == 'side' else (-P[:, 0], P[:, 1], P[:, 2])
    v = np.stack([sx, sy], 1)[tri]; a, b, c = P[tri[:, 0]], P[tri[:, 1]], P[tri[:, 2]]
    n = np.cross(b - a, c - a); n /= np.linalg.norm(n, axis=1, keepdims=True) + 1e-12
    sh = 0.35 + 0.6 * np.abs(n[:, 0] if mode == 'side' else n[:, 2]); o = np.argsort(dep[tri].mean(1))
    ax.add_collection(PolyCollection(v[o], facecolors=np.stack([sh * .95, sh * .75, sh * .6, np.ones_like(sh)], 1)[o], edgecolors='none'))
    ax.axhline(0, color='#888', lw=.6); ax.set_xlim(-1.2, 1.2); ax.set_ylim(-.1, 2.4); ax.set_aspect('equal'); ax.axis('off'); ax.set_title(title, fontsize=7)
items = [x.split(':') for x in sys.argv[4].split(',')]
cols = 6; rows = (len(items) * 2 + cols - 1) // cols
fig, axes = plt.subplots(rows, cols, figsize=(cols * 1.8, rows * 2.1)); axes = np.atleast_2d(axes).ravel()
for ax in axes: ax.axis('off')
for i, (clip, t) in enumerate(items):
    P = pose(sample(anims[clip], float(t)) if clip != 'bind' else {})
    print(clip, t, 'lowest', P[:, 1].min().round(3))
    draw(axes[2 * i], P, 'side', f'{clip} {t}s side'); draw(axes[2 * i + 1], P, 'front', f'{clip} {t}s front')
plt.tight_layout(); plt.savefig(sys.argv[3], dpi=75)
