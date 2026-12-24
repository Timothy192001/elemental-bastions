// Where everything in the target yard stands (pure: no DOM, no three.js). Plain numbers in the yard's own space: x across,
// y up, z towards the entrance; whoever shoots or strikes faces -z. The same faction, seed and size give the same yard.
import { FACTION_IDS, clamp, makeRng, type FactionId } from '../../core/index.ts'

/**
 * `dummy` a stuffed figure on a sprung post, `armoured` the same in plates, `quintain` a turning beam with a shield and a
 * counterweight, `core` a standing piece of the faction's element, `butt` a straw target in a lane, `runner` one on rails.
 */
export type TargetKind = 'dummy' | 'armoured' | 'quintain' | 'core' | 'butt' | 'runner'

export interface TargetSpot {
  id: string
  kind: TargetKind
  x: number
  z: number
  /** Which way it looks (0: +z). */
  yaw: number
  /** Stands this much taller or smaller than the drawn one. */
  scale: number
  /** The lane it belongs to; -1 for the sparring floor. */
  lane: number
  /** How far a runner goes to either side of its spot (m), and where in its round it starts. */
  travel: number
  phase: number
}

export interface Lane {
  x: number
  width: number
  /** The shooting line, and how far the target is from it. */
  lineZ: number
  distance: number
  target: string
}

/** Something that stands in the yard and does not move. `size` is width, height, depth. */
export interface Prop {
  kind: 'bow-rack' | 'staff-rack' | 'quiver' | 'bale' | 'bucket' | 'lantern' | 'tally' | 'banner'
  x: number
  z: number
  yaw: number
  size: readonly [number, number, number]
}

export interface Box {
  x: number
  z: number
  /** Half sizes, before turning by `yaw`. */
  hx: number
  hz: number
  yaw: number
  height: number
}

export interface YardPlan {
  faction: FactionId
  seed: number
  width: number
  depth: number
  /** The side of the yard the lanes are on. */
  side: 1 | -1
  lanes: Lane[]
  targets: TargetSpot[]
  props: Prop[]
  /** The log wall behind the lanes. */
  backstop: { x0: number; x1: number; z: number; height: number }
  /** The way in, a gap in the front fence. */
  gate: { x0: number; x1: number }
  solids: Box[]
}

export const PLAN = {
  /** Metres the yard can be across or deep; what a caller asks for is held to this. */
  minSize: 14,
  maxSize: 26,
  size: 18,
  laneWidth: 2.3,
  /** Yards at least this wide have the third lane. */
  thirdLane: 16.5,
  /** The fence stands this far inside the edge. */
  edge: 0.45,
  /** The shooting line, from the front edge. */
  line: 3.1,
  /** The backstop, from the back edge, and the last target from the backstop. */
  stop: 0.9,
  beforeStop: 1.3,
  gate: 3.2,
} as const

/** Radius and height each kind can be hit in, at scale 1 (m). */
export const BODY: Readonly<Record<TargetKind, { radius: number; height: number }>> = {
  dummy: { radius: 0.42, height: 1.8 },
  armoured: { radius: 0.45, height: 1.86 },
  quintain: { radius: 0.95, height: 1.75 },
  core: { radius: 0.5, height: 1.75 },
  butt: { radius: 0.62, height: 1.8 },
  runner: { radius: 0.44, height: 1.85 },
}
/** Middle of a round target's face over the ground, and the size of the shield on a quintain (m). */
export const FACE_Y = { butt: 1.16, runner: 1.36 } as const

export const isRound = (k: TargetKind): k is 'butt' | 'runner' => k === 'butt' || k === 'runner'

export function planYard(faction: FactionId, seed: number, width: number = PLAN.size, depth: number = PLAN.size): YardPlan {
  const rnd = makeRng(Math.imul(seed | 0, 7919) + 101 * (FACTION_IDS.indexOf(faction) + 1))
  const between = (a: number, b: number): number => a + (b - a) * rnd()
  const W = clamp(Number.isFinite(width) ? width : PLAN.size, PLAN.minSize, PLAN.maxSize)
  const Dp = clamp(Number.isFinite(depth) ? depth : PLAN.size, PLAN.minSize, PLAN.maxSize)
  const side: 1 | -1 = rnd() < 0.5 ? -1 : 1
  const targets: TargetSpot[] = []
  const solids: Box[] = []
  const props: Prop[] = []

  // ---- the lanes ----
  const n = W >= PLAN.thirdLane ? 3 : 2
  const outer = W / 2 - PLAN.edge - 0.25
  const lineZ = Dp / 2 - PLAN.line
  const stopZ = -Dp / 2 + PLAN.stop
  const far = lineZ - (stopZ + PLAN.beforeStop)
  // (near, middle and far in an order of the seed's choosing; one lane has the runner, always at the back)
  const reach = (n === 3 ? [0.62, 0.8, 1] : [0.72, 1]).map((r) => r * between(0.97, 1))
  for (let i = reach.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1))
    ;[reach[i], reach[j]] = [reach[j], reach[i]]
  }
  const runner = reach.indexOf(Math.max(...reach))
  const lanes: Lane[] = reach.map((r, i) => {
    const x = side * (outer - PLAN.laneWidth * (i + 0.5))
    const distance = far * r
    const kind: TargetKind = i === runner ? 'runner' : 'butt'
    const id = `${kind}-${i + 1}`
    const z = lineZ - distance
    targets.push({ id, kind, x, z, yaw: 0, scale: 1, lane: i, travel: kind === 'runner' ? 0.62 : 0, phase: rnd() })
    solids.push({ x, z: z - 0.25, hx: kind === 'runner' ? 1.12 : 0.62, hz: kind === 'runner' ? 0.3 : 0.5, yaw: 0, height: 1.9 })
    return { x, width: PLAN.laneWidth, lineZ, distance, target: id }
  })
  const inner = outer - PLAN.laneWidth * n
  const a = side * outer
  const b = side * inner
  const backstop = { x0: Math.min(a, b), x1: Math.max(a, b), z: stopZ, height: 2.7 }
  solids.push({ x: (a + b) / 2, z: stopZ, hx: (outer - inner) / 2, hz: 0.2, yaw: 0, height: backstop.height })

  // ---- the sparring floor: everything else ----
  const s0 = -side * (W / 2 - PLAN.edge)
  const s1 = side * (inner - 0.7)
  const cx = (s0 + s1) / 2
  const halfW = Math.abs(s0 - s1) / 2
  const z0 = -Dp / 2 + 2.1
  const z1 = Dp / 2 - 4.6
  const cz = (z0 + z1) / 2
  const halfD = (z1 - z0) / 2
  const stand = (id: string, kind: TargetKind, u: number, v: number, turn: number): void => {
    const x = cx + u * halfW + between(-0.14, 0.14)
    const z = cz + v * halfD + between(-0.14, 0.14)
    const yaw = turn + between(-0.1, 0.1)
    targets.push({ id, kind, x, z, yaw, scale: kind === 'dummy' || kind === 'armoured' ? between(0.96, 1.04) : 1, lane: -1, travel: 0, phase: rnd() })
    const r = kind === 'core' ? 0.62 : kind === 'quintain' ? 0.3 : 0.36
    solids.push({ x, z, hx: r, hz: r, yaw, height: BODY[kind].height })
  }
  const m = rnd() < 0.5 ? -1 : 1
  stand('dummy-1', 'dummy', -0.52 * m, 0.86, 0.12 * m)
  stand('armoured-1', 'armoured', 0.52 * m, 0.86, -0.12 * m)
  stand('core-1', 'core', 0, 0.02, 0)
  stand('quintain-1', 'quintain', -0.5 * m, -0.84, 0)
  stand('dummy-2', 'dummy', 0.5 * m, -0.84, -0.1 * m)

  // ---- what stands round them ----
  const prop = (kind: Prop['kind'], x: number, z: number, yaw: number, size: Prop['size'], solid = true): void => {
    props.push({ kind, x, z, yaw, size })
    if (solid) solids.push({ x, z, hx: size[0] / 2, hz: size[2] / 2, yaw, height: size[1] })
  }
  const front = Dp / 2 - PLAN.edge - 0.5
  prop('bow-rack', side * (inner + PLAN.laneWidth * (n / 2)), front, Math.PI, [2, 1.5, 0.5])
  for (const l of lanes) prop('quiver', l.x + side * 0.82, lineZ + 0.45, rnd() * 6, [0.34, 0.9, 0.34])
  prop('staff-rack', s0 + side * 0.55, cz + between(-0.8, 0.8), (side * Math.PI) / 2, [1.9, 1.5, 0.5])
  prop('tally', cx, -Dp / 2 + PLAN.edge + 0.45, 0, [1.9, 2.1, 0.4])
  prop('bale', s0 + side * 0.85, -Dp / 2 + 1.25, between(-0.2, 0.2), [1.1, 0.95, 0.75])
  prop('bucket', s0 + side * 0.62, z1 + 1.9, rnd() * 6, [0.4, 0.4, 0.4])
  prop('lantern', s1, z1 + 1.6, 0, [0.42, 1.7, 0.42])
  prop('lantern', s1, stopZ + 0.35, 0, [0.42, 1.7, 0.42])
  for (const x of [backstop.x0 - 0.1, backstop.x1 + 0.1]) prop('banner', x, stopZ + 0.12, 0, [0.2, 4, 0.2], false)

  const gx = cx
  const gate = { x0: gx - PLAN.gate / 2, x1: gx + PLAN.gate / 2 }
  // (the fence: both sides, the back beside the backstop, and the front but for the gate)
  const e = PLAN.edge
  const fence = (x0: number, z0f: number, x1: number, z1f: number): void => {
    solids.push({ x: (x0 + x1) / 2, z: (z0f + z1f) / 2, hx: Math.max(0.1, Math.abs(x1 - x0) / 2), hz: Math.max(0.1, Math.abs(z1f - z0f) / 2), yaw: 0, height: 1 })
  }
  fence(-W / 2 + e, -Dp / 2 + e, -W / 2 + e, Dp / 2 - e)
  fence(W / 2 - e, -Dp / 2 + e, W / 2 - e, Dp / 2 - e)
  fence(-W / 2 + e, -Dp / 2 + e, W / 2 - e, -Dp / 2 + e)
  fence(-W / 2 + e, Dp / 2 - e, gate.x0, Dp / 2 - e)
  fence(gate.x1, Dp / 2 - e, W / 2 - e, Dp / 2 - e)
  return { faction, seed, width: W, depth: Dp, side, lanes, targets, props, backstop, gate, solids }
}

/** Where to stand to train at a target, and which way to look: in arm's reach, or on a lane's shooting line. */
export function standFor(plan: YardPlan, t: TargetSpot): { x: number; z: number; yaw: number } {
  if (t.lane >= 0) return { x: t.x, z: plan.lanes[t.lane].lineZ + 0.35, yaw: Math.PI }
  const d = t.kind === 'quintain' ? 1.75 : t.kind === 'core' ? 1.5 : 1.25
  return { x: t.x + Math.sin(t.yaw) * d, z: t.z + Math.cos(t.yaw) * d, yaw: t.yaw + Math.PI }
}
