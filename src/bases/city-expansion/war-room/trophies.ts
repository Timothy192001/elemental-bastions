// The Trophy Hall's seven cups, one a league, each richer than the last. Won ones shine in their league's metal; the
// others stand in black iron until they are won.
import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { LEAGUES } from '../../matchmaking/rating/index.ts'
import type { WarRoomLayout } from './layout.ts'
import type { WarRoomMaterials } from './materials.ts'
import type { TrophyPlace } from './rules.ts'
import { hoop, pose, rope, tone, turn, turned } from './shapes.ts'

/** Each league's metal, and its stones from Diamond up. */
export const LEAGUE_METAL: readonly number[] = [0xb8743f, 0xc3c8cc, 0xe2ae45, 0xd3e0e2, 0xa9d3e6, 0xb28fd6, 0xf2c14e]
const STONE: readonly number[] = [0, 0, 0, 0, 0x7fd8ff, 0xb060ff, 0xff4a4a]
const UNWON = 0x37332f

interface Range { from: number; count: number; place: number; hex: number }

function cup(rank: number): { metal: THREE.BufferGeometry[]; stones: THREE.BufferGeometry[] } {
  const metal: THREE.BufferGeometry[] = [], stones: THREE.BufferGeometry[] = []
  metal.push(turned([[0, 0], [0.13, 0], [0.135, 0.02], [0.12, 0.035], [0.1, 0.045], [0.055, 0.07], [0.028, 0.1], [0.024, 0.13], [0.043, 0.15], [0.043, 0.165], [0.024, 0.185], [0.04, 0.21], [0.1, 0.25], [0.135, 0.31], [0.147, 0.38], [0.15, 0.44], [0.162, 0.462], [0.16, 0.472], [0.142, 0.46], [0.136, 0.39], [0.11, 0.31], [0, 0.26]], 28))
  metal.push(hoop(0.146, 0.006, 6, 28).translate(0, 0.36, 0))
  if (rank >= 1) for (const s of [-1, 1]) {
    const out = rank >= 4 ? 0.29 : 0.24
    metal.push(rope([[s * 0.146, 0.435, 0], [s * (out - 0.03), 0.47, 0], [s * out, 0.4, 0], [s * (out - 0.05), 0.31, 0], [s * 0.115, 0.275, 0]], 0.012, 16, 7))
  }
  if (rank >= 2) {
    // gadroons round the bowl's foot
    for (let i = 0; i < 12; i++) { const a = (i / 12) * Math.PI * 2; metal.push(new THREE.SphereGeometry(0.02, 8, 6).scale(1, 1.7, 0.7).applyMatrix4(pose(Math.sin(a) * 0.112, 0.265, Math.cos(a) * 0.112, turn(0.75, a, 0)))) }
  }
  if (rank >= 3) metal.push(turned([[0.158, 0.47], [0.15, 0.49], [0.1, 0.53], [0.045, 0.55], [0.02, 0.57], [0.035, 0.595], [0.03, 0.62], [0.012, 0.635], [0, 0.66]], 28))
  if (rank >= 4) stones.push(gem(0.042).applyMatrix4(pose(0, 0.4, 0.148)))
  if (rank >= 5) for (const s of [-1, 1]) for (let i = 0; i < 4; i++) {
    // wings: feathers fanned from the handles
    const a = 0.25 + i * 0.3, l = 0.27 - i * 0.03
    metal.push(new THREE.SphereGeometry(0.5, 8, 6).scale(0.045, l, 0.016).applyMatrix4(pose(s * (0.27 + Math.sin(a) * l * 0.42), 0.4 + Math.cos(a) * l * 0.42, -0.01 * i, turn(0, 0, -s * a))))
  }
  if (rank >= 6) for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2
    metal.push(turned([[0.02, 0], [0.012, 0.05], [0, 0.085]], 6).applyMatrix4(pose(Math.sin(a) * 0.152, 0.47, Math.cos(a) * 0.152)))
    if (i % 2 === 0) stones.push(gem(0.02).applyMatrix4(pose(Math.sin(a) * 0.152, 0.36, Math.cos(a) * 0.152, turn(0, a, 0))))
  }
  return { metal, stones }
}

const gem = (r: number): THREE.BufferGeometry => {
  const g = new THREE.OctahedronGeometry(r, 1).scale(1, 1.15, 0.6)
  g.computeVertexNormals()
  return g.setIndex(Array.from({ length: g.getAttribute('position').count }, (_, i) => i))
}

export class TrophyShelf {
  readonly group = new THREE.Group()
  private readonly metal: THREE.Mesh
  private readonly stones: THREE.Mesh
  private readonly halo: THREE.Mesh
  private readonly metalRanges: Range[] = []
  private readonly stoneRanges: Range[] = []
  private readonly spots: WarRoomLayout['pedestals']

  constructor(l: WarRoomLayout, materials: WarRoomMaterials) {
    this.spots = l.pedestals
    this.group.name = 'trophy-shelf'
    const metal: THREE.BufferGeometry[] = [], stones: THREE.BufferGeometry[] = []
    LEAGUES.forEach((_, i) => {
      const c = cup(i), size = 1.42 + i * 0.05
      const at = pose(l.pedestals[i].x, l.pedestals[i].h, l.pedestals[i].z, undefined, size)
      const take = (from: THREE.BufferGeometry[], into: THREE.BufferGeometry[], ranges: Range[], hex: number): void => {
        for (const g of from) {
          const before = ranges.at(-1)
          ranges.push({ from: before ? before.from + before.count : 0, count: g.getAttribute('position').count, place: i, hex })
          into.push(g.applyMatrix4(at))
        }
      }
      take(c.metal, metal, this.metalRanges, LEAGUE_METAL[i])
      take(c.stones, stones, this.stoneRanges, STONE[i])
    })
    const merged = (list: THREE.BufferGeometry[]): THREE.BufferGeometry => {
      const g = mergeGeometries(list)
      for (const x of list) x.dispose()
      if (!g) throw new Error('war room: the trophies would not merge')
      const n = g.getAttribute('position').count
      g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(n * 3), 3))
      g.setAttribute('aLamp', new THREE.BufferAttribute(new Float32Array(n).fill(0.14), 1))
      return g
    }
    this.metal = new THREE.Mesh(merged(metal), materials.of.trophy)
    this.metal.name = 'trophies'
    this.metal.castShadow = true
    this.stones = new THREE.Mesh(merged(stones), materials.of.gem)
    this.stones.name = 'trophy-stones'
    const ring = new THREE.TorusGeometry(0.2, 0.012, 6, 40).rotateX(Math.PI / 2)
    ring.setAttribute('color', new THREE.BufferAttribute(new Float32Array(ring.getAttribute('position').count * 3).fill(0.6), 3))
    this.halo = new THREE.Mesh(ring, materials.of.glow)
    this.halo.name = 'trophy-halo'
    this.group.add(this.metal, this.stones, this.halo)
  }

  show(places: readonly TrophyPlace[]): void {
    const fill = (mesh: THREE.Mesh, ranges: readonly Range[]): void => {
      const a = mesh.geometry.getAttribute('color') as THREE.BufferAttribute
      for (const r of ranges) {
        const c = tone(places[r.place]?.earned ? r.hex : UNWON, places[r.place]?.earned ? 1 : 0.9)
        for (let i = r.from; i < r.from + r.count; i++) a.setXYZ(i, ...c)
      }
      a.needsUpdate = true
    }
    fill(this.metal, this.metalRanges)
    fill(this.stones, this.stoneRanges)
    const now = this.spots[places.findIndex((p) => p.current)]
    this.halo.visible = !!now
    if (now) this.halo.position.set(now.x, now.h + 0.012, now.z)
    const c = tone(LEAGUE_METAL[Math.max(0, places.findIndex((p) => p.current))])
    const a = this.halo.geometry.getAttribute('color') as THREE.BufferAttribute
    for (let i = 0; i < a.count; i++) a.setXYZ(i, ...c)
    a.needsUpdate = true
  }

  dispose(): void {
    for (const m of [this.metal, this.stones, this.halo]) m.geometry.dispose()
    this.group.removeFromParent()
  }
}
