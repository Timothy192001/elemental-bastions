// Stone's spires are crags of broken rock and not pyramids. Only the shape that is drawn changes, and nothing runs in a frame.
// Nothing on the page. See README.md.
import * as THREE from 'three'
import type { FeaturePlugin } from '../types.ts'
import { spire, type Shape } from './shape.ts'

function shaped(s: Shape): THREE.BufferGeometry {
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.BufferAttribute(s.position, 3))
  geo.setAttribute('normal', new THREE.BufferAttribute(s.normal, 3))
  geo.setAttribute('uv', new THREE.BufferAttribute(s.uv, 2))
  geo.setAttribute('aRock', new THREE.BufferAttribute(s.rock, 3))
  geo.computeBoundingSphere()
  return geo
}

/** Gives the spikes in `scene` the new shape until it is undone: the single ones (signature-visuals.ts) and the rings of small
 *  ones (earth-visuals.ts). Both are made with the game and stay for good. */
export function lay(scene: THREE.Object3D): () => void {
  const crag = shaped(spire())
  const were = new Map<THREE.Mesh, THREE.BufferGeometry>()
  scene.traverse((o) => {
    const kind = o.userData.construct
    if (!(o instanceof THREE.Mesh) || (kind !== 'spike' && kind !== 'spike-ring')) return
    were.set(o, o.geometry)
    o.geometry = crag
  })
  if (were.size !== 2) console.warn(`stone-spires: ${were.size} kinds of spikes were found, not 2.`)
  return () => {
    for (const [o, was] of were) if (o.geometry === crag) o.geometry = was
    crag.dispose()
  }
}

const plugin: FeaturePlugin = {
  id: 'stone-spires',
  label: 'Spires of broken rock',
  mount: (ctx) => lay(ctx.scene),
}

export default plugin
