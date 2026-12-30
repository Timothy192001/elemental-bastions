import { emblemOutline, mix, type Site } from '../../bases/city-details/modular-buildings/fittings.ts'
import type { V2 } from '../../bases/city-details/modular-buildings/mesh-kit.ts'
import { roof } from '../../bases/city-details/modular-buildings/roofs.ts'

const sides = [-1, 1]
const iron = 0x494241
const edge = { bevel: 0.05, under: true }

// Local +Z faces the field. The portcullis descends at -0.42, in front
// of the planks at -0.75. Keep both leaves, their guides and chains clear.
export function gatehouse(s: Site): void {
  const { k, t } = s
  for (const side of sides) {
    const x = side * 5.52
    k.box('stone', x, -0.62, 0.25, 1.04, 8.85, 0.94, t.stone)
    for (const y of [0.12, 3.43, 6.39, 8.07]) {
      k.box('stone', x, y, 0.29, 1.24, 0.32, 1.16, t.stoneDark, edge)
    }
    for (const z of [0.17, -2.96]) {
      k.box('wood', x, 7.18, z, 0.48, 4, 0.5, t.timber)
      k.box('wood', x * 0.35, 7.88, z, 0.26, 3.28, 0.32, t.timber)
      k.bar('wood', [[x, 9.22, z], [x - side * 1.65, 11.05, z]], 0.23, 0.25, t.timber)
      k.box('wood', x, 10.64, z, 1.23, 0.26, 1.1, t.joinery, edge)
      k.box('wood', x, 10.9, z, 1.78, 0.26, 1.48, t.timber)
    }
    k.box('wood', x, 11.02, -1.4, 0.43, 0.32, 5.4, t.timber)
    k.box('stone', x, 7.05, -2.92, 1.1, 0.95, 0.88, t.stoneDark)
  }
  for (const z of [0.12, -2.94]) {
    k.box('wood', 0, 11, z, 12.95, 0.35, 0.55, t.timber, { under: true })
    k.box('wood', 0, 10.93, z + 0.09, 12.2, 0.09, 0.54, t.metal)
  }
  k.at(0, 0, -1.42, 0, () => roof(s, 'hall', 11.96, 4.18, 11.31, 0.91))

  // Segmental relieving arch with individual radial stones, a recessed
  // intrados and infill between the arch and the existing straight lintel.
  const spring = 3.62
  const radius = 8.35
  const arc = Math.asin(5 / radius)
  const point = (a: number, add: number): V2 =>
    [Math.sin(a) * (radius + add), spring - radius * Math.cos(arc) + (radius + add) * Math.cos(a)]
  for (let i = 0; i < 19; i++) {
    const a = arc * (i * 2 / 19 - 1), b = a + arc * 2 / 19
    const key = i === 9
    const lo = point(a, 0), hi = point(b, 0)
    k.plate('stone', [lo, hi, [hi[0], 6.48], [lo[0], 6.48]], 0.02, 0.46, t.stoneDark)
    const depth = key ? 0.93 : 0.68
    k.plate('stone', [point(a + 0.002, -0.08), point(b - 0.002, -0.08),
      point(b - 0.002, depth), point(a + 0.002, depth)], 0.32, depth,
      mix(t.stone, 0xffffff, key ? 0.39 : i % 2 ? 0.04 : 0.2))
  }
  // Overhanging gallery, gaps in the floor between its stepped brackets.
  for (let i = -5; i <= 5; i++) {
    k.box('stone', i, 6.04, 0.23, 0.39, 0.36, 0.74, t.stoneDark, edge)
    k.box('stone', i, 6.36, 0.43, 0.49, 0.46, 1.2, t.stone, edge)
    if (i < 5) k.box('stone', i + 0.5, 6.77, 0.39, 0.56, 0.1, 0.72, 0x181411, { under: true })
  }
  k.box('stone', 0, 6.73, 0.96, 10.68, 0.81, 0.48, t.stoneDark, { under: true })
  k.box('stone', 0, 7.48, 0.94, 10.74, 0.17, 0.62, t.stone, edge)
  for (let i = -2; i <= 2; i++) k.box('stone', i * 2, 7.57, 0.7, 1.16, 0.6, 0.91, t.stone, edge)
  k.at(0, 7.17, 1.26, 0, () => {
    const octagon: V2[] = []
    for (let i = 0; i < 8; i++) {
      const a = (i + 0.5) * Math.PI / 4
      octagon.push([Math.sin(a) * 0.91, Math.cos(a) * 0.91])
    }
    k.plate('metal', octagon, 0, 0.16, t.metal)
    k.plate('wood', octagon.map(([x,y]) => [x * 0.88, y * 0.88]), 0.09, 0.06, t.cloth)
    k.plate('metal', emblemOutline(t.emblem, 0.58), 0.16, 0.1, 0xffd884)
  })
}

// Parented to the original doors. A sortie carries all the metal up with them.
export function hardware({ k, t }: Site): void {
  for (let i = -5; i <= 5; i++) {
    const x = i * (10 / 11)
    for (const y of [1.2, 3, 4.8]) {
      for (const side of sides) k.box('metal', x + side * 0.29, y - 0.055, -0.6, 0.11, 0.11, 0.11, 0xe1c698)
    }
  }
  for (const side of sides) {
    for (const x of [0.13, 4.65]) k.box('metal', side * x, 0, -0.67, 0.19, 5.29, 0.14, iron)
    for (const y of [1.2, 3, 4.8]) {
      k.box('metal', side * 4.6, y - 0.275, -0.58, 0.43, 0.55, 0.16, 0x957554, edge)
    }
    k.at(side * 0.79, 2.24, -0.67, 0, () => {
      k.plate('metal', [[-0.24, 0], [0, -0.35], [0.24, 0], [0, 0.35]], 0, 0.12, iron)
      const ring = Array.from({length: 13}, (_, i) => {
        const a = i * Math.PI / 6
        return [0.21 * Math.cos(a), -0.21 + 0.21 * Math.sin(a), 0.13] as const
      })
      k.bar('metal', ring, 0.068, 0.068, t.metal)
      k.box('metal', 0, -0.075, 0.1, 0.16, 0.15, 0.19, 0xe4be7c)
    })
  }
}
