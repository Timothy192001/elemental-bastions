// The sculpted War Gates of one walkable city, one for each of its two walled views. The doors hang on the gate's own
// hinges and swing with them; the plain leaves and the plain portcullis are hidden while these are there.
import * as THREE from 'three'
import { makeRng } from '../../bases/core/index.ts'
import { measureGate, type GateColliders } from '../../bases/city-expansion/faction-emblem-banners-3d/index.ts'
import type { CityWorld } from '../../bases/integration/city-details/city.ts'
import { CITY_QUALITY } from '../../bases/integration/city-details/plan.ts'
import type { BaseCollider } from '../../bases/walker/index.ts'
import { drawAlcove } from './alcoves.ts'
import { drawArch } from './arch.ts'
import { drawBrazier, flameMatrix, flameSheets } from './braziers.ts'
import { drawLeaf } from './doors.ts'
import { drawGrate, raisedTo, ratchet, stepGrate, type GrateState } from './grate.ts'
import { ALCOVE, BRAZIER, GRATE } from './looks.ts'
import { Sculptor, type Slot, type V3 } from './sculpt.ts'

export type World = Pick<CityWorld, 'scene' | 'plan' | 'quality' | 'view' | 'colliders' | 'update' | 'dispose' | 'onColliders'>

/** Its own parts that no method hands out. */
interface Inside {
  districts: Partial<Record<string, { walls: { group: THREE.Object3D; colliders: GateColliders } | null }>>
}

interface Gate {
  group: THREE.Group
  hinge: THREE.Object3D
  grate: THREE.Mesh
  raised: number
  state: GrateState
  flames: THREE.InstancedMesh
  solids: BaseCollider[]
}

const VIEWS = ['outpost', 'city'] as const
/** The gate's own materials, by the slot of ours that wears them. */
const WORN: Readonly<Record<Exclude<Slot, 'metal'> | 'flame', string>> = { timber: 'fort-timber', stone: 'fort-dressed', glow: 'fort-glow', flame: 'fort-flame' }
const M = new THREE.Matrix4()

/** Forged iron and cast bronze: the colour is in the corners, the hammer's dents in a small picture. */
function metalMaterial(seed: number): { material: THREE.MeshStandardMaterial; dents: THREE.DataTexture } {
  const n = 64
  const rnd = makeRng(seed)
  const high = new Float32Array(n * n)
  for (let k = 0; k < 90; k++) {
    const [x, y, r, deep] = [rnd() * n, rnd() * n, 4 + rnd() * 6, 0.4 + rnd() * 0.6]
    for (let j = -10; j <= 10; j++) for (let i = -10; i <= 10; i++) {
      const [px, py] = [Math.floor(x) + i, Math.floor(y) + j]
      const d = Math.hypot(px - x, py - y) / r
      if (d < 1) high[((py + n) % n) * n + ((px + n) % n)] -= deep * (1 - d * d)
    }
  }
  const data = new Uint8Array(n * n * 4)
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const dx = high[y * n + ((x + 1) % n)] - high[y * n + ((x + n - 1) % n)]
    const dy = high[((y + 1) % n) * n + x] - high[((y + n - 1) % n) * n + x]
    const l = Math.hypot(dx, dy, 1.6)
    data.set([128 - (dx / l) * 127, 128 - (dy / l) * 127, 128 + (1.6 / l) * 127, 255], (y * n + x) * 4)
  }
  const dents = new THREE.DataTexture(data, n, n)
  dents.wrapS = dents.wrapT = THREE.RepeatWrapping
  dents.magFilter = THREE.LinearFilter
  dents.minFilter = THREE.LinearMipmapLinearFilter
  dents.generateMipmaps = true
  dents.needsUpdate = true
  const material = new THREE.MeshStandardMaterial({ name: 'sculpted-gate-metal', vertexColors: true, metalness: 0.72, roughness: 0.46, normalMap: dents, normalScale: new THREE.Vector2(0.55, 0.55) })
  return { material, dents }
}

export class SculptedGates {
  private readonly world: World
  private readonly calm: boolean
  private readonly ended: () => void
  private readonly gates = new Map<string, Gate>()
  private readonly metal: ReturnType<typeof metalMaterial>
  private readonly owned: { dispose(): void }[] = []
  private readonly hidden: THREE.Object3D[] = []
  private readonly undo: (() => void)[] = []
  private view: string
  private time = 0
  private gone = false

  /** `ended`: told once when it is over, also when the city itself goes. */
  constructor(world: World, calm: boolean, ended: () => void = () => undefined) {
    this.world = world
    this.calm = calm
    this.ended = ended
    this.view = world.view
    this.metal = metalMaterial(world.plan.seed)
    this.owned.push(this.metal.material, this.metal.dents)
    try {
      for (const view of VIEWS) this.raise(view)
      if (!this.gates.size) throw new Error('no War Gate in this city')
    } catch (e) {
      this.clear()
      throw e
    }
    this.follow()
  }

  private raise(view: (typeof VIEWS)[number]): void {
    const { faction, seed } = this.world.plan
    const walls = (this.world as unknown as Inside).districts[view]?.walls
    if (!walls) return
    const find = (name: string): THREE.Object3D => {
      const o = walls.group.getObjectByName(name)
      if (!o) throw new Error(`no ${name}`)
      return o
    }
    const hinges = [find('war-gate-leaf-left'), find('war-gate-leaf-right')] as const
    const slot = find('war-gate-portcullis')
    const worn = new Map<string, THREE.Material>()
    walls.group.traverse((o) => {
      if (o instanceof THREE.Mesh && !Array.isArray(o.material)) worn.set(o.material.name, o.material)
    })
    const wear = (s: Slot | 'flame'): THREE.Material => {
      const m = s === 'metal' ? this.metal.material : worn.get(WORN[s])
      if (!m) throw new Error(`the War Gate wears no ${s}`)
      return m
    }
    const lite = this.world.quality === 'low'
    const { shadows } = CITY_QUALITY[this.world.quality]
    const hang = (s: Sculptor, onto: THREE.Object3D, name: string, cast: readonly Slot[]): THREE.Mesh[] =>
      [...s.done()].map(([kind, geometry]) => {
        const mesh = new THREE.Mesh(geometry, wear(kind))
        mesh.name = `sculpted-gate:${name}-${kind}`
        mesh.castShadow = shadows && cast.includes(kind)
        mesh.receiveShadow = kind !== 'glow'
        this.owned.push(geometry)
        onto.add(mesh)
        return mesh
      })

    const frame = measureGate(walls.colliders)
    const rnd = makeRng(seed * 7919 + (view === 'city' ? 5 : 3))
    const plain = [...hinges.flatMap((h) => [...h.children]), ...slot.children].filter((o) => o.visible)

    const leaf = { width: Math.abs(hinges[0].position.x - frame.x), height: frame.crown + 0.2 }
    for (const [i, h] of hinges.entries()) {
      const s = new Sculptor(lite)
      drawLeaf(s, faction, i ? 1 : -1, leaf, rnd)
      hang(s, h, 'door', ['timber'])
    }

    const group = new THREE.Group()
    group.name = `sculpted-gate-${view}`
    group.position.set(frame.x, 0, frame.outerZ)
    const raised = raisedTo(frame.crown, frame.deck)
    const iron = new Sculptor(lite)
    drawGrate(iron, faction, frame.half, raised + 0.1)
    const [grate] = hang(iron, group, 'portcullis', ['metal'])
    grate.position.z = -GRATE.behind

    const still = new Sculptor(lite)
    drawArch(still, faction, frame, rnd)
    for (const k of [-1, 1]) {
      still.at([k * ALCOVE.x, 0, 0], () => drawAlcove(still, faction))
      still.at([k * BRAZIER.x, 0, BRAZIER.z], () => drawBrazier(still, faction))
    }
    hang(still, group, 'still', ['stone', 'metal'])

    const sheets = flameSheets()
    const flames = new THREE.InstancedMesh(sheets, wear('flame'), 2)
    flames.name = 'sculpted-gate:flames'
    for (const i of [0, 1]) flames.setColorAt(i, new THREE.Color(1, 1, 1))
    this.owned.push(sheets, flames)
    group.add(flames)

    const box = (x: number, z0: number, z1: number, half: number, height: number): BaseCollider => ({ kind: 'box', minX: frame.x + x - half, maxX: frame.x + x + half, minZ: frame.outerZ + z0, maxZ: frame.outerZ + z1, height })
    const solids = [-1, 1].flatMap((k) => [
      box(k * ALCOVE.x, ALCOVE.back, ALCOVE.front + 0.1, ALCOVE.half + 0.08, ALCOVE.height + 0.8),
      box(k * BRAZIER.x, BRAZIER.z - BRAZIER.half, BRAZIER.z + BRAZIER.half, BRAZIER.half, BRAZIER.top),
    ])

    for (const o of plain) o.visible = false
    this.hidden.push(...plain)
    // beside the walls, in their own view's group: it is shown and hidden with them
    ;(walls.group.parent ?? this.world.scene).add(group)
    const shut = hinges[0].rotation.y === 0
    const gate: Gate = { group, hinge: hinges[0], grate, raised, state: { up: shut ? 0 : 1, shut: 0 }, flames, solids }
    this.gates.set(view, gate)
    this.pose(gate)
    flames.computeBoundingSphere()
    if (flames.boundingSphere) flames.boundingSphere.radius += 1
  }

  private pose(g: Gate): void {
    g.grate.position.y = 0.06 + (g.raised - 0.06) * ratchet(g.state.up, this.calm)
    for (let i = 0; i < 2; i++) {
      FIRE[0] = i ? BRAZIER.x : -BRAZIER.x
      g.flames.setMatrixAt(i, flameMatrix(M, this.time, i, FIRE, BRAZIER.flame, this.calm))
    }
    g.flames.instanceMatrix.needsUpdate = true
  }

  /** Once a frame, after the city has moved its doors. Allocates nothing. */
  private step(dt: number): void {
    this.time += dt
    const g = this.gates.get(this.world.view)
    if (this.world.view !== this.view) {
      this.view = this.world.view
      // (another wall, whose doors may stand open already)
      if (g) g.state.up = g.hinge.rotation.y > 0 ? 1 : 0
    }
    if (!g) return
    stepGrate(g.state, g.hinge.rotation.y, dt)
    this.pose(g)
  }

  private follow(): void {
    const { world } = this
    const { update, dispose, colliders } = world
    const steps: World['update'] = (dt, player, camera, renderer) => {
      update.call(world, dt, player, camera, renderer)
      if (!this.gone) this.step(dt)
    }
    const solid: World['colliders'] = () => [...colliders.call(world), ...(this.gone ? [] : this.gates.get(world.view)?.solids ?? [])]
    const ends: World['dispose'] = () => {
      this.end(false)
      dispose.call(world)
    }
    Object.assign(world, { update: steps, dispose: ends, colliders: solid })
    this.undo.push(() => {
      // (whoever wrapped them after this keeps them: ours only pass on from here)
      if (world.update === steps) world.update = update
      if (world.dispose === ends) world.dispose = dispose
      if (world.colliders === solid) world.colliders = colliders
    })
  }

  info() {
    const g = this.gates.get(this.world.view)
    return { view: this.world.view, up: g?.state.up ?? 1, grate: g?.grate.position.y ?? 0, gates: this.gates.size }
  }

  /** The city goes on, its plain gate back in place and the ground free again. */
  dispose(): void {
    this.end(true)
  }

  private end(tell: boolean): void {
    if (this.gone) return
    this.clear()
    this.ended()
    if (tell) this.world.onColliders?.()
  }

  private clear(): void {
    this.gone = true
    for (const off of this.undo.splice(0)) off()
    for (const o of this.hidden.splice(0)) o.visible = true
    for (const view of VIEWS) {
      const walls = (this.world as unknown as Inside).districts[view]?.walls
      const ours: THREE.Object3D[] = []
      walls?.group.traverse((o) => {
        if (o.name.startsWith('sculpted-gate:')) ours.push(o)
      })
      for (const o of ours) o.removeFromParent()
      this.gates.get(view)?.group.removeFromParent()
    }
    this.gates.clear()
    for (const o of this.owned.splice(0)) o.dispose()
  }
}

const FIRE: [number, number, number] & V3 = [0, BRAZIER.bowl + 0.12, BRAZIER.z]
