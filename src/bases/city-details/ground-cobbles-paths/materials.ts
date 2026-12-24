// Every material of a skin, made once and shared by all pieces that wear it (counted, so the last one out frees them).
import * as THREE from 'three'
import { fluidMaterial, type FluidUniforms } from './fluid.ts'
import { DRESSED_TILE, paintCobbles, paintDressed, paintField, paintMosaic, roadPattern, type Picture } from './pictures.ts'
import { flagPattern } from './patterns.ts'
import { GROUND_DETAIL, type GroundQuality, type ThemeConfig } from './theme.ts'

/** The medallion's picture is painted for this radius (m) and stretched a little for others. */
const MOSAIC_RADIUS = 4

export interface GroundMaterials {
  cobble: THREE.MeshStandardMaterial
  field: THREE.MeshStandardMaterial
  /** cut stone; coloured by the geometry (and by each instance) */
  dressed: THREE.MeshStandardMaterial
  mosaic: THREE.MeshStandardMaterial
  metal: THREE.MeshStandardMaterial
  glow: THREE.MeshStandardMaterial
  fluid: THREE.MeshStandardMaterial
  embers: THREE.PointsMaterial
  /** metres a tile of the pictures covers */
  cobbleTile: number
  fieldTile: number
  dressedTile: number
}

export interface GroundLibrary {
  mats: GroundMaterials
  /** seconds; the furthest clock of all pieces that share it */
  time: number
  tick(time: number): void
  release(): void
}

function texture(data: Uint8Array<ArrayBuffer>, p: Picture, srgb: boolean, anisotropy: number, wrapY = true): THREE.DataTexture {
  const t = new THREE.DataTexture(data, p.width, p.height, THREE.RGBAFormat)
  t.wrapS = THREE.RepeatWrapping
  t.wrapT = wrapY ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping
  t.magFilter = THREE.LinearFilter
  t.minFilter = THREE.LinearMipmapLinearFilter
  t.generateMipmaps = true
  t.anisotropy = anisotropy
  if (srgb) t.colorSpace = THREE.SRGBColorSpace
  t.needsUpdate = true
  return t
}

function painted(name: string, p: Picture, anisotropy: number, wrapY = true): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({
    name,
    vertexColors: true,
    map: texture(p.color, p, true, anisotropy, wrapY),
    normalMap: texture(p.normal, p, false, anisotropy, wrapY),
    roughnessMap: texture(p.rough, p, false, 1, wrapY),
    roughness: 1,
    metalness: 0,
  })
  if (p.glow) {
    m.emissiveMap = texture(p.glow, p, true, 1, wrapY)
    m.emissive.set(0xffffff)
  }
  return m
}

interface Shared {
  mats: GroundMaterials
  uniforms: FluidUniforms
  time: number
  users: number
}

const shelf = new Map<string, Shared>()

/** How many skins are in memory (for checks). */
export const librariesInUse = (): number => shelf.size

function build(t: ThemeConfig, quality: GroundQuality): Shared {
  const d = GROUND_DETAIL[quality]
  const p = t.palette
  const uniforms: FluidUniforms = { uCdTime: { value: 0 } }
  const mats: GroundMaterials = {
    cobble: painted('cd-cobble', paintCobbles(t, d.cobblePx), d.anisotropy),
    field: painted('cd-field', paintField(t, d.fieldPx), d.anisotropy),
    dressed: painted('cd-dressed', paintDressed(256), Math.min(4, d.anisotropy)),
    mosaic: painted('cd-mosaic', paintMosaic(t, MOSAIC_RADIUS, d.mosaicPx), d.anisotropy, false),
    metal: new THREE.MeshStandardMaterial({ name: 'cd-metal', vertexColors: true, roughness: 0.46, metalness: 0.72 }),
    glow: new THREE.MeshStandardMaterial({ name: 'cd-glow', color: p.glow, emissive: p.glow, emissiveIntensity: 0.6, roughness: 0.4 }),
    fluid: fluidMaterial(t, uniforms),
    embers: new THREE.PointsMaterial({ name: 'cd-embers', color: p.glow, size: 0.07, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }),
    cobbleTile: roadPattern(t).tile,
    fieldTile: flagPattern(0).tile,
    dressedTile: DRESSED_TILE,
  }
  mats.embers.onBeforeCompile = (s) => {
    s.uniforms.uCdTime = uniforms.uCdTime
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uCdTime;\nattribute vec2 aRise;\nvarying float vLife;')
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vLife = fract(uCdTime * aRise.y + aRise.x);
        transformed.y += vLife * 1.5;
        transformed.x += sin(vLife * 7.0 + aRise.x * 40.0) * 0.14 * vLife;`,
      )
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vLife;')
      .replace(
        '#include <map_particle_fragment>',
        'diffuseColor.a *= smoothstep(0.5, 0.05, length(gl_PointCoord - 0.5)) * smoothstep(0.0, 0.12, vLife) * (1.0 - vLife);',
      )
  }
  mats.embers.customProgramCacheKey = () => 'eb-cd-embers'
  return { mats, uniforms, time: 0, users: 0 }
}

/** The skin's materials; call `release` when the piece goes. */
export function groundLibrary(theme: ThemeConfig, quality: GroundQuality): GroundLibrary {
  const key = `${quality}|${JSON.stringify(theme)}`
  let s = shelf.get(key)
  if (!s) shelf.set(key, (s = build(theme, quality)))
  const lib = s
  lib.users++
  let out = false
  return {
    mats: lib.mats,
    get time() {
      return lib.time
    },
    tick(time) {
      // several pieces may share this: the clock is the furthest one, so nothing runs double
      if (time <= lib.time) return
      lib.time = time
      lib.uniforms.uCdTime.value = time
      const breath = 0.5 + 0.5 * Math.sin(time * 1.3) * Math.sin(time * 0.47 + 1)
      lib.mats.glow.emissiveIntensity = 0.45 + 0.5 * breath
      if (lib.mats.cobble.emissiveMap) lib.mats.cobble.emissiveIntensity = 0.8 + 0.7 * breath
    },
    release() {
      if (out) return
      out = true
      if (--lib.users > 0) return
      shelf.delete(key)
      for (const m of Object.values(lib.mats)) {
        if (!(m instanceof THREE.Material)) continue
        for (const v of Object.values(m)) if (v instanceof THREE.Texture) v.dispose()
        m.dispose()
      }
    },
  }
}
