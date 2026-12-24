// `CityDamage` on screen. Reads the rules every frame and decides nothing: walls and gate by stage, rubble that falls and
// is cleared away, boards, props and scaffolding where crews have been, the crews themselves, fire and smoke.
import * as THREE from 'three'
import type { Plumes } from '../../../game/plume-visuals.ts'
import { plumes } from '../../../game/plumes.ts'
import { createCityThemeKit, disposeThemeKit, metricUVs, type CityThemeKit } from '../../city-details/theme-kits/index.ts'
import { makeRng } from '../../core/index.ts'
import { WALLS } from '../../siege/walls/index.ts'
import type { CityDamage, CityDamageEvent } from './cityDamage.ts'
import { CrewFigures } from './crewFigures.ts'
import { FireLook, type Tier } from './fireLook.ts'
import { stageLevel } from './wallDamageStates.ts'
import { DOOR, PartForm, WallMesh, type WallShape } from './wallMesh.ts'

export type { Tier } from './fireLook.ts'

export interface CityDamageVisualsOptions {
  tier?: Tier
  /** The ground's height at a place in the city's frame; flat at 0 without it. */
  ground?: (x: number, z: number) => number
  /** The city's own kit, so walls and houses share their pictures; the faction's plain one if left out. */
  kit?: CityThemeKit
  /**
   * False where somebody else draws the walls and the gate (the Stage 3 siege, a `buildCityPerimeter`): then only rubble,
   * boards, props, scaffolding, crews and fires are drawn.
   */
  walls?: boolean
  height?: number
  /** Which way smoke leans (a unit vector, scaled by its strength). */
  wind?: { x: number; z: number }
  /** The pool flames and smoke come from; the game's own (`plumes()`) if left out, nothing if there is none. */
  plumes?: Plumes
}

const LOOK = {
  low: { cell: 1.15, rubble: 10, shadows: false },
  medium: { cell: 0.8, rubble: 18, shadows: true },
  high: { cell: 0.55, rubble: 28, shadows: true },
} as const
/** How quickly a part breaks down to its new look, and is built up again (levels a second). */
const FALLS = 2.6
const RISES = 0.9
const BOARDS = 6
const BEAMS = 14
const LEAF = 8

interface Stone { u: number; w: number; size: number; shows: number; from: number; yaw: number; tilt: number; since: number }

export class CityDamageVisuals {
  /** Put this where the base stands; everything is in its frame. */
  readonly group = new THREE.Group()
  readonly crews: CrewFigures
  private readonly city: CityDamage
  private readonly forms: readonly PartForm[]
  private readonly shapes: WallShape[]
  private readonly written: WallShape[]
  private readonly body: WallMesh | null
  private readonly fires: FireLook
  private readonly rubble: THREE.InstancedMesh
  private readonly boards: THREE.InstancedMesh
  private readonly beams: THREE.InstancedMesh
  private readonly doors: THREE.InstancedMesh | null
  private readonly bands: THREE.InstancedMesh | null
  private readonly stones: Stone[][]
  private readonly scaffold: number[]
  private readonly kit: CityThemeKit
  private readonly ownKit: boolean
  private readonly height: number
  private readonly pool?: Plumes
  private readonly ground: (x: number, z: number) => number
  private tier: Tier
  private readonly m = new THREE.Matrix4()
  private readonly q = new THREE.Quaternion()
  private readonly e = new THREE.Euler(0, 0, 0, 'YXZ')
  private readonly p = new THREE.Vector3()
  private readonly s = new THREE.Vector3()

  constructor(city: CityDamage, o: CityDamageVisualsOptions = {}) {
    this.city = city
    this.tier = o.tier ?? 'medium'
    this.height = o.height ?? city.layout.walls.height
    this.ground = o.ground ?? (() => 0)
    this.pool = o.plumes
    this.ownKit = !o.kit
    this.kit = o.kit ?? createCityThemeKit(city.faction)
    const look = LOOK[this.tier]
    this.group.name = 'city-damage'
    const parts = city.walls.parts
    this.forms = parts.map((p, i) => {
      const long = p.outZ ? p.box.maxX - p.box.minX : p.box.maxZ - p.box.minZ
      return new PartForm(p, i, this.height, p.kind === 'gate' ? long / 2 : Math.min(WALLS.gapMax, long * WALLS.gap) / 2)
    })
    this.shapes = city.damage.records.map((r) => ({ level: this.goal(r), patched: r.patched, soot: r.soot }))
    this.written = parts.map(() => ({ level: 0, patched: 0, soot: 0 }))
    this.scaffold = parts.map(() => 0)

    const stone = this.kit.material('masonry', { vertexColors: true }), timber = this.kit.material('timber'), iron = this.kit.material('metal')
    if (o.walls === false) this.body = this.doors = this.bands = null
    else {
      // the corners: whatever of the walls' solids belongs to no part
      const still = city.walls.solids.filter((b) => !parts.some((p) => b.minX >= p.box.minX - 1e-6 && b.maxX <= p.box.maxX + 1e-6 && b.minZ >= p.box.minZ - 1e-6 && b.maxZ <= p.box.maxZ + 1e-6))
      this.body = new WallMesh(this.forms, stone, { height: this.height, cell: look.cell, ground: this.ground, still })
      this.body.mesh.castShadow = look.shadows
      this.group.add(this.body.mesh)
      const wide = (DOOR.half * 2) / (LEAF * 2)
      this.doors = this.many(metricUVs(new THREE.BoxGeometry(wide - 0.025, DOOR.high, 0.17), 'timber'), timber, LEAF * 2, 'city-gate-boards')
      this.bands = this.many(metricUVs(new THREE.BoxGeometry(DOOR.half - 0.12, 0.17, 0.26), 'metal'), iron, 6, 'city-gate-iron')
    }
    const chunk = metricUVs(rough(), 'masonry')
    chunk.setAttribute('color', new THREE.BufferAttribute(new Float32Array(chunk.getAttribute('position').count * 3).fill(0.78), 3))
    this.rubble = this.many(chunk, stone, parts.length * look.rubble, 'city-rubble')
    this.boards = this.many(metricUVs(new THREE.BoxGeometry(0.3, 2.9, 0.08), 'timber'), timber, parts.length * BOARDS, 'city-boards')
    this.beams = this.many(metricUVs(new THREE.BoxGeometry(0.15, 3, 0.15), 'timber'), timber, parts.length * BEAMS, 'city-beams')
    this.stones = this.forms.map((f) => heap(f, look.rubble))
    this.crews = new CrewFigures(city.faction, city.crews.workers.length, look.shadows)
    this.group.updateMatrixWorld()
    this.fires = new FireLook(city.fire.states, { world: this.group.matrixWorld, ground: this.ground, wind: o.wind ?? city.fire.wind })
    this.group.add(this.fires.scorch, this.crews.group)
    this.forms.forEach((_, i) => this.dress(i, 0, true))
  }

  /** Each frame, after `CityDamage.update`, with the events it gave. */
  update(dt: number, events: readonly CityDamageEvent[] = []): void {
    const t = Math.min(0.1, Math.max(0, dt)), pool = this.pool ?? plumes()
    this.group.updateWorldMatrix(true, false)
    for (const e of events) {
      if (e.type === 'stage') {
        const part = this.city.damage.record(e.id)?.part
        if (part && stageLevel(e.to) > stageLevel(e.from)) this.fires.dust(part, this.height, e.to === 'breached', pool)
      } else if (e.type === 'stroke') {
        if (e.what === 'water') {
          const s = this.city.fire.state(e.id)
          if (s) this.fires.splash(e.x, e.z, s, pool)
        }
      }
    }
    for (let i = 0; i < this.forms.length; i++) this.dress(i, t, false)
    this.crews.update(this.city.crews.workers, this.ground)
    this.fires.update(t, this.tier, this.city.walls.parts, this.height, pool)
  }

  /** Shadows and smoke follow at once; how finely the walls break is settled when this is made. */
  setTier(tier: Tier): void {
    this.tier = tier
    const on = LOOK[tier].shadows
    this.group.traverse((o) => {
      if (o !== this.fires.scorch && (o as THREE.Mesh).isMesh) o.castShadow = on
    })
  }

  info(): { triangles: number; drawCalls: number; workers: number; levels: number[] } {
    let triangles = 0, drawCalls = 0
    this.group.traverse((o) => {
      const m = o as THREE.InstancedMesh
      if (!m.isMesh || (m.isInstancedMesh && !m.count)) return
      drawCalls++
      const g = m.geometry
      triangles += ((g.index ?? g.getAttribute('position')).count / 3) * (m.isInstancedMesh ? m.count : 1)
    })
    return { triangles, drawCalls, workers: this.crews.drawn, levels: this.shapes.map((s) => s.level) }
  }

  dispose(): void {
    this.group.removeFromParent()
    this.body?.dispose()
    this.fires.dispose()
    this.crews.dispose()
    for (const m of [this.rubble, this.boards, this.beams, this.doors, this.bands]) {
      m?.geometry.dispose()
      m?.dispose()
    }
    if (this.ownKit) disposeThemeKit(this.kit)
  }

  private goal(r: { stage: Parameters<typeof stageLevel>[0]; closing: number }): number {
    return stageLevel(r.stage) - (r.stage === 'breached' ? r.closing : 0)
  }

  private many(g: THREE.BufferGeometry, m: THREE.Material, n: number, name: string): THREE.InstancedMesh {
    const o = new THREE.InstancedMesh(g, m, n)
    o.name = name
    o.frustumCulled = false
    o.castShadow = LOOK[this.tier].shadows
    o.receiveShadow = true
    this.m.makeScale(0, 0, 0)
    for (let i = 0; i < n; i++) o.setMatrixAt(i, this.m)
    this.group.add(o)
    return o
  }

  /** One part, brought nearer to how it stands; nothing is written for a part at rest. */
  private dress(i: number, dt: number, first: boolean): void {
    const r = this.city.damage.records[i], s = this.shapes[i], w = this.written[i], f = this.forms[i]
    const goal = this.goal(r)
    s.level = goal > s.level ? Math.min(goal, s.level + FALLS * dt) : Math.max(goal, s.level - RISES * dt)
    s.patched += (r.patched - s.patched) * Math.min(1, dt * 3)
    s.soot += (r.soot - s.soot) * Math.min(1, dt * 3)
    if (Math.abs(r.patched - s.patched) < 0.004) s.patched = r.patched
    if (Math.abs(r.soot - s.soot) < 0.004) s.soot = r.soot
    // (small steps of colour wait until they add up)
    const arrived = s.level === goal && s.patched === r.patched && s.soot === r.soot
    const off = Math.max(Math.abs(s.level - w.level), Math.abs(s.patched - w.patched), Math.abs(s.soot - w.soot))
    const moved = first || off > 0.03 || (arrived && off > 0)
    if (moved) {
      Object.assign(w, s)
      this.body?.write(i, s)
      this.gate(i, s)
      this.mended(i, s)
    }
    this.stand(i, dt, moved)
    this.fall(f, i, s.level, dt, first)
  }

  private set(mesh: THREE.InstancedMesh, k: number, f: PartForm, u: number, y: number, w: number, yaw: number, pitch: number, roll: number, sx: number, sy: number, sz: number): void {
    const x = f.px(u, w), z = f.pz(u, w)
    // (+z of a piece looks out of the wall)
    this.q.setFromEuler(this.e.set(pitch, Math.atan2(f.part.outX, f.part.outZ) + yaw, roll))
    mesh.setMatrixAt(k, this.m.compose(this.p.set(x, this.ground(x, z) + y, z), this.q, this.s.set(sx, sy, sz)))
    mesh.instanceMatrix.needsUpdate = true
  }

  /** The gate's boards: split, hanging, gone; and its iron. */
  private gate(i: number, s: WallShape): void {
    const f = this.forms[i]
    if (f.part.kind !== 'gate' || !this.doors || !this.bands) return
    const rnd = makeRng(41)
    const wide = (DOOR.half * 2) / (LEAF * 2)
    for (let k = 0; k < LEAF * 2; k++) {
      const goes = 1.5 + rnd() * 2, stump = 0.12 + rnd() * 0.3, tilt = (rnd() - 0.5) * 0.24, mid = rnd()
      const u = -DOOR.half + (k + 0.5) * wide
      const hurt = clamp01((s.level - goes) / 0.5), lost = clamp01((s.level - 3.25) / 0.5)
      // broken short from the top, the rest pushed in; all but stumps of it gone with the gate
      const h = (1 - hurt * (0.2 + 0.42 * mid)) * (1 - lost) + stump * lost * (k % 3 ? 0 : 1)
      this.set(this.doors, k, f, u, (DOOR.high * h) / 2, 0.45 - hurt * 0.18, 0, -hurt * 0.06, tilt * hurt * (1 - lost), 1, Math.max(0.0001, h), h > 0.01 ? 1 : 0.0001)
    }
    for (let k = 0; k < 6; k++) {
      const side = k % 2 ? 1 : -1, row = k >> 1
      const goes = 2.6 + row * 0.25 + (side > 0 ? 0.12 : 0), hurt = clamp01((s.level - goes + 0.4) / 0.5), gone = clamp01((s.level - 3.3) / 0.3)
      this.set(this.bands, k, f, (side * DOOR.half) / 2, 0.7 + row * 1.75 - hurt * 0.25, 0.45, 0, 0, side * hurt * 0.13, 1 - gone, 1 - gone, 1 - gone)
    }
  }

  /** Boards nailed over the breaks and props against the inner face, as many as there is new work. */
  private mended(i: number, s: WallShape): void {
    const f = this.forms[i], rnd = makeRng(500 + i), gate = f.part.kind === 'gate'
    const share = s.level > 3.05 ? 0 : clamp01(s.patched / 0.45)
    for (let k = 0; k < BOARDS; k++) {
      const on = clamp01(share * BOARDS - k)
      const [a, b] = [rnd(), rnd()], last = k >= BOARDS - 2
      // laid across the worst of it on the outer face, one over the other, and two battens nailed over them
      const mid = gate ? (i % 2 ? -1 : 1) * 1.6 : f.seat
      const u = mid + (last ? (k % 2 ? 0.75 : -0.75) : (a - 0.5) * 0.5)
      const y = (gate ? 2.5 : this.height * 0.45) + (last ? 0 : (k - (BOARDS - 3) / 2) * 0.42)
      const roll = (last ? 0 : Math.PI / 2) + (b - 0.5) * 0.16
      const w = (gate ? 0.66 : f.thick / 2 + 0.09) + (last ? 0.08 : 0)
      this.set(this.boards, i * BOARDS + k, f, u, y, w, 0, 0, roll, on, on * (last ? 0.68 : 0.85 + a * 0.3), on)
    }
    for (let k = 0; k < 3; k++) {
      const on = clamp01(share * 3 - k)
      const u = gate ? (k - 1) * 3 : f.seat + (k - 1) * 2.1
      this.set(this.beams, i * BEAMS + k, f, u, 1.62 * on, -(gate ? 0.75 : f.thick / 2 + 0.72), 0, 0.47, 0, on * 1.25, on * 1.2, on * 1.25)
    }
  }

  /** Scaffolding on the inner side while a crew is at it. */
  private stand(i: number, dt: number, moved: boolean): void {
    const f = this.forms[i], id = f.part.id
    const busy = this.city.crews.crews.some((c) => c.state === 'working' && c.job?.kind === 'wall' && c.job.id === id)
    const was = this.scaffold[i]
    const now = busy ? Math.min(1, was + dt / 2.2) : Math.max(0, was - dt / 1.4)
    this.scaffold[i] = now
    if (now === was && !(moved && now > 0)) return
    // behind the people: they work at its foot
    const face = -(f.part.kind === 'gate' ? 1.0 : f.thick / 2 + 0.35), mid = f.part.kind === 'gate' ? 0 : f.seat * 0.5
    let k = 3
    const beam = (from: number, u: number, y: number, w: number, roll: number, long: number, thin = 1, yaw = 0, pitch = 0): void => {
      const on = clamp01((now - from) / 0.25)
      this.set(this.beams, i * BEAMS + k++, f, mid + u, y, w, yaw, pitch, roll, on * thin, (on * long) / 3, on * thin)
    }
    for (const u of [-2.4, 0, 2.4]) beam(0, u, 2.3, face, 0, 4.6)
    for (const y of [2.55, 4.2]) beam(0.3, 0, y, face - 0.05, Math.PI / 2, 5.4)
    beam(0.5, -1.2, 1.3, face - 0.12, 0.76, 3.4, 0.75)
    beam(0.5, 1.2, 1.3, face - 0.12, -0.76, 3.4, 0.75)
    // the deck: two broad boards on brackets
    for (const w of [0.12, 0.3]) beam(0.65, 0, 2.66, face - w, Math.PI / 2, 5.2, 1.15)
    for (const u of [-2.4, 2.4]) beam(0.55, u, 2.45, face - 0.15, 0, 0.7, 0.8, 0, Math.PI / 2)
  }

  /** Stones break off, drop and lie; mending clears them away again. */
  private fall(f: PartForm, i: number, level: number, dt: number, first: boolean): void {
    const list = this.stones[i]
    list.forEach((s, k) => {
      const on = level >= s.shows
      const was = s.since
      s.since = on ? (first ? 9 : Math.max(0, was) + dt) : Math.min(0, was > 0 ? -0.0001 : was) - dt
      if (!first && (was > 3 && on)) return
      if (!first && was < -1 && !on) return
      const t = s.since
      const size = on ? s.size : s.size * Math.max(0, 1 + t)
      // it leaves the face and lands a little further out
      const drop = on ? Math.min(1, (t * t * 4.9) / Math.max(0.1, s.from)) : 1
      const y = s.from * (1 - drop) + s.size * 0.24, side = Math.sign(s.w)
      const w = side * (f.thick / 2 + (Math.abs(s.w) - f.thick / 2) * Math.sqrt(drop))
      const spin = drop < 1 ? t * 5 : 0
      this.set(this.rubble, i * list.length + k, f, s.u, y, w, s.yaw, s.tilt + spin, s.tilt * 0.7, Math.max(0.0001, size), Math.max(0.0001, size * 0.72), Math.max(0.0001, size * 0.85))
    })
  }
}

const clamp01 = (v: number): number => Math.min(1, Math.max(0, v))

/** Where a part's rubble comes to lie: at the foot of both faces, and beside a gap, never in it. */
function heap(f: PartForm, n: number): Stone[] {
  const rnd = makeRng(900 + f.seed), gate = f.part.kind === 'gate'
  return Array.from({ length: n }, (_, k) => {
    const outer = rnd() < 0.68, late = k % 2 === 1
    const side = outer ? 1 : -1
    const near = rnd() ** 1.9
    // the early ones lie under the worst of it but clear of the way through; the late ones are what the gap leaves
    const bank = f.gapHalf + 0.25 + rnd() * Math.max(0.2, f.half - f.gapHalf - 0.5)
    const u = (rnd() < 0.5 ? -1 : 1) * (gate ? DOOR.half + 0.5 + rnd() * 1.6 : late ? bank : Math.min(f.half - 0.3, f.gapHalf * 0.75 + rnd() * f.half * 0.35))
    const size = (0.3 + rnd() * 0.6) * (late ? 1.45 : 1)
    return { u, w: side * (f.thick / 2 + size * 0.4 + near * 1.7), size, shows: 0.8 + ((k + rnd()) / n) * 2.9, from: f.height * (0.35 + rnd() * 0.55), yaw: rnd() * 6, tilt: (rnd() - 0.5) * 0.7, since: -9 }
  })
}

/** A block with its corners knocked off, 1 m each way. */
function rough(): THREE.BufferGeometry {
  const g = new THREE.BoxGeometry(1, 1, 1, 2, 2, 2).toNonIndexed(), p = g.getAttribute('position')
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i)
    // (a corner moves the same way in every face it belongs to)
    const r = makeRng(Math.round((x * 2 + 1) * 2 + (y * 2 + 1) * 20 + (z * 2 + 1) * 200) + 3)
    const k = 1 - (Math.abs(x) + Math.abs(y) + Math.abs(z) > 0.8 ? r() * 0.38 : 0)
    p.setXYZ(i, x * k, y * k, z * k)
  }
  g.computeVertexNormals()
  return g
}
