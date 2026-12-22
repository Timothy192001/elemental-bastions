"""Trial 2: bakes the animators' two bending kits into one small clip file for the game's own captains.

  python3 tools/rigging/bend_pack.py <kits folder> [out.glb]

<kits folder> holds `character-design/v68_bending/v68kit` (kit v01, the stone moves) and `animations/water_stone` (kit
v02, the water moves, the ride, the dodges, the break-free and the idle). Both are python and need numpy only; they are
read, never written to. Run it again when a move in a kit has changed, or when the captains' skeleton has. The file it
writes is `public/models/rigged/bending_anims.glb` (src/game/bending-body.ts `loadBendPack`); the clips keep the kits'
names, which src/game/bending-moves.ts asks for. Bump VERSION in public/sw.js with it.

How: a kit describes a move by where the feet stand, which of them carries the weight and where the hands go, and
solves the 65 bones from that for whatever skeleton it is given. So the moves are not squeezed onto the captains
afterwards: they are solved again on the captains' own legs and arms. The solvers start from a T-pose; `t_pose` makes the
captains' (their meshes were bound with the arms hanging). The fighter's travel, turn and lift are taken out: the game
moves the fighter itself (`path` in bending-moves.ts, and the ride's hover).

It ends with a table that is to be read: how far the clip as written is from what the solver asked for (a few mm), how far
planted feet slide, how deep a sole ever goes under the ground, and where the hands are when the move goes off.
"""
import json
import struct
import sys
from pathlib import Path

import numpy as np

sys.dont_write_bytecode = True                                    # the kits' folder stays as it is
REPO = Path(__file__).resolve().parents[2]
SKELETON = REPO / 'public/models/rigged/captain_anims.glb'
OUT = REPO / 'public/models/rigged/bending_anims.glb'
FPS = 30

# The kits' own body, for what is said in metres and depends on size: legs (hip to ankle), the height of the head's
# bone, half the width between the shoulder joints.
KIT_LEG, KIT_HEAD, KIT_SHOULDER = .968, 1.756, .231

# The error a track may gain by keeping fewer keys, in degrees (fingers may be a little off, a chest carries the arms).
LOOSE, TIGHT = .5, .12

X, Y, Z = np.eye(3)
TO_GLTF = np.array([[1, 0, 0], [0, 0, 1], [0, -1, 0.]])           # the kits' axes (left, back, up) -> glTF's


# ---- the captains' skeleton ---------------------------------------------------------------------------------------

def read_glb(path):
    b = open(path, 'rb').read()
    assert b[:4] == b'glTF', path
    n, = struct.unpack('<I', b[12:16])
    return json.loads(b[20:20 + n])


def quat_mat(q):
    x, y, z, w = q
    return np.array([[1-2*(y*y+z*z), 2*(x*y-z*w), 2*(x*z+y*w)], [2*(x*y+z*w), 1-2*(x*x+z*z), 2*(y*z-x*w)],
                     [2*(x*z-y*w), 2*(y*z+x*w), 1-2*(x*x+y*y)]])


def mat_quat(m):
    """3x3 -> (x, y, z, w)."""
    k = np.array([[m[0, 0]-m[1, 1]-m[2, 2], 0, 0, 0], [m[0, 1]+m[1, 0], m[1, 1]-m[0, 0]-m[2, 2], 0, 0],
                  [m[0, 2]+m[2, 0], m[1, 2]+m[2, 1], m[2, 2]-m[0, 0]-m[1, 1], 0],
                  [m[2, 1]-m[1, 2], m[0, 2]-m[2, 0], m[1, 0]-m[0, 1], np.trace(m)]]) / 3
    return np.linalg.eigh(k)[1][:, -1]                            # (eigh reads the lower triangle)


def angle(a, b):
    """Degrees between rotations given as quaternions (rows)."""
    return np.degrees(2 * np.arccos(np.clip(np.abs(np.sum(np.asarray(a) * np.asarray(b), -1)), -1, 1)))


class Skeleton:
    """The captains' bones as captain_anims.glb has them, seen in the kits' axes and in metres."""

    def __init__(self, path):
        js = read_glb(path)
        self.nodes = js['nodes']
        self.name = [n.get('name') for n in self.nodes]
        self.index = {n: i for i, n in enumerate(self.name)}
        up = {c: i for i, n in enumerate(self.nodes) for c in n.get('children', [])}
        self.scene = [i for i in range(len(self.nodes)) if i not in up]
        self.parent = {n: self.name[up[i]] if i in up else None for n, i in self.index.items()}
        self.T = {n: np.array(self.nodes[i].get('translation', [0, 0, 0.])) for n, i in self.index.items()}
        self.L = {n: quat_mat(self.nodes[i].get('rotation', [0, 0, 0, 1.])) for n, i in self.index.items()}
        self.pos, self.rot, self.size = {}, {}, {}
        for n in self.name:
            self._world(n)
        self.scale = self.size['root']                            # (the armature is scaled a little as a whole: 1.0116)

    def _world(self, n):
        if n in self.pos:
            return
        p = self.parent[n]
        own = self.nodes[self.index[n]].get('scale', [1.])[0]
        if p is None:
            self.pos[n], self.rot[n], self.size[n] = TO_GLTF.T @ self.T[n], TO_GLTF.T @ self.L[n], own
            return
        self._world(p)
        self.pos[n] = self.pos[p] + self.rot[p] @ self.T[n] * self.size[p]
        self.rot[n] = self.rot[p] @ self.L[n]
        self.size[n] = self.size[p] * own


def t_pose(sk, bones, parent):
    """Where the captains' joints are and how their bones are turned when the solvers begin: standing the way their meshes
    were bound, except for the arms, which go straight out to the sides with the palms down.

    Torso, head, legs and feet start as they were bound, so "chest upright" and "sole flat" in a kit are just that on a
    captain, wherever exactly his joints sit. From the hand on the bones keep their bound places against each other (the
    captains' thumbs lie a little differently from the kits').
    """
    P, R = {}, {}
    for b in bones:
        s = b[-1]
        if b.startswith(('upperarm', 'lowerarm', 'hand')):
            sg = 1. if s == 'l' else -1.
            fwd = {'u': .03026, 'l': -.03120, 'h': 0.}[b[0]]          # the elbow a touch bent, as the kits' rest is
            y = np.array([sg * np.sqrt(1 - fwd * fwd), fwd, 0])       # along the arm
            x = np.array([0, 0, -sg])
            R[b] = np.column_stack([x, y, np.cross(x, y)])
        elif '_0' in b and parent[b].split('_')[0] in ('hand', 'thumb', 'index', 'middle', 'ring', 'pinky'):
            R[b] = R[parent[b]] @ sk.L[b]
        else:
            P[b], R[b] = sk.pos[b], sk.rot[b]
            continue
        P[b] = P[parent[b]] + R[parent[b]] @ sk.T[b] * sk.scale
    return P, R


# ---- the kits -----------------------------------------------------------------------------------------------------

def load_kits(folder):
    sys.path[:0] = [str(folder / 'character-design/v68_bending'), str(folder / 'animations/water_stone')]
    try:
        from v68kit import contract, moves, solver
        import ws_moves
        import ws_solver
    except ImportError as e:
        raise SystemExit(f'No bending kits in {folder} ({e}). It should hold character-design/v68_bending/v68kit and animations/water_stone.')
    return contract, moves, solver, ws_moves, ws_solver


def gauntlets(M):
    """Rock Gauntlets as the game plays them: the uppercut on frame 25, and then the hammer of the third variant, from the
    same right hand, on frame 41. The kit has each as a first strike with a small lifting left strike after it; here the
    hammer's keys take that second place (16 frames later) and the way back to the guard stays as it was."""
    m = M.e04('Uppercut')
    m.id = 'E04_RockGauntlets_UppercutHammer'
    for c, t in m.tracks.items():
        for f in [f for f in t if 30 < f < 47 and c != 'footL']:
            del t[f]
    ori = M.ori
    m.k(31, handL=(.13, .27, -.14), oriL=M.FIST_IN, handR=(.02, .30, .00), oriR=M.FIST_UP, wt=.58, poleR=(.6, -.3, -.9))
    # wound up: the hips go back, the fist climbs behind the ear, the left hand points at the target
    m.k(36, bend=29, wt=.38, com=(0, .005), pelvis=(-30, 4, 0), chest=(-46, 0, -4), handL=(.17, .36, -.10),
        handR=(.20, .19, .08), oriR=ori((-.1, .5, .86), (-1, .1, 0)), poleR=(1, -.1, -.35), shrug=3)
    m.k(38, handR=(.19, .22, .10), pelvis=(-22, 5, 0))
    m.k(41, bend=40, wt=.62, com=(0, .03), pelvis=(6, 10, 0), chest=(16, 17, 2), handL=(.12, .22, -.18), handR=(-.02, .41, -.21),
        oriR=ori((-.1, .97, -.2), (-1, -.1, 0)), poleR=(.8, -.2, -.6), shrug=-1)
    m.k(43.5, bend=39, wt=.60, pelvis=(5, 9, 0), chest=(14, 15, 2), handR=(-.01, .38, -.20))
    m.heel('R', (35.5, 5, -28), (41, 24, -14), (44, 20, -18), (48, 0, -34))
    m.k(47, chest=(-4, 9, 0), pelvis=(-6, 6, 0), bend=30)
    m.effect_frame = 25
    return m


def solve_v01(m, solver, P0, R0, fit):
    """One move of kit v01 (feet and body stay where they are in the world; none of the moves used travels)."""
    plain = m.sample

    def sample(f):
        c = plain(f)
        c['gaze'] = c['gaze'] * (1, 1, fit['head'])
        return c
    m.sample = sample
    out = []
    for f, c, D, P in solver.Solver({b: (P0[b], R0[b]) for b in P0}).solve_move(m):
        root = np.array([c['root'][0], -c['root'][1], c['root'][2]])
        assert m.root_mode == 'extract' and np.abs(c['root'][3:]).max() < 1e-9
        out.append((D, {b: p - root for b, p in P.items()}, root))
    planted = {s: [(c['start'], c['end']) for c in m.contacts if c['foot'] == 'foot_' + s] for s in 'lr'}
    return out, planted


def solve_v02(m, ws, P0, parent, fit):
    """One move of kit v02, as it is against its root (the ride: against its slab)."""
    plain = m.sample

    def sample(f):
        c = plain(f)
        c['sink'] = c['sink'] * fit['leg']                        # the knees bend as far as they were posed to
        c['look'] = c['look'] * (1, 1, fit['head'])
        # The hands are placed from the middle between the shoulders, and the captains' are closer together: a hand out on
        # its own side comes in by as much, so the arms stand as they were posed. In the middle the hands stay together.
        for h, sg in (('handL', 1), ('handR', -1)):
            c[h] = c[h] - np.array([sg * fit['narrow'] * np.clip(sg * c[h][0] / .18, 0, 1), 0, 0])
        return c
    m.sample = sample
    out = []
    for r in ws.solve_move(m, P0, parent):
        T, R = r['platform']
        P = {b: R.T @ (p - T) for b, p in r['P'].items() if b in parent}
        out.append(({b: R.T @ d for b, d in r['D'].items()}, dict(P, root=P0['root']), T * (not m.platform)))
    return out, {s: [tuple(r) for r in c['planted']] for s, c in m.contacts().items()}


# ---- from poses to keys -------------------------------------------------------------------------------------------

def tracks(poses, R0, P0, parent, scale):
    """The bones' own turns against their parents, frame by frame, and the pelvis's place under the root."""
    q = {}
    for b, p in parent.items():
        if p is None:
            continue
        rows = []
        for D, _, _ in poses:
            up = D[p] @ R0[p] if p != 'root' else R0['root']
            v = mat_quat(up.T @ (D[b] @ R0[b]))
            rows.append(-v if rows and v @ rows[-1] < 0 else v)
        q[b] = np.array(rows)
    return q, np.array([R0['root'].T @ (P['pelvis'] - P0['root']) / scale for _, P, _ in poses])


def slerp(a, b, t):
    d = np.sum(a * b, -1, keepdims=True)
    b, d = np.where(d < 0, -b, b), np.minimum(np.abs(d), 1)
    w = np.arccos(d)
    s = np.sin(w)
    with np.errstate(divide='ignore', invalid='ignore'):
        r = np.where(s > 1e-6, (np.sin((1 - t) * w) * a + np.sin(t * w) * b) / s, (1 - t) * a + t * b)
    return r / np.linalg.norm(r, axis=-1, keepdims=True)


def between(keys, q, n):
    """The track on every frame, the way the game reads it from the keys it was left with."""
    f = np.arange(n)
    i = np.clip(np.searchsorted(keys, f, 'right') - 1, 0, max(0, len(keys) - 2))
    if len(keys) == 1:
        return np.repeat(q[:1], n, 0)
    t = ((f - keys[i]) / (keys[i + 1] - keys[i]))[:, None]
    return slerp(q[i], q[i + 1], t)


def squeeze(q):
    return np.round(q * 32767).astype(np.int16)


def thin(q, tol):
    """The fewest of its keys (one, or every 6th / 4th / 3rd / 2nd frame) that still draw the track within tol degrees."""
    n = len(q)
    for every in (n, 6, 4, 3, 2, 1):
        keys = np.array([0]) if every == n else np.unique(np.append(np.arange(0, n, every), n - 1))
        short = squeeze(q[keys])
        back = between(keys, short / np.linalg.norm(short, axis=1, keepdims=True), n)
        if every == 1 or angle(back, q).max() <= tol:
            return keys, short, back


class Pack:
    """An animation-only GLB of the same shape as captain_anims.glb: a clip's tracks share their lists of key times."""

    def __init__(self, sk):
        # (all turns lie in one stretch of the file and the rest in another: a view of its own for each track would cost more
        # than its keys do)
        self.sk, self.acc, self.clips, self.times = sk, [], [], {}
        self.data = [bytearray(), bytearray()]

    def put(self, a, comp, kind, **more):
        view = self.data[comp == 5122]
        self.acc.append(dict(bufferView=int(comp == 5122), byteOffset=len(view), componentType=comp, count=len(a), type=kind, **more))
        view += a.tobytes()
        return len(self.acc) - 1

    def time(self, keys):
        k = tuple(int(v) for v in keys)
        if k not in self.times:
            t = (np.array(k) / FPS).astype(np.float32)
            self.times[k] = self.put(t, 5126, 'SCALAR', min=[float(t[0])], max=[float(t[-1])])
        return self.times[k]

    def clip(self, name, q, pelvis):
        """Add a clip. Returns its rotations as they will be read back, frame by frame."""
        channels, samplers, back = [], [], {}

        def add(node, path, keys, out):
            channels.append(dict(sampler=len(samplers), target=dict(node=self.sk.index[node], path=path)))
            samplers.append(dict(input=self.time(keys), output=out))
        n = len(pelvis)
        add('pelvis', 'translation', range(n), self.put(pelvis.astype(np.float32), 5126, 'VEC3'))
        for b, v in q.items():
            rest = np.array(self.sk.nodes[self.sk.index[b]].get('rotation', [0, 0, 0, 1.]))
            if '_leaf' in b:                                      # the end of a finger or toe carries nothing
                continue
            finger = b.split('_')[0] in ('thumb', 'index', 'middle', 'ring', 'pinky')
            keys, short, back[b] = thin(v, LOOSE if finger else TIGHT)
            if len(keys) == 1 and not finger and angle(v[0], rest) < .02:
                continue                                          # without a track a bone rests as it was bound
            add(b, 'rotation', keys, self.put(short, 5122, 'VEC4', normalized=True))
        self.clips.append(dict(name=name, channels=channels, samplers=samplers))
        return back

    def write(self, path):
        nodes = []
        for n in self.sk.nodes:
            o = dict(name=n['name'])
            for k in ('translation', 'rotation', 'scale'):
                if k in n:
                    o[k] = [round(v, 6) for v in n[k]]
            if n.get('children'):
                o['children'] = n['children']
            nodes.append(o)
        size = [len(d) for d in self.data]
        assert size[0] % 4 == 0 and size[1] % 4 == 0
        views = [dict(buffer=0, byteLength=size[0]), dict(buffer=0, byteOffset=size[0], byteLength=size[1])]
        js = dict(asset=dict(version='2.0', generator='tools/rigging/bend_pack.py'), scene=0, scenes=[dict(nodes=self.sk.scene)],
                  nodes=nodes, buffers=[dict(byteLength=sum(size))], bufferViews=views, accessors=self.acc, animations=self.clips)
        t = json.dumps(js, separators=(',', ':')).encode()
        t += b' ' * (-len(t) % 4)
        b = bytes(self.data[0] + self.data[1])
        with open(path, 'wb') as f:
            f.write(struct.pack('<4sII', b'glTF', 2, 28 + len(t) + len(b)) + struct.pack('<I4s', len(t), b'JSON') + t
                    + struct.pack('<I4s', len(b), b'BIN\0') + b)
        return 28 + len(t) + len(b)


# ---- the check ----------------------------------------------------------------------------------------------------

def posed(sk, parent, q, pelvis, f):
    """Joints and bone turns of the clip on frame f, on the captains' skeleton (kits' axes, metres)."""
    P, R = {'root': sk.pos['root']}, {'root': sk.rot['root']}
    for b, p in parent.items():
        if p is None:
            continue
        L = quat_mat(q[b][f]) if b in q else sk.L[b]
        P[b] = P[p] + R[p] @ (pelvis[f] if b == 'pelvis' else sk.T[b]) * sk.scale
        R[b] = R[p] @ L
    return P, R


def sole_marks(sk):
    """Points under each boot, on the ground as it was bound: the heel, both sides of the ball, the tip of the toes. Each as
    (bone, its place in the bone)."""
    out = {}
    for s in 'lr':
        foot, ball = sk.pos[f'foot_{s}'], sk.pos[f'ball_{s}']
        at = [(f'foot_{s}', [foot[0], foot[1] + .055, 0]), (f'ball_{s}', [ball[0] - .04, ball[1], 0]),
              (f'ball_{s}', [ball[0] + .045, ball[1], 0]), (f'ball_{s}', [ball[0], ball[1] - .085, 0])]
        out[s] = [(b, sk.rot[b].T @ (np.array(p) - sk.pos[b])) for b, p in at]
    return out


def check(sk, parent, name, poses, back, pelvis, planted, strike):
    """One line of the table."""
    n = len(poses)
    off, low, slide, on = 0., 9., 0., 0.
    marks = sole_marks(sk)
    balls = {s: [] for s in 'lr'}
    hands = ''
    for f in range(n):
        P, R = posed(sk, parent, back, pelvis, f)
        _, want, root = poses[f]
        off = max(off, max(float(np.linalg.norm(P[b] - want[b])) for b in parent if '_leaf' not in b))
        for s in 'lr':
            z = [float((P[b] + R[b] @ p)[2]) for b, p in marks[s]]
            low = min(low, *z)
            if any(a <= f + 1 <= b for a, b in planted[s]):
                on = max(on, min(z))                              # a planted foot touches with something
            balls[s].append(P[f'ball_{s}'][:2] + root[:2])
        if f + 1 == strike:
            hands = '  '.join(f'({v[0]:+.2f} {v[2]:+.2f} {-v[1]:+.2f})' for v in (P['hand_l'], P['hand_r']))
    for s in 'lr':
        for a, b in planted[s]:
            q = np.array(balls[s][a - 1:b])
            slide = max(slide, float(np.linalg.norm(q - q.mean(0), axis=1).max()))
    print(f'{name:42s} {n:3d} {off * 100:5.2f} {slide * 100:6.2f} {low * 100:7.2f} {on * 100:7.2f} {strike:5d}   {hands}')


def main(kits, out):
    contract, M1, solver, ws_moves, ws_solver = load_kits(Path(kits).resolve())
    sk = Skeleton(SKELETON)
    parent = contract.PARENT
    assert all(sk.parent[b] == p or p is None for b, p in parent.items()), 'the captains and the kits no longer share a skeleton'
    P0, R0 = t_pose(sk, contract.BONES, parent)
    leg = np.linalg.norm(P0['calf_l'] - P0['thigh_l']) + np.linalg.norm(P0['foot_l'] - P0['calf_l'])
    fit = dict(leg=leg / KIT_LEG, head=P0['Head'][2] / KIT_HEAD, narrow=KIT_SHOULDER - P0['upperarm_l'][0])
    print('captain against the kits\' body: legs x{leg:.3f}, eyes x{head:.3f}, shoulders {narrow:.3f} m narrower a side'.format(**fit))
    # (move, the frame it goes off on)
    first = [(M1.e01(), 20), (M1.e02(), 22), (M1.e03(), 20), (gauntlets(M1), 25), (M1.s01(), 12), (M1.s02(), 18)]
    strikes = dict(CombatIdle=1, StoneRide=20, DodgeSpin=25, DodgeSpinMirror=25, BreakFree=32, WaterJet=21, IceWall=30, IceSpikes=26, TidalRush=27)
    pack = Pack(sk)
    print(f'{"clip":42s} fr  off/cm slide  lowest  planted  strike  hands there: left, right (left, up, forward / m)')
    for m, strike in first:
        poses, planted = solve_v01(m.compile(), solver, P0, R0, fit)
        q, pelvis = tracks(poses, R0, P0, parent, sk.scale)
        check(sk, parent, m.action, poses, pack.clip(m.action, q, pelvis), pelvis, planted, strike)
    for m in ws_moves.library():
        if m.name not in strikes:
            continue
        poses, planted = solve_v02(m, ws_solver, P0, parent, fit)
        q, pelvis = tracks(poses, R0, P0, parent, sk.scale)
        check(sk, parent, m.action, poses, pack.clip(m.action, q, pelvis), pelvis, planted, strikes[m.name])
    print(f'{out}: {pack.write(out) / 1024:.0f} KB, {len(pack.clips)} clips')


if __name__ == '__main__':
    if len(sys.argv) < 2:
        raise SystemExit(__doc__)
    main(sys.argv[1], sys.argv[2] if len(sys.argv) > 2 else OUT)
