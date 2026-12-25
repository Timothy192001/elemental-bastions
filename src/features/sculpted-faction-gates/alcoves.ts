// The sentry's alcove at the foot of each flanking tower: a carved niche with the faction's own roof, and a cast
// sentinel in it, armed in iron and bronze.
import * as THREE from 'three'
import type { FactionId } from '../../bases/core/index.ts'
import { ALCOVE, GATE_LOOKS, type GateLook } from './looks.ts'
import type { Sculptor, V2 } from './sculpt.ts'
import { roundel, stud } from './signs.ts'

/** x = 0 in the alcove's middle, z = 0 on the gate's outer face. */
export function drawAlcove(s: Sculptor, faction: FactionId): void {
  const look = GATE_LOOKS[faction]
  const { half, back, front, plinth, height } = ALCOVE
  const inner = half - 0.26
  const deep = front - back
  const mid = (front + back) / 2
  const dark = 0x8c8680
  // the step it stands on
  s.box('stone', half * 2 + 0.16, plinth * 0.6, deep + 0.1, [0, plinth * 0.3, mid + 0.05], dark, [0, 0, 0], 0.03)
  s.box('stone', half * 2 + 0.04, plinth * 0.5, deep, [0, plinth * 0.75, mid], look.stone, [0, 0, 0], 0.03)
  // cheeks in courses, and a back that is always in shadow
  const courses = 5
  const tall = (height - plinth) / courses
  for (const k of [-1, 1]) for (let i = 0; i < courses; i++) {
    const w = half - inner + (i % 2 ? 0.03 : 0)
    s.box('stone', w, tall - 0.012, deep - (i % 2 ? 0.02 : 0.08), [k * (inner + w / 2), plinth + (i + 0.5) * tall, mid - 0.04], i % 2 ? look.stone : 0xc4beb4, [0, 0, 0], 0.022)
  }
  s.box('stone', inner * 2 + 0.04, height - plinth, 0.12, [0, (height + plinth) / 2, 1.0], 0x4a4643)
  // the head: a slab cut by an arch
  const [foot, top] = [height - 0.78, height + 0.02]
  const steps = s.lite ? 6 : 12
  const arch: V2[] = Array.from({ length: steps + 1 }, (_, i) => {
    const t = (Math.PI * i) / steps
    return [Math.cos(t) * inner, foot + Math.sin(t) * 0.52 * (look.tooth > 0.1 ? 1 + 0.25 * Math.sin(t) ** 6 : 1)] as const
  })
  s.slab('stone', [[half + 0.02, foot], [half + 0.02, top], [-half - 0.02, top], [-half - 0.02, foot], ...[...arch].reverse()], front - 0.22, front + 0.05, look.stone, 0.03)
  s.box('stone', inner * 2, 0.1, deep, [0, height - 0.06, mid], dark)
  s.box('metal', half * 2 + 0.08, 0.07, deep + 0.06, [0, height + 0.02, mid + 0.02], look.bronze)
  for (const k of [-1, 1]) for (const y of [plinth + 0.35, height - 0.95]) stud(s, look, 0.06, [k * (half - 0.12), y, front - 0.06], look.bronze)
  s.at([0, height + 0.06, 0], () => drawRoof(s, faction, look))
  s.at([0, plinth, 1.62], () => drawSentinel(s, faction, look))
}

function drawRoof(s: Sculptor, faction: FactionId, look: GateLook): void {
  const { half, back, front } = ALCOVE
  const w = half + 0.12
  const [z0, z1] = [back, front + 0.14]
  switch (look.alcoveRoof) {
    case 'horned': {
      s.slab('stone', [[-w, 0], [w, 0], [w + 0.12, 0.34], [w * 0.55, 0.26], [0, 0.78], [-w * 0.55, 0.26], [-w - 0.12, 0.34]], z0, z1, look.roof, 0.04)
      for (const k of [-1, 1]) s.tube('metal', [[k * w * 0.8, 0.2, z1 - 0.14], [k * (w + 0.1), 0.4, z1 - 0.1], [k * (w + 0.06), 0.72, z1 - 0.12]], 0.05, look.iron, 8, 5)
      break
    }
    case 'shell': {
      const n = s.lite ? 7 : 13
      const rim: V2[] = Array.from({ length: n + 1 }, (_, i) => {
        const t = (Math.PI * i) / n
        const r = 1 + (i % 2 ? 0.07 : 0)
        return [Math.cos(t) * w * r, Math.sin(t) * 0.68 * r] as const
      })
      s.slab('stone', rim, z0, z1, look.roof, 0.05)
      for (let i = 1; i < n; i += 2) s.beam('stone', 0.05, 0.05, [0, 0.03, z1 + 0.01], [rim[i][0] * 0.9, rim[i][1] * 0.9, z1 + 0.01], look.stone)
      break
    }
    case 'stepped':
      for (let i = 0; i < 4; i++) s.box('stone', (w - i * 0.24) * 2, 0.19, z1 - z0 - i * 0.06, [0, 0.095 + i * 0.19, (z0 + z1) / 2 - i * 0.03], i % 2 ? look.stone : look.roof, [0, 0, 0], 0.03)
      break
    case 'eaves':
      for (const [y, k] of [[0, 1.12], [0.36, 0.72]] as const) {
        s.slab('stone', [[-w * k, y + 0.12], [-w * k * 0.6, y], [w * k * 0.6, y], [w * k, y + 0.12], [w * k * 1.04, y + 0.2], [w * k * 0.4, y + 0.36], [-w * k * 0.4, y + 0.36], [-w * k * 1.04, y + 0.2]], z0, z1 - (1 - k) * 0.3, look.roof, 0.03)
      }
      break
  }
  if (!s.lite) s.at([0, 0.3, z1 - 0.02], () => roundel(s, faction, look, 0.21, 0.1))
}

/** About 1.95 m tall on a low foot, facing +z, both hands on a grounded weapon. */
function drawSentinel(s: Sculptor, faction: FactionId, look: GateLook): void {
  const { iron, bronze } = look
  const body = look.sentinel
  s.turned('stone', [[0.36, 0], [0.36, 0.08], [0, 0.08]], look.stone, [0, 0, 0], 8)
  // the robe falls in folds from the belt
  const folds = s.lite ? 7 : 14
  const hem: V2[] = Array.from({ length: folds }, (_, i) => {
    const a = (i / folds) * Math.PI * 2
    const r = i % 2 ? 1 : 0.86
    return [Math.cos(a) * r, Math.sin(a) * r] as const
  })
  const rings = [[0.08, 0.34, 0.24], [0.5, 0.29, 0.21], [0.98, 0.2, 0.15]] as const
  for (let j = 0; j + 1 < rings.length; j++) {
    const [ya, xa, za] = rings[j]
    const [yb, xb, zb] = rings[j + 1]
    s.add('metal', skin(hem.map(([x, z]) => [x * xa, ya, z * za]), hem.map(([x, z]) => [x * xb, yb, z * zb])), body)
  }
  s.box('metal', 0.42, 0.09, 0.32, [0, 1.0, 0], bronze, [0, 0, 0], 0.015)
  // breastplate, pauldrons, arms down to the weapon
  s.turned('metal', [[0.17, 1.02], [0.24, 1.22], [0.25, 1.4], [0.13, 1.5], [0.07, 1.55]], body, [0, 0, 0], 10)
  s.at([0, 1.28, 0.2], () => s.slab('metal', [[-0.17, 0.14], [0.17, 0.14], [0.14, -0.1], [0, -0.22], [-0.14, -0.1]], 0, 0.06, iron, 0.012))
  for (const k of [-1, 1]) {
    for (let i = 0; i < 2; i++) s.box('metal', 0.2 - i * 0.02, 0.09, 0.26 - i * 0.03, [k * (0.29 + i * 0.03), 1.44 - i * 0.09, 0], i ? iron : bronze, [0, 0, -k * 0.35], 0.02)
    s.beam('metal', 0.12, 0.13, [k * 0.3, 1.38, 0.02], [k * 0.3, 1.08, 0.13], body)
    s.beam('metal', 0.1, 0.11, [k * 0.3, 1.1, 0.12], [k * 0.05, 1.12, 0.33], body)
  }
  // head, hooded, with the faction's crest
  s.turned('metal', [[0.08, 1.5], [0.125, 1.6], [0.135, 1.72], [0.1, 1.83], [0, 1.88]], body, [0, 0, 0.01], 10)
  s.box('metal', 0.15, 0.07, 0.05, [0, 1.69, 0.125], 0x2c2826)
  s.box('metal', 0.24, 0.045, 0.27, [0, 1.76, 0.01], iron, [0, 0, 0], 0.01)
  // the weapon: glaive, trident, maul or winged spear
  const z = 0.36
  const shaft = faction === 'stone' ? 1.05 : 2.05
  s.turned('metal', [[0.026, 0.06], [0.026, shaft]], iron, [0, 0, z], 6)
  switch (faction) {
    case 'flame':
      s.at([0, 0, z], () => s.slab('metal', [[-0.03, 1.62], [0.05, 1.62], [0.15, 1.82], [0.12, 2.0], [-0.02, 2.2], [0.02, 1.96], [-0.05, 1.82]], -0.012, 0.012, bronze, 0.004))
      for (const k of [-1, 1]) s.tube('metal', [[k * 0.1, 1.76, 0.02], [k * 0.2, 1.84, 0.02], [k * 0.19, 1.98, 0.02]], 0.025, bronze, 6, 5)
      break
    case 'tide':
      for (const k of [-1, 0, 1]) s.tube('metal', [[0, 1.7, z], [k * 0.12, 1.78, z], [k * 0.12, 2.12, z]], 0.018, bronze, 6, 4)
      s.at([0, 1.8, 0], () => s.slab('metal', [[-0.02, 0], [0.02, 0], [0.03, 0.14], [0, 0.24], [-0.03, 0.14]], -0.12, 0.13, bronze, 0.006))
      break
    case 'stone':
      s.box('metal', 0.36, 0.22, 0.22, [0, 0.2, z], bronze, [0, 0, 0], 0.03)
      s.box('metal', 0.16, 0.12, 0.16, [0, 1.92, 0.01], bronze, [0, 0, 0], 0.02)
      break
    case 'gale':
      s.at([0, 0, z], () => s.slab('metal', [[0, 1.62], [0.05, 1.8], [0.2, 1.92], [0.05, 1.9], [0, 2.22], [-0.05, 1.9], [-0.2, 1.92], [-0.05, 1.8]], -0.012, 0.012, bronze, 0.004))
      for (const k of [-1, 1]) s.beam('metal', 0.06, 0.015, [k * 0.1, 1.74, 0], [k * 0.24, 1.98, -0.06], bronze)
      break
  }
}

/** Flat faces between two rings of as many points, the way round seen from above. */
function skin(low: readonly (readonly [number, number, number])[], high: readonly (readonly [number, number, number])[]): THREE.BufferGeometry {
  const pos: number[] = []
  low.forEach((a, i) => {
    const j = (i + 1) % low.length
    for (const p of [a, high[i], high[j], a, high[j], low[j]]) pos.push(...p)
  })
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.computeVertexNormals()
  return g
}
