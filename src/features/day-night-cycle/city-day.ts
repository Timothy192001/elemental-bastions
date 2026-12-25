// The day in one visit to the walkable city: turns its hours, lights its torches and the panes outside the gate.
import * as THREE from 'three'
import type { CityAtmosphere, TimeOfDay } from '../../bases/city-details/lighting-atmosphere/index.ts'
import { CityWorld } from '../../bases/integration/city-details/city.ts'
import { CHANGE, DayClock, duskOf, paneGlow, torchSpots } from './rules.ts'
import { Torches } from './torches.ts'

/** Seconds the city's Time button takes when it does not say (`CityWorld.setTime`). */
const BUTTON = 4

/** The open city's world. No hook hands it out, but every change of hour goes to it: `ask` makes the city set the hour it
 *  has already, and for that one call this answers in the world's place, so nothing changes. */
export function meetWorld(ask: () => void): CityWorld | null {
  const proto = CityWorld.prototype
  const was = proto.setTime
  let met: CityWorld | null = null
  proto.setTime = function (this: CityWorld) {
    met = this
  }
  try {
    ask()
  } finally {
    proto.setTime = was
  }
  return met
}

/** What is used of a `CityWorld`. */
export type DayWorld = Pick<CityWorld, 'scene' | 'plan' | 'quality' | 'view' | 'setTime'>

export interface CityDayOptions {
  hour: TimeOfDay
  on: boolean
  calm: boolean
  /** Sets the city's hour as its own button does, so that its label follows. */
  setHour(hour: TimeOfDay): void
}

export class CityDay {
  readonly clock: DayClock
  readonly torches: Torches
  dusk = 0
  private on: boolean
  private readonly world: DayWorld
  private readonly o: CityDayOptions
  /** the city has drawn a frame since the last update */
  private drawn = false
  /** the change under way is the clock's own */
  private turning = false
  private panes: THREE.MeshBasicMaterial[] | null = null
  private paneAt = 1

  constructor(world: DayWorld, o: CityDayOptions) {
    this.world = world
    this.o = o
    this.on = o.on
    this.clock = new DayClock(o.hour)
    const { faction, seed } = world.plan
    this.torches = new Torches(faction, torchSpots(faction, seed, world.quality), o.calm, () => {
      this.drawn = true
    })
    // in the scene from the start, on or off: the city compiles its shaders behind its veil
    this.torches.group.visible = o.on
    world.scene.add(this.torches.group)
    // this one world tells of its hours from now on, whoever sets them, and takes the clock's changes slowly
    const { setTime } = world
    world.setTime = (hour, seconds) => {
      const over = this.turning ? CHANGE : seconds
      setTime.call(world, hour, over)
      this.clock.hear(hour, over ?? BUTTON)
    }
  }

  /** The city has been taken down (`CityWorld.dispose` empties its scene). */
  get over(): boolean {
    return this.torches.group.parent !== this.world.scene
  }

  setOn(on: boolean): void {
    if (on === this.on) return
    this.on = on
    // (the hour it is keeps its whole time)
    if (on) this.clock.hear(this.clock.hour, 0)
    else this.shine(1)
  }

  update(dt: number): void {
    const { torches, world } = this
    // the yard that is defended has open ground there, and keeps its hour while it is fought over
    torches.group.visible = this.on && world.view !== 'defend'
    if (!torches.group.visible || !this.drawn) return
    this.drawn = false
    const { look } = (world as unknown as { air: CityAtmosphere }).air
    this.dusk = duskOf(look.lamps)
    torches.update(dt, this.dusk, look.fogDensity)
    this.shine(paneGlow(this.dusk))
    const due = this.clock.step(dt)
    if (!due) return
    this.turning = true
    try {
      this.o.setHour(due)
    } finally {
      this.turning = false
    }
  }

  /** The panes of the outer quarter, `k` times their own colour. */
  private shine(k: number): void {
    if (k === this.paneAt || (Math.abs(k - this.paneAt) < 0.005 && k !== 1)) return
    this.paneAt = k
    if (!this.panes) {
      const found = new Set<THREE.MeshBasicMaterial>()
      this.world.scene.traverse((o) => {
        const m = (o as THREE.Mesh).material
        if (m instanceof THREE.MeshBasicMaterial && m.name === 'city-glow') found.add(m)
      })
      this.panes = [...found]
    }
    for (const m of this.panes) m.color.setScalar(k)
  }

  info() {
    return { on: this.on, hour: this.clock.hour, left: this.clock.left, dusk: this.dusk, torches: this.torches.count, panes: this.panes?.length ?? 0, pane: this.paneAt }
  }

  /** The city goes on, or down, without it. */
  dispose(): void {
    this.shine(1)
    this.torches.dispose()
    delete (this.world as Partial<DayWorld>).setTime
  }
}
