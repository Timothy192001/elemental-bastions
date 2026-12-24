// What stands in the middle of a plaza. Stone: a cairn of hewn blocks with a carved monolith risen through it. Flame: a
// great brazier on basalt columns. Gale: an obelisk that hangs in the air inside turning rings. Tide: a fountain in
// three tiers. All four keep inside `CENTERPIECE.reach`, so one can take another's place.
import * as THREE from 'three'
import type { PolyCollider } from '../../walker/collide.ts'
import { landmark, openKit, type Kit, type Landmark, type ThemeInput } from './kit.ts'
import { turns } from './motion.ts'
import { Parts, emblemGeometry, hewn, inscription, loft, plan, pose, rod, tube, turned, type Finish } from './shapes.ts'
import type { V3 } from './sculpt.ts'
import { fallSheet } from './statues.ts'
import { themeRng, type Placement } from './theme.ts'

export const CENTERPIECE = {
  names: { stone: 'The Risen Cairn', flame: 'The Hearth Brazier', gale: 'The Hanging Needle', tide: 'The Three Bowls' },
  /** from its middle to a side (m) */
  reach: 2.9,
} as const

export interface CenterpieceOptions {
  placement?: Placement
}

export interface PlazaCenterpiece extends Landmark {
  readonly colliders: readonly PolyCollider[]
}

interface Work {
  kit: Kit
  group: THREE.Group
  parts: Parts
  stone: Finish
  dark: Finish
  metal: Finish
  iron: Finish
  glow: Finish
}

const mesh = (w: Work, g: THREE.BufferGeometry, m: THREE.Material = w.kit.solid): THREE.Mesh => {
  const out = new THREE.Mesh(w.kit.own(g), m)
  if (m === w.kit.solid) {
    out.castShadow = true
    out.receiveShadow = true
  }
  w.group.add(out)
  return out
}

/** Steps up to the middle, with a lip on each. */
function steps(w: Work, sides: number, rows: readonly (readonly [number, number, number])[]): void {
  rows.forEach(([r, low, high], i) => {
    w.parts.add(loft(plan(sides, 0.05), [[r, low], [r, high - 0.07], [r + 0.025, high - 0.055], [r + 0.025, high - 0.02], [r, high]]), i % 2 ? w.stone : w.dark)
  })
}

/** Carved emblems and glyph runs on the sides of a tapering shaft; `half` gives its half-width at a height. */
function carve(w: Work, parts: Parts, sides: number, half: (y: number) => number, emblem: { y: number; size: number }, run: { from: number; count: number; size: number }, glow: Finish): void {
  const { faction } = w.kit.theme
  const rng = themeRng(w.kit.theme, 'carving')
  for (let i = 0; i < sides; i++) {
    const turn = new THREE.Matrix4().makeRotationY((i / sides) * Math.PI * 2)
    const lean = (y: number): number => Math.atan2(half(y - 0.3) - half(y + 0.3), 0.6)
    const on = (y: number): THREE.Matrix4 => turn.clone().multiply(pose({ y, z: half(y) - 0.012, rx: -lean(y) }))
    parts.add(emblemGeometry(faction, emblem.size, 0.045, w.kit.theme.detail !== 'low'), i % 2 ? w.metal : glow, on(emblem.y))
    const mid = run.from - ((run.count - 1) / 2) * run.size * 1.3
    parts.add(inscription(faction, rng, run.count, run.size, 0.03, true), glow, on(mid))
  }
}

function motes(w: Work, count: number, make: (i: number, rng: () => number) => { from: [number, number, number, number]; go: [number, number, number, number]; look: [number, number, number] }, size: number, y: number): void {
  const n = Math.max(6, Math.round(count * w.kit.level.motes))
  const rng = themeRng(w.kit.theme, 'motes')
  const quad = new THREE.PlaneGeometry(1, 1)
  const g = new THREE.InstancedBufferGeometry()
  g.index = quad.index
  g.setAttribute('position', quad.attributes.position)
  g.setAttribute('uv', quad.attributes.uv)
  const all = Array.from({ length: n }, (_, i) => make(i, rng))
  g.setAttribute('aFrom', new THREE.InstancedBufferAttribute(Float32Array.from(all.flatMap((m) => m.from)), 4))
  g.setAttribute('aGo', new THREE.InstancedBufferAttribute(Float32Array.from(all.flatMap((m) => m.go)), 4))
  g.setAttribute('aLook', new THREE.InstancedBufferAttribute(Float32Array.from(all.flatMap((m) => m.look)), 3))
  g.instanceCount = n
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, y, 0), size)
  mesh(w, g, w.kit.motes).name = 'motes'
}

type Move = (time: number) => void

function cairn(w: Work): Move {
  const { kit, parts } = w
  const rng = themeRng(kit.theme, 'cairn')
  const cell = kit.level.body * 2.6
  steps(w, 6, [[2.9, 0, 0.2], [2.5, 0.2, 0.4]])
  // Six leaning stones on the outer step, each a little its own.
  for (let i = 0; i < 6; i++) {
    const a = ((i + 0.5) / 6) * Math.PI * 2
    const h = 0.5 + rng() * 0.3
    const at = pose({ x: Math.sin(a) * 2.12, y: 0.36 + h * 0.86, z: Math.cos(a) * 2.12, ry: a + (rng() - 0.5) * 0.3, rx: -0.1 - rng() * 0.08, rz: (rng() - 0.5) * 0.12 })
    parts.add(hewn(rng, 0.3, h, 0.17, cell * 0.85), w.stone, at)
    parts.add(inscription('stone', rng, 2, 0.21, 0.022, true), w.glow, at.clone().multiply(new THREE.Matrix4().makeTranslation(0, 0.02, 0.155)))
  }
  // The cairn: three courses of blocks, each turned on the one below.
  const courses: [number, number, number, number, number][] = [[5, 0.98, 0.52, 0.33, 0.68], [5, 0.72, 0.44, 0.27, 1.24], [4, 0.52, 0.36, 0.2, 1.68]]
  courses.forEach(([n, r, hx, hy, y], k) => {
    for (let i = 0; i < n; i++) {
      const a = ((i + k * 0.5) / n) * Math.PI * 2 + rng() * 0.12
      parts.add(hewn(rng, hx * (0.92 + rng() * 0.16), hy, hx * 0.82, cell), i % 2 ? w.dark : w.stone, pose({ x: Math.sin(a) * r, y: y + (rng() - 0.5) * 0.04, z: Math.cos(a) * r, ry: a + (rng() - 0.5) * 0.25, rz: (rng() - 0.5) * 0.08 }))
    }
  })
  // The monolith, a gold band round its shoulders.
  const profile: [number, number][] = [[0.52, 0.4], [0.47, 2.2], [0.38, 4.7], [0.41, 4.74], [0.41, 4.92], [0.37, 4.96], [0.3, 5.45], [0.12, 5.68], [0, 5.72]]
  const half = (y: number): number => (y < 2.2 ? 0.52 - ((y - 0.4) / 1.8) * 0.05 : 0.47 - ((y - 2.2) / 2.5) * 0.09)
  parts.add(loft(plan(4, 0.16), profile.map(([r, y]) => [Math.max(r, 0.001), y])), w.stone)
  parts.add(loft(plan(4, 0.16), [[0.4, 4.77], [0.435, 4.79], [0.435, 4.87], [0.4, 4.89]]), w.metal)
  carve(w, parts, 4, half, { y: 4.22, size: 0.3 }, { from: 3.6, count: 5, size: 0.27 }, w.glow)
  // Chips that hang over the crown, turning slowly.
  const chips = new Parts()
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * Math.PI * 2
    const s = 0.07 + rng() * 0.08
    chips.add(hewn(rng, s, s * 0.7, s * 0.85, 0.055), i % 3 ? w.stone : w.dark, pose({ x: Math.sin(a) * (0.75 + rng() * 0.25), y: (rng() - 0.5) * 0.7, z: Math.cos(a) * (0.75 + rng() * 0.25), rx: rng() * 3, rz: rng() * 3 }))
  }
  const ring = mesh(w, chips.build())
  ring.name = 'chips'
  return (t) => {
    ring.position.y = 5.1 + Math.sin(turns(11) * t) * 0.09
    ring.rotation.y = turns(3) * t
  }
}

function brazier(w: Work): Move {
  const { kit, parts } = w
  const rng = themeRng(kit.theme, 'brazier')
  const seg = kit.level.round
  steps(w, 6, [[2.9, 0, 0.2], [2.45, 0.2, 0.42]])
  // Basalt columns in two rings, the inner ones taller; every one is broken off at its own height.
  const hex = plan(6, 0.06)
  for (const [n, r, size, low, high] of [[18, 1.72, 0.27, 0.62, 1.15], [12, 1.2, 0.29, 1.15, 1.5], [6, 0.62, 0.32, 1.5, 1.62]] as const) {
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + (rng() - 0.5) * 0.05
      const h = low + rng() * (high - low)
      parts.add(loft(hex, [[size, 0.38], [size, h - 0.03], [size - 0.03, h]]), rng() < 0.4 ? w.dark : w.stone, pose({ x: Math.sin(a) * r, z: Math.cos(a) * r, ry: rng() * 0.3, rz: (rng() - 0.5) * 0.03 }))
      if (i % 3 === 0 && r > 1.5) parts.add(rod([Math.sin(a + 0.087) * (r + 0.12), 0.44, Math.cos(a + 0.087) * (r + 0.12)], [Math.sin(a + 0.087) * (r + 0.1), low, Math.cos(a + 0.087) * (r + 0.1)], 0.022, 0.01, 4), w.glow)
    }
  }
  // The bowl: stone, iron-bound, on six claws.
  parts.add(turned([[0.5, 1.5], [0.62, 1.55], [0.5, 1.68], [0.7, 1.78], [1.18, 2.02], [1.5, 2.34], [1.6, 2.62], [1.68, 2.66], [1.68, 2.78], [1.6, 2.82], [1.44, 2.82], [1.36, 2.6], [1.0, 2.42], [0.001, 2.36]], seg), w.stone)
  for (const [r, y] of [[1.27, 2.08], [1.625, 2.55]] as const) parts.add(turned([[r - 0.03, y - 0.05], [r + 0.035, y - 0.04], [r + 0.06, y + 0.04], [r + 0.02, y + 0.06]], seg), w.iron)
  for (let i = 0; i < 6; i++) {
    const a = ((i + 0.5) / 6) * Math.PI * 2
    const s = Math.sin(a)
    const c = Math.cos(a)
    const p = (r: number, y: number): V3 => [s * r, y, c * r]
    parts.add(tube([p(1.55, 1.05), p(1.42, 1.5), p(1.34, 1.95), p(1.66, 2.4), p(1.8, 2.8), p(1.72, 3.16), p(1.52, 3.3)], 0.062, 18, 6), w.iron)
    parts.add(turned([[0.001, 0], [0.09, 0.03], [0.1, 0.1], [0.05, 0.16], [0.001, 0.18]], 8), w.metal, { x: s * 1.8, y: 2.72, z: c * 1.8 })
    parts.add(emblemGeometry('flame', 0.26, 0.04, w.kit.theme.detail !== 'low'), w.metal, new THREE.Matrix4().makeRotationY((i / 6) * Math.PI * 2).multiply(pose({ y: 2.31, z: 1.5, rx: 0.72 })))
    parts.add(inscription('flame', rng, 6, 0.2, 0.02), w.glow, new THREE.Matrix4().makeRotationY((i / 6) * Math.PI * 2).multiply(pose({ y: 0.3, z: 2.44 })))
  }
  // Coals, heaped.
  const coal = kit.theme.palette
  for (let i = 0; i < 46; i++) {
    const r = 1.22 * Math.sqrt((i + 0.5) / 46)
    const a = i * 2.39996
    const hot = 0.25 + rng() * 1.5 * (1 - r / 1.7)
    const f: Finish = i % 4 === 0 ? { color: coal.growth, rough: 0.95, grain: 0.5 } : { color: 0x5a1c0a, rough: 0.9, glow: hot, grain: 0.4 }
    parts.add(new THREE.IcosahedronGeometry(0.15 + rng() * 0.09, 0), f, pose({ x: Math.sin(a) * r, y: 2.72 - r * r * 0.12 + rng() * 0.05, z: Math.cos(a) * r, rx: rng() * 3, ry: rng() * 3 }))
  }
  const tongues = 13
  const card = kit.own(new THREE.PlaneGeometry(1, 1, 1, 8))
  const seeds: number[] = []
  const fire = new THREE.InstancedMesh(card, kit.fire, tongues)
  for (let i = 0; i < tongues; i++) {
    const r = i === 0 ? 0 : 0.36 + 0.62 * ((i % 4) / 3)
    const a = i * 2.39996
    fire.setMatrixAt(i, new THREE.Matrix4().makeTranslation(Math.sin(a) * r, 2.52, Math.cos(a) * r))
    seeds.push(rng(), i === 0 ? 1.9 : 1.5 - r * 0.5, i === 0 ? 3.0 : 2.5 - r * 1.25, (rng() - 0.5) * 0.3)
  }
  card.setAttribute('aSeed', new THREE.InstancedBufferAttribute(Float32Array.from(seeds), 4))
  fire.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 3.8, 0), 2.6)
  fire.name = 'fire'
  w.group.add(fire)
  motes(w, 70, (_, r) => {
    const a = r() * Math.PI * 2
    const q = Math.sqrt(r()) * 1.1
    return { from: [Math.sin(a) * q, 2.8, Math.cos(a) * q, 0.035 + r() * 0.045], go: [0.5 + r() * 0.7, 2.6 + r() * 2.4, 0.3 + r() * 0.4, 28 + Math.floor(r() * 32)], look: [r(), 0.25 + r() * 0.4, 0] }
  }, 5.5, 4.5)
  return () => {}
}

/** Part of a ring: a grooved band from one angle to another, lying flat. */
function arc(from: number, to: number, r: number, wide: number, thick: number, seg: number): THREE.BufferGeometry {
  const section: [number, number][] = [[-wide, -thick * 0.6], [-wide * 0.7, -thick], [wide * 0.7, -thick], [wide, -thick * 0.6], [wide, thick * 0.6], [wide * 0.7, thick], [wide * 0.35, thick], [wide * 0.25, thick * 0.55], [-wide * 0.25, thick * 0.55], [-wide * 0.35, thick], [-wide * 0.7, thick], [-wide, thick * 0.6]]
  const pos: number[] = []
  const index: number[] = []
  const n = section.length
  for (let i = 0; i <= seg; i++) {
    const a = from + ((to - from) * i) / seg
    for (const [dr, y] of section) pos.push(Math.sin(a) * (r + dr), y, Math.cos(a) * (r + dr))
  }
  for (let i = 0; i < seg; i++) for (let k = 0; k < n; k++) {
    const a = i * n + k
    const b = i * n + ((k + 1) % n)
    index.push(a, a + n, b + n, a, b + n, b)
  }
  for (let k = 1; k < n - 1; k++) index.push(0, k, k + 1, seg * n, seg * n + k + 1, seg * n + k)
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setIndex(index)
  const flat = g.toNonIndexed()
  g.dispose()
  flat.computeVertexNormals()
  return flat
}

function needle(w: Work): Move {
  const { kit, parts } = w
  const rng = themeRng(kit.theme, 'needle')
  const seg = kit.level.round
  steps(w, 8, [[2.9, 0, 0.18], [2.45, 0.18, 0.36], [2.0, 0.36, 0.54]])
  parts.add(turned([[1.25, 0.52], [1.32, 0.56], [1.32, 0.66], [1.2, 0.72], [1.05, 0.72], [0.9, 0.62], [0.5, 0.58], [0.001, 0.57]], seg), w.stone)
  parts.add(turned([[0.98, 0.7], [1.03, 0.735], [1.09, 0.7]], seg), w.metal)
  // Four vanes that hold nothing: the needle hangs between them.
  const vane: [number, number][] = [[1.18, 0.5], [1.86, 0.5], [1.78, 1.0], [1.52, 1.5], [1.38, 2.05], [1.42, 2.55], [1.2, 2.1], [1.12, 1.55], [1.18, 1.0]]
  for (let i = 0; i < 4; i++) {
    const turn = new THREE.Matrix4().makeRotationY(((i + 0.5) / 4) * Math.PI * 2)
    const shape = new THREE.Shape()
    shape.moveTo(...vane[0])
    shape.lineTo(...vane[1])
    shape.splineThru(vane.slice(2, 6).map((p) => new THREE.Vector2(...p)))
    shape.splineThru([...vane.slice(6), vane[0]].map((p) => new THREE.Vector2(...p)))
    const g = new THREE.ExtrudeGeometry(shape, { depth: 0.14, bevelEnabled: true, bevelSize: 0.035, bevelThickness: 0.035, bevelSegments: 2, curveSegments: 5 })
    parts.add(g.translate(0, 0, -0.07), w.stone, turn.clone().multiply(new THREE.Matrix4().makeRotationY(-Math.PI / 2)))
    parts.add(turned([[0.001, 0], [0.055, 0.03], [0.04, 0.09], [0.001, 0.26]], 8), w.metal, turn.clone().multiply(pose({ y: 2.52, z: 1.41 })))
    parts.add(inscription('gale', rng, 3, 0.2, 0.022, true), w.glow, turn.clone().multiply(pose({ y: 1.0, z: 1.79, rx: -0.3 })))
  }

  const body = new Parts()
  const tall = (y: number): number => (y < 0 ? 0.42 + y * 0.42 : 0.42 - y * 0.062)
  body.add(loft(plan(4, 0.14), [[0.02, -0.98], [0.4, -0.06], [0.43, 0], [0.43, 0.08], [0.4, 0.12], [tall(2.7), 2.7], [0.29, 2.73], [0.29, 2.83], [0.25, 2.87], [0.02, 3.4]], true), w.stone)
  for (const [r, y] of [[0.445, 0.04], [0.3, 2.78]]) body.add(loft(plan(4, 0.14), [[r - 0.03, y - 0.035], [r, y - 0.02], [r, y + 0.02], [r - 0.03, y + 0.035]]), w.metal)
  carve(w, body, 4, tall, { y: 2.3, size: 0.23 }, { from: 1.78, count: 6, size: 0.22 }, w.glow)
  const needleMesh = mesh(w, body.build())
  needleMesh.name = 'needle'

  const rings = [[2.28, 0.26, 7, 0.34], [1.86, -0.34, -11, 0.2], [1.46, 0.42, 17, 0.72]].map(([r, tilt, speed, lift], k) => {
    const p = new Parts()
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2
      p.add(arc(a + 0.12, a + Math.PI * 0.667 - 0.12, r, 0.1, 0.045, Math.round(seg / 2)), k === 1 ? w.stone : w.metal)
      for (const e of [a + 0.12, a + Math.PI * 0.667 - 0.12]) p.add(turned([[0.001, -0.1], [0.075, -0.06], [0.075, 0.06], [0.001, 0.1]], 8), k === 1 ? w.metal : w.iron, { x: Math.sin(e) * r, z: Math.cos(e) * r })
      p.add(emblemGeometry('gale', 0.13, 0.03, false), w.glow, new THREE.Matrix4().makeRotationY(a + Math.PI / 3).multiply(pose({ z: r + 0.09 })))
    }
    const m = mesh(w, p.build())
    m.name = `ring-${k + 1}`
    return { m, tilt, speed, lift }
  })

  // Ribbons of wind wound about it all.
  const pos: number[] = []
  const uv: number[] = []
  const index: number[] = []
  for (let k = 0; k < 6; k++) {
    const base = pos.length / 3
    const start = (k / 6) * Math.PI * 2
    const r0 = 0.95 + rng() * 1.1
    const n = 40
    for (let i = 0; i <= n; i++) {
      const t = i / n
      const a = start + t * Math.PI * (1.7 + (k % 2) * 0.5)
      const r = r0 + Math.sin(t * Math.PI) * 0.5
      const y = 0.9 + k * 0.42 + t * 1.5
      for (const s of [0, 1]) {
        pos.push(Math.sin(a) * r, y + (s - 0.5) * 0.17, Math.cos(a) * r)
        uv.push(t, s)
      }
      if (i < n) index.push(base + i * 2, base + i * 2 + 1, base + i * 2 + 3, base + i * 2, base + i * 2 + 3, base + i * 2 + 2)
    }
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
  g.setIndex(index)
  mesh(w, g, kit.wind).name = 'wind'
  motes(w, 40, (_, r) => {
    const a = r() * Math.PI * 2
    return { from: [Math.sin(a) * 1.2, 0.7 + r() * 1.6, Math.cos(a) * 1.2, 0.03 + r() * 0.04], go: [0, 2.2 + r() * 1.8, 0, 14 + Math.floor(r() * 16)], look: [r(), 1.1 + r() * 0.8, 0] }
  }, 4.5, 3)

  return (t) => {
    needleMesh.position.y = 1.98 + Math.sin(turns(14) * t) * 0.11
    needleMesh.rotation.y = turns(2) * t
    for (const { m, tilt, speed, lift } of rings) {
      m.position.y = 3.25 + lift + Math.sin(turns(14) * t + tilt * 4) * 0.08
      m.rotation.set(tilt + Math.sin(turns(9) * t + tilt) * 0.05, turns(speed) * t, tilt * 0.6, 'ZXY')
    }
  }
}

/** Flat water: a ring from r0 to r1. `fall`: where what drops into it lands, or -1. */
function pool(r0: number, r1: number, y: number, seg: number, fall: number): THREE.BufferGeometry {
  const pos: number[] = []
  const flow: number[] = []
  const normal: number[] = []
  const index: number[] = []
  const rows = 3
  for (let j = 0; j <= rows; j++) {
    const r = r0 + ((r1 - r0) * j) / rows
    for (let i = 0; i <= seg; i++) {
      const a = (i / seg) * Math.PI * 2
      pos.push(Math.sin(a) * r, y, Math.cos(a) * r)
      normal.push(0, 1, 0)
      flow.push(Math.sin(a) * r, Math.cos(a) * r, fall)
    }
  }
  for (let j = 0; j < rows; j++) for (let i = 0; i < seg; i++) {
    const a = j * (seg + 1) + i
    const b = a + seg + 1
    index.push(a, b, b + 1, a, b + 1, a + 1)
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3))
  g.setAttribute('aFlow', new THREE.Float32BufferAttribute(flow, 3))
  g.setIndex(index)
  return g
}

function join(list: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const pos: number[] = []
  const normal: number[] = []
  const flow: number[] = []
  const index: number[] = []
  for (const g of list) {
    const base = pos.length / 3
    for (const v of g.attributes.position.array) pos.push(v)
    for (const v of g.attributes.normal.array) normal.push(v)
    for (const v of g.attributes.aFlow.array) flow.push(v)
    for (const v of g.index!.array) index.push(v + base)
    g.dispose()
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3))
  g.setAttribute('aFlow', new THREE.Float32BufferAttribute(flow, 3))
  g.setIndex(index)
  return g
}

function fountain(w: Work): Move {
  const { kit, parts } = w
  const rng = themeRng(kit.theme, 'fountain')
  const seg = kit.level.round
  const eight = plan(8, 0.06)
  // The basin: a moulded wall with a broad coping, hollow within.
  parts.add(loft(eight, [[2.9, 0], [2.9, 0.12], [2.82, 0.17], [2.72, 0.2], [2.72, 0.56], [2.76, 0.6], [2.86, 0.64], [2.88, 0.74], [2.84, 0.8], [2.5, 0.8], [2.46, 0.76], [2.46, 0.24], [0.01, 0.2]]), w.stone)
  const half = 2.72 * Math.tan(Math.PI / 8)
  for (let i = 0; i < 8; i++) {
    const turn = new THREE.Matrix4().makeRotationY((i / 8) * Math.PI * 2)
    const on = (x: number, y: number, z: number): THREE.Matrix4 => turn.clone().multiply(new THREE.Matrix4().makeTranslation(x, y, z))
    if (i % 2 === 0) {
      parts.add(emblemGeometry('tide', 0.17, 0.035, w.kit.theme.detail !== 'low'), w.metal, on(0, 0.385, 2.71))
      for (const s of [-1, 1]) parts.add(inscription('tide', rng, 3, 0.19, 0.02), w.glow, on(s * half * 0.6, 0.385, 2.715))
    } else parts.add(inscription('tide', rng, 9, 0.2, 0.02), w.glow, on(0, 0.385, 2.715))
    // A corner post with a pearl on it, and a spout in the coping.
    const corner = new THREE.Matrix4().makeRotationY(((i + 0.5) / 8) * Math.PI * 2)
    parts.add(loft(plan(4, 0.14), [[0.15, 0], [0.15, 0.1], [0.125, 0.14], [0.125, 0.82], [0.155, 0.86], [0.155, 0.93], [0.1, 0.98]]), w.dark, corner.clone().multiply(new THREE.Matrix4().makeTranslation(0, 0, 2.86)))
    parts.add(new THREE.SphereGeometry(0.1, 9, 6), { ...w.metal, rough: 0.16 }, corner.clone().multiply(new THREE.Matrix4().makeTranslation(0, 1.05, 2.86)))
    parts.add(tube([[0, 0.78, 2.62], [0, 0.9, 2.6], [0, 0.98, 2.5], [0, 0.97, 2.4]], 0.045, 8, 7), w.metal, turn)
    parts.add(turned([[0.045, -0.02], [0.065, 0], [0.05, 0.03]], 8), w.metal, turn.clone().multiply(pose({ y: 0.965, z: 2.4, rx: 1.7 })))
  }
  // The stem, and the two bowls it carries: scalloped shells.
  parts.add(turned([[0.95, 0.2], [0.95, 0.34], [0.8, 0.4], [0.62, 0.5], [0.42, 0.72], [0.34, 1.0], [0.36, 1.22], [0.46, 1.3], [0.46, 1.36], [0.36, 1.42], [0.5, 1.5]], seg), w.stone)
  parts.add(turned([[0.3, 1.46], [0.7, 1.52], [1.12, 1.68], [1.42, 1.92], [1.52, 2.08], [1.56, 2.1], [1.55, 2.15], [1.48, 2.16], [1.34, 2.0], [0.9, 1.84], [0.2, 1.8]], Math.round(seg * 1.6), { n: 12, amp: 0.028 }), w.stone)
  parts.add(turned([[0.36, 1.78], [0.38, 1.9], [0.26, 2.02], [0.2, 2.3], [0.24, 2.6], [0.33, 2.68], [0.33, 2.74], [0.24, 2.8]], seg), w.stone)
  parts.add(turned([[0.2, 2.78], [0.46, 2.84], [0.72, 2.98], [0.88, 3.18], [0.93, 3.2], [0.92, 3.25], [0.86, 3.26], [0.76, 3.12], [0.4, 3.02], [0.1, 3.0]], Math.round(seg * 1.5), { n: 8, amp: 0.034 }), w.stone)
  for (const [r, y] of [[0.47, 1.33], [0.34, 2.71]]) parts.add(turned([[r - 0.02, y - 0.035], [r + 0.02, y - 0.02], [r + 0.02, y + 0.02], [r - 0.02, y + 0.035]], seg), w.metal)
  // Four fins hold the stem; the emblem's fins and pearl crown it.
  for (let i = 0; i < 4; i++) {
    const a = ((i + 0.5) / 4) * Math.PI * 2
    const s = Math.sin(a)
    const c = Math.cos(a)
    const p = (r: number, y: number): V3 => [s * r, y, c * r]
    parts.add(tube([p(0.86, 0.36), p(0.98, 0.62), p(0.78, 0.92), p(0.5, 1.14), p(0.56, 1.36), p(0.78, 1.5)], 0.055, 14, 6), w.metal)
    parts.add(tube([p(0.12, 3.02), p(0.26, 3.2), p(0.3, 3.46), p(0.2, 3.72), p(0.27, 3.92)], 0.034, 12, 6), w.metal)
  }
  parts.add(turned([[0.1, 3.0], [0.15, 3.06], [0.09, 3.2], [0.1, 3.5], [0.17, 3.58], [0.12, 3.64]], 14), w.metal)
  parts.add(new THREE.SphereGeometry(0.19, 18, 12), { color: 0xe8f6f8, rough: 0.12, glow: 0.25, grain: 0 }, { y: 3.8 })

  mesh(w, join([
    pool(0.4, 2.5, 0.62, seg, 1.86),
    pool(0.18, 1.42, 2.08, seg, 1.08),
    pool(0.08, 0.83, 3.19, seg, 0.24),
  ]), kit.water('pool')).name = 'pools'
  const falls: THREE.BufferGeometry[] = []
  for (const [n, r, y, to, land, wide] of [[12, 1.585, 2.16, 1.9, 0.62, 0.5], [8, 0.955, 3.26, 1.14, 2.08, 0.46]] as const) {
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2
      const s = Math.sin(a)
      const c = Math.cos(a)
      falls.push(fallSheet([s * (r - 0.05), y, c * (r - 0.05)], [s * to, land, c * to], wide, wide * 0.78, kit.theme.detail === 'low' ? 7 : 12))
    }
  }
  // From the pearl down into the top bowl, and the eight spouts' arcs back into the basin.
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2
    falls.push(fallSheet([Math.sin(a) * 0.17, 3.86, Math.cos(a) * 0.17], [Math.sin(a) * 0.36, 3.19, Math.cos(a) * 0.36], 0.24, 0.2, 7))
  }
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2
    falls.push(fallSheet([Math.sin(a) * 2.38, 0.965, Math.cos(a) * 2.38], [Math.sin(a) * 2.0, 0.62, Math.cos(a) * 2.0], 0.075, 0.06, 6))
  }
  const running = mesh(w, join(falls), kit.water('fall'))
  running.name = 'falls'
  running.renderOrder = 1
  motes(w, 90, (i, r) => {
    const low = i % 3 !== 0
    const a = r() * Math.PI * 2
    const q = low ? 1.9 : 1.14
    const out = (r() - 0.35) * 0.7
    return { from: [Math.sin(a) * q, low ? 0.64 : 2.1, Math.cos(a) * q, 0.025 + r() * 0.05], go: [Math.sin(a) * out, 0.9 + r() * 0.7, Math.cos(a) * out, 120 + Math.floor(r() * 90)], look: [r(), 0.05, 1.3 + r() * 0.5] }
  }, 3.4, 1.6)
  return () => {}
}

/** The faction's plaza centrepiece. */
export function createPlazaCenterpiece(input: ThemeInput, options: CenterpieceOptions = {}): PlazaCenterpiece {
  const { kit, shared } = openKit(input)
  const { faction, palette: p } = kit.theme
  const group = new THREE.Group()
  group.name = `eb-centerpiece-${faction}`
  const w: Work = {
    kit, group, parts: new Parts(),
    stone: { color: p.stone, rough: 0.88, grain: 1 },
    dark: { color: p.stoneDark, rough: 0.93, grain: 1 },
    metal: { color: p.metal, rough: 0.34, metal: 0.9, grain: 0.08 },
    iron: { color: p.metalDark, rough: 0.48, metal: 0.8, grain: 0.15 },
    glow: { color: p.glow, rough: 0.55, glow: 0.6, grain: 0.1 },
  }
  const move = { stone: cairn, flame: brazier, gale: needle, tide: fountain }[faction](w)
  mesh(w, w.parts.build()).name = 'masonry'
  const at = options.placement ?? { x: 0, z: 0 }
  const s = at.scale ?? 1
  group.position.set(at.x, at.y ?? 0, at.z)
  group.rotation.y = at.yaw ?? 0
  group.scale.setScalar(s)
  move(kit.time)
  const c = Math.cos(at.yaw ?? 0)
  const n = Math.sin(at.yaw ?? 0)
  const colliders: PolyCollider[] = [{
    kind: 'poly',
    points: plan(faction === 'gale' || faction === 'tide' ? 8 : 6, 0).map(([x, z]) => [at.x + (x * c + z * n) * CENTERPIECE.reach * s, at.z + (z * c - x * n) * CENTERPIECE.reach * s] as const),
  }]
  return { colliders, ...landmark(group, kit, shared, move) }
}
