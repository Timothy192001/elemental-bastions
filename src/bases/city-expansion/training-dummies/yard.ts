// The target yard as one thing to put into a base: figures, lanes and scenery, the blows that land on them, the shots in
// the air, and the count of the bout. Callers speak in world space; inside, everything is in the yard's own.
import * as THREE from 'three'
import type { FactionId } from '../../core/index.ts'
import { zoneOf, type BaseLayout } from '../../layout/index.ts'
import type { InteractionPoint, PolyCollider } from '../../walker/index.ts'
import { SparringFx } from './fx.ts'
import { BODY, FACE_Y, isRound, planYard, standFor, type TargetKind, type YardPlan } from './plan.ts'
import { FLOOR, TALLY, sceneryShapes } from './scenery.ts'
import {
  Bout, SHOT, SIM, aimShot, crossing, fallOf, land, newTarget, placeOf, speedOf, stepTarget,
  type BoutStats, type Shot, type StrikeKind, type TargetHit, type TargetState,
} from './sim.ts'
import { takeSurfaces, yardMaterial, type Quality } from './surfaces.ts'
import { arrowShape, beadShape, targetShape } from './targets.ts'

export interface TrainingTargetsOptions {
  faction: FactionId
  /** The same faction, seed and size build the same yard. */
  seed: number
  /** Where the yard's middle stands, and which way its entrance looks (0: along +z). */
  position?: { x: number; z: number; y?: number }
  yaw?: number
  /** Metres across and deep, 14 to 26 (18 by 18). */
  width?: number
  depth?: number
  /** Phones: 'low'. Left out: by the device's pointer. */
  quality?: Quality
  /** A blow or a shot has landed. */
  onHit?: (report: HitReport) => void
}

export interface HitReport {
  id: string
  kind: TargetKind
  element: FactionId | null
  strike: StrikeKind
  damage: number
  /** What the core made of the element: above 1 it was weak to it. */
  edge: number
  /** Rings on a round target, 10 for the middle. */
  score: number | null
  /** Blows in a row, this one included. */
  combo: number
  downed: boolean
  hp: number
  maxHp: number
  /** Where it landed, in the world. */
  point: { x: number; y: number; z: number }
}

/** A target as a fight sees it, in the world. The same objects are kept up to date every frame. */
export interface TargetUnit {
  readonly id: string
  readonly kind: TargetKind
  x: number
  /** The foot, and the middle of what there is to hit. */
  y: number
  aimY: number
  z: number
  readonly radius: number
  readonly height: number
  /** False while it lies on the ground: nothing hits it then. */
  standing: boolean
}

export interface ShotOptions {
  /** Null or left out: an arrow. */
  element?: FactionId | null
  power?: number
  strike?: StrikeKind
}

export interface TrainingTargetsModule {
  readonly faction: FactionId
  readonly plan: YardPlan
  /** Add this to the scene. */
  readonly group: THREE.Group
  readonly units: readonly TargetUnit[]
  readonly laneCount: number
  /** A blow on one target. Null: no such target, it is down, or the blow is not a number. */
  hitTarget(id: string, hit: TargetHit): HitReport | null
  /** A sweep from where somebody stands (yaw 0 looks along +z): everything in reach and in front is struck. */
  strike(from: { x: number; z: number }, yaw: number, hit: Omit<TargetHit, 'point' | 'dir'>, reach?: number, arc?: number): HitReport[]
  /** Sends a shot off: an arrow, or a bolt of an element. It strikes what stands in its way. */
  shoot(from: { x: number; y: number; z: number }, dir: { x: number; y: number; z: number }, shot?: ShotOptions): void
  /** A shot from a lane's line at its target, `off` metres beside and above the middle. False: no such lane. */
  volley(lane: number, shot?: ShotOptions, off?: { x: number; y: number }): boolean
  stats(): BoutStats
  /** Starts the count anew and stands everything up. */
  reset(): void
  /** Where to stand at each target, for the base's walker or for its soldiers. */
  practiceSpots(): (InteractionPoint & { yaw: number; target: string })[]
  /** What the player cannot walk through, in the world. */
  colliders(): PolyCollider[]
  /** Once a frame. `viewer` is the camera: a yard far from it is not drawn. */
  update(dt: number, viewer?: { x: number; z: number }): void
  info(): TargetsInfo
  dispose(): void
}

export interface TargetsInfo {
  draws: number
  triangles: number
  cards: number
  shots: number
  arrows: number
  awake: number
  bursts: number
}

const ARROWS = 36
/** Seconds an arrow stays where it struck, and takes to go. */
const STAY = 24
const GO = 0.5
const SHOTS = 24
const SEEN = 130
/** The height each kind swings about; a runner hangs, so it swings the other way about its rail. */
const PIVOT: Readonly<Record<TargetKind, number>> = { dummy: 0.12, armoured: 0.12, quintain: 1.24, core: 0.2, butt: 0, runner: 2.06 }
const NAMES: Readonly<Record<TargetKind, string>> = {
  dummy: 'Spar: straw dummy', armoured: 'Spar: armoured dummy', quintain: 'Spar: quintain', core: 'Strike the element stone', butt: 'Shoot: straw target', runner: 'Shoot: moving target',
}
/** The light a blow leaves on what it struck. */
const FLASH: Readonly<Record<FactionId | 'none', readonly [number, number, number]>> = {
  none: [0.9, 0.75, 0.5], stone: [0.6, 0.7, 0.25], tide: [0.2, 0.8, 1.3], flame: [1.7, 0.5, 0.08], gale: [0.7, 0.9, 1.05],
}
const SOFT: ReadonlySet<TargetKind> = new Set(['dummy', 'quintain', 'butt', 'runner'])

interface Stuck { target: number; age: number; local: THREE.Matrix4; used: boolean }
interface Flying extends Shot { arrow: number; run: number }

/** Where the yard goes when it takes over a starter base's training ground: its middle, entrance to the street. */
export function targetsPlacement(layout: BaseLayout): { position: { x: number; z: number }; yaw: number; width: number; depth: number } {
  const { centre, bounds } = zoneOf(layout, 'training-ground')
  return {
    position: { x: centre.x, z: centre.z },
    yaw: centre.x > 0 ? -Math.PI / 2 : Math.PI / 2,
    // (turned a quarter: across the yard is along the zone's z)
    width: Math.floor((bounds.maxZ - bounds.minZ) * 10) / 10,
    depth: Math.floor((bounds.maxX - bounds.minX) * 10) / 10,
  }
}

export function createTrainingTargets(options: TrainingTargetsOptions): TrainingTargetsModule {
  const { faction, seed, onHit } = options
  const coarse = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches
  const quality: Quality = options.quality ?? (coarse ? 'low' : 'high')
  const plan = planYard(faction, seed, options.width, options.depth)
  const at = { x: options.position?.x ?? 0, y: options.position?.y ?? 0, z: options.position?.z ?? 0 }
  const yaw = options.yaw ?? 0
  const cos = Math.cos(yaw)
  const sin = Math.sin(yaw)
  const group = new THREE.Group()
  group.name = `training-targets-${faction}`
  group.position.set(at.x, at.y, at.z)
  group.rotation.y = yaw

  // (yard <-> world, for places and for ways)
  const outX = (x: number, z: number): number => x * cos + z * sin
  const outZ = (x: number, z: number): number => -x * sin + z * cos
  const inX = (x: number, z: number): number => x * cos - z * sin
  const inZ = (x: number, z: number): number => x * sin + z * cos
  const toWorld = (p: { x: number; y: number; z: number }): { x: number; y: number; z: number } => ({ x: at.x + outX(p.x, p.z), y: at.y + p.y, z: at.z + outZ(p.x, p.z) })
  const toYard = (p: { x: number; y: number; z: number }): { x: number; y: number; z: number } => {
    const x = p.x - at.x
    const z = p.z - at.z
    return { x: inX(x, z), y: p.y - at.y, z: inZ(x, z) }
  }

  // ---- what is drawn ----
  const { surfaces, release } = takeSurfaces(quality === 'high' ? 256 : 128)
  const material = yardMaterial(surfaces, faction)
  const detail = quality === 'high' ? 1 : 0.55
  const reach = Math.hypot(plan.width, plan.depth) / 2 + 3
  const ball = new THREE.Sphere(new THREE.Vector3(0, 1.5, 0), reach)
  const meshes: THREE.Mesh[] = []
  const add = <M extends THREE.Mesh>(m: M, name: string, casts: boolean): M => {
    m.name = `training-targets-${name}`
    m.castShadow = casts
    m.receiveShadow = true
    group.add(m)
    meshes.push(m)
    return m
  }
  const scenery = sceneryShapes(plan, detail)
  add(new THREE.Mesh(scenery.flat, material), 'floor', false)
  add(new THREE.Mesh(scenery.upright, material), 'scenery', true)
  const many = (g: THREE.BufferGeometry, n: number, name: string, casts: boolean): THREE.InstancedMesh => {
    g.setAttribute('aMark', new THREE.InstancedBufferAttribute(new Float32Array(n * 3), 3).setUsage(THREE.DynamicDrawUsage))
    g.setAttribute('aFlash', new THREE.InstancedBufferAttribute(new Float32Array(n * 3), 3).setUsage(THREE.DynamicDrawUsage))
    const m = add(new THREE.InstancedMesh(g, material, n), name, casts)
    m.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
    // (they move about inside the yard: one ball round all of it, never worked out again)
    m.boundingSphere = ball.clone()
    return m
  }

  const states: TargetState[] = plan.targets.map(newTarget)
  const homes = states.map(() => new THREE.Matrix4())
  const spots: { mesh: THREE.InstancedMesh; slot: number }[] = []
  const kinds = new Map<TargetKind, { mesh: THREE.InstancedMesh; next: number }>()
  for (const s of states) {
    const { kind } = s.spot
    let k = kinds.get(kind)
    if (!k) {
      const n = states.filter((o) => o.spot.kind === kind).length
      k = { mesh: many(targetShape(kind, faction, seed, detail), n, kind, true), next: 0 }
      kinds.set(kind, k)
    }
    spots.push({ mesh: k.mesh, slot: k.next++ })
  }
  const arrows = many(arrowShape(faction, detail), ARROWS, 'arrows', false)
  const beads = many(beadShape(faction, detail), TALLY.rods * TALLY.beads, 'tally', false)
  const fx = new SparringFx(quality, seed, FLOOR, reach)
  group.add(fx.mesh)

  // ---- placing ----
  const _q = new THREE.Quaternion()
  const _v = new THREE.Vector3()
  const _s = new THREE.Vector3()
  const _m = new THREE.Matrix4()
  const _m2 = new THREE.Matrix4()
  const FORWARD = new THREE.Vector3(0, 0, 1)
  const HIDDEN = new THREE.Matrix4().makeScale(0, 0, 0)

  function place(i: number): void {
    const s = states[i]
    const { kind, scale } = s.spot
    const p = placeOf(s)
    const pivot = PIVOT[kind]
    const lean = Math.hypot(s.tx, s.tz)
    const m = homes[i].makeTranslation(p.x, FLOOR + pivot, p.z).multiply(_m.makeRotationY(s.spot.yaw))
    if (lean > 1e-5) m.multiply(_m.makeRotationAxis(_v.set(s.tz / lean, 0, -s.tx / lean), kind === 'runner' ? -lean : lean))
    if (s.turn !== 0) m.multiply(_m.makeRotationY(s.turn))
    if (scale !== 1) m.multiply(_m.makeScale(scale, scale, scale))
    m.multiply(_m.makeTranslation(0, -pivot, 0))
    const { mesh, slot } = spots[i]
    mesh.setMatrixAt(slot, m)
    mesh.instanceMatrix.needsUpdate = true
    const mark = mesh.geometry.getAttribute('aMark') as THREE.InstancedBufferAttribute
    mark.setXYZ(slot, s.scorch, s.wet, s.dust)
    mark.needsUpdate = true
    const flash = mesh.geometry.getAttribute('aFlash') as THREE.InstancedBufferAttribute
    const f = FLASH[s.flashOf ?? 'none']
    const k = s.flash * s.flash
    flash.setXYZ(slot, f[0] * k, f[1] * k, f[2] * k)
    flash.needsUpdate = true
  }

  const units: TargetUnit[] = states.map((s) => {
    const { id, kind, scale } = s.spot
    return { id, kind, x: 0, y: at.y + FLOOR, aimY: at.y + FLOOR + (isRound(kind) ? FACE_Y[kind] : 1.2 * scale), z: 0, radius: BODY[kind].radius * scale, height: BODY[kind].height * scale, standing: true }
  })
  function report(i: number): void {
    const p = placeOf(states[i])
    units[i].x = at.x + outX(p.x, p.z)
    units[i].z = at.z + outZ(p.x, p.z)
    units[i].standing = states[i].down === 0
  }

  // ---- the tally ----
  const bead = new Float32Array(TALLY.rods * TALLY.beads)
  const board = plan.props.find((p) => p.kind === 'tally')!
  let shown = 0
  let held = 0
  let sliding = true
  const beadGoal = (rod: number, i: number): number => {
    const digit = Math.floor(shown / 10 ** (TALLY.rods - 1 - rod)) % 10
    return i < digit ? TALLY.left + i * TALLY.pitch : TALLY.right - (TALLY.beads - 1 - i) * TALLY.pitch
  }
  function stepTally(dt: number, combo: number): void {
    if (combo > 0) {
      held = 3
      if (combo !== shown) {
        shown = Math.min(999, combo)
        sliding = true
      }
    } else if (shown > 0 && (held -= dt) <= 0) {
      shown = 0
      sliding = true
    }
    if (!sliding) return
    sliding = false
    const k = 1 - Math.exp(-14 * dt)
    for (let r = 0; r < TALLY.rods; r++) {
      for (let i = 0; i < TALLY.beads; i++) {
        const n = r * TALLY.beads + i
        const goal = beadGoal(r, i)
        const left = goal - bead[n]
        if (Math.abs(left) > 0.001) {
          bead[n] += left * k
          sliding = true
        } else bead[n] = goal
        beads.setMatrixAt(n, _m.makeTranslation(board.x + bead[n], FLOOR + TALLY.y[r], board.z))
      }
    }
    beads.instanceMatrix.needsUpdate = true
  }
  for (let r = 0; r < TALLY.rods; r++) for (let i = 0; i < TALLY.beads; i++) bead[r * TALLY.beads + i] = beadGoal(r, i)

  // ---- blows ----
  const bout = new Bout()
  function strikeOne(i: number, hit: TargetHit, shot: boolean): HitReport | null {
    const s = states[i]
    const l = land(s, hit, faction)
    if (!l) return null
    const { id, kind } = s.spot
    const element = hit.element ?? null
    const strike = hit.strike ?? 'light'
    const combo = bout.add(l, shot)
    fx.burst({ ...l.point, y: l.point.y + FLOOR, dx: l.dir.x, dy: 0, dz: l.dir.z, element, strike, body: SOFT.has(kind) ? 'soft' : 'hard' })
    report(i)
    const point = toWorld({ x: l.point.x, y: l.point.y + FLOOR, z: l.point.z })
    const r: HitReport = { id, kind, element, strike, damage: l.damage, edge: l.edge, score: l.score, combo, downed: l.downed, hp: s.hp, maxHp: s.maxHp, point }
    onHit?.(r)
    return r
  }
  const finite = (p: { x: number; y?: number; z: number } | undefined): boolean => !p || (Number.isFinite(p.x) && Number.isFinite(p.z) && Number.isFinite(p.y ?? 0))

  function hitTarget(id: string, hit: TargetHit): HitReport | null {
    const i = states.findIndex((s) => s.spot.id === id)
    if (i < 0 || !finite(hit.point) || !finite(hit.dir)) return null
    const local: TargetHit = { ...hit }
    if (hit.point) {
      const p = toYard(hit.point)
      local.point = { x: p.x, y: p.y - FLOOR, z: p.z }
    }
    if (hit.dir) local.dir = { x: inX(hit.dir.x, hit.dir.z), y: hit.dir.y, z: inZ(hit.dir.x, hit.dir.z) }
    return strikeOne(i, local, hit.strike === 'shot')
  }

  // ---- shots ----
  const flying: Flying[] = []
  const stuck: Stuck[] = Array.from({ length: ARROWS }, () => ({ target: -1, age: 0, local: new THREE.Matrix4(), used: false }))
  let nextArrow = 0
  let moved = true
  for (let i = 0; i < ARROWS; i++) arrows.setMatrixAt(i, HIDDEN)

  function send(x: number, y: number, z: number, vx: number, vy: number, vz: number, o: ShotOptions): void {
    if (flying.length >= SHOTS) drop(flying.shift()!)
    const element = o.element ?? null
    let arrow = -1
    if (!element) {
      arrow = nextArrow
      nextArrow = (nextArrow + 1) % ARROWS
      stuck[arrow].used = false
      // (one still in the air gives its arrow up)
      for (const f of flying) if (f.arrow === arrow) f.arrow = -1
    }
    flying.push({ x, y, z, vx, vy, vz, element, power: o.power ?? 25, strike: o.strike ?? 'shot', age: 0, arrow, run: 0 })
    bout.shot()
  }
  function drop(f: Flying): void {
    if (f.arrow < 0) return
    arrows.setMatrixAt(f.arrow, HIDDEN)
    moved = true
  }
  const pose = (f: Flying, out: THREE.Matrix4, sink: number): THREE.Matrix4 => {
    _v.set(f.vx, f.vy, f.vz).normalize()
    _q.setFromUnitVectors(FORWARD, _v)
    return out.compose(_s.set(f.x + _v.x * sink, f.y + _v.y * sink, f.z + _v.z * sink), _q, _v.set(1, 1, 1))
  }
  function stick(f: Flying, target: number): void {
    if (f.arrow < 0) return
    const a = stuck[f.arrow]
    pose(f, _m, 0.11)
    a.target = target
    a.age = 0
    a.used = true
    if (target >= 0) a.local.copy(_m2.copy(homes[target]).invert()).multiply(_m)
    else a.local.copy(_m)
    arrows.setMatrixAt(f.arrow, _m)
    moved = true
  }
  function stepShot(f: Flying, dt: number): boolean {
    const ax = f.x
    const ay = f.y
    const az = f.z
    const g = fallOf(f.element)
    const bx = ax + f.vx * dt
    const by = ay + f.vy * dt - (g * dt * dt) / 2
    const bz = az + f.vz * dt
    f.age += dt
    let first = 2
    let who = -1
    for (let i = 0; i < states.length; i++) {
      const t = crossing(states[i], ax, ay - FLOOR, az, bx, by - FLOOR, bz)
      if (t >= 0 && t < first) {
        first = t
        who = i
      }
    }
    // the log wall, and the ground
    const b = plan.backstop
    const face = b.z + 0.2
    let what: 'target' | 'wall' | 'floor' | null = who >= 0 ? 'target' : null
    if (az > face && bz <= face) {
      const t = (az - face) / (az - bz)
      const x = ax + (bx - ax) * t
      if (t < first && x > b.x0 && x < b.x1 && ay + (by - ay) * t < b.height) {
        first = t
        what = 'wall'
      }
    }
    if (by <= FLOOR && ay > FLOOR) {
      const t = (ay - FLOOR) / (ay - by)
      if (t < first) {
        first = t
        what = 'floor'
      }
    }
    const t = what ? first : 1
    f.x = ax + (bx - ax) * t
    f.y = ay + (by - ay) * t
    f.z = az + (bz - az) * t
    f.vy -= g * dt * t
    if (f.element) {
      // the tail: so many cards a metre, however long the frame
      const len = Math.hypot(f.x - ax, f.y - ay, f.z - az)
      const gap = quality === 'high' ? 0.24 : 0.4
      for (let d = gap - f.run; d <= len; d += gap) {
        const k = len > 0 ? d / len : 0
        fx.tail(f.element, ax + (f.x - ax) * k, ay + (f.y - ay) * k, az + (f.z - az) * k, f.vx, f.vy, f.vz)
      }
      f.run = (f.run + len) % gap
    } else if (f.arrow >= 0) {
      arrows.setMatrixAt(f.arrow, pose(f, _m, 0))
      moved = true
    }
    if (!what) return f.age < SHOT.life
    const flat = Math.hypot(f.vx, f.vz) || 1
    if (what === 'target') {
      const soft = SOFT.has(states[who].spot.kind)
      if (soft) stick(f, who)
      else drop(f)
      strikeOne(who, { element: f.element, power: f.power, strike: f.strike, point: { x: f.x, y: f.y - FLOOR, z: f.z }, dir: { x: f.vx, z: f.vz } }, true)
    } else {
      stick(f, -1)
      if (f.element) fx.burst({ x: f.x, y: f.y, z: f.z, dx: f.vx / flat, dy: 0, dz: f.vz / flat, element: f.element, strike: 'shot', body: 'soft' })
      else fx.thud(f.x, f.y, f.z, 0.6)
    }
    return false
  }
  function stepArrows(dt: number): void {
    for (let i = 0; i < ARROWS; i++) {
      const a = stuck[i]
      if (!a.used) continue
      a.age += dt
      const going = a.age > STAY
      const alive = a.target >= 0 && (states[a.target].awake || states[a.target].spot.travel > 0)
      if (!going && !alive) continue
      moved = true
      if (a.age > STAY + GO) {
        a.used = false
        arrows.setMatrixAt(i, HIDDEN)
        continue
      }
      if (a.target >= 0) _m.multiplyMatrices(homes[a.target], a.local)
      else _m.copy(a.local)
      if (going) {
        const k = 1 - (a.age - STAY) / GO
        _m.multiply(_m2.makeScale(k, k, k))
      }
      arrows.setMatrixAt(i, _m)
    }
    if (moved) arrows.instanceMatrix.needsUpdate = true
    moved = false
  }

  // ---- first look ----
  states.forEach((_, i) => {
    place(i)
    report(i)
  })
  stepTally(0, 0)
  let drip = 0
  let turn = 0
  let gone = false

  const module: TrainingTargetsModule = {
    faction, plan, group, units,
    laneCount: plan.lanes.length,
    hitTarget,
    strike(from, look, hit, far = 1.9, arc = 1.05) {
      const out: HitReport[] = []
      const p = toYard({ x: from.x, y: 0, z: from.z })
      const own = look - yaw
      for (let i = 0; i < states.length; i++) {
        const o = placeOf(states[i])
        const dx = o.x - p.x
        const dz = o.z - p.z
        const d = Math.hypot(dx, dz)
        if (d - Math.min(0.45, units[i].radius) > far) continue
        const off = Math.atan2(Math.sin(Math.atan2(dx, dz) - own), Math.cos(Math.atan2(dx, dz) - own))
        // (standing right at it counts as facing it)
        if (d > 0.35 && Math.abs(off) > arc) continue
        const r = strikeOne(i, { ...hit, dir: d > 1e-3 ? { x: dx, z: dz } : undefined }, false)
        if (r) out.push(r)
      }
      return out
    },
    shoot(from, dir, shot = {}) {
      const l = Math.hypot(dir.x, dir.y, dir.z)
      if (gone || !finite(from) || !(l > 0) || !Number.isFinite(l)) return
      const p = toYard(from)
      const v = speedOf(shot.element ?? null) / l
      send(p.x, p.y, p.z, inX(dir.x, dir.z) * v, dir.y * v, inZ(dir.x, dir.z) * v, shot)
    },
    volley(lane, shot = {}, off = { x: 0, y: 0 }) {
      const l = plan.lanes[lane]
      if (gone || !l) return false
      const i = states.findIndex((s) => s.spot.id === l.target)
      const s = states[i]
      const kind = s.spot.kind as 'butt' | 'runner'
      const a = { x: l.x, y: FLOOR + 1.46, z: l.lineZ - 0.25 }
      const goal = { x: s.spot.x + s.slide + off.x, y: FLOOR + FACE_Y[kind] + off.y, z: s.spot.z + 0.14 }
      let way = aimShot(a, goal, shot.element ?? null)
      if (s.spot.travel > 0) {
        // ahead of a moving one: where it will be when the shot gets there
        const slow = s.shaken > SIM.rest - 0.6 ? 0.25 : 1
        goal.x = s.spot.x + s.spot.travel * Math.sin((s.clock + way.time * 0.16 * slow) * Math.PI * 2) + off.x
        way = aimShot(a, goal, shot.element ?? null)
      }
      send(a.x, a.y, a.z, way.vx, way.vy, way.vz, shot)
      return true
    },
    stats: () => bout.read(),
    reset() {
      bout.reset()
      shown = 0
      sliding = true
      flying.splice(0).forEach(drop)
      stuck.forEach((a, i) => {
        a.used = false
        arrows.setMatrixAt(i, HIDDEN)
      })
      moved = true
      states.forEach((s, i) => {
        const fresh = newTarget(s.spot)
        Object.assign(s, fresh, { clock: s.clock, slide: s.slide })
        place(i)
        report(i)
      })
    },
    practiceSpots: () =>
      plan.targets.map((t) => {
        const p = standFor(plan, t)
        const w = toWorld({ x: p.x, y: 0, z: p.z })
        return { zoneId: `train-${t.id}`, label: NAMES[t.kind], x: w.x, z: w.z, yaw: p.yaw + yaw, target: t.id }
      }),
    colliders: () =>
      plan.solids.map((b) => {
        const c = Math.cos(b.yaw)
        const s = Math.sin(b.yaw)
        const corner = (u: number, v: number): readonly [number, number] => {
          const x = b.x + u * b.hx * c + v * b.hz * s
          const z = b.z - u * b.hx * s + v * b.hz * c
          return [at.x + outX(x, z), at.z + outZ(x, z)]
        }
        return { kind: 'poly', points: [corner(-1, -1), corner(1, -1), corner(1, 1), corner(-1, 1)], height: at.y + b.height }
      }),
    update(dt, viewer) {
      if (gone || !(dt >= 0)) return
      const step = Math.min(dt, 0.25)
      const near = !viewer || Math.hypot(viewer.x - at.x, viewer.z - at.z) < SEEN
      group.visible = near
      for (let i = 0; i < states.length; i++) {
        const s = states[i]
        const { awake } = s
        const was = s.down
        stepTarget(s, step)
        if (awake || s.spot.travel > 0) {
          place(i)
          report(i)
        }
        // a figure reaching the ground
        if (was > SIM.down - 0.42 && s.down > 0 && s.down <= SIM.down - 0.42 && (s.spot.kind === 'dummy' || s.spot.kind === 'armoured')) {
          const p = placeOf(s)
          const c = Math.cos(s.spot.yaw)
          const n = Math.sin(s.spot.yaw)
          fx.thud(p.x + (s.fallX * c + s.fallZ * n) * 1.2, FLOOR + 0.12, p.z + (-s.fallX * n + s.fallZ * c) * 1.2, 1.5)
        }
      }
      for (let i = flying.length - 1; i >= 0; i--) {
        if (stepShot(flying[i], step)) continue
        const [f] = flying.splice(i, 1)
        if (f.arrow >= 0 && !stuck[f.arrow].used) drop(f)
      }
      stepArrows(step)
      bout.update(step)
      stepTally(step, bout.read().combo)
      // what still smokes, drips or sheds: one target at a time
      drip += step
      if (near && drip > 0.07) {
        drip = 0
        turn = (turn + 1) % states.length
        const s = states[turn]
        const p = placeOf(s)
        const y = FLOOR + (isRound(s.spot.kind) ? FACE_Y[s.spot.kind] : 1.15) + (Math.sin(turn * 9 + s.clock * 40) * 0.35)
        if (s.scorch > 0.3) fx.linger('scorch', p.x, y, p.z, 0.2)
        if (s.wet > 0.25) fx.linger('wet', p.x, y - 0.2, p.z, 0.2)
        if (s.dust > 0.4) fx.linger('dust', p.x, y, p.z, 0.2)
      }
      fx.update(step)
    },
    info() {
      let triangles = 0
      let draws = 0
      for (const m of meshes) {
        const n = m instanceof THREE.InstancedMesh ? m.count : 1
        triangles += ((m.geometry.index?.count ?? 0) / 3) * n
        draws++
      }
      return {
        draws: draws + (fx.mesh.visible ? 1 : 0), triangles, cards: fx.cards, shots: flying.length,
        arrows: stuck.filter((a) => a.used).length, awake: states.filter((s) => s.awake).length, bursts: fx.born,
      }
    },
    dispose() {
      if (gone) return
      gone = true
      group.removeFromParent()
      for (const m of meshes) {
        m.geometry.dispose()
        if (m instanceof THREE.InstancedMesh) m.dispose()
      }
      material.dispose()
      fx.dispose()
      release()
      group.clear()
    },
  }
  return module
}

/** A blow on one of a yard's targets: the same as `module.hitTarget`, for callers that are only handed the module. */
export function hitTarget(module: TrainingTargetsModule, id: string, hit: TargetHit): HitReport | null {
  return module.hitTarget(id, hit)
}
