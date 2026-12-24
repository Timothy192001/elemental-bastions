// The caravans' materials. The pictures are made once and shared by every caravan on the page, and let go with the last.
import * as THREE from 'three'
import type { MatId } from './shapes.ts'
import { surfacePixels, type SurfaceId } from './surfaces.ts'

interface Surface { map: THREE.DataTexture; normal: THREE.DataTexture; orm: THREE.DataTexture }
const shared = new Map<string, { surface: Surface; users: number }>()

function picture(data: Uint8Array<ArrayBuffer>, size: number, seen: boolean): THREE.DataTexture {
  const t = new THREE.DataTexture(data, size, size)
  t.colorSpace = seen ? THREE.SRGBColorSpace : THREE.NoColorSpace
  t.wrapS = t.wrapT = THREE.RepeatWrapping
  t.magFilter = THREE.LinearFilter
  t.minFilter = THREE.LinearMipmapLinearFilter
  t.generateMipmaps = true
  t.anisotropy = 4
  t.needsUpdate = true
  return t
}

function take(id: SurfaceId, size: number): { key: string; surface: Surface } {
  const key = `${id}|${size}`
  let s = shared.get(key)
  if (!s) {
    const p = surfacePixels(id, size)
    s = { users: 0, surface: { map: picture(p.color, size, true), normal: picture(p.normal, size, false), orm: picture(p.orm, size, false) } }
    // (a thread is a few millimetres: canvas repeats more often than once a metre)
    if (id === 'cloth') for (const t of [s.surface.map, s.surface.normal, s.surface.orm]) t.repeat.setScalar(3)
    shared.set(key, s)
  }
  s.users++
  return { key, surface: s.surface }
}
function give(key: string): void {
  const s = shared.get(key)
  if (!s || --s.users > 0) return
  shared.delete(key)
  s.surface.map.dispose()
  s.surface.normal.dispose()
  s.surface.orm.dispose()
}

/** How many surfaces are held right now (0 once every caravan is disposed). */
export const surfacesHeld = (): number => shared.size

export class CaravanMaterials {
  readonly of: Readonly<Record<MatId, THREE.MeshStandardMaterial | THREE.MeshBasicMaterial>>
  readonly ox: THREE.MeshStandardMaterial
  readonly coin: THREE.MeshStandardMaterial
  private readonly time = { value: 0 }
  private readonly keys: string[] = []
  private readonly glow: THREE.MeshStandardMaterial
  private day = 1
  /** 1 while a bargain is being celebrated, for the lamps and flasks. */
  flare = 0

  constructor(low: boolean) {
    const big = low ? 256 : 512
    const surface = (id: SurfaceId, size: number): Surface => {
      const s = take(id, size)
      this.keys.push(s.key)
      return s.surface
    }
    const solid = (name: string, s: Surface, bump: number, o: THREE.MeshStandardMaterialParameters = {}): THREE.MeshStandardMaterial => {
      const m = new THREE.MeshStandardMaterial({ name: `caravan-${name}`, vertexColors: true, map: s.map, normalMap: s.normal, roughnessMap: s.orm, aoMap: s.orm, roughness: 1, metalness: 0, ...o })
      m.normalScale.setScalar(bump)
      return m
    }
    const iron = surface('metal', 256)
    const cloth = solid('cloth', surface('cloth', 256), 0.7, { side: THREE.DoubleSide })
    this.windy(cloth)
    this.glow = new THREE.MeshStandardMaterial({ name: 'caravan-glow', vertexColors: true, roughness: 0.16, metalness: 0, emissive: 0xffffff })
    this.glow.onBeforeCompile = (sh) => {
      sh.fragmentShader = sh.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n totalEmissiveRadiance *= vColor;')
    }
    this.glow.customProgramCacheKey = () => 'eb-caravan-glow'
    this.of = {
      wood: solid('wood', surface('wood', big), 0.9),
      metal: solid('metal', iron, 0.6, { metalness: 0.88, metalnessMap: iron.orm }),
      cloth,
      ware: solid('ware', iron, 0.35, { roughness: 1.25, side: THREE.DoubleSide }),
      glow: this.glow,
    }
    this.coin = new THREE.MeshStandardMaterial({ name: 'caravan-coin', color: 0xe0ac45, metalness: 1, roughness: 0.27, normalMap: iron.normal, envMapIntensity: 1.5 })
    this.coin.normalScale.setScalar(0.25)
    this.ox = this.coat(surface('hair', 256))
    this.update(0, 0)
  }

  /** Canvas breathes on its hoops, hems and pennons flutter, and the sun shows through from behind. */
  private windy(m: THREE.MeshStandardMaterial): void {
    m.onBeforeCompile = (sh) => {
      sh.uniforms.uCaravanTime = this.time
      sh.vertexShader = 'attribute float aLoose;\nuniform float uCaravanTime;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
  {
    float gust = 0.65 + 0.35 * sin(uCaravanTime * 0.41);
    float w = sin(uCaravanTime * 2.1 + position.z * 2.6 + position.y * 1.3) * 0.045 + sin(uCaravanTime * 4.7 + position.z * 6.1 - position.y * 3.0) * 0.016;
    transformed += vec3(0.85, 0.28, 0.12) * (w * aLoose * gust);
  }`)
      sh.fragmentShader = sh.fragmentShader.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
  if (!gl_FrontFacing) totalEmissiveRadiance += diffuseColor.rgb * diffuseColor.rgb * uCaravanDay;`).replace('#include <common>', '#include <common>\nuniform float uCaravanDay;')
      sh.uniforms.uCaravanDay = this.through
    }
    m.customProgramCacheKey = () => 'eb-caravan-cloth'
  }
  private readonly through = { value: 0.4 }

  /** Hair that lies along the body, seen from three sides so that no seam shows; horn, hoof and eye are smooth. */
  private coat(s: Surface): THREE.MeshStandardMaterial {
    const m = new THREE.MeshStandardMaterial({ name: 'caravan-ox', vertexColors: true, roughness: 0.86, metalness: 0 })
    m.onBeforeCompile = (sh) => {
      sh.uniforms.uHair = { value: s.map }
      sh.vertexShader = 'attribute float aGloss;\nvarying float vGloss;\nvarying vec3 vStand;\nvarying vec3 vStandN;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n  vGloss = aGloss;\n  vStand = position;\n  vStandN = normal;')
      sh.fragmentShader = `uniform sampler2D uHair;\nvarying float vGloss;\nvarying vec3 vStand;\nvarying vec3 vStandN;
float ebHair(vec3 p, vec3 n) {
  vec3 w = pow(abs(n), vec3(4.0));
  w /= w.x + w.y + w.z;
  // two lengths of hair over each other; it lies down the flanks and back along the spine
  vec2 bow = vec2(p.y * 0.55 + sin(p.y * 5.0 + p.z * 3.0) * 0.03, 0.0);
  float side = texture2D(uHair, vec2(p.z * 3.1, p.y * 2.6) + bow).g * 0.6 + texture2D(uHair, vec2(p.z * 6.7 + 0.3, p.y * 5.9) + bow).g * 0.4;
  float top = texture2D(uHair, vec2(p.x * 3.3, p.z * 2.7)).g * 0.6 + texture2D(uHair, vec2(p.x * 7.1 + 0.4, p.z * 5.7)).g * 0.4;
  float front = texture2D(uHair, vec2(p.x * 3.3 + 0.7, p.y * 2.6)).g * 0.6 + texture2D(uHair, vec2(p.x * 7.1, p.y * 5.9)).g * 0.4;
  return side * w.x + top * w.y + front * w.z;
}
` + sh.fragmentShader
        .replace('#include <color_fragment>', `#include <color_fragment>
  float ebH = ebHair(vStand, normalize(vStandN));
  float ebCoat = 1.0 - smoothstep(0.02, 0.3, vGloss);
  float ebWet = 0.0;
  diffuseColor.rgb *= mix(1.0, 0.6 + ebH * 0.56, ebCoat);
  if (vStand.z > 1.1 && vGloss < 0.58) {
    // the face, finer than the skin's own corners: nostrils, the wet bare muzzle, the mouth, dark lids
    vec3 f = vec3(abs(vStand.x), vStand.yz);
    float bare = smoothstep(1.43, 1.47, f.z + (ebH - 0.7) * 0.05);
    float lid = length((f - vec3(0.083, 1.284, 1.196)) * vec3(0.8, 1.25, 0.8));
    vec2 n = vec2(f.x - 0.05 - (f.y - 1.05) * 0.45, f.y - 1.052);
    float nostril = length(n * vec2(1.0, 0.72)) + max(0.0, 1.45 - f.z);
    float mouth = abs(f.y - 1.0 - 0.012 * sin(f.x * 30.0)) + max(0.0, 1.27 - f.z) * 0.4;
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(dot(diffuseColor.rgb, vec3(0.33))) * vec3(0.5, 0.42, 0.4), bare * 0.75);
    diffuseColor.rgb *= 1.0 - 0.93 * smoothstep(0.021, 0.013, nostril);
    diffuseColor.rgb *= 1.0 - 0.7 * smoothstep(0.007, 0.002, mouth);
    diffuseColor.rgb *= 1.0 - 0.72 * smoothstep(0.043, 0.024, lid);
    ebWet = bare * 0.5;
  }`)
        .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n  roughnessFactor = mix(roughnessFactor + (0.7 - ebH) * 0.25, 0.12, clamp(max(vGloss, ebWet), 0.0, 1.0));')
    }
    m.customProgramCacheKey = () => 'eb-caravan-ox'
    return m
  }

  /** 1 by day, 0 at night. */
  setDaylight(day: number): void {
    this.day = Math.min(1, Math.max(0, day))
    this.through.value = 0.45 * this.day
  }

  update(dt: number, time: number): void {
    this.time.value = time
    this.flare = Math.max(0, this.flare - dt / 1.6)
    const flicker = 1 + 0.07 * Math.sin(time * 9.7) * Math.sin(time * 5.1 + 1) + 0.04 * Math.sin(time * 19)
    this.glow.emissiveIntensity = (0.55 + 2.2 * (1 - this.day)) * flicker + this.flare * 2.4
  }

  dispose(): void {
    for (const m of [...Object.values(this.of), this.ox, this.coin]) m.dispose()
    for (const k of this.keys.splice(0)) give(k)
  }
}
