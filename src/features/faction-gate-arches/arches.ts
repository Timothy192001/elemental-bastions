// The stone, ice, obsidian and timber: four arches from pier to pier, and what stands under them. Cut with the War Gate
// crown's own tools, so it wears the crown's materials and looks like one building with it.
import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { makeRng, type FactionId } from '../../bases/core/index.ts'
import { Carver, type Finish, type SlotId, type V2, type V3 } from '../../bases/city-expansion/faction-emblem-banners-3d/carving.ts'
import { carveEmblem, carveReliefPanel, PANEL } from '../../bases/city-expansion/faction-emblem-banners-3d/factionReliefMeshes.ts'
import { BANNER, BOW, CRESSET, HEARTH, MEDAL, onBow, PILASTER, RELIEF, SITE, underside } from './looks.ts'

const { PI } = Math
/** The metal of `CROWN_LOOKS` darkened to iron. */
const IRON: Finish = { tint: 0.42 }

const ngon = (n: number, r: number, turn = 0): V2[] => Array.from({ length: n }, (_, i) => [Math.cos(turn + (i / n) * PI * 2) * r, Math.sin(turn + (i / n) * PI * 2) * r] as const)
/** A squared beam for a moulding that runs to the right, the same front and back. */
const beam = (half: number, deep: number): V2[] => [[-half, -deep], [-half, deep - 0.03], [-half + 0.03, deep], [half - 0.03, deep], [half, deep - 0.03], [half, -deep], [-half, -deep]]
const turned = (outline: readonly V2[], sides: number): THREE.BufferGeometry => {
  // (hard-edged: the crown's own metalwork is)
  const lathe = new THREE.LatheGeometry(outline.map(([r, y]) => new THREE.Vector2(r, y)), sides)
  const flat = lathe.toNonIndexed()
  lathe.dispose()
  const p = flat.getAttribute('position')
  const [a, b, c] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()]
  const kept: number[] = []
  // (a triangle without area is a white-hot square under the bloom)
  for (let i = 0; i < p.count; i += 3) {
    a.fromBufferAttribute(p, i)
    b.fromBufferAttribute(p, i + 1)
    c.fromBufferAttribute(p, i + 2)
    const area = new THREE.Vector3().crossVectors(b.clone().sub(a), c.clone().sub(a)).length()
    if (area > 1e-6) kept.push(...a, ...b, ...c)
  }
  flat.dispose()
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(kept, 3))
  g.computeVertexNormals()
  return g
}

/** The arch's middle: a boss with the faction's sign, to be seen from either side. */
function boss(c: Carver, faction: FactionId, y: number, r: number, sides: number, turn: number): void {
  c.at(0, y, 0, 0, () => {
    c.slab('body', ngon(sides, r, turn), 0, BOW.deep + 0.12, { bevel: 0.07 })
    c.slab('accent', ngon(sides, r * 0.82, turn), 0, BOW.deep + 0.17, { bevel: 0.03, wear: 0 })
  })
  c.at(0, y, BOW.deep + 0.16, 0, () => carveEmblem(c, 'metal', faction, r * 0.62, 0.09))
}

/** What has a front only is drawn once for each side of the arch; `front` is the yard's, which has the solid pieces too. */
type Draw = (c: Carver, front: boolean) => void

const stone: Draw = (c) => {
  // the blocks it springs from, stepped
  c.both(() => {
    c.block('body', 5.92, 7.42, SITE.pier.top - 0.04, 6.34, 0, 0.42, { growth: 0.1 })
    c.block('accent', 6.0, 7.28, 6.34, 6.56, 0, 0.37)
  })
  const n = 13
  for (let i = 0; i < n; i++) {
    if (i === (n - 1) / 2) continue
    const [a, b] = [(i / n) * PI + 0.006, ((i + 1) / n) * PI - 0.006]
    const tall = BOW.thick + (i % 2 ? 0.16 : 0)
    const ring: V2[] = [onBow(a), onBow(a, tall), onBow((a + b) / 2, tall + 0.02), onBow(b, tall), onBow(b), onBow((a + b) / 2)]
    c.slab(i % 2 ? 'accent' : 'body', ring, 0, BOW.deep + (i % 2 ? 0.05 : 0), { bevel: 0.055, growth: i % 3 ? 0 : 0.12 })
  }
  // the keystone, dovetailed and stepped over the ring
  const y = BOW.spring + BOW.rise
  c.slab('body', [[-0.52, y - 0.2], [0.52, y - 0.2], [0.86, y + 1.14], [0.6, y + 1.14], [0.6, y + 1.34], [-0.6, y + 1.34], [-0.6, y + 1.14], [-0.86, y + 1.14]], 0, BOW.deep + 0.16, { bevel: 0.07 })
  c.at(0, y + 0.54, BOW.deep + 0.15, 0, () => carveEmblem(c, 'metal', 'stone', 0.52, 0.09))
  // a stepped crest along the back of the ring
  for (const i of [2, 4, 8, 10]) {
    const [x, v] = onBow(((i + 0.5) / n) * PI, BOW.thick)
    c.slab('accent', [[x - 0.3, v - 0.1], [x + 0.3, v - 0.1], [x + 0.3, v + 0.16], [x + 0.14, v + 0.16], [x + 0.14, v + 0.32], [x - 0.14, v + 0.32], [x - 0.14, v + 0.16], [x - 0.3, v + 0.16]], 0, 0.2, { bevel: 0.03 })
  }
}

/** A line over the underside, from the pier (0) towards the middle (1). */
const climb = (out: number, to: number, steps: number, z = 0): V3[] => Array.from({ length: steps + 1 }, (_, i) => {
  const [x, y] = onBow((i / steps) * to * (PI / 2), out)
  return [x, y, z] as const
})

const tide: Draw = (c, front) => {
  c.both(() => {
    c.block('body', 5.95, 7.35, SITE.pier.top - 0.04, 6.3, 0, 0.42)
    c.block('body', 6.02, 7.22, 6.3, 6.5, 0, 0.36, { tint: 0.9 })
  })
  boss(c, 'tide', 8.98, 0.8, 20, 0)
  if (!front) return
  c.both(() => {
    // the great wave leaps from the pier and breaks beside the sign, a smaller one runs on its back
    const fluted = (phi: number): number => 1 - 0.09 * (0.5 + 0.5 * Math.cos(phi * 5))
    c.sweep('accent', [...climb(0.5, 0.82, 9), [1.02, 9.32, 0], [0.98, 9.86, 0.04], [1.42, 10.02, 0.06], [1.66, 9.74, 0.06]], { width: [0.56, 0.5, 0.46, 0.44, 0.4, 0.3, 0.17, 0.02], depth: [0.4, 0.38, 0.36, 0.34, 0.3, 0.24, 0.14, 0.02], shape: fluted, ring: 30, steps: 60 })
    c.sweep('accent', [[6.9, 6.5, 0.05], [6.72, 7.5, 0.05], [5.9, 8.44, 0.05], [4.9, 9.0, 0.05], [4.32, 9.5, 0.05], [4.62, 9.9, 0.05], [5.0, 9.72, 0.05]], { width: [0.2, 0.3, 0.3, 0.25, 0.17, 0.1, 0.01], depth: [0.2, 0.26, 0.25, 0.2, 0.14, 0.08, 0.01], ring: 16, steps: 34, tint: 1.08 })
    // icicles under it, longest by the pier, none over the banner's bar
    for (const [x, long] of [[5.72, 0.66], [5.5, 0.4], [3.72, 0.6], [3.4, 0.38], [3.05, 0.72], [2.6, 0.42], [2.2, 0.56], [1.76, 0.34], [1.35, 0.5]] as const) {
      const y = underside(x) + 0.14
      const r = 0.05 + long * 0.075
      c.shard('accent', [[x - r, y, r * 0.6], [x + r, y, r * 0.6], [x, y, -r], [x + r * 0.4, y - long * 0.45, r * 0.2], [x, y - long, 0]], { tint: 1.12 })
    }
    // spray frozen as it flew
    for (const [x, y, r] of [[2.1, 10.18, 0.13], [2.42, 9.92, 0.08], [1.86, 10.46, 0.07], [5.4, 10.04, 0.1], [5.66, 9.78, 0.06]] as const) {
      c.shard('accent', [[x - r, y, 0], [x + r, y, 0], [x, y + r * 1.4, 0], [x, y - r * 1.4, 0], [x, y, r], [x, y, -r]], { tint: 1.15 })
    }
  })
}

const flame: Draw = (c, front) => {
  c.both(() => c.slab('body', [[5.95, SITE.pier.top - 0.04], [7.45, SITE.pier.top - 0.04], [7.2, 6.62], [6.05, 6.62]], 0, 0.42, { bevel: 0.07 }))
  boss(c, 'flame', 8.96, 0.86, 6, 0)
  if (!front) return
  c.both(() => {
    // a great horn from each pier, ringed with bronze
    c.sweep('accent', climb(0.42, 0.93, 12), { width: [0.58, 0.52, 0.46, 0.4, 0.34], depth: [0.42, 0.38, 0.34, 0.3, 0.26], shape: (_phi, s) => 1 - 0.05 * (0.5 + 0.5 * Math.cos(s * 95)), ring: 26, steps: 64 })
    for (const at of [0.2, 0.46, 0.72]) {
      const line = [at - 0.022, at, at + 0.022].map((k): V3 => [...onBow(k * (PI / 2), 0.42), 0])
      const w = 0.6 - at * 0.2
      c.sweep('metal', line, { width: [w, w + 0.03, w], depth: [w * 0.78, w * 0.8 + 0.03, w * 0.78], ring: 22, steps: 8 })
    }
    // melt in the seams between blades of black glass
    const n = 9
    for (let i = 0; i < n; i++) {
      const t = (0.09 + (i / n) * 0.8) * (PI / 2)
      const long = 0.62 + 0.34 * Math.sin(i * 2.4) ** 2 + (i === n - 1 ? 0.2 : 0)
      const [ax, ay] = onBow(t - 0.055, 0.72)
      const [bx, by] = onBow(t + 0.055, 0.72)
      const [tx, ty] = onBow(t + 0.1, 0.8 + long)
      c.shard('accent', [[ax, ay, 0.16], [ax, ay, -0.16], [bx, by, 0.16], [bx, by, -0.16], [(ax + tx) / 2, (ay + ty) / 2, 0.12], [tx, ty, 0]])
      if (i % 2) {
        const [gx, gy] = onBow(t + 0.085, 0.74)
        const [hx, hy] = onBow(t + 0.12, 1.02)
        c.shard('glow', [[gx - 0.07, gy, 0.13], [gx + 0.07, gy, 0.13], [gx, gy, -0.13], [hx, hy, 0]])
      }
    }
  })
}

const gale: Draw = (c, front) => {
  c.both(() => {
    c.block('body', 5.98, 7.3, SITE.pier.top - 0.04, 6.28, 0, 0.42)
    c.block('accent', 6.1, 7.12, 6.28, 6.46, 0, 0.36, { tint: 0.8 })
  })
  boss(c, 'gale', 8.98, 0.78, 20, 0)
  if (!front) return
  const steps = 26
  const bow = (out: number): V2[] => Array.from({ length: steps + 1 }, (_, i) => onBow(PI - (i / steps) * PI, out))
  // two bowed cedar beams, laced together
  c.moulding('timber', bow(0.13), beam(0.13, 0.3), { tint: 0.92 })
  c.moulding('timber', bow(0.72), beam(0.1, 0.24), { tint: 0.8 })
  const laces = 18
  for (let i = 0; i < laces; i++) {
    const [a, b] = [PI - ((i + 0.12) / laces) * PI, PI - ((i + 0.88) / laces) * PI]
    c.moulding('timber', i % 2 ? [onBow(a, 0.2), onBow(b, 0.66)] : [onBow(a, 0.66), onBow(b, 0.2)], beam(0.05, 0.09), { tint: 1.1 })
  }
  // the lintel over them, its ends lifted like wings
  const lift = (x: number): number => 9.12 - 0.012 * x * x + 0.95 * Math.max(0, (Math.abs(x) - 4.6) / 3.4) ** 2.2
  const eaves = Array.from({ length: 33 }, (_, i): V2 => {
    const x = -8 + i * 0.5
    return [x, lift(x) + 0.42]
  })
  c.moulding('timber', eaves, beam(0.13, 0.4), { ends: true, tint: 0.74 })
  c.moulding('metal', eaves, beam(0.035, 0.44).map(([a, z]): V2 => [a - 0.16, z]), { ends: true })
  c.both(() => {
    // posts from the piers up to it
    for (const x of [6.36, 6.94]) c.block('timber', x - 0.13, x + 0.13, 6.44, lift(x) + 0.36, -0.13, 0.13, { bevel: 0.02, wear: 0, tint: 0.86 })
    for (const x of [6.36, 6.94]) c.moulding('metal', [[x - 0.17, 7], [x + 0.17, 7]], beam(0.06, 0.17), { ends: true })
    c.sweep('metal', [[7.9, lift(7.9) + 0.4, 0], [8.24, lift(8) + 0.62, 0], [8.3, lift(8) + 1.0, 0], [8.04, lift(8) + 1.12, 0]], { width: [0.16, 0.13, 0.08, 0.01], depth: [0.24, 0.16, 0.08, 0.01], ring: 14, steps: 18 })
    // feathers of bronze under the lintel's ends
    for (let i = 0; i < 4; i++) {
      const x = 7.3 + i * 0.19
      const y = lift(x) + 0.28
      c.shard('metal', [[x - 0.07, y, 0.03], [x + 0.07, y, 0.03], [x, y, -0.03], [x + 0.03, y - 0.32 - i * 0.07, 0]])
    }
  })
}

const ARCHES: Readonly<Record<FactionId, Draw>> = { flame, tide, stone, gale }

/** A carved panel in a stone frame on the front of each pier. */
function reliefs(c: Carver, faction: FactionId): void {
  const { x, y, z, half } = RELIEF
  const [w, h] = [PANEL.width / 2, PANEL.height]
  c.both(() => {
    c.block('body', x - half - 0.1, x + half + 0.1, 0, y - 0.1, z - 0.3, z + 0.3, { growth: 0.15 })
    for (const k of [-1, 1]) c.block('body', x + k * (w + 0.085) - 0.09, x + k * (w + 0.085) + 0.09, y - 0.1, y + h + 0.06, z - 0.3, z + 0.18, { bevel: 0.03 })
    c.block('accent', x - half, x + half, y + h + 0.03, y + h + 0.17, z - 0.3, z + 0.25, { bevel: 0.03 })
    const data = c.sheets.get('body')!
    const [from, last] = [data.data.length, data.pos.length]
    c.at(x - w, y, z, 0, () => carveReliefPanel(c, 'body', faction))
    // what lies deep is dark with soot and years, what stands out is worn pale: it reads from across the yard
    for (let i = 0; from + i < data.data.length; i += 3) {
      const high = Math.min(1, Math.max(0, (data.pos[last + i + 2] - z) / 0.12))
      data.data[from + i + 2] = 0.34 + 0.95 * high
    }
  })
}

/** The pilasters that carry the crown, each cut its faction's way. */
function pilasters(c: Carver, faction: FactionId): void {
  const { x0, x1, back, front } = PILASTER
  const top = SITE.crown
  const mid = (x0 + x1) / 2
  c.both(() => {
    c.block('body', x0, x1, 0, 0.46, back, front + 0.12, { growth: 0.15 })
    c.block('body', x0 + 0.02, x1, top - 0.36, top, back, front + 0.14)
    c.block('accent', x0 + 0.05, x1 - 0.03, top - 0.54, top - 0.36, back, front + 0.07, { bevel: 0.03 })
    const [a, b, y0, y1] = [x0 + 0.08, x1 - 0.06, 0.46, top - 0.54]
    if (faction === 'stone') {
      for (let i = 0; i < 6; i++) {
        const tall = (y1 - y0) / 6
        c.block(i % 2 ? 'accent' : 'body', a + (i % 2) * 0.05, b - (i % 2) * 0.05, y0 + i * tall, y0 + (i + 1) * tall - 0.01, back, front - (i % 2) * 0.05, { bevel: 0.05 })
      }
    } else if (faction === 'gale') {
      c.block('body', a, b, y0, y1, back, front - 0.12)
      for (const x of [a + 0.13, b - 0.13]) c.block('timber', x - 0.1, x + 0.1, y0, y1, back, front, { bevel: 0.02, wear: 0, tint: 0.82 })
      for (const y of [1.3, 3.6]) c.block('metal', a - 0.02, b + 0.02, y, y + 0.1, back, front + 0.04, { bevel: 0.015, wear: 0 })
    } else if (faction === 'tide') {
      c.block('body', a, b, y0, y1, back, front - 0.1)
      // ice that has run down it and set
      for (const [x, foot, r] of [[a + 0.16, 0.9, 0.15], [mid, 1.5, 0.19], [b - 0.17, 0.7, 0.16]] as const) {
        c.sweep('accent', [[x, y1 + 0.05, front - 0.1], [x + 0.03, (y1 + foot) / 2, front - 0.08], [x, foot, front - 0.09]], { width: [r, r * 0.8, 0.02], depth: [r * 0.9, r * 0.75, 0.02], ring: 14, steps: 14 })
      }
    } else {
      c.slab('body', [[a, y0], [b, y0], [b - 0.1, y1], [a + 0.1, y1]], back, front - 0.08, { bevel: 0.07 })
      for (const [x, foot, tall] of [[a + 0.22, y0, 2.9], [b - 0.2, y0, 2.3], [mid + 0.03, y0, 3.7]] as const) {
        c.shard('accent', [[x - 0.17, foot, front - 0.2], [x + 0.17, foot, front - 0.2], [x, foot, front + 0.05], [x - 0.1, foot + tall * 0.6, front - 0.1], [x + 0.11, foot + tall * 0.5, front - 0.06], [x + 0.02, foot + tall, front - 0.12]])
      }
      c.shard('glow', [[mid - 0.2, y0 + 0.2, front - 0.1], [mid - 0.12, y0 + 0.2, front - 0.02], [mid - 0.2, y0 + 1.7, front - 0.06], [mid - 0.24, y0 + 1, front - 0.1]])
    }
  })
}

/** An iron bowl of coals on its foot or its bracket. */
function fires(c: Carver, faction: FactionId): void {
  const sides = faction === 'stone' ? 4 : faction === 'flame' ? 6 : 10
  const bowl = (r: number): V2[] => [[r * 0.12, -r * 0.8], [r * 0.6, -r * 0.62], [r * 0.94, -r * 0.1], [r, r * 0.16], [r * 0.88, r * 0.17], [r * 0.7, -r * 0.05], [0, -r * 0.05]]
  c.both(() => {
    c.at(HEARTH.x, 0, HEARTH.z, 0, () => {
      c.add('body', turned([[HEARTH.half, 0], [HEARTH.half, 0.16], [0.36, 0.22], [0.25, 0.36], [0.22, 0.62], [0.3, 0.72], [0.3, 0.8], [0, 0.8]], sides))
      for (const y of [0.3, 0.66]) c.add('metal', turned([[0.24, y], [0.31, y + 0.03], [0.31, y + 0.07], [0.24, y + 0.1]], sides))
    })
    c.at(HEARTH.x, HEARTH.bowl, HEARTH.z, 0, () => {
      c.add('metal', turned(bowl(0.56), sides), IRON)
      for (let i = 0; i < 4; i++) {
        const a = (i / 4) * PI * 2 + PI / 4
        const at = (r: number, y: number): V3 => [Math.cos(a) * r, y, Math.sin(a) * r]
        c.shard('metal', [at(0.46, 0.02), at(0.6, 0.02), [at(0.53, 0)[0] + 0.05 * Math.sin(a), 0.04, at(0.53, 0)[2] - 0.05 * Math.cos(a)], at(0.68, 0.42)])
      }
    })
    c.at(CRESSET.x, CRESSET.bowl, CRESSET.z, 0, () => {
      c.add('metal', turned(bowl(0.29), sides), IRON)
      c.block('metal', -0.05, 0.05, -0.34, -0.2, PILASTER.front - CRESSET.z - 0.05, 0.05, { ...IRON, bevel: 0.01, wear: 0 })
      c.block('metal', -0.11, 0.11, -0.5, 0.1, PILASTER.front - CRESSET.z - 0.14, PILASTER.front - CRESSET.z + 0.05, { ...IRON, bevel: 0.02, wear: 0 })
    })
  })
}

/** The bars the war banners hang from, on two chains each. */
function bars(c: Carver): void {
  const { x, z, top, width } = BANNER
  c.both(() => {
    c.moulding('metal', [[x - width / 2 - 0.13, top], [x + width / 2 + 0.13, top]], beam(0.035, 0.035).map(([a, d]): V2 => [a, d + z]), { ends: true, tint: 0.7 })
    for (const k of [-1, 1]) {
      const at = x + k * (width / 2 + 0.06)
      c.block('metal', at - 0.018, at + 0.018, top, underside(at) + 0.2, z - 0.018, z + 0.018, { ...IRON, bevel: 0.004, wear: 0 })
      c.shard('metal', [[at + k * 0.05, top - 0.07, z], [at + k * 0.05, top + 0.07, z], [at + k * 0.05, top, z + 0.07], [at + k * 0.05, top, z - 0.07], [at + k * 0.24, top, z]])
    }
  })
}

const stay = (): void => undefined
const turn = (p: THREE.Vector3, n: THREE.Vector3): void => {
  p.set(-p.x, p.y, -p.z)
  n.set(-n.x, n.y, -n.z)
}

/** All that stands still, one geometry a material, in the arch's own frame. */
export function carveArch(faction: FactionId, seed: number): Map<SlotId, THREE.BufferGeometry> {
  const front = new Carver(makeRng(seed * 7919 + 41), true)
  const back = new Carver(makeRng(seed * 7919 + 43), true)
  ARCHES[faction](front, true)
  ARCHES[faction](back, false)
  reliefs(front, faction)
  pilasters(front, faction)
  fires(front, faction)
  bars(front)
  const out = new Map<SlotId, THREE.BufferGeometry>()
  for (const slot of front.sheets.keys()) {
    const parts = [front.geometry(slot, stay), ...(back.sheets.has(slot) ? [back.geometry(slot, turn)] : [])]
    const whole = parts.length > 1 ? mergeGeometries(parts) : parts[0]
    if (whole !== parts[0]) for (const p of parts) p.dispose()
    out.set(slot, whole)
  }
  return out
}

/** The sign on one door, in the door's own frame turned to look into the yard: x from its hinge (`side` 1: to the left). */
export function carveMedal(faction: FactionId, seed: number, side: 1 | -1): THREE.BufferGeometry {
  const c = new Carver(makeRng(seed * 7919 + 47), true)
  const { x, y, z, r } = MEDAL
  c.at(side * x, y, z, 0, () => {
    c.slab('metal', ngon(faction === 'stone' ? 6 : 20, r, PI / 6), -0.05, 0.05, { ...IRON, bevel: 0.02, wear: 0 })
    c.slab('metal', ngon(faction === 'stone' ? 6 : 20, r * 0.9, PI / 6), 0, 0.065, { tint: 0.3, bevel: 0.01, wear: 0 })
  })
  c.at(side * x, y, z + 0.06, 0, () => carveEmblem(c, 'metal', faction, r * 0.68, 0.06, { tint: 1.25 }))
  return c.geometry('metal', stay)
}
