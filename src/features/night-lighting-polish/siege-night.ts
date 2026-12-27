// One base siege's evening, put together: the hour that runs with the fighting, the light, the torches, the fireflies.
import * as THREE from 'three'
import type { SiegeMatch } from '../../bases/integration/stage3/match.ts'
import { buildingBoxes } from '../../bases/integration/stage3/ground.ts'
import { isOpen } from '../../bases/siege/field/index.ts'
import { LAYOUTS, ORDER } from '../../game/elements.ts'
import { Fireflies } from './fireflies.ts'
import { SiegeLamps, type GroundAt } from './lamps.ts'
import { Asked } from './last-word.ts'
import { SiegeDusk, type Shared } from './siege-dusk.ts'
import { CLOCK, FLIES, embers, flies, hourAfter, hourOf, newHour, siegeLamps, siegePanes, type Ground } from './rules.ts'

/** What of a match its night looks at. */
export type NightMatch = Pick<SiegeMatch, 'ground' | 'walls' | 'phase'> & { o: Pick<SiegeMatch['o'], 'defender' | 'seed'> }

export interface NightDeps {
  scene: THREE.Scene
  camera: THREE.Camera
  renderer: { toneMappingExposure: number }
  shared: Shared
  /** the ground as it is drawn */
  ground: GroundAt
  low: boolean
  calm: boolean
}

export const AIR = { wrap: 38, flies: { low: 46, more: 80 }, embers: { low: 40, more: 90 } } as const

/** The siege's ground as the rules want it. */
export function groundOf(match: Pick<NightMatch, 'ground' | 'walls'>): Ground {
  const { field, layout } = match.ground
  return {
    parts: match.walls.parts, turrets: field.turrets, lanes: Object.values(field.lanes), camp: field.camp,
    buildings: buildingBoxes(layout), open: (x, z, r) => isOpen(field, x, z, r),
  }
}

/** The lights of the four cores: a base siege has none of those cores, and their lights stay in the field, dark. */
export function coreLights(scene: THREE.Scene): THREE.PointLight[] {
  return ORDER.flatMap((id) => {
    const { x, z } = LAYOUTS[id]
    const light = scene.children.find((o): o is THREE.PointLight => o instanceof THREE.PointLight && Math.abs(o.position.x - x) < 0.01 && Math.abs(o.position.z - z) < 0.01)
    return light ? [light] : []
  })
}

export class SiegeNight {
  readonly match: NightMatch
  readonly lamps: SiegeLamps
  readonly flies: Fireflies
  private readonly d: NightDeps
  private readonly dusk: SiegeDusk | null
  private readonly asked: Asked
  private readonly hour = newHour()
  /** seconds of evening so far */
  private seconds = 0
  private fallen = 0
  private readonly look = new THREE.Vector3()

  constructor(match: NightMatch, d: NightDeps) {
    this.match = match
    this.d = d
    const { defender, seed } = match.o
    const g = groundOf(match)
    const lamps = siegeLamps(g, seed)
    this.lamps = new SiegeLamps(lamps, siegePanes(g.buildings, seed), d.ground, coreLights(d.scene), d.low ? 6 : 10)
    const amount = d.low ? 'low' : 'more'
    const tops = lamps.map((l) => ({ x: l.x, y: l.y + (l.kind === 'pole' ? d.ground(l.x, l.z) : 0), z: l.z }))
    this.flies = new Fireflies([...flies(AIR.flies[amount], AIR.wrap, seed), ...embers(AIR.embers[amount], tops, seed)], { ...FLIES[defender], ember: FLIES.stone.ember, wrap: AIR.wrap, calm: d.calm })
    this.dusk = SiegeDusk.of(d.scene, d.renderer, d.shared)
    this.asked = new Asked('siege-night', () => this.wear())
    this.asked.add(this.lamps.group, this.flies.mesh)
    d.scene.add(this.asked)
  }

  /** `fighting`: the match runs. `passing`: hours may pass at all (Settings). */
  step(dt: number, fighting: boolean, passing: boolean): void {
    const { match, hour, look, flies } = this
    if (fighting && passing) this.seconds = Math.min(CLOCK.night, this.seconds + dt * (match.phase === 'stage2_inner_citadel' ? CLOCK.inside : 1))
    hourOf(passing ? hourAfter(this.seconds) : 0, hour)
    while (this.fallen < match.walls.openings.length) this.lamps.drop(match.walls.openings[this.fallen++].id)
    const { camera } = this.d
    const e = camera.matrixWorld.elements
    look.set(e[12], e[13], e[14])
    // (behind the loading screen everything is drawn once, unlit, so that no shader is made in the fight)
    const behind = !fighting && this.seconds === 0
    this.lamps.step(dt, hour.h, look.x - e[8] * 7, look.z - e[10] * 7, behind)
    flies.step(dt, hour.flies, look.x, look.y, look.z, this.d.ground(look.x, look.z), behind)
  }

  /** For checks: the evening after so many seconds of it. */
  set(seconds: number): void {
    this.seconds = Math.min(CLOCK.night, Math.max(0, seconds))
  }

  private worn = false
  private wear(): void {
    this.lamps.wear()
    if (this.hour.h > 0) {
      this.worn = true
      this.dusk?.wear(this.hour)
    } else if (this.worn) {
      this.worn = false
      this.dusk?.bare()
    }
  }

  info(): { seconds: number; hour: number; sun: number; moon: boolean } & ReturnType<SiegeLamps['info']> {
    return { seconds: this.seconds, hour: this.hour.h, sun: this.dusk?.sun.intensity ?? 0, moon: this.hour.moon === 1, ...this.lamps.info() }
  }

  dispose(): void {
    this.asked.removeFromParent()
    this.dusk?.bare()
    this.lamps.dispose()
    this.flies.dispose()
  }
}
