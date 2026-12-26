import * as THREE from 'three'
import { FACTION_TOKENS, type FactionId } from '../../art/faction-tokens.ts'
import { Surfaces, wovenRobe } from '../../art/astra-3d/surfaces.ts'
import { LAYER_KEY } from '../world-realism-v2/looks.ts'

type Undo = () => void

// Limit changes to known surfaces. Keep the existing painted masonry courses,
// moving banners, emissive panes, water and the rampart's vertex shading.
function slot(name: string, faction: FactionId): 0 | 1 | null {
  if (name === 'fort-dressed' || name === 'eb-building-ashlar' || name === faction + '-masonry') return 0
  if (faction === 'flame') return name === 'fort-iron' || name === 'eb-building-metal' ? 1 : null
  if (faction === 'gale') return name === 'fort-timber' || name === 'eb-building-wood' ? 1 : null
  return name === 'fort-cap' || name === 'eb-building-rubble' ? 1 : null
}

// A small faceted boss anchored to each gate's moving stile or iron strap.
// The two gate models have different local origins and swing directions.
function boss(parent: THREE.Object3D, faction: FactionId, defense: boolean, undo: Undo[]) {
  const { metal } = FACTION_TOKENS[faction].materials
  const mat = new THREE.MeshStandardMaterial({ color: metal.albedo, roughness: metal.roughness, metalness: metal.metalness })
  const shape = new THREE.OctahedronGeometry(1)
  const mesh = new THREE.Mesh(shape, mat)
  mesh.name = 'ebav-gate-boss'
  if (defense) {
    mesh.position.set(0.87, 2.1, parent.rotation.y ? 0.14 : -0.14)
    mesh.scale.set(0.18, 0.22, 0.068)
  } else {
    mesh.position.set(parent.name.endsWith('left') ? 0.2 : -0.2, 1.45, -0.185)
    mesh.scale.set(0.13, 0.235, 0.075)
  }
  parent.add(mesh)
  undo.push(() => {
    mesh.removeFromParent()
    mat.dispose()
    shape.dispose()
  })
}

export function finish(root: THREE.Object3D, faction: FactionId, surfaces: Surfaces, menu = false): Undo {
  const undo: Undo[] = []
  const seen = new Set<THREE.Material>()
  const gates: THREE.Object3D[] = []
  const defense = root.name === 'city-defense'
  root.traverse(o => {
    if (!menu && !defense && o.name.startsWith('war-gate-leaf-') && o.children.length) gates.push(o)
    if (!(o instanceof THREE.Mesh)) return
    if (defense && o.name === 'wall-defense-gate' && o.parent) gates.push(o.parent)
    const m = o.material
    if (!(m instanceof THREE.MeshStandardMaterial) || m.userData.astraCity || seen.has(m) || !o.geometry.attributes.uv) return
    if (m.name === 'coat' && m.map && m instanceof THREE.MeshPhysicalMaterial) {
      seen.add(m)
      undo.push(wovenRobe(m, surfaces.weave(), faction))
      return
    }
    const plinth = menu && o.geometry instanceof THREE.CylinderGeometry && o.geometry.parameters.radiusTop === 0.77
    const wall = defense && o.name === 'wall-defense-stone'
    const kind = plinth || wall ? 0 : menu || defense ? null : slot(m.name, faction)
    if (kind === null) return
    seen.add(m)
    const { map, normalMap, roughnessMap, roughness, metalness, envMapIntensity } = m
    const color = m.color.clone()
    const maps = surfaces.get(faction, kind)
    // Keep the same program defines on already compiled walls. The plinth's
    // bump map and the rampart stone's normal map are already bound.
    m.map = maps.map
    if (normalMap) m.normalMap = maps.normalMap
    if (roughnessMap) m.roughnessMap = maps.roughnessMap
    m.roughness = roughnessMap ? 1 : FACTION_TOKENS[faction].materials.primaryStone.roughness
    m.metalness = faction === 'flame' && kind === 1 ? 0.88 : 0
    // world-realism-v2 sets how much sky its surfaces mirror; a boost under it undid that
    if (!m.customProgramCacheKey().includes(LAYER_KEY)) m.envMapIntensity *= kind === 1 ? 1.16 : 1.06
    m.color.setScalar(plinth ? 0.52 : wall && faction === 'flame' ? 2.4 : 1)
    undo.push(() => {
      Object.assign(m, { map, normalMap, roughnessMap, roughness, metalness, envMapIntensity })
      m.color.copy(color)
    })
  })
  for (const gate of gates) boss(gate, faction, defense, undo)
  return () => {
    for (const restore of undo) restore()
  }
}
