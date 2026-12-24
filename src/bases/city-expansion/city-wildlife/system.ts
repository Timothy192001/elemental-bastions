// A city's wildlife: which swarms its faction has, and their one `update`.
import * as THREE from 'three'
import { clamp, makeRng, type FactionId } from '../../core/index.ts'
import { citySite, type CityHabitat, type CitySite } from './habitat.ts'
import { wardrobe, type CardKind, type SkinKind } from './materials.ts'
import {
  DoveFlock, hash, makePose, planButterflies, planEmbers, planFish, planKites, planMoths, planPetals, planSwifts, planWisps,
  poseButterfly, poseDrop, poseEmber, poseFish, poseKite, poseMoth, posePetal, poseRing, poseSwift, poseWisp, smooth, type Pose,
} from './motion.ts'
import {
  birdGeometry, BUTTERFLY_LOOK, cardGeometry, discGeometry, DOVE_LOOK, dropGeometry, fishGeometry, hinge, KITE_LOOK, MOTH_LOOK,
  petalGeometry, shardGeometry, SWIFT_LOOK, wingedGeometry, type BirdLook,
} from './shapes.ts'
import { FISH, PETAL, POPULATION, SIZE, type CreatureKind, type WildlifeQuality } from './species.ts'
import { Swarm } from './swarm.ts'

export interface CityWildlifeOptions {
  faction: FactionId
  /** The same faction, seed and habitat always give the same creatures. */
  seed?: number
  quality?: WildlifeQuality
  /** Where the city stands and which way it is turned. Everything else is in the city's own metres. */
  position?: { x: number; y?: number; z: number }
  yaw?: number
  /** Lamps, flowers, water and courts; what is left out is found on the starter base's plan. No water, no fish. */
  habitat?: Partial<CityHabitat>
  heightAt?: (x: number, z: number) => number
  blocked?: (x: number, z: number) => boolean
  /** Which way the wind goes (yaw), radians. */
  wind?: number
  /** Doves and kites in the sun's shadow map. Off, the doves still have a soft shade under them. */
  shadows?: boolean
  /** Far fewer petals and embers. */
  reducedMotion?: boolean
}

export interface WildlifeInfo {
  faction: FactionId
  creatures: Partial<Record<CreatureKind, number>>
  drawCalls: number
  triangles: number
}

const TINTS: Partial<Record<CreatureKind, readonly number[]>> = {
  kite: [0xffffff, 0xe9dccb, 0xf6e9d8, 0xd2bfae],
  swift: [0xffffff, 0xe8ecf2],
  dove: [0xffffff, 0xf4efe9, 0xcfd4da, 0xb9a79a, 0xffffff],
  petal: [0xffffff, 0xffe3ea, 0xfff4ee, 0xf7ccd8],
  moth: [0xffffff, 0xe6c7ad, 0xc9a896],
  ember: [0xff6a1c, 0xff8a2e, 0xff4a12],
  wisp: [0x6fc6ee, 0x8fd8f5, 0x9fc4ff],
  butterfly: [0xf08a24, 0xf2c53a, 0x4f93dd, 0xf3efe2, 0xd9542b, 0x8fc6e6],
  fish: [0xe8e4da, 0xe2672a, 0xb9c6cf, 0xd98b34, 0x8d9aa4],
}

/** Shares of a day-lover or a night-lover out at this daylight; each one comes and goes at its own moment. */
const awake = (seed: number, i: number, light: number): number => {
  const at = 0.18 + 0.5 * hash(seed, i)
  return smooth(at - 0.08, at + 0.08, light)
}

type Step = (t: number, dt: number) => void

export class CityWildlifeSystem {
  readonly group = new THREE.Group()
  readonly faction: FactionId
  readonly seed: number
  readonly habitat: CityHabitat
  private readonly site: CitySite
  private readonly swarms = new Map<string, { swarm: Swarm; per: number; kind: CreatureKind }>()
  private readonly steps: Step[] = []
  private readonly counts: Partial<Record<CreatureKind, number>> = {}
  private readonly time = { value: 0 }
  private readonly windV: { x: number; z: number }
  private readonly thin: number
  private readonly focus = { x: 0, z: 0 }
  private near = false
  private flock: DoveFlock | null = null
  private light = 1
  private lightTo = 1
  private dead = false
  private readonly pose: Pose = makePose()
  private readonly at = new THREE.Vector3()

  constructor(o: CityWildlifeOptions) {
    this.faction = o.faction
    this.seed = Math.floor(o.seed ?? 1)
    this.thin = o.reducedMotion ? 0.35 : 1
    this.site = citySite({ ...o, seed: this.seed })
    this.habitat = this.site.habitat
    this.group.name = `city-wildlife-${o.faction}`
    this.group.position.set(o.position?.x ?? 0, o.position?.y ?? 0, o.position?.z ?? 0)
    this.group.rotation.y = o.yaw ?? 0
    this.group.updateMatrixWorld()
    const w = o.wind ?? hash(this.seed, 77) * Math.PI * 2
    this.windV = { x: Math.sin(w) * PETAL.wind, z: Math.cos(w) * PETAL.wind }
    wardrobe.take()
    this[o.faction](o.shadows ?? false)
    this.setQuality(o.quality ?? 'medium')
    this.update(0)
  }

  // ---- the four cities. Every plan is made for the most there can be, so changing the quality moves nobody.

  private gale(shadows: boolean): void {
    this.birds('kite', KITE_LOOK, shadows, planKites, poseKite)
    this.birds('swift', SWIFT_LOOK, false, planSwifts, poseSwift)
    const petals = this.swarm('petal', petalGeometry(), 1, 0.055)
    const plan = planPetals(this.rng(3), this.most('petal'))
    this.each(petals, (i, t) => posePetal(plan[i], t, this.focus, this.windV, this.site.ground, this.pose))
  }

  private flame(): void {
    const home = this.habitat
    if (!home.lamps.length) return
    const moths = this.swarm('moth', wingedGeometry(MOTH_LOOK), 1, SIZE.moth)
    const mp = planMoths(this.rng(4), this.most('moth'), home)
    this.each(moths, (i, t) => {
      poseMoth(mp[i], t, this.site.ground, this.pose)
      // By day the glow is only just there.
      this.pose.anim[2] *= 0.35 + 0.65 * (1 - this.light)
    })
    const embers = this.card('ember', 'ember', 1)
    const ep = planEmbers(this.rng(5), this.most('ember'), home)
    this.each(embers, (i, t) => poseEmber(ep[i], t, this.windV, this.pose))
  }

  private tide(): void {
    const { habitat: home, site } = this
    if (home.flowers.length || home.water.length) {
      const wisps = this.card('wisp', 'wisp', 1)
      const wp = planWisps(this.rng(6), this.most('wisp'), home)
      const shown = (): number => 0.5 + 0.5 * (1 - this.light)
      this.each(wisps, (i, t) => {
        poseWisp(wp[i], t, site.ground, this.pose)
        this.pose.anim[0] *= shown()
      })
      // Slivers of ice turning slowly in each one.
      const PER = 5
      const shards = this.swarm('wisp', shardGeometry(), PER, 0.075, 'shard')
      const p = this.pose
      this.each(shards, (n, t) => {
        const i = Math.floor(n / PER)
        const k = n % PER
        const r = hash(i * 31 + this.seed, k)
        poseWisp(wp[i], t - 0.5 - k * 0.25, site.ground, p)
        const a = t * (0.35 + r * 0.4) + k * 1.257 + i
        p.x += Math.sin(a) * (0.12 + r * 0.24)
        p.z += Math.cos(a) * (0.12 + r * 0.24)
        p.y += 0.12 + 0.2 * Math.sin(a * 0.7 + k * 2)
        p.yaw = a
        p.pitch = r * 3 + t * 0.4
        p.roll = r * 5
        p.scale = 0.55 + r * 0.7
      })
    }
    const fp = planFish(this.rng(7), home.water.length ? this.most('fish') : 0, home)
    if (!fp.length) return
    const p = this.pose
    const fish = this.swarm('fish', fishGeometry(), 1, SIZE.fish)
    this.each(fish, (i, t) => poseFish(fp[i], t, p))
    const rings = this.card('fish', 'ring', 2)
    this.each(rings, (n, t) => {
      poseRing(fp[n >> 1], t, (n & 1) as 0 | 1, p)
      p.anim[2] = 0.18 + 0.82 * this.light
    })
    const drops = this.swarm('fish', dropGeometry(), FISH.drops, 1, 'drop')
    this.each(drops, (n, t) => poseDrop(fp[Math.floor(n / FISH.drops)], t, n % FISH.drops, p))
  }

  private stone(shadows: boolean): void {
    const { habitat: home, site } = this
    const p = this.pose
    if (home.flowers.length) {
      const wings = this.swarm('butterfly', wingedGeometry(BUTTERFLY_LOOK), 1, SIZE.butterfly)
      const bp = planButterflies(this.rng(8), this.most('butterfly'), home)
      this.each(wings, (i, t) => {
        poseButterfly(bp[i], t, site.ground, p)
        p.scale *= awake(this.seed, i, this.light)
      })
    }
    if (!home.courts.length) return
    const flock = new DoveFlock(this.seed * 131 + 9, this.most('dove'), home, site.ground)
    this.flock = flock
    const doves = this.swarm('dove', birdGeometry(DOVE_LOOK), 1, SIZE.dove, 'dove', DOVE_LOOK)
    doves.mesh.castShadow = shadows
    this.steps.push((_, dt) => {
      // In small steps, so a slow frame does not jump a landing.
      for (let left = dt; left > 1e-6; left -= 0.05) flock.update(Math.min(0.05, left), this.near ? this.focus : null)
    })
    this.each(doves, (i) => flock.pose(flock.birds[i], p))
    const shade = this.card('dove', 'shade', 1)
    this.each(shade, (i) => {
      const b = flock.birds[i]
      const up = flock.lift(b)
      p.x = b.x
      p.z = b.z
      p.y = site.ground.heightAt(b.x, b.z) + 0.012
      p.yaw = p.pitch = p.roll = 0
      p.scale = 0.12 + up * 0.09
      p.anim[0] = (0.5 * (0.35 + 0.65 * this.light)) / (1 + up * 5)
    })
  }

  // ---- the parts they are made of

  private rng(k: number): () => number {
    return makeRng(this.seed * 1009 + k * 7717)
  }

  private most(kind: CreatureKind): number {
    return POPULATION[this.faction][kind]?.high ?? 0
  }

  private birds<P>(kind: 'kite' | 'swift', look: BirdLook, shadows: boolean, plan: (r: () => number, n: number, home: CityHabitat) => P[], move: (p: P, t: number, out: Pose) => void): void {
    const swarm = this.swarm(kind, birdGeometry(look), 1, SIZE[kind], kind, look)
    swarm.mesh.castShadow = shadows
    const plans = plan(this.rng(kind === 'kite' ? 1 : 2), this.most(kind), this.habitat)
    this.each(swarm, (i, t) => {
      move(plans[i], t, this.pose)
      this.pose.y += this.site.ground.heightAt(0, 0)
    })
  }

  private swarm(kind: CreatureKind, geometry: THREE.BufferGeometry, per: number, scale: number, skin: SkinKind = kind as SkinKind, bird?: BirdLook): Swarm {
    const dress = wardrobe.skin(skin, bird && { hinge: hinge(bird), neck: [bird.body[3][0] - 0.06, bird.body[3][3]] })
    return this.add(skin, kind, new Swarm(skin, geometry, dress, this.most(kind) * per, scale), per, skin !== 'shard' && skin !== 'drop')
  }

  private card(kind: CreatureKind, look: CardKind, per: number): Swarm {
    const flat = look === 'ring' || look === 'shade'
    // The wisps' clock is shared by all cities; it only stirs the mist.
    const material = wardrobe.card(look, look === 'wisp' ? { uTime: { value: 0 } } : {})
    if (look === 'wisp') this.steps.push((t) => { material.uniforms.uTime.value = t })
    const swarm = new Swarm(look, flat ? discGeometry() : cardGeometry(), { material }, this.most(kind) * per, 1, flat ? 1 : 3)
    return this.add(look, kind, swarm, per, !flat)
  }

  private add(name: string, kind: CreatureKind, swarm: Swarm, per: number, tinted: boolean): Swarm {
    const tints = TINTS[kind]
    if (tinted && tints) {
      const c = new THREE.Color()
      const n = this.most(kind) * per
      for (let i = 0; i < n; i++) {
        c.set(tints[Math.floor(hash(this.seed + 5, i) * tints.length)])
        swarm.tint(i, c.multiplyScalar(0.9 + 0.1 * hash(this.seed + 6, i)))
      }
    }
    this.swarms.set(name, { swarm, per, kind })
    this.group.add(swarm.mesh)
    return swarm
  }

  private each(swarm: Swarm, pose: (i: number, t: number) => void): void {
    this.steps.push((t) => {
      for (let i = 0; i < swarm.count; i++) {
        pose(i, t)
        swarm.put(i, this.pose)
      }
      swarm.done()
    })
  }

  // ---- what the city calls

  /** Each frame. `viewer` is the player (or the camera) in the world: petals go along, doves keep away. */
  update(dt: number, viewer?: { x: number; z: number }): void {
    if (this.dead) return
    const d = clamp(dt || 0, 0, 0.25)
    this.time.value += d
    this.near = !!viewer
    if (viewer) {
      this.group.updateWorldMatrix(true, false)
      this.group.worldToLocal(this.at.set(viewer.x, this.group.position.y, viewer.z))
      this.focus.x = this.at.x
      this.focus.z = this.at.z
    }
    this.light += clamp(this.lightTo - this.light, -d * 0.5, d * 0.5)
    for (const step of this.steps) step(this.time.value, d)
  }

  /** 0 night .. 1 day: butterflies sleep, moths and wisps shine. Eases in over two seconds; `now` skips that. */
  setDaylight(k: number, now = false): void {
    this.lightTo = clamp(k, 0, 1)
    if (now) this.light = this.lightTo
  }

  setQuality(q: WildlifeQuality): void {
    for (const { swarm, per, kind } of this.swarms.values()) {
      const all = POPULATION[this.faction][kind]?.[q] ?? 0
      const n = kind === 'petal' || kind === 'ember' ? Math.round(all * this.thin) : all
      this.counts[kind] = n
      swarm.count = n * per
    }
  }

  /** A loud noise at a spot in the world: the doves within `reach` metres go up. */
  startle(x: number, z: number, reach = 12): void {
    if (this.dead || !this.flock) return
    this.group.updateWorldMatrix(true, false)
    this.group.worldToLocal(this.at.set(x, this.group.position.y, z))
    this.flock.startle(this.at.x, this.at.z, reach)
  }

  info(): WildlifeInfo {
    const all = [...this.swarms.values()].filter((s) => s.swarm.count > 0)
    return {
      faction: this.faction,
      creatures: { ...this.counts },
      drawCalls: all.length,
      triangles: all.reduce((n, s) => n + s.swarm.triangles, 0),
    }
  }

  dispose(): void {
    if (this.dead) return
    this.dead = true
    for (const { swarm } of this.swarms.values()) swarm.dispose()
    this.swarms.clear()
    this.steps.length = 0
    this.flock = null
    this.group.removeFromParent()
    wardrobe.give()
  }
}

export function createCityWildlife(options: CityWildlifeOptions): CityWildlifeSystem {
  return new CityWildlifeSystem(options)
}
