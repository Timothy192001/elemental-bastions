// The garrison on show: keeps the soldiers in the city in step with its level, its barracks and its Skill Points.
import {
  DynamicDrawUsage, Frustum, Group, InstancedBufferAttribute, InstancedMesh, Matrix4, PlaneGeometry, Quaternion, Sphere, Vector3,
  BufferAttribute, BufferGeometry, type Camera, type Material,
} from 'three'
import { clamp, makeRng, type FactionId } from '../../core/index.ts'
import { starterBaseLayout, type BaseLayout } from '../../layout/index.ts'
import {
  ARMY, allocateGarrisonPoint, applySkillPointBonuses, barracksLevelOf, baseMastery, cityLevelOf, computeVisibleArmyCount, garrisonPoints,
  normalizeAllocation, spentGarrisonPoints, type ArmyQuality, type GarrisonAllocation, type GarrisonBonuses, type GarrisonTrack,
} from './rules.ts'
import {
  FORMATION, SQUAD_LENGTH, bannerSpots, garrisonPosts, laneAt, laneLength, siteFromLayout, spread, type BannerSpot, type GarrisonSite,
  type Post, type SoldierKind,
} from './posts.ts'
import { CLIP_SECONDS, FRAMES, STILL_ROW, STRIDE, clipRow, type ClipId } from './rig.ts'
import { ARMY_LOOKS } from './looks.ts'
import { Mesher, on } from './mesher.ts'
import { bannerMaterial, borrowTextures, groundMaterial, moteMaterial, soldierMaterial, soldierShadow } from './material.ts'
import { soldierGeometry, type Detail } from './soldier.ts'

export interface GarrisonState {
  /** 1-5. From the upgrades' 1-10 base level: `cityLevelFromBase`. */
  cityLevel: number
  /** The Training Ground's level, 1-10. */
  barracksLevel: number
  allocation: GarrisonAllocation
  /** Skill Points from elsewhere, on top of what the city itself earns. */
  extraPoints: number
}

export interface GarrisonOptions {
  faction: FactionId
  /** The same faction, seed and site always give the same garrison. */
  seed: number
  state?: Partial<Omit<GarrisonState, 'allocation'>> & { allocation?: Partial<GarrisonAllocation> }
  /** The base it stands in (default: the starter base of this faction and seed), or a site of your own. */
  layout?: BaseLayout
  site?: GarrisonSite
  quality?: ArmyQuality
  /** Height of the ground; 0 everywhere if left out. Walls keep their own height. */
  groundAt?: (x: number, z: number) => number
  onChange?: (summary: GarrisonSummary) => void
}

export interface GarrisonSummary {
  soldiers: number
  points: { earned: number; spent: number; free: number }
  mastery: ReturnType<typeof baseMastery>
  bonuses: GarrisonBonuses
}

/** Metres to the next lighter soldier, and the most drawn at the two better levels. */
export const LOD: Readonly<Record<ArmyQuality, { near: number; mid: number; mostNear: number; mostMid: number; motes: number; texture: number; shadows: boolean }>> = {
  low: { near: 7, mid: 20, mostNear: 6, mostMid: 30, motes: 60, texture: 128, shadows: false },
  medium: { near: 11, mid: 30, mostNear: 12, mostMid: 60, motes: 140, texture: 256, shadows: true },
  high: { near: 16, mid: 45, mostNear: 24, mostMid: 100, motes: 260, texture: 256, shadows: true },
}

const KINDS: readonly SoldierKind[] = ['spear', 'archer', 'officer']
const DETAILS: readonly Detail[] = [0, 1, 2]
/** Room for soldiers on their way out while the new ones come in. */
const ROOM = ARMY.drawn.high + 80
const MOTES_EACH = 5
const MARCH_SPEED = 1.15
const PATROL_SPEED = 0.95
/** Metres a new soldier marches up to their place. */
const WALK_IN = 2.2
const BOUND = 1.5

interface Unit {
  post: Post
  /** Metres still to walk to the post. */
  walk: number
  /** Seconds before a new one shows. */
  wait: number
  presence: number
  leaving: boolean
  veteran: boolean
  elite: number
  x: number
  y: number
  z: number
  yaw: number
  distance: number
  rowA: number
  rowB: number
  blend: number
}

interface Squad {
  lane: number
  at: number
  pace: number
}

interface Bucket {
  mesh: InstancedMesh
  anim: InstancedBufferAttribute
  look: InstancedBufferAttribute
  used: number
}

const fract = (x: number): number => x - Math.floor(x)
const ease = (t: number): number => t * t * (3 - 2 * t)
const kept = new Map<string, BufferGeometry>()

/** A mesh's numbers are worked out once per faction; each garrison gets its own geometry over them. */
function soldierModel(faction: FactionId, kind: SoldierKind, detail: Detail): BufferGeometry {
  const key = `${faction}/${kind}/${detail}`
  let source = kept.get(key)
  if (!source) kept.set(key, (source = soldierGeometry(faction, kind, detail)))
  const g = new BufferGeometry()
  const over = (a: BufferAttribute): BufferAttribute => new BufferAttribute(a.array, a.itemSize, a.normalized)
  for (const name of Object.keys(source.attributes)) g.setAttribute(name, over(source.attributes[name] as BufferAttribute))
  g.setIndex(over(source.index as BufferAttribute))
  return g
}

function poleModel(faction: FactionId): BufferGeometry {
  const look = ARMY_LOOKS[faction]
  const m = new Mesher()
  const skin = on(0)
  const up = (y: number): Vector3 => new Vector3(0, y, 0)
  m.tube(8, [up(-0.1), up(1.5), up(3), up(4.1)], (t) => 0.034 - 0.009 * t, { paint: look.wood, skin })
  m.tube(9, [up(0), up(0.02), up(0.16), up(0.24)], (t) => 0.095 - 0.05 * t, { paint: look.steel, skin })
  for (const y of [1.25, 3.72]) m.tube(9, [up(y), up(y + 0.02), up(y + 0.12), up(y + 0.14)], (t) => (t > 0.2 && t < 0.8 ? 0.043 : 0.036), { paint: look.trim, skin })
  m.tube(7, [new Vector3(-0.56, 3.78, 0.05), new Vector3(0, 3.8, 0.05), new Vector3(0.56, 3.78, 0.05)], 0.02, { paint: look.wood, skin })
  for (const s of [-1, 1]) {
    m.tube(8, [-0.02, 0, 0.03, 0.055].map((d) => new Vector3(s * (0.56 + d), 3.78, 0.05)), (t) => 0.021 + 0.013 * Math.sin(Math.PI * t), { paint: look.trim, skin })
  }
  m.tube(9, [up(4.06), up(4.1), up(4.16), up(4.2)], (t) => 0.026 + 0.026 * Math.sin(Math.PI * t), { paint: look.trim, skin })
  m.slab([[0, 4.5], [0.05, 4.33], [0.03, 4.2], [-0.03, 4.2], [-0.05, 4.33]], 0.03, (a, b, c) => new Vector3(a, b, c), { paint: look.trim, skin, edge: 0.35 })
  return m.build()
}

export class GarrisonScalingController {
  /** Add this to the scene; move or turn it to put the garrison into another city. */
  readonly group = new Group()
  readonly faction: FactionId
  readonly seed: number
  private readonly site: GarrisonSite
  private readonly quality: ArmyQuality
  private readonly groundAt: (x: number, z: number) => number
  private readonly onChange: ((s: GarrisonSummary) => void) | undefined
  private state: GarrisonState
  private bonuses: GarrisonBonuses
  private soldiers = 0
  private readonly units = new Map<string, Unit>()
  /** Everybody, nearest first. */
  private readonly line: Unit[] = []
  private readonly squads = new Map<number, Squad>()
  private readonly buckets: Bucket[] = []
  private readonly materials: Material[] = []
  private readonly release: () => void
  private readonly marks: InstancedMesh
  private readonly markLook: InstancedBufferAttribute
  private readonly motes: InstancedMesh
  private readonly moteAt: InstancedBufferAttribute
  private readonly banners: { pole: InstancedMesh; cloth: InstancedMesh; spots: BannerSpot[]; up: number[]; wanted: number }
  private readonly clocks: { value: number }[]
  private time = 0
  private drillTime = 0
  private disposed = false

  private readonly m = new Matrix4()
  private readonly q = new Quaternion()
  private readonly p = new Vector3()
  private readonly s = new Vector3()
  private readonly up = new Vector3(0, 1, 0)
  private readonly frustum = new Frustum()
  private readonly ball = new Sphere(new Vector3(), BOUND)
  private readonly eye = new Vector3(0, 3, 0)
  private readonly player = new Vector3()
  private readonly spot = { x: 0, z: 0, yaw: 0 }

  constructor(options: GarrisonOptions) {
    const { faction } = options
    this.faction = faction
    this.seed = Math.floor(options.seed)
    this.quality = options.quality ?? 'high'
    this.site = options.site ?? siteFromLayout(options.layout ?? starterBaseLayout(faction, this.seed))
    this.groundAt = options.groundAt ?? (() => 0)
    this.onChange = options.onChange
    this.state = {
      cityLevel: cityLevelOf(options.state?.cityLevel ?? 1),
      barracksLevel: barracksLevelOf(options.state?.barracksLevel ?? 1),
      allocation: normalizeAllocation(options.state?.allocation),
      extraPoints: Math.max(0, Math.floor(options.state?.extraPoints ?? 0)),
    }
    this.bonuses = applySkillPointBonuses(this.state.allocation, undefined, this.state.cityLevel)
    this.group.name = `garrison-${faction}`

    const lod = LOD[this.quality]
    const { textures, release } = borrowTextures(faction, lod.texture)
    this.release = release
    const close = soldierMaterial(faction, textures, false)
    const far = soldierMaterial(faction, textures, true)
    const shadow = soldierShadow(textures)
    this.materials.push(close, far, shadow)
    const instanced = (g: BufferGeometry, name: string, size: number, room: number): InstancedBufferAttribute => {
      const a = new InstancedBufferAttribute(new Float32Array(room * size), size)
      a.setUsage(DynamicDrawUsage)
      g.setAttribute(name, a)
      return a
    }
    const add = (g: BufferGeometry, mat: Material, room: number, name: string): InstancedMesh => {
      const mesh = new InstancedMesh(g, mat, room)
      mesh.instanceMatrix.setUsage(DynamicDrawUsage)
      mesh.name = name
      // The instances are spread over the city; soldiers out of view are left out one by one instead.
      mesh.frustumCulled = false
      mesh.count = 0
      mesh.visible = false
      this.group.add(mesh)
      return mesh
    }
    for (const kind of KINDS) {
      for (const detail of DETAILS) {
        const g = soldierModel(faction, kind, detail)
        const room = detail === 0 ? lod.mostNear : detail === 1 ? lod.mostMid : ROOM
        const anim = instanced(g, 'aAnim', 4, room)
        const look = instanced(g, 'aLook', 4, room)
        const mesh = add(g, detail === 2 ? far : close, room, `garrison-${kind}-${detail}`)
        mesh.receiveShadow = true
        mesh.castShadow = lod.shadows && detail < 2
        mesh.customDepthMaterial = shadow
        this.buckets.push({ mesh, anim, look, used: 0 })
      }
    }

    const disc = new PlaneGeometry(1.5, 1.5).rotateX(-Math.PI / 2)
    this.markLook = instanced(disc, 'aMark', 2, ROOM)
    const ground = groundMaterial(faction)
    this.marks = add(disc, ground, ROOM, 'garrison-ground')
    this.marks.renderOrder = 1
    const mote = moteMaterial(faction)
    const quad = new PlaneGeometry(2, 2)
    this.moteAt = instanced(quad, 'aAt', 4, lod.motes)
    const seeds = instanced(quad, 'aSeed', 2, lod.motes)
    const rng = makeRng(this.seed + 77)
    for (let i = 0; i < lod.motes; i++) seeds.setXY(i, rng(), rng())
    this.motes = add(quad, mote.material, lod.motes, 'garrison-aura')
    this.motes.renderOrder = 3

    const cloth = bannerMaterial(textures)
    this.materials.push(ground, mote.material, cloth.cloth, cloth.shadow)
    const spots = bannerSpots(this.site, 32)
    const poleG = poleModel(faction)
    // Poles are painted like the soldiers: a still pose, elite trim once the faction is mastered.
    instanced(poleG, 'aAnim', 4, spots.length)
    instanced(poleG, 'aLook', 4, spots.length)
    const flag = new PlaneGeometry(0.98, 2.1, 6, 14).translate(0, -1.05, 0)
    this.banners = {
      pole: add(poleG, close, spots.length, 'garrison-poles'), cloth: add(flag, cloth.cloth, spots.length, 'garrison-banners'),
      spots, up: spots.map(() => 0), wanted: 0,
    }
    this.banners.pole.castShadow = this.banners.cloth.castShadow = lod.shadows
    this.banners.pole.customDepthMaterial = shadow
    this.banners.cloth.customDepthMaterial = cloth.shadow
    this.banners.cloth.receiveShadow = this.banners.pole.receiveShadow = true
    this.clocks = [mote.time, cloth.time]
    this.muster(true)
  }

  /** Changes any part of the state; the army marches in or stands down to match. */
  setState(next: NonNullable<GarrisonOptions['state']>): GarrisonSummary {
    const s = this.state
    this.state = {
      cityLevel: cityLevelOf(next.cityLevel ?? s.cityLevel),
      barracksLevel: barracksLevelOf(next.barracksLevel ?? s.barracksLevel),
      allocation: next.allocation ? normalizeAllocation({ ...s.allocation, ...next.allocation }) : s.allocation,
      extraPoints: Math.max(0, Math.floor(next.extraPoints ?? s.extraPoints)),
    }
    if (!this.disposed) this.muster(false)
    const summary = this.summary()
    this.onChange?.(summary)
    return summary
  }

  /** Puts a Skill Point rank into a track; false when the city has not earned enough. */
  allocate(track: GarrisonTrack): boolean {
    const next = allocateGarrisonPoint(this.state.allocation, track, this.earned())
    if (!next) return false
    this.setState({ allocation: next })
    return true
  }

  getState(): GarrisonState {
    return { ...this.state, allocation: { ...this.state.allocation } }
  }

  summary(): GarrisonSummary {
    const earned = this.earned()
    const spent = spentGarrisonPoints(this.state.allocation)
    return {
      soldiers: this.soldiers, points: { earned, spent, free: Math.max(0, earned - spent) },
      mastery: baseMastery(this.state.allocation), bonuses: this.bonuses,
    }
  }

  private earned(): number {
    return garrisonPoints(this.state.cityLevel, this.state.barracksLevel, this.state.extraPoints)
  }

  private muster(atOnce: boolean): void {
    const { state } = this
    this.bonuses = applySkillPointBonuses(state.allocation, undefined, state.cityLevel)
    const { look } = this.bonuses
    const wanted = computeVisibleArmyCount({
      cityLevel: state.cityLevel, barracksLevel: state.barracksLevel, capacityRank: state.allocation.capacity, quality: this.quality,
    })
    const posts = garrisonPosts(this.site, this.seed, look.wallShare, wanted)
    this.soldiers = posts.length
    const stay = new Set(posts.map((p) => p.id))
    let going = 0
    for (const [id, u] of this.units) {
      if (stay.has(id)) continue
      u.leaving = true
      if (++going > ROOM - posts.length) this.units.delete(id)
    }
    const squads = new Set<number>()
    let fresh = 0
    for (const post of posts) {
      if (post.duty === 'march') {
        squads.add(post.squad)
        if (!this.squads.has(post.squad)) this.enlist(post)
      }
      const veteran = look.trim > 0 && (post.kind === 'officer' || fract(post.own * 7.13) < look.veteranShare)
      const known = this.units.get(post.id)
      if (known) {
        known.leaving = false
        known.veteran = veteran
        continue
      }
      const walks = !atOnce && (post.duty === 'parade' || post.duty === 'drill')
      const f = { x: Math.sin(post.yaw), z: Math.cos(post.yaw) }
      this.units.set(post.id, {
        post, walk: walks ? WALK_IN : 0, wait: atOnce ? 0 : Math.min(4, 0.035 * fresh++), presence: atOnce ? 1 : 0, leaving: false, veteran,
        elite: atOnce && veteran ? look.trim : 0,
        x: post.x - (walks ? f.x * WALK_IN : 0), y: post.y, z: post.z - (walks ? f.z * WALK_IN : 0), yaw: post.yaw, distance: 0,
        rowA: 0, rowB: 0, blend: 0,
      })
    }
    for (const id of this.squads.keys()) if (!squads.has(id) && ![...this.units.values()].some((u) => u.post.duty === 'march' && u.post.squad === id)) this.squads.delete(id)
    this.line.length = 0
    this.line.push(...this.units.values())
    this.banners.wanted = Math.min(this.banners.spots.length, look.banners)
    if (atOnce) this.banners.up.fill(1, 0, this.banners.wanted)
  }

  /** A new squad takes the widest gap on its lane. */
  private enlist(post: Post): void {
    const lane = this.site.lanes[post.lane]
    const loop = laneLength(lane)
    const taken = [...this.squads.values()].filter((s) => s.lane === post.lane).map((s) => s.at).sort((a, b) => a - b)
    let at = spread(Math.floor(post.squad / this.site.lanes.length)) * loop
    if (taken.length) {
      let widest = -1
      taken.forEach((s, i) => {
        const gap = (i + 1 < taken.length ? taken[i + 1] : taken[0] + loop) - s
        if (gap > widest + 0.01) {
          widest = gap
          at = (s + gap / 2) % loop
        }
      })
    }
    this.squads.set(post.squad, { lane: post.lane, at, pace: 1 })
  }

  private stepSquads(dt: number): void {
    const speed = MARCH_SPEED * this.bonuses.look.marchPace
    for (const [id, squad] of this.squads) {
      const lane = this.site.lanes[squad.lane]
      const loop = laneLength(lane)
      // A column halts for whoever stands in its way, and behind a column that has halted.
      let clear = true
      for (let d = 0.4; d <= 2.4 && clear; d += 0.5) {
        laneAt(lane, squad.at + d, 0, this.spot)
        if (Math.hypot(this.spot.x - this.player.x, this.spot.z - this.player.z) < 1.05) clear = false
      }
      for (const [other, o] of this.squads) {
        if (other === id || o.lane !== squad.lane) continue
        const gap = (((o.at - squad.at) % loop) + loop) % loop
        if (gap < SQUAD_LENGTH + 1.6) clear = false
      }
      squad.pace += clamp((clear ? 1 : 0) - squad.pace, -dt * 2.6, dt * 1.6)
      squad.at = (squad.at + speed * squad.pace * dt) % loop
    }
  }

  private setRows(u: Unit, clip: ClipId, phase: number): void {
    const f = fract(phase) * FRAMES
    const a = Math.floor(f) % FRAMES
    u.rowA = clipRow(clip) + a
    u.rowB = clipRow(clip) + ((a + 1) % FRAMES)
    u.blend = f - Math.floor(f)
  }

  /** Over from the moving clip to a standing one: `still` 0-1. */
  private settle(u: Unit, clip: ClipId, phase: number, still: number): void {
    if (still <= 0.001) return
    if (u.blend > 0.5) u.rowA = u.rowB
    u.rowB = clipRow(clip) + (Math.floor(fract(phase) * FRAMES) % FRAMES)
    u.blend = still
  }

  private stepUnit(u: Unit, dt: number): void {
    const { post } = u
    const officer = post.kind === 'officer'
    const own = post.own
    const calm = this.time / CLIP_SECONDS[officer ? 'lead' : 'attention'] + own
    const target = u.leaving ? 0 : 1
    if (u.wait > 0) u.wait -= dt
    else u.presence += clamp(target - u.presence, -dt * 1.8, dt * 1.8)
    u.elite += clamp((u.veteran ? this.bonuses.look.trim : 0) - u.elite, -dt * 0.7, dt * 0.7)

    if (post.duty === 'march') {
      const squad = this.squads.get(post.squad)
      if (!squad) return
      laneAt(this.site.lanes[squad.lane], squad.at - post.back, post.side, this.spot)
      u.x = this.spot.x
      u.z = this.spot.z
      u.yaw = this.spot.yaw
      u.y = this.groundAt(u.x, u.z)
      this.setRows(u, officer ? 'stride' : 'march', squad.at / STRIDE + own * 0.03)
      this.settle(u, officer ? 'lead' : 'attention', calm, 1 - ease(clamp(squad.pace * 1.4, 0, 1)))
      return
    }
    if (post.duty === 'patrol') {
      const reach = FORMATION.patrol.reach
      const leg = (reach * 2) / PATROL_SPEED
      const turn = 2.6
      const t = fract((this.time + own * 60) / (2 * (leg + turn))) * 2 * (leg + turn)
      const back = t >= leg + turn
      const k = back ? t - leg - turn : t
      const gone = Math.min(k, leg) * PATROL_SPEED
      const along = (back ? 1 : -1) * (reach - gone)
      u.x = post.x + Math.sin(post.yaw) * along
      u.z = post.z + Math.cos(post.yaw) * along
      const round = k > leg ? ease((k - leg) / turn) : 0
      u.yaw = post.yaw + (back ? Math.PI : 0) + round * Math.PI
      this.setRows(u, 'patrol', gone / STRIDE)
      const still = Math.max(clamp(1 - k / 0.4, 0, 1), clamp((k - leg + 0.4) / 0.4, 0, 1))
      this.settle(u, 'lookout', 0, ease(still))
      return
    }
    if (post.duty === 'wall') {
      if (post.kind === 'archer') this.setRows(u, 'lookout', this.time / CLIP_SECONDS.lookout + own)
      else this.setRows(u, 'attention', calm)
      return
    }
    if (u.walk > 0) {
      if (u.wait <= 0) u.walk = Math.max(0, u.walk - MARCH_SPEED * dt)
      u.x = post.x - Math.sin(post.yaw) * u.walk
      u.z = post.z - Math.cos(post.yaw) * u.walk
      this.setRows(u, officer ? 'stride' : 'march', -u.walk / STRIDE)
      this.settle(u, officer ? 'lead' : 'attention', calm, ease(clamp(1 - u.walk / 0.5, 0, 1)))
    } else if (officer) this.setRows(u, 'lead', calm)
    else if (post.duty === 'drill') this.setRows(u, 'drill', this.drillTime / CLIP_SECONDS.drill + own * 0.035)
    else this.setRows(u, 'attention', calm)
    u.y = this.groundAt(u.x, u.z)
  }

  /**
   * One frame. `camera` picks what is drawn and how finely (its matrices must be up to date); `player` is who the
   * columns stop for (the camera's own spot if left out).
   */
  update(dt: number, camera?: Camera, player?: { x: number; z: number }): void {
    if (this.disposed) return
    const step = clamp(Number.isFinite(dt) ? dt : 0, 0, 0.1)
    this.time += step
    this.drillTime += step * this.bonuses.look.drillPace
    for (const c of this.clocks) c.value = this.time
    this.group.updateWorldMatrix(true, false)
    if (camera) {
      this.frustum.setFromProjectionMatrix(this.m.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse).multiply(this.group.matrixWorld))
      this.group.worldToLocal(this.eye.setFromMatrixPosition(camera.matrixWorld))
    }
    if (player) this.group.worldToLocal(this.player.set(player.x, this.group.matrixWorld.elements[13], player.z))
    else this.player.copy(this.eye)
    this.stepSquads(step)
    let gone = false
    for (const u of this.line) {
      this.stepUnit(u, step)
      u.distance = Math.hypot(u.x - this.eye.x, u.y + 1 - this.eye.y, u.z - this.eye.z)
      if (u.leaving && (u.presence <= 0 || u.wait > 0)) {
        this.units.delete(u.post.id)
        gone = true
      }
    }
    if (gone) {
      this.line.length = 0
      this.line.push(...this.units.values())
    }
    // Hardly changes from frame to frame, so sorting by insertion is close to free.
    for (let i = 1; i < this.line.length; i++) {
      const u = this.line[i]
      let k = i - 1
      for (; k >= 0 && this.line[k].distance > u.distance; k--) this.line[k + 1] = this.line[k]
      this.line[k + 1] = u
    }
    this.draw(camera !== undefined)
    this.drawBanners(step)
  }

  private draw(cull: boolean): void {
    const lod = LOD[this.quality]
    const { aura } = this.bonuses.look
    for (const b of this.buckets) b.used = 0
    let near = 0
    let mid = 0
    let marks = 0
    let motes = 0
    for (const u of this.line) {
      if (u.presence <= 0.002) continue
      if (cull) {
        this.ball.center.set(u.x, u.y + 1, u.z)
        // A little over, so a shadow does not vanish with its owner just out of view.
        this.ball.radius = BOUND + (lod.shadows ? 1.5 : 0)
        if (!this.frustum.intersectsSphere(this.ball)) continue
      }
      let detail: Detail = 2
      if (u.distance < lod.near && near < lod.mostNear) {
        detail = 0
        near++
      } else if (u.distance < lod.mid && mid < lod.mostMid) {
        detail = 1
        mid++
      }
      const own = u.post.own
      const size = 0.965 + 0.07 * fract(own * 5.7)
      this.m.compose(this.p.set(u.x, u.y, u.z), this.q.setFromAxisAngle(this.up, u.yaw), this.s.set(size, size, size))
      const bucket = this.buckets[KINDS.indexOf(u.post.kind) * DETAILS.length + detail]
      const i = bucket.used++
      const glow = u.elite * aura
      bucket.mesh.setMatrixAt(i, this.m)
      bucket.anim.setXYZW(i, u.rowA, u.rowB, u.blend, own)
      bucket.look.setXYZW(i, u.elite, glow, u.presence, 0)
      if (detail < 2 || !lod.shadows || glow > 0.01) {
        this.m.setPosition(u.x, u.y + 0.025, u.z)
        this.marks.setMatrixAt(marks, this.m)
        // The sun's own shadow does most of the work where there is one.
        this.markLook.setXY(marks++, u.presence * (lod.shadows ? 0.6 : 1), glow)
      }
      if (glow > 0.01 && detail < 2) {
        for (let k = 0; k < MOTES_EACH && motes < lod.motes; k++) this.moteAt.setXYZW(motes++, u.x, u.y, u.z, glow * u.presence)
      }
    }
    for (const b of this.buckets) show(b.mesh, b.used, [b.anim, b.look])
    show(this.marks, marks, [this.markLook])
    show(this.motes, motes, [this.moteAt])
  }

  private drawBanners(dt: number): void {
    const { pole, cloth, spots, up, wanted } = this.banners
    const anim = pole.geometry.attributes.aAnim as InstancedBufferAttribute
    const look = pole.geometry.attributes.aLook as InstancedBufferAttribute
    let n = 0
    spots.forEach((b, i) => {
      up[i] += clamp((i < wanted ? 1 : 0) - up[i], -dt * 0.8, dt * 0.8)
      if (up[i] <= 0) return
      const y = b.y > 0 ? b.y : this.groundAt(b.x, b.z)
      const k = ease(up[i])
      this.m.compose(this.p.set(b.x, y, b.z), this.q.setFromAxisAngle(this.up, b.yaw), this.s.set(1, k, 1))
      pole.setMatrixAt(n, this.m)
            anim.setXYZW(n, STILL_ROW, STILL_ROW, 0, fract(i * 0.37))
      look.setXYZW(n, this.bonuses.look.trim, 0, 1, 0)
      this.p.set(Math.sin(b.yaw) * 0.05 + b.x, y + 3.76 * k, Math.cos(b.yaw) * 0.05 + b.z)
      cloth.setMatrixAt(n++, this.m.setPosition(this.p))
    })
    show(pole, n, [anim, look])
    show(cloth, n, [])
  }

  /** Circles nobody should walk through: everyone standing on the ground (the columns make way by themselves). */
  colliders(): { x: number; z: number; r: number }[] {
    const out: { x: number; z: number; r: number }[] = []
    for (const u of this.line) {
      if (u.leaving || u.walk > 0 || (u.post.duty !== 'parade' && u.post.duty !== 'drill')) continue
      out.push({ x: u.x, z: u.z, r: 0.32 })
    }
    for (let i = 0; i < this.banners.wanted; i++) {
      const b = this.banners.spots[i]
      if (b.y === 0) out.push({ x: b.x, z: b.z, r: 0.12 })
    }
    return out
  }

  /** What the last frame drew (shadow passes not counted). */
  info(): { soldiers: number; veterans: number; banners: number; motes: number; near: number; mid: number; far: number; drawCalls: number; triangles: number; duties: Record<string, number> } {
    const at = (d: Detail): number => this.buckets.reduce((n, b, i) => n + (i % DETAILS.length === d ? b.used : 0), 0)
    let drawCalls = 0
    let triangles = 0
    for (const o of this.group.children) {
      const mesh = o as InstancedMesh
      if (!mesh.visible) continue
      drawCalls++
      triangles += ((mesh.geometry.index?.count ?? 0) / 3) * mesh.count
    }
    const duties: Record<string, number> = {}
    let veterans = 0
    for (const u of this.line) {
      if (u.leaving) continue
      duties[u.post.duty] = (duties[u.post.duty] ?? 0) + 1
      if (u.veteran) veterans++
    }
    return {
      soldiers: this.soldiers, veterans, banners: this.banners.cloth.count, motes: this.motes.count, near: at(0), mid: at(1), far: at(2), drawCalls, triangles, duties,
    }
  }

  dispose(): void {
    if (this.disposed) return
    this.disposed = true
    this.group.removeFromParent()
    for (const o of [...this.group.children]) {
      const mesh = o as InstancedMesh
      mesh.geometry.dispose()
      mesh.dispose()
    }
    this.group.clear()
    for (const m of this.materials) m.dispose()
    this.release()
    this.units.clear()
    this.line.length = 0
    this.squads.clear()
  }
}

function show(mesh: InstancedMesh, count: number, extra: readonly InstancedBufferAttribute[]): void {
  mesh.count = count
  mesh.visible = count > 0
  if (count === 0) return
  for (const a of [mesh.instanceMatrix, ...extra]) {
    a.clearUpdateRanges()
    a.addUpdateRange(0, count * a.itemSize)
    a.needsUpdate = true
  }
}

export const createGarrison = (options: GarrisonOptions): GarrisonScalingController => new GarrisonScalingController(options)
