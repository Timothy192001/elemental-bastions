// The painted surfaces as physically based materials. Textures are painted once and shared by every Stone city on the
// page (counted, and freed with the last one); each city has its own materials, since its colours are its own.
import * as THREE from 'three'
import { TILE, paintSurface, type SurfaceId } from './surfaces.ts'
import type { StoneTheme } from './theme.ts'

export const STONE_MATERIALS = ['granite', 'monolith', 'freestone', 'sandstone', 'carved', 'paving', 'soil', 'clay', 'oak', 'bronze', 'leaves', 'ember', 'inlay', 'shadow'] as const
export type StoneMaterialId = (typeof STONE_MATERIALS)[number]
export type StoneMaterials = Readonly<Record<StoneMaterialId, THREE.MeshStandardMaterial>>

interface Shared {
  map: THREE.DataTexture
  normal: THREE.DataTexture
  orm: THREE.DataTexture
  mean: readonly [number, number, number]
  users: number
}
const shelf = new Map<string, Shared>()

function texture(data: Uint8Array, size: number, srgb: boolean): THREE.DataTexture {
  const t = new THREE.DataTexture(data as Uint8Array<ArrayBuffer>, size, size, THREE.RGBAFormat)
  t.wrapS = t.wrapT = THREE.RepeatWrapping
  t.minFilter = THREE.LinearMipmapLinearFilter
  t.magFilter = THREE.LinearFilter
  t.generateMipmaps = true
  t.anisotropy = 4
  if (srgb) t.colorSpace = THREE.SRGBColorSpace
  t.needsUpdate = true
  return t
}

function borrow(id: SurfaceId, size: number): Shared {
  const key = `${id}@${size}`
  let s = shelf.get(key)
  if (!s) {
    const p = paintSurface(id, size)
    s = { map: texture(p.color, size, true), normal: texture(p.normal, size, false), orm: texture(p.orm, size, false), mean: p.mean, users: 0 }
    shelf.set(key, s)
  }
  s.users++
  return s
}

function giveBack(id: SurfaceId, size: number): void {
  const key = `${id}@${size}`
  const s = shelf.get(key)
  if (!s || --s.users > 0) return
  s.map.dispose()
  s.normal.dispose()
  s.orm.dispose()
  shelf.delete(key)
}

/** How many painted surfaces are held right now (for tests and memory checks). */
export const sharedSurfaces = (): number => shelf.size

/** 512, or 256 where the pointer is a finger. */
export function defaultTextureSize(): number {
  return typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches ? 256 : 512
}

/** The tint that makes a surface come out as `hex` on average. */
function tint(hex: number, mean: readonly [number, number, number]): THREE.Color {
  const c = new THREE.Color(hex)
  return c.setRGB(c.r / mean[0], c.g / mean[1], c.b / mean[2])
}

export interface StoneKit {
  materials: StoneMaterials
  /** Seconds, for whatever moves in the wind. */
  time: { value: number }
  dispose(): void
}

/** Moss: in the joints, on whatever faces up, and thickest where the geometry's `aMoss` says (feet of walls, ledges). */
function growMoss(mat: THREE.MeshStandardMaterial, u: { uMossTex: THREE.IUniform; uMossTint: THREE.IUniform; uMoss: THREE.IUniform }): void {
  mat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, u)
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aMoss;\nvarying float vMoss;\nvarying vec3 vMossAt;\nvarying vec3 vMossN;')
      .replace(
        '#include <project_vertex>',
        `#include <project_vertex>
        vec4 mossAt = vec4( transformed, 1.0 );
        vec3 mossN = objectNormal;
        #ifdef USE_INSTANCING
          mossAt = instanceMatrix * mossAt;
          mossN = mat3( instanceMatrix ) * mossN;
        #endif
        vMossAt = mossAt.xyz;
        vMossN = normalize( mossN );
        vMoss = aMoss;`,
      )
    s.fragmentShader = s.fragmentShader
      .replace(
        '#include <common>',
        '#include <common>\nuniform sampler2D uMossTex;\nuniform vec3 uMossTint;\nuniform float uMoss;\nvarying float vMoss;\nvarying vec3 vMossAt;\nvarying vec3 vMossN;\nfloat mossK = 0.0;',
      )
      .replace(
        '#include <map_fragment>',
        `#include <map_fragment>
        {
          // Seen square on, whichever way the stone faces.
          vec3 facing = abs( vMossN );
          vec2 flatAt = facing.y > 0.7 ? vMossAt.xz : facing.x > facing.z ? vMossAt.zy : vMossAt.xy;
          float blot = texture2D( uMossTex, flatAt * 0.13 ).a;
          vec4 tuft = texture2D( uMossTex, flatAt * 0.9 );
          float low = 1.0 - sampledDiffuseColor.a;
          float want = vMoss * 0.75 + max( vMossN.y, 0.0 ) * 0.3 + low * 0.5 + ( blot - 0.5 ) * 1.1 + ( tuft.a - 0.5 ) * 0.3;
          mossK = smoothstep( 1.02, 1.32, want + uMoss * 0.62 ) * step( 0.01, uMoss );
          diffuseColor.rgb = mix( diffuseColor.rgb, uMossTint * tuft.rgb * ( 0.62 + 0.38 * sampledDiffuseColor.a ), mossK * 0.94 );
        }`,
      )
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix( roughnessFactor, 1.0, mossK );')
  }
  mat.customProgramCacheKey = () => 'eb-stone-moss'
}

/** Leaves stir; the higher above their root, the more. */
function stir(mat: THREE.MeshStandardMaterial, time: THREE.IUniform): void {
  mat.onBeforeCompile = (s) => {
    s.uniforms.uTime = time
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform float uTime;\nattribute float aSway;').replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
      #ifdef USE_INSTANCING
        float swayAt = instanceMatrix[3].x * 0.7 + instanceMatrix[3].z * 0.9;
      #else
        float swayAt = 0.0;
      #endif
      transformed.x += aSway * ( sin( uTime * 1.3 + swayAt ) * 0.05 + sin( uTime * 3.7 + swayAt * 2.0 + position.z * 3.0 ) * 0.015 );
      transformed.z += aSway * cos( uTime * 1.1 + swayAt * 1.3 ) * 0.035;`,
    )
  }
  mat.customProgramCacheKey = () => 'eb-stone-leaf'
}

const MOSSY: readonly StoneMaterialId[] = ['granite', 'monolith', 'freestone', 'sandstone', 'carved', 'paving', 'clay', 'soil']

export function makeStoneKit(theme: StoneTheme, size: number): StoneKit {
  const used: SurfaceId[] = []
  const take = (id: SurfaceId): Shared => {
    used.push(id)
    return borrow(id, size)
  }
  const time = { value: 0 }
  const make = (id: SurfaceId, hex: number, relief = 1): THREE.MeshStandardMaterial => {
    const s = take(id)
    const k = relief * theme.relief
    return new THREE.MeshStandardMaterial({
      color: tint(hex, s.mean),
      map: s.map,
      normalMap: s.normal,
      normalScale: new THREE.Vector2(k, k),
      aoMap: s.orm,
      roughnessMap: s.orm,
      roughness: 1,
      metalness: 0,
      vertexColors: true,
    })
  }
  const bronze = make('bronze', theme.bronze)
  bronze.metalness = 1
  bronze.metalnessMap = bronze.roughnessMap
  const leaves = make('leaves', theme.leaf)
  leaves.alphaTest = 0.45
  leaves.side = THREE.DoubleSide
  stir(leaves, time)

  const ember = new THREE.MeshStandardMaterial({ color: 0x1a0d06, emissive: theme.ember, emissiveIntensity: 1.6, roughness: 1, vertexColors: true })
  // Hot in the middle, dying toward the edge: the glow takes the vertex colours too.
  ember.onBeforeCompile = (s) => {
    s.fragmentShader = s.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance *= vColor;')
  }
  ember.customProgramCacheKey = () => 'eb-stone-ember'

  const materials: StoneMaterials = {
    granite: make('granite', theme.granite),
    monolith: make('monolith', theme.granite),
    freestone: make('monolith', theme.sandstone),
    sandstone: make('sandstone', theme.sandstone),
    carved: make('carved', theme.sandstone),
    paving: make('paving', theme.paving),
    soil: make('soil', theme.soil),
    clay: make('clay', theme.clay),
    oak: make('oak', theme.oak),
    bronze,
    leaves,
    ember,
    inlay: new THREE.MeshStandardMaterial({ color: new THREE.Color(theme.accent).multiplyScalar(0.45), roughness: 0.3, vertexColors: true }),
    // Window slots and the insides of doorways.
    shadow: new THREE.MeshStandardMaterial({ color: 0x14110e, roughness: 1, vertexColors: true }),
  }
  const moss = take('moss')
  const mossUniforms = { uMossTex: { value: moss.map }, uMossTint: { value: tint(theme.moss, moss.mean) }, uMoss: { value: theme.mossiness } }
  for (const id of MOSSY) growMoss(materials[id], mossUniforms)
  for (const id of STONE_MATERIALS) materials[id].name = `stone-${id}`

  let open = true
  return {
    materials,
    time,
    dispose() {
      if (!open) return
      open = false
      for (const id of STONE_MATERIALS) materials[id].dispose()
      for (const id of used) giveBack(id, size)
    },
  }
}

/** Metres one texture tile covers on a material's geometry (its uvs are metres divided by this). */
export function tileOf(id: StoneMaterialId): number {
  return id === 'ember' || id === 'inlay' || id === 'shadow' ? 1 : TILE[id === 'freestone' ? 'monolith' : id]
}

/**
 * Dresses somebody else's meshes in the city's materials: `pick` names one per mesh, or null to leave it alone.
 * Returns what puts the old materials back. Meshes need uvs in metres over `tileOf(id)`; vertex colours and moss
 * weights are optional.
 */
export function wearStone(root: THREE.Object3D, materials: StoneMaterials, pick: (mesh: THREE.Mesh) => StoneMaterialId | null): () => void {
  const old: [THREE.Mesh, THREE.Material | THREE.Material[]][] = []
  const plain: THREE.Material[] = []
  root.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return
    const id = pick(o)
    if (!id) return
    old.push([o, o.material])
    let mat = materials[id]
    if (!o.geometry.getAttribute('color')) {
      // Without the attribute three.js would draw it black.
      const { onBeforeCompile, customProgramCacheKey } = mat
      mat = mat.clone()
      mat.vertexColors = false
      mat.onBeforeCompile = onBeforeCompile
      mat.customProgramCacheKey = customProgramCacheKey
      plain.push(mat)
    }
    o.material = mat
  })
  return () => {
    for (const [mesh, mat] of old) mesh.material = mat
    for (const m of plain) m.dispose()
    old.length = plain.length = 0
  }
}
