// Scaffolding round a building, dust, courses of stone flying into place, and the new building rising inside them.
//
// Three instanced meshes whatever is being built. Nothing is made while it plays but the plan of a site when it begins;
// the materials are there from the start, and no light is added, so no shader is compiled in the middle of a game.
import * as THREE from 'three'
import { FACTION_COLORS, makeRng, type FactionId } from '../../core/index.ts'
import { BASE_THEMES } from '../../layout/index.ts'
import { plumes } from '../../../game/plumes.ts'
import { dustBurst, dustRise, type DustCards, type DustSite } from './dust.ts'
import { BEATS, BUDGET, CAPACITY, partUp, planSite, poseBlock, remaining, riseShare, siteTimes, standing, type BlockPose, type EffectTier, type SiteBox, type SitePlan } from './plan.ts'

/** A building being worked on. */
export interface UpgradeSite extends SiteBox {
  x: number
  z: number
  /** The ground's height there; `ground` of the options if left out. */
  y?: number
  /** The way it faces: 0 looks along +z. Default 0. */
  yaw?: number
  /** The building as it was: it sinks away and is left hidden (it stays the host's to throw away). */
  before?: THREE.Object3D
  /** The new one, standing where it belongs: it is hidden, then rises out of the ground to there. May be the same one. */
  after?: THREE.Object3D
}

export interface ScaffoldingOptions {
  ground?: (x: number, z: number) => number
  tier?: EffectTier
  /** Whether the parts throw shadows; never on low. */
  shadows?: boolean
  /** Where the dust is made: the game's own pool if left out, none with null. */
  cards?: DustCards | null
}

/** What happened in a tick, once each. */
export interface ScaffoldingEvents {
  /** The first site has reached its swap. */
  swapped: boolean
  /** Every building stands. */
  topped: boolean
  /** All the scaffolding is gone. */
  done: boolean
}

interface Job {
  plan: SitePlan
  dust: DustSite
  site: UpgradeSite
  start: number
  beat: number
  owed: { dust: number; accent: number }
  beforeY: number
  afterY: number
}

const UP = new THREE.Vector3(0, 1, 0)
const MATRIX = new THREE.Matrix4()
const SITE = new THREE.Matrix4()
const PLACE = new THREE.Vector3()
const WAY = new THREE.Vector3()
const SIZE = new THREE.Vector3()
const TURN = new THREE.Quaternion()
const EULER = new THREE.Euler(0, 0, 0, 'YXZ')
const COLOR = new THREE.Color()
const NOTHING = new THREE.Matrix4().makeScale(0, 0, 0)
const POSE: BlockPose = { x: 0, y: 0, z: 0, yaw: 0, tumble: 0, scale: 0 }
const TIMBER = [new THREE.Color(0x8a6238), new THREE.Color(0xb98d58)] as const
const BOARD = [new THREE.Color(0x9c7a50), new THREE.Color(0xc9a878)] as const
const ROPE = new THREE.Color(0xcdb98c)

/** A small tiling picture made here: long grain for timber, speckle and chisel marks for stone. */
function grain(kind: 'wood' | 'stone'): THREE.DataTexture {
  const n = 64
  const r = makeRng(kind === 'wood' ? 11 : 23)
  const data = new Uint8Array(n * n * 4)
  const streak = Array.from({ length: n }, () => r())
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      const wave = Math.round(1.4 * Math.sin((y / n) * Math.PI * 2 + x * 0.3))
      const v = kind === 'wood'
        ? 0.74 + 0.2 * streak[(x + wave + n) % n] + 0.06 * r()
        : 0.72 + 0.18 * r() + 0.1 * Math.sin(((x + y * 2) / n) * Math.PI * 12) * streak[y]
      const o = (y * n + x) * 4
      data[o] = data[o + 1] = data[o + 2] = Math.round(Math.min(1, v) * 255)
      data[o + 3] = 255
    }
  const t = new THREE.DataTexture(data, n, n)
  t.wrapS = t.wrapT = THREE.RepeatWrapping
  t.colorSpace = THREE.SRGBColorSpace
  t.magFilter = THREE.LinearFilter
  t.minFilter = THREE.LinearMipmapLinearFilter
  t.generateMipmaps = true
  t.needsUpdate = true
  return t
}

/** A dressed block, 1 m each way, its edges taken off. */
function dressedBlock(): THREE.BufferGeometry {
  const s = 0.5, c = 0.44
  const shape = new THREE.Shape([[-c, -s], [c, -s], [s, -c], [s, c], [c, s], [-c, s], [-s, c], [-s, -c]].map(([x, y]) => new THREE.Vector2(x, y)))
  const g = new THREE.ExtrudeGeometry(shape, { depth: 0.88, bevelEnabled: true, bevelThickness: 0.06, bevelSize: 0.06, bevelOffset: -0.06, bevelSegments: 1 })
  g.translate(0, 0, -0.44)
  return g
}

export class ScaffoldingEffect {
  readonly group = new THREE.Group()
  private readonly poles: THREE.InstancedMesh
  private readonly planks: THREE.InstancedMesh
  private readonly blocks: THREE.InstancedMesh
  private readonly skins: readonly THREE.DataTexture[]
  private readonly ground: (x: number, z: number) => number
  private readonly cards: DustCards | null | undefined
  private tier: EffectTier
  private readonly shadows: boolean
  private jobs: Job[] = []
  private faction: FactionId = 'stone'
  private clock = 0
  private each = 1
  private seed = 1

  constructor(scene: THREE.Object3D, options: ScaffoldingOptions = {}) {
    this.ground = options.ground ?? (() => 0)
    this.cards = options.cards
    this.tier = options.tier ?? 'high'
    this.shadows = options.shadows ?? true
    const wood = grain('wood')
    const stone = grain('stone')
    this.skins = [wood, stone]
    const pole = new THREE.CylinderGeometry(1, 1, 1, 7, 1).translate(0, 0.5, 0)
    const make = (g: THREE.BufferGeometry, m: THREE.Material, most: number, name: string): THREE.InstancedMesh => {
      const mesh = new THREE.InstancedMesh(g, m, most)
      mesh.name = name
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
      // (there from the start: a colour that came later would be another program)
      mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(most * 3).fill(1), 3)
      mesh.frustumCulled = false
      mesh.receiveShadow = true
      mesh.count = 0
      return mesh
    }
    this.poles = make(pole, new THREE.MeshStandardMaterial({ map: wood, roughness: 0.9 }), CAPACITY.poles, 'upgrade-poles')
    this.planks = make(new THREE.BoxGeometry(1, 0.05, 1), new THREE.MeshStandardMaterial({ map: wood, roughness: 0.88 }), CAPACITY.planks, 'upgrade-planks')
    this.blocks = make(dressedBlock(), new THREE.MeshStandardMaterial({ map: stone, roughness: 0.94 }), CAPACITY.blocks, 'upgrade-blocks')
    this.group.name = 'upgrade-scaffolding'
    this.group.add(this.poles, this.planks, this.blocks)
    this.setTier(this.tier)
    scene.add(this.group)
  }

  get busy(): boolean {
    return this.jobs.length > 0
  }

  /** From the next upgrade on. */
  setTier(tier: EffectTier): void {
    this.tier = tier
    for (const m of [this.poles, this.planks, this.blocks]) m.castShadow = this.shadows && tier !== 'low'
  }

  /**
   * Start work on these sites (the first few of them, by tier; the others are changed over at once). Whatever is under
   * way is brought to its end first. Returns the seconds between the first swap and the last stone.
   */
  begin(sites: readonly UpgradeSite[], faction: FactionId, seconds: number): number {
    this.finish()
    this.faction = faction
    this.clock = 0
    const chosen = sites.slice(0, BUDGET[this.tier].sites)
    const times = siteTimes(chosen.length, seconds)
    this.each = Math.max(0.05, times.each)
    this.jobs = chosen.map((site, i) => {
      const plan = planSite(site, this.tier, chosen.length, this.seed++)
      const y = site.y ?? this.ground(site.x, site.z)
      if (site.after && site.after !== site.before) site.after.visible = false
      return {
        plan, site, start: times.starts[i], beat: 0, owed: { dust: 0, accent: 0 },
        dust: { x: site.x, y, z: site.z, yaw: site.yaw ?? 0, box: plan.box },
        beforeY: site.before?.position.y ?? 0, afterY: site.after?.position.y ?? 0,
      }
    })
    for (const site of sites.slice(chosen.length)) settle(site)
    this.paint()
    this.draw()
    return (times.starts[chosen.length - 1] ?? 0) + this.each * (BEATS.topped - BEATS.swap)
  }

  update(dt: number): ScaffoldingEvents {
    const events: ScaffoldingEvents = { swapped: false, topped: false, done: false }
    if (!this.jobs.length) return events
    this.clock += dt
    const cards = this.cards === undefined ? plumes() : this.cards
    this.jobs.forEach((j, i) => {
      const t = (this.clock - j.start) / this.each
      const beat = (n: number, at: number): boolean => j.beat === n && t >= at && (j.beat++, true)
      if (beat(0, 0) && cards) dustBurst(cards, this.faction, j.dust, 'start')
      if (beat(1, BEATS.swap)) {
        if (cards) dustBurst(cards, this.faction, j.dust, 'swap')
        if (i === 0) events.swapped = true
      }
      if (cards && t > BEATS.swap && t < BEATS.topped) dustRise(cards, this.faction, j.dust, riseShare(t) * j.plan.box.height, dt, j.owed)
      if (beat(2, BEATS.topped)) {
        if (cards) dustBurst(cards, this.faction, j.dust, 'topped')
        if (i === this.jobs.length - 1) events.topped = true
      }
      if (beat(3, BEATS.strike + 0.06) && cards) dustBurst(cards, this.faction, j.dust, 'strike')
      this.move(j, t)
    })
    if (this.clock >= this.jobs[this.jobs.length - 1].start + this.each) {
      this.finish()
      events.done = true
    } else this.draw()
    return events
  }

  /** Everything as it will be, at once: scaffolding gone, old buildings hidden, new ones in their places. */
  finish(): void {
    for (const j of this.jobs) {
      if (j.site.before) lift(j.site.before, j.beforeY)
      if (j.site.after) lift(j.site.after, j.afterY)
      settle(j.site)
    }
    this.jobs = []
    this.poles.count = this.planks.count = this.blocks.count = 0
  }

  info(): { sites: number; poles: number; planks: number; blocks: number } {
    return { sites: this.jobs.length, poles: this.poles.count, planks: this.planks.count, blocks: this.blocks.count }
  }

  dispose(): void {
    this.finish()
    this.group.removeFromParent()
    for (const m of [this.poles, this.planks, this.blocks]) {
      m.geometry.dispose()
      ;(m.material as THREE.Material).dispose()
      m.dispose()
    }
    for (const t of this.skins) t.dispose()
  }

  private move(j: Job, t: number): void {
    const { before, after } = j.site
    const down = j.plan.box.height + 0.4
    if (before) {
      const k = remaining(t)
      lift(before, j.beforeY - down * (1 - k))
      if (k <= 0) before.visible = false
    }
    if (after && t >= BEATS.swap) {
      after.visible = true
      lift(after, j.afterY - down * (1 - standing(t)))
    }
  }

  /** The colours of all the parts, once a job. */
  private paint(): void {
    const wall = new THREE.Color(BASE_THEMES[this.faction].palette.wall)
    const trim = new THREE.Color(FACTION_COLORS[this.faction].main)
    let p = 0, b = 0, k = 0
    for (const { plan } of this.jobs) {
      for (const q of plan.poles) this.poles.setColorAt(p++, q.tone < 0 ? ROPE : COLOR.lerpColors(TIMBER[0], TIMBER[1], q.tone))
      for (const q of plan.planks) this.planks.setColorAt(b++, COLOR.lerpColors(BOARD[0], BOARD[1], q.tone))
      for (const q of plan.blocks) {
        COLOR.copy(wall).multiplyScalar(0.86 + q.tone * 0.5)
        // here and there one in the faction's own colour
        if (q.tone > 0.94) COLOR.lerp(trim, 0.45)
        this.blocks.setColorAt(k++, COLOR)
      }
    }
    for (const m of [this.poles, this.planks, this.blocks]) m.instanceColor!.needsUpdate = true
  }

  private draw(): void {
    let p = 0, b = 0, k = 0
    for (const j of this.jobs) {
      const t = (this.clock - j.start) / this.each
      SITE.makeRotationY(j.dust.yaw).setPosition(j.dust.x, j.dust.y, j.dust.z)
      for (const q of j.plan.poles) {
        const { up, falling } = partUp(q.at, t)
        if (up <= 0.001) {
          this.poles.setMatrixAt(p++, NOTHING)
          continue
        }
        WAY.set(q.bx - q.ax, q.by - q.ay, q.bz - q.az)
        const long = WAY.length()
        TURN.setFromUnitVectors(UP, WAY.divideScalar(long))
        PLACE.set(q.ax, q.ay, q.az)
        // it grows from its foot, and comes down whole, thinning out as it goes
        if (falling) PLACE.y -= (1 - up) * 1.3
        const r = q.r * (falling ? up : Math.min(1, up * 1.6))
        SIZE.set(r, long * (falling ? 0.4 + 0.6 * up : up), r)
        this.poles.setMatrixAt(p++, MATRIX.compose(PLACE, TURN, SIZE).premultiply(SITE))
      }
      for (const q of j.plan.planks) {
        const { up, falling } = partUp(q.at, t)
        if (up <= 0.001) {
          this.planks.setMatrixAt(b++, NOTHING)
          continue
        }
        // dropped into place from above; tipped off at the end
        TURN.setFromEuler(EULER.set(falling ? (1 - up) * 0.9 : 0, q.yaw, 0))
        PLACE.set(q.x, q.y + (falling ? -(1 - up) * 1.6 : Math.max(0, 1 - up) * 0.9), q.z)
        const s = Math.min(1, up * 1.5)
        SIZE.set(q.length * s, 1, q.width * s)
        this.planks.setMatrixAt(b++, MATRIX.compose(PLACE, TURN, SIZE).premultiply(SITE))
      }
      for (const q of j.plan.blocks) {
        const o = poseBlock(q, t, POSE)
        if (o.scale <= 0.001) {
          this.blocks.setMatrixAt(k++, NOTHING)
          continue
        }
        TURN.setFromEuler(EULER.set(o.tumble, o.yaw, o.tumble * 0.6))
        PLACE.set(o.x, o.y, o.z)
        SIZE.set(q.length, q.high, q.deep).multiplyScalar(o.scale)
        this.blocks.setMatrixAt(k++, MATRIX.compose(PLACE, TURN, SIZE).premultiply(SITE))
      }
    }
    this.poles.count = p
    this.planks.count = b
    this.blocks.count = k
    for (const m of [this.poles, this.planks, this.blocks]) m.instanceMatrix.needsUpdate = true
  }
}

function lift(o: THREE.Object3D, y: number): void {
  o.position.y = y
  if (!o.matrixAutoUpdate) o.updateMatrix()
}

function settle(site: UpgradeSite): void {
  if (site.before) site.before.visible = false
  if (site.after) site.after.visible = true
}

/** A site measured from a building that already stands in the scene; its box follows the world's axes. */
export function siteOf(o: THREE.Object3D, more: Pick<UpgradeSite, 'before' | 'after'> = {}): UpgradeSite {
  o.updateWorldMatrix(true, true)
  const b = new THREE.Box3().setFromObject(o)
  if (b.isEmpty()) b.setFromCenterAndSize(o.getWorldPosition(new THREE.Vector3()), new THREE.Vector3(1, 1, 1))
  return {
    x: (b.min.x + b.max.x) / 2, y: b.min.y, z: (b.min.z + b.max.z) / 2,
    width: b.max.x - b.min.x, depth: b.max.z - b.min.z, height: b.max.y - b.min.y, ...more,
  }
}
