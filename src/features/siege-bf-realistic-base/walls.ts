import { banner, mix, type Site } from '../../bases/city-details/modular-buildings/fittings.ts'
import type { FactionId } from '../../bases/core/index.ts'
import { LAYOUT } from '../../bases/layout/index.ts'
import { WORLD } from '../../bases/integration/stage3/siege-world.ts'

const sides = [-1, 1]
const trim = { under: true, flat: true }
const dark = 0x171619

// Dark recess behind splayed cheeks, a lintel and a sloping sill.
function slit({ k, t }: Site, x: number, y: number, z: number): void {
  k.box('stone', x, y, z, 0.43, 1.19, 0.12, dark, trim)
  for (const e of sides) {
    k.at(x + e * 0.26, y, z + 0.09, -e * 0.32, () =>
      k.box('stone', 0, 0, 0, 0.29, 1.2, 0.27, t.stoneDark, trim))
    k.box('stone', x, y + (e > 0 ? 1.17 : -0.16), z + 0.06, 0.92, 0.19, 0.41, t.stone, trim)
  }
  k.box('stone', x, y + 0.72, z + 0.24, 0.63, 0.13, 0.042, dark, trim)
}

function chipped({ k, t, r }: Site, x: number, y: number, z: number, height: number): void {
  const chip = r() < 0.29 ? 0.17 + 0.18 * r() : 0.04
  const h = y + height + r() * 0.09
  k.plate('stone', [[x - 0.58, y], [x + 0.58, y], [x + 0.58, h - chip],
    [x + 0.55 - chip, h], [x - 0.48, h - 0.04], [x - 0.58, h - 0.11]], z, 0.78,
    mix(t.stoneDark, t.stone, 0.35 + r() * 0.65))
}

/** A single breakable stretch in its own frame. Leave the hanging cloth and the walk clear. */
export function curtain(s: Site, length: number, middle: number, faction: FactionId): void {
  const { k, t } = s
  const y = LAYOUT.wallHeight
  const m = WORLD.merlon
  const count = Math.round(length / (m.w + m.gap))
  k.box('stone', 0, y - 0.58, 0.04, length, 0.19, 0.35, t.stone, trim)
  k.box('stone', 0, y, -0.27, length, 0.22, 0.79, t.stoneDark, trim)
  for (let i = 0; i < count; i++) {
    const x = ((i + 0.5) / count - 0.5) * length
    const at = Math.abs(middle - x)
    if (Math.abs(at - 9) < 2.5 || Math.abs(at - 24) < 2.5 || at > 36) continue
    chipped(s, x, y + 0.83, -0.33, 0.29)
    k.box('stone', x, y - 1.02, 0.095, 0.36, 0.48, 0.29, t.stoneDark, trim)
    k.box('stone', x, y - 0.78, 0.14, 0.53, 0.21, 0.4, t.stone, trim)
  }
  // Piers occupy narrow strips on the standing section. The two inner
  // positions flank the stair landings, without crossing the front banners.
  const at = Math.abs(middle)
  const pier = at < 12 ? 13.1 : at < 25 ? 19.99 : 34.2
  const x = middle - Math.sign(middle) * pier
  const w = faction === 'stone' ? 1.58 : 1.12
  k.box('stone', x, -0.7, 0.17, w, 7.15, 0.49, t.stone, trim)
  for (const h of [0.36, 2.1, 5.96]) k.box('stone', x, h, 0.19, w + 0.19, 0.31, 0.58, t.stoneDark, trim)
  if (faction === 'tide') {
    k.box('stone', x, 0.32, 0.5, 0.54, 5.89, 0.09, 0x245378, trim)
    k.box('stone', x, 0.37, 0.57, 0.31, 5.78, 0.065, 0x8aeaff, trim)
    for (const e of sides) k.box('stone', x + e * 0.31, 0.35, 0.54, 0.12, 5.91, 0.18, t.stone, trim)
  } else slit(s, x, 3.67, 0.44)
}

function beacon({ k }: Site, x: number, y: number, z: number): void {
  k.lathe('metal', x, y, z, [[0.13, 0], [0.15, 0.21], [0.46, 0.53], [0.49, 0.66], [0, 0.66]], 8, 0x875337)
  k.lathe('glow', x, y + 0.63, z, [[0.34, 0], [0.3, 0.37], [0.14, 0.66], [0, 1.17]], 7, 0xff611a)
  for (const e of sides) k.lathe('glow', x + e * 0.22, y + 0.64, z, [[0.14, 0], [0, 0.66]], 6, 0xffce61)
}

/** On the four existing corner drums. The cannon platforms get only low
 * additions so that the machines and soldiers stay visible above them. */
export function crown(s: Site, faction: FactionId, corner: boolean, y: number): void {
  const { k, t } = s
  const ring = corner ? 12 : 14
  if (corner) k.lathe('stone', 0, y, 0, [[2.75, -5.3], [2.68, -0.5], [0, -0.5]], ring, t.stone)
  k.lathe('stone', 0, y, 0, [[2.64, -1.25], [2.9, -1.12], [2.9, -0.93],
    [3.24, -0.45], [3.24, -0.08], [3.34, -0.07], [3.34, 0.16], [corner ? 0 : 2.68, 0.16]], ring, t.stoneDark)
  const battlements = corner && faction === 'stone'
  const n = corner ? 10 : 9
  for (let i = 0; i < n; i++) {
    k.at(0, 0, 0, i * Math.PI * 2 / n, () => {
      if (battlements || !corner) chipped(s, 0, y + 0.1, 2.96, corner ? 1.24 : 0.84)
      k.box('stone', 0, y - 1.57, 2.84, 0.48, 1.09, 0.57, t.stone, trim)
    })
  }
  if (corner && !battlements) {
    k.lathe('wood', 0, y, 0, [[2.41, 0], [2.41, 1.49], [3.52, 1.55]], 12, t.joinery)
    for (let i = 0; i < 12; i++) k.at(0, y, 0, i * Math.PI / 6, () => {
      k.box('wood', 0, 0.1, 2.5, 0.22, 1.51, 0.28, t.timber)
      k.box('wood', 0, 0.39, 2.41, 0.91, 0.85, 0.07, dark)
    })
    k.lathe('roof', 0, y, 0, [[3.6, 1.45], [3.62, 1.64], [2.58, 2.16], [0.21, 5.64]], 16, t.roof)
    k.lathe('metal', 0, y, 0, [[0.28, 5.43], [0.24, 5.8], [0.1, 6.01], [0, 6.9]], 8, t.metal)
  }
  if (faction === 'flame') for (const e of sides) beacon(s, e * 2.27, y + 0.15, -1.21)
  if (faction === 'gale') k.at(0, y - 0.27, -3.18, Math.PI, () => banner(s, 0, 0, 1.45, 4.33))
}

export function drum(s: Site, corner: boolean, y: number): void {
  const { k, t } = s
  for (const h of [1.06, 6.24, y - 4.56]) {
    const radius = corner ? 3 - 0.034 * Math.min(h, 8) : 3.1 - 0.037 * h
    k.lathe('stone', 0, h, 0, [[radius - 0.08, 0], [radius + 0.14, 0.11], [radius + 0.14, 0.34], [radius - 0.08, 0.43]], corner ? 12 : 14, t.stoneDark)
  }
  for (let i = 0; i < (corner ? 8 : 3); i++) {
    k.at(0, 0, 0, Math.PI + (i - 1) * Math.PI / (corner ? 4 : 5), () => {
      slit(s, 0, y - 3.67, corner ? 2.72 : 2.89)
      if (!corner) slit(s, 0, 3.12, 3.01)
    })
  }
}

// High passage from the rear of the actual keep to the back walk.
export function passage({ k, t }: Site, depth: number): void {
  k.box('stone', 0, 6.53, depth / 2, 3.1, 0.51, depth, t.stoneDark, { under: true })
  for (const e of sides) {
    const x = e * 1.35
    k.box('stone', x, 7, depth / 2, 0.39, 0.78, depth, t.stone)
    for (let i = 0; i < 4; i++) {
      k.box('stone', x, 7.76, (i + 0.5) * depth / 4, 0.45, 0.32, depth / 6, t.stoneDark)
    }
    k.bar('stone', [[x, 4.51, 0], [x, 6.69, depth / 2], [x, 4.51, depth]], 0.45, 0.46, t.stone)
  }
}
