// The roads of a base siege (Attack and Defend at the War Gate) as trodden soil with wheel ruts and boot prints. They lie where
// the siege laid them: only what is drawn on them changes. Nothing on the page, nothing to press. README.md.
import * as THREE from 'three'
import { Stage3, type SiegeMatch, type Stage3Host } from '../../bases/integration/stage3/index.ts'
import type { FeaturePlugin } from '../types.ts'
import { roadMaterial } from './looks.ts'
import { layOut } from './rules.ts'

/** What is read of a siege (private there; the test says so if it changes). */
interface Siege {
  h: Pick<Stage3Host, 'tier'>
  world: { root: THREE.Group }
  match: Pick<SiegeMatch, 'o'>
}
type Host = Siege & Pick<Stage3, 'init' | 'dispose'>
type Road = THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>

/** The strip the siege draws its three roads with: the only see-through mesh there with a cover of its own a corner. */
export function roadOf(root: THREE.Object3D): Road | null {
  return (root.children.find((o) => {
    const m = o as Road
    return m.isMesh && m.renderOrder === 1 && m.material.transparent && m.material.vertexColors && m.geometry.getAttribute('color')?.itemSize === 4
  }) as Road | undefined) ?? null
}

/** Wears one siege's roads; what it returns makes them as they were. */
export function wear(s: Siege): (() => void) | null {
  const road = roadOf(s.world.root)
  const laid = road && layOut(road.geometry.getAttribute('position').array)
  if (!road || !laid) {
    console.warn('siege-worn-road: the roads of the field were not found.')
    return null
  }
  road.geometry.setAttribute('aSwrAt', new THREE.BufferAttribute(laid.at, 4))
  road.geometry.setAttribute('aSwrSide', new THREE.BufferAttribute(laid.side, 2))
  const old = road.material
  const mine = (road.material = roadMaterial(old, s.match.o.defender, s.h.tier() === 'low'))
  return () => {
    if (road.material === mine) road.material = old
    road.geometry.deleteAttribute('aSwrAt')
    road.geometry.deleteAttribute('aSwrSide')
    mine.dispose()
  }
}

/** Wears the roads of every siege until `undo`. */
export function settle(): { undo: () => void } {
  const worn = new Map<object, () => void>()
  const leave = (s: object): void => {
    worn.get(s)?.()
    worn.delete(s)
  }
  const P = Stage3.prototype as unknown as { init: Host['init']; dispose: Host['dispose'] }
  const { init, dispose } = P
  // (with the rest of the siege's world, behind the loading screen: its program is made there)
  const begin = (P.init = function (this: Host) {
    init.call(this)
    try {
      const back = wear(this)
      if (back) worn.set(this, back)
    } catch (e) {
      console.warn('siege-worn-road: this siege keeps its old roads.', e)
    }
  })
  const end = (P.dispose = function (this: Host) {
    leave(this)
    dispose.call(this)
  })
  return {
    undo: () => {
      if (P.init === begin) P.init = init
      if (P.dispose === end) P.dispose = dispose
      for (const s of [...worn.keys()]) leave(s)
    },
  }
}

const plugin: FeaturePlugin = {
  id: 'siege-worn-road',
  label: 'Worn siege roads',
  mount: () => settle().undo,
}

export default plugin
