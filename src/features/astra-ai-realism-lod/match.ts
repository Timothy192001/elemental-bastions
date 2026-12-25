import type { Mesh, MeshBasicMaterial, Object3D, Scene } from 'three'
import { FACTION_COLORS, FACTION_IDS, toElement } from '../../bases/core/index.ts'
import type { Finishes } from './finish.ts'

type Added = { child: Object3D }

// spawnFighter installs the player first. Other captains can also wear a ring.
export function match(scene: Scene, finish: Finishes) {
  let player: Object3D | undefined
  const troops = scene.getObjectByName('crowd')
  function batch({ child }: Added) {
    for (const f of FACTION_IDS) {
      if (child.name.startsWith('crowd-' + toElement(f) + '-')) finish.apply(child, f, 'rig')
    }
  }
  troops?.addEventListener('childadded', batch)
  troops?.children.forEach(child => batch({ child }))

  // Reuse the same visitors when a pooled captain changes hands.
  const visitors = FACTION_IDS.map(faction => {
    const dress = (o: Object3D) => finish.apply(o, faction, 'rig')
    return {
      tint: FACTION_COLORS[faction].accent,
      dress,
      wear: (e: Added) => e.child.traverse(dress),
    }
  })
  const observers = new Map<Object3D, (e: Added) => void>()
  function join({ child }: Added) {
    const pivot = child.children[0]
    if (pivot?.children[0]?.name !== 'body' || pivot.children[1]?.name !== 'gold') return
    if (!player && child.children[1]?.name === 'ring') {
      player = child
      return
    }
    const bar = pivot.getObjectByName('keep')?.children[1] as Mesh | undefined
    const tint = (bar?.material as MeshBasicMaterial)?.color?.getHex()
    for (const visitor of visitors) {
      if (visitor.tint !== tint) continue
      pivot.addEventListener('childadded', visitor.wear)
      observers.set(pivot, visitor.wear)
      pivot.traverse(visitor.dress)
      break
    }
  }
  function leave({ child }: Added) {
    if (player === child) player = undefined
    const pivot = child.children[0]
    const wear = observers.get(pivot)
    if (wear) {
      pivot.removeEventListener('childadded', wear)
      observers.delete(pivot)
    }
  }
  scene.children.forEach(child => join({ child }))
  scene.addEventListener('childadded', join)
  scene.addEventListener('childremoved', leave)
  return () => {
    troops?.removeEventListener('childadded', batch)
    scene.removeEventListener('childadded', join)
    scene.removeEventListener('childremoved', leave)
    for (const [pivot, wear] of observers) pivot.removeEventListener('childadded', wear)
    observers.clear()
  }
}
