// The stairs on the inner face of a besieged base's front wall, and the doors by which the walk goes through its towers.
// One mesh a side, in the wall's own stone (the same material, so no shader is made for it).
import * as THREE from 'three'
import type { FactionId } from '../../bases/core/index.ts'
import { Parts, box, place, tint } from '../../game/city-geo.ts'
import { BACK, STAIR, STAIR_Z, TOP, TOWERS } from './rules.ts'

/** Wall and coping, as the siege's own walls have them (`TONES` in siege-world.ts, which it keeps to itself). */
const TONE: Readonly<Record<FactionId, { wall: number; cap: number }>> = {
  stone: { wall: 0xa9aa9c, cap: 0x66706a },
  tide: { wall: 0xdfe9ee, cap: 0x9fc4d8 },
  flame: { wall: 0x6a605e, cap: 0x3a3032 },
  gale: { wall: 0xe4dfd0, cap: 0xb7a98c },
}
const SUNK = 0.6
const DARK = 0x14110e

/** The siege's stone: the material of its front wall. */
export function wallStone(scene: THREE.Scene): THREE.Material | null {
  let found: THREE.Material | null = null
  // (the last one: an older siege may be on its way out)
  for (const root of scene.children) if (root.name === 'siege') for (const o of root.children) {
    const m = (o as THREE.Mesh).material
    if (m instanceof THREE.MeshStandardMaterial && m.map && m.vertexColors && (o as THREE.Mesh).geometry.getAttribute('color')) {
      found = m
      break
    }
  }
  return found
}

/** Metres a repeat of the stone, as on the walls. */
const TILE = 1.6

/** The stone runs on from block to block, by where each face lies: a flight is one wall, not eighteen. */
function lay(g: THREE.BufferGeometry): THREE.BufferGeometry {
  const at = g.getAttribute('position')
  const n = g.getAttribute('normal')
  const uv = g.getAttribute('uv') as THREE.BufferAttribute
  for (let i = 0; i < at.count; i++) {
    const flat = Math.abs(n.getY(i)) > 0.7
    const end = Math.abs(n.getX(i)) > 0.7
    uv.setXY(i, (end ? at.getZ(i) : at.getX(i)) / TILE, (flat ? at.getZ(i) : at.getY(i)) / TILE)
  }
  return g
}

function flight(side: 1 | -1, t: { wall: number; cap: number }): Parts {
  const P = new Parts()
  const { foot, head, landing, width, steps } = STAIR
  const run = (head - foot) / steps
  for (let i = 0; i < steps; i++) {
    const h = ((i + 1) * TOP) / steps
    const x = side * (foot + (i + 0.5) * run)
    // (a little into its neighbours, so that no joint can open)
    P.add(lay(place(tint(box(run + 0.04, h + SUNK - 0.08, width), t.wall), x, (h - 0.08 - SUNK) / 2, STAIR_Z)))
    // a worn tread that looks out a little, and the string at the open side
    P.add(place(tint(box(run + 0.05, 0.08, width + 0.06), i % 3 ? t.cap : t.wall), x - side * 0.02, h - 0.04, STAIR_Z))
    if (i > 0) P.add(lay(place(tint(box(run, 0.42, 0.24), t.cap), x, h + 0.2, BACK + width - 0.1)))
  }
  const long = landing - head
  P.add(lay(place(tint(box(long + 0.04, TOP + SUNK - 0.08, width), t.wall), side * (head + long / 2), (TOP - 0.08 - SUNK) / 2, STAIR_Z)))
  P.add(place(tint(box(long, 0.08, width + 0.06), t.cap), side * (head + long / 2), TOP - 0.04, STAIR_Z))
  P.add(place(tint(box(long, 0.62, 0.24), t.cap), side * (head + long / 2), TOP + 0.3, BACK + width - 0.1))
  // the newel at its foot
  P.add(place(tint(box(0.42, 1.1 + SUNK, 0.42), t.cap), side * (foot + 0.1), (1.1 - SUNK) / 2, BACK + width - 0.1))
  // the doors of the towers, on the walk
  for (const x of TOWERS) for (const s of [-1, 1]) {
    const dx = side * (x + s * 2.74)
    const z = BACK - 1.1
    P.add(place(tint(box(0.3, 2.1, 1.1), DARK), dx, TOP + 1.05, z))
    for (const e of [-1, 1]) P.add(place(tint(box(0.42, 2.2, 0.24), t.cap), dx, TOP + 1.1, z + e * 0.66))
    P.add(place(tint(box(0.46, 0.3, 1.7), t.cap), dx, TOP + 2.3, z))
  }
  return P
}

export class StairLooks {
  readonly group = new THREE.Group()
  private readonly sides: Record<1 | -1, THREE.Mesh>
  private readonly own: THREE.Material | null = null

  constructor(faction: FactionId, stone: THREE.Material | null) {
    const mat = stone ?? (this.own = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92 }))
    const t = TONE[faction]
    this.sides = { 1: flight(1, t).mesh(mat)!, [-1]: flight(-1, t).mesh(mat)! } as Record<1 | -1, THREE.Mesh>
    this.group.name = 'siege-wall-stairs'
    this.group.add(this.sides[1], this.sides[-1])
  }

  show(side: 1 | -1, on: boolean): void {
    if (this.sides[side].visible !== on) this.sides[side].visible = on
  }

  dispose(): void {
    this.group.removeFromParent()
    this.sides[1].geometry.dispose()
    this.sides[-1].geometry.dispose()
    this.own?.dispose()
  }
}
