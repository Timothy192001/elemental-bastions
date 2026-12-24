// Tide: The Hushwater. Three bowls of pale stone grown over with ice round a pillar of glacier, water sheeting from one
// to the next, eight jets from the rim, and rings of cold light running out over the paving.
import * as THREE from 'three'
import type { BuildContext } from './build.ts'
import { mistRings, motes, waterworks, type Jet, type Mote } from './effects.ts'
import { Kit, around, bar, block, crystal, lathe, paving, put, rock, sector, tint } from './kit.ts'
import { glow, ice, metal, pool, stone } from './materials.ts'

const TAU = Math.PI * 2
const PALE = 0xd9e0e2

export function buildTideGlacierFountain(c: BuildContext): void {
  const { root, palette: p, rnd } = c
  const mats = {
    stone: stone(p, { color: 0xf4fbff, sat: 0.08, rough: 0.78, top: 0xe6f3fb, topK: 0.6, grime: 0.75, wet: 0.35 }),
    paving: stone(p, { color: 0xb9c8d0, sat: 0.12, rough: 0.7, top: 0xdcecf5, topK: 0.35, grime: 0.7, wet: 0.7 }),
    ice: ice(p),
    silver: metal(p, { color: 0xd4e0e8, rough: 0.3, tarnish: 0x6f93a6, tarnishK: 0.45 }),
    lamp: glow(p, 0x38a8ff, 1.5, 0.4),
  }
  const kit = new Kit<keyof typeof mats>()
  const seg = c.pick(32, 48, 64)

  paving(kit, 'paving', rnd, 5.35, 6.6, 2, 1.15, 0xffffff)
  // two low steps, laid stone by stone
  for (const [r0, r1, h, n] of [[4.5, 5.45, 0.17, 22], [4.4, 5.05, 0.36, 20]] as const) {
    for (let i = 0; i < n; i++) {
      const g = sector(r0, r1, (i / n) * TAU + 0.003, ((i + 1) / n) * TAU - 0.003, h, 0.03, 2)
      kit.add('stone', tint(g, new THREE.Color(PALE).multiplyScalar(0.8 + rnd() * 0.25), 0.4, 0, 0.3))
    }
  }

  // the great basin: a moulded wall, hollow, its floor under the water
  const basin: [number, number][] = [
    [4.72, 0.3], [4.72, 0.5], [4.62, 0.56], [4.5, 0.62], [4.5, 0.98], [4.58, 1.04], [4.82, 1.12], [4.9, 1.2], [4.9, 1.3], [4.84, 1.36],
    [4.3, 1.36], [4.24, 1.3], [4.2, 0.5], [0.4, 0.42],
  ]
  kit.add('stone', tint(lathe(basin, seg), PALE, 0.35, 0.3, 0.5))
  // carved panels between pilasters round its wall, a silver boss on each
  const panels = 16
  for (let i = 0; i < panels; i++) {
    const a = ((i + 0.5) / panels) * TAU
    const at = around(4.6, a, 0.8)
    kit.add('stone', tint(block(0.3, 0.5, 0.26, 0.04), 0xe8eef0), put(at.x, at.y, at.z, a))
    if (i % 2) continue
    const b = around(4.76, a, 0.8)
    kit.add('silver', new THREE.SphereGeometry(0.085, 10, 8), put(b.x, b.y, b.z, a))
    kit.add('silver', new THREE.TorusGeometry(0.13, 0.024, 6, 16), put(b.x, b.y, b.z, a))
  }

  // the stem and the two upper bowls
  const bowl = (r: number, y: number, h: number, stem: number, from: number): void => {
    kit.add('stone', tint(lathe([
      [stem * 1.5, from], [stem * 1.5, from + 0.14], [stem * 1.22, from + 0.24], [stem, from + 0.42], [stem * 0.86, (from + y - h) / 2 + 0.1], [stem, y - h - 0.12],
      [stem * 1.3, y - h], [r * 0.6, y - h * 0.74], [r * 0.86, y - h * 0.4], [r * 0.97, y - 0.12], [r + 0.05, y - 0.08], [r + 0.05, y], [r - 0.02, y + 0.05],
      [r - 0.16, y + 0.03], [r - 0.24, y - 0.14], [0.2, y - 0.2],
    ], seg), PALE, 0.4, from, 1.2))
    // flutes on its underside
    const n = Math.round(r * 9)
    for (let i = 0; i < n; i++) {
      const a = (i / n) * TAU
      kit.add('stone', tint(bar([around(stem * 1.3, a, y - h), around(r * 0.62, a, y - h * 0.76), around(r * 0.88, a, y - h * 0.42), around(r * 0.98, a, y - 0.15)], 0.045 * Math.sqrt(r), c.pick(4, 6, 8), 5), 0xe2e9ec))
    }
  }
  bowl(2.75, 3.25, 0.95, 0.85, 0.4)
  bowl(1.5, 5.15, 0.66, 0.48, 3.05)

  // the glacier: a cluster of blades out of the top bowl, the tallest in the middle
  kit.add('ice', tint(crystal(rnd, 0.52, 4.65), 0xffffff), put(0, 4.95, 0, rnd() * TAU))
  const blades = c.pick(8, 11, 14)
  for (let i = 0; i < blades; i++) {
    const a = (i / blades) * TAU + rnd() * 0.3
    const inner = i % 2 === 0
    const at = around(inner ? 0.4 : 0.72, a, 4.95)
    const h = inner ? 2.5 + rnd() * 1 : 1.1 + rnd() * 0.8
    kit.add('ice', tint(crystal(rnd, inner ? 0.27 : 0.2, h), new THREE.Color().setScalar(0.8 + rnd() * 0.3)), put(at.x, at.y, at.z, a, 0.14 + rnd() * (inner ? 0.08 : 0.24), 0))
  }

  // the ice rim: crystals and lumps grown on the great basin's edge, thick here and thin there
  const grown = c.pick(46, 72, 104)
  for (let i = 0; i < grown; i++) {
    const a = (i / grown) * TAU + rnd() * 0.06
    // the eight places where the jets spring stay free
    const free = Math.abs(((a / TAU) * 8) % 1 - 0.5) < 0.4
    const thick = 0.35 + 0.65 * Math.pow(0.5 + 0.5 * Math.sin(a * 4 - Math.PI / 2), 1.5)
    const at = around(4.58 + (rnd() - 0.5) * 0.42, a, 1.28)
    if (!free) continue
    kit.add('ice', crystal(rnd, 0.05 + rnd() * 0.09 * thick, (0.16 + rnd() * 0.75) * thick + 0.08, 5), put(at.x, at.y, at.z, a, (rnd() - 0.35) * 0.9, (rnd() - 0.5) * 0.7))
  }
  for (let i = 0; i < c.pick(16, 24, 32); i++) {
    const a = rnd() * TAU
    const at = around(4.6 + (rnd() - 0.5) * 0.3, a, 1.3)
    const g = rock(rnd, 0.2 + rnd() * 0.2, 1).scale(1.3, 0.45, 0.8)
    kit.add('ice', tint(g, 0xffffff), put(at.x, at.y, at.z, a))
  }
  // icicles under every edge
  const drip = (r: number, y: number, n: number, long: number): void => {
    for (let i = 0; i < n; i++) {
      const a = ((i + rnd() * 0.7) / n) * TAU
      const at = around(r, a, y)
      const h = long * (0.25 + rnd() * rnd() * 0.95)
      kit.add('ice', tint(new THREE.ConeGeometry(0.03 + h * 0.055, h, 5).rotateX(Math.PI), 0xffffff), put(at.x, at.y - h / 2, at.z, a))
    }
  }
  drip(4.86, 1.21, c.pick(40, 64, 90), 0.5)
  drip(2.76, 3.18, c.pick(18, 28, 40), 0.75)
  drip(1.51, 5.08, c.pick(10, 16, 24), 0.6)

  // eight carved spouts on the rim, each a throat of silver with a light in it
  const jets: Jet[] = []
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * TAU
    const at = around(4.55, a, 1.5)
    kit.add('stone', tint(block(0.5, 0.4, 0.62, 0.07), 0xf0f4f5), put(at.x, at.y, at.z, a))
    kit.add('stone', tint(block(0.34, 0.2, 0.42, 0.05), 0xf0f4f5), put(at.x, at.y + 0.28, at.z, a))
    const mouth = around(4.2, a, 1.62)
    kit.add('stone', lathe([[0.07, 0], [0.12, 0.02], [0.13, 0.2], [0.17, 0.26], [0.13, 0.27], [0.09, 0.1]], 12), put(mouth.x + Math.sin(a) * 0.1, mouth.y - 0.06, mouth.z + Math.cos(a) * 0.1, a, -0.75))
    const lamp = around(4.88, a, 1.5)
    kit.add('lamp', tint(new THREE.OctahedronGeometry(0.1).scale(0.8, 1.3, 0.5), 0xffffff), put(lamp.x, lamp.y, lamp.z, a))
    jets.push({ from: around(4.02, a, 1.78), to: around(2.05, a, 3.3), rise: 1.25, radius: 0.05 })
  }
  kit.build(root, mats, c.shadows, ['paving', 'lamp'])

  // the water itself
  const levels: [number, number][] = [[4.24, 1.12], [2.56, 3.2], [1.3, 5.08]]
  const still = pool(p, 0x4fc4ff, 0x0d4a66)
  const water = new Kit<'water'>()
  for (const [r, y] of levels) {
    const g = new THREE.CircleGeometry(r, seg).rotateX(-Math.PI / 2).translate(0, y, 0)
    const [at, uv] = [g.getAttribute('position'), g.getAttribute('uv')]
    for (let i = 0; i < at.count; i++) uv.setXY(i, at.getX(i), at.getZ(i))
    water.add('water', g)
  }
  water.build(root, { water: still }, false)
  root.children[root.children.length - 1].receiveShadow = c.shadows
  root.add(waterworks(p, [
    { r: 2.8, y: 3.3, floor: 1.12, throw_: 0.42 },
    { r: 1.55, y: 5.2, floor: 3.2, throw_: 0.34 },
  ], jets, c.pick(40, 56, 80)))

  root.add(mistRings(p, 4.95, 8.2, 0.13, 0x3fb4ff))
  const spray: Mote[] = Array.from({ length: c.pick(48, 96, 170) }, (_, i) => {
    const a = rnd() * TAU
    const [r, y] = i % 3 ? [3.2, 1.14] : [1.9, 3.24]
    return { ...xyz(around(r + (rnd() - 0.5) * 0.25, a, y)), vx: (rnd() - 0.5) * 1.1, vy: 1.1 + rnd() * 1.5, vz: (rnd() - 0.5) * 1.1, size: 0.016 + rnd() * 0.024, life: 0.45 + rnd() * 0.3 }
  })
  root.add(motes(p, 'spray', rnd, spray, 5, 6))
  const bank: Mote[] = Array.from({ length: c.pick(22, 38, 56) }, (_, i) => {
    const a = rnd() * TAU
    const low = i % 3 !== 0
    const at = low ? around(5 + rnd() * 0.6, a, 0.45) : around(3 + rnd() * 0.4, a, 1.5)
    return { ...xyz(at), vx: Math.sin(a) * 0.32, vy: 0.03, vz: Math.cos(a) * 0.32, size: low ? 1 : 0.6, life: 5 + rnd() * 4 }
  })
  root.add(motes(p, 'mist', rnd, bank, 8, 4))

  c.lamp(0, 2.6, 0, 8, 0x3fa8ff, 1.5)
  c.lights.push({ x: 0, y: 6.4, z: 0, color: 0x6fd0ff, radius: 12 }, { x: 0, y: 1.6, z: 3.4, color: 0x3fa8ff, radius: 7 })
}

const xyz = (v: THREE.Vector3): { x: number; y: number; z: number } => ({ x: v.x, y: v.y, z: v.z })
