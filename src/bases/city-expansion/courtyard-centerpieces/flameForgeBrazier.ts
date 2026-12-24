// Flame: The Undying Crucible. A bronze cauldron as wide as a house on a six-sided altar of volcanic glass, held by six
// iron horns, chained down to six posts; its fire throws a turning column of embers and never goes out.
import * as THREE from 'three'
import type { BuildContext } from './build.ts'
import { flames, motes, shimmer, type Mote, type Tongue } from './effects.ts'
import { Kit, around, bar, block, chainLink, chainLinks, lathe, noise3, paving, put, rock, sector, tint } from './kit.ts'
import { glow, metal, obsidian, stone } from './materials.ts'

const TAU = Math.PI * 2

/** A six-sided course with its edges cut back: from `y0`, `r` to its flats, narrowing by `slope` over its height. */
function hexagon(r: number, h: number, slope: number, bevel: number): THREE.BufferGeometry {
  const k = 1 / Math.cos(Math.PI / 6)
  const g = lathe([[r * k, 0], [(r - slope) * k, h - bevel], [(r - slope - bevel) * k, h], [0, h]], 6, Math.PI / 6)
  const flat = g.toNonIndexed()
  flat.computeVertexNormals()
  g.dispose()
  return flat
}

export function buildFlameForgeBrazier(c: BuildContext): void {
  const { root, palette: p, rnd } = c
  const mats = {
    paving: stone(p, { color: 0x7d7470, sat: 0.1, rough: 0.82, top: 0x8a8580, topK: 0.35, grime: 0.8 }),
    glass: obsidian(p),
    bronze: metal(p, { color: 0xd9964e, rough: 0.27, tarnish: 0x7a5230, tarnishK: 0.4, hot: 0.55 }),
    iron: metal(p, { color: 0x8a8580, rough: 0.42, tarnish: 0x4a2a1c, tarnishK: 0.45 }),
    coal: glow(p, 0xff5210, 2.4, 0.95),
  }
  const kit = new Kit<keyof typeof mats>()
  const seg = c.pick(30, 42, 60)

  paving(kit, 'paving', rnd, 4.6, 6.6, 3, 1.1, 0xffffff, 0.05)
  // seams of ember run out through the paving to the six posts
  for (let i = 0; i < 6; i++) {
    const a = ((i + 0.5) / 6) * TAU
    for (const s of [-1, 1]) {
      const g = sector(5.05, 6.45, a + s * 0.05 - 0.006, a + s * 0.05 + 0.006, 0.075, 0.004)
      kit.add('coal', tint(g, 0x997755))
    }
    const b = around(5.75, a, 0.05)
    kit.add('iron', block(0.36, 0.06, 1.42, 0.015), put(b.x, b.y, b.z, a))
  }

  // --- the altar: three courses of glass, bronze between them ---
  const courses = [[4.6, 0, 0.42, 0.04], [3.95, 0.42, 0.46, 0.06], [3.25, 0.88, 0.86, 0.3]] as const
  for (const [r, y, h, slope] of courses) kit.add('glass', tint(hexagon(r, h, slope, 0.06), 0xffffff), put(0, y, 0))
  for (const [r, y, w] of [[3.98, 0.44, 0.1], [3.28, 0.92, 0.13], [2.93, 1.72, 0.1]] as const) {
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * TAU
      const at = around(r, a, y)
      kit.add('bronze', tint(block(2 * r * Math.tan(Math.PI / 6) + 0.1, w, 0.09, 0.02), 0xffffff), put(at.x, at.y, at.z, a))
    }
  }
  // a plate on every side of the top course: a flame in bronze over a slot of embers
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * TAU
    const at = around(3.13, a, 1.3)
    const face = put(at.x, at.y, at.z, a, -0.33)
    const on = (g: THREE.BufferGeometry, m: 'bronze' | 'coal' | 'iron', x: number, y: number, z: number, roll = 0): void => kit.add(m, g, face.clone().multiply(put(x, y, z, 0, 0, roll)))
    on(block(1.7, 0.56, 0.07, 0.02), 'iron', 0, 0, 0.02)
    on(tint(block(1.36, 0.1, 0.05, 0.01), 0xffffff), 'coal', 0, -0.16, 0.055)
    for (const [x, h, roll] of [[0, 0.36, 0], [-0.2, 0.26, 0.24], [0.2, 0.26, -0.24], [-0.4, 0.18, 0.4], [0.4, 0.18, -0.4]] as const) {
      on(new THREE.ConeGeometry(0.085, h, 4).scale(1, 1, 0.45), 'bronze', x, h / 2 - 0.09, 0.08, roll)
    }
    for (const x of [-0.78, 0.78]) for (const y of [-0.2, 0.2]) on(new THREE.SphereGeometry(0.035, c.pick(5, 6, 8), c.pick(3, 4, 6)), 'bronze', x, y, 0.055)
  }
  // rough glass broken out round the altar's foot
  for (let i = 0; i < c.pick(18, 28, 40); i++) {
    const a = rnd() * TAU
    const side = Math.abs((((a / TAU) * 6 + 0.5) % 1) - 0.5)
    const at = around(3.98 + 0.45 * (1 - side) + rnd() * 0.3, a, 0.42)
    const s = 0.1 + rnd() * 0.17
    kit.add('glass', tint(rock(rnd, s, 1).scale(0.75, 1.9, 0.75), 0xffffff), put(at.x, at.y + s * 0.5, at.z, rnd() * 6, (rnd() - 0.5) * 0.8, (rnd() - 0.5) * 0.8))
  }

  // --- the cauldron ---
  const belly: [number, number][] = [
    [0.5, 1.7], [1.05, 1.74], [1.12, 1.92], [0.86, 2.02], [1.0, 2.16], [1.55, 2.4], [2.02, 2.76], [2.34, 3.22], [2.5, 3.74], [2.5, 4.16], [2.43, 4.46], [2.46, 4.6],
    [2.72, 4.74], [2.8, 4.84], [2.78, 4.96], [2.62, 5.02], [2.44, 4.94], [2.3, 4.7], [2.28, 4.3], [1.9, 4.24],
  ]
  kit.add('bronze', tint(lathe(belly, seg), 0xffffff, 0.35, 1.7, 1.4))
  // iron bands with rivets, and between them a frieze of tongues of fire
  const band = (r: number, y: number, h: number, n: number): void => {
    kit.add('iron', lathe([[r, y], [r + 0.06, y + 0.015], [r + 0.06, y + h - 0.015], [r, y + h]], seg))
    for (let i = 0; i < n; i++) {
      const at = around(r + 0.06, (i / n) * TAU, y + h / 2)
      kit.add('bronze', new THREE.SphereGeometry(h * 0.26, c.pick(5, 6, 8), c.pick(3, 4, 5)), put(at.x, at.y, at.z))
    }
  }
  band(2.5, 3.72, 0.16, c.pick(20, 32, 40))
  band(2.44, 4.44, 0.14, c.pick(24, 32, 40))
  band(1.98, 2.7, 0.14, c.pick(18, 24, 30))
  const waves = 24
  for (let i = 0; i < waves; i++) {
    const a = (i / waves) * TAU
    const at = around(2.5, a, 3.9)
    const h = i % 2 ? 0.46 : 0.34
    kit.add('bronze', new THREE.ConeGeometry(0.13, h, 4).scale(1, 1, 0.5), put(at.x, at.y + h / 2, at.z, a, 0, i % 2 ? 0.14 : -0.14))
  }
  // vents in the belly: the fire shows through
  for (let i = 0; i < 12; i++) {
    const a = ((i + 0.5) / 12) * TAU
    const at = around(2.26, a, 3.14)
    kit.add('coal', tint(block(0.3, 0.42, 0.12, 0.05), 0xffffff), put(at.x, at.y, at.z, a, 0.5))
    kit.add('iron', bar([around(2.17, a, 2.92), around(2.42, a, 3.4)], 0.028, 1, 5))
  }

  // --- the coals ---
  kit.add('coal', tint(new THREE.CircleGeometry(2.32, seg).rotateX(-Math.PI / 2), 0xffffff), put(0, 4.5, 0))
  for (let i = 0; i < c.pick(30, 50, 80); i++) {
    const r = 2.2 * Math.sqrt(rnd())
    const at = around(r, rnd() * TAU, 4.5 + 0.34 * (1 - (r / 2.3) ** 2))
    const hot = rnd() < 0.45
    kit.add(hot ? 'coal' : 'glass', tint(rock(rnd, 0.13 + rnd() * 0.17, 1), hot ? new THREE.Color().setScalar(0.4 + rnd() * 0.6) : 0x55504c), put(at.x, at.y, at.z, rnd() * 6))
  }

  // --- six iron horns that hold it, their tips over the fire ---
  for (let i = 0; i < 6; i++) {
    const a = ((i + 0.5) / 6) * TAU
    const line = [[3.45, 0.75], [3.5, 1.5], [3.02, 2.45], [2.92, 3.4], [3.12, 4.5], [3.32, 5.5], [3.12, 6.6], [2.5, 7.55]].map(([r, y]) => around(r, a, y))
    kit.add('iron', bar(line, 0.23, c.pick(16, 22, 30), c.pick(6, 7, 8), 0.12))
    const clasp = around(2.9, a, 3.8)
    kit.add('iron', block(0.5, 0.34, 0.72, 0.05), put(clasp.x, clasp.y, clasp.z, a))
    const foot = around(3.45, a, 0.98)
    kit.add('bronze', lathe([[0.42, 0], [0.42, 0.16], [0.33, 0.26], [0.3, 0.5], [0.24, 0.56]], 12), put(foot.x, foot.y - 0.2, foot.z))
    const ring = around(3.16, a, 4.62)
    kit.add('bronze', new THREE.TorusGeometry(0.22, 0.045, 6, 16).rotateX(Math.PI / 2), put(ring.x, ring.y, ring.z))
  }

  // --- six posts, chains from each to the lip, a small fire on each ---
  const links: { m: THREE.Matrix4; sway: number; ph: number; a: number }[] = []
  const tongues: Tongue[] = []
  const pitch = c.quality === 'low' ? 0.32 : 0.26
  for (let i = 0; i < 6; i++) {
    const a = ((i + 0.5) / 6) * TAU
    // (the posts stand on the altar's lowest course, inside what stops a walker)
    const post = around(4.62, a, 0)
    kit.add('glass', tint(shaftOf(0.3, 2.5, i), 0xffffff), put(post.x, 0.3, post.z, a))
    kit.add('iron', block(0.66, 0.12, 0.66, 0.03), put(post.x, 2.82, post.z, a))
    kit.add('bronze', lathe([[0.1, 0], [0.13, 0.1], [0.3, 0.26], [0.4, 0.44], [0.42, 0.5], [0.36, 0.5], [0.3, 0.38], [0, 0.36]], 14), put(post.x, 2.86, post.z))
    kit.add('coal', tint(new THREE.CircleGeometry(0.33, 12).rotateX(-Math.PI / 2), 0xffffff), put(post.x, 3.27, post.z))
    tongues.push({ x: post.x, y: 3.2, z: post.z, w: 0.95, h: 1.35 }, { x: post.x, y: 3.2, z: post.z, w: 0.7, h: 1 })
    for (const s of [-1, 1]) {
      const from = around(4.45, a + s * 0.05, 2.66)
      const to = around(2.76, a + s * 0.34, 4.62)
      const hung = chainLinks(from, to, 0.5, pitch)
      hung.forEach((m, k) => links.push({ m, sway: 0.05 * Math.sin((Math.PI * k) / hung.length), ph: i * 1.7 + s, a }))
      kit.add('iron', new THREE.TorusGeometry(0.1, 0.03, 4, 10), put(to.x, to.y, to.z, a + s * 0.34))
    }
  }
  kit.build(root, mats, c.shadows, ['paving', 'coal'])

  const chains = new THREE.InstancedMesh(tint(chainLink(pitch, c.pick(8, 10, 12)), 0xffffff), mats.iron, links.length)
  chains.name = 'chains'
  chains.castShadow = c.shadows
  links.forEach((l, i) => chains.setMatrixAt(i, l.m))
  chains.computeBoundingSphere()
  chains.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
  root.add(chains)
  const at = chains.instanceMatrix
  c.onMove((t) => {
    links.forEach((l, i) => {
      // each chain swings across its own line, the middle furthest
      const s = l.sway * (Math.sin(t * 1.9 + l.ph) + 0.4 * Math.sin(t * 4.3 + l.ph * 2))
      at.setX(i, l.m.elements[12] + Math.cos(l.a) * s)
      at.setZ(i, l.m.elements[14] - Math.sin(l.a) * s)
    })
    at.needsUpdate = true
  })

  // --- the fire ---
  const many = c.pick(9, 13, 18)
  for (let i = 0; i < many; i++) {
    const r = i === 0 ? 0 : 1.55 * Math.sqrt(i / many)
    const spot = around(r, i * 2.4, 4.42)
    const k = 1 - r / 2.6
    tongues.push({ x: spot.x, y: spot.y, z: spot.z, w: 1.9 + 1.7 * k, h: 2.2 + 3.1 * k })
  }
  root.add(flames(p, rnd, tongues, 5.5, 11))
  root.add(shimmer(p, 1.9, 1.35, 5.2, 11.5))
  const embers: Mote[] = Array.from({ length: c.pick(70, 130, 220) }, () => ({
    x: 0, y: 4.7 + rnd() * 0.6, z: 0, vx: (0.9 + rnd() * 1.1), vy: 1.5 + rnd() * 1.6, vz: 0.6 + rnd() * 1.9, size: 0.03 + rnd() * rnd() * 0.055, life: 2.4 + rnd() * 2.6,
  }))
  root.add(motes(p, 'ember', rnd, embers, 5, 16))
  const smoke: Mote[] = Array.from({ length: c.pick(8, 14, 22) }, () => ({
    x: (rnd() - 0.5) * 1.2, y: 7.8 + rnd(), z: (rnd() - 0.5) * 1.2, vx: (rnd() - 0.5) * 0.2, vy: 1.1 + rnd() * 0.6, vz: (rnd() - 0.5) * 0.2, size: 1.3 + rnd() * 0.7, life: 4.5 + rnd() * 2.5,
  }))
  root.add(motes(p, 'smoke', rnd, smoke, 7, 18))

  c.lamp(0, 6.2, 0, 10.5, 0xff8636, 4.4)
  c.heat.push({ x: 0, y: 5.4, z: 0, r: 2, h: 4.5 })
  c.lights.push({ x: 0, y: 6, z: 0, color: 0xff7a2a, radius: 18 })
}

/** A six-sided post of glass, a little crooked. */
function shaftOf(r: number, h: number, seed: number): THREE.BufferGeometry {
  const g = new THREE.CylinderGeometry(r * 0.78, r, h, 6, 5).toNonIndexed()
  g.translate(0, h / 2, 0)
  const q = g.getAttribute('position')
  for (let i = 0; i < q.count; i++) {
    const [x, y, z] = [q.getX(i), q.getY(i), q.getZ(i)]
    const d = 1 + 0.14 * noise3(x * 4, y * 1.8, z * 4, seed + 40)
    q.setXYZ(i, x * d, y, z * d)
  }
  g.computeVertexNormals()
  const uv = g.getAttribute('uv')
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * r * TAU, uv.getY(i) * h)
  return g
}
