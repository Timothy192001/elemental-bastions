# Render dumped poses as flat-shaded side and front views (matplotlib, no GPU).
import json, sys, numpy as np, matplotlib
matplotlib.use('Agg')
import matplotlib.pyplot as plt
from matplotlib.collections import PolyCollection
d, out, which = sys.argv[1], sys.argv[2], sys.argv[3].split(',')
meta = json.load(open(f'{d}/poses.json'))
tri = np.fromfile(f'{d}/indices.bin', dtype=np.uint32).reshape(-1, 3)

def view(ax, P, mode, title):
    # mode 'side': look from +x (forward = right of screen). 'front': look from +z (model faces you).
    if mode == 'side':
        sx, sy, depth = P[:, 2], P[:, 1], P[:, 0]
    else:
        sx, sy, depth = -P[:, 0], P[:, 1], P[:, 2]
    v = np.stack([sx, sy], 1)[tri]
    a, b, c = P[tri[:, 0]], P[tri[:, 1]], P[tri[:, 2]]
    n = np.cross(b - a, c - a)
    n /= np.linalg.norm(n, axis=1, keepdims=True) + 1e-12
    toward = n[:, 0] if mode == 'side' else n[:, 2]
    shade = 0.35 + 0.6 * np.abs(toward)
    order = np.argsort(depth[tri].mean(1))
    cols = np.stack([shade * 0.95, shade * 0.75, shade * 0.6, np.ones_like(shade)], 1)
    ax.add_collection(PolyCollection(v[order], facecolors=cols[order], edgecolors='none'))
    ax.axhline(0, color='#888', lw=0.6)
    ax.set_xlim(-1.3, 1.3); ax.set_ylim(-0.1, 2.6); ax.set_aspect('equal'); ax.axis('off')
    ax.set_title(title, fontsize=8)

names = [n for n in meta['names'] if any(n.startswith(w) or w == 'all' for w in which)]
cols = 6
rows = (len(names) * 2 + cols - 1) // cols
fig, axes = plt.subplots(rows, cols, figsize=(cols * 1.9, rows * 2.2))
axes = np.atleast_2d(axes).ravel()
for ax in axes: ax.axis('off')
for i, name in enumerate(names):
    P = np.fromfile(f'{d}/{name}.bin', dtype=np.float32).reshape(-1, 3)
    view(axes[i * 2], P, 'side', f'{name} (side, faces right)')
    view(axes[i * 2 + 1], P, 'front', f'{name} (front)')
plt.tight_layout()
plt.savefig(out, dpi=80)
print(out, len(names))
