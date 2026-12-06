# Which triangles stretch most in a pose? Prints rest positions and dominant joints.
import sys, numpy as np
sys.path.insert(0, sys.argv[1]); from gltf import GLB, quat_mat
g = GLB(sys.argv[2]); clip, t = sys.argv[3], float(sys.argv[4])
nodes = g.json['nodes']; prim = g.json['meshes'][0]['primitives'][0]
V = g.acc(prim['attributes']['POSITION']).astype(float); J = g.acc(prim['attributes']['JOINTS_0']).astype(int); Wt = g.acc(prim['attributes']['WEIGHTS_0']).astype(float)
tri = g.acc(prim['indices']).reshape(-1, 3); skin = g.json['skins'][0]; joints = skin['joints']
IBM = g.acc(skin['inverseBindMatrices']).reshape(-1, 4, 4).transpose(0, 2, 1); names = [nodes[j]['name'] for j in joints]
parent = {c: i for i, n in enumerate(nodes) for c in n.get('children', [])}
a = next(x for x in g.json['animations'] if x['name'] == clip); over = {}
for ch in a['channels']:
    sp = a['samplers'][ch['sampler']]; T = g.acc(sp['input'])[:, 0]; O = g.acc(sp['output'])
    i = min(max(np.searchsorted(T, min(t, T[-1])), 1), len(T) - 1); over.setdefault(ch['target']['node'], {})[ch['target']['path']] = O[i]
W = {}
def w(i):
    if i in W: return W[i]
    n = nodes[i]; o = over.get(i, {}); m = np.eye(4)
    m[:3, :3] = quat_mat(o.get('rotation', n.get('rotation', [0, 0, 0, 1]))) * np.array(n.get('scale', [1, 1, 1])); m[:3, 3] = o.get('translation', n.get('translation', [0, 0, 0]))
    W[i] = (w(parent[i]) @ m) if i in parent else m; return W[i]
M = np.stack([w(j) @ IBM[k] for k, j in enumerate(joints)]); Vh = np.c_[V, np.ones(len(V))]; P = np.zeros_like(V)
for c in range(4): P += Wt[:, c:c + 1] * np.einsum('nij,nj->ni', M[J[:, c]], Vh)[:, :3]
def area(X): return 0.5 * np.linalg.norm(np.cross(X[tri[:, 1]] - X[tri[:, 0]], X[tri[:, 2]] - X[tri[:, 0]]), axis=1)
r = area(P) / (area(V) + 1e-9); big = area(P)
order = np.argsort(-(big * (r > 3)))[:12]
print('triangles with posed area > 3x rest:', int((r > 3).sum()), 'of', len(tri), ' total stretched area', big[r > 3].sum().round(3))
for i in order:
    vs = tri[i]; c = V[vs].mean(0)
    dj = [names[J[v, Wt[v].argmax()]] for v in vs]
    print('rest centroid', c.round(2), 'area x', round(float(r[i]), 1), 'posed area', round(float(big[i]), 3), 'dominant', dj, 'restedge', np.linalg.norm(V[vs[0]] - V[vs[1]]).round(3))
