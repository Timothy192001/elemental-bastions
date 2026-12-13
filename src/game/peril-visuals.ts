// Combat depth Step 31: the peril warning, a red glyph ring on the ground under the attacker (D10): an outer ring,
// an inner ring and four diamond marks (a shape as well as a colour). Pooled 4, one material each, additive, placed
// on the ground by game.ts and faded with the warning.

import * as THREE from 'three'

function glyphTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas')
  c.width = c.height = 128
  const g = c.getContext('2d') as CanvasRenderingContext2D
  g.translate(64, 64)
  g.strokeStyle = '#ffffff'
  g.lineWidth = 7
  g.beginPath()
  g.arc(0, 0, 56, 0, Math.PI * 2)
  g.stroke()
  g.lineWidth = 3
  g.beginPath()
  g.arc(0, 0, 40, 0, Math.PI * 2)
  g.stroke()
  g.fillStyle = '#ffffff'
  for (let i = 0; i < 4; i++) {
    g.save()
    g.rotate((i * Math.PI) / 2)
    g.beginPath()
    g.moveTo(0, -36)
    g.lineTo(7, -26)
    g.lineTo(0, -16)
    g.lineTo(-7, -26)
    g.closePath()
    g.fill()
    g.restore()
  }
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  return t
}

export class PerilVisuals {
  private rings: { mesh: THREE.Mesh; mat: THREE.MeshBasicMaterial; used: boolean }[] = []
  shown = 0

  constructor(scene: THREE.Scene) {
    const map = glyphTexture()
    const geo = new THREE.PlaneGeometry(1, 1)
    geo.rotateX(-Math.PI / 2)
    for (let i = 0; i < 4; i++) {
      const mat = new THREE.MeshBasicMaterial({ map, color: 0xff2a1a, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false })
      const mesh = new THREE.Mesh(geo, mat)
      mesh.visible = false
      mesh.renderOrder = 3
      scene.add(mesh)
      this.rings.push({ mesh, mat, used: false })
    }
  }

  /** a ring index, or -1 when all four are in use */
  take(): number {
    const i = this.rings.findIndex((r) => !r.used)
    if (i >= 0) {
      this.rings[i].used = true
      this.shown++
    }
    return i
  }

  /** place ring `i` at a ground point; `k` 0..1 through the warning (it tightens and brightens) */
  place(i: number, x: number, y: number, z: number, k: number): void {
    const r = this.rings[i]
    if (!r) return
    r.mesh.visible = true
    r.mesh.position.set(x, y + 0.06, z)
    r.mesh.scale.setScalar(3.2 - 1.0 * k)
    r.mesh.rotation.y = k * 1.2
    r.mat.opacity = 0.45 + 0.55 * k
  }

  give(i: number): void {
    const r = this.rings[i]
    if (!r) return
    r.used = false
    r.mesh.visible = false
  }

  clear(): void {
    for (let i = 0; i < this.rings.length; i++) this.give(i)
  }
}
