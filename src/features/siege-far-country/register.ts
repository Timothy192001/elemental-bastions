// The country round the field of a base siege (Attack and Defend at the War Gate): a valley between wooded hills, where the field
// ended in a straight dike with nothing behind it. Looks only: nothing on the page, nothing to press, and the siege's rules,
// roads and solid things are not touched. README.md.
import * as THREE from 'three'
import { Stage3, type SiegeMatch, type Stage3Host } from '../../bases/integration/stage3/index.ts'
import { SiegeWorld } from '../../bases/integration/stage3/siege-world.ts'
import { rockDetail } from '../../game/nature.ts'
import type { FeaturePlugin } from '../types.ts'
import { FarCountry, type FieldParts, type Tier } from './looks.ts'
import { COUNTRY, landHeight, outside, standsAt, sunk, type Out } from './plan.ts'

/** What is read of a siege (private there; the test says so if it changes). */
interface Siege {
  h: Pick<Stage3Host, 'scene' | 'heightAt' | 'surfaceAt' | 'tier'>
  world: object
  match: Pick<SiegeMatch, 'o'>
}
type Host = Siege & Pick<Stage3, 'init' | 'dispose'>
interface World { setTier(tier: Tier): void }

/** Finds what the country is made of in the field's scene; null without the field's ground. */
export function fieldParts(scene: THREE.Scene): FieldParts | null {
  let ground: THREE.MeshStandardMaterial | null = null
  let crowns: THREE.InstancedMesh | null = null
  let ring: THREE.Mesh | null = null
  let far = Infinity
  const strewn: THREE.InstancedMesh[] = []
  const chunks: THREE.BufferGeometry[] = []
  for (const o of scene.children) {
    if (o.name === 'ground') {
      for (const c of o.children) {
        if (!(c instanceof THREE.Mesh) || !(c.material instanceof THREE.MeshStandardMaterial)) continue
        ground = c.material
        chunks.push(c.geometry)
      }
    }
    const mesh = o as THREE.InstancedMesh
    if (!mesh.isMesh || Array.isArray(mesh.material)) continue
    if (mesh.material.customProgramCacheKey() === 'eb-far-surface') {
      if (!mesh.geometry.boundingSphere) mesh.geometry.computeBoundingSphere()
      const r = mesh.geometry.boundingSphere!.radius
      if (r < far) {
        far = r
        ring = mesh
      }
    }
    if (!mesh.isInstancedMesh || !mesh.userData.onTerrain || mesh.count < 1) continue
    strewn.push(mesh)
    if (mesh.geometry.hasAttribute('aBroad') && mesh.castShadow && mesh.material.customProgramCacheKey() !== 'eb-bush-cards') crowns ??= mesh
  }
  return ground && { ground, chunks, crowns, ring, strewn }
}

/** What stands on the field's edge is set on the new slopes. The function it returns puts it back. */
export function lift(strewn: readonly THREE.InstancedMesh[], heightAt: (x: number, z: number) => number): () => void {
  const was: { mesh: THREE.InstancedMesh; at: number[]; y: number[] }[] = []
  const o: Out = { e: 0, south: 0 }
  for (const mesh of strewn) {
    const a = mesh.instanceMatrix.array
    const at: number[] = []
    const y: number[] = []
    for (let i = 0; i < mesh.instanceMatrix.count; i++) {
      const x = a[i * 16 + 12]
      const z = a[i * 16 + 14]
      if (outside(x, z, o).e < COUNTRY.tuck.over || Math.max(Math.abs(x), Math.abs(z)) > COUNTRY.half + 40) continue
      const g = heightAt(x, z)
      at.push(i * 16 + 13)
      y.push(a[i * 16 + 13])
      a[i * 16 + 13] += landHeight(x, z, g) - g
    }
    if (!at.length) continue
    was.push({ mesh, at, y })
    mesh.instanceMatrix.needsUpdate = true
    mesh.computeBoundingSphere()
  }
  return () => {
    for (const { mesh, at, y } of was) {
      at.forEach((k, i) => (mesh.instanceMatrix.array[k] = y[i]))
      mesh.instanceMatrix.needsUpdate = true
      mesh.computeBoundingSphere()
    }
  }
}

/** The drawn ground of the field (not what anybody walks on) goes under the country, dike and all. Gives back how to undo it. */
export function sink(chunks: readonly THREE.BufferGeometry[]): () => void {
  const was: { g: THREE.BufferGeometry; at: number[]; y: number[]; n: number[] }[] = []
  for (const g of chunks) {
    const p = g.getAttribute('position')
    const nor = g.getAttribute('normal')
    const at: number[] = []
    const y: number[] = []
    const n: number[] = []
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i)
      const z = p.getZ(i)
      const to = sunk(x, z, p.getY(i))
      // (the row at the dike's foot leans on it already)
      if (to === null && Math.max(Math.abs(x), Math.abs(z)) < COUNTRY.dike - 0.01) continue
      at.push(i)
      y.push(p.getY(i))
      n.push(nor.getX(i), nor.getY(i), nor.getZ(i))
      if (to !== null) p.setY(i, to)
      nor.setXYZ(i, 0, 1, 0)
    }
    if (!at.length) continue
    was.push({ g, at, y, n })
    p.needsUpdate = nor.needsUpdate = true
    g.computeBoundingSphere()
  }
  return () => {
    for (const { g, at, y, n } of was) {
      const p = g.getAttribute('position')
      const nor = g.getAttribute('normal')
      at.forEach((i, k) => {
        p.setY(i, y[k])
        nor.setXYZ(i, n[k * 3], n[k * 3 + 1], n[k * 3 + 2])
      })
      p.needsUpdate = nor.needsUpdate = true
      g.computeBoundingSphere()
    }
  }
}

export interface Laid { country: FarCountry; parts: FieldParts; leave: () => void }

export function lay(s: Siege): Laid | null {
  const { scene, heightAt } = s.h
  const parts = fieldParts(scene)
  if (!parts) {
    console.warn('siege-far-country: the ground of the field was not found.')
    return null
  }
  const country = new FarCountry(parts, s.match.o.defender, heightAt, rockDetail())
  country.setTier(s.h.tier())
  scene.add(country.group)
  const back = lift(parts.strewn, heightAt)
  const up = sink(parts.chunks)
  const { ring, crowns } = parts
  const leaves = crowns?.material
  if (crowns && country.leaf) crowns.material = country.leaf
  const seen = ring?.visible ?? false
  if (ring) ring.visible = false
  return {
    country, parts,
    leave: () => {
      if (ring) ring.visible = seen
      if (crowns && leaves) crowns.material = leaves
      back()
      up()
      country.dispose()
    },
  }
}

/** Puts the country round every siege until `undo`. */
export function settle(): { undo: () => void; of: (s: object) => Laid | undefined } {
  const all = new Map<object, Laid>()
  const byWorld = new WeakMap<object, FarCountry>()
  const leave = (s: object): void => {
    const f = all.get(s)
    all.delete(s)
    f?.leave()
  }
  const P = Stage3.prototype as unknown as { init: Host['init']; dispose: Host['dispose'] }
  const W = SiegeWorld.prototype as unknown as World
  const { init, dispose } = P
  const { setTier } = W
  // (with the rest of the siege's world, behind the loading screen: its programs are made there)
  const begin = (P.init = function (this: Host) {
    // (handed on by `init`, to the walk-up among others, whose last ranks come down where the dike was)
    const { h } = this
    const own = h.surfaceAt
    let laid = false
    h.surfaceAt = (x, z) => (laid ? standsAt(x, z, own) : own(x, z))
    init.call(this)
    try {
      const f = lay(this)
      if (!f) return
      laid = true
      const away = f.leave
      f.leave = () => {
        laid = false
        away()
      }
      all.set(this, f)
      byWorld.set(this.world, f.country)
    } catch (e) {
      console.warn('siege-far-country: this siege keeps its bare edge.', e)
    }
  })
  const end = (P.dispose = function (this: Host) {
    leave(this)
    dispose.call(this)
  })
  const tiers = (W.setTier = function (this: World, tier) {
    setTier.call(this, tier)
    byWorld.get(this)?.setTier(tier)
  })
  return {
    of: (s) => all.get(s),
    undo: () => {
      if (P.init === begin) P.init = init
      if (P.dispose === end) P.dispose = dispose
      if (W.setTier === tiers) W.setTier = setTier
      for (const s of [...all.keys()]) leave(s)
    },
  }
}

const plugin: FeaturePlugin = {
  id: 'siege-far-country',
  label: 'Country round the siege',
  mount: () => settle().undo,
}

export default plugin
