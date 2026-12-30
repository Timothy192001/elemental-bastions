import * as THREE from 'three'
import type { Stage3Host } from '../../bases/integration/stage3/index.ts'
import { colors, sides, type Orders } from './orders.ts'

// Four small guidons over the existing formation pennants, printed together
// once at muster. The number stays with the squad, the crest with its road.
function cloth(size: number, rows: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas')
  canvas.width = size * 4
  canvas.height = size * rows
  const g = canvas.getContext('2d')!
  g.scale(size / 128, size / 128)
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < 4; i++) {
      g.save()
      g.translate(i * 128, j * 128)
      const ink = colors[sides[i]]
      g.lineJoin = 'round'
      g.lineWidth = 5
      g.fillStyle = '#171817'
      g.strokeStyle = '#181718'
      const banner = new Path2D('M12 10H116V88L64 118L12 88Z')
      g.fill(banner)
      g.stroke(banner)
      g.strokeStyle = ink
      g.stroke(new Path2D('M17 15H111V85L64 112L17 85Z'))
      g.fillStyle = ink
      g.fill(new Path2D('M20 77H108V83L64 108L20 83Z'))
      g.font = j < 9 ? 'bold 54px sans-serif' : 'bold 32px sans-serif'
      g.textAlign = 'center'
      g.fillStyle = '#fff7de'
      g.fillText(String(j + 1), 43, 67)
      g.lineWidth = 7
      g.lineCap = 'round'
      if (i === 3) g.stroke(new Path2D('M69 64V33M84 43V33M99 64V33M69 43H99M77 64V58A7 7 0 0 1 91 58V64'))
      else {
        g.translate(84, 48)
        g.rotate((i - 1) * Math.PI / 4)
        g.stroke(new Path2D('M0 19V-18M-14 -4L0 -18L14 -4'))
      }
      g.restore()
    }
  }
  const map = new THREE.CanvasTexture(canvas)
  map.colorSpace = THREE.SRGBColorSpace
  return map
}

export class Standards {
  private readonly placed = new Float32Array(12)
  private readonly pos = new THREE.BufferAttribute(new Float32Array(48), 3).setUsage(THREE.DynamicDrawUsage)
  private readonly uv = new THREE.BufferAttribute(new Float32Array(32), 2)
  private readonly mesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>
  private readonly rows: number
  private readonly host: Stage3Host
  private readonly orders: Orders

  constructor(h: Stage3Host, orders: Orders) {
    this.host = h
    this.rows = 4 + orders.match.waiting.length
    this.orders = orders
    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', this.pos)
    geo.setAttribute('uv', this.uv)
    geo.setIndex([0,1,2,0,2,3,4,5,6,4,6,7,8,9,10,8,10,11,12,13,14,12,14,15])
    geo.setDrawRange(0, 0)
    this.mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({
      map: cloth(h.tier() === 'low' ? 64 : 128, this.rows), alphaTest: 0.5, toneMapped: false, fog: false,
    }))
    this.mesh.name = 'eblo-standards'
    this.mesh.renderOrder = 3
    this.mesh.frustumCulled = false
    h.scene.add(this.mesh)
  }

  draw(camera: THREE.Camera): void {
    const m = this.orders.match
    const e = camera.matrixWorld.elements
    const upright = camera.projectionMatrix.elements[0] > camera.projectionMatrix.elements[5]
    let n = 0
    for (let i = 0; i < 4; i++) {
      const p = this.orders.parties[i]
      if (!p.lane || m.stage !== 'outer' || m.result) continue
      const lead = m.bands.get(p.id)?.q.members[0]
      if (!lead) continue
      const x = lead.x, z = lead.z
      const dx = x - camera.position.x, dz = z - camera.position.z
      const dist = Math.sqrt(dx * dx + dz * dz)
      if (dist < 3) continue
      // A closer, smaller crest on the narrow view keeps it over the
      // carrier's head and below the siege status as the army sets out.
      const r = Math.min(2.4, Math.max(0.32, dist * (upright ? 0.032 : 0.047)))
      const pole = Math.min(3.25, 2.08 + Math.max(0, dist - (upright ? 19 : 7)) * 0.09)
      const y = this.host.heightAt(x, z) + pole + r
      // On a shared road the rear crest can hide the one ahead. Compare in
      // camera space and lift only as far as needed to clear the earlier flags.
      const dy = y - camera.position.y
      const depth = -(dx * e[8] + dy * e[9] + dz * e[10])
      if (depth < 2) continue
      const sx = (dx * e[0] + dy * e[1] + dz * e[2]) / depth
      const sy = (dx * e[4] + dy * e[5] + dz * e[6]) / depth
      const radius = r / depth
      const at = (n >> 2) * 3
      let top = sy
      for (let j = 0; j < at; j += 3) {
        const gap = radius + this.placed[j + 2]
        if (Math.abs(this.placed[j] - sx) >= gap * 0.87 || Math.abs(this.placed[j + 1] - top) >= gap) continue
        top = this.placed[j + 1] + gap + 0.0001
        j = -3
      }
      this.placed[at] = sx
      this.placed[at + 1] = top
      this.placed[at + 2] = radius
      const lift = (top - sy) * depth
      const u = sides.indexOf(p.lane) * 0.25
      const v = 1 - p.number / this.rows
      for (let k = 0; k < 4; k++) {
        const right = k === 1 || k === 2
        const a = right ? r : -r
        const b = lift + (k >= 2 ? r : -r)
        this.pos.setXYZ(n, x + a * e[0] + b * e[4], y + a * e[1] + b * e[5], z + a * e[2] + b * e[6])
        this.uv.setXY(n++, right ? u + 0.25 : u, k >= 2 ? v + 1 / this.rows : v)
      }
    }
    this.mesh.geometry.setDrawRange(0, n * 1.5)
    if (n) this.pos.needsUpdate = this.uv.needsUpdate = true
  }

  dispose(): void {
    this.mesh.removeFromParent()
    this.mesh.geometry.dispose()
    this.mesh.material.map?.dispose()
    this.mesh.material.dispose()
  }
}
