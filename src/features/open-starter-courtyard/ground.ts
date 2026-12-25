// The courtyard's ground: trodden earth with its gravel, wheel tracks and damp hollows, and stone laid into it where the
// base has grown. One flat mesh; everything on it is said by one small picture of the whole yard and the scanned earth
// the game ships already.
import * as THREE from 'three'
import type { FactionId } from '../../bases/core/index.ts'
import type { CityThemeKit } from '../../bases/city-details/theme-kits/index.ts'
import type { CityQuality } from '../../bases/integration/city-details/plan.ts'
import { distanceToPolygon, type BaseLayout } from '../../bases/layout/index.ts'
import type { Shape } from '../../bases/walker/index.ts'
import { pavedAt, rutAt, troddenAt } from './yard-plan.ts'

/** The mesh the city's own floor covers (m). */
export const FIELD = { w: 78, d: 80 } as const
/** Texels a metre of the yard's picture, and metres the shade at the foot of things reaches. */
const DATA = { low: 2, medium: 4, high: 4 } as const satisfies Record<CityQuality, number>
const REACH = 1.5

/** Earth per faction: its colour where it is dry, and where it is damp or in shade; how much stands out as gravel. */
export const SOIL: Readonly<Record<FactionId, { dry: number; damp: number; gravel: number }>> = {
  flame: { dry: 0x8a6350, damp: 0x3a2925, gravel: 0.9 },
  tide: { dry: 0xa39e94, damp: 0x5b6067, gravel: 0.8 },
  stone: { dry: 0xb58a5c, damp: 0x67482e, gravel: 1 },
  gale: { dry: 0xb7a37c, damp: 0x716247, gravel: 0.75 },
}

/** Paved, shade at the foot of things, trodden, wheel tracks: a byte each, row by row from -x, -z. */
export function bakeYard(layout: BaseLayout, level: number, shapes: readonly Shape[], w: number, h: number, out: Uint8Array<ArrayBuffer> = new Uint8Array(w * h * 4)): Uint8Array<ArrayBuffer> {
  const sx = FIELD.w / w
  const sz = FIELD.d / h
  const X = (i: number): number => (i + 0.5) * sx - FIELD.w / 2
  const Z = (j: number): number => (j + 0.5) * sz - FIELD.d / 2
  for (let j = 0, k = 0; j < h; j++) for (let i = 0; i < w; i++, k += 4) {
    const x = X(i)
    const z = Z(j)
    out[k] = Math.round(255 * pavedAt(layout, level, x, z))
    out[k + 1] = 0
    out[k + 2] = Math.round(255 * troddenAt(layout, x, z))
    out[k + 3] = Math.round(255 * rutAt(x, z))
  }
  const { gateOpening } = layout.walls
  for (const s of shapes) {
    // (the War Gate's leaves swing away)
    if ((s.height ?? 1) < 0.25 || (s.minZ > gateOpening.minZ - 2 && s.minX > gateOpening.minX - 0.1 && s.maxX < gateOpening.maxX + 0.1)) continue
    const area = s.pts.map(([x, z]) => ({ x, z }))
    const [i0, i1] = [s.minX - REACH, s.maxX + REACH].map((x) => Math.round((x + FIELD.w / 2) / sx))
    const [j0, j1] = [s.minZ - REACH, s.maxZ + REACH].map((z) => Math.round((z + FIELD.d / 2) / sz))
    for (let j = Math.max(0, j0); j < Math.min(h, j1); j++) for (let i = Math.max(0, i0); i < Math.min(w, i1); i++) {
      const v = 1 - distanceToPolygon(area, X(i), Z(j)) / REACH
      if (v <= 0) continue
      const k = (j * w + i) * 4 + 1
      out[k] = Math.max(out[k], Math.round(255 * v * v))
    }
  }
  return out
}

export interface EarthScan { col: THREE.Texture; nor: THREE.Texture | null }

/** The scanned earth. Without it (no network) the yard is painted from its own picture alone. */
export async function loadEarth(quality: CityQuality): Promise<EarthScan | null> {
  const loader = new THREE.TextureLoader()
  const get = async (name: string): Promise<THREE.Texture> => {
    const t = await loader.loadAsync(`./textures/${name}.jpg`)
    t.wrapS = t.wrapT = THREE.RepeatWrapping
    t.anisotropy = quality === 'low' ? 2 : 8
    return t
  }
  try {
    const [col, nor] = await Promise.all([get('forest_ground_04_col'), quality === 'low' ? null : get('forest_ground_04_nor')])
    col.colorSpace = THREE.SRGBColorSpace
    return { col, nor }
  } catch {
    return null
  }
}

export class YardGround {
  readonly mesh: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshStandardMaterial>
  private readonly data: THREE.DataTexture
  private readonly layout: BaseLayout
  private readonly scan: EarthScan | null

  constructor(o: { layout: BaseLayout; kit: CityThemeKit; faction: FactionId; quality: CityQuality; scan: EarthScan | null }) {
    const { layout, kit, faction, quality, scan } = o
    this.layout = layout
    this.scan = scan
    const k = DATA[quality]
    const [w, h] = [FIELD.w * k, FIELD.d * k]
    this.data = new THREE.DataTexture(new Uint8Array(w * h * 4), w, h)
    this.data.magFilter = this.data.minFilter = THREE.LinearFilter
    const soil = SOIL[faction]
    const material = new THREE.MeshStandardMaterial({ name: 'courtyard-earth', roughness: 1 })
    const paver = kit.material('paver')
    material.customProgramCacheKey = () => `open-starter-courtyard|${scan ? (scan.nor ? 2 : 1) : 0}|${paver.map ? 1 : 0}${paver.normalMap ? 1 : 0}`
    material.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, {
        ocData: { value: this.data }, ocEarth: { value: scan?.col ?? null }, ocEarthN: { value: scan?.nor ?? null },
        // (looked up now: another feature may have given the paving better pictures since)
        ocSlab: { value: paver.map }, ocSlabN: { value: paver.normalMap }, ocSlabTint: { value: paver.color },
        ocDry: { value: new THREE.Color(soil.dry) }, ocDamp: { value: new THREE.Color(soil.damp) }, ocGravel: { value: soil.gravel },
      })
      s.vertexShader = s.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec2 vOc;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvOc = position.xz;')
      s.fragmentShader = s.fragmentShader
        .replace('#include <common>', `#include <common>
          varying vec2 vOc;
          uniform sampler2D ocData;
          uniform vec3 ocDry, ocDamp, ocSlabTint;
          uniform float ocGravel;
          ${scan ? 'uniform sampler2D ocEarth;' : ''}
          ${scan?.nor ? 'uniform sampler2D ocEarthN;' : ''}
          ${paver.map ? 'uniform sampler2D ocSlab;' : ''}
          ${paver.normalMap ? 'uniform sampler2D ocSlabN;' : ''}
          float ocHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
          float ocNoise(vec2 p) {
            vec2 i = floor(p), f = fract(p);
            f = f * f * (3.0 - 2.0 * f);
            return mix(mix(ocHash(i), ocHash(i + vec2(1.0, 0.0)), f.x), mix(ocHash(i + vec2(0.0, 1.0)), ocHash(i + vec2(1.0, 1.0)), f.x), f.y);
          }
          float ocLight(vec3 c) { return dot(c, vec3(0.3, 0.55, 0.15)); }`)
        // The same earth twice, turned and at another size, by turns: its pebbles are never seen to repeat.
        .replace('#include <map_fragment>', `
          vec4 ocD = texture2D(ocData, vOc / vec2(${FIELD.w.toFixed(1)}, ${FIELD.d.toFixed(1)}) + 0.5);
          float ocBroad = ocNoise(vOc * 0.13 + 3.7) * 0.62 + ocNoise(vOc * 0.47) * 0.38;
          float ocTurn = smoothstep(0.35, 0.65, ocNoise(vOc * 0.29 + 11.0));
          vec2 ocA = vOc * 0.31, ocB = vec2(vOc.x * 0.8 - vOc.y * 0.6, vOc.x * 0.6 + vOc.y * 0.8) * 0.217 + 0.4;
          ${scan
            ? 'float ocGrain = clamp(mix(ocLight(texture2D(ocEarth, ocA).rgb), ocLight(texture2D(ocEarth, ocB).rgb), ocTurn) * 9.0, 0.0, 2.6);'
            : 'float ocGrain = 0.55 + ocNoise(vOc * 23.0) * 0.5 + ocNoise(vOc * 61.0) * 0.4;'}
          // boots press the gravel in and polish the clay between
          float ocPress = ocD.b * 0.6 + ocD.a * 0.35;
          float ocRough = ocGravel * (1.0 - ocPress * 0.5);
          float ocWet = smoothstep(0.52, 0.24, ocBroad) * 0.6 + ocD.a * 0.42;
          vec3 ocSoil = mix(ocDry, ocDamp, clamp(ocWet + (1.0 - ocGrain) * 0.3 * ocRough, 0.0, 0.92));
          ocSoil *= mix(1.0, 0.36 + 0.64 * ocGrain, ocRough) * (0.86 + 0.3 * ocBroad) * (1.0 + 0.13 * ocD.b);
          float ocStone = 0.0;
          ${paver.map ? `
          vec2 ocS = vOc * 0.36;
          vec3 ocSlabC = texture2D(ocSlab, ocS).rgb * ocSlabTint;
          float ocBite = (ocLight(ocSlabC) / max(0.05, ocLight(ocSlabTint)) - 0.3) * 0.35 + (ocBroad - 0.5) * 0.7;
          ocStone = smoothstep(0.44, 0.56, ocD.r * 1.24 - 0.12 + ocBite * smoothstep(0.02, 0.3, ocD.r) * (1.0 - 0.55 * ocD.r));
          // earth is walked over the stones and stays in their joints
          ocSlabC = mix(ocSlabC, ocSoil, 0.16 + 0.2 * smoothstep(0.45, 0.7, ocBroad));
          ocSoil = mix(ocSoil, ocSlabC, ocStone);` : ''}
          diffuseColor.rgb *= ocSoil * (1.0 - 0.58 * ocD.g);`)
        .replace('#include <roughnessmap_fragment>', `
          float roughnessFactor = mix(0.97 - 0.16 * ocWet, 0.8, ocStone);`)
        .replace('#include <normal_fragment_maps>', `
          vec2 ocLean = vec2(0.0);
          ${scan?.nor ? `
          vec2 ocNa = texture2D(ocEarthN, ocA).xy * 2.0 - 1.0, ocNb = texture2D(ocEarthN, ocB).xy * 2.0 - 1.0;
          ocNb = vec2(ocNb.x * 0.8 + ocNb.y * 0.6, ocNb.y * 0.8 - ocNb.x * 0.6);
          ocLean = mix(ocNa, ocNb, ocTurn) * (1.15 - 0.55 * ocPress);` : ''}
          ${paver.normalMap && paver.map ? 'ocLean = mix(ocLean, texture2D(ocSlabN, ocS).xy * 2.0 - 1.0, ocStone);' : ''}
          normal = normalize((viewMatrix * vec4(ocLean.x, 1.0, ocLean.y, 0.0)).xyz);`)
        .replace('#include <aomap_fragment>', `
          float ocOpen = 1.0 - 0.45 * ocD.g;
          reflectedLight.indirectDiffuse *= ocOpen;
          reflectedLight.indirectSpecular *= ocOpen * mix(0.45, 1.0, ocStone);`)
    }
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(FIELD.w, FIELD.d).rotateX(-Math.PI / 2), material)
    this.mesh.name = 'courtyard-earth'
    this.mesh.receiveShadow = true
  }

  /** Lays the ground out again: the base has grown, or something was built on it. */
  lay(level: number, shapes: readonly Shape[]): void {
    const { data, width, height } = this.data.image as { data: Uint8Array<ArrayBuffer>; width: number; height: number }
    bakeYard(this.layout, level, shapes, width, height, data)
    this.data.needsUpdate = true
  }

  dispose(): void {
    this.mesh.removeFromParent()
    this.mesh.geometry.dispose()
    this.mesh.material.dispose()
    this.data.dispose()
    this.scan?.col.dispose()
    this.scan?.nor?.dispose()
  }
}
