// Pure idle-stance rules (MASTER_PLAN 2.3): when the captain stands still it breathes, shifts its
// weight from foot to foot every few seconds, lets its guard hands (and sword tip) drift a little and
// now and then glances around. After IDLE.calmAfter seconds with no fighting and no enemy within
// IDLE.foeNear metres it relaxes into a lower guard, and snaps back into the stance fast when an enemy
// comes close or it fights. No Three.js here: captain.ts turns these numbers into bone turns.

export const IDLE = {
  calmAfter: 8, // seconds without fighting before the guard relaxes
  foeNear: 15, // metres: an enemy this close keeps (or puts) the captain in its stance
  relaxIn: 1.2, // time constant (s) of easing into the relaxed guard
  relaxOut: 0.08, // ... and of snapping back into the stance (95% in about 0.25 s)
  breathGuard: 3.2, // seconds per breath in the stance
  breathCalm: 4.6, // ... and relaxed
  shiftEvery: [3, 6] as const, // seconds between weight shifts
  shiftTime: 0.9, // seconds a shift takes
  shiftDist: 0.035, // metres the hips move over the loaded foot
  glanceEvery: [5, 11] as const, // seconds between glances
  glanceHold: [0.8, 1.5] as const, // seconds a glance is held
  glanceYaw: [0.35, 0.7] as const, // radians, either way
  glancePitch: 0.08, // radians, up or down
  glanceEase: 0.28, // seconds to turn the head there (and back)
  drift: 0.035, // radians of slow hand / sword-tip wander
}

export interface IdleInput {
  standing: boolean // standing still on the ground, no full-body action
  busy: boolean // attacking, blocking, hurt, charging or casting
  foeDist: number // metres to the nearest enemy (Infinity = none)
  rate?: number // breaths run this many times faster (winded: life-motion.ts breathRate)
}

export interface IdleState {
  calm: number // seconds without fighting and with no enemy near
  relax: number // 0 = fighting stance, 1 = relaxed guard
  t: number // running clock for the drift
  breathPhase: number // 0..1 through one breath
  breath: number // 0 = breathed out, 1 = breathed in
  side: number // which foot holds the weight: +1 = the body's left, -1 = right
  shiftWait: number // seconds until the next weight shift
  shiftU: number // 0..1 through the current shift (1 = done)
  shift: number // metres the hips sit toward the body's left (+) or right (-)
  shiftFrom: number
  standing: boolean
  glanceWait: number
  glanceT: number // seconds into the current glance (-1 = none)
  glanceDur: number
  glanceFade: number
  glanceToYaw: number
  glanceToPitch: number
  glanceYaw: number // radians, + = to the body's left
  glancePitch: number // radians, + = up
  tipYaw: number // hand / sword-tip drift (radians)
  tipPitch: number
}

const between = (r: readonly [number, number], u: number) => r[0] + (r[1] - r[0]) * u
const smooth = (x: number) => {
  const t = Math.max(0, Math.min(1, x))
  return t * t * (3 - 2 * t)
}

export function makeIdle(rand: () => number = Math.random): IdleState {
  return {
    calm: 0,
    relax: 0,
    t: rand() * 20,
    breathPhase: rand(),
    breath: 0,
    side: rand() < 0.5 ? 1 : -1,
    shiftWait: between(IDLE.shiftEvery, rand()),
    shiftU: 1,
    shift: 0,
    shiftFrom: 0,
    standing: false,
    glanceWait: between(IDLE.glanceEvery, rand()),
    glanceT: -1,
    glanceDur: 1,
    glanceFade: 1,
    glanceToYaw: 0,
    glanceToPitch: 0,
    glanceYaw: 0,
    glancePitch: 0,
    tipYaw: 0,
    tipPitch: 0,
  }
}

export function stepIdle(st: IdleState, dt: number, inp: IdleInput, rand: () => number = Math.random): void {
  if (dt <= 0) return
  st.t += dt

  // guard: relax after a calm spell, snap back when an enemy is near or the captain fights
  if (inp.busy || inp.foeDist <= IDLE.foeNear) st.calm = 0
  else st.calm += dt
  const want = st.calm >= IDLE.calmAfter ? 1 : 0
  const tc = want > st.relax ? IDLE.relaxIn : IDLE.relaxOut
  st.relax += (want - st.relax) * (1 - Math.exp(-dt / tc))

  // breathing: a slower breath when relaxed; in quickly, out a little longer
  const period = (IDLE.breathGuard + (IDLE.breathCalm - IDLE.breathGuard) * st.relax) / Math.max(0.5, inp.rate ?? 1)
  st.breathPhase = (st.breathPhase + dt / period) % 1
  const p = st.breathPhase
  st.breath = p < 0.42 ? smooth(p / 0.42) : 1 - smooth((p - 0.42) / 0.58)

  // weight shift from foot to foot (only while standing; the hips come back to the middle otherwise)
  if (inp.standing && !st.standing) {
    // just stopped: ease from wherever the hips are
    st.shiftFrom = st.shift
    st.shiftU = 0
  }
  st.standing = inp.standing
  if (inp.standing) {
    st.shiftWait -= dt
    if (st.shiftWait <= 0 && st.shiftU >= 1) {
      st.side = -st.side
      st.shiftFrom = st.shift
      st.shiftU = 0
      st.shiftWait = between(IDLE.shiftEvery, rand())
    }
    st.shiftU = Math.min(1, st.shiftU + dt / IDLE.shiftTime)
    const target = st.side * IDLE.shiftDist * (1 - 0.3 * st.relax)
    st.shift = st.shiftFrom + (target - st.shiftFrom) * smooth(st.shiftU)
  } else st.shift *= Math.exp(-6 * dt)

  // glances: only while standing with no enemy near; a glance is cut short when that changes
  const free = inp.standing && !inp.busy && inp.foeDist > IDLE.foeNear
  if (st.glanceT < 0) {
    if (free) st.glanceWait -= dt
    if (st.glanceWait <= 0 && free) {
      st.glanceT = 0
      st.glanceDur = between(IDLE.glanceHold, rand()) + 2 * IDLE.glanceEase
      st.glanceToYaw = (rand() < 0.5 ? -1 : 1) * between(IDLE.glanceYaw, rand())
      st.glanceToPitch = (rand() * 2 - 1) * IDLE.glancePitch
      st.glanceWait = between(IDLE.glanceEvery, rand())
    }
  }
  let g = 0
  if (st.glanceT >= 0) {
    st.glanceT += dt
    const e = IDLE.glanceEase
    g = smooth(st.glanceT / e) * (1 - smooth((st.glanceT - (st.glanceDur - e)) / e))
    if (st.glanceT >= st.glanceDur || (!free && st.glanceFade <= 0)) st.glanceT = -1
  }
  // cut short (an enemy came near, the captain moved): the head comes back in 0.25 s
  st.glanceFade = Math.max(0, Math.min(1, st.glanceFade + (free ? 4 : -4) * dt))
  g *= smooth(st.glanceFade)
  st.glanceYaw = st.glanceToYaw * g
  st.glancePitch = st.glanceToPitch * g

  // slow wander of the guard hands (and the sword tip): two sines that never quite repeat
  const t = st.t
  const a = IDLE.drift * (1 - 0.4 * st.relax)
  st.tipYaw = (a * (Math.sin(t * 0.83) + 0.6 * Math.sin(t * 2.07 + 1.3))) / 1.6
  st.tipPitch = (a * (Math.sin(t * 0.61 + 2.1) + 0.6 * Math.sin(t * 1.73 + 0.4))) / 1.6
}

/** Where the eyes look ahead of the head during a glance (radians): they arrive first. */
export function glanceLead(st: IdleState): number {
  if (st.glanceT < 0) return 0
  const back = st.glanceT > st.glanceDur - IDLE.glanceEase || st.glanceFade < 0.9
  return Math.max(-0.4, Math.min(0.4, ((back ? 0 : st.glanceToYaw) - st.glanceYaw) * 0.9))
}
