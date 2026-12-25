// What shows in the city that one can travel from here: a ring of light round the foot of every signpost (one draw call for
// all), and a post of its own on the wall walk. No lights, no shaders of its own.
import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { WALL, type Spot } from './rules.ts'

/** How far a ring lies over the paving (m). */
const LIFT = 0.07
const BOARDS = ['War Gate', 'Marketplace', 'Blacksmith'] as const

function ringShape(): THREE.BufferGeometry {
  const parts = [new THREE.RingGeometry(0.62, 0.7, 40), new THREE.RingGeometry(0.8, 0.83, 40)]
  // four marks between the two, like a compass
  for (let k = 0; k < 4; k++) parts.push(new THREE.RingGeometry(0.7, 0.96, 3, 1, (k * Math.PI) / 2 - 0.07, 0.14))
  const g = mergeGeometries(parts)!
  for (const p of parts) p.dispose()
  return g.rotateX(-Math.PI / 2)
}

/** The boards' names, one under another; null where there is no page to draw on (the tests). */
function lettering(): THREE.CanvasTexture | null {
  const c = typeof document === 'undefined' ? null : document.createElement('canvas')
  const g = c?.getContext('2d')
  if (!c || !g) return null
  c.width = 256
  c.height = 192
  g.textAlign = 'center'
  g.textBaseline = 'middle'
  BOARDS.forEach((name, i) => {
    g.fillStyle = ['#7a5a38', '#6d4f31', '#80603d'][i]
    g.fillRect(0, i * 64, 256, 64)
    g.strokeStyle = 'rgba(30,18,8,.35)'
    for (let y = 6; y < 64; y += 9) g.strokeRect(-2, i * 64 + y, 260, 0.5)
    g.font = '700 34px Georgia,serif'
    g.fillStyle = '#ffe9bd'
    g.fillText(name, 128, i * 64 + 33)
  })
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  return t
}

export class TravelSigns {
  readonly group = new THREE.Group()
  private readonly glow: THREE.MeshBasicMaterial
  private readonly shape = ringShape()
  private readonly post = new THREE.Group()
  private readonly freeing: { dispose(): void }[] = []
  private rings: THREE.InstancedMesh | null = null
  private time = 0

  constructor(accent: THREE.ColorRepresentation) {
    this.group.name = 'city-fast-travel'
    this.glow = new THREE.MeshBasicMaterial({ color: accent, transparent: true, opacity: 0.75, depthWrite: false, side: THREE.DoubleSide, toneMapped: false })
    this.build(accent)
    this.post.visible = false
    this.group.add(this.post)
  }

  private build(accent: THREE.ColorRepresentation): void {
    const own = <T extends { dispose(): void }>(what: T): T => {
      this.freeing.push(what)
      return what
    }
    const merged = (parts: THREE.BufferGeometry[]): THREE.BufferGeometry => {
      const g = own(mergeGeometries(parts)!)
      for (const p of parts) p.dispose()
      return g
    }
    const wood = own(new THREE.MeshStandardMaterial({ color: 0x5a4028, roughness: 0.85 }))
    const lamp = own(new THREE.MeshBasicMaterial({ color: accent }))
    const words = lettering()
    if (words) own(words)
    const painted = own(new THREE.MeshStandardMaterial({ color: words ? 0xffffff : 0x7a5a38, map: words, roughness: 0.8 }))
    const boards = BOARDS.map((_, i) => {
      const g = new THREE.BoxGeometry(1.15, 0.27, 0.06)
      // each side of a board shows its own third of the sheet
      const uv = g.getAttribute('uv')
      for (let k = 0; k < uv.count; k++) uv.setY(k, (2 - i + uv.getY(k)) / 3)
      return g.rotateY([0.12, -0.1, 0.06][i]).translate([0.12, -0.1, 0.08][i], 1.95 - i * 0.36, 0.1)
    })
    const parts: [THREE.BufferGeometry, THREE.Material][] = [
      [merged([
        new THREE.CylinderGeometry(0.075, 0.095, 2.35, 8).translate(0, 1.175, 0),
        new THREE.CylinderGeometry(0.2, 0.26, 0.16, 8).translate(0, 0.08, 0),
        new THREE.ConeGeometry(0.2, 0.2, 4).rotateY(Math.PI / 4).translate(0, 2.72, 0),
      ]), wood],
      [merged(boards), painted],
      [own(new THREE.OctahedronGeometry(0.13).translate(0, 2.48, 0)), lamp],
    ]
    for (const [g, m] of parts) this.post.add(new THREE.Mesh(g, m))
    const ring = new THREE.Mesh(this.shape, this.glow)
    ring.scale.setScalar(0.62)
    ring.position.y = LIFT
    this.post.add(ring)
    // (its words to whoever has just arrived, west of it on the walk)
    this.post.position.set(WALL.post.x, 0, WALL.post.z)
    this.post.rotation.y = Math.PI / 2.6
  }

  /** The signposts as they stand now. */
  place(posts: readonly Spot[]): void {
    this.rings?.removeFromParent()
    this.rings?.dispose()
    this.rings = null
    if (!posts.length) return
    const rings = (this.rings = new THREE.InstancedMesh(this.shape, this.glow, posts.length))
    const m = new THREE.Matrix4()
    posts.forEach((p, i) => rings.setMatrixAt(i, m.makeTranslation(p.x, LIFT, p.z)))
    rings.computeBoundingSphere()
    this.group.add(rings)
  }

  /** The post up on the wall: only while somebody is there. null: nobody. */
  up(height: number | null): void {
    this.post.visible = height !== null
    if (height !== null) this.post.position.y = height
  }

  update(dt: number, calm: boolean): void {
    if (calm) return
    this.time = (this.time + dt) % 1000
    this.glow.opacity = 0.6 + 0.2 * Math.sin(this.time * 2.2)
  }

  dispose(): void {
    this.group.removeFromParent()
    this.rings?.dispose()
    this.shape.dispose()
    this.glow.dispose()
    for (const f of this.freeing.splice(0)) f.dispose()
  }
}
