// The walkable base by day: a pale blue sky, clean air, green country round the walls and turf in the yard. The hour stays
// the player's and the sun keeps its warmth; from twilight on everything is as it was. The sky's colours are laid over the
// hour's whenever it changes, the light is lent for the length of a draw (`world-realism-v2`), so nothing is left behind.
import * as THREE from 'three'
import type { FactionId } from '../../bases/core/types.ts'
import type { AtmosphereLook } from '../../bases/city-details/lighting-atmosphere/index.ts'
import type { CityWorld } from '../../bases/integration/city-details/city.ts'
import { CitySky } from '../../bases/integration/city-details/sky.ts'
import { groundOf, mayLie, type Ground } from '../city-ground-foliage-scatter/places.ts'
import { skyOf, type Sky } from '../city-skyline-vistas/vista.ts'
import { around } from '../combat-impact-polish/wrap.ts'
import { Loan, aroundDraw, lean } from '../world-realism-v2/light.ts'
import { Backdrop } from './backdrop.ts'
import { CITY_DAY, DAY, GREEN, YARD, dayShare } from './rules.ts'
import { Turf, findPatches } from './turf.ts'

type FullSky = Sky & { uClimate: { value: THREE.Vector3 }; uHaze: { value: number }; uCloudAlpha: { value: number }; uCloudEdge: { value: number } }

const SWATCHES = [['uHorizon', DAY.horizon], ['uMid', DAY.mid], ['uZenith', DAY.zenith], ['uCloudLit', DAY.cloudLit], ['uCloudShade', DAY.cloudShade]] as const
const to = new THREE.Vector3()

/** The day over an hour's own sky colours. `moon`: what the hour set for polar light and stars. */
export function layDay(u: FullSky, k: number, own: { haze: number; alpha: number; edge: number }): void {
  for (const [key, c] of SWATCHES) u[key].value.lerp(to.fromArray(c), k)
  u.uClimate.value.y *= 1 - k
  u.uHaze.value = own.haze + (DAY.haze - own.haze) * k
  u.uCloudAlpha.value = own.alpha + (DAY.cloudAlpha! - own.alpha) * k
  u.uCloudEdge.value = own.edge + (DAY.cloudEdge! - own.edge) * k
}

const shares = new WeakMap<CitySky, number>()

/** Every base's sky from now on; what it returns takes it back. */
export function overCitySkies(): () => void {
  const firsts = new WeakMap<CitySky, { haze: number; alpha: number; edge: number }>()
  return around(CitySky.prototype, 'update', (own, on) => function (this: CitySky, look: Readonly<AtmosphereLook>, time: number, camera: THREE.Vector3) {
    const inside = this as unknown as { previous?: unknown; uniforms: FullSky }
    const was = inside.previous
    own.call(this, look, time, camera)
    // (it writes its colours only when the look is another one)
    if (!on() || inside.previous === was) return
    const u = inside.uniforms
    let first = firsts.get(this)
    if (!first) firsts.set(this, (first = { haze: u.uHaze.value, alpha: u.uCloudAlpha.value, edge: u.uCloudEdge.value }))
    const k = dayShare(look.sunElevation, look.moon)
    shares.set(this, k)
    layDay(u, k, first)
  })
}

interface Lent { mat: THREE.MeshStandardMaterial; to: THREE.Color }

export class CityDay {
  readonly backdrop: Backdrop | null = null
  readonly turf: Turf
  private readonly world: CityWorld
  private readonly own: CitySky
  private readonly loan = new Loan()
  private readonly off: () => void
  private readonly sun: THREE.DirectionalLight | null = null
  private readonly rim: THREE.DirectionalLight | null = null
  private readonly hemi: THREE.HemisphereLight | null = null
  private readonly land: Lent[] = []
  private readonly green: number
  private readonly colours = {
    sun: new THREE.Color(CITY_DAY.sun), sky: new THREE.Color(CITY_DAY.sky), bounce: new THREE.Color(CITY_DAY.bounce),
    rim: new THREE.Color(CITY_DAY.rim), fog: new THREE.Color(CITY_DAY.fog),
  }
  private view = ''
  private gone = false

  constructor(world: CityWorld) {
    this.world = world
    this.own = (world as unknown as { sky: CitySky }).sky
    const { scene } = world
    const faction: FactionId = world.plan.faction
    this.green = GREEN[faction]
    const named = (name: string): THREE.Object3D | undefined => scene.children.find((o) => o.name === 'city-atmosphere')?.children.find((o) => o.name === name)
    const sun = named('city-sun')
    const rim = named('city-rim')
    const hemi = named('city-sky')
    if (sun instanceof THREE.DirectionalLight) this.sun = sun
    if (rim instanceof THREE.DirectionalLight) this.rim = rim
    if (hemi instanceof THREE.HemisphereLight) this.hemi = hemi
    scene.traverse((o) => {
      const mat = (o as THREE.Mesh).material
      if (!(mat instanceof THREE.MeshStandardMaterial) || this.land.some((l) => l.mat === mat)) return
      if (mat.name === 'city-land') this.land.push({ mat, to: new THREE.Color(CITY_DAY.land) })
      else if (mat.name === 'city-hills') this.land.push({ mat, to: new THREE.Color(CITY_DAY.hills) })
    })
    const sky = skyOf(scene)
    if (sky && scene.fog) {
      this.backdrop = new Backdrop(sky, scene.fog.color, world.quality, 3 + (world.plan.seed % 97))
      scene.add(this.backdrop.group)
    }
    this.turf = new Turf(scene)
    this.lay()
    this.off = aroundDraw(scene, () => this.wear(), () => this.loan.back())
  }

  /** 0..1 now. */
  get share(): number {
    return shares.get(this.own) ?? 0
  }

  /** A frame: another view of the base has other walls in it. */
  frame(): void {
    if (this.world.view !== this.view) this.lay()
  }

  private lay(): void {
    this.view = this.world.view
    const g: Ground = groundOf(this.world)
    const yard = g.areas[0]
    this.turf.lay(findPatches({
      n: Math.round(YARD.n * (0.5 + 0.5 * this.green)), tries: YARD.tries, size: YARD.size, seed: this.world.plan.seed + 5,
      spot: (rng) => ({ x: yard.minX + (yard.maxX - yard.minX) * rng(), z: yard.minZ + (yard.maxZ - yard.minZ) * rng() }),
      room: (x, z, r) => mayLie(g, x, z, r * 0.75),
    }), () => 0, this.world.plan.seed, 0.035)
  }

  private wear(): void {
    const k = this.share
    this.backdrop?.show(k)
    if (k < 0.01) return
    const { loan, colours, sun, rim, hemi } = this
    const { lean: by } = CITY_DAY
    if (sun) lean(loan.colour(sun.color), colours.sun, by.sun * k)
    if (rim) lean(loan.colour(rim.color), colours.rim, by.rim * k)
    if (hemi) {
      lean(loan.colour(hemi.color), colours.sky, by.sky * this.green * k)
      lean(loan.colour(hemi.groundColor), colours.bounce, by.bounce * k)
    }
    const fog = this.world.scene.fog as THREE.FogExp2 | null
    if (fog) {
      loan.colour(fog.color).lerp(colours.fog, by.fog * k)
      if (fog.isFogExp2) loan.number(fog, 'density', fog.density * (1 + (CITY_DAY.thin - 1) * k))
    }
    for (let i = 0; i < this.land.length; i++) {
      const l = this.land[i]
      loan.colour(l.mat.color).lerp(l.to, this.green * k)
    }
  }

  dispose(): void {
    if (this.gone) return
    this.gone = true
    this.off()
    this.backdrop?.dispose()
    this.turf.dispose()
  }
}
