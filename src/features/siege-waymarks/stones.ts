// The stones beside the road, sculpted once as a siege is laid (pure: no page, no scene). Each is split its own way, leans its own
// way and stands in packed rubble, with a strip of its side's cloth knotted round it; toward the wall some are broken off.
import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import type { FactionId } from '../../bases/core/index.ts'
import type { Paints } from '../../bases/city-details/street-props/goods.ts'
import { PropMesh, type Vec2 } from '../../bases/city-details/street-props/mesh-kit.ts'
import type { Waypost } from '../astra-siege-long-approach-garrison/approach.ts'
import { WEATHER } from '../siege-field-boulders/rules.ts'

export const WAYMARK = {
  /** metres over the ground, whole and broken off */
  tall: [0.66, 0.9],
  stump: [0.26, 0.4],
  /** half its width at the foot, and how thick it is against that */
  wide: [0.24, 0.32],
  deep: 0.68,
  /** how far a side may stand in or out (share of the radius) */
  rough: 0.24,
  /** the most it leans (radians) */
  lean: 0.14,
  /** from this row on (0 at the camp, 9 at the wall) some are broken, this share of them */
  broken: 5,
  share: 0.35,
  /** soil thrown up its foot reaches so high (m) */
  soil: 0.2,
} as const

/** The kit's colours with the stone of the land the siege is fought in: quarried here, not brought along. */
export function weathered(p: Paints, land: FactionId): Paints {
  // (the land's tint is meant for a picture twice as dark as the kit's stone)
  const stone = new THREE.Color(WEATHER[land].stone).multiplyScalar(0.62).lerp(new THREE.Color(p.stoneDark.color), 0.25).getHex()
  return { ...p, stone: { ...p.stone, color: stone } }
}

/** -1..1, the same for the same corner: neighbouring sides move together and no seam opens. */
function jag(corner: number, row: number, seed: number): number {
  const s = Math.sin(corner * 127.1 + row * 311.7 + seed * 74.7) * 43758.5453
  return (s - Math.floor(s)) * 2 - 1
}

export interface Hewn { tall: number; broken: boolean; lean: number; geometry: THREE.BufferGeometry }

/** One stone at the origin, its cloth toward +z. */
export function waymark(p: Paints, land: FactionId, seed: number, row: number, low = false): Hewn {
  const g = new PropMesh(seed, low)
  const broken = row >= WAYMARK.broken && g.choose(0, 1) < WAYMARK.share
  const [a, b] = broken ? WAYMARK.stump : WAYMARK.tall
  const tall = g.choose(a, b)
  const wide = g.choose(WAYMARK.wide[0], WAYMARK.wide[1])
  const sides = low ? 5 : 6
  const turn = g.choose(-0.3, 0.3)
  const slope = g.choose(broken ? 0.5 : 0.12, broken ? 0.95 : 0.4) * (g.choose(0, 1) < 0.5 ? -1 : 1)
  const radius = (y: number) => wide * (1 - 0.34 * Math.max(0, y) / WAYMARK.tall[1])
  const rows = low ? [-0.16, tall * 0.5, tall * 0.92] : [-0.16, tall * 0.2, tall * 0.44, tall * 0.7, tall * 0.92]
  const body: Vec2[] = rows.map((y) => [radius(y), y])
  // (a rim knocked off all round, then the top it was split along)
  body.push([radius(tall) * 0.8, tall], [0, tall + 0.015])
  // `lathe` halves the sides of a far shape; this one is coarse already
  const n = low ? sides * 2 : sides
  g.lathe(body, n, p.stone, { flat: true, deep: WAYMARK.deep, turn })
  const stone = g.geometry()

  // How far out the stone stands at an angle and a height: the cloth is laid over the same swell.
  const step = (Math.PI * 2) / sides
  const at = (corner: number, y: number): number => {
    let i = 0
    while (i + 2 < rows.length && y > rows[i + 1]) i++
    const t = THREE.MathUtils.clamp((y - rows[i]) / (rows[i + 1] - rows[i]), 0, 1)
    return 1 + WAYMARK.rough * THREE.MathUtils.lerp(jag(corner, i, seed), jag(corner, i + 1, seed), t)
  }
  const swell = (angle: number, y: number): number => {
    const k = (((angle - turn) / step) % sides + sides) % sides
    const c = Math.floor(k + 1e-4) % sides
    return THREE.MathUtils.lerp(at(c, y), at((c + 1) % sides, y), Math.max(0, k - Math.floor(k + 1e-4)))
  }
  const shape = (geo: THREE.BufferGeometry): void => {
    const pos = geo.getAttribute('position')
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i)
      const y = pos.getY(i)
      const z = pos.getZ(i)
      const k = swell(Math.atan2(x, z / WAYMARK.deep), y)
      pos.setX(i, x * k)
      pos.setZ(i, z * k)
      // the split runs down to one side, and only the head knows of it
      pos.setY(i, y + slope * x * THREE.MathUtils.smoothstep(y, tall * 0.6, tall))
    }
  }
  shape(stone)
  stone.computeVertexNormals() // (each side has corners of its own: this keeps the edges hard)
  // (the kit closes a top with slivers of no size, which have no facing)
  const facing = stone.getAttribute('normal')
  for (let i = 0; i < facing.count; i++) if (!facing.getX(i) && !facing.getY(i) && !facing.getZ(i)) facing.setY(i, 1)

  const parts = [stone]
  if (!broken) {
    const c = new PropMesh(seed + 5, low)
    const y = tall * 0.6
    const r = radius(y) + 0.012
    // cut wide of the stone's own corners, or a corner would show through
    c.lathe([[r, y - 0.045], [r + 0.008, y], [r - 0.004, y + 0.05]], low ? n : 12, p.clothA, { deep: WAYMARK.deep, turn })
    const cloth = c.geometry()
    shape(cloth)
    parts.push(cloth)
    const k = new PropMesh(seed + 9, low)
    const front = r * WAYMARK.deep * swell(0, y) + 0.012
    k.at(0, y, front, () => k.lump(0.036, p.clothA, 0.8, 6))
    for (const s of [-1, 1]) {
      const long = k.choose(0.2, 0.33)
      const out = k.choose(0.03, 0.09)
      k.sheet(1, low ? 2 : 4, (u, v) => [s * (0.012 + v * out) + (u - 0.5) * (0.045 + v * 0.03), y - 0.01 - v * long, front + 0.012 + 0.016 * Math.sin(v * 5 + s)], p.clothA, 0, 1, 0.07, long)
    }
    parts.push(k.geometry())
  }
  const lean = g.choose(-1, 1) * WAYMARK.lean
  const nod = g.choose(-0.6, 0.6) * WAYMARK.lean
  for (const q of parts) q.rotateZ(lean).rotateX(nod)

  // what it was packed in with, and on a broken one what came off
  const rubble = new PropMesh(seed + 13, low)
  const bits = low ? 3 : 6
  for (let i = 0; i < bits; i++) {
    const w = (i / bits) * Math.PI * 2 + rubble.choose(-0.4, 0.4)
    const far = wide * rubble.choose(1, broken ? 2.6 : 1.5)
    const size = rubble.choose(0.045, broken ? 0.13 : 0.09)
    rubble.at(Math.sin(w) * far, size * 0.2, Math.cos(w) * far * 0.8, () =>
      rubble.lathe([[size * 0.8, -size * 0.6], [size, size * 0.1], [size * 0.62, size * 0.6], [0, size * 0.68]], low ? 8 : 5, p.stone, { flat: true, deep: rubble.choose(0.6, 0.9) }),
    rubble.choose(0, 6), rubble.choose(-0.3, 0.3))
  }
  parts.push(rubble.geometry())

  const geometry = mergeGeometries(parts)!
  for (const q of parts) q.dispose()
  soil(geometry, land)
  return { tall, broken, lean, geometry }
}

/** Rain throws the soil up a stone's foot; the head is bleached a little. */
function soil(g: THREE.BufferGeometry, land: FactionId): void {
  const pos = g.getAttribute('position')
  const col = g.getAttribute('color')
  const s = new THREE.Color(WEATHER[land].soil)
  const c = new THREE.Color()
  for (let i = 0; i < pos.count; i++) {
    const k = 0.7 * (1 - THREE.MathUtils.smoothstep(pos.getY(i), 0, WAYMARK.soil))
    c.setRGB(col.getX(i), col.getY(i), col.getZ(i)).lerp(s, k)
    col.setXYZ(i, c.r, c.g, c.b)
  }
}

export function waymarks(at: readonly Waypost[], seed: number, low: boolean, land: FactionId): THREE.BufferGeometry {
  const all = at.map((p, i) => {
    const { geometry } = waymark(p.paints, land, seed * 31 + i * 977 + 3, p.row, low)
    // (the cloth is knotted on the side one comes from, turned a little to the road)
    return geometry.rotateY(Math.PI + p.side * 0.5).translate(p.x, p.y, p.z)
  })
  const g = mergeGeometries(all)!
  for (const q of all) q.dispose()
  return g
}
