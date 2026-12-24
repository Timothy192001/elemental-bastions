// The Marketplace's materials. Pictures are made once and shared by every market on the page (the paving once a
// faction); each market has its own few materials, so one can be thrown away while another stands.

import * as THREE from 'three'
import type { FactionId } from '../../core/index.ts'
import { BANNER_RATIO, bannerPixels, bannersOf, bannerById } from './banners.ts'
import { BANNER_COLUMNS } from './stalls.ts'
import type { MatId } from './shapes.ts'
import { MARKET_THEMES } from './theme.ts'
import { surfacePixels, type SurfaceId } from './surfaces.ts'

interface Surface { map: THREE.DataTexture; normalMap: THREE.DataTexture; orm: THREE.DataTexture }
const shared = new Map<string, { surface: Surface; users: number }>()

function picture(data: Uint8Array<ArrayBuffer> | Uint8ClampedArray<ArrayBuffer>, w: number, h: number, seen: boolean): THREE.DataTexture {
  const t = new THREE.DataTexture(data, w, h)
  t.colorSpace = seen ? THREE.SRGBColorSpace : THREE.NoColorSpace
  t.wrapS = t.wrapT = THREE.RepeatWrapping
  t.magFilter = THREE.LinearFilter
  t.minFilter = THREE.LinearMipmapLinearFilter
  t.generateMipmaps = true
  t.anisotropy = 4
  t.needsUpdate = true
  return t
}

function take(id: SurfaceId, size: number, faction: FactionId): { key: string; surface: Surface } {
  const key = `${id}|${size}|${id === 'paving' ? faction : ''}`
  let s = shared.get(key)
  if (!s) {
    const p = surfacePixels(id, size, faction)
    s = { users: 0, surface: { map: picture(p.color, size, size, true), normalMap: picture(p.normal, size, size, false), orm: picture(p.orm, size, size, false) } }
    shared.set(key, s)
  }
  // (a thread is 6 mm: cloth repeats more often than the metre the others do)
  if (id === 'cloth') for (const t of Object.values(s.surface) as THREE.Texture[]) t.repeat.setScalar(2.5)
  s.users++
  return { key, surface: s.surface }
}

function give(key: string): void {
  const s = shared.get(key)
  if (!s || --s.users > 0) return
  shared.delete(key)
  for (const t of Object.values(s.surface) as THREE.Texture[]) t.dispose()
}

/** How many surfaces are held right now (0 once every market is disposed). */
export const surfacesHeld = (): number => shared.size

const COLUMN = 128
const TALL = Math.round(COLUMN * BANNER_RATIO)

export class MarketMaterials {
  readonly of: Readonly<Record<MatId, THREE.Material>>
  readonly paving: THREE.MeshStandardMaterial
  /** Shared by everything that moves by itself on the graphics card. */
  readonly time = { value: 0 }
  /** 1 by day: light through the cloth; 0 at night. */
  readonly daylight = { value: 1 }
  private readonly lampLight = { value: new THREE.Color() }
  private readonly keys: string[] = []
  private readonly banners: THREE.DataTexture
  private readonly lamp: THREE.MeshBasicMaterial
  private readonly liquid: THREE.MeshStandardMaterial

  constructor(faction: FactionId, low: boolean) {
    const size = low ? 256 : 512
    this.lampLight.value.setHex(MARKET_THEMES[faction].lamp)
    const surface = (id: SurfaceId, px: number): Surface => {
      const s = take(id, px, faction)
      this.keys.push(s.key)
      return s.surface
    }
    const standard = (id: SurfaceId, px: number, o: THREE.MeshStandardMaterialParameters, bump = 1): THREE.MeshStandardMaterial => {
      const s = surface(id, px)
      const m = new THREE.MeshStandardMaterial({ vertexColors: true, map: s.map, normalMap: s.normalMap, roughnessMap: s.orm, aoMap: s.orm, metalness: 0, ...o })
      if (m.metalness > 0) m.metalnessMap = s.orm
      m.normalScale.setScalar(bump)
      m.name = `market-${id}`
      return this.patch(m)
    }
    const cloth = standard('cloth', 256, { side: THREE.DoubleSide, roughness: 1 }, 0.6)
    this.patch(cloth, true)
    this.banners = this.bannerSheet(faction)
    const banner = new THREE.MeshStandardMaterial({ vertexColors: true, map: this.banners, side: THREE.DoubleSide, roughness: 0.94, metalness: 0, name: 'market-banner' })
    this.patch(banner, true)
    this.lamp = new THREE.MeshBasicMaterial({ vertexColors: true, name: 'market-lamp' })
    this.liquid = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.12, metalness: 0, emissive: 0xffffff, name: 'market-liquid' })
    this.liquid.onBeforeCompile = (sh) => {
      sh.fragmentShader = sh.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n totalEmissiveRadiance *= vColor;')
    }
    this.liquid.customProgramCacheKey = () => 'eb-market-liquid'
    this.paving = standard('paving', size, { roughness: 1 }, 1.1)
    this.of = {
      wood: standard('wood', size, { roughness: 1 }, 0.9),
      stone: standard('stone', 256, { roughness: 1 }, 1.1),
      metal: standard('metal', 256, { metalness: 0.9, roughness: 1 }, 0.55),
      cloth,
      ware: this.patch(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.62, metalness: 0, side: THREE.DoubleSide, name: 'market-ware' })),
      glass: new THREE.MeshStandardMaterial({ vertexColors: true, transparent: true, opacity: 0.26, roughness: 0.06, metalness: 0, depthWrite: false, envMapIntensity: 1.6, name: 'market-glass' }),
      liquid: this.liquid,
      lamp: this.lamp,
      banner,
    }
    this.update(0)
  }

  /** At night whatever is near a lantern is lit by it (`aLamp`, worked out once per corner: no lights to pay for). Cloth
   *  that is loose moves in the wind, and by day the sun shows through it from behind. */
  private patch(m: THREE.MeshStandardMaterial, cloth = false): THREE.MeshStandardMaterial {
    m.onBeforeCompile = (sh) => {
      sh.uniforms.uMarketTime = this.time
      sh.uniforms.uMarketDay = this.daylight
      sh.uniforms.uMarketLamp = this.lampLight
      sh.vertexShader = `attribute float aLamp;\nvarying float vLampLit;\n${cloth ? 'attribute float aLoose;\nuniform float uMarketTime;\n' : ''}` + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
  vLampLit = aLamp;
${cloth ? `{
  float gust = 0.6 + 0.4 * sin(uMarketTime * 0.43 + position.x * 0.12);
  float w = sin(uMarketTime * 1.7 + position.x * 1.3 + position.z * 0.9) * 0.045 + sin(uMarketTime * 3.1 + position.x * 3.3 - position.y * 2.0) * 0.014;
  transformed += vec3(0.55, 0.3, 0.75) * (w * aLoose * gust);
}` : ''}`)
      sh.fragmentShader = 'uniform float uMarketDay;\nuniform vec3 uMarketLamp;\nvarying float vLampLit;\n' + sh.fragmentShader.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
  totalEmissiveRadiance += diffuseColor.rgb * uMarketLamp * (vLampLit * (1.0 - 0.94 * uMarketDay));
${cloth ? '  if (!gl_FrontFacing) totalEmissiveRadiance += diffuseColor.rgb * diffuseColor.rgb * (0.55 * uMarketDay);' : ''}`)
    }
    m.customProgramCacheKey = () => (cloth ? 'eb-market-cloth' : 'eb-market-lit')
    return m
  }

  private bannerSheet(faction: FactionId): THREE.DataTexture {
    const data = new Uint8Array(COLUMN * BANNER_COLUMNS * TALL * 4)
    const t = picture(data, COLUMN * BANNER_COLUMNS, TALL, true)
    const own = bannersOf(faction)
    ;[own[0], ...own].forEach((b, i) => this.draw(t, i, b.id))
    return t
  }

  private draw(t: THREE.DataTexture, column: number, id: string): void {
    const b = bannerById(id)
    if (!b) return
    const { data } = bannerPixels(b, COLUMN)
    const to = t.image.data as unknown as Uint8Array
    const row = COLUMN * 4
    for (let y = 0; y < TALL; y++) to.set(data.subarray(y * row, (y + 1) * row), y * row * BANNER_COLUMNS + column * row)
    t.needsUpdate = true
  }

  /** The banner over the gate; null: the faction's plainest. */
  hang(faction: FactionId, id: string | null): void {
    this.draw(this.banners, 0, id ?? bannersOf(faction)[0].id)
  }

  /** Lamps flicker, essence breathes. */
  update(time: number): void {
    this.time.value = time
    this.lamp.color.setScalar(2.1 + 0.22 * Math.sin(time * 9.1) * Math.sin(time * 5.3 + 1) + 0.12 * Math.sin(time * 17.7))
    this.liquid.emissiveIntensity = 0.2 + 0.05 * Math.sin(time * 1.3)
  }

  dispose(): void {
    for (const m of new Set([...Object.values(this.of), this.paving])) m.dispose()
    this.banners.dispose()
    for (const k of this.keys.splice(0)) give(k)
  }
}
