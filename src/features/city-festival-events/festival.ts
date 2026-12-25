// The festival in one city: everything that is drawn, and how loud it is. It knows neither the walker nor the book.
import * as THREE from 'three'
import type { CityWorld } from '../../bases/integration/city-details/city.ts'
import { FACTION_TOKENS } from '../../art/faction-tokens.ts'
import { Chest } from './chest.ts'
import { Confetti } from './confetti.ts'
import { CheeringCrowd } from './crowd.ts'
import { Lanterns } from './lanterns.ts'
import { BUDGET, CALM, LOOKS, confettiCount, type FestQuality } from './looks.ts'
import { FEST } from './rules.ts'
import type { Layout, YardView } from './site.ts'

export type FestWorld = Pick<CityWorld, 'plan' | 'scene' | 'rim'>

export interface FestivalOptions {
  /** false: only the chest is left of it */
  party: boolean
  /** the chest has been emptied */
  opened: boolean
  quality: FestQuality
  calm: boolean
  /** the player's own share of the particles, 0..1 */
  particles: number
}

const hex = (s: string): number => parseInt(s.slice(1), 16)

export class Festival {
  readonly root = new THREE.Group()
  readonly party: boolean
  readonly people: number
  readonly chest: Chest
  readonly crowd: CheeringCrowd | null = null
  readonly lanterns: Lanterns | null = null
  readonly confetti: Confetti | null = null
  layout: Layout | null = null
  /** which yard it is laid out for */
  view: YardView | null = null
  /** its shaders are there: it can be shown */
  ready = false
  opened: boolean
  private asked = false
  private gone = false
  private loud: number = FEST.joy
  private readonly o: FestivalOptions
  private readonly world: FestWorld

  constructor(world: FestWorld, o: FestivalOptions) {
    this.world = world
    this.o = o
    this.party = o.party
    this.opened = o.opened
    const { faction, seed } = world.plan
    const { quality, calm } = o
    const budget = BUDGET[quality]
    const shadows = quality !== 'low'
    this.root.name = 'city-festival-events'
    this.root.visible = false
    this.people = o.party ? budget.people : 0
    this.chest = new Chest({ faction, seed, coins: budget.coins, shadows, calm })
    if (o.opened) this.chest.open(true)
    this.root.add(this.chest.group)
    if (o.party) {
      const look = LOOKS[faction]
      this.crowd = new CheeringCrowd({ faction, seed, people: budget.people, quality, shadows, calm })
      world.rim(this.crowd.group)
      this.lanterns = new Lanterns(look, seed, budget, shadows)
      this.confetti = new Confetti(world.scene, look, seed, budget.confetti)
      this.setParticles(o.particles)
      this.root.add(this.crowd.group, this.lanterns.mesh, this.lanterns.cords, this.confetti.mesh)
    }
    world.scene.add(this.root)
  }

  setParticles(share: number): void {
    if (this.confetti) this.confetti.mesh.geometry.instanceCount = confettiCount(this.o.quality, share, this.o.calm)
  }

  /** Compiled beside the running picture, not in the middle of it. */
  prepare(renderer: THREE.WebGLRenderer, camera: THREE.Camera): void {
    if (this.asked) return
    this.asked = true
    const done = (): void => {
      if (!this.gone) this.ready = true
    }
    renderer.compileAsync(this.root, camera, this.world.scene).then(done, done)
  }

  place(l: Layout, view: YardView): void {
    this.layout = l
    this.view = view
    this.chest.group.position.set(l.chest.x, 0, l.chest.z)
    this.crowd?.seat(l.seats)
    const { metal } = FACTION_TOKENS[this.world.plan.faction].materials
    this.lanterns?.string(l, 0x3a2a20, hex(metal.albedo))
  }

  openChest(): void {
    this.opened = true
    this.loud = FEST.joy
    this.chest.open()
  }

  /** Every frame it is on. `level`: 1 at its height, 0 when it is over; `yard`: the plaza is shown, not the ramparts. */
  update(dt: number, level: number, yard: boolean, player: { x: number; z: number }, camera: THREE.Camera): void {
    const pace = dt * (this.o.calm ? CALM.pace : 1)
    this.loud = Math.max(0, this.loud - dt)
    const placed = yard && !!this.layout
    this.chest.group.visible = placed
    if (placed) this.chest.update(dt)
    this.confetti?.update(pace, level)
    this.lanterns?.update(pace, level, placed)
    if (!this.crowd) return
    this.crowd.group.visible = placed
    if (!placed) return
    const want = level * (this.loud > 0 ? 1 : 0.62)
    this.crowd.joy += (want - this.crowd.joy) * Math.min(1, dt * 1.5)
    this.crowd.update(pace, player, camera.position)
  }

  info() {
    const { layout: l } = this
    return {
      ready: this.ready, party: this.party, opened: this.opened, lid: this.chest.lift, view: this.view, chest: l?.chest ?? null, seats: l?.seats.length ?? 0, poles: l?.poles.length ?? 0,
      crowd: this.crowd?.info() ?? null, joy: this.crowd?.joy ?? 0, lanterns: this.lanterns?.info() ?? null, confetti: this.confetti?.mesh.visible ? this.confetti.mesh.geometry.instanceCount : 0,
    }
  }

  dispose(): void {
    if (this.gone) return
    this.gone = true
    this.ready = false
    this.crowd?.dispose()
    this.lanterns?.dispose()
    this.confetti?.dispose()
    this.chest.dispose()
    this.root.removeFromParent()
  }
}
