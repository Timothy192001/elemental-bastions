// Command post looks (MASTER_PLAN 5.2): a wooden pole on a stone footing with a tall nobori banner in the
// owner's colour (pale when neutral), and a ring on the ground round the capture area that fills with the
// capture progress in the capturing team's colour, pulsing gold while contested. Built once per match from
// the post views; `sync` every frame. Per post: 4 meshes, about 300 triangles.
import * as THREE from 'three'
import type { PostView } from './posts.ts'
import { surfaceAt } from './terrain.ts'

const SEGS = 64
const NEUTRAL = 0xe8e2d2
const CONTESTED = 0xffcc33

interface Rig {
  group: THREE.Group
  banner: THREE.Mesh
  bannerMat: THREE.MeshStandardMaterial
  fill: THREE.Mesh
  fillGeo: THREE.BufferGeometry
  fillMat: THREE.MeshBasicMaterial
  edgeMat: THREE.MeshBasicMaterial
  edgeGeo: THREE.BufferGeometry
  color: THREE.Color
  phase: number
}

// A flat ring lying on the drawn ground: inner and outer vertex per step, 6 indices per segment in order,
// so a draw range of n * 6 draws the first n segments (the progress arc).
function groundRing(cx: number, cz: number, r0: number, r1: number): THREE.BufferGeometry {
  const pos: number[] = []
  const idx: number[] = []
  for (let i = 0; i <= SEGS; i++) {
    const a = (i / SEGS) * Math.PI * 2 - Math.PI / 2
    for (const r of [r0, r1]) {
      const x = cx + Math.cos(a) * r
      const z = cz + Math.sin(a) * r
      pos.push(Math.cos(a) * r, surfaceAt(x, z) + 0.09, Math.sin(a) * r)
    }
  }
  for (let i = 0; i < SEGS; i++) {
    const a = i * 2
    idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3)
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setIndex(idx)
  return g
}

export class PostVisuals {
  private readonly rigs: Rig[] = []
  private readonly root = new THREE.Group()
  private readonly poleGeo = new THREE.CylinderGeometry(0.09, 0.12, 5.2, 6)
  private readonly barGeo = new THREE.CylinderGeometry(0.05, 0.05, 1.2, 5)
  private readonly footGeo = new THREE.CylinderGeometry(0.7, 0.95, 0.5, 7)
  private readonly bannerGeo = new THREE.PlaneGeometry(1.0, 3.0, 1, 4)
  private readonly woodMat = new THREE.MeshStandardMaterial({ color: 0x4a3524, roughness: 0.85 })
  private readonly stoneMat = new THREE.MeshStandardMaterial({ color: 0x8a847a, roughness: 0.95, flatShading: true })
  private readonly tmp = new THREE.Color()
  private time = 0

  constructor(private readonly scene: THREE.Scene) {
    this.root.name = 'posts'
    this.bannerGeo.translate(0.55, 0, 0)
  }

  /** Build the posts for a match (clears any earlier ones). */
  build(posts: readonly PostView[], colorOf: (owner: number) => number): void {
    this.clear()
    for (const p of posts) {
      const g = new THREE.Group()
      const y = surfaceAt(p.x, p.z)
      g.position.set(p.x, 0, p.z)
      const foot = new THREE.Mesh(this.footGeo, this.stoneMat)
      foot.position.y = y + 0.2
      const pole = new THREE.Mesh(this.poleGeo, this.woodMat)
      pole.position.y = y + 2.6
      const bar = new THREE.Mesh(this.barGeo, this.woodMat)
      bar.rotation.z = Math.PI / 2
      bar.position.set(0.55, y + 5.0, 0)
      const bannerMat = new THREE.MeshStandardMaterial({ color: NEUTRAL, roughness: 0.8, side: THREE.DoubleSide })
      const banner = new THREE.Mesh(this.bannerGeo, bannerMat)
      banner.position.set(0, y + 3.45, 0)
      for (const m of [foot, pole, bar, banner]) m.castShadow = true
      const edgeGeo = groundRing(p.x, p.z, p.radius - 0.12, p.radius)
      const edgeMat = new THREE.MeshBasicMaterial({ color: NEUTRAL, transparent: true, opacity: 0.35, depthWrite: false })
      const edge = new THREE.Mesh(edgeGeo, edgeMat)
      const fillGeo = groundRing(p.x, p.z, p.radius - 0.55, p.radius - 0.15)
      const fillMat = new THREE.MeshBasicMaterial({ color: NEUTRAL, transparent: true, opacity: 0.75, depthWrite: false })
      const fill = new THREE.Mesh(fillGeo, fillMat)
      edge.renderOrder = fill.renderOrder = 2
      g.add(foot, pole, bar, banner, edge, fill)
      this.root.add(g)
      this.rigs.push({ group: g, banner, bannerMat, fill, fillGeo, fillMat, edgeMat, edgeGeo, color: new THREE.Color(NEUTRAL), phase: p.x * 0.37 + p.z * 0.11 })
    }
    this.colorOf = colorOf
    if (!this.root.parent) this.scene.add(this.root)
  }

  private colorOf: (owner: number) => number = () => NEUTRAL

  sync(posts: readonly PostView[], dt: number): void {
    this.time += Math.min(0.1, Math.max(0, dt))
    for (let i = 0; i < this.rigs.length && i < posts.length; i++) {
      const r = this.rigs[i]
      const p = posts[i]
      // banner: eases to the owner's colour, sways in the wind
      this.tmp.setHex(p.owner === -1 ? NEUTRAL : this.colorOf(p.owner))
      r.color.lerp(this.tmp, 1 - Math.exp(-4 * dt))
      r.bannerMat.color.copy(r.color)
      r.banner.rotation.y = Math.sin(this.time * 1.3 + r.phase) * 0.25
      // ring: the capture bar in the claiming team's colour
      const n = Math.round(Math.max(0, Math.min(1, p.progress)) * SEGS)
      r.fillGeo.setDrawRange(0, n * 6)
      r.fillMat.color.setHex(p.claim === -1 ? NEUTRAL : this.colorOf(p.claim))
      if (p.contested) {
        const k = 0.5 + 0.5 * Math.sin(this.time * 9)
        r.edgeMat.color.setHex(CONTESTED)
        r.edgeMat.opacity = 0.45 + 0.45 * k
      } else {
        r.edgeMat.color.copy(r.color)
        r.edgeMat.opacity = 0.35
      }
    }
  }

  clear(): void {
    for (const r of this.rigs) {
      r.bannerMat.dispose()
      r.fillGeo.dispose()
      r.fillMat.dispose()
      r.edgeGeo.dispose()
      r.edgeMat.dispose()
      r.group.removeFromParent()
    }
    this.rigs.length = 0
  }

  setVisible(v: boolean): void {
    this.root.visible = v
  }
}
