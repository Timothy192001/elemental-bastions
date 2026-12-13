// Combat depth Steps 7-8: the looks of evasion. The perfect dodge's after-image (a faint element-coloured
// silhouette left where you were, `EVADE.ghostTime` s) and Shed Step's husk per element (Earth a rock statue that
// crumbles, Fire an ember shell, Water a splash that keeps your shape, Air a whirl of leaves), `SHED.husk` s.
// One pooled shape of each, built at the start; nothing is made during a fight. Low tier: the husk is a puff only
// (game.ts makes the puff with its particles and skips `husk`).

import * as THREE from 'three'
import type { ElementId } from './elements.ts'
import { EVADE, SHED, ghostAlpha } from './evade.ts'

const COLORS: Record<ElementId, number> = { earth: 0xc9a26a, fire: 0xff7a2a, air: 0xd8f0ff, water: 0x4fb4ff }

function silhouette(mat: THREE.Material): THREE.Group {
  const g = new THREE.Group()
  const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.3, 0.9, 4, 10), mat)
  body.position.y = 0.95
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.17, 10, 8), mat)
  head.position.y = 1.72
  const arms = new THREE.Mesh(new THREE.CapsuleGeometry(0.1, 0.95, 3, 6), mat)
  arms.rotation.z = Math.PI / 2
  arms.position.y = 1.28
  g.add(body, head, arms)
  g.visible = false
  return g
}

interface Live {
  obj: THREE.Group
  mat: THREE.MeshBasicMaterial | THREE.MeshStandardMaterial
  t: number
  life: number
  kind: 'ghost' | ElementId
}

export class EvadeVisuals {
  private ghost: Live
  private husks: Record<ElementId, Live>

  constructor(scene: THREE.Scene) {
    const gm = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending })
    this.ghost = { obj: silhouette(gm), mat: gm, t: 99, life: EVADE.ghostTime, kind: 'ghost' }
    scene.add(this.ghost.obj)
    const husk = (el: ElementId, mat: THREE.MeshBasicMaterial | THREE.MeshStandardMaterial): Live => {
      const obj = silhouette(mat)
      scene.add(obj)
      return { obj, mat, t: 99, life: SHED.husk, kind: el }
    }
    this.husks = {
      earth: husk('earth', new THREE.MeshStandardMaterial({ color: 0x7d7468, roughness: 1, flatShading: true, transparent: true })),
      fire: husk('fire', new THREE.MeshStandardMaterial({ color: 0x2a1a12, emissive: 0xff5a1a, emissiveIntensity: 0.8, roughness: 0.9, transparent: true })),
      water: husk('water', new THREE.MeshBasicMaterial({ color: 0x5ab8ff, transparent: true, opacity: 0.55, depthWrite: false })),
      air: husk('air', new THREE.MeshBasicMaterial({ color: 0xb8e6a0, transparent: true, opacity: 0.5, depthWrite: false })),
    }
  }

  /** The perfect dodge's after-image at (x, y, z) facing `yaw`, in the element's colour. */
  afterImage(x: number, y: number, z: number, yaw: number, el: ElementId): void {
    const g = this.ghost
    g.obj.position.set(x, y, z)
    g.obj.rotation.set(0, yaw, 0)
    g.obj.scale.setScalar(1)
    ;(g.mat as THREE.MeshBasicMaterial).color.setHex(COLORS[el])
    g.t = 0
    g.obj.visible = true
  }

  /** Shed Step's husk where the fighter stood. */
  husk(x: number, y: number, z: number, yaw: number, el: ElementId): void {
    const h = this.husks[el]
    h.obj.position.set(x, y, z)
    h.obj.rotation.set(0, yaw, 0)
    h.obj.scale.setScalar(1)
    h.t = 0
    h.obj.visible = true
  }

  update(dt: number): void {
    const g = this.ghost
    if (g.obj.visible) {
      g.t += dt
      const a = ghostAlpha(g.t)
      g.mat.opacity = a
      g.obj.visible = a > 0
    }
    for (const el of ['earth', 'fire', 'water', 'air'] as ElementId[]) {
      const h = this.husks[el]
      if (!h.obj.visible) continue
      h.t += dt
      const k = h.t / h.life
      if (k >= 1) {
        h.obj.visible = false
        continue
      }
      // each fades its own way: rock crumbles down, embers dim, water slumps, leaves whirl away
      h.mat.opacity = (el === 'water' || el === 'air' ? 0.55 : 1) * (1 - k * k)
      if (el === 'earth') h.obj.scale.set(1 + k * 0.15, 1 - k * 0.7, 1 + k * 0.15)
      else if (el === 'fire') (h.mat as THREE.MeshStandardMaterial).emissiveIntensity = 0.8 * (1 - k)
      else if (el === 'water') h.obj.scale.set(1 + k * 0.5, 1 - k * 0.85, 1 + k * 0.5)
      else {
        h.obj.rotation.y += dt * 9
        h.obj.scale.setScalar(1 + k * 0.8)
        h.obj.position.y += dt * 1.2
      }
    }
  }

  clear(): void {
    this.ghost.obj.visible = false
    for (const el of ['earth', 'fire', 'water', 'air'] as ElementId[]) this.husks[el].obj.visible = false
  }

  info() {
    return { ghost: this.ghost.obj.visible, husks: (['earth', 'fire', 'water', 'air'] as ElementId[]).filter((e) => this.husks[e].obj.visible) }
  }
}
