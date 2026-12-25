// Puts the layers on: a garrison (`GarrisonVisuals`) once, and the guards and recruits of a crowd (`living-citizens`).
import * as THREE from 'three'
import { surfaceTexture } from '../../bases/city-details/living-citizens/material.ts'
import { ArmourLayer, GARRISON_KEY, WATCH_KEY, addGarrison, addWatch } from './layer.ts'
import { HEIGHT, factionOf, kindsOf, rimDistances, trimOf, type Part } from './rules.ts'

/** What is read of a garrison: its meshes by part, all in one material. */
export type GarrisonParts = Readonly<Record<Part, THREE.InstancedMesh>>

const SOLDIERS = /^citizens-(guard|recruit)(-far)?$/

export class Dresser {
  private readonly on = { value: 1 }
  private readonly layers = new Map<ArmourLayer, THREE.BufferGeometry[]>()
  private surface: THREE.DataArrayTexture | null = null
  private readonly forget = (l: ArmourLayer): void => void this.layers.delete(l)

  /** False if these are not the soldiers it knows; they stay as they were. */
  garrison(parts: GarrisonParts): boolean {
    const faction = factionOf(parts.body.geometry.getAttribute('color').array)
    if (!faction) return false
    const shapes: THREE.BufferGeometry[] = []
    for (const part of Object.keys(HEIGHT) as Part[]) {
      const g = parts[part].geometry
      if (g.index) return false
      const pos = g.getAttribute('position').array
      const kinds = kindsOf(part, faction, pos, g.getAttribute('color').array)
      const soldier = new Float32Array(kinds.length * 6)
      for (let i = 0; i < kinds.length * 3; i++) {
        soldier[i * 2] = kinds[Math.floor(i / 3)]
        soldier[i * 2 + 1] = HEIGHT[part]
      }
      g.setAttribute('aSoldier', new THREE.BufferAttribute(soldier, 2))
      g.setAttribute('aRim', new THREE.BufferAttribute(rimDistances(pos, g.getAttribute('normal').array), 3))
      shapes.push(g)
    }
    const uniforms = { uSoldier: this.on, uSolTrim: { value: new THREE.Color(trimOf(faction)) }, uSolSurface: { value: (this.surface ??= surfaceTexture(128)) } }
    this.layers.set(new ArmourLayer(parts.body.material as THREE.Material, GARRISON_KEY, addGarrison, uniforms, this.forget), shapes)
    return true
  }

  /** How many of the crowd's meshes are soldiers' and now worn. */
  crowd(group: THREE.Object3D): number {
    let n = 0
    for (const o of group.children) {
      if (!SOLDIERS.test(o.name)) continue
      this.layers.set(new ArmourLayer((o as THREE.InstancedMesh).material as THREE.Material, WATCH_KEY, addWatch, { uSoldier: this.on }, this.forget), [])
      n++
    }
    return n
  }

  strength(k: number): void {
    this.on.value = k
  }

  get size(): number {
    return this.layers.size
  }

  dispose(): void {
    this.on.value = 0
    let held = false
    for (const [l, shapes] of this.layers) {
      if (!l.off()) held ||= shapes.length > 0
      else for (const g of shapes) {
        g.deleteAttribute('aSoldier')
        g.deleteAttribute('aRim')
      }
    }
    this.layers.clear()
    // (a layer that stays under somebody else's still names the picture)
    if (!held) this.surface?.dispose()
    this.surface = null
  }
}
