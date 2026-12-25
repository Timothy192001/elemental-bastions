// The living citizens on screen: one instanced draw call per trade, posed on the processor, shaped on the graphics card.
import * as THREE from 'three'
import type { FactionId } from '../../core/index.ts'
import { CitizensBrain, placeWaypoints, type Mind } from './brain.ts'
import { buildCitizen, buildProp, type PropKind } from './body.ts'
import { CITIZEN_THEMES, SLOT, SLOTS, outfitFor, propOutfit, type CitizenTheme, type Outfit } from './look.ts'
import { TEXELS, citizenDepthMaterial, citizenMaterial, crewTexture, surfaceTexture } from './material.ts'
import { SMITH, poseOf, strokesBy, type Doing, type Going } from './poses.ts'
import { BONES, RigSolver, newCloth, newPose, type Cloth, type Pose } from './rig.ts'
import { PEOPLE, PeopleView } from './view.ts'
import { CITIZEN_ROLES, type Citizen, type CitizenRole, type CitizenWaypoint, type PlanePoint } from './types.ts'

export interface LivingCitizensOptions {
  faction: FactionId
  waypoints: readonly CitizenWaypoint[]
  /** Any whole number; the same one always gives the same people doing the same things. */
  seed: number
  maxCount: number
  /** Other dyes or another weapon than the faction's own. */
  theme?: Partial<CitizenTheme>
  /** Sets the whole district down somewhere else, turned by `yaw`. `playerPos` stays in the world. */
  origin?: { x: number; z: number; yaw?: number }
  /** `low` for phones: about half the triangles and smaller surface textures. */
  quality?: 'low' | 'high'
  /** Height of the ground (m). */
  groundAt?: (x: number, z: number) => number
  /** True where nobody may stand; keeps sidesteps out of walls. */
  blocked?: (x: number, z: number) => boolean
  castShadow?: boolean
  /** Anvils and tables at the workers' places. False if the district draws its own (or `prop: false` on a waypoint). */
  workProps?: boolean
  /** Each time a hammer lands, at the glowing bar: for a sound, a light or the game's own particles. */
  onSpark?: (x: number, y: number, z: number, citizen: Citizen) => void
  /** The module's own small spray of sparks (on unless set to false). */
  sparks?: boolean
}

export interface CitizenCollider {
  kind: 'citizen' | PropKind
  x: number
  z: number
  radius: number
}

export interface LivingCitizensSystem {
  /** Add this to the scene. */
  readonly group: THREE.Group
  readonly citizens: readonly Citizen[]
  /** Every frame, seconds. `playerPos` in the world (a Vector3 will do), or null when nobody is about. */
  update(dt: number, playerPos: PlanePoint | null): void
  /** The nearest citizen within reach: for a "talk" prompt. */
  nearest(at: PlanePoint, reach?: number): Citizen | null
  /** Keeps a citizen standing with the player while a talk is open. */
  hold(id: number, on: boolean): void
  /** Circles the player should not walk through. The list is filled anew at each call; do not keep it. */
  colliders(): readonly CitizenCollider[]
  info(): { citizens: number; draws: number; triangles: number }
  dispose(): void
}

/** Beyond this from the player a figure is posed every third frame (`PEOPLE.every`); it still moves every frame. */
const NEAR = 26
/** How far from the player a figure turns into its light version (m; a metre and a half of slack). */
const DISTANT = { low: 11, high: 19 } as const
const SPARKS = 72

interface Crew {
  mesh: THREE.InstancedMesh
  /** the same people from further off; shares the texture, and nobody is in both */
  far: THREE.InstancedMesh | null
  data: Float32Array
  texture: THREE.DataTexture
  people: Mind[]
}

interface Figure {
  mind: Mind
  outfit: Outfit
  crew: Crew
  row: number
  pose: Pose
  /** what the last pose was off by when the activity changed, dying away */
  gap: Pose
  gapT: number
  shown: Pose
  doing: string
  doingT: number
  cloth: Cloth
  strokes: number
  far: boolean
  /** time since the last pose */
  owed: number
  /** left out of the last picture, so its pose is an old one */
  away: boolean
}

const BLEND = 0.5

export function createLivingCitizensSystem(o: LivingCitizensOptions): LivingCitizensSystem {
  return new LivingCitizens(o)
}

class LivingCitizens implements LivingCitizensSystem {
  readonly group = new THREE.Group()
  private brain: CitizensBrain
  private crews: Crew[] = []
  private figures: Figure[] = []
  private props: CitizenCollider[] = []
  private solver = new RigSolver()
  private surface: THREE.DataArrayTexture
  private groundAt: (x: number, z: number) => number
  private sparks: Sparks | null
  private frame = 0
  private view = new PeopleView()
  private hoops: CitizenCollider[] = []
  private gone = false

  private o: LivingCitizensOptions

  constructor(o: LivingCitizensOptions) {
    this.o = o
    this.group.name = 'living-citizens'
    const theme: CitizenTheme = { ...CITIZEN_THEMES[o.faction], ...o.theme }
    const waypoints = o.origin ? placeWaypoints(o.waypoints, o.origin) : o.waypoints
    this.brain = new CitizensBrain({ waypoints, seed: o.seed, maxCount: o.maxCount, ...(o.blocked ? { blocked: o.blocked } : {}) })
    this.groundAt = o.groundAt ?? (() => 0)
    const fine = o.quality !== 'low'
    this.surface = surfaceTexture(fine ? 256 : 128)
    for (const role of CITIZEN_ROLES) this.crew(role, theme, fine)
    if (o.workProps !== false) {
      this.stand('anvil', 'smith', SMITH.bar[2], theme, waypoints)
      this.stand('table', 'merchant', 0.74, theme, waypoints)
    }
    this.sparks = o.sparks === false || !this.brain.minds.some((m) => m.role === 'smith') ? null : new Sparks(this.group)
    this.draw(0, null)
  }

  get citizens(): readonly Citizen[] {
    return this.brain.minds
  }

  update(dt: number, playerPos: PlanePoint | null): void {
    if (this.gone || !(dt > 0)) return
    this.brain.update(dt, playerPos)
    this.draw(dt, playerPos)
    this.sparks?.update(Math.min(dt, 0.1))
  }

  nearest(at: PlanePoint, reach = 2.1): Citizen | null {
    let best: Citizen | null = null, far = reach
    for (const m of this.brain.minds) {
      const d = Math.hypot(m.x - at.x, m.z - at.z)
      if (d > far) continue
      far = d
      best = m
    }
    return best
  }

  hold(id: number, on: boolean): void {
    this.brain.hold(id, on)
  }

  colliders(): readonly CitizenCollider[] {
    const { minds } = this.brain
    while (this.hoops.length < minds.length) this.hoops.push({ kind: 'citizen', x: 0, z: 0, radius: 0.32 })
    minds.forEach((m, i) => {
      this.hoops[i].x = m.x
      this.hoops[i].z = m.z
    })
    return [...this.hoops, ...this.props]
  }

  info(): { citizens: number; draws: number; triangles: number } {
    let draws = 0, triangles = 0
    this.group.traverse((c) => {
      if (!(c instanceof THREE.InstancedMesh) || !c.visible) return
      draws++
      triangles += ((c.geometry.index?.count ?? 0) / 3) * c.count
    })
    return { citizens: this.brain.minds.length, draws: draws + (this.sparks ? 1 : 0), triangles }
  }

  dispose(): void {
    if (this.gone) return
    this.gone = true
    for (const c of this.crews) {
      for (const mesh of [c.mesh, c.far]) {
        if (!mesh) continue
        mesh.geometry.dispose()
        ;(mesh.material as THREE.Material).dispose()
        mesh.customDepthMaterial?.dispose()
        mesh.dispose()
      }
      c.texture.dispose()
    }
    this.sparks?.dispose()
    this.surface.dispose()
    this.group.clear()
    this.group.removeFromParent()
  }

  // --- building

  private mesh(geometry: THREE.BufferGeometry, rows: number): Crew {
    const texture = crewTexture(rows)
    const mesh = this.instanced(geometry, rows, texture)
    const crew: Crew = { mesh, far: null, texture, data: texture.image.data as unknown as Float32Array, people: [] }
    this.crews.push(crew)
    return crew
  }

  private instanced(geometry: THREE.BufferGeometry, rows: number, texture: THREE.DataTexture): THREE.InstancedMesh {
    // Which row of the texture each instance wears.
    geometry.setAttribute('aRow', new THREE.InstancedBufferAttribute(Float32Array.from({ length: rows }, (_, i) => i), 1))
    const mesh = new THREE.InstancedMesh(geometry, citizenMaterial(texture, this.surface), rows)
    mesh.customDepthMaterial = citizenDepthMaterial(texture)
    mesh.castShadow = this.o.castShadow !== false
    mesh.receiveShadow = true
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
    mesh.boundingSphere = new THREE.Sphere()
    this.group.add(mesh)
    return mesh
  }

  private crew(role: CitizenRole, theme: CitizenTheme, fine: boolean): void {
    const people = this.brain.minds.filter((m) => m.role === role)
    if (!people.length) return
    const crew = this.mesh(buildCitizen(role, theme, fine), people.length)
    crew.mesh.name = `citizens-${role}`
    crew.people = people
    crew.far = this.instanced(buildCitizen(role, theme, false, true), people.length, crew.texture)
    crew.far.name = `citizens-${role}-far`
    if (!fine) crew.far.castShadow = false
    people.forEach((mind, row) => {
      const outfit = outfitFor(this.o.faction, this.o.seed, role, mind.id, theme)
      dye(crew.data, row, outfit)
      this.figures.push({
        mind, outfit, crew, row, pose: newPose(), gap: newPose(), gapT: BLEND, shown: newPose(), doing: '', doingT: 0,
        cloth: newCloth(outfit.shown[SLOT.longRobe] && (role === 'merchant' || role === 'villager')), strokes: 0, far: false, owed: 0, away: false,
      })
    })
  }

  private stand(kind: PropKind, role: CitizenRole, ahead: number, theme: CitizenTheme, waypoints: readonly CitizenWaypoint[]): void {
    const at = waypoints.filter((w) => w.role === role && w.activity === 'work' && w.yaw !== undefined && w.prop !== false)
    if (!at.length) return
    const crew = this.mesh(buildProp(kind), at.length), m = new THREE.Matrix4(), outfit = propOutfit(this.o.faction, theme)
    crew.mesh.name = `citizens-${kind}`
    crew.mesh.instanceMatrix.setUsage(THREE.StaticDrawUsage)
    at.forEach((w, row) => {
      const s = Math.sin(w.yaw!), c = Math.cos(w.yaw!), x = w.x + s * ahead, z = w.z + c * ahead
      crew.mesh.setMatrixAt(row, m.makeRotationY(w.yaw!).setPosition(x, this.groundAt(x, z), z))
      dye(crew.data, row, outfit)
      for (let b = 0; b < BONES.length; b++) for (let i = 0; i < 3; i++) crew.data[(row * TEXELS + b * 3 + i) * 4 + i] = 1
      if (kind === 'anvil') this.props.push({ kind, x, z, radius: 0.3 })
      else for (const k of [-0.55, 0, 0.55]) this.props.push({ kind, x: x + c * k, z: z - s * k, radius: 0.36 })
    })
    crew.mesh.computeBoundingSphere()
  }

  // --- each frame

  private draw(dt: number, player: PlanePoint | null): void {
    this.frame++
    const light = DISTANT[this.o.quality === 'low' ? 'low' : 'high']
    for (const c of this.crews) if (c.far) c.mesh.count = c.far.count = 0
    // (a city with shadows draws everybody: a shadow is seen of somebody who is not)
    const some = this.o.quality === 'low' && dt > 0 && this.view.look(this.group)
    for (const f of this.figures) {
      f.owed += dt
      const m = f.mind, away = player ? Math.hypot(m.x - player.x, m.z - player.z) : 0, far = away > NEAR
      f.far = away > (f.far ? light - 1.5 : light)
      const ground = this.groundAt(m.x, m.z), was = f.away
      f.away = some && !this.view.has(m.x, ground, m.z)
      // (a smith is heard behind one's back too: the hammer falls as he is posed)
      if (f.away && m.role !== 'smith') continue
      if (dt === 0 || !far || was || (this.frame + m.id) % PEOPLE.every === 0) {
        this.pose(f, f.owed)
        f.owed = 0
        f.crew.texture.needsUpdate = true
      }
      if (f.away) continue
      const mesh = f.far ? f.crew.far! : f.crew.mesh, i = mesh.count++
      ;(mesh.geometry.attributes.aRow.array as Float32Array)[i] = f.row
      const e = mesh.instanceMatrix.array as Float32Array, at = i * 16, s = Math.sin(m.yaw), c = Math.cos(m.yaw)
      const { breadth: b, height: h } = f.outfit
      e[at] = c * b
      e[at + 1] = 0
      e[at + 2] = -s * b
      e[at + 4] = 0
      e[at + 5] = h
      e[at + 6] = 0
      e[at + 8] = s * h
      e[at + 9] = 0
      e[at + 10] = c * h
      e[at + 12] = m.x
      e[at + 13] = ground
      e[at + 14] = m.z
      e[at + 15] = 1
    }
    for (const c of this.crews) if (c.far) for (const mesh of [c.mesh, c.far]) {
      mesh.visible = mesh.count > 0
      if (!mesh.visible) continue
      mesh.instanceMatrix.needsUpdate = true
      mesh.geometry.attributes.aRow.needsUpdate = true
      surround(mesh)
    }
  }

  private pose(f: Figure, dt: number): void {
    const m = f.mind
    // The activity as the body knows it; a change of it flows over instead of jumping.
    const doing = m.attending ? 'attend' : m.state
    if (doing !== f.doing) {
      if (f.doing) {
        for (let i = 0; i < f.gap.length; i++) f.gap[i] = f.shown[i]
        f.gapT = 0
      }
      f.doing = doing
      f.doingT = 0
      f.strokes = 0
    } else f.doingT += dt
    const d: Doing = {
      role: m.role, t: f.doingT, clock: m.clock, manner: (m.id * 0.618034 + 0.31) % 1, speaking: m.speaking, basket: f.outfit.shown[SLOT.basket],
    }
    const s = Math.sin(m.yaw), c = Math.cos(m.yaw), v = m.speed || 1
    const g: Going = {
      state: m.state, attending: m.attending, speed: m.speed, walked: m.walked / f.outfit.height, along: (m.vx * s + m.vz * c) / v, across: (m.vx * c - m.vz * s) / v,
    }
    poseOf(f.pose, d, g)
    f.gapT += dt
    if (f.gapT < BLEND) {
      const k = f.gapT / BLEND, e = k * k * (3 - 2 * k)
      for (let i = 0; i < f.shown.length; i++) f.shown[i] = f.gap[i] + (f.pose[i] - f.gap[i]) * e
    } else f.shown.set(f.pose)
    this.solver.solve(f.shown, f.cloth, m.speed * Math.max(0, g.along), dt)
    this.solver.write(f.crew.data, f.row * TEXELS * 4)
    if (m.role !== 'smith' || m.state !== 'work' || m.attending) return
    const n = strokesBy(f.doingT)
    if (n > f.strokes) {
      const x = m.x + s * SMITH.bar[2], z = m.z + c * SMITH.bar[2], y = this.groundAt(m.x, m.z) + SMITH.bar[1]
      this.sparks?.burst(x, y, z)
      this.o.onSpark?.(x, y, z, m)
    }
    f.strokes = n
  }
}

/** Writes an outfit's dyes behind the bones of its row. */
function dye(data: Float32Array, row: number, outfit: Outfit): void {
  const c = new THREE.Color()
  for (let i = 0; i < SLOTS; i++) {
    c.setHex(outfit.color[i])
    data.set([c.r, c.g, c.b, outfit.shown[i] ? 1 : 0], (row * TEXELS + BONES.length * 3 + i) * 4)
  }
}

/** A sphere round everybody of a mesh, so a trade out of view is not drawn. */
function surround(mesh: THREE.InstancedMesh): void {
  const e = mesh.instanceMatrix.array, s = mesh.boundingSphere!
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity, z0 = Infinity, z1 = -Infinity
  for (let i = 0; i < mesh.count; i++) {
    const x = e[i * 16 + 12], y = e[i * 16 + 13], z = e[i * 16 + 14]
    x0 = Math.min(x0, x)
    x1 = Math.max(x1, x)
    y0 = Math.min(y0, y)
    y1 = Math.max(y1, y)
    z0 = Math.min(z0, z)
    z1 = Math.max(z1, z)
  }
  s.center.set((x0 + x1) / 2, (y0 + y1) / 2 + 1, (z0 + z1) / 2)
  s.radius = Math.hypot(x1 - x0, y1 - y0, z1 - z0) / 2 + 1.6
}

/** Hot scale off the anvil: short glowing streaks that fall and die. One draw call, none while nothing glows. */
class Sparks {
  private mesh: THREE.LineSegments
  private pos = new Float32Array(SPARKS * 6)
  private col = new Float32Array(SPARKS * 6)
  /** x y z vx vy vz age life floor */
  private live = new Float32Array(SPARKS * 9)
  private next = 0

  constructor(parent: THREE.Object3D) {
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage))
    g.setAttribute('color', new THREE.BufferAttribute(this.col, 3).setUsage(THREE.DynamicDrawUsage))
    this.mesh = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ vertexColors: true, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, toneMapped: false }))
    this.mesh.frustumCulled = false
    this.mesh.visible = false
    this.mesh.name = 'citizens-sparks'
    parent.add(this.mesh)
  }

  burst(x: number, y: number, z: number): void {
    for (let i = 0; i < 14; i++) {
      const n = this.next++, at = (n % SPARKS) * 9
      // Spread by the golden angle: even, and the same every time.
      const a = n * 2.39996, k = (n * 0.754877) % 1, v = 0.9 + k * 2.1
      this.live.set([x, y, z, Math.cos(a) * v, 0.6 + ((n * 0.569841) % 1) * 2.2, Math.sin(a) * v, 0, 0.22 + k * 0.36, y - SMITH.bar[1]], at)
    }
    this.mesh.visible = true
  }

  update(dt: number): void {
    if (!this.mesh.visible) return
    let any = false
    const L = this.live
    for (let i = 0; i < SPARKS; i++) {
      const a = i * 9, o = i * 6
      const left = 1 - L[a + 6] / (L[a + 7] || 1)
      if (L[a + 7] === 0 || left <= 0) {
        this.col.fill(0, o, o + 6)
        continue
      }
      any = true
      L[a + 6] += dt
      L[a + 4] -= 9.8 * dt
      for (let k = 0; k < 3; k++) {
        L[a + k] += L[a + 3 + k] * dt
        this.pos[o + k] = L[a + k]
        this.pos[o + 3 + k] = L[a + k] - L[a + 3 + k] * 0.022
      }
      if (L[a + 1] < L[a + 8] + 0.01 && L[a + 4] < 0) L[a + 4] *= -0.35
      // White-hot to red.
      this.col.set([2.6 * left, 1.7 * left * left, 0.7 * left * left * left, 0.7 * left, 0.25 * left * left, 0], o)
    }
    this.mesh.visible = any
    this.mesh.geometry.attributes.position.needsUpdate = true
    this.mesh.geometry.attributes.color.needsUpdate = true
  }

  dispose(): void {
    this.mesh.geometry.dispose()
    ;(this.mesh.material as THREE.Material).dispose()
  }
}
