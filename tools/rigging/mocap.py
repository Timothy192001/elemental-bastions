# Retarget motion capture (CMU Graphics Lab database, BVH conversion by B. Hahne) onto the UAL captain
# skeleton and bake the result into captain_anims.glb (a clip named Kata_* replaces the one kata.py posed).
#
# The data: http://mocap.cs.cmu.edu (free for research and commercial use). "The data used in this
# project was obtained from mocap.cs.cmu.edu. The database was created with funding from NSF
# EIA-0196217." BVH copy: https://github.com/una-dinosauria/cmu-mocap (data/<subject>/<take>.bvh).
# Fetch the takes CLIPS names into a folder and pass it as <bvhdir>.
#
# usage: mocap.py <toolsdir> <bvhdir> <captain_anims.glb> <out.glb>                 bake the clips
#        mocap.py <toolsdir> <bvhdir> <captain_anims.glb> render <model.glb> <out.png> Clip:t,...
#        mocap.py <toolsdir> <bvhdir> <captain_anims.glb> scan <take> [t0 t1]     motion per 0.25 s
#        mocap.py <toolsdir> <bvhdir> <captain_anims.glb> sheet <model.glb> <out.png> <take> t0 t1 step
#
# How: every mapped joint keeps its own world-space turn. For each pair (mocap joint, UAL bone) a bone
# frame is built at rest from the bone's direction (joint -> child) and a reference axis (knees and
# elbows bend toward +z, the spine and feet turn about +x), so the CMU T-pose and the UAL arms-down
# rest line up bone by bone, twist included:  U_t = M_t M_0^-1 F_m F_u^T U_0.
# A kick is cut from chamber to chamber and pinned on the standing foot (`anchor`); the blend back to
# the stance puts the kicking foot down, so the captain never walks off his spot.
# Bones without mocap (fingers, the hanging armour) keep the Idle_Loop pose; the game's hand poses
# close the fists. The hips' path is scaled to the captain's leg length; how much of the step the
# clip keeps is set per clip ("travel"), so a lunge can stay in place.
import sys, os, json, struct, numpy as np
sys.path.insert(0, sys.argv[1])
sys_argv = sys.argv; sys.argv = [sys.argv[0], sys.argv[1]]
import kata
from kata import Skel, qmul, qinv, qnorm, slerp, FPS
from gltf import GLB, quat_mat
sys.argv = sys_argv


# ---------------- BVH ----------------
def euler(ch, ang):
    out = np.broadcast_to(np.eye(3), ang.shape[:1] + (3, 3)).copy()
    for k, c in enumerate(ch):
        a = np.radians(ang[:, k]); cs, sn = np.cos(a), np.sin(a); m = np.zeros(ang.shape[:1] + (3, 3))
        if c == 'X': m[:, 0, 0] = 1; m[:, 1, 1] = cs; m[:, 1, 2] = -sn; m[:, 2, 1] = sn; m[:, 2, 2] = cs
        if c == 'Y': m[:, 1, 1] = 1; m[:, 0, 0] = cs; m[:, 0, 2] = sn; m[:, 2, 0] = -sn; m[:, 2, 2] = cs
        if c == 'Z': m[:, 2, 2] = 1; m[:, 0, 0] = cs; m[:, 0, 1] = -sn; m[:, 1, 0] = sn; m[:, 1, 1] = cs
        out = out @ m
    return out


class BVH:
    def __init__(self, path):
        tok = open(path).read().split(); i = 0
        self.names, self.parent, self.off, self.chan, self.end = [], [], [], [], {}
        stack = []; col = 0
        while tok[i] != 'MOTION':
            t = tok[i]
            if t in ('ROOT', 'JOINT'):
                self.names.append(tok[i + 1]); self.parent.append(stack[-1] if stack else -1); i += 2
            elif t == 'End':
                j = stack[-1]; assert tok[i + 2] == '{' and tok[i + 3] == 'OFFSET'
                self.end[j] = np.array(tok[i + 4:i + 7], float); i += 8
            elif t == '{': stack.append(len(self.names) - 1); i += 1
            elif t == '}': stack.pop(); i += 1
            elif t == 'OFFSET': self.off.append(np.array(tok[i + 1:i + 4], float)); i += 4
            elif t == 'CHANNELS':
                n = int(tok[i + 1]); cs = tok[i + 2:i + 2 + n]; self.chan.append((col, cs)); col += n; i += 2 + n
            else: i += 1
        n = int(tok[i + 2]); self.dt = float(tok[i + 5]); i += 6
        self.data = np.array(tok[i:i + n * col], float).reshape(n, col)
        self.idx = {x: k for k, x in enumerate(self.names)}
        self.dur = n * self.dt

    def rest(self):
        # World positions with every rotation zero (the T-pose).
        P = []
        for k, p in enumerate(self.parent): P.append(self.off[k] if p < 0 else P[p] + self.off[k])
        return np.array(P)

    def pose(self, frames):
        # World rotations (F, J, 3, 3) and positions (F, J, 3) for the given frame indices.
        D = self.data[frames]; F = len(frames); J = len(self.names)
        W = np.zeros((F, J, 3, 3)); P = np.zeros((F, J, 3))
        for k in range(J):
            c0, cs = self.chan[k]; rot = [c[0] for c in cs if c.endswith('rotation')]
            ri = [c0 + q for q, c in enumerate(cs) if c.endswith('rotation')]
            L = euler(rot, D[:, ri]); p = self.parent[k]
            if p < 0:
                pi = [c0 + q for q, c in enumerate(cs) if c.endswith('position')]
                W[:, k] = L; P[:, k] = D[:, pi] + self.off[k]
            else:
                W[:, k] = W[:, p] @ L; P[:, k] = P[:, p] + np.einsum('fij,j->fi', W[:, p], self.off[k])
        return W, P


# ---------------- the mapping ----------------
# (UAL bone, mocap joint, mocap child joint or None for the End Site, UAL child bone, reference axis)
Z, X = (0, 0, 1), (1, 0, 0)
MAP = [('pelvis', 'Hips', 'Spine', 'spine_01', X),
       ('spine_01', 'LowerBack', 'Spine', 'spine_02', X), ('spine_02', 'Spine', 'Spine1', 'spine_03', X),
       ('spine_03', 'Spine1', 'Neck1', 'neck_01', X), ('neck_01', 'Neck1', 'Head', 'Head', X), ('Head', 'Head', None, None, X)]
for s, S in (('l', 'Left'), ('r', 'Right')):
    MAP += [(f'clavicle_{s}', f'{S}Shoulder', f'{S}Arm', f'upperarm_{s}', Z),
            (f'upperarm_{s}', f'{S}Arm', f'{S}ForeArm', f'lowerarm_{s}', Z),
            (f'lowerarm_{s}', f'{S}ForeArm', f'{S}Hand', f'hand_{s}', Z),
            (f'hand_{s}', f'{S}Hand', f'{S}HandIndex1', f'middle_01_{s}', Z),
            (f'thigh_{s}', f'{S}UpLeg', f'{S}Leg', f'calf_{s}', Z),
            (f'calf_{s}', f'{S}Leg', f'{S}Foot', f'foot_{s}', Z),
            (f'foot_{s}', f'{S}Foot', f'{S}ToeBase', f'ball_{s}', X),
            (f'ball_{s}', f'{S}ToeBase', None, f'ball_leaf_{s}', X)]


def frame(d, ref):
    d = d / np.linalg.norm(d); r = np.array(ref, float); r = r - (r @ d) * d
    if np.linalg.norm(r) < 1e-6: r = np.array([0, 1.0, 0]) - d[1] * d
    r /= np.linalg.norm(r); return np.stack([d, r, np.cross(d, r)], 1)


def mirror_name(n):
    for a, b in (('Left', 'Right'), ('LThumb', 'RThumb'), ('LHip', 'RHip')):
        if n.startswith(a): return b + n[len(a):]
        if n.startswith(b): return a + n[len(b):]
    return n


def yaw_of(W, P, bvh):
    # The performer's facing: the hips' left axis turned a quarter to get forward, flat on the ground.
    l = P[..., bvh.idx['LeftUpLeg'], :] - P[..., bvh.idx['RightUpLeg'], :]
    f = np.stack([-l[..., 2], np.zeros_like(l[..., 0]), l[..., 0]], -1)  # left x up = forward (x z swap)
    return np.arctan2(f[..., 0], f[..., 2])


def ry(a):
    c, s = np.cos(a), np.sin(a); return np.array([[c, 0, s], [0, 1, 0], [-s, 0, c]])


class Retarget:
    def __init__(self, g):
        self.sk = Skel(g)                                   # Idle_Loop pose for the bones mocap leaves alone
        rest = Skel(g); n = g.json['nodes']                 # the bind pose (arms down) for the bone frames
        rest.R0 = [np.array(x.get('rotation', [0, 0, 0, 1]), float) for x in n]
        rest.T0 = [np.array(x.get('translation', [0, 0, 0]), float) for x in n]; rest.reset()
        self.rest = rest
        self.U0 = {u: quat_mat(rest.Q[rest.i(u)]) for u, *_ in MAP}
        self.Fu = {}
        for u, m, mc, uc, ref in MAP:
            d = rest.pos(uc) - rest.pos(u) if uc else quat_mat(rest.Q[rest.i(u)]) @ np.array([0, 1.0, 0])
            if u == 'Head': d = np.array([0, 1.0, 0])
            self.Fu[u] = frame(d, ref)
        self.hip_h = rest.pos('pelvis')[1]

    def clip(self, bvh, t0, t1, mirror=False, travel=0.0, face=0.0, speed=1.0, lift=0.0, anchor=None):
        n = len(bvh.data); f0 = int(t0 / bvh.dt); f1 = min(n - 1, int(t1 / bvh.dt))
        out_t = np.arange(0, (f1 - f0) * bvh.dt / speed + 1e-9, 1 / FPS)
        src = np.clip(np.round(f0 + out_t * speed / bvh.dt).astype(int), f0, f1)
        W, P = bvh.pose(src); R0 = bvh.rest()
        names = bvh.names
        if mirror:
            M = np.diag([-1.0, 1, 1]); perm = [bvh.idx[mirror_name(x)] for x in names]
            W = M @ W[:, perm] @ M; P = P[:, perm] * np.array([-1, 1, 1]); R0 = R0[perm] * np.array([-1, 1, 1])
        # Turn the take so the performer faces +z at its first frame (plus face degrees).
        a = yaw_of(W[0], P[0], bvh); G = ry(-a + np.radians(face))
        W = G @ W; P = P @ G.T
        # Leg length: CMU hip height at rest (hips above the lowest toe) against the captain's.
        hip_rest = R0[bvh.idx['Hips'], 1] - min(R0[bvh.idx['LeftToeBase'], 1], R0[bvh.idx['RightToeBase'], 1])
        k = (self.hip_h - 0.015) / hip_rest
        Fm = {}
        for u, m, mc, uc, ref in MAP:
            j = bvh.idx[m]
            d = (R0[bvh.idx[mc]] - R0[j]) if mc else np.array([0, 1.0, 0]) if u == 'Head' else (bvh.end[j] if not mirror else bvh.end[bvh.idx[mirror_name(m)]] * np.array([-1, 1, 1]))
            Fm[u] = frame(d, ref)
        sk = self.sk; pel = sk.i('pelvis'); hips = bvh.idx['Hips']
        # The floor: the lowest toe in the clip (the floor drifts over a long take), so a clip must touch the ground.
        ground = min(P[:, bvh.idx['LeftToeBase'], 1].min(), P[:, bvh.idx['RightToeBase'], 1].min())
        h0 = P[0, hips]; h1 = P[-1, hips]
        frames = []
        for f in range(len(src)):
            sk.reset()
            for u, m, mc, uc, ref in MAP:   # MAP is parent-first
                Ut = W[f, bvh.idx[m]] @ Fm[u] @ self.Fu[u].T @ self.U0[u]
                q = mat_quat(Ut); i = sk.i(u); p = sk.parent[i]
                sk.R[i] = qnorm(qmul(qinv(sk.Q[p]), q)); sk.update()
            # Hips: height scaled from the take's own ground; the step kept by `travel`, drift removed.
            u = f / max(1, len(src) - 1)
            h = P[f, hips] - h0 - (h1 - h0) * u * (1 - travel)
            if anchor:   # pin this joint's ground position (the standing foot of a kick): no sliding
                a = bvh.idx[anchor]; h = P[f, hips] - h0 - (P[f, a] - P[0, a])
            world = np.array([h[0] * k, (P[f, hips, 1] - ground) * k + lift, h[2] * k]) + np.array([0, -0.012, self.rest.pos('pelvis')[2]])
            i = pel; p = sk.parent[i]
            sk.T[i] = quat_mat(qinv(sk.Q[p])) @ (world - sk.P[p]) / sk.SW[p]; sk.update()
            frames.append(([r.copy() for r in sk.R], [t.copy() for t in sk.T]))
        return out_t, frames


def mat_quat(m):
    t = np.trace(m)
    if t > 0:
        s = np.sqrt(t + 1) * 2; return qnorm(np.array([(m[2, 1] - m[1, 2]) / s, (m[0, 2] - m[2, 0]) / s, (m[1, 0] - m[0, 1]) / s, s / 4]))
    i = int(np.argmax(np.diag(m)))
    if i == 0:
        s = np.sqrt(1 + m[0, 0] - m[1, 1] - m[2, 2]) * 2
        return qnorm(np.array([s / 4, (m[0, 1] + m[1, 0]) / s, (m[0, 2] + m[2, 0]) / s, (m[2, 1] - m[1, 2]) / s]))
    if i == 1:
        s = np.sqrt(1 + m[1, 1] - m[0, 0] - m[2, 2]) * 2
        return qnorm(np.array([(m[0, 1] + m[1, 0]) / s, s / 4, (m[1, 2] + m[2, 1]) / s, (m[0, 2] - m[2, 0]) / s]))
    s = np.sqrt(1 + m[2, 2] - m[0, 0] - m[1, 1]) * 2
    return qnorm(np.array([(m[0, 2] + m[2, 0]) / s, (m[1, 2] + m[2, 1]) / s, s / 4, (m[1, 0] - m[0, 1]) / s]))


# ---------------- the clips ----------------
# name: (take, start s, end s, options for Retarget.clip, loop)
# A clip with a Kata_ name replaces the hand-posed clip kata.py made under that name (run kata.py first).
KICK = dict(anchor='LeftToeBase')
CLIPS = {
    # Shotokan karate, subject 135 (a black belt): front kick (mae-geri), right leg, hit at 0.26 s
    'Kata_FrontKick': ('135_04', 2.85, 3.50, KICK, False),
    # roundhouse kick (mawashi-geri), right leg, hit at 0.31 s
    'Kata_SpinKick': ('135_07', 0.64, 1.45, KICK, False),
    # side kick (yoko-geri), turned so the heel drives forward: Air's escape gust, hit at 0.25 s
    'Kata_Gust': ('135_11', 2.60, 3.30, dict(KICK, face=90), False),
    # a running jump front kick (subject 75), right leg, the kick at 0.17 s: Air's rising kick, every air move
    'Kata_FlyKick': ('75_16', 1.85, 2.25, dict(face=40), False),   # turned so the kick drives forward
    # tai chi (subject 12), the opening: both arms float up in front to the shoulders, 4x its calm pace:
    # Water raising its wall, the wall rising with the arms (move goes off at 0.25 s)
    'Kata_WaterWall': ('12_04', 8.6, 10.7, dict(speed=4), False),
}


def blend_ends(frames, secs):
    # Loops: cross-fade the last `secs` into the first frame so the seam does not pop.
    n = min(len(frames) - 1, int(secs * FPS))
    for k in range(n):
        u = (k + 1) / (n + 1); f = len(frames) - n + k; R, T = frames[f]; R0, T0 = frames[0]
        frames[f] = ([slerp(a, b, u) for a, b in zip(R, R0)], [a + (b - a) * u for a, b in zip(T, T0)])
    return frames


def bake_all(rt, bvhdir):
    cache = {}; out = {}
    for name, (take, t0, t1, opt, loop) in CLIPS.items():
        if take not in cache: cache[take] = BVH(os.path.join(bvhdir, take + '.bvh'))
        times, fr = rt.clip(cache[take], t0, t1, **opt)
        if loop: fr = blend_ends(fr, 0.2)
        out[name] = (times, fr, loop)
    return out


def write(g, rt, baked, path):
    j = g.json; binb = bytearray(g.bin)
    while len(binb) % 4: binb.append(0)
    j['animations'] = [a for a in j['animations'] if a['name'] not in baked]
    bones = kata.bones_of(g); pel = rt.sk.i('pelvis')
    def add(arr, typ, mn=False):
        arr = np.ascontiguousarray(arr, dtype=np.float32); off = len(binb); binb.extend(arr.tobytes())
        while len(binb) % 4: binb.append(0)
        j['bufferViews'].append({'buffer': 0, 'byteOffset': off, 'byteLength': arr.nbytes})
        acc = {'bufferView': len(j['bufferViews']) - 1, 'componentType': 5126, 'count': int(arr.shape[0]), 'type': typ}
        if mn: acc['min'] = [float(arr.min())]; acc['max'] = [float(arr.max())]
        j['accessors'].append(acc); return len(j['accessors']) - 1
    for name, (times, fr, loop) in baked.items():
        ti = add(times.reshape(-1, 1), 'SCALAR', True); samplers, channels = [], []
        for b in bones:
            q = np.array([f[0][b] for f in fr])
            for k in range(1, len(q)):
                if q[k] @ q[k - 1] < 0: q[k] = -q[k]
            samplers.append({'input': ti, 'output': add(q, 'VEC4'), 'interpolation': 'LINEAR'})
            channels.append({'sampler': len(samplers) - 1, 'target': {'node': b, 'path': 'rotation'}})
        tr = np.array([f[1][pel] for f in fr])
        samplers.append({'input': ti, 'output': add(tr, 'VEC3'), 'interpolation': 'LINEAR'})
        channels.append({'sampler': len(samplers) - 1, 'target': {'node': pel, 'path': 'translation'}})
        j['animations'].append({'name': name, 'samplers': samplers, 'channels': channels})
    j['buffers'] = [{'byteLength': len(binb)}]
    js = json.dumps(j, separators=(',', ':')).encode()
    while len(js) % 4: js += b' '
    open(path, 'wb').write(struct.pack('<III', 0x46546C67, 2, 28 + len(js) + len(binb)) + struct.pack('<II', len(js), 0x4E4F534A) + js
                          + struct.pack('<II', len(binb), 0x004E4942) + bytes(binb))
    print('wrote', path, 28 + len(js) + len(binb), 'bytes,', len(baked), 'mocap clips')


def scan(bvh, t0=0, t1=None):
    # Per 0.25 s: each wrist's and ankle's speed (m/s at captain size) and height, to find the strikes.
    t1 = t1 or bvh.dur; step = 0.25; fr = np.arange(int(t0 / bvh.dt), int(min(t1, bvh.dur) / bvh.dt) - 1)
    W, P = bvh.pose(fr); k = 0.0254 * 1.0 / 0.45 * 0.83
    J = {n: bvh.idx[n] for n in ('LeftHand', 'RightHand', 'LeftFoot', 'RightFoot', 'Hips')}
    v = {n: np.linalg.norm(np.diff(P[:, j], axis=0), axis=1) / bvh.dt * k for n, j in J.items()}
    per = int(step / bvh.dt)
    print(' t     Lhand  Rhand  Lfoot  Rfoot  hipsY  Lfy  Rfy')
    for s in range(0, len(fr) - per, per):
        sl = slice(s, s + per)
        print('%5.2f ' % (t0 + s * bvh.dt) + ' '.join('%6.1f' % v[n][sl].max() for n in ('LeftHand', 'RightHand', 'LeftFoot', 'RightFoot'))
              + ' %6.1f %5.1f %5.1f' % (P[s, J['Hips'], 1], P[s, J['LeftFoot'], 1], P[s, J['RightFoot'], 1]))


def render(rt, model_path, out, items):
    # items: (title, frame); draws each as a side and a front view of the skinned captain.
    import matplotlib; matplotlib.use('Agg'); import matplotlib.pyplot as plt
    from matplotlib.collections import PolyCollection
    sk = rt.sk
    m = GLB(model_path); mn = m.json['nodes']; prim = m.json['meshes'][0]['primitives'][0]
    V = m.acc(prim['attributes']['POSITION']).astype(float); Jn = m.acc(prim['attributes']['JOINTS_0']).astype(int)
    Wt = m.acc(prim['attributes']['WEIGHTS_0']).astype(float); tri = m.acc(prim['indices']).reshape(-1, 3)
    skin = m.json['skins'][0]; joints = skin['joints']; IBM = m.acc(skin['inverseBindMatrices']).reshape(-1, 4, 4).transpose(0, 2, 1)
    names = [mn[j]['name'] for j in joints]
    cols = int(os.environ.get('COLS', '6')); rows = (len(items) * 2 + cols - 1) // cols
    fig, axes = plt.subplots(rows, cols, figsize=(cols * 1.9, rows * 2.2)); axes = np.atleast_2d(axes).ravel()
    for ax in axes: ax.axis('off')
    for n, (title, f) in enumerate(items):
        sk.R = [r.copy() for r in f[0]]; sk.T = [x.copy() for x in f[1]]; sk.update()
        Ms = []
        for kk, nm in enumerate(names):
            i = sk.i(nm); M = np.eye(4); M[:3, :3] = quat_mat(sk.Q[i]) * sk.SW[i]; M[:3, 3] = sk.P[i]; Ms.append(M @ IBM[kk])
        M = np.stack(Ms); Vh = np.c_[V, np.ones(len(V))]; P = np.zeros_like(V)
        for c in range(4): P += Wt[:, c:c + 1] * np.einsum('nij,nj->ni', M[Jn[:, c]], Vh)[:, :3]
        print(title, 'lowest %.3f' % P[:, 1].min())
        for kk, mode in enumerate(('side', 'front')):
            ax = axes[2 * n + kk]
            sx, sy, dep = (P[:, 2], P[:, 1], P[:, 0]) if mode == 'side' else (-P[:, 0], P[:, 1], P[:, 2])
            v = np.stack([sx, sy], 1)[tri]; a, b, c = P[tri[:, 0]], P[tri[:, 1]], P[tri[:, 2]]
            nn = np.cross(b - a, c - a); nn /= np.linalg.norm(nn, axis=1, keepdims=True) + 1e-12
            sh = 0.35 + 0.6 * np.abs(nn[:, 0] if mode == 'side' else nn[:, 2]); o = np.argsort(dep[tri].mean(1))
            ax.add_collection(PolyCollection(v[o], facecolors=np.stack([sh * .95, sh * .75, sh * .6, np.ones_like(sh)], 1)[o], edgecolors='none'))
            ax.axhline(0, color='#888', lw=.6); ax.set_xlim(-1.3, 1.3); ax.set_ylim(-.1, 2.4); ax.set_aspect('equal'); ax.axis('off')
            ax.set_title(f'{title} {mode}', fontsize=7)
    plt.tight_layout(); plt.savefig(out, dpi=int(os.environ.get('DPI', '70')))


if __name__ == '__main__':
    bvhdir, gpath, mode = sys.argv[2], sys.argv[3], sys.argv[4]
    g = GLB(gpath); rt = Retarget(g)
    if mode == 'scan':
        b = BVH(os.path.join(bvhdir, sys.argv[5] + '.bvh')); print(sys.argv[5], '%.1f s' % b.dur)
        scan(b, *[float(x) for x in sys.argv[6:8]])
    elif mode == 'sheet':
        model, out, take, t0, t1, st = sys.argv[5:11]; b = BVH(os.path.join(bvhdir, take + '.bvh'))
        t0, t1, st = float(t0), float(t1), float(st)
        times, fr = rt.clip(b, t0, t1 + 1e-3, mirror=bool(os.environ.get('MIRROR')), travel=1.0)
        items = [('%s %.2f' % (take, t0 + t), fr[min(len(fr) - 1, int(round(t * FPS)))]) for t in np.arange(0, t1 - t0 + 1e-6, st)]
        render(rt, model, out, items)
    elif mode == 'render':
        model, out, spec = sys.argv[5:8]; baked = bake_all(rt, bvhdir); items = []
        for x in spec.split(','):
            c, t = x.split(':'); times, fr, _ = baked[c]; items.append((f"{c.replace('Kata_', '')} {t}", fr[int(np.argmin(abs(times - float(t))))]))
        render(rt, model, out, items)
    else:
        write(g, rt, bake_all(rt, bvhdir), mode)
