// Squad standards: the pennants that squad leaders carry (`squad-formations`) are embroidered cloth on a wooden pole and fly
// in the wind and behind whoever runs, no longer flat, glowing boards on a red or green tube. Attack, Defend, and the raid on
// the walkable base. Looks only: who carries one and which sign it shows is not touched, and nothing is on the page. README.md.
import * as THREE from 'three'
import { FACTION_IDS } from '../../bases/core/index.ts'
import { Stage3, type Stage3Host } from '../../bases/integration/stage3/index.ts'
import { PENNANT, Pennants } from '../squad-formations/pennants.ts'
import type { FeaturePlugin } from '../types.ts'
import { paintRow } from './paint.ts'
import { Flight } from './rules.ts'
import { picture, standardMaterial, standardShape } from './standard.ts'

type Mesh = THREE.InstancedMesh<THREE.BufferGeometry, THREE.Material>
interface Worn { mesh: Mesh; fly: THREE.InstancedBufferAttribute; flight: Flight; old: [THREE.BufferGeometry, THREE.Material] }

/** What is read of a siege (private there; the test says so if it changes). */
interface Host { h: Pick<Stage3Host, 'scene'>; init(): void }

export interface Dyer {
  of(mesh: Mesh): Worn | undefined
  undo(): void
}

/** Gives every pennant the new look until `undo`. */
export function settle(): Dyer {
  const time = { value: 0 }
  const cloth = picture()
  const painted = new Set<number>()
  const worn = new Map<Mesh, Worn>()
  let failed = false

  const dress = (mesh: Mesh): Worn | null => {
    const has = worn.get(mesh)
    if (has || failed) return has ?? null
    try {
      const look = mesh.geometry.getAttribute('aLook')
      if (!look) throw new Error('no aLook')
      const g = standardShape()
      const fly = new THREE.InstancedBufferAttribute(new Float32Array(PENNANT.most * 4), 4).setUsage(THREE.DynamicDrawUsage)
      g.setAttribute('aLook', look)
      g.setAttribute('aFly', fly)
      const w: Worn = { mesh, fly, flight: new Flight(PENNANT.most), old: [mesh.geometry, mesh.material] }
      mesh.geometry = g
      mesh.material = standardMaterial(cloth, time)
      worn.set(mesh, w)
      return w
    } catch (e) {
      failed = true
      console.warn('siege-squad-standards: the pennants stay as they were.', e)
      return null
    }
  }
  /** A faction's cloth is painted when it first takes the field: some 60 ms, behind the loading screen in a siege. */
  const paint = (row: number): void => {
    if (painted.has(row)) return
    painted.add(row)
    paintRow(cloth.image.data as Uint8Array, FACTION_IDS[row])
    cloth.needsUpdate = true
  }

  const P = Pennants.prototype
  const { end, dispose } = P
  const myEnd = (P.end = function (this: Pennants, now: number): void {
    end.call(this, now)
    const mesh = this.mesh as unknown as Mesh
    if (!mesh.count) return
    const w = dress(mesh)
    if (!w) return
    const look = mesh.geometry.getAttribute('aLook').array
    for (let i = 0; i < mesh.count; i++) paint(look[i * 2])
    time.value = now
    w.flight.fly(mesh.instanceMatrix.array, mesh.count, now, w.fly.array as Float32Array)
    w.fly.needsUpdate = true
  })
  const undress = (mesh: Mesh): void => {
    const w = worn.get(mesh)
    if (!w) return
    worn.delete(mesh)
    mesh.geometry.dispose()
    mesh.material.dispose()
    ;[mesh.geometry, mesh.material] = w.old
  }
  const myDispose = (P.dispose = function (this: Pennants): void {
    undress(this.mesh as unknown as Mesh)
    dispose.call(this)
  })

  // a siege's are dressed as it is built, behind the loading screen: so their program is made there, and the cloth painted
  const S = Stage3.prototype as unknown as Host
  const { init } = S
  const myInit = (S.init = function (this: Host): void {
    init.call(this)
    const mesh = this.h.scene.getObjectByName('squad-pennants') as Mesh | undefined
    if (!mesh || !dress(mesh)) return
    const { attacker, defender } = (this as unknown as Stage3).match.o
    paint(FACTION_IDS.indexOf(attacker))
    paint(FACTION_IDS.indexOf(defender))
  })

  return {
    of: (mesh) => worn.get(mesh),
    undo: () => {
      if (P.end === myEnd) P.end = end
      if (P.dispose === myDispose) P.dispose = dispose
      if (S.init === myInit) S.init = init
      for (const mesh of [...worn.keys()]) undress(mesh)
      cloth.dispose()
      failed = true
    },
  }
}

const plugin: FeaturePlugin = {
  id: 'siege-squad-standards',
  label: 'Squad standards',
  mount: () => settle().undo,
}

export default plugin
