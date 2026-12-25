// Lays the carved stone on the walls' own materials and weathers it by where it stands in the world. The material
// objects stay the same ones: the raid's gate asks for them by name, and `astra-city-realism` adds to them as well.
import * as THREE from 'three'
import type { FactionId } from '../../bases/core/index.ts'
import { WALL_LOOKS } from './looks.ts'
import type { WallTiles } from './masonry.ts'

/** Metres one unit of UV covers: by the material's name for the city's walls, by the mesh's for the ramparts. */
const WALLS: Readonly<Record<string, number>> = { 'fort-masonry': 4, 'fort-dressed': 1.6, 'fort-cap': 1.6 }
const RAMPARTS: Readonly<Record<string, number>> = { 'wall-defense-stone': 2.6 }

const metresOf = (mesh: THREE.Mesh, m: THREE.Material): number | undefined => WALLS[m.name] ?? RAMPARTS[mesh.name]

/** The baked shade ought to average this: what is tinted darker than the rest stays so. */
const SHADE = 0.9

const VERTEX = `
  vec4 ebwsP = vec4(transformed, 1.0);
  vec3 ebwsN = objectNormal;
  #ifdef USE_INSTANCING
    ebwsP = instanceMatrix * ebwsP;
    ebwsN = mat3(instanceMatrix) * ebwsN;
  #endif
  vWsAt = (modelMatrix * ebwsP).xyz;
  vWsUp = normalize(mat3(modelMatrix) * ebwsN).y;
`

const COLOR = `
  #if defined(USE_COLOR) || defined(USE_COLOR_ALPHA) || defined(USE_INSTANCING_COLOR)
    // the module's own shade, without its tint
    diffuseColor.rgb *= min(1.2, dot(vColor.rgb, vec3(0.2126, 0.7152, 0.0722)) * ebwsGain);
  #endif
  float ebwsAlong = vWsAt.x + vWsAt.z * 0.83;
  float ebwsWide = texture2D(roughnessMap, vec2(ebwsAlong, vWsAt.y) * 0.043).b;
  float ebwsRun = texture2D(roughnessMap, vec2(ebwsAlong * 0.31, vWsAt.y * 0.021 + 0.37)).b;
  float ebwsWall = 1.0 - smoothstep(0.3, 0.7, abs(vWsUp));
  // no two bays quite alike
  diffuseColor.rgb *= 0.8 + 0.4 * ebwsWide;
  float ebwsFoot = ebwsWall * (1.0 - smoothstep(0.1, 1.0 + 2.2 * ebwsWide, vWsAt.y)) * ebwsFootC.a;
  diffuseColor.rgb = mix(diffuseColor.rgb, ebwsFootC.rgb, ebwsFoot * (0.45 + 0.55 * ebwsRun));
  float ebwsStreak = ebwsWall * smoothstep(0.5, 0.74, ebwsRun) * smoothstep(0.8, 4.5, vWsAt.y + ebwsWide) * ebwsStreakC.a;
  diffuseColor.rgb = mix(diffuseColor.rgb, ebwsStreakC.rgb, ebwsStreak);
  float ebwsLedge = smoothstep(0.55, 0.95, vWsUp) * smoothstep(0.25, 0.75, ebwsWide * 0.6 + ebwsRun * 0.5) * ebwsLedgeC.a;
  diffuseColor.rgb = mix(diffuseColor.rgb, ebwsLedgeC.rgb, ebwsLedge);
`

const luminance = (r: number, g: number, b: number): number => 0.2126 * r + 0.7152 * g + 0.0722 * b

/** The average shade baked into the corners of a mesh (and its copies' tints). */
function shadeOf(mesh: THREE.Mesh): { sum: number; n: number } {
  const c = mesh.geometry.getAttribute('color')
  let k = 1
  if (mesh instanceof THREE.InstancedMesh && mesh.instanceColor && mesh.count) {
    const t = mesh.instanceColor
    k = 0
    for (let i = 0; i < mesh.count; i++) k += luminance(t.getX(i), t.getY(i), t.getZ(i)) / mesh.count
  }
  if (!c) return { sum: k, n: 1 }
  const step = Math.max(1, Math.floor(c.count / 400))
  let sum = 0
  let n = 0
  for (let i = 0; i < c.count; i += step, n++) sum += luminance(c.getX(i), c.getY(i), c.getZ(i)) * k
  return { sum, n }
}

const FIELDS = ['map', 'normalMap', 'roughnessMap', 'emissiveMap', 'aoMap', 'metalnessMap', 'bumpMap', 'roughness', 'metalness',
  'envMapIntensity', 'onBeforeCompile', 'customProgramCacheKey'] as const

/** Dresses every wall stone under `root` that is not dressed yet. The answer puts back whatever is still as it left it. */
export function dressWalls(root: THREE.Object3D, faction: FactionId, tiles: WallTiles): () => void {
  const found = new Map<THREE.MeshStandardMaterial, { metres: number; sum: number; n: number }>()
  root.traverse((o) => {
    if (!(o instanceof THREE.Mesh) || !(o.material instanceof THREE.MeshStandardMaterial)) return
    const m = o.material as THREE.MeshStandardMaterial
    const metres = metresOf(o, m)
    if (!metres || m.map === tiles.at(metres).map || !o.geometry.hasAttribute('uv')) return
    const { sum, n } = shadeOf(o)
    const at = found.get(m)
    if (at) {
      at.sum += sum
      at.n += n
    } else found.set(m, { metres, sum, n })
  })
  const undo = [...found].map(([m, at]) => dress(m, faction, tiles.at(at.metres), SHADE / Math.max(0.02, at.sum / at.n)))
  return () => { for (const off of undo) off() }
}

function dress(m: THREE.MeshStandardMaterial, faction: FactionId, maps: ReturnType<WallTiles['at']>, gain: number): () => void {
  const look = WALL_LOOKS[faction]
  const was = Object.fromEntries(FIELDS.map((k) => [k, m[k]]))
  const color = m.color.clone()
  const scale = m.normalScale.clone()
  const weather = ([hex, much]: readonly [number, number]) => {
    const c = new THREE.Color(hex)
    return { value: new THREE.Vector4(c.r, c.g, c.b, much) }
  }
  const uniforms = {
    ebwsGain: { value: gain }, ebwsFootC: weather(look.foot), ebwsStreakC: weather(look.streak), ebwsLedgeC: weather(look.ledge),
  }
  const before = m.onBeforeCompile
  const key = `${m.customProgramCacheKey()}|eb-wall-stone`
  Object.assign(m, maps, { aoMap: null, metalnessMap: null, bumpMap: null, roughness: 1, metalness: 0, envMapIntensity: 1 })
  // (glowing cracks follow the joints that are there now)
  if (was.emissiveMap) m.emissiveMap = maps.roughnessMap
  m.color.setScalar(1)
  m.normalScale.setScalar(1)
  m.onBeforeCompile = (s, renderer) => {
    before.call(m, s, renderer)
    Object.assign(s.uniforms, uniforms)
    s.vertexShader = 'varying vec3 vWsAt; varying float vWsUp;\n' + s.vertexShader.replace('#include <project_vertex>', `#include <project_vertex>${VERTEX}`)
    s.fragmentShader = 'varying vec3 vWsAt; varying float vWsUp; uniform float ebwsGain; uniform vec4 ebwsFootC, ebwsStreakC, ebwsLedgeC;\n' +
      s.fragmentShader.replace('#include <color_fragment>', COLOR)
  }
  m.customProgramCacheKey = () => key
  m.needsUpdate = true
  const mine = Object.fromEntries(FIELDS.map((k) => [k, m[k]]))
  return () => {
    // Somebody else's own undo may have come first (features close in the order of their names): the stone is off already.
    if (m.onBeforeCompile !== mine.onBeforeCompile) return
    Object.assign(m, was)
    m.color.copy(color)
    m.normalScale.copy(scale)
    m.needsUpdate = true
  }
}
