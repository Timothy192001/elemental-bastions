// The tick of a besieged garrison on the stairs (src/features/siege-wall-stairs/siege.ts `step`) without the heap of small
// numbers it left behind. Most men on most ticks either stand in their place on the walk or run across the yard to the foot
// of their flight; those two are written out here, and every other case goes to the stairs' own `move`.
//
// Why: until the browser has compiled a function for speed (and again for a while each time it has to throw that away,
// which a siege's new turns of events make it do), every decimal read from an object or worked out is a fresh small object.
// A phone, or a busy machine, runs whole seconds of a siege like that. So here:
// - a sum that left a number as it was is not worked out again while what goes into it is the same (it would leave it so
//   again): a guard who has turned to face his foe, a man pressed against a tower by the gate;
// - a man's offset from the siege's own figure is not worked out again while neither of them has moved;
// - a squad's stretch of wall is found once for the squad, and only when its goal changes;
// - what is kept to compare with is kept as the very value that was read, and no loop makes an iterator.
//
// Every sum is the stairs' own (siege.ts `step`, `move`, `walk`, `stride`, `stand`, `turn`, `elbows`; rules.ts `onward`),
// term for term and in the same order, so every man stands, turns and runs exactly where he would have.
import { FACE } from '../../bases/integration/stage3/ground.ts'
import { LAYOUT } from '../../bases/layout/index.ts'
import { BACK, PACE, STAIR, STAIR_Z, TOP, WALK, stretchOf, type Spot } from '../siege-wall-stairs/rules.ts'
import { FLIGHT, ON_WALL, WallStairs, YARD } from '../siege-wall-stairs/siege.ts'

type Step = WallStairs['step']
type Band = Parameters<WallStairs['move']>[1]
type Man = Parameters<WallStairs['move']>[0]

/** `step`'s reach of the wall: who is wanted on it. */
const WANT_NEAR = FACE - 2
const WANT_FAR = FACE + 12
/** `move`'s test for a squad goal on the walk. */
const GOAL_NEAR = FACE - 1
const GOAL_FAR = FACE + 5
/** rules.ts `onward`'s gate passage, worked out once (the same sums, so the same numbers). */
const GATE_HALF = 3.4
const GATE_NEAR = BACK + 1.6
const GATE_FAR = FACE - 1.4
const MIDDLE = (GATE_NEAR + GATE_FAR) / 2
const NEAR_IN = GATE_NEAR + 0.1
const FAR_OUT = GATE_FAR - 0.1
const LINED = GATE_HALF + 0.05
const PASSAGE = LAYOUT.gateHalf
const RUN = PACE.run
const TURN = PACE.turn
const FALL = PACE.fall
const ELBOW = PACE.elbow

const wrap = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a))

/** What is known of one man between ticks. The numbers kept are left as the very values that were read (`undefined` at
 *  first), so that comparing with them makes nothing new; they are compared with `===` (and `Object.is` only for a zero,
 *  whose sign `===` does not see), which a compiled function does without making anything either. */
interface Still {
  /** since he last stood in his place only standing there has moved him */
  held: boolean
  /** his last stand left his pace as it was (with the time step of `paceEpoch`): so would the next */
  paceOk: boolean
  paceEpoch: number
  /** his last stand left his heading as it was (towards `aim`, with the time step of `yawEpoch`): so would the next */
  yawOk: boolean
  yawEpoch: number
  aim: number | undefined
  /** his last walk to the approach `walkTo` left him exactly where and as he was (time step of `walkEpoch`) */
  walkOk: boolean
  walkEpoch: number
  walkTo: number
  /** the tick in which nothing of where he is changed, and the one in which his offsets stayed what they were */
  idle: number
  stay: number
  /** what his offsets were last worked out from */
  sx: number | undefined
  sz: number | undefined
  lift: number | undefined
}

function unsettle(st: Still): void {
  st.held = false
  st.paceOk = false
  st.yawOk = false
  st.walkOk = false
}

/** One squad's goal on the walk, and the stretch it asks for. */
interface Aim {
  x: number | undefined
  stretch: number
}

/** The stairs' `step` with the common cases written out. Returns the function to put in its place. */
export function quickStep(): Step {
  // One approach for each side and file.
  const approaches: Spot[] = []
  for (let side = -1; side <= 1; side += 2) {
    for (let file = -1; file <= 1; file += 2) {
      approaches.push({ x: STAIR.before * side, z: STAIR_Z + STAIR.file * file })
    }
  }
  // Without a wall goal a guard in his place asks for the stretch his own x is on: what has been found to be on which.
  const targets = new Float64Array(WALK.stretches.length).fill(NaN)
  const still = new WeakMap<Man, Still>()
  const aims = new WeakMap<Band, Aim>()
  let lastDt = NaN
  let epoch = 0
  // The tick under way, and the squad under way, for the squads' callback (kept here, not handed on: a decimal handed
  // to a function is a new object too).
  let at: WallStairs | null = null
  let dt = 0
  let tick = 0
  let k10 = 0
  let kTurn = 0
  let onGoal = false
  let goalX = 0
  let goalStretch = -1

  /** `move` on the walk for a guard in his place: only `stand` changes anything. */
  const stand = (q: Man, st: Still): void => {
    // (a sum that left a number as it was leaves it so again: it is not worked out again until what goes in changes)
    // (everything kept is read and compared whether or not it is needed: a compiled function has to start again from
    // the beginning at a read or a comparison it has never seen made, and these are first needed once he has settled)
    const paceOk = st.paceOk
    const paceEpoch = st.paceEpoch
    const yawOk = st.yawOk
    const yawEpoch = st.yawEpoch
    const was = st.aim
    const s = q.s
    const aim = s.pace < 0.5 ? s.yaw : Math.PI
    const paceNow = paceEpoch === epoch
    const yawNow = yawEpoch === epoch
    const aimEqual = was === aim
    const aimZero = aim === 0
    const sameAim = aimEqual && (!aimZero || Object.is(was, aim))
    if (!paceOk || !paceNow) {
      const p = q.pace
      const np = p + (0 - p) * k10
      q.pace = np
      st.paceOk = Object.is(p, np)
      st.paceEpoch = epoch
    }
    if (!yawOk || !yawNow || !sameAim) {
      const y = q.yaw
      const ny = wrap(y + wrap(aim - y) * kTurn)
      q.yaw = ny
      st.yawOk = Object.is(y, ny)
      st.yawEpoch = epoch
      st.aim = aim
    }
    st.walkOk = false
    st.held = true
    st.idle = tick
  }

  /** `walk` across the yard to the foot of his flight, when no stride of it can reach the flight (else `move` sees to
   *  the queue and the first step). False when it is not that. */
  const walk = (w: WallStairs, q: Man, st: Still, ti: number): boolean => {
    const to = approaches[ti]
    // Leave the 2.4 m queue check and any stride that could reach the flight to move, whatever the time step.
    const ax = Math.abs(q.x - to.x)
    if (!(ax >= 2.4 && ax > RUN * dt)) return false
    const x0 = q.x
    const z0 = q.z
    const y0 = q.y
    const pace0 = q.pace
    const yaw0 = q.yaw
    // `walk`: the way on the ground (rules.ts `onward`) ...
    const inside = to.z > MIDDLE
    let wx: number
    let wz: number
    if (q.z < GATE_NEAR && q.z > GATE_FAR && Math.abs(q.x) < PASSAGE) {
      if (Math.abs(to.x) < GATE_HALF && to.z < GATE_NEAR && to.z > GATE_FAR) {
        wx = to.x
        wz = to.z
      } else {
        wx = Math.min(GATE_HALF, Math.max(-GATE_HALF, q.x))
        wz = inside ? NEAR_IN : FAR_OUT
      }
    } else if (q.z > MIDDLE === inside) {
      wx = to.x
      wz = to.z
    } else {
      const mouth = q.z > MIDDLE ? GATE_NEAR : GATE_FAR
      const lined = Math.abs(q.x) <= LINED && Math.abs(q.z - mouth) < 0.4
      wx = Math.min(GATE_HALF, Math.max(-GATE_HALF, q.x))
      wz = lined ? MIDDLE : mouth
    }
    const last = wx === to.x && wz === to.z
    // ... one stride along it ...
    const dx = wx - q.x
    const dz = wz - q.z
    const d = Math.sqrt(dx * dx + dz * dz)
    const go = RUN * dt
    let done = false
    if (d <= go) {
      q.x = wx
      q.z = wz
      done = true
    } else {
      q.x += (dx / d) * go
      q.z += (dz / d) * go
      q.pace += (RUN - q.pace) * k10
      q.yaw = wrap(q.yaw + wrap(Math.atan2(dx, dz) - q.yaw) * kTurn)
    }
    q.y = Math.max(0, q.y - FALL * dt)
    if (done && last) {
      st.walkOk = false
      q.at = FLIGHT
      q.up = 0
      return true
    }
    // ... and out of the towers by the gate.
    const towers = w['towers']
    for (let i = 0; i < towers.length; i++) {
      const t = towers[i]
      const l = q.x - t.minX + 0.45
      const r = t.maxX + 0.45 - q.x
      const n = q.z - t.minZ + 0.45
      const f = t.maxZ + 0.45 - q.z
      if (l <= 0 || r <= 0 || n <= 0 || f <= 0) continue
      const k = Math.min(l, r, n, f)
      // (there is room to pass behind it, along the wall)
      if (k === l) q.x -= l
      else if (k === r) q.x += r
      else if (k === n) q.z -= n
      else q.z += f
    }
    // (pressed against a tower he can stride no further: nothing changed, nor will it)
    const sx = Object.is(x0, q.x)
    const sz = Object.is(z0, q.z)
    const sy = Object.is(y0, q.y)
    const sp = Object.is(pace0, q.pace)
    const sw = Object.is(yaw0, q.yaw)
    const fixed = sx && sz && sy && sp && sw
    st.walkOk = fixed
    st.walkEpoch = epoch
    st.walkTo = ti
    st.idle = fixed ? tick : st.idle
    return true
  }

  /** One man's tick: `move`, with the two common cases written out. */
  const man = (w: WallStairs, q: Man, st: Still, band: Band, want: boolean): void => {
    if (want && q.place >= 0 && w.match.walls.openings.length === 0) {
      // Only a guard who has snapped to his place can stand on his own x when the squad has no wall goal. (One who has
      // only stood there since has not moved.)
      const posted = q.there && q.at === ON_WALL && (st.held || q.y === TOP)
      let seated = false
      if (onGoal) seated = Number.isFinite(goalX) && q.asked === goalStretch
      else if (posted) {
        const x = q.x
        seated = targets[q.asked] === x || (Number.isFinite(x) && q.asked === stretchOf(x))
        if (seated) targets[q.asked] = x
      }
      if (seated) {
        if (posted) return stand(q, st)
        st.held = st.paceOk = st.yawOk = false
        if (q.at === YARD && q.bound === q.place) {
          const ti = (q.side > 0 ? 2 : 0) + (q.file > 0 ? 1 : 0)
          const walkOk = st.walkOk
          const walkEpoch = st.walkEpoch
          const walkTo = st.walkTo
          const walkNow = walkEpoch === epoch
          const walkSame = walkTo === ti
          // (the same walk from the same spot: it leaves him where he is again)
          const again = walkOk && walkNow && walkSame
          st.idle = again ? tick : st.idle
          if (again) return
          if (walk(w, q, st, ti)) return
        }
      }
    }
    unsettle(st)
    w['move'](q, band, want, dt)
  }

  /** One squad's men (`step`'s inner loop). */
  const squad = (b: Band): void => {
    const w = at!
    if (b.q.side !== 'defend') return
    // The squad's goal on the walk, and its stretch, found again only when it changes.
    const goal = b.goal
    const gz = goal ? goal.z : NaN
    onGoal = !!goal && gz > GOAL_NEAR && gz < GOAL_FAR
    goalX = onGoal ? goal!.x : NaN
    let a = aims.get(b)
    if (a === undefined) {
      a = { x: undefined, stretch: -1 }
      aims.set(b, a)
    }
    if (Number.isFinite(goalX) && !(a.x === goalX && (goalX !== 0 || Object.is(a.x, goalX)))) {
      a.x = goalX
      a.stretch = stretchOf(goalX)
    }
    goalStretch = a.stretch
    const { men } = w
    const members = b.q.members
    const bodies = b.bodies
    const onWall = b.onWall
    for (let i = 0; i < members.length; i++) {
      const s = members[i]
      let want = false
      let z = NaN
      if (onWall) {
        z = s.z
        want = z > WANT_NEAR && z < WANT_FAR
      }
      const body = bodies.get(s.id)
      let q = men.get(s.id)
      if (!q) {
        if (!want) continue
        q = w['enlist'](s, body?.lift ?? 0)
      }
      const lift = body?.lift ?? 0
      q.lift = lift
      q.seen = tick
      let st = still.get(q)
      if (st === undefined) {
        st = {
          held: false, paceOk: false, paceEpoch: -1, yawOk: false, yawEpoch: -1, aim: undefined,
          walkOk: false, walkEpoch: -1, walkTo: -1, idle: -1, stay: -1, sx: undefined, sz: undefined, lift: undefined,
        }
        still.set(q, st)
      }
      man(w, q, st, b, want)
      if (st.idle === tick) {
        // (nothing of his moved: if the siege's own figure did not either, his offsets from it stay what they were)
        const sx = s.x
        const ex = st.sx === sx
        const ez = st.sz === z
        const el = st.lift === lift
        const nx = sx !== 0
        const nz = z !== 0
        const nl = lift !== 0
        const ox = ex && (nx || Object.is(st.sx, sx))
        const oz = ez && (nz || Object.is(st.sz, z))
        const ol = el && (nl || Object.is(st.lift, lift))
        st.stay = ox && oz && ol ? tick : st.stay
      } else if (!want && !q.lift && q.at === YARD && q.x === s.x && q.z === s.z) w['forget'](q)
    }
  }

  return function step(this: WallStairs, delta: number): void {
    const m = this.match
    // (inside the walls everybody is drawn anew, on the ground)
    if (m.inner) {
      if (this.men.size) this['clear']()
      return
    }
    if (!Object.is(lastDt, delta)) {
      lastDt = delta
      epoch++
    }
    tick = ++this['tick']
    at = this
    dt = delta
    k10 = Math.min(1, 10 * delta)
    kTurn = Math.min(1, TURN * delta)
    m.bands.forEach(squad)
    at = null
    const list = this['list']
    // `elbows`: those who wait below or run to the stairs do not stand in each other. Whoever is moved here is moved
    // after his own tick, so what was found of it no longer holds.
    for (let i = 0; i < list.length; i++) {
      const a = list[i]
      if (a.at !== YARD || a.dead) continue
      for (let j = i + 1; j < list.length; j++) {
        const b = list[j]
        if (b.at !== YARD || b.dead) continue
        const dx = b.x - a.x
        const dz = b.z - a.z
        const d = Math.sqrt(dx * dx + dz * dz)
        if (d >= ELBOW || d < 1e-6) continue
        const k = ((ELBOW - d) / d) * 0.25
        a.x -= dx * k
        a.z -= dz * k
        b.x += dx * k
        b.z += dz * k
        const sa = still.get(a)
        const sb = still.get(b)
        if (sa) {
          sa.walkOk = false
          sa.idle = sa.stay = -1
        }
        if (sb) {
          sb.walkOk = false
          sb.idle = sb.stay = -1
        }
      }
    }
    for (let i = list.length - 1; i >= 0; i--) {
      const q = list[i]
      if (q.seen !== tick) {
        // fallen: he lies where he fell, and somebody else may have his place
        this['leave'](q)
        q.dead += delta
        if (q.dead > 8) this['forget'](q)
        continue
      }
      const st = still.get(q)!
      if (st.stay === tick) continue
      const s = q.s
      const sx = s.x
      const sz = s.z
      const lift = q.lift
      q.dx = q.x - sx
      q.dz = q.z - sz
      q.dy = q.y - lift
      st.sx = sx
      st.sz = sz
      st.lift = lift
    }
    const thrown = m.events.length
    if (list.length && thrown) this['aim']()
  }
}
