// The evening over a base siege: its own sunset sinks, goes out, and the moon comes up. Numbers and colours of what the
// match has already (sun, sky light, fog, sky dome): no light, texture or shader is made.
import * as THREE from 'three'
import { Num, Three } from './last-word.ts'
import { DUSK, NIGHT, SPLIT, linear, mix, type Hour } from './rules.ts'

/** Numbers of the game that are not in the scene: the rim round its fighters, the light on what faces the camera, the
 *  gleam of its grass. */
export interface Shared {
  rim: THREE.Color
  fill: { value: number }
  blade: { value: number }
  /** colours the match sets anew from its lights each frame, which therefore follow by themselves */
  follow: readonly THREE.Color[]
}

type Uniforms = Record<string, THREE.IUniform>
const RAD = Math.PI / 180

const L = {
  duskSun: linear(DUSK.sun), moon: linear(NIGHT.moon).map((v) => v * SPLIT),
  duskSky: linear(DUSK.hemiSky), nightSky: linear(NIGHT.hemiSky),
  duskGround: linear(DUSK.hemiGround), nightGround: linear(NIGHT.hemiGround),
  duskFog: linear(DUSK.fog), nightFog: linear(NIGHT.fog),
}
const DOME = [
  ['uHorizon', 'horizon'], ['uMid', 'mid'], ['uZenith', 'zenith'], ['uGlow', 'glow'], ['uCloudLit', 'cloudLit'], ['uCloudShade', 'cloudShade'],
] as const

/** The rings of hills round a field (`skyline.ts`). */
const FAR = 'eb-far-surface'

/** The dome's own numbers, found by their names. */
function domeOf(scene: THREE.Scene): Uniforms | null {
  for (const o of scene.children) {
    const m = (o as THREE.Mesh).material
    if (m instanceof THREE.ShaderMaterial && 'uHorizon' in m.uniforms && 'uDisc' in m.uniforms) return m.uniforms
  }
  return null
}

/** `sun-shadow.ts` `snapToTexel`, in place: the shadow map moves by whole texels, so its edges do not crawl. */
export function snap(p: THREE.Vector3, dir: Readonly<THREE.Vector3>, texel: number): void {
  const l = Math.sqrt(dir.x * dir.x + dir.z * dir.z) || 1
  const rx = dir.z / l
  const rz = -dir.x / l
  const ux = -rz * dir.y
  const uy = rz * dir.x - rx * dir.z
  const uz = rx * dir.y
  const r = p.x * rx + p.z * rz
  const u = p.x * ux + p.y * uy + p.z * uz
  const dr = Math.round(r / texel) * texel - r
  const du = Math.round(u / texel) * texel - u
  p.set(p.x + rx * dr + ux * du, p.y + uy * du, p.z + rz * dr + uz * du)
}

export class SiegeDusk {
  readonly sun: THREE.DirectionalLight
  private readonly sunColor: Three
  private readonly sunPower: Num
  private readonly sunAt: Three
  private readonly targetAt: Three
  private readonly sky: Three
  private readonly ground: Three
  private readonly fill: Num
  private readonly env: Num
  private readonly exposure: Num
  private readonly fog: Three | null
  private readonly back: Three | null
  private readonly rim: Three
  private readonly eye: Num
  private readonly blade: Num
  private readonly dust: Three[] = []
  private readonly hills: { colour: Three; dusk: readonly number[]; night: readonly number[] }[] = []
  private readonly dome: { colours: Three[]; to: readonly (readonly [ArrayLike<number>, ArrayLike<number>])[]; sun: Three; moon: Num; disc: Num; clouds: Num } | null = null
  private readonly dir = new THREE.Vector3()
  private readonly at = new THREE.Vector3()

  /** Null for a scene without the match's lights. */
  static of(scene: THREE.Scene, renderer: { toneMappingExposure: number }, shared: Shared): SiegeDusk | null {
    const sun = scene.children.find((o): o is THREE.DirectionalLight => o instanceof THREE.DirectionalLight)
    const hemi = scene.children.find((o): o is THREE.HemisphereLight => o instanceof THREE.HemisphereLight)
    return sun && hemi ? new SiegeDusk(scene, renderer, sun, hemi, shared) : null
  }

  private constructor(scene: THREE.Scene, renderer: { toneMappingExposure: number }, sun: THREE.DirectionalLight, hemi: THREE.HemisphereLight, shared: Shared) {
    this.sun = sun
    this.sunColor = new Three(sun.color)
    this.sunPower = new Num(sun, 'intensity')
    this.sunAt = new Three(sun.position)
    this.targetAt = new Three(sun.target.position)
    this.sky = new Three(hemi.color)
    this.ground = new Three(hemi.groundColor)
    this.fill = new Num(hemi, 'intensity')
    this.env = new Num(scene, 'environmentIntensity')
    this.exposure = new Num(renderer, 'toneMappingExposure')
    this.fog = scene.fog ? new Three(scene.fog.color) : null
    this.back = scene.background instanceof THREE.Color ? new Three(scene.background) : null
    this.rim = new Three(shared.rim)
    this.eye = new Num(shared.fill, 'value')
    this.blade = new Num(shared.blade, 'value')
    const u = domeOf(scene)
    if (u) {
      this.dome = {
        colours: DOME.map(([name]) => new Three(u[name].value as THREE.Vector3)),
        to: DOME.map(([, key]) => [DUSK[key], NIGHT[key]] as const),
        sun: new Three(u.uSun.value as THREE.Vector3),
        moon: new Num(u.uClimate.value as THREE.Vector3, 'y'),
        disc: new Num(u.uDisc, 'value'),
        clouds: new Num(u.uCloudAlpha, 'value'),
      }
    }
    // dust, smoke and thrown earth that were told the light once, as the match began
    const seen = new Set<unknown>(shared.follow)
    scene.traverse((o) => {
      const m = (o as THREE.Mesh).material
      if (m instanceof THREE.MeshBasicMaterial && m.customProgramCacheKey() === FAR && !seen.has(m)) {
        seen.add(m)
        const own = m.color.toArray()
        this.hills.push({ colour: new Three(m.color), dusk: own.map((v, i) => v * DUSK.far[i]), night: own.map((v, i) => v * NIGHT.far[i]) })
      }
      if (!(m instanceof THREE.ShaderMaterial)) return
      for (const name of ['uSunCol', 'uSkyCol', 'uGndCol']) {
        const c = m.uniforms[name]?.value as unknown
        if (!(c instanceof THREE.Color) || seen.has(c)) continue
        seen.add(c)
        this.dust.push(new Three(c))
      }
    })
  }

  /** The hour, on everything. Right before a draw: the match has set its own numbers by then. */
  wear(o: Readonly<Hour>): void {
    const { sun } = this
    const { dusk, night, moon } = o
    // the one far light: the match's sun, sinking on its own bearing; put out; the moon on another
    const from = this.sunAt.read()
    const to = this.targetAt.read()
    const x = from[0] - to[0]
    const y = from[1] - to[1]
    const z = from[2] - to[2]
    const flat = Math.sqrt(x * x + z * z) || 1
    const far = Math.sqrt(flat * flat + y * y)
    const was = Math.atan2(y, flat)
    const up = moon ? mix(NIGHT.elevation - 12, NIGHT.elevation, o.up) * RAD : mix(was, Math.min(was, DUSK.elevation * RAD), o.down)
    const level = Math.cos(up)
    const { dir, at } = this
    if (moon) dir.set(Math.sin(NIGHT.azimuth * RAD) * level, Math.sin(up), Math.cos(NIGHT.azimuth * RAD) * level)
    else dir.set((x / flat) * level, Math.sin(up), (z / flat) * level)
    const cam = sun.shadow.camera
    at.set(to[0], to[1], to[2])
    snap(at, dir, (2 * cam.right) / sun.shadow.mapSize.x)
    this.sunAt.write(at.x + dir.x * far, at.y + dir.y * far, at.z + dir.z * far)
    this.targetAt.write(at.x, at.y, at.z)
    sun.updateMatrixWorld()
    sun.target.updateMatrixWorld()
    if (moon) {
      this.sunColor.lean(L.moon, 1, L.moon, 0)
      this.sunPower.read()
      this.sunPower.write((NIGHT.power / SPLIT) * o.beam)
    } else {
      this.sunColor.lean(L.duskSun, dusk, L.duskSun, 0)
      this.sunPower.write(this.sunPower.read() * o.beam)
    }

    this.sky.lean(L.duskSky, dusk, L.nightSky, night)
    this.ground.lean(L.duskGround, dusk, L.nightGround, night)
    this.fill.write(mix(mix(this.fill.read(), DUSK.hemi, dusk), NIGHT.hemi, night))
    this.env.write(mix(mix(this.env.read(), DUSK.env, dusk), NIGHT.env, night))
    this.exposure.write(mix(mix(this.exposure.read(), DUSK.exposure, dusk), NIGHT.exposure, night))
    this.eye.write(mix(mix(this.eye.read(), DUSK.fill, dusk), NIGHT.fill, night))
    this.blade.write(mix(this.blade.read(), NIGHT.blade, Math.max(dusk * 0.5, night)))
    this.rim.lean(NIGHT.rim, night, NIGHT.rim, 0)
    this.fog?.lean(L.duskFog, dusk, L.nightFog, night)
    this.back?.lean(L.duskFog, dusk, L.nightFog, night)
    const dark = mix(mix(1, 0.7, dusk), NIGHT.dust, night)
    for (let i = 0; i < this.dust.length; i++) this.dust[i].scale(dark)
    for (let i = 0; i < this.hills.length; i++) this.hills[i].colour.lean(this.hills[i].dusk, dusk, this.hills[i].night, night)

    const { dome } = this
    if (!dome) return
    for (let i = 0; i < dome.colours.length; i++) {
      // (the glow is the disc's own light too: it goes out with it)
      dome.colours[i].lean(dome.to[i][0], dusk, dome.to[i][1], night, DOME[i][0] === 'uGlow' ? o.veil : 1)
    }
    dome.sun.read()
    dome.sun.write(dir.x, dir.y, dir.z)
    dome.moon.write(moon ? 1 : dome.moon.read())
    dome.disc.write(dome.disc.read() * o.veil)
    dome.clouds.write(dome.clouds.read() * o.veil)
  }

  /** Everything as the match last set it. */
  bare(): void {
    for (const s of [this.sunColor, this.sunPower, this.sunAt, this.targetAt, this.sky, this.ground, this.fill, this.env, this.exposure, this.fog, this.back, this.rim, this.eye, this.blade, ...this.dust, ...this.hills.map((h) => h.colour)]) s?.back()
    const { dome } = this
    if (!dome) return
    for (const s of [...dome.colours, dome.sun, dome.moon, dome.disc, dome.clouds]) s.back()
  }
}
