// The sky over the city and the land round it, coloured by the hour's look (lighting-atmosphere): one dome, one ring of
// hills and the open ground outside the walls. The dome is also what metal and water mirror (`scene.environment`).
import * as THREE from 'three'
import { makeRng, type FactionId } from '../../core/index.ts'
import { sunDirection, type AtmosphereLook } from '../../city-details/lighting-atmosphere/index.ts'
import { BASE_THEMES, LAYOUT } from '../../layout/index.ts'
import { FACTION_SKIES } from '../../../game/faction-sky.ts'
import { setSky, skyMaterial, skyUniforms } from '../../../game/sky-dome.ts'
import { OUTER } from './plan.ts'

const RADIUS = 700

export class CitySky {
  readonly group = new THREE.Group()
  private readonly dome: THREE.Mesh<THREE.SphereGeometry, THREE.ShaderMaterial>
  private readonly land: THREE.Mesh[] = []
  private env: THREE.WebGLRenderTarget | null = null

  private previous?: Readonly<AtmosphereLook>
  private readonly blend = new THREE.Vector3()
  private readonly uniforms = skyUniforms()
  private readonly palette: typeof FACTION_SKIES[FactionId]

  constructor(faction: FactionId, seed: number) {
    this.group.name = 'city-sky'
    this.palette = FACTION_SKIES[faction]
    setSky(this.uniforms, faction, this.palette)
    const material = skyMaterial(this.uniforms)
    this.dome = new THREE.Mesh(new THREE.SphereGeometry(RADIUS, 32, 20), material)
    this.dome.frustumCulled = false
    this.dome.renderOrder = -10
    this.group.add(this.dome)

    const { ground } = BASE_THEMES[faction].palette
    // open land outside the walls and the outer quarter: a frame, for the city's own channels lie under y = 0
    const soil = new THREE.MeshStandardMaterial({ color: new THREE.Color(ground).multiplyScalar(0.62), roughness: 1, name: 'city-land' })
    const w = LAYOUT.halfWidth
    const back = -LAYOUT.halfDepth
    const front = OUTER.z + OUTER.halfDepth
    const strips: THREE.BufferGeometry[] = []
    const strip = (x0: number, x1: number, z0: number, z1: number): void => {
      strips.push(new THREE.PlaneGeometry(x1 - x0, z1 - z0).rotateX(-Math.PI / 2).translate((x0 + x1) / 2, -0.06, (z0 + z1) / 2))
    }
    strip(-420, 420, front, 420)
    strip(-420, 420, -420, back)
    strip(-420, -w, back, front)
    strip(w, 420, back, front)
    for (const g of strips) this.add(new THREE.Mesh(g, soil)).receiveShadow = true

    // three rings of hills, farther ones higher: they sink into the haze by themselves
    const rng = makeRng(seed * 911 + 7)
    const rock = new THREE.MeshStandardMaterial({ color: new THREE.Color(ground).lerp(new THREE.Color(BASE_THEMES[faction].palette.wall), 0.35).multiplyScalar(0.55), roughness: 1, flatShading: true, name: 'city-hills' })
    for (const [r, high] of [[135, 13], [190, 30], [260, 58]] as const) {
      const n = 72
      const phase = [rng() * 7, rng() * 7, rng() * 7]
      const pos: number[] = []
      const index: number[] = []
      for (let i = 0; i <= n; i++) {
        const a = (i / n) * Math.PI * 2
        const k = 0.45 + 0.25 * Math.sin(a * 3 + phase[0]) + 0.2 * Math.sin(a * 7 + phase[1]) + 0.16 * Math.sin(a * 17 + phase[2])
        const y = Math.max(0.12, k) * high
        const [sx, sz] = [Math.sin(a), Math.cos(a)]
        pos.push(sx * r, -1, 20 + sz * r, sx * (r + high * 0.7), y * 0.55, 20 + sz * (r + high * 0.7), sx * (r + high * 1.5), y, 20 + sz * (r + high * 1.5))
        if (i < n) for (const j of [0, 1]) {
          const p = i * 3 + j
          index.push(p, p + 1, p + 3, p + 1, p + 4, p + 3)
        }
      }
      const g = new THREE.BufferGeometry()
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
      g.setIndex(index)
      g.computeVertexNormals()
      const m = this.add(new THREE.Mesh(g, rock))
      rock.side = THREE.DoubleSide
      m.frustumCulled = false
    }
  }

  private add(m: THREE.Mesh): THREE.Mesh {
    this.land.push(m)
    this.group.add(m)
    return m
  }

  update(look: Readonly<AtmosphereLook>, time: number, camera: THREE.Vector3): void {
    const u = this.uniforms
    u.uTime.value = time
    this.dome.position.copy(camera)
    if (look === this.previous) return
    this.previous = look
    // Ease back to the hour's colours when the player changes time.
    const k = look.signature
    const sky = this.palette
    const brightness = Math.min(1, look.hemiIntensity * 1.25)
    const top = u.uZenith.value.set(...look.hemiSky).multiplyScalar(brightness)
    top.set(top.x * 0.42, top.y * 0.6, top.z * 0.95)
    const low = u.uHorizon.value.set(...look.fogColor)
    const mid = u.uMid.value.lerpVectors(low, top, 0.6)
    for (const v of [low, mid, top]) v.set(Math.sqrt(v.x), Math.sqrt(v.y), Math.sqrt(v.z))
    const blend = this.blend
    low.lerp(blend.fromArray(sky.horizon), k)
    mid.lerp(blend.fromArray(sky.mid), k)
    top.lerp(blend.fromArray(sky.zenith), k)
    u.uCloudLit.value.copy(low).lerp(blend.fromArray(sky.cloudLit), k)
    u.uCloudShade.value.copy(mid).lerp(blend.fromArray(sky.cloudShade), k)
    u.uGlow.value.set(...look.sunColor).lerp(blend.fromArray(sky.glow), k)
    u.uLight.value = Math.min(1, look.hemiIntensity + 0.25)
    u.uDisc.value = Math.min(1, look.sunIntensity * 1.5)
    u.uClimate.value.y = Math.max(look.moon, sky.lampsOn ? k : 0)
    u.uSun.value.set(...sunDirection(look.sunAzimuth, look.sunElevation))
  }

  /** The dome as the light that comes from all round. Once an hour is reached, not every frame. */
  mirror(renderer: THREE.WebGLRenderer, scene: THREE.Scene): void {
    const maker = new THREE.PMREMGenerator(renderer)
    const only = new THREE.Scene()
    const at = this.dome.position.clone()
    this.dome.position.set(0, 0, 0)
    only.add(this.dome)
    const next = maker.fromScene(only, 0.02, 1, RADIUS * 2)
    this.group.add(this.dome)
    this.dome.position.copy(at)
    maker.dispose()
    scene.environment = next.texture
    this.env?.dispose()
    this.env = next
  }

  dispose(): void {
    this.group.removeFromParent()
    this.dome.geometry.dispose()
    this.dome.material.dispose()
    const mats = new Set<THREE.Material>()
    for (const m of this.land) {
      m.geometry.dispose()
      mats.add(m.material as THREE.Material)
    }
    for (const m of mats) m.dispose()
    this.env?.dispose()
  }
}
