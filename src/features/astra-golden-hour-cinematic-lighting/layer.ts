// The golden hour laid over one scene for the length of its draw, and taken off right after: whoever sets the lights (the
// game's time of day, the city's clock, the weather) finds them exactly as it left them. Only numbers, colours and the sun's
// place change: no light is added, no shader is made, nothing is allocated once it is built.
//
// It hooks the scene's `onBeforeRender` / `onAfterRender` as the other light features do (each calls the one before it
// first, and gives back in the opposite order). Mounted before them (features mount by folder name), it works on the
// game's own values and theirs lie over it: `astra-ref-vibrant-lighting` takes some of the key's warmth back toward clear
// daylight, `astra-sunlit-arena-rim` owns the fighters' rim colour, which is left alone here.
import * as THREE from 'three'
import { shadowOffset } from '../../game/grounding.ts'
import { GOLDEN, elevationOf, easeShare, goldenShare, groundKeep, keyLean, leanHue, lowerSun, warmRoom } from './rules.ts'

type Hook = THREE.Scene['onBeforeRender']
type Vec = { value: THREE.Vector3 }

/** The sky dome's uniforms this reads and borrows (`src/game/sky-dome.ts` `skyUniforms`). */
export interface SkyUniforms {
  uHorizon: Vec
  uZenith: Vec
  uGlow: Vec
  uCloudLit: Vec
  uCloudShade: Vec
  uClimate: Vec
  uHaze: { value: number }
  uCover: { value: number }
}

const isSky = (o: THREE.Object3D): SkyUniforms | null => {
  const m = (o as THREE.Mesh).material
  if (!(o instanceof THREE.Mesh) || !(m instanceof THREE.ShaderMaterial)) return null
  const u = m.uniforms
  return u.uHorizon && u.uZenith && u.uGlow && u.uCloudLit && u.uCloudShade && u.uClimate && u.uHaze && u.uCover ? (u as unknown as SkyUniforms) : null
}

/** The sky dome of a match (a mesh among the scene's children) or of a city (one level down, in its `city-sky` group). */
export function findSky(scene: THREE.Scene): SkyUniforms | null {
  const list = scene.children
  for (let i = 0; i < list.length; i++) {
    const o = list[i]
    const u = isSky(o)
    if (u) return u
    if (o.name === 'city-sky') for (let j = 0; j < o.children.length; j++) {
      const v = isSky(o.children[j])
      if (v) return v
    }
  }
  return null
}

const lerpTo = (v: THREE.Vector3, to: readonly [number, number, number], k: number): void => {
  v.x += (to[0] - v.x) * k
  v.y += (to[1] - v.y) * k
  v.z += (to[2] - v.z) * k
}

/** What the layer is told each frame. */
export interface Frame {
  /** the layer is for what is on the screen now */
  on: boolean
  /** changes of light take effect at once (Reduce Motion; a new mode behind the loading screen) */
  snap: boolean
  /** how far the sun may be laid lower: 0 (Low, or no shadow map drawn), `GOLDEN.phoneDrop`, 1 */
  reach: number
}

export class GoldenLayer {
  /** how much of the golden hour is laid on now (0..1), and how much the light asks for */
  share = 0
  want = 0
  /** degrees the sun was laid lower in the last draw, and how often a draw had the layer on */
  dropped = 0
  draws = 0
  private readonly scene: THREE.Scene
  private readonly sun: THREE.DirectionalLight
  private readonly hemi: THREE.HemisphereLight | null
  private readonly bounce: THREE.Color | null
  private readonly move: boolean
  private sky: SkyUniforms | null
  private look = 0
  private reach = 0
  private fresh = true
  private live = true

  // what was borrowed, to give back
  private applied = false
  private moved = false
  private skyHeld = false
  private fogHeld: THREE.Color | null = null
  private bgHeld: THREE.Color | null = null
  private readonly key = new THREE.Color()
  private readonly fill = new THREE.Color()
  private readonly ground = new THREE.Color()
  private readonly up = new THREE.Color()
  private readonly fog = new THREE.Color()
  private readonly bg = new THREE.Color()
  private readonly at = new THREE.Vector3()
  private readonly aim = new THREE.Vector3()
  private readonly horizon = new THREE.Vector3()
  private readonly zenith = new THREE.Vector3()
  private readonly glow = new THREE.Vector3()
  private readonly cloudLit = new THREE.Vector3()
  private readonly cloudShade = new THREE.Vector3()
  private power = 0
  private fillPower = 0
  private bias = 0
  private haze = 0
  private readonly detach: () => void

  /** `bounce`: the light thrown up off the ground at the fighters (`ARENA_LIGHT.bounce`), if this scene has it.
   *  `move`: the sun may be laid lower (the match's sun, whose shadow box follows the view each frame). */
  constructor(scene: THREE.Scene, sun: THREE.DirectionalLight, hemi: THREE.HemisphereLight | null, bounce: THREE.Color | null, move: boolean) {
    this.scene = scene
    this.sun = sun
    this.hemi = hemi
    this.bounce = bounce
    this.move = move
    this.sky = findSky(scene)
    const had = Object.hasOwn(scene, 'onBeforeRender') ? scene.onBeforeRender : null
    const hadAfter = Object.hasOwn(scene, 'onAfterRender') ? scene.onAfterRender : null
    const self = this
    // (what the prototype has is asked for at each draw: other features listen there and let go at any time)
    const before: Hook = function (r, s, c, g, m, group) {
      ;(had ?? THREE.Scene.prototype.onBeforeRender).call(scene, r, s, c, g, m, group)
      if (self.live) self.apply()
    }
    const after: Hook = function (r, s, c, g, m, group) {
      if (self.live) self.restore()
      ;(hadAfter ?? THREE.Scene.prototype.onAfterRender).call(scene, r, s, c, g, m, group)
    }
    scene.onBeforeRender = before
    scene.onAfterRender = after
    this.detach = () => {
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

  /** The next change of light takes effect at once (a new mode, behind its loading screen). */
  jump(): void {
    this.fresh = true
  }

  /** Once a frame, outside the draw, where the lights hold what their owners set: reads how golden the light is and eases
   *  the share toward it. */
  measure(dt: number, f: Frame): void {
    if (!this.live) return
    const sun = this.sun
    if (!this.sky && ++this.look >= 60) {
      this.look = 0
      this.sky = findSky(this.scene)
    }
    let want = 0
    if (f.on && sun.visible && sun.parent) {
      const t = sun.target.position
      const p = sun.position
      want = goldenShare(elevationOf(p.x - t.x, p.y - t.y, p.z - t.z), sun.color.r, sun.color.b, sun.intensity, this.sky ? this.sky.uCover.value : 0)
    }
    this.want = want
    this.share = easeShare(this.share, want, dt, f.snap || this.fresh)
    if (this.share < 1e-3 && want === 0) this.share = 0
    this.fresh = false
    this.reach = this.move ? f.reach : 0
  }

  /** Right before the scene is drawn. */
  apply(): void {
    this.restore()
    const k = this.share
    if (k < 0.003) return
    const g = GOLDEN
    const sun = this.sun
    this.applied = true
    this.draws++
    this.key.copy(sun.color)
    this.power = sun.intensity
    leanHue(sun.color, g.key, keyLean(sun.color.r, sun.color.b) * k)
    sun.intensity *= 1 + g.keyGain * k
    this.dropped = 0
    if (this.reach > 0) this.lower(k)

    const hemi = this.hemi
    if (hemi) {
      this.fill.copy(hemi.color)
      this.ground.copy(hemi.groundColor)
      this.fillPower = hemi.intensity
      leanHue(hemi.color, g.fill, g.fillLean * k)
      hemi.intensity *= 1 + g.fillGain * k
      leanHue(hemi.groundColor, g.bounce, g.bounceLean * k * warmRoom(hemi.groundColor.r, hemi.groundColor.b, g.bounce))
      hemi.groundColor.multiplyScalar(1 + g.bounceGain * k)
    }
    if (this.bounce) {
      this.up.copy(this.bounce)
      leanHue(this.bounce, g.bounce, g.bounceLean * k * warmRoom(this.bounce.r, this.bounce.b, g.bounce))
      this.bounce.multiplyScalar(1 + g.bounceGain * k)
    }
    const fog = this.scene.fog
    if (fog) {
      this.fogHeld = fog.color
      this.fog.copy(fog.color)
      leanHue(fog.color, g.haze, g.hazeLean * k * warmRoom(fog.color.r, fog.color.b, g.haze))
    }
    const bg = this.scene.background
    if (bg instanceof THREE.Color) {
      this.bgHeld = bg
      this.bg.copy(bg)
      leanHue(bg, g.haze, g.hazeLean * k * warmRoom(bg.r, bg.b, g.haze))
    }
    const sky = this.sky
    if (sky) {
      const climate = sky.uClimate.value
      // (a moonlit or glacial sky is never golden; the fire country's ash sky is half way there already)
      const ks = k * (climate.y > 0.5 ? 0 : climate.x > 0.5 ? g.ashSky : 1)
      if (ks > 0) {
        this.skyHeld = true
        this.horizon.copy(sky.uHorizon.value)
        this.zenith.copy(sky.uZenith.value)
        this.glow.copy(sky.uGlow.value)
        this.cloudLit.copy(sky.uCloudLit.value)
        this.cloudShade.copy(sky.uCloudShade.value)
        this.haze = sky.uHaze.value
        lerpTo(sky.uHorizon.value, g.horizon, g.horizonMix * ks)
        lerpTo(sky.uZenith.value, g.zenith, g.zenithMix * ks)
        lerpTo(sky.uGlow.value, g.glow, g.glowMix * ks)
        sky.uGlow.value.multiplyScalar(1 + g.glowGain * ks)
        lerpTo(sky.uCloudLit.value, g.cloudLit, g.cloudLitMix * ks)
        lerpTo(sky.uCloudShade.value, g.cloudShade, g.cloudShadeMix * ks)
        sky.uHaze.value *= 1 + g.hazeGain * ks
      }
    }
  }

  /** The sun laid lower along its own compass bearing, so shadows run longer. The shadow box's middle is put back on a
   *  whole texel of the new view (as `src/game/sun-shadow.ts` `snapToTexel` does for the old one), so its edges do not
   *  crawl while the player runs, and the shadow's offset off the ground follows the new angle (`grounding.ts`). */
  private lower(k: number): void {
    const sun = this.sun
    const cam = sun.shadow.camera as THREE.OrthographicCamera
    // the shadow map is not drawn (Auto fallen to Low shrinks its box to a sliver): nothing to lengthen
    if (!sun.castShadow || cam.far - cam.near < 1) return
    const p = sun.position
    const t = sun.target.position
    const dx = p.x - t.x
    const dy = p.y - t.y
    const dz = p.z - t.z
    const flat = Math.sqrt(dx * dx + dz * dz)
    const len = Math.sqrt(flat * flat + dy * dy)
    if (flat < 1e-4 || dy <= 0) return
    const from = elevationOf(dx, dy, dz)
    const to = lowerSun(from, k, this.reach)
    if (to > from - 0.01) return
    this.moved = true
    this.dropped = from - to
    this.at.copy(p)
    this.aim.copy(t)
    this.bias = sun.shadow.normalBias
    const hx = dx / flat
    const hz = dz / flat
    const a = (to * Math.PI) / 180
    const ny = Math.sin(a)
    const nh = Math.cos(a)
    const nx = hx * nh
    const nz = hz * nh
    // the new view's axes: right = dir x up (flat), up = right x dir
    const rx = hz
    const rz = -hx
    const ux = hx * ny
    const uy = -nh
    const uz = hz * ny
    const span = Math.max(1e-3, cam.right)
    const texel = (2 * span) / Math.max(1, sun.shadow.mapSize.x)
    const r = t.x * rx + t.z * rz
    const u = t.x * ux + t.y * uy + t.z * uz
    const dr = Math.round(r / texel) * texel - r
    const du = Math.round(u / texel) * texel - u
    t.set(t.x + rx * dr + ux * du, t.y + uy * du, t.z + rz * dr + uz * du)
    p.set(t.x + nx * len, t.y + ny * len, t.z + nz * len)
    sun.target.updateMatrixWorld()
    sun.updateMatrixWorld()
    sun.intensity *= groundKeep(from, to)
    const was = shadowOffset(texel, dy / len)
    if (was > 0) sun.shadow.normalBias = this.bias * (shadowOffset(texel, ny) / was)
  }

  /** Right after the scene is drawn: everything back as it was. */
  restore(): void {
    if (!this.applied) return
    this.applied = false
    const sun = this.sun
    sun.color.copy(this.key)
    sun.intensity = this.power
    if (this.moved) {
      this.moved = false
      sun.position.copy(this.at)
      sun.target.position.copy(this.aim)
      sun.target.updateMatrixWorld()
      sun.updateMatrixWorld()
      sun.shadow.normalBias = this.bias
    }
    const hemi = this.hemi
    if (hemi) {
      hemi.color.copy(this.fill)
      hemi.groundColor.copy(this.ground)
      hemi.intensity = this.fillPower
    }
    if (this.bounce) this.bounce.copy(this.up)
    if (this.fogHeld) {
      this.fogHeld.copy(this.fog)
      this.fogHeld = null
    }
    if (this.bgHeld) {
      this.bgHeld.copy(this.bg)
      this.bgHeld = null
    }
    if (this.skyHeld) {
      this.skyHeld = false
      const sky = this.sky!
      sky.uHorizon.value.copy(this.horizon)
      sky.uZenith.value.copy(this.zenith)
      sky.uGlow.value.copy(this.glow)
      sky.uCloudLit.value.copy(this.cloudLit)
      sky.uCloudShade.value.copy(this.cloudShade)
      sky.uHaze.value = this.haze
    }
  }

  dispose(): void {
    if (!this.live) return
    this.restore()
    this.live = false
    this.share = this.want = 0
    this.detach()
  }
}
