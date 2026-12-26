// The light, for the length of a draw: put on right before a scene is drawn and taken off right after, so whoever sets
// the lights finds them as they were left and nothing has to be undone later. Only numbers and colours change: no light
// is added and no shader is made. The picture's tone curve is ACES already; its exposure is set for this light.
import * as THREE from 'three'
import type { FactionId } from '../../bases/core/index.ts'
import { DAYLIGHT, DUEL_DEPTH, FIELD, FIRES, LIGHTS, MOON, mute, muteVector } from './looks.ts'

type Hook = THREE.Scene['onBeforeRender']

/** Calls `wear` last before this one scene is drawn and `bare` first after it. Returns what lets go again. */
export function aroundDraw(scene: THREE.Scene, wear: (renderer: THREE.WebGLRenderer, camera: THREE.Camera) => void, bare: () => void): () => void {
  const had = Object.hasOwn(scene, 'onBeforeRender') ? scene.onBeforeRender : null
  const hadAfter = Object.hasOwn(scene, 'onAfterRender') ? scene.onAfterRender : null
  const proto = THREE.Scene.prototype
  let live = true
  // (what the prototype has is asked for at each draw: other features listen there and let go at any time)
  const before: Hook = (...args) => {
    ;(had ?? proto.onBeforeRender).apply(scene, args)
    if (live) wear(args[0], args[2])
  }
  const after: Hook = (...args) => {
    if (live) bare()
    ;(hadAfter ?? proto.onAfterRender).apply(scene, args)
  }
  scene.onBeforeRender = before
  scene.onAfterRender = after
  return () => {
    if (!live) return
    live = false
    bare()
    const own = scene as Partial<Pick<THREE.Scene, 'onBeforeRender' | 'onAfterRender'>>
    if (scene.onBeforeRender === before) {
      if (had) scene.onBeforeRender = had
      else delete own.onBeforeRender
    }
    if (scene.onAfterRender === after) {
      if (hadAfter) scene.onAfterRender = hadAfter
      else delete own.onAfterRender
    }
  }
}

/** Numbers and colours borrowed for a draw, and given back in the opposite order. Allocates only until it knows them all. */
export class Loan {
  private readonly slots: { at: Record<string, number>; key: string; was: number }[] = []
  private readonly colours: { at: THREE.Color; was: THREE.Color }[] = []
  private readonly vectors: { at: THREE.Vector3; was: THREE.Vector3 }[] = []
  private n = 0
  private c = 0
  private v = 0

  number(at: object, key: string, value: number): void {
    const o = at as Record<string, number>
    const s = (this.slots[this.n++] ??= { at: o, key, was: 0 })
    s.at = o
    s.key = key
    s.was = o[key]
    o[key] = value
  }

  colour(at: THREE.Color): THREE.Color {
    const s = (this.colours[this.c++] ??= { at, was: new THREE.Color() })
    s.at = at
    s.was.copy(at)
    return at
  }

  vector(at: THREE.Vector3): THREE.Vector3 {
    const s = (this.vectors[this.v++] ??= { at, was: new THREE.Vector3() })
    s.at = at
    s.was.copy(at)
    return at
  }

  back(): void {
    while (this.n) {
      const s = this.slots[--this.n]
      s.at[s.key] = s.was
    }
    while (this.c) {
      const s = this.colours[--this.c]
      s.at.copy(s.was)
    }
    while (this.v) {
      const s = this.vectors[--this.v]
      s.at.copy(s.was)
    }
  }
}

const mix = THREE.MathUtils.lerp
const SKY_COLOURS = ['uHorizon', 'uMid', 'uZenith', 'uCloudLit', 'uCloudShade'] as const
const FLAME = new THREE.Color(FIRES.colour)
const FIRE = /^(city-fire-light|night-lantern)/

interface Colours { sun: THREE.Color; sky: THREE.Color; bounce: THREE.Color; rim: THREE.Color }
const coloursOf = (f: FactionId): Colours => {
  const l = LIGHTS[f]
  return { sun: new THREE.Color(l.sun), sky: new THREE.Color(l.sky), bounce: new THREE.Color(l.bounce), rim: new THREE.Color(l.rim) }
}

/** Brings a colour's hue towards another's and keeps how bright it is. */
export function lean(c: THREE.Color, to: THREE.Color, k: number): THREE.Color {
  const y = 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b
  const ty = 0.2126 * to.r + 0.7152 * to.g + 0.0722 * to.b || 1
  const g = y / ty
  c.r = mix(c.r, to.r * g, k)
  c.g = mix(c.g, to.g * g, k)
  c.b = mix(c.b, to.b * g, k)
  return c
}

/** The walkable city's own lights. */
export class CityLight {
  /** what the surface layer multiplies the light from all round by */
  readonly shade = new THREE.Vector3(1, 1, 1)
  private readonly loan = new Loan()
  private readonly faction: FactionId
  private readonly to: Colours
  private readonly scene: THREE.Scene
  private readonly moon: () => number
  private readonly sun: THREE.DirectionalLight
  private readonly rim: THREE.DirectionalLight
  private readonly hemi: THREE.HemisphereLight
  private readonly fires: THREE.PointLight[] = []
  private readonly sky: Record<string, THREE.IUniform> | null

  private constructor(scene: THREE.Scene, faction: FactionId, moon: () => number, sun: THREE.DirectionalLight, rim: THREE.DirectionalLight, hemi: THREE.HemisphereLight) {
    this.scene = scene
    this.faction = faction
    this.moon = moon
    this.sun = sun
    this.rim = rim
    this.hemi = hemi
    this.to = coloursOf(faction)
    scene.traverse((o) => {
      if (o instanceof THREE.PointLight && (FIRE.test(o.name) || FIRE.test(o.parent?.name ?? ''))) this.fires.push(o)
    })
    const dome = scene.children.find((o) => o.name === 'city-sky')?.children.find((o): o is THREE.Mesh => o instanceof THREE.Mesh && o.material instanceof THREE.ShaderMaterial)
    this.sky = dome ? (dome.material as THREE.ShaderMaterial).uniforms : null
  }

  /** Null for a scene that is not a city's. `moon`: 0 by day, 1 under the moon. */
  static of(scene: THREE.Scene, faction: FactionId, moon: () => number): CityLight | null {
    const air = scene.children.find((o) => o.name === 'city-atmosphere')
    const named = (name: string): THREE.Object3D | undefined => air?.children.find((o) => o.name === name)
    const sun = named('city-sun')
    const rim = named('city-rim')
    const hemi = named('city-sky')
    if (!(sun instanceof THREE.DirectionalLight) || !(rim instanceof THREE.DirectionalLight) || !(hemi instanceof THREE.HemisphereLight)) return null
    return new CityLight(scene, faction, moon, sun, rim, hemi)
  }

  wear(renderer: { toneMappingExposure: number }): void {
    this.bare() // (a draw that broke off)
    const { loan, sun, rim, hemi, scene, to, sky } = this
    const l = LIGHTS[this.faction]
    const moon = Math.min(1, Math.max(0, this.moon()))
    const k = mix(1, MOON, moon)
    const times = (n: number): number => mix(1, n, k)
    this.shade.set(times(l.shade[0]), times(l.shade[1]), times(l.shade[2]))
    lean(loan.colour(sun.color), to.sun, l.sunBy * k)
    lean(loan.colour(hemi.color), to.sky, 0.6 * k)
    lean(loan.colour(hemi.groundColor), to.bounce, 0.55 * k)
    lean(loan.colour(rim.color), to.rim, 0.5 * k)
    loan.number(sun, 'intensity', sun.intensity * times(l.key))
    loan.number(hemi, 'intensity', hemi.intensity * times(l.fill))
    loan.number(rim, 'intensity', rim.intensity * times(l.edge))
    loan.number(scene, 'environmentIntensity', scene.environmentIntensity * times(l.env))
    loan.number(renderer, 'toneMappingExposure', renderer.toneMappingExposure * times(l.exposure))
    const { fog } = scene
    if (fog instanceof THREE.FogExp2) {
      mute(loan.colour(fog.color), times(l.haze))
      loan.number(fog, 'density', fog.density * times(l.air))
    }
    for (const f of this.fires) {
      if (f.intensity <= 0) continue
      loan.number(f, 'intensity', f.intensity * mix(FIRES.day, FIRES.night, moon))
      if (this.faction !== 'tide') lean(loan.colour(f.color), FLAME, FIRES.warm) // (Tide's lamps burn blue)
    }
    if (sky) for (const name of SKY_COLOURS) {
      const v = sky[name]?.value
      if (v instanceof THREE.Vector3) muteVector(loan.vector(v), times(l.dome))
    }
  }

  bare(): void { this.loan.back() }
}

/** A match's field: the same thought, faintly, for its maps and hours have looks of their own (`sky.ts`, `grade.ts`). The
 *  one place where the features' own cast lies on the match's sun and sky (`astra-visual-unity-v5` had a second one). */
export class FieldLight {
  /** two people on a small field: a stronger sun against less light from all round, so its forms and shadows stand out */
  duel = false
  private readonly loan = new Loan()
  private readonly all: Readonly<Record<FactionId, Colours>> = { flame: coloursOf('flame'), tide: coloursOf('tide'), stone: coloursOf('stone'), gale: coloursOf('gale') }
  private readonly warm = new THREE.Color(DAYLIGHT.sun)
  private readonly cool = new THREE.Color(DAYLIGHT.sky)
  private readonly faction: () => FactionId
  private sun: THREE.DirectionalLight | undefined
  private hemi: THREE.HemisphereLight | undefined
  private readonly scene: THREE.Scene

  constructor(scene: THREE.Scene, faction: () => FactionId) {
    this.scene = scene
    this.faction = faction
  }

  /** The field's own two lights: looked for as a match begins. */
  find(): boolean {
    this.sun = this.scene.children.find((o): o is THREE.DirectionalLight => o instanceof THREE.DirectionalLight)
    this.hemi = this.scene.children.find((o): o is THREE.HemisphereLight => o instanceof THREE.HemisphereLight)
    return !!this.sun && !!this.hemi
  }

  wear(): void {
    this.bare()
    const { sun, hemi, loan, scene } = this
    if (!sun || !hemi) return
    const to = this.all[this.faction()]
    loan.colour(sun.color)
    loan.colour(hemi.color)
    loan.colour(hemi.groundColor)
    // by day only: a sun bluer than it is red is the moon
    const day = sun.color.b > sun.color.r ? 0 : Math.min(1, Math.max(0, sun.intensity - 1))
    sun.color.lerp(this.warm, DAYLIGHT.sunBy * day)
    hemi.color.lerp(this.cool, DAYLIGHT.skyBy * day)
    lean(hemi.color, to.sky, 0.6 * FIELD)
    lean(hemi.groundColor, to.bounce, 0.6 * FIELD)
    const deep = this.duel ? DUEL_DEPTH : null
    loan.number(sun, 'intensity', sun.intensity * mix(1, 1.2, FIELD) * (deep ? mix(1, deep.key, day) : 1))
    loan.number(hemi, 'intensity', hemi.intensity * mix(1, 0.75, FIELD) * (deep ? mix(1, deep.fill, day) : 1))
    if (deep) loan.number(scene, 'environmentIntensity', scene.environmentIntensity * mix(1, deep.env, day))
  }

  bare(): void { this.loan.back() }
}
