// Draws an enemy fortress: every wall, gate and tower the plan names, as few meshes as there are materials. A part that
// falls is swapped for its ruin in the same meshes, so nothing new is compiled or built while a siege is fought.
import * as THREE from 'three'
import { partOf } from '../rules.ts'
import type { EnemyFortress } from '../types.ts'
import { Batch } from './batch.ts'
import { buildBlocks, dressGate, dressRing } from './blocks.ts'
import { layGround } from './ground.ts'
import { buildGate, buildTower, buildWall, ruin, type MovingGate } from './parts.ts'
import type { Model } from './site.ts'
import { makeSurfaces } from './surfaces.ts'

export interface FortressModelOptions {
  /** 'lite' for phones: about half the triangles. */
  detail?: 'full' | 'lite'
  /** Pixels across the masonry pictures (512; 256 on phones). */
  textureSize?: number
}

export interface FortressModel {
  /** In the fortress's own frame. In the siege's world, turn it half round: `group.rotation.y = Math.PI`. */
  group: THREE.Group
  /** Brings a part down, or puts it back up. */
  setBroken(id: string, broken: boolean): void
  /** 0 shut .. 1 open. */
  setGate(id: 'war-gate' | 'inner-gate', open: number): void
  /** Fires and lava; `time` in seconds. */
  update(time: number): void
  stats(): { triangles: number; drawCalls: number }
  dispose(): void
}

export function buildEnemyFortress(fort: EnemyFortress, o: FortressModelOptions = {}): FortressModel {
  const detail = o.detail ?? 'full'
  const group = new THREE.Group()
  group.name = fort.id
  const batch = new Batch()
  const surfaces = makeSurfaces(fort.faction)
  const model: Model = { fort, batch, detail, textureSize: o.textureSize ?? (detail === 'full' ? 512 : 256), surfaces, stone: new Map() }

  // The gates come first: the other builders borrow the stone they are made of.
  const gates = new Map<string, MovingGate>()
  for (const g of fort.gates) {
    gates.set(g.id, buildGate(model, g, group))
    dressGate(model, g, fort)
  }
  for (const w of fort.walls) buildWall(model, w)
  for (const t of fort.towers) buildTower(model, t)
  dressRing(model, fort)
  layGround(model)
  buildBlocks(model)
  batch.finish(group, fort.parts.map((p) => ruin(p.id)))

  const down = new Set<string>()
  const leafCalls = (g: MovingGate): { triangles: number; calls: number } => {
    let triangles = 0
    let calls = 0
    if (g.root.visible) {
      g.root.traverse((m) => {
        const mesh = m as THREE.Mesh
        if (!mesh.isMesh) return
        calls++
        triangles += (mesh.geometry.index?.count ?? 0) / 3
      })
    }
    return { triangles, calls }
  }
  return {
    group,
    setBroken(id, broken) {
      partOf(fort, id)
      if (down.has(id) === broken) return
      if (broken) down.add(id)
      else down.delete(id)
      batch.swap(broken ? ruin(id) : id, broken ? id : ruin(id))
      const g = gates.get(id)
      if (g) g.root.visible = !broken
    },
    setGate(id, open) {
      gates.get(id)?.module.setOpen(open)
    },
    update(time) {
      batch.sway(time)
      surfaces.update(time)
    },
    stats() {
      let triangles = batch.triangles
      let drawCalls = batch.drawCalls
      for (const g of gates.values()) {
        const c = leafCalls(g)
        triangles += c.triangles
        drawCalls += c.calls
      }
      return { triangles: Math.round(triangles), drawCalls }
    },
    dispose() {
      group.removeFromParent()
      for (const g of gates.values()) g.module.dispose()
      batch.dispose()
      surfaces.dispose()
    },
  }
}
