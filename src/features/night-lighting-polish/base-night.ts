// The walkable base by night: moonlight that is cool from all round, and fireflies. Its torches, lanterns, lit windows and
// the hours themselves are there already (README.md says whose they are) and are not made again here.
import * as THREE from 'three'
import type { CityWorld } from '../../bases/integration/city-details/city.ts'
import { firePoint, type CityAtmosphere } from '../../bases/city-details/lighting-atmosphere/index.ts'
import { moonShare, nightShare } from '../../bases/city-expansion/night-lighting-plus/index.ts'
import { LAYOUT } from '../../bases/layout/index.ts'
import { Fireflies } from './fireflies.ts'
import { Asked, Num, Three } from './last-word.ts'
import { FLIES, MOONFILL, embers, fliesIn, linear } from './rules.ts'

export type NightWorld = Pick<CityWorld, 'scene' | 'plan' | 'quality' | 'view'>
/** Its own part that no method hands out. */
interface Inside { air: Pick<CityAtmosphere, 'root' | 'look'> }

const COUNT = { low: { flies: 40, embers: 24 }, more: { flies: 70, embers: 48 } } as const
const COOL = linear(MOONFILL.color)

export class BaseNight {
  readonly flies: Fireflies
  private readonly world: NightWorld
  private readonly air: Inside['air']
  private readonly asked: Asked
  private readonly color: Three | null
  private readonly power: Num | null
  private first = true

  constructor(world: NightWorld, o: { calm: boolean }) {
    this.world = world
    this.air = (world as unknown as Inside).air
    const { plan } = world
    const n = COUNT[world.quality === 'low' ? 'low' : 'more']
    const { halfWidth: w, halfDepth: d } = LAYOUT
    const box = { minX: 1 - w, maxX: w - 1, minZ: 1 - d, maxZ: d - 1 }
    // (over what is green and open, out of the streets. The caldera's own fires throw embers already.)
    const open = fliesIn(n.flies, box, (x, z, r) => plan.site.free(x, z, r), plan.heightAt, plan.seed)
    const fires = plan.faction === 'flame' || plan.faction === 'tide' ? [] : plan.places.fires.filter((f) => f.kind !== 'lantern').map(firePoint)
    this.flies = new Fireflies([...open, ...embers(n.embers, fires, plan.seed)], { ...FLIES[plan.faction], wrap: 0, calm: o.calm })
    const rim = this.air.root.getObjectByName('city-rim')
    this.color = rim instanceof THREE.DirectionalLight ? new Three(rim.color) : null
    this.power = rim instanceof THREE.DirectionalLight ? new Num(rim, 'intensity') : null
    this.asked = new Asked('base-night', () => this.wear())
    this.asked.add(this.flies.mesh)
    world.scene.add(this.asked)
  }

  step(dt: number): void {
    // (the walls' raid has its own dusk, and enemies to be seen: no lights that wander there)
    const show = this.world.view === 'outpost' ? nightShare(this.air.look) : 0
    this.flies.step(dt, show, 0, 0, 0, 0, this.first)
  }

  private wear(): void {
    this.first = false
    const moon = moonShare(this.air.look)
    const { color, power } = this
    if (!color || !power) return
    color.lean(COOL, moon * MOONFILL.lean, COOL, 0)
    const was = power.read()
    power.write(was + Math.max(0, MOONFILL.power - was) * moon)
  }

  dispose(): void {
    this.asked.removeFromParent()
    this.color?.back()
    this.power?.back()
    this.flies.dispose()
  }
}
