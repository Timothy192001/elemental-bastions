// The Tide city's materials: standard PBR with frost, snow, deep ice and running water added to the shader.
import * as THREE from 'three'
import type { TideTheme } from './config.ts'
import { borrowMaps, releaseMaps, type SurfaceId, type TideMaps } from './textures.ts'

/** What a merged piece of the city is made of. */
export type TideSlot = 'stone' | 'slate' | 'paving' | 'timber' | 'snow' | 'ice' | 'water' | 'metal' | 'cloth' | 'glass'

/** Which painted surface each slot is laid with (and so how large its texture repeats). */
export const SLOT_SURFACE: Readonly<Record<TideSlot, SurfaceId>> = {
  stone: 'stone',
  slate: 'slate',
  paving: 'paving',
  timber: 'timber',
  snow: 'snow',
  ice: 'ice',
  water: 'water',
  metal: 'snow',
  cloth: 'snow',
  glass: 'ice',
}

/** Values every shader of one city reads; `update` turns them. */
export interface TideClock {
  uTideTime: { value: number }
  /** How far the water has run, in texture repeats, wrapped at 1. */
  uTideFlow: { value: number }
  /** 0 night, 1 day: how bright mist and motes are. */
  uTideDay: { value: number }
}

export interface TideMaterials {
  slots: Record<TideSlot, THREE.MeshStandardMaterial>
  maps: TideMaps
  clock: TideClock
  dispose(): void
}

type Shader = Parameters<THREE.Material['onBeforeCompile']>[0]

const VERT_PARS = /* glsl */ `
varying vec3 vTideP;
varying vec3 vTideN;
#ifdef TIDE_GROUND
  attribute float aSnow;
  varying float vTideSnow;
#endif
`
const VERT = /* glsl */ `
{
  vec4 tideP = vec4( transformed, 1.0 );
  vec3 tideN = normal;
  #ifdef USE_INSTANCING
    tideP = instanceMatrix * tideP;
    tideN = mat3( instanceMatrix ) * tideN;
  #endif
  vTideP = ( modelMatrix * tideP ).xyz;
  vTideN = mat3( modelMatrix ) * tideN;
  #ifdef TIDE_GROUND
    vTideSnow = aSnow;
  #endif
}
`
const FRAG_PARS = /* glsl */ `
varying vec3 vTideP;
varying vec3 vTideN;
#ifdef TIDE_GROUND
  varying float vTideSnow;
#endif
uniform sampler2D uTideGrain;
uniform vec3 uTideSnowTint;
uniform vec3 uTideDeep;
uniform float uTideFrost;
uniform float uTideLie;
`
// Snow lies on what faces up, in drifts that follow a world-wide noise; rime greys the rest, most by the ground.
const FROST = /* glsl */ `
float tideUp = normalize( vTideN ).y;
float tideA = texture2D( uTideGrain, vTideP.xz * 0.13 + vTideP.y * 0.05 ).a;
float tideB = texture2D( uTideGrain, vec2( vTideP.x + vTideP.z, vTideP.y ) * 0.47 ).a;
float tideC = texture2D( uTideGrain, ( tideUp > 0.6 ? vTideP.xz : vec2( vTideP.x + vTideP.z, vTideP.y ) ) * 1.9 ).a;
#ifdef TIDE_GROUND
  float tideReach = vTideSnow * 0.95 + 0.05;
#else
  float tideReach = smoothstep( 0.3, 1.0, tideUp ) * 0.75 + step( 0.3, tideUp ) * 0.3;
#endif
#ifdef TIDE_ICE
  // Wind keeps ice half swept.
  tideReach *= 0.72;
#endif
float tideSnow = smoothstep( 0.0, 0.14, tideReach * ( 0.45 + uTideLie * 0.8 ) - ( tideA * 0.5 + tideB * 0.25 + tideC * 0.25 ) ) * step( 0.01, uTideLie );
float tideFoot = 1.0 - smoothstep( 0.0, 1.5, vTideP.y + tideB * 0.9 );
// Rime keeps to the pits and joints, in fine crystals rather than clouds.
float tidePit = 1.0 - smoothstep( 0.35, 0.9, texture2D( map, vMapUv ).a );
float tideRime = uTideFrost * smoothstep( 0.42, 0.7, tideC * 0.7 + tidePit * 0.3 ) * ( 0.16 + 0.55 * tideFoot ) * ( 1.0 - tideSnow );
diffuseColor.rgb = mix( diffuseColor.rgb, uTideSnowTint * ( 0.86 + 0.14 * tideB ), clamp( tideSnow + tideRime, 0.0, 1.0 ) );
`
const FROST_ROUGH = /* glsl */ `
roughnessFactor = mix( roughnessFactor, 0.9, clamp( tideSnow + tideRime * 0.7, 0.0, 1.0 ) );
`
const FROST_NORMAL = /* glsl */ `
normal = normalize( mix( normal, nonPerturbedNormal, tideSnow * 0.9 ) );
`
// Ice: its colour is what lies under the surface, seen shifted by the angle, and light leaks through its edges.
const ICE = /* glsl */ `
vec3 tideV = normalize( vViewPosition );
float tideFace = clamp( abs( dot( tideV, normalize( vNormal ) ) ), 0.0, 1.0 );
vec3 tideUnder = texture2D( map, vMapUv * 0.55 + tideV.xy / ( tideFace + 0.35 ) * 0.07 ).rgb;
float tidePale = dot( tideUnder, vec3( 0.333 ) );
diffuseColor.rgb = mix( uTideDeep, diffuseColor.rgb, clamp( 0.12 + 0.95 * tidePale, 0.0, 1.0 ) );
vec3 tideLeak = mix( uTideDeep * 1.6, diffuse, tidePale ) * ( 0.02 + 0.13 * pow( 1.0 - tideFace, 2.0 ) );
`
const WATER = /* glsl */ `
float tideEdge = vColor.r;
float tideRough = texture2D( uTideFoam, vNormalMapUv * 2.0 + vec2( 0.0, - 3.0 * uTideFlow ) ).r;
float tideFoamK = smoothstep( 0.62, 0.95, tideEdge * 0.62 + tideRough * 0.62 );
diffuseColor.rgb = mix( mix( uTideDeep, diffuse, 0.35 + 0.65 * tideEdge ), uTideSnowTint, tideFoamK * 0.75 );
float tideFace = clamp( abs( normalize( vViewPosition ).z ), 0.0, 1.0 );
`
const WATER_NORMAL = /* glsl */ `
vec3 tideW1 = texture2D( normalMap, vNormalMapUv + vec2( 0.0, - uTideFlow ) ).xyz * 2.0 - 1.0;
vec3 tideW2 = texture2D( normalMap, vNormalMapUv * 2.0 + vec2( 0.37, - 3.0 * uTideFlow ) ).xyz * 2.0 - 1.0;
vec3 mapN = vec3( ( tideW1.xy + tideW2.xy ) * normalScale, 1.0 );
normal = normalize( tbn * mapN );
float tideFresnel = pow( 1.0 - clamp( dot( normal, normalize( vViewPosition ) ), 0.0, 1.0 ), 3.0 );
diffuseColor.a = clamp( 0.62 + 0.36 * tideFresnel + tideFoamK * 0.3, 0.0, 1.0 );
`

const after = (src: string, chunk: string, add: string): string => src.replace(`#include <${chunk}>`, `#include <${chunk}>\n${add}`)

type Look = 'frost' | 'ground' | 'ice' | 'water'

export function createTideMaterials(theme: TideTheme): TideMaterials {
  const size = theme.quality === 'phone' ? 256 : 512
  const maps = borrowMaps(size)
  const { palette } = theme
  const clock: TideClock = { uTideTime: { value: 0 }, uTideFlow: { value: 0 }, uTideDay: { value: 1 } }
  const deep = { value: new THREE.Color(palette.deep) }
  const snowTint = { value: new THREE.Color(palette.snow) }

  const lay = (mat: THREE.MeshStandardMaterial, look: Look, lie: number): THREE.MeshStandardMaterial => {
    if (look === 'ground') mat.defines = { ...mat.defines, TIDE_GROUND: '' }
    if (look === 'ice') mat.defines = { ...mat.defines, TIDE_ICE: '' }
    mat.customProgramCacheKey = () => `eb-tide-${look}`
    mat.onBeforeCompile = (shader: Shader) => {
      Object.assign(shader.uniforms, {
        uTideGrain: { value: maps.snow.colour },
        uTideFoam: { value: maps.water.colour },
        uTideSnowTint: snowTint,
        uTideDeep: deep,
        uTideFrost: { value: theme.frost },
        uTideLie: { value: lie },
        uTideFlow: clock.uTideFlow,
      })
      if (look === 'water') {
        shader.fragmentShader = shader.fragmentShader
          .replace('#include <common>', '#include <common>\nuniform sampler2D uTideFoam;\nuniform vec3 uTideSnowTint;\nuniform vec3 uTideDeep;\nuniform float uTideFlow;')
          .replace('#include <color_fragment>', WATER)
          .replace('#include <normal_fragment_maps>', WATER_NORMAL)
        return
      }
      shader.vertexShader = after(after(shader.vertexShader, 'common', VERT_PARS), 'begin_vertex', VERT)
      let frag = after(shader.fragmentShader, 'common', FRAG_PARS)
      frag = after(frag, 'color_fragment', look === 'ice' ? ICE + FROST : FROST)
      frag = after(frag, 'roughnessmap_fragment', FROST_ROUGH)
      frag = after(frag, 'normal_fragment_maps', FROST_NORMAL)
      if (look === 'ice') frag = after(frag, 'emissivemap_fragment', 'totalEmissiveRadiance += tideLeak * ( 1.0 - tideSnow );')
      shader.fragmentShader = frag
    }
    return mat
  }

  const surface = (slot: TideSlot, colour: number, normalScale: number, extra: THREE.MeshStandardMaterialParameters = {}) => {
    const m = maps[SLOT_SURFACE[slot]]
    const mat = new THREE.MeshStandardMaterial({
      name: `tide-${slot}`,
      color: colour,
      map: m.colour,
      normalMap: m.normal,
      normalScale: new THREE.Vector2(normalScale, normalScale),
      roughnessMap: m.orm,
      aoMap: m.orm,
      roughness: 1,
      metalness: 0,
      vertexColors: true,
      ...extra,
    })
    return mat
  }

  const slots: Record<TideSlot, THREE.MeshStandardMaterial> = {
    stone: lay(surface('stone', palette.stone, 1), 'frost', theme.snow),
    slate: lay(surface('slate', palette.slate, 1), 'frost', theme.snow),
    paving: lay(surface('paving', palette.paving, 0.9), 'ground', theme.snow),
    timber: lay(surface('timber', palette.timber, 1), 'frost', theme.snow),
    snow: surface('snow', palette.snow, 0.6),
    ice: lay(surface('ice', palette.ice, 1), 'ice', theme.snow * 0.45),
    water: lay(surface('water', palette.water, 0.55, { map: null, roughnessMap: null, aoMap: null, roughness: 0.07, transparent: true, depthWrite: false }), 'water', 0),
    metal: lay(surface('metal', palette.metal, 0.5, { roughness: 0.55, metalness: 0.75 }), 'frost', theme.snow * 0.5),
    cloth: surface('cloth', palette.cloth, 0.4, { side: THREE.DoubleSide }),
    glass: surface('glass', 0x2a333b, 0.12, { roughness: 0.3, emissive: palette.window, emissiveMap: maps.snow.colour, emissiveIntensity: 0.03 }),
  }

  let done = false
  return {
    slots,
    maps,
    clock,
    dispose() {
      if (done) return
      done = true
      for (const m of Object.values(slots)) m.dispose()
      releaseMaps(size)
    },
  }
}

/** Mesh and material names other city kits use, by what Tide makes of them. First match wins. */
const NAMES: readonly [RegExp, TideSlot][] = [
  [/roof|slate|tile/i, 'slate'],
  [/pav|cobble|road|ground|floor/i, 'stone'],
  [/timber|wood|plank|beam|door/i, 'timber'],
  [/metal|iron|bronze/i, 'metal'],
  [/cloth|banner|awning|flag/i, 'cloth'],
  [/crystal|ice/i, 'ice'],
  [/snow/i, 'snow'],
  [/stone|mason|wall|basalt|plaster/i, 'stone'],
]

/** The slot a name asks for, or null when it says nothing we know. */
export function slotForName(name: string): TideSlot | null {
  return NAMES.find(([re]) => re.test(name))?.[1] ?? null
}

/**
 * Puts Tide's materials on somebody else's meshes, by material name, then mesh name. Meshes need `uv`.
 * Returns the way back: call it to restore what they wore, before disposing the city.
 */
export function dressInTide(root: THREE.Object3D, materials: TideMaterials['slots']): () => void {
  const worn: [THREE.Mesh, THREE.Material | THREE.Material[]][] = []
  const variants = new Map<string, THREE.MeshStandardMaterial>()
  root.traverse((o) => {
    const mesh = o as THREE.Mesh
    if (!mesh.isMesh || !mesh.geometry.getAttribute('uv')) return
    const plain = !mesh.geometry.getAttribute('color')
    const pick = (m: THREE.Material): THREE.Material => {
      const slot = slotForName(m.name) ?? slotForName(mesh.name)
      if (!slot) return m
      if (!plain) return materials[slot]
      // Without vertex colours the shared material would read black.
      let v = variants.get(slot)
      if (!v) {
        const from = materials[slot]
        v = from.clone()
        v.vertexColors = false
        v.onBeforeCompile = from.onBeforeCompile
        v.customProgramCacheKey = from.customProgramCacheKey
        variants.set(slot, v)
      }
      return v
    }
    const next = Array.isArray(mesh.material) ? mesh.material.map(pick) : pick(mesh.material)
    worn.push([mesh, mesh.material])
    mesh.material = next
  })
  return () => {
    for (const [mesh, material] of worn) mesh.material = material
    for (const v of variants.values()) v.dispose()
    worn.length = 0
    variants.clear()
  }
}
