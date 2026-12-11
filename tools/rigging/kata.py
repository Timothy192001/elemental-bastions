# Bake karate / bending "kata" clips into captain_anims.glb, posed by hand on the UAL skeleton.
#
# usage: kata.py <toolsdir> <captain_anims.glb> <out.glb>             bake the clips
#        kata.py <toolsdir> <captain_anims.glb> render <model.glb> <out.png> Clip:t,Clip:t,...
#
# Poses are written in model space: +z forward, +y up, +x is the character's LEFT. A pose is a list of
# operations on top of a base frame (Idle_Loop t=0):
#   rot(bone, axis, deg)       turn a bone about a model-space axis (children follow)
#   aim(bone, child, dir)      turn a bone so the bone->child line points along dir
#   move(bone, d)              shift a bone by d metres (model space); used for the pelvis
#   ik(side, target, pole)     plant a foot: ankle at target, knee bent toward pole
# Clips are keyed poses baked at 30 fps with smooth easing between keys, so motion is fluid; the karate
# "snap" comes from key timing (fast strike, short hold, slower recovery).
import sys, json, struct, numpy as np
sys.path.insert(0, sys.argv[1])
from gltf import GLB, quat_mat

FPS = 30


def qmul(a, b):
    x1, y1, z1, w1 = a; x2, y2, z2, w2 = b
    return np.array([w1*x2 + x1*w2 + y1*z2 - z1*y2, w1*y2 - x1*z2 + y1*w2 + z1*x2,
                     w1*z2 + x1*y2 - y1*x2 + z1*w2, w1*w2 - x1*x2 - y1*y2 - z1*z2])
def qinv(q): return np.array([-q[0], -q[1], -q[2], q[3]])
def qnorm(q): return q / np.linalg.norm(q)
def qaxis(ax, deg):
    ax = np.array(ax, float); ax /= np.linalg.norm(ax); h = np.radians(deg) / 2
    return np.r_[ax * np.sin(h), np.cos(h)]
def qarc(u, v):
    u = np.array(u, float) / np.linalg.norm(u); v = np.array(v, float) / np.linalg.norm(v); c = u @ v
    if c < -0.9999:
        ax = np.cross(u, [1, 0, 0]) if abs(u[0]) < 0.9 else np.cross(u, [0, 1, 0])
        return qaxis(ax, 180)
    return qnorm(np.r_[np.cross(u, v), 1 + c])
def slerp(a, b, t):
    if a @ b < 0: b = -b
    d = a @ b
    if d > 0.9995: return qnorm(a + (b - a) * t)
    th = np.arccos(d); return (np.sin((1 - t) * th) * a + np.sin(t * th) * b) / np.sin(th)
def unit(v): v = np.array(v, float); return v / np.linalg.norm(v)


class Skel:
    def __init__(self, g, base_clip='Idle_Loop', base_t=0.0):
        self.g = g; n = g.json['nodes']; self.nodes = n
        self.idx = {x.get('name'): i for i, x in enumerate(n)}
        self.parent = {c: i for i, x in enumerate(n) for c in x.get('children', [])}
        self.order = []
        roots = [i for i in range(len(n)) if i not in self.parent]
        def walk(i):
            self.order.append(i)
            for c in n[i].get('children', []): walk(c)
        for r in roots: walk(r)
        self.T0 = [np.array(x.get('translation', [0, 0, 0]), float) for x in n]
        self.R0 = [np.array(x.get('rotation', [0, 0, 0, 1]), float) for x in n]
        self.S = [float(np.mean(x.get('scale', [1, 1, 1]))) for x in n]
        anims = {a['name']: a for a in g.json['animations']}
        a = anims[base_clip]
        for ch in a['channels']:
            sp = a['samplers'][ch['sampler']]; T = g.acc(sp['input'])[:, 0]; O = g.acc(sp['output'])
            i = int(np.searchsorted(T, base_t)); i = min(i, len(T) - 1)
            node = ch['target']['node']
            if ch['target']['path'] == 'rotation': self.R0[node] = qnorm(O[i].astype(float))
            elif ch['target']['path'] == 'translation': self.T0[node] = O[i].astype(float)
        self.reset()

    def reset(self):
        self.T = [t.copy() for t in self.T0]; self.R = [r.copy() for r in self.R0]; self.update()

    def update(self):
        n = len(self.nodes); self.Q = [None] * n; self.P = [None] * n; self.SW = [1.0] * n
        for i in self.order:
            if i in self.parent:
                p = self.parent[i]
                self.Q[i] = qmul(self.Q[p], self.R[i]); self.P[i] = self.P[p] + self.SW[p] * (quat_mat(self.Q[p]) @ self.T[i])
                self.SW[i] = self.SW[p] * self.S[i]
            else:
                self.Q[i] = self.R[i].copy(); self.P[i] = self.T[i].copy(); self.SW[i] = self.S[i]

    def i(self, name): return self.idx[name]
    def pos(self, name): return self.P[self.idx[name]]

    # ---- operations ----
    def rotq(self, name, R):
        i = self.i(name); p = self.parent[i]
        self.R[i] = qnorm(qmul(qinv(self.Q[p]), qmul(R, self.Q[i]))); self.update()
    def rot(self, name, axis, deg): self.rotq(name, qaxis(axis, deg))
    def aim(self, name, child, d):
        cur = self.pos(child) - self.pos(name); self.rotq(name, qarc(cur, d))
    def move(self, name, d):
        i = self.i(name); p = self.parent[i]
        self.T[i] = self.T[i] + quat_mat(qinv(self.Q[p])) @ np.array(d, float) / self.SW[p]; self.update()
    def ik(self, side, target, pole):
        th, ca, ft = f'thigh_{side}', f'calf_{side}', f'foot_{side}'
        footQ = self.Q[self.i(ft)].copy()
        H, K, F = self.pos(th), self.pos(ca), self.pos(ft)
        a = np.linalg.norm(K - H); b = np.linalg.norm(F - K)
        T = np.array(target, float); d = T - H; dl = np.linalg.norm(d)
        dl2 = min(max(dl, abs(a - b) + 1e-3), a + b - 1e-3); dn = d / dl
        x = (a * a - b * b + dl2 * dl2) / (2 * dl2); h = np.sqrt(max(0, a * a - x * x))
        pl = np.array(pole, float); pl = pl - (pl @ dn) * dn; pl /= np.linalg.norm(pl)
        knee = H + dn * x + pl * h
        self.aim(th, ca, knee - H)
        self.aim(ca, ft, H + dn * dl2 - self.pos(ca))
        # Keep the foot's own model-space orientation (flat on the ground).
        i = self.i(ft); p = self.parent[i]
        self.R[i] = qnorm(qmul(qinv(self.Q[p]), footQ)); self.update()

    def snapshot(self): return [r.copy() for r in self.R], [t.copy() for t in self.T]


# ---------------- pose vocabulary ----------------
ANKLE = 0.104  # ankle height when the foot is flat
L, R = 'l', 'r'
SX = {L: 1, R: -1}  # +x is the left side


def arm(s, side, upper, fore):
    s.aim(f'upperarm_{side}', f'lowerarm_{side}', upper); s.aim(f'lowerarm_{side}', f'hand_{side}', fore)
def leg(s, side, thigh, calf):
    s.aim(f'thigh_{side}', f'calf_{side}', thigh); s.aim(f'calf_{side}', f'foot_{side}', calf)
def guard(s, side, lead=False):
    k = SX[side]
    if lead: arm(s, side, (k * 0.25, -0.55, 0.8), (-k * 0.15, 0.55, 0.8))
    else: arm(s, side, (k * 0.35, -0.85, 0.35), (-k * 0.35, 0.75, 0.55))
def chamber(s, side):
    k = SX[side]; arm(s, side, (k * 0.15, -0.55, -0.82), (-k * 0.15, 0.05, 1))
def punch(s, side, high=0.0):
    k = SX[side]; arm(s, side, (-k * 0.12, high, 1), (-k * 0.05, high, 1))
def palm(s, side, spread=0.0, high=0.0):
    k = SX[side]; arm(s, side, (k * spread - k * 0.08, high - 0.08, 1), (k * spread * 0.5, high + 0.04, 1))
def plant(s, side, x, z, y=ANKLE, pole=None):
    k = SX[side]; s.ik(side, (x, y, z), pole if pole is not None else (k * 0.45, 0, 1))
def stance_horse(s, low=0.2, width=0.36):
    s.move('pelvis', (0, -low, 0)); plant(s, L, width, 0.02); plant(s, R, -width, 0.02)
def stance_front(s, lead=L, low=0.15, turn=0.0, length=0.5):
    # Long front stance: lead foot forward, back leg long. turn: hips/shoulders toward the strike side.
    s.move('pelvis', (0, -low, 0.06))
    if turn: s.rot('pelvis', (0, 1, 0), turn)
    k = SX[lead]
    plant(s, lead, k * 0.15, length * 0.55); plant(s, 'r' if lead == L else 'l', -k * 0.17, -length * 0.55, pole=(-k * 0.1, 0, 1))
def twist(s, deg):
    for b in ('spine_01', 'spine_02', 'spine_03'): s.rot(b, (0, 1, 0), deg / 3)
def lean(s, deg, axis=(1, 0, 0)):
    for b in ('spine_01', 'spine_02', 'spine_03'): s.rot(b, axis, deg / 3)
def head_level(s, deg):
    s.rot('neck_01', (1, 0, 0), -deg * 0.5); s.rot('Head', (1, 0, 0), -deg * 0.5)


# ---------------- poses ----------------
def P_kamae(s, bob=0.0):
    # Karate fighting stance: half side-on, left lead, fists up.
    s.move('pelvis', (0, -0.08 - bob, 0)); s.rot('pelvis', (0, 1, 0), -28)
    plant(s, L, 0.13, 0.27); plant(s, R, -0.17, -0.2, pole=(-0.3, 0, 1))
    twist(s, 14); guard(s, L, lead=True); guard(s, R)
def P_horse(s, breathe=0.0):
    stance_horse(s, low=0.2 + breathe * 0.02)
    lean(s, -3 + breathe * 2); chamber(s, R)
    arm(s, L, (0.3, -0.3, 0.9), (0.0, 0.25 + breathe * 0.05, 1))  # lead palm out, gathering
def P_horse_b(s): P_horse(s, 1.0)

def P_punch_load(s):
    stance_front(s, L, low=0.12, turn=-18); twist(s, -12); chamber(s, R); palm(s, L, high=0.1)
def P_punch_hit(s):
    stance_front(s, L, low=0.17, turn=14); twist(s, 16); lean(s, 6); punch(s, R, 0.05); chamber(s, L)
def P_punch_hold(s):
    stance_front(s, L, low=0.16, turn=12); twist(s, 14); lean(s, 5); punch(s, R, 0.03); chamber(s, L)

def P_palm_load(s):
    stance_front(s, L, low=0.12); lean(s, -4)
    arm(s, L, (0.45, -0.6, -0.4), (-0.4, 0.35, 0.85)); arm(s, R, (-0.45, -0.6, -0.4), (0.4, 0.35, 0.85))
def P_palm_hit(s):
    stance_front(s, L, low=0.18, length=0.62); lean(s, 8); palm(s, L, -0.05, 0.05); palm(s, R, -0.05, 0.05)

def P_kick_chamber(s):
    s.move('pelvis', (0, -0.04, -0.03)); plant(s, L, 0.08, 0.0); lean(s, -10)
    leg(s, R, (-0.05, 0.35, 1), (-0.02, -1, 0.15)); guard(s, L, lead=True); guard(s, R)
def P_kick_out(s):
    s.move('pelvis', (0, -0.02, -0.05)); plant(s, L, 0.08, -0.02); lean(s, -16)
    leg(s, R, (-0.04, 0.42, 1), (-0.04, 0.42, 1)); guard(s, L, lead=True); chamber(s, R)

def P_spin(s, yaw, ext):
    # Spinning hook / roundhouse: right leg swings out to the side while the body turns.
    s.move('pelvis', (0, -0.03, 0)); lean(s, -14 * ext, (0, 0, 1))
    leg(s, R, (-1, 0.05 + 0.25 * (1 - ext), 0.2 * (1 - ext)), (-1, 0.1 * ext, -0.2 * (1 - ext) + 0.0))
    arm(s, L, (0.9, -0.2, 0.3), (0.7, 0.2, 0.6)); arm(s, R, (-0.5, -0.8, 0.2), (0.3, 0.6, 0.6))
    s.rot('pelvis', (0, 1, 0), -yaw)
    hp = s.pos('thigh_l'); plant(s, L, hp[0], hp[2])

def P_flykick(s):
    # Flying side/front kick downward: right leg spears forward-down, left tucked, body leaning back.
    s.rot('pelvis', (1, 0, 0), -18)
    leg(s, R, (-0.05, -0.55, 1), (-0.05, -0.6, 1))
    leg(s, L, (0.1, 0.35, 1), (0.05, -1, -0.5))
    chamber(s, R); guard(s, L, lead=True); head_level(s, -10)
def P_flykick_load(s):
    s.rot('pelvis', (1, 0, 0), -8)
    leg(s, R, (-0.05, 0.4, 1), (-0.05, -1, 0.1)); leg(s, L, (0.1, 0.3, 1), (0.05, -1, -0.4))
    guard(s, L, lead=True); guard(s, R)

def P_stomp_lift(s):
    s.move('pelvis', (0, 0.0, 0)); plant(s, L, 0.12, 0.0); lean(s, -4)
    leg(s, R, (-0.2, 0.55, 0.8), (-0.05, -1, 0.05))
    arm(s, L, (0.6, -0.15, 0.8), (0.1, 0.55, 0.85)); arm(s, R, (-0.6, -0.15, 0.8), (-0.1, 0.55, 0.85))
def P_stomp_down(s):
    stance_horse(s, low=0.24, width=0.4); lean(s, 6)
    arm(s, L, (0.4, -0.8, 0.45), (0.1, -0.4, 1)); arm(s, R, (-0.4, -0.8, 0.45), (-0.1, -0.4, 1))

def P_jet(s, w=0.0):
    # Fire flight: leaning into the jets, fists driving down and back, legs trailing.
    s.rot('pelvis', (1, 0, 0), 32 + 3 * w)
    leg(s, L, (0.06, -1, -0.45), (0.03, -1, -0.55)); leg(s, R, (-0.06, -1, -0.38 - 0.08 * w), (-0.03, -1, -0.6))
    arm(s, L, (0.3, -0.85, -0.45), (0.12, -0.9, -0.4)); arm(s, R, (-0.3, -0.85, -0.45), (-0.12, -0.9, -0.4))
    head_level(s, 26)
def P_jet_b(s): P_jet(s, 1.0)
def P_glide(s, w=0.0):
    # Air flight: near-flat glide, arms spread like wings, legs together behind.
    s.rot('pelvis', (1, 0, 0), 66)
    leg(s, L, (0.05, -0.32, -1), (0.03, -0.25, -1)); leg(s, R, (-0.05, -0.32, -1), (-0.03, -0.25, -1))
    arm(s, L, (1, 0.05 + 0.08 * w, 0.18), (1, 0.12 * w, 0.25)); arm(s, R, (-1, 0.05 + 0.08 * w, 0.18), (-1, 0.12 * w, 0.25))
    head_level(s, 52)
def P_glide_b(s): P_glide(s, 1.0)
def P_spout(s, w=0.0):
    # Water flight: riding the spout upright, knees soft, arms flowing like water.
    leg(s, L, (0.12, -1, 0.25), (0.06, -1, -0.2)); leg(s, R, (-0.12, -1, 0.2), (-0.06, -1, -0.25))
    arm(s, L, (1, -0.45 + 0.25 * w, 0.25), (0.7, -0.1 - 0.3 * w, 0.7)); arm(s, R, (-1, -0.2 - 0.25 * w, 0.25), (-0.7, -0.4 + 0.3 * w, 0.7))
    twist(s, -8 + 16 * w)
def P_spout_b(s): P_spout(s, 1.0)
def P_surf(s, w=0.0):
    # Earth flight: surfing a slab of rock, side-on, low, arms out for balance.
    s.move('pelvis', (0, -0.2 - 0.03 * w, 0)); s.rot('pelvis', (0, 1, 0), -62)
    plant(s, L, 0.04, 0.36, pole=(0.3, 0, 1)); plant(s, R, -0.04, -0.36, pole=(-0.3, 0, 1))
    twist(s, 30); lean(s, 6)
    arm(s, L, (0.35, -0.3 + 0.1 * w, 1), (0.2, -0.1, 1)); arm(s, R, (-0.35, -0.35 - 0.1 * w, -1), (-0.2, -0.2, -1))
def P_surf_b(s): P_surf(s, 1.0)

def P_charge_air(s, w=0.0):
    # Gathering power in the air: knees tucked, hands circling at the chest.
    leg(s, L, (0.1, -0.2, 1), (0.05, -1, -0.3)); leg(s, R, (-0.1, -0.5, 0.8), (-0.05, -1, -0.2))
    arm(s, L, (0.4, -0.6, 0.6), (-0.6, 0.2 + 0.2 * w, 0.6)); arm(s, R, (-0.4, -0.6, 0.6), (0.6, 0.2 - 0.2 * w, 0.6))


# ---------------- element techniques (more moves: two per element) ----------------
# Fire Wheel: an axe kick; the right leg swings up past the head and chops down, the wheel of fire
# leaves the heel as it lands.
def P_axe_chamber(s):
    s.move('pelvis', (0, -0.02, -0.02)); plant(s, L, 0.1, 0.0); lean(s, -6)
    leg(s, R, (-0.06, 0.55, 0.8), (-0.03, -0.75, 0.6)); guard(s, L, lead=True); guard(s, R)
def P_axe_up(s):
    s.move('pelvis', (0, 0.0, -0.06)); plant(s, L, 0.1, -0.02); lean(s, -18)
    leg(s, R, (-0.05, 0.92, 0.38), (-0.04, 0.95, 0.25))
    arm(s, L, (0.8, -0.2, 0.5), (0.5, 0.4, 0.75)); arm(s, R, (-0.7, -0.5, -0.4), (-0.3, 0.2, 0.9))
def P_axe_down(s):
    s.move('pelvis', (0, -0.2, 0.1)); plant(s, R, -0.14, 0.36, pole=(-0.3, 0, 1)); plant(s, L, 0.17, -0.32, pole=(0.1, 0, 1))
    lean(s, 16); arm(s, L, (0.35, -0.6, 0.7), (0.1, -0.3, 1)); arm(s, R, (-0.35, -0.6, 0.7), (-0.1, -0.3, 1))

# Fire Volley: a fast one-two-one-two-one of punches, a fireball off every fist.
def P_jab(s, side, k=1.0):
    other = R if side == L else L
    sgn = 1 if side == R else -1
    stance_front(s, L, low=0.16, turn=12 * sgn * k); twist(s, 14 * sgn * k); lean(s, 5)
    punch(s, side, 0.05); chamber(s, other)

# Ice Daggers: both arms wound back to the right, then swept round to the left, flinging a fan of ice.
def P_sweep_load(s):
    stance_front(s, L, low=0.16, turn=-34); twist(s, -30); lean(s, -3)
    arm(s, L, (-0.35, -0.4, 0.85), (-0.85, -0.05, 0.5)); arm(s, R, (-0.9, -0.3, -0.3), (-0.8, 0.0, -0.4))
def P_sweep_mid(s):
    stance_front(s, L, low=0.2, turn=4, length=0.62); twist(s, 2); lean(s, 7)
    arm(s, L, (0.15, -0.05, 1), (0.05, 0.0, 1)); arm(s, R, (-0.15, -0.05, 1), (-0.05, 0.0, 1))
def P_sweep_end(s):
    stance_front(s, L, low=0.2, turn=30, length=0.62); twist(s, 30); lean(s, 5)
    arm(s, L, (0.95, -0.1, 0.25), (0.9, -0.05, 0.3)); arm(s, R, (0.55, -0.1, 0.85), (0.8, -0.05, 0.6))

# Geyser: crouched low with the palms pressing at the ground, then a heave with both arms to the sky.
def P_rise_low(s):
    stance_horse(s, low=0.32, width=0.42); lean(s, 18)
    arm(s, L, (0.3, -0.85, 0.45), (0.15, -0.8, 0.6)); arm(s, R, (-0.3, -0.85, 0.45), (-0.15, -0.8, 0.6))
def P_rise_up(s):
    stance_horse(s, low=0.04, width=0.34); lean(s, -7)
    arm(s, L, (0.4, 0.85, 0.35), (0.18, 0.95, 0.3)); arm(s, R, (-0.4, 0.85, 0.35), (-0.18, 0.95, 0.3))

# Boulder Toss: squat and grip under the ground, haul the rock up to the chest, wind back, then a
# two-handed heave forward from a long stance.
def P_lift_grip(s):
    stance_horse(s, low=0.36, width=0.42); lean(s, 24)
    arm(s, L, (0.2, -0.9, 0.35), (0.05, -0.95, 0.3)); arm(s, R, (-0.2, -0.9, 0.35), (-0.05, -0.95, 0.3))
def P_lift_chest(s):
    stance_horse(s, low=0.12, width=0.38); lean(s, -2)
    arm(s, L, (0.35, -0.6, 0.6), (-0.2, 0.55, 0.8)); arm(s, R, (-0.35, -0.6, 0.6), (0.2, 0.55, 0.8))
def P_lift_back(s):
    stance_front(s, L, low=0.14, turn=-24, length=0.55); twist(s, -22); lean(s, -12)
    arm(s, L, (0.2, 0.55, -0.3), (-0.1, 0.8, 0.5)); arm(s, R, (-0.55, 0.45, -0.6), (0.1, 0.7, 0.6))
def P_lift_heave(s):
    stance_front(s, L, low=0.22, turn=10, length=0.7); twist(s, 8); lean(s, 14)
    palm(s, L, -0.06, 0.25); palm(s, R, -0.06, 0.25)

# Earth Wave: a knee lifts, then a deep stance with both fists driven into the ground; the ground rolls
# away from the fists.
def P_wave_lift(s):
    plant(s, L, 0.12, -0.02); lean(s, -4)
    leg(s, R, (-0.1, 0.6, 0.78), (-0.05, -1, 0.1))
    arm(s, L, (0.5, 0.3, 0.6), (0.2, 0.8, 0.4)); arm(s, R, (-0.5, 0.3, 0.6), (-0.2, 0.8, 0.4))
def P_wave_down(s):
    s.move('pelvis', (0, -0.3, 0.08)); plant(s, R, -0.2, 0.42, pole=(-0.3, 0, 1)); plant(s, L, 0.24, -0.3, pole=(0.3, 0, 1))
    lean(s, 32); arm(s, L, (0.2, -0.7, 0.7), (0.06, -0.85, 0.5)); arm(s, R, (-0.2, -0.7, 0.7), (-0.06, -0.85, 0.5))
def P_wave_push(s):
    s.move('pelvis', (0, -0.24, 0.12)); plant(s, R, -0.2, 0.42, pole=(-0.3, 0, 1)); plant(s, L, 0.24, -0.3, pole=(0.3, 0, 1))
    lean(s, 20); palm(s, L, -0.05, -0.35); palm(s, R, -0.05, -0.35)

# Wind Blade: the right hand cocked high by the left ear, then a flat knife-hand slash out to the right.
def P_chop_load(s):
    stance_front(s, L, low=0.14, turn=-30); twist(s, -26)
    arm(s, R, (0.55, 0.15, 0.35), (0.55, 0.75, -0.3)); guard(s, L, lead=True)
def P_chop_hit(s):
    stance_front(s, L, low=0.18, turn=14, length=0.6); twist(s, 12); lean(s, 6)
    arm(s, R, (-0.25, 0.1, 1), (-0.2, 0.08, 1)); chamber(s, L)
def P_chop_end(s):
    stance_front(s, L, low=0.18, turn=34, length=0.6); twist(s, 32); lean(s, 4)
    arm(s, R, (-1, 0.05, 0.25), (-0.95, 0.02, -0.1)); chamber(s, L)

# Air Cannon: the hands cup a ball of air at the right hip, draw it to the chest, then a double palm
# thrust drives it out.
def P_cannon_cup(s):
    stance_front(s, L, low=0.16, turn=-30); twist(s, -28); lean(s, -2)
    arm(s, L, (-0.3, -0.85, 0.3), (-0.6, -0.1, 0.75)); arm(s, R, (-0.45, -0.85, -0.2), (0.1, 0.2, 0.95))
def P_cannon_draw(s):
    stance_horse(s, low=0.18, width=0.38); lean(s, -6)
    arm(s, L, (0.4, -0.75, -0.3), (-0.35, 0.3, 0.85)); arm(s, R, (-0.4, -0.75, -0.3), (0.35, 0.3, 0.85))
def P_cannon_hit(s):
    stance_front(s, L, low=0.22, turn=0, length=0.72); lean(s, 12)
    palm(s, L, -0.12, 0.08); palm(s, R, -0.12, 0.08)


# ---------------- skill moves (the kit's wall / control / utility: one clip each, per element) ----------------
# They strike early (the move goes off at once in the game), then follow through and settle back to Kamae, so the
# clip can play near its own speed instead of being squeezed.

# Fire wall: the right arm drawn across to the left hip, then a low sweeping cut out to the right that lays the
# line of fire, the body turning through it.
def P_fwall_load(s):
    stance_front(s, L, low=0.2, turn=-30); twist(s, -28); lean(s, 4)
    arm(s, R, (0.6, -0.65, 0.45), (0.85, -0.25, 0.45)); guard(s, L, lead=True)
def P_fwall_hit(s):
    stance_front(s, L, low=0.24, turn=10, length=0.64); twist(s, 12); lean(s, 9)
    arm(s, R, (-0.3, -0.4, 1), (-0.5, -0.35, 0.85)); chamber(s, L)
def P_fwall_end(s):
    stance_front(s, L, low=0.24, turn=34, length=0.64); twist(s, 30); lean(s, 6)
    arm(s, R, (-1, -0.3, 0.25), (-0.95, -0.4, -0.15)); chamber(s, L)

# Water wall: both hands scoop low, then rise forward and up, palms lifting the water into a wall.
def P_wwall_low(s):
    stance_horse(s, low=0.3, width=0.42); lean(s, 16)
    arm(s, L, (0.5, -0.8, 0.3), (0.3, -0.55, 0.75)); arm(s, R, (-0.5, -0.8, 0.3), (-0.3, -0.55, 0.75))
def P_wwall_mid(s):
    stance_front(s, L, low=0.2, length=0.6); lean(s, 5)
    arm(s, L, (0.3, -0.3, 0.9), (0.15, 0.4, 0.9)); arm(s, R, (-0.3, -0.3, 0.9), (-0.15, 0.4, 0.9))
def P_wwall_up(s):
    stance_front(s, L, low=0.13, length=0.58); lean(s, -7)
    arm(s, L, (0.3, 0.6, 0.75), (0.2, 0.85, 0.5)); arm(s, R, (-0.3, 0.6, 0.75), (-0.2, 0.85, 0.5))

# Earth wall: a stomp, then both palms heave upward from the ground to the chest, raising the stone.
def P_ewall_raise(s):
    stance_horse(s, low=0.16, width=0.42); lean(s, -4)
    arm(s, L, (0.35, -0.55, 0.65), (0.1, 0.7, 0.7)); arm(s, R, (-0.35, -0.55, 0.65), (-0.1, 0.7, 0.7))

# Air wall: a full whirl on the spot, arms flung out flat, the wind wrapping round.
def P_whirl(s, yaw, ext):
    s.move('pelvis', (0, -0.06 - 0.04 * ext, 0))
    arm(s, L, (1, -0.15 + 0.2 * ext, 0.2), (1, -0.05 + 0.15 * ext, 0.3 * (1 - ext)))
    arm(s, R, (-1, -0.15 + 0.2 * ext, 0.2), (-1, -0.05 + 0.15 * ext, 0.3 * (1 - ext)))
    lean(s, -8 * ext, (0, 0, 1))
    s.rot('pelvis', (0, 1, 0), -yaw)
    for side in (L, R):
        hp = s.pos(f'thigh_{side}'); plant(s, side, hp[0] * 1.15, hp[2] * 1.15)

# Lightning (Fire control): the lead hand points two fingers at the foe, the rear hand drawn high behind,
# gathering; then the whole body drives the strike down the arm.
def P_light_aim(s):
    stance_front(s, L, low=0.16, turn=-22, length=0.6); twist(s, -16); lean(s, -4)
    arm(s, L, (0.15, -0.05, 1), (0.05, 0.05, 1)); arm(s, R, (-0.5, 0.45, -0.6), (-0.1, 0.8, -0.3))
def P_light_hit(s):
    stance_front(s, L, low=0.22, turn=-6, length=0.7); twist(s, 4); lean(s, 10)
    arm(s, L, (0.1, 0.02, 1), (0.03, 0.04, 1)); arm(s, R, (-0.45, -0.3, -0.5), (0.2, 0.3, 0.9))

# Ice Prison (Water control): the arms open wide to the sides, then close like a trap, the hands meeting low.
def P_trap_open(s):
    stance_horse(s, low=0.16, width=0.38); lean(s, -6)
    arm(s, L, (1, 0.1, 0.2), (0.9, 0.3, 0.3)); arm(s, R, (-1, 0.1, 0.2), (-0.9, 0.3, 0.3))
def P_trap_shut(s):
    stance_front(s, L, low=0.24, length=0.6); lean(s, 14)
    arm(s, L, (0.15, -0.45, 0.9), (-0.25, -0.35, 0.9)); arm(s, R, (-0.15, -0.45, 0.9), (0.25, -0.35, 0.9))

# Earth Pillar (Earth control): a deep crouch, the right fist by the knee, then a rising uppercut that brings
# the rock up under the foe.
def P_pillar_low(s):
    stance_front(s, L, low=0.32, turn=-14, length=0.6); twist(s, -12); lean(s, 22)
    arm(s, R, (-0.2, -0.85, 0.4), (-0.05, -0.75, 0.65)); guard(s, L, lead=True)
def P_pillar_up(s):
    stance_front(s, L, low=0.06, turn=12, length=0.5); twist(s, 14); lean(s, -10)
    arm(s, R, (-0.1, -0.2, 0.95), (-0.05, 0.95, 0.25)); chamber(s, L)

# Updraft (Air control): the right palm turned down low, then swept up past the face to the sky, the body
# rising onto the balls of the feet.
def P_draft_low(s):
    stance_front(s, L, low=0.24, turn=-18, length=0.56); twist(s, -16); lean(s, 14)
    arm(s, R, (-0.25, -0.85, 0.4), (0.0, -0.4, 0.9)); guard(s, L, lead=True)
def P_draft_up(s):
    stance_horse(s, low=-0.04, width=0.3); lean(s, -12); twist(s, 10)
    arm(s, R, (-0.25, 0.9, 0.3), (-0.1, 1, 0.1)); arm(s, L, (0.5, -0.6, 0.4), (0.3, 0.2, 0.9))

# Healing Water: the hands gather at the belly, rise to the heart, then open wide, palms up.
def P_heal_gather(s):
    stance_horse(s, low=0.14, width=0.34); lean(s, 4)
    arm(s, L, (0.3, -0.85, 0.35), (-0.5, -0.05, 0.85)); arm(s, R, (-0.3, -0.85, 0.35), (0.5, -0.05, 0.85))
def P_heal_heart(s):
    stance_horse(s, low=0.08, width=0.32); lean(s, -3)
    arm(s, L, (0.35, -0.7, 0.4), (-0.4, 0.6, 0.6)); arm(s, R, (-0.35, -0.7, 0.4), (0.4, 0.6, 0.6))
def P_heal_open(s):
    stance_horse(s, low=0.06, width=0.32); lean(s, -6); head_level(s, -6)
    arm(s, L, (0.9, -0.35, 0.3), (0.85, 0.2, 0.45)); arm(s, R, (-0.9, -0.35, 0.3), (-0.85, 0.2, 0.45))

# Stone Armour (Earth utility): the arms cross before the chest, then a stomp drives them down and out,
# fists clenched, and the stone closes over the body.
def P_armour_cross(s):
    stance_horse(s, low=0.1, width=0.34); lean(s, -2)
    arm(s, L, (0.3, -0.5, 0.75), (-0.85, 0.35, 0.3)); arm(s, R, (-0.3, -0.45, 0.75), (0.85, 0.4, 0.3))
def P_armour_flex(s):
    stance_horse(s, low=0.28, width=0.44); lean(s, 4)
    arm(s, L, (0.75, -0.65, 0.1), (0.35, -0.9, 0.2)); arm(s, R, (-0.75, -0.65, 0.1), (-0.35, -0.9, 0.2))


# ---------------- element bends with their own body (were sharing the punch / kicks) ----------------
# Water jet: the hands stacked at the right hip, then driven forward together, one over the other, the stream
# leaving the palms; the back foot slides in behind.
def P_jet_load(s):
    stance_front(s, L, low=0.18, turn=-30, length=0.55); twist(s, -26); lean(s, 2)
    arm(s, R, (-0.35, -0.85, -0.25), (0.15, 0.05, 1)); arm(s, L, (-0.1, -0.85, 0.35), (-0.75, 0.1, 0.6))
def P_jet_push(s):
    stance_front(s, L, low=0.22, turn=4, length=0.7); twist(s, 4); lean(s, 11)
    arm(s, R, (-0.12, -0.08, 1), (-0.05, -0.02, 1)); arm(s, L, (0.1, -0.12, 1), (0.03, 0.02, 1))

# Tidal wave: a step back into a deep crouch, both arms swept low and wide behind, then the whole body
# rising through a huge two-armed arc forward and up, the wave climbing with the arms.
def P_tide_low(s):
    stance_horse(s, low=0.34, width=0.46); lean(s, 22)
    arm(s, L, (0.55, -0.75, -0.35), (0.4, -0.6, -0.6)); arm(s, R, (-0.55, -0.75, -0.35), (-0.4, -0.6, -0.6))
def P_tide_mid(s):
    stance_front(s, L, low=0.26, length=0.68); lean(s, 10)
    arm(s, L, (0.45, -0.45, 0.8), (0.25, -0.1, 1)); arm(s, R, (-0.45, -0.45, 0.8), (-0.25, -0.1, 1))
def P_tide_high(s):
    stance_front(s, L, low=0.1, length=0.62); lean(s, -10); head_level(s, -8)
    arm(s, L, (0.5, 0.75, 0.45), (0.35, 0.85, 0.3)); arm(s, R, (-0.5, 0.75, 0.45), (-0.35, 0.85, 0.3))

# Ice spear (in the air): the right arm drawn back over the shoulder like a javelin, the left reaching at the
# target, then the throw whips over the top, the legs folding under.
def P_spear_back(s):
    s.rot('pelvis', (1, 0, 0), -6); twist(s, -24); lean(s, -10)
    leg(s, R, (-0.1, -0.7, -0.6), (-0.05, -1, -0.35)); leg(s, L, (0.1, -0.3, 0.9), (0.05, -1, 0.0))
    arm(s, R, (-0.45, 0.4, -0.8), (-0.1, 0.9, -0.1)); arm(s, L, (0.2, 0.1, 1), (0.05, 0.15, 1))
def P_spear_throw(s):
    s.rot('pelvis', (1, 0, 0), 10); twist(s, 18); lean(s, 14)
    leg(s, R, (-0.1, -0.35, 0.9), (-0.05, -1, -0.2)); leg(s, L, (0.1, -0.85, -0.4), (0.05, -1, -0.5))
    arm(s, R, (-0.15, 0.15, 1), (-0.05, -0.3, 1)); arm(s, L, (0.45, -0.7, 0.2), (0.25, -0.2, 0.9))

# Escape gust: the body leans away while both palms shove down and forward at the ground, a hop off the toes
# (the gust throws the bender back and up).
def P_gust_load(s):
    stance_horse(s, low=0.22, width=0.32); lean(s, 10)
    arm(s, L, (0.4, -0.6, 0.2), (-0.2, 0.3, 0.9)); arm(s, R, (-0.4, -0.6, 0.2), (0.2, 0.3, 0.9))
def P_gust_shove(s):
    stance_horse(s, low=-0.02, width=0.26); lean(s, -16); head_level(s, 10)
    palm(s, L, -0.05, -0.55); palm(s, R, -0.05, -0.55)


CLIPS = {
    # name: (loop, [(t, pose), ...])
    'Kata_Kamae_Loop': (True, [(0, lambda s: P_kamae(s, 0)), (0.42, lambda s: P_kamae(s, 0.03)), (0.84, lambda s: P_kamae(s, 0))]),
    'Kata_Horse_Loop': (True, [(0, P_horse), (1.0, P_horse_b), (2.0, P_horse)]),
    'Kata_Punch': (False, [(0, P_horse), (0.1, P_punch_load), (0.18, P_punch_hit), (0.34, P_punch_hold), (0.6, P_kamae)]),
    'Kata_Palm': (False, [(0, P_horse), (0.12, P_palm_load), (0.22, P_palm_hit), (0.38, P_palm_hit), (0.62, P_kamae)]),
    'Kata_FrontKick': (False, [(0, P_horse), (0.12, P_kick_chamber), (0.22, P_kick_out), (0.36, P_kick_out), (0.48, P_kick_chamber), (0.68, P_kamae)]),
    'Kata_SpinKick': (False, [(0, lambda s: P_spin(s, 0, 0)), (0.12, lambda s: P_spin(s, 90, 0.5)), (0.24, lambda s: P_spin(s, 180, 1)),
                             (0.36, lambda s: P_spin(s, 270, 1)), (0.48, lambda s: P_spin(s, 340, 0.4)), (0.62, P_kamae)]),
    'Kata_FlyKick': (False, [(0, P_flykick_load), (0.12, P_flykick), (0.5, P_flykick)]),
    'Kata_StompPunch': (False, [(0, P_horse), (0.16, P_stomp_lift), (0.28, P_stomp_down), (0.36, P_stomp_down), (0.42, P_punch_load), (0.5, P_punch_hit), (0.62, P_punch_hold), (0.85, P_kamae)]),
    'Kata_Charge_Air_Loop': (True, [(0, P_charge_air), (0.6, lambda s: P_charge_air(s, 1)), (1.2, P_charge_air)]),
    'Kata_Fly_Jet_Loop': (True, [(0, P_jet), (0.25, P_jet_b), (0.5, P_jet)]),
    'Kata_Fly_Glide_Loop': (True, [(0, P_glide), (1.1, P_glide_b), (2.2, P_glide)]),
    'Kata_Fly_Spout_Loop': (True, [(0, P_spout), (1.0, P_spout_b), (2.0, P_spout)]),
    'Kata_Fly_Surf_Loop': (True, [(0, P_surf), (0.8, P_surf_b), (1.6, P_surf)]),
    # element techniques: they start from the fighting stance the captain stands in, so the blend into them
    # is smooth (a clip starting in the wide horse stance swung a leg out while blending from Kamae)
    'Kata_AxeKick': (False, [(0, P_kamae), (0.12, P_axe_chamber), (0.24, P_axe_up), (0.34, P_axe_down), (0.5, P_axe_down), (0.74, P_kamae)]),
    'Kata_Barrage': (False, [(0, P_punch_load), (0.1, lambda s: P_jab(s, R)), (0.2, lambda s: P_jab(s, L)), (0.3, lambda s: P_jab(s, R)),
                             (0.4, lambda s: P_jab(s, L)), (0.5, lambda s: P_jab(s, R)), (0.64, lambda s: P_jab(s, R, 0.8)), (0.88, P_kamae)]),
    'Kata_Sweep': (False, [(0, P_kamae), (0.14, P_sweep_load), (0.24, P_sweep_mid), (0.34, P_sweep_end), (0.48, P_sweep_end), (0.72, P_kamae)]),
    'Kata_Rise': (False, [(0, P_kamae), (0.22, P_rise_low), (0.32, P_rise_low), (0.44, P_rise_up), (0.66, P_rise_up), (0.92, P_kamae)]),
    'Kata_LiftThrow': (False, [(0, P_kamae), (0.16, P_lift_grip), (0.4, P_lift_chest), (0.52, P_lift_back), (0.62, P_lift_heave), (0.78, P_lift_heave), (1.02, P_kamae)]),
    'Kata_GroundWave': (False, [(0, P_kamae), (0.14, P_wave_lift), (0.3, P_wave_down), (0.42, P_wave_down), (0.54, P_wave_push), (0.8, P_kamae)]),
    'Kata_Chop': (False, [(0, P_kamae), (0.12, P_chop_load), (0.2, P_chop_hit), (0.3, P_chop_end), (0.42, P_chop_end), (0.64, P_kamae)]),
    'Kata_Cannon': (False, [(0, P_kamae), (0.16, P_cannon_cup), (0.3, P_cannon_draw), (0.4, P_cannon_hit), (0.56, P_cannon_hit), (0.82, P_kamae)]),
    # skill moves (the kit, 8.9): the move goes off at the marked key (`KATA_HIT` in move-anim.ts)
    'Kata_FireWall': (False, [(0, P_kamae), (0.08, P_fwall_load), (0.16, P_fwall_hit), (0.3, P_fwall_end), (0.42, P_fwall_end), (0.68, P_kamae)]),
    'Kata_WaterWall': (False, [(0, P_kamae), (0.1, P_wwall_low), (0.2, P_wwall_mid), (0.32, P_wwall_up), (0.46, P_wwall_up), (0.74, P_kamae)]),
    'Kata_EarthWall': (False, [(0, P_kamae), (0.1, P_stomp_lift), (0.2, P_stomp_down), (0.36, P_ewall_raise), (0.5, P_ewall_raise), (0.78, P_kamae)]),
    'Kata_AirWall': (False, [(0, P_kamae), (0.06, lambda s: P_whirl(s, 0, 0.3)), (0.13, lambda s: P_whirl(s, 120, 1)), (0.2, lambda s: P_whirl(s, 240, 1)),
                             (0.28, lambda s: P_whirl(s, 360, 0.8)), (0.36, lambda s: P_whirl(s, 360, 0.3)), (0.6, P_kamae)]),
    'Kata_Lightning': (False, [(0, P_kamae), (0.16, P_light_aim), (0.34, P_light_aim), (0.42, P_light_hit), (0.6, P_light_hit), (0.86, P_kamae)]),
    'Kata_IcePrison': (False, [(0, P_kamae), (0.1, P_trap_open), (0.18, P_trap_shut), (0.4, P_trap_shut), (0.66, P_kamae)]),
    'Kata_PillarRise': (False, [(0, P_kamae), (0.1, P_pillar_low), (0.2, P_pillar_up), (0.36, P_pillar_up), (0.62, P_kamae)]),
    'Kata_Updraft': (False, [(0, P_kamae), (0.1, P_draft_low), (0.2, P_draft_up), (0.38, P_draft_up), (0.64, P_kamae)]),
    'Kata_Heal': (False, [(0, P_kamae), (0.12, P_heal_gather), (0.24, P_heal_heart), (0.42, P_heal_open), (0.6, P_heal_open), (0.86, P_kamae)]),
    'Kata_Armour': (False, [(0, P_kamae), (0.1, P_armour_cross), (0.2, P_armour_flex), (0.4, P_armour_flex), (0.7, P_kamae)]),
    # element bends with their own body
    'Kata_WaterJet': (False, [(0, P_kamae), (0.1, P_jet_load), (0.18, P_jet_push), (0.36, P_jet_push), (0.62, P_kamae)]),
    'Kata_Tide': (False, [(0, P_kamae), (0.14, P_tide_low), (0.26, P_tide_mid), (0.38, P_tide_high), (0.52, P_tide_high), (0.84, P_kamae)]),
    'Kata_AirThrow': (False, [(0, P_flykick_load), (0.1, P_spear_back), (0.18, P_spear_throw), (0.4, P_spear_throw)]),
    'Kata_Gust': (False, [(0, P_kamae), (0.08, P_gust_load), (0.16, P_gust_shove), (0.32, P_gust_shove), (0.58, P_kamae)]),
}


def ease(u): return u * u * u * (u * (u * 6 - 15) + 10)


# Overlapping action: the hips and legs lead, the chest follows, the arms and head trail a moment
# behind, so a strike starts from the ground up and the hands whip through instead of everything
# moving at once like a puppet. Seconds of lag per bone (by name).
def lag(name):
    if not name: return 0.0
    for key, d in (('thumb', 0.06), ('index', 0.06), ('middle', 0.06), ('ring', 0.06), ('pinky', 0.06),
                   ('hand', 0.055), ('lowerarm', 0.045), ('upperarm', 0.03), ('clavicle', 0.02),
                   ('Head', 0.045), ('neck', 0.03), ('spine_03', 0.015), ('spine_02', 0.008)):
        if key in name: return d
    return 0.0


def bake(sk, keys, loop=False):
    snaps = []
    for t, fn in keys:
        sk.reset(); fn(sk); snaps.append((t, sk.snapshot()))
    dur = keys[-1][0]; frames = int(round(dur * FPS)) + 1
    times = np.linspace(0, dur, frames)
    kt = [k[0] for k in snaps]
    lags = [lag(n.get('name', '')) for n in sk.nodes]
    def at(t, b):
        if loop: t = t % dur
        else: t = min(max(t, 0), dur)
        j = max(0, min(len(snaps) - 2, int(np.searchsorted(kt, t, side='right')) - 1))
        (t0, (R0, _)), (t1, (R1, _)) = snaps[j], snaps[j + 1]
        u = ease(min(1, max(0, (t - t0) / max(1e-6, t1 - t0))))
        return slerp(R0[b], R1[b], u)
    out = []
    for t in times:
        j = max(0, min(len(snaps) - 2, int(np.searchsorted(kt, t, side='right')) - 1))
        (t0, (R0, T0)), (t1, (R1, T1)) = snaps[j], snaps[j + 1]
        u = ease(min(1, max(0, (t - t0) / max(1e-6, t1 - t0))))
        rots = [at(t - lags[b], b) if lags[b] else slerp(R0[b], R1[b], u) for b in range(len(R0))]
        out.append((rots, [a + (b - a) * u for a, b in zip(T0, T1)]))
    return times, out


def bones_of(g):
    # Every node any existing clip animates (the skeleton).
    s = set()
    for a in g.json['animations']:
        for ch in a['channels']: s.add(ch['target']['node'])
    return sorted(s)


def write(g, sk, path):
    j = g.json; binb = bytearray(g.bin)
    while len(binb) % 4: binb.append(0)
    j['animations'] = [a for a in j['animations'] if not a['name'].startswith('Kata_')]
    bones = bones_of(g); pel = sk.i('pelvis')
    def add(arr, typ, mn=False):
        arr = np.ascontiguousarray(arr, dtype=np.float32); off = len(binb); binb.extend(arr.tobytes())
        while len(binb) % 4: binb.append(0)
        j['bufferViews'].append({'buffer': 0, 'byteOffset': off, 'byteLength': arr.nbytes})
        acc = {'bufferView': len(j['bufferViews']) - 1, 'componentType': 5126, 'count': int(arr.shape[0]), 'type': typ}
        if mn: acc['min'] = [float(arr.min())]; acc['max'] = [float(arr.max())]
        j['accessors'].append(acc); return len(j['accessors']) - 1
    for name, (loop, keys) in CLIPS.items():
        times, fr = bake(sk, keys, loop)
        ti = add(times.reshape(-1, 1), 'SCALAR', True)
        samplers, channels = [], []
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
    print('wrote', path, 28 + len(js) + len(binb), 'bytes,', len(CLIPS), 'kata clips')


def render(sk, model_path, out, items):
    import matplotlib; matplotlib.use('Agg'); import matplotlib.pyplot as plt
    from matplotlib.collections import PolyCollection
    m = GLB(model_path); mn = m.json['nodes']; prim = m.json['meshes'][0]['primitives'][0]
    V = m.acc(prim['attributes']['POSITION']).astype(float); J = m.acc(prim['attributes']['JOINTS_0']).astype(int)
    Wt = m.acc(prim['attributes']['WEIGHTS_0']).astype(float); tri = m.acc(prim['indices']).reshape(-1, 3)
    skin = m.json['skins'][0]; joints = skin['joints']; IBM = m.acc(skin['inverseBindMatrices']).reshape(-1, 4, 4).transpose(0, 2, 1)
    names = [mn[j]['name'] for j in joints]
    def mats():
        Ms = []
        for k, nm in enumerate(names):
            i = sk.i(nm); M = np.eye(4); M[:3, :3] = quat_mat(sk.Q[i]) * sk.SW[i]; M[:3, 3] = sk.P[i]; Ms.append(M @ IBM[k])
        return np.stack(Ms)
    # Model space of the mesh = the skeleton's model space (both files share the Armature).
    cols = 6; rows = (len(items) * 2 + cols - 1) // cols
    fig, axes = plt.subplots(rows, cols, figsize=(cols * 1.9, rows * 2.2)); axes = np.atleast_2d(axes).ravel()
    for ax in axes: ax.axis('off')
    for n, (clip, t) in enumerate(items):
        loop, keys = CLIPS[clip]; times, fr = bake(sk, keys, loop)
        f = fr[int(np.argmin(abs(times - float(t))))]
        sk.R = [r.copy() for r in f[0]]; sk.T = [x.copy() for x in f[1]]; sk.update()
        M = mats(); Vh = np.c_[V, np.ones(len(V))]; P = np.zeros_like(V)
        for c in range(4): P += Wt[:, c:c + 1] * np.einsum('nij,nj->ni', M[J[:, c]], Vh)[:, :3]
        print(clip, t, 'lowest %.3f' % P[:, 1].min(), 'feet L %.3f R %.3f' % (sk.pos('foot_l')[1], sk.pos('foot_r')[1]))
        for k, mode in enumerate(('side', 'front')):
            ax = axes[2 * n + k]
            sx, sy, dep = (P[:, 2], P[:, 1], P[:, 0]) if mode == 'side' else (-P[:, 0], P[:, 1], P[:, 2])
            v = np.stack([sx, sy], 1)[tri]; a, b, c = P[tri[:, 0]], P[tri[:, 1]], P[tri[:, 2]]
            nn = np.cross(b - a, c - a); nn /= np.linalg.norm(nn, axis=1, keepdims=True) + 1e-12
            sh = 0.35 + 0.6 * np.abs(nn[:, 0] if mode == 'side' else nn[:, 2]); o = np.argsort(dep[tri].mean(1))
            ax.add_collection(PolyCollection(v[o], facecolors=np.stack([sh * .95, sh * .75, sh * .6, np.ones_like(sh)], 1)[o], edgecolors='none'))
            ax.axhline(0, color='#888', lw=.6); ax.set_xlim(-1.3, 1.3); ax.set_ylim(-.1, 2.4); ax.set_aspect('equal'); ax.axis('off')
            ax.set_title(f'{clip[5:]} {t} {mode}', fontsize=7)
    plt.tight_layout(); plt.savefig(out, dpi=int(__import__('os').environ.get('DPI', '70')))


if __name__ == '__main__':
    g = GLB(sys.argv[2]); sk = Skel(g)
    if sys.argv[3] == 'render':
        render(sk, sys.argv[4], sys.argv[5], [x.split(':') for x in sys.argv[6].split(',')])
    else:
        write(g, sk, sys.argv[3])
