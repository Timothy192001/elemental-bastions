// Stone: The Sundered Meridian. A compass laid in the plaza's floor, three mossy terraces on it, and on those a granite
// needle broken in three whose pieces hang one over the other, ringed by drifting runestones.
import * as THREE from 'three'
import type { BuildContext } from './build.ts'
import { motes, type Mote } from './effects.ts'
import { Kit, around, block, glyph, noise3, paving, put, rock, sector, shaft, tint } from './kit.ts'
import { glow, metal, stone } from './materials.ts'

const TAU = Math.PI * 2
const MOSS = 0x3f5a1c

/** A flat stone cut to `points` (x, z; counter-clockwise from above), from y = 0 to `h`. */
function slab(points: readonly (readonly [number, number])[], h: number): THREE.BufferGeometry {
  const s = new THREE.Shape(points.map(([x, z]) => new THREE.Vector2(x, -z)))
  const g = new THREE.ExtrudeGeometry(s, { depth: h - 0.012, bevelEnabled: true, bevelThickness: 0.012, bevelSize: 0.014, bevelOffset: -0.014, bevelSegments: 1 })
  return g.rotateX(-Math.PI / 2)
}

export function buildStoneMonolithPlaza(c: BuildContext): void {
  const { root, palette: p, rnd } = c
  const granite = (moss: number, rough = 0.88): THREE.MeshStandardMaterial => stone(p, { color: 0xffffff, sat: 0.2, rough, top: MOSS, topK: moss, grime: 0.85, bump: 1.6 })
  const mats = {
    floor: granite(0.42, 0.8),
    terrace: granite(0.95),
    needle: granite(0.34, 0.82),
    bronze: metal(p, { color: 0x9c6d38, rough: 0.36, tarnish: 0x3f7a66, tarnishK: 0.75 }),
    rune: glow(p, 0x3fe62c, 1.35, 0.8),
    turf: stone(p, { color: 0xffffff, sat: 0.5, rough: 1, grime: 0.3 }),
  }
  const kit = new Kit<keyof typeof mats>()

  // --- the floor: an outer course, a ring of runes, and the compass between it and the terraces ---
  paving(kit, 'floor', rnd, 6.02, 6.6, 1, 0.95, 0x8c8c84)
  paving(kit, 'floor', rnd, 4.0, 5.36, 2, 0.9, 0xa6aaa8, 0.045)
  const ringN = 32
  for (let i = 0; i < ringN; i++) {
    const [a0, a1] = [(i / ringN) * TAU, ((i + 1) / ringN) * TAU]
    kit.add('floor', tint(sector(5.4, 5.98, a0 + 0.004, a1 - 0.004, 0.06, 0.02), i % 2 ? 0x3d4240 : 0x494d49, 0.3, 0, 0.05))
    const a = (a0 + a1) / 2
    if (i % 4 === 0) continue
    const at = around(5.69, a, 0.058)
    kit.add('rune', tint(glyph(rnd, 0.34, 0.008), 0xffffff), new THREE.Matrix4().makeRotationY(a).setPosition(at.x, at.y, at.z).multiply(new THREE.Matrix4().makeRotationX(-Math.PI / 2)))
  }
  // the rose: eight points, each half light and half dark, the four quarters longer
  for (const long of [false, true]) for (let i = 0; i < 4; i++) {
    const a = (i / 4) * TAU + (long ? 0 : TAU / 8)
    const [tip, wide, r] = long ? [6.5, 1.12, 4.0] : [5.36, 0.95, 4.0]
    for (const side of [-1, 1]) {
      const pts: [number, number][] = [[0, tip], [side * wide, r + 0.2], [side * wide * 0.8, r - 0.3], [0, r - 0.3]]
      const g = slab(side > 0 ? pts.reverse() : pts, long ? 0.105 : 0.085)
      kit.add('floor', tint(g, side > 0 ? 0xe6e2d4 : 0x4d5a57), put(0, 0, 0, a))
    }
    if (!long) continue
    const at = around(6.0, a, 0.09)
    kit.add('bronze', new THREE.CylinderGeometry(0.17, 0.19, 0.06, 20), put(at.x, at.y + 0.02, at.z, a))
    kit.add('rune', tint(new THREE.CylinderGeometry(0.07, 0.07, 0.07, 12), 0xffffff), put(at.x, at.y + 0.025, at.z, a))
  }

  // --- three eight-sided terraces of worn blocks, thick with moss ---
  const terraces = [[4.22, 0.52, 0], [3.42, 0.5, 0.5], [2.62, 0.5, 0.98]] as const
  const edge = (r: number, side: number, s: number): THREE.Vector3 => {
    // a spot on an eight-sided line: `s` -1..1 along side `side`
    const a = (side / 8) * TAU
    const half = r * Math.tan(Math.PI / 8)
    return new THREE.Vector3(Math.sin(a) * r + Math.cos(a) * half * s, 0, Math.cos(a) * r - Math.sin(a) * half * s)
  }
  const tufts: { x: number; y: number; z: number; s: number }[] = []
  terraces.forEach(([r, h, y], k) => {
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * TAU
      const len = 2 * r * Math.tan(Math.PI / 8)
      const n = 3 - (k === 2 ? 1 : 0)
      for (let j = 0; j < n; j++) {
        const w = len / n
        const m = edge(r - 0.5, i, 0)
        const off = (j + 0.5) * w - len / 2
        const g = block(w - 0.02, h + rnd() * 0.05, 1.06, 0.045 + rnd() * 0.03)
        const q = g.getAttribute('position')
        for (let v = 0; v < q.count; v++) {
          const d = noise3(q.getX(v) * 3 + i * 7, q.getY(v) * 3 + j * 5, q.getZ(v) * 3 + k * 9, 5) * 0.022
          q.setXYZ(v, q.getX(v) + d, q.getY(v) + d, q.getZ(v) + d)
        }
        g.computeVertexNormals()
        const tone = 0.72 + rnd() * 0.4
        kit.add('terrace', tint(g, new THREE.Color(0xadb0ac).multiplyScalar(tone), 0.45, -h / 2, h * 0.7), put(m.x + Math.cos(a) * off, y + h / 2, m.z - Math.sin(a) * off, a + (rnd() - 0.5) * 0.014))
      }
      for (let j = 0; j < c.pick(3, 5, 7); j++) {
        // on the step, by the foot of the next one, or in the joint where the step stands
        const above = rnd() < 0.55
        const t = edge(above ? r - 0.72 : r + 0.02, i, rnd() * 1.9 - 0.95)
        tufts.push({ x: t.x, y: above ? y + h : y, z: t.z, s: 0.1 + rnd() * 0.16 })
      }
    }
  })
  // the top terrace's floor, under the needle
  kit.add('terrace', tint(new THREE.CylinderGeometry(2.0, 2.0, 0.5, 8).rotateY(Math.PI / 8), 0x6f6d64), put(0, 1.2, 0))

  // --- four small stones on the terraces' corners, one to each quarter, a rune on each ---
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * TAU + TAU / 8
    const at = around(3.0, a, 0.96)
    const h = 1.5 + rnd() * 0.35
    kit.add('needle', tint(shaft([[-0.1, 0.34, 0.24], [h * 0.4, 0.31, 0.22], [h * 0.8, 0.27, 0.18], [h, 0.2, 0.13]], 20 + i, 0.03, [0, 0.12]), 0x9fa3a0, 0.4, 0, 0.8), put(at.x, at.y, at.z, a))
    kit.add('rune', tint(glyph(rnd, 0.5, 0.02), 0xffffff), put(at.x + Math.sin(a) * 0.215, at.y + h * 0.55, at.z + Math.cos(a) * 0.215, a, -0.05))
  }

  // --- the needle's foot, which still stands ---
  const NEEDLE = 0xb9bcba
  kit.add('needle', tint(shaft([[0, 1.34, 1.34], [0.5, 1.3, 1.3], [0.56, 1.14, 1.14], [1.4, 1.08, 1.08], [2.3, 1.0, 1.0], [2.9, 0.95, 0.95]], 3, 0.045, [0, 0.55]), NEEDLE, 0.4, 0, 1.4), put(0, 1.45, 0))
  const sign = (into: Kit<'needle' | 'rune' | 'bronze'> | typeof kit, y: number, out: number, size: number, lean: number, seed: number): void => {
    // cut into all four faces: a frame of raised stone with the sign shining in it
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * TAU
      const at = around(out, a, y)
      const face = put(at.x, at.y, at.z, a, -lean)
      const w = size * 0.92
      const add = (g: THREE.BufferGeometry, x: number, yy: number): void => (into as Kit<'needle'>).add('needle', tint(g, 0xcfcabb), face.clone().multiply(put(x, yy, 0)))
      add(block(w, 0.09, 0.09, 0.02), 0, size * 0.72)
      add(block(w, 0.09, 0.09, 0.02), 0, -size * 0.72)
      add(block(0.09, size * 1.44, 0.09, 0.02), w / 2, 0)
      add(block(0.09, size * 1.44, 0.09, 0.02), -w / 2, 0)
      ;(into as Kit<'rune'>).add('rune', tint(glyph(seeded(seed + i), size, 0.05), 0xffffff), face)
    }
  }
  sign(kit, 1.45 + 1.55, 1.075, 1.05, 0.08, 11)
  // bronze round its foot
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * TAU
    const at = around(1.36, a, 1.85)
    kit.add('bronze', block(2.2, 0.16, 0.08, 0.03), put(at.x, at.y, at.z, a))
  }

  // grass and low growth in the joints
  const blades = c.pick(5, 7, 9)
  for (const t of tufts) for (let i = 0; i < blades; i++) {
    const a = rnd() * TAU
    const h = t.s * (0.7 + rnd() * 0.9)
    const g = new THREE.BufferGeometry()
    const [w, bend] = [0.014 + rnd() * 0.012, 0.35 + rnd() * 0.6]
    g.setAttribute('position', new THREE.Float32BufferAttribute([-w, 0, 0, w, 0, 0, w * 0.6, h * 0.6, h * bend * 0.4, -w * 0.6, h * 0.6, h * bend * 0.4, 0, h, h * bend], 3))
    g.setAttribute('normal', new THREE.Float32BufferAttribute(Array.from({ length: 5 }, () => [0, 0.85, -0.5]).flat(), 3))
    g.setAttribute('uv', new THREE.Float32BufferAttribute(new Array(10).fill(0), 2))
    g.setIndex([0, 1, 2, 0, 2, 3, 3, 2, 4])
    kit.add('turf', tint(g, new THREE.Color(0x6b7f2c).multiplyScalar(0.6 + rnd() * 0.7), 0.5, 0, h), put(t.x + (rnd() - 0.5) * 0.12, t.y, t.z + (rnd() - 0.5) * 0.12, a))
  }
  mats.turf.side = THREE.DoubleSide
  kit.build(root, mats, c.shadows, ['floor', 'rune', 'turf'])

  // --- the two broken pieces that hang over it, light in the breaks ---
  const hang = (name: string, y: number, make: (k: Kit<'needle' | 'rune' | 'bronze'>) => void): THREE.Group => {
    const g = new THREE.Group()
    g.name = name
    g.position.y = y
    const k = new Kit<'needle' | 'rune' | 'bronze'>()
    make(k)
    k.build(g, mats, c.shadows, ['rune'])
    root.add(g)
    return g
  }
  const heart = (k: Kit<'needle' | 'rune' | 'bronze'>, y: number, r: number): void => {
    // splinters of light between two pieces
    for (let i = 0; i < 9; i++) {
      const at = around(r * rnd(), rnd() * TAU, y + (rnd() - 0.5) * 0.35)
      k.add('rune', tint(rock(rnd, 0.07 + rnd() * 0.13, 1), new THREE.Color().setScalar(0.5 + rnd() * 0.7)), put(at.x, at.y, at.z, rnd() * 6))
    }
  }
  const middle = hang('needle-middle', 5.05, (k) => {
    k.add('needle', tint(shaft([[0, 0.93, 0.93], [0.7, 0.9, 0.9], [1.6, 0.85, 0.85], [2.5, 0.79, 0.79], [2.9, 0.76, 0.76]], 7, 0.045, [0.6, 0.5]), NEEDLE))
    sign(k, 1.5, 0.89, 0.95, 0.06, 23)
    heart(k, -0.3, 0.6)
  })
  const crown = hang('needle-crown', 8.75, (k) => {
    k.add('needle', tint(shaft([[0, 0.72, 0.72], [0.8, 0.67, 0.67], [1.7, 0.6, 0.6], [2.5, 0.52, 0.52], [3.15, 0.3, 0.3], [3.6, 0.05, 0.05]], 13, 0.04, [0.55, 0]), NEEDLE))
    sign(k, 1.15, 0.67, 0.72, 0.08, 37)
    heart(k, -0.3, 0.42)
  })

  // --- the runestones that drift round it, and the splinters that follow them ---
  const count = c.pick(7, 9, 11)
  const shape = rock(seeded(77), 0.52, c.pick(2, 3, 4), 0.34).scale(0.82, 1.25, 0.72)
  shape.computeBoundingBox()
  const face = (shape.boundingBox as THREE.Box3).max.z
  const stones = new THREE.InstancedMesh(tint(shape, 0x9a9d99), mats.needle, count)
  const signs = new THREE.InstancedMesh(tint(glyph(seeded(5), 0.62, 0.02).translate(0, 0, face), 0xffffff), mats.rune, count)
  stones.name = 'runestones'
  signs.name = 'runestone-signs'
  // both read the same places
  signs.instanceMatrix = stones.instanceMatrix
  const chips = new THREE.InstancedMesh(tint(rock(seeded(78), 0.13, 1), 0x8b8676), mats.needle, c.pick(14, 24, 36))
  chips.name = 'splinters'
  for (const m of [stones, chips]) {
    m.castShadow = c.shadows
    m.receiveShadow = c.shadows
  }
  for (const m of [stones, signs, chips]) {
    m.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
    m.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 6, 0), 5.5)
    root.add(m)
  }
  const drift = (n: number, spread: number): { a: number; r: number; y: number; s: number; w: number; k: number }[] =>
    Array.from({ length: n }, (_, i) => ({ a: (i / n) * TAU + rnd() * 0.35, r: 2.35 + rnd() * spread, y: 4.4 + ((i * 0.618) % 1) * 5.4, s: 0.7 + rnd() * 0.65, w: rnd() * 6, k: 0.75 + rnd() * 0.5 }))
  const [big, small] = [drift(count, 0.75), drift(chips.count, 1.1)]
  const [at, turn, size, euler, m4] = [new THREE.Vector3(), new THREE.Quaternion(), new THREE.Vector3(), new THREE.Euler(), new THREE.Matrix4()]
  c.onMove((t) => {
    middle.position.y = 5.05 + 0.09 * Math.sin(t * 0.7)
    middle.rotation.y = 0.05 * Math.sin(t * 0.31)
    crown.position.y = 8.75 + 0.15 * Math.sin(t * 0.7 - 0.9)
    crown.rotation.y = 0.12 * Math.sin(t * 0.23 + 1)
    big.forEach((d, i) => {
      const a = d.a + t * 0.11
      at.set(Math.sin(a) * d.r, d.y + 0.22 * Math.sin(t * 0.8 * d.k + d.w), Math.cos(a) * d.r)
      // its sign keeps looking out over the plaza
      turn.setFromEuler(euler.set(0.13 * Math.sin(t * 0.5 * d.k + d.w), a + 0.25 * Math.sin(t * 0.37 + d.w), 0.16 * Math.sin(t * 0.43 + d.w * 2), 'YXZ'))
      stones.setMatrixAt(i, m4.compose(at, turn, size.setScalar(d.s)))
    })
    small.forEach((d, i) => {
      const a = d.a - t * 0.17 * d.k
      at.set(Math.sin(a) * (d.r - 0.3), d.y + 0.3 * Math.sin(t * d.k + d.w), Math.cos(a) * (d.r - 0.3))
      turn.setFromEuler(euler.set(t * 0.4 * d.k + d.w, a, t * 0.3, 'YXZ'))
      chips.setMatrixAt(i, m4.compose(at, turn, size.setScalar(d.s)))
    })
    stones.instanceMatrix.needsUpdate = true
    chips.instanceMatrix.needsUpdate = true
  })

  const grit: Mote[] = Array.from({ length: c.pick(40, 80, 130) }, () => {
    const at2 = around(1.2 + rnd() * 2.6, rnd() * TAU, 2 + rnd() * 6)
    return { x: at2.x, y: at2.y, z: at2.z, vx: (rnd() - 0.5) * 0.2, vy: 0.35 + rnd() * 0.5, vz: (rnd() - 0.5) * 0.2, size: 0.018 + rnd() * 0.026, life: 3 + rnd() * 3 }
  })
  root.add(motes(p, 'grit', rnd, grit, 4.5, 11))
  c.lamp(0, 4.9, 0, 6, 0x6dff58, 0.9)
  c.lights.push({ x: 0, y: 4.9, z: 0, color: 0x7dff66, radius: 8 }, { x: 0, y: 8.5, z: 0, color: 0x7dff66, radius: 8 })
}

/** A small number source of its own, so a sign does not depend on how much was built before it. */
function seeded(seed: number): () => number {
  let a = seed * 7919
  return () => {
    a = (Math.imul(a, 1103515245) + 12345) & 0x7fffffff
    return (a >>> 8) / 0x7fffff
  }
}
