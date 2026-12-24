// The Tide city's buildings: ice-carved walls and towers, the War Gate, the Citadel, houses, workshop and stalls.
import { makeRng, type Rng } from '../../core/index.ts'
import type { Point, Rect, Solid } from '../../layout/index.ts'
import type { TideTheme } from './config.ts'
import { Builder, block, drum, hexa, pillow, slab, snowRoll, solid, type P3 } from './geo.ts'
import { solidRect, type HouseSpot, type TidePlan } from './plan.ts'

/** What the buildings hand on to the rest of the city. */
export interface Fittings {
  /** Bowls of blue fire up on the buildings. */
  beacons: { x: number; y: number; z: number; size: number }[]
}

const BAND = 0xe4f4ff

interface Ctx {
  b: Builder
  rnd: Rng
  theme: TideTheme
  /** Icicles a metre of eave. */
  drip: number
}

export function context(theme: TideTheme, salt: number): Ctx {
  const rnd = makeRng(theme.seed * 101 + salt)
  return { b: new Builder(makeRng(theme.seed * 57 + salt)), rnd, theme, drip: theme.icicles * (theme.quality === 'phone' ? 1.7 : 3.4) }
}

/** Snow only where the city has any. */
function lie(c: Ctx, w: number, d: number, h: number, x: number, y: number, z: number): void {
  const k = c.theme.snow
  if (k > 0.05) c.b.add('snow', pillow(w, d, h * (0.4 + k), c.rnd), x, y, z)
}

function roll(c: Ctx, a: P3, b: P3, r: number): void {
  const k = c.theme.snow
  if (k > 0.05) c.b.add('snow', snowRoll(a, b, r * (0.45 + k * 0.8), c.rnd))
}

/** A window on a wall that looks along +z at `z`: stone surround, sunken glowing panes, bars, a snowed sill. */
function window(c: Ctx, x: number, y: number, z: number, w: number, h: number, look: 'plain' | 'shutters' | 'lancet'): void {
  const { b } = c
  const j = 0.13
  const out = 0.13
  b.add('glass', slab(w, h, 0.04), x, y, z)
  for (const s of [-1, 1]) b.add('stone', slab(j, h, out), x + s * (w / 2 + j / 2), y, z + out / 2)
  b.add('stone', block(w + j * 3.4, 0.13, 0.27, 0.02), x, y - 0.13, z + 0.12)
  lie(c, w + j * 2.6, 0.2, 0.08, x, y, z + 0.16)
  if (look === 'lancet') {
    const top = w * 0.95
    const tri = (r: number, z0: number, z1: number): void => {
      const f: P3[] = [[-r, 0, z0], [r, 0, z0], [0, (top * r) / (w / 2), z0]]
      b.add('glass', hexa(f, f.map((p) => [p[0], p[1], z1] as const)), x, y + h, z)
    }
    tri(w / 2, 0, 0.02)
    for (const s of [-1, 1]) {
      const foot: P3[] = [[s * (w / 2), 0, 0], [s * (w / 2 + j), 0, 0], [0, top + j * 1.9, 0], [0, top, 0]]
      b.add('stone', hexa(foot, foot.map((p) => [p[0], p[1], out] as const)), x, y + h, z)
    }
    b.add('metal', slab(0.04, h + top * 0.9, 0.05), x, y, z + 0.04)
  } else {
    b.add('stone', block(w + j * 2.6, 0.2, 0.2, 0.02), x, y + h, z + 0.09)
    b.add('timber', slab(0.05, h, 0.06), x, y, z + 0.03)
  }
  const bars = Math.max(1, Math.round(h / 0.62))
  for (let i = 1; i <= bars; i++) b.add(look === 'lancet' ? 'metal' : 'timber', slab(w, 0.045, 0.05), x, y + (h * i) / (bars + 1), z + 0.03)
  if (look === 'shutters') {
    for (const s of [-1, 1]) {
      const sx = x + s * (w / 2 + j + w * 0.27)
      b.add('timber', slab(w * 0.5, h + 0.06, 0.05), sx, y - 0.02, z + 0.03)
      for (const k of [0.18, 0.76]) b.add('timber', slab(w * 0.46, 0.08, 0.03), sx, y + h * k, z + 0.07, { tint: 0xb8b8b8 })
    }
  }
  if (c.drip > 0 && c.rnd() < 0.7) b.fringe([x - w / 2, y - 0.13, z + 0.22], [x + w / 2, y - 0.13, z + 0.22], 0.22, c.drip)
}

/** A row of alternating long and short stones up an outside corner. */
function quoins(c: Ctx, x: number, z: number, sx: number, sz: number, h: number): void {
  const step = 0.46
  for (let i = 0; i * step + step < h + 0.1; i++) {
    const long = i % 2 === 0
    const w = long ? 0.62 : 0.36
    const d = long ? 0.36 : 0.62
    c.b.add('stone', slab(w, step - 0.03, d), x - sx * (w / 2 - 0.06), i * step, z - sz * (d / 2 - 0.06), { tint: long ? 0xffffff : 0xdfe9f0 })
  }
}

/** A pitched roof, its ridge along x: slates, boards, snow and icicles. `y` is the wall head. */
function gableRoof(c: Ctx, w: number, d: number, y: number, pitch: number, over: number): number {
  const { b } = c
  const run = d / 2 + over
  const rise = run * pitch
  const drop = over * pitch
  const x = w / 2 + 0.34
  const t = 0.16
  for (const s of [-1, 1]) {
    const low: P3[] = [[-x, y - drop, s * run], [x, y - drop, s * run], [x, y + rise - drop, 0], [-x, y + rise - drop, 0]]
    b.add('slate', hexa(low, low.map((p) => [p[0], p[1] + t, p[2] + s * t * 0.35] as const)))
    // Barge boards up both gables.
    for (const e of [-1, 1]) {
      const bx = e * (x + 0.03)
      const f: P3[] = [[bx, y - drop - 0.16, s * (run + 0.02)], [bx, y - drop + 0.14, s * (run + 0.02)], [bx, y + rise - drop + 0.16, 0], [bx, y + rise - drop - 0.16, 0]]
      b.add('timber', hexa(f, f.map((p) => [p[0] - e * 0.07, p[1], p[2]] as const)))
    }
    // Rafter feet under the eave.
    const n = Math.round(w / 0.75)
    for (let i = 0; i <= n; i++) b.add('timber', slab(0.09, 0.12, 0.42), -w / 2 + (i / n) * w, y - drop * 0.8 - 0.1, s * (d / 2 + over * 0.45))
    roll(c, [-x + 0.1, y - drop + t + 0.02, s * (run - 0.12)], [x - 0.1, y - drop + t + 0.02, s * (run - 0.12)], 0.13)
    if (c.drip > 0) b.fringe([-x, y - drop + 0.02, s * (run + 0.02)], [x, y - drop + 0.02, s * (run + 0.02)], 0.75, c.drip)
  }
  const ridge = y + rise - drop + t
  b.add('stone', block(x * 2 + 0.1, 0.16, 0.3, 0.05), 0, ridge - 0.09, 0, { tint: 0xc6d2dc })
  roll(c, [-x, ridge + 0.05, 0], [x, ridge + 0.05, 0], 0.2)
  // The gable walls.
  for (const s of [-1, 1]) {
    const f: P3[] = [[s * (w / 2), y, -d / 2], [s * (w / 2), y, d / 2], [s * (w / 2), y + (d / 2) * pitch, 0]]
    b.add('stone', hexa(f, f.map((p) => [p[0] - s * 0.3, p[1], p[2]] as const)))
    b.at(s * (w / 2), 0, 0, (s * Math.PI) / 2, () => window(c, 0, y + d * pitch * 0.1, 0, 0.5, 0.62, 'lancet'))
  }
  return ridge
}

/** The door of a house: carved surround with a key of ice, planks, steps, and a snowed hood. */
function doorway(c: Ctx, x: number, z: number, w: number, h: number, hood: boolean): void {
  const { b } = c
  b.add('timber', slab(w, h, 0.08), x, 0.24, z + 0.02, { tint: 0xa9b4c4 })
  for (const k of [0.22, 0.74]) b.add('metal', slab(w * 0.86, 0.07, 0.03), x - w * 0.05, 0.24 + h * k, z + 0.075)
  b.add('metal', drum(6, 0.045, 0.045, 0.09), x + w * 0.34, 0.24 + h * 0.46, z + 0.09)
  for (const s of [-1, 1]) for (let i = 0; i < 4; i++) b.add('stone', block(i % 2 ? 0.2 : 0.28, h / 4 - 0.02, 0.2, 0.025), x + s * (w / 2 + 0.12), 0.24 + (i * h) / 4, z + 0.08)
  b.add('stone', block(w + 0.62, 0.28, 0.24, 0.03), x, 0.24 + h, z + 0.09)
  b.add('ice', block(0.24, 0.36, 0.3, 0.04, 1.25), x, 0.2 + h, z + 0.1, { tint: BAND })
  b.add('stone', block(w + 0.9, 0.12, 0.95, 0.03), x, 0, z + 0.46)
  b.add('stone', block(w + 0.5, 0.12, 0.5, 0.03), x, 0.12, z + 0.26)
  // The hood, on two brackets; under a low eave there is no room for one, or need.
  if (!hood) return
  const y = 0.24 + h + 0.42
  const f: P3[] = [[-w / 2 - 0.42, y, 0.85], [w / 2 + 0.42, y, 0.85], [w / 2 + 0.42, y + 0.5, 0], [-w / 2 - 0.42, y + 0.5, 0]]
  b.add('slate', hexa(f, f.map((p) => [p[0], p[1] + 0.09, p[2]] as const)), x, 0, z)
  roll(c, [x - w / 2 - 0.36, y + 0.13, z + 0.76], [x + w / 2 + 0.36, y + 0.13, z + 0.76], 0.09)
  for (const s of [-1, 1]) {
    const k: P3[] = [[-0.05, y - 0.5, 0], [-0.05, y - 0.38, 0], [-0.05, y + 0.05, 0.72], [-0.05, y - 0.06, 0.72]]
    b.add('timber', hexa(k, k.map((p) => [0.05, p[1], p[2]] as const)), x + s * (w / 2 + 0.26), 0, z)
  }
  if (c.drip > 0) b.fringe([x - w / 2 - 0.4, y, z + 0.86], [x + w / 2 + 0.4, y, z + 0.86], 0.35, c.drip)
}

function chimney(c: Ctx, x: number, y: number, z: number, h: number, w: number): void {
  c.b.add('stone', block(w, h, w, 0.04, 0.94), x, y, z)
  c.b.add('stone', block(w + 0.18, 0.16, w + 0.18, 0.04), x, y + h - 0.2, z)
  for (const s of [-1, 1]) c.b.add('stone', drum(8, 0.11, 0.09, 0.34), x + s * w * 0.22, y + h - 0.05, z, { tint: 0x9aa4ae })
  lie(c, w * 0.95, w * 0.95, 0.09, x, y + h - 0.02, z)
}

function house(c: Ctx, h: HouseSpot): void {
  const rnd = makeRng(h.seed)
  const inner: Ctx = { ...c, rnd }
  const { b } = c
  const { width: w, depth: d } = h
  const pitch = 1.05 + rnd() * 0.25
  const g = h.storeys > 1 ? 2.75 : 3
  b.at(h.x, 0, h.z, h.yaw, () => {
    const tone = [0xffffff, 0xe9f0f5, 0xf4ece4][Math.floor(rnd() * 3)]
    b.add('stone', block(w + 0.24, 0.5, d + 0.24, 0.06), 0, 0, 0, { tint: 0xb9c6d0 })
    b.add('stone', slab(w, g, d), 0, 0, 0, { tint: tone })
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) quoins(inner, (sx * w) / 2, (sz * d) / 2, sx, sz, g)

    const left = rnd() < 0.5 ? -1 : 1
    doorway(inner, left * w * 0.24, d / 2, 0.98, 2.02, h.storeys > 1)
    window(inner, -left * w * 0.22, 1.05, d / 2, 1.05, 1.15, 'shutters')
    for (const s of [-1, 1]) b.at((s * w) / 2, 0, 0, (s * Math.PI) / 2, () => window(inner, 0, 1.1, 0, 0.8, 1.05, 'plain'))
    b.at(0, 0, -d / 2, Math.PI, () => window(inner, 0.6, 1.1, 0, 0.85, 1, 'plain'))

    let y = g
    let uw = w
    let ud = d
    for (let i = 1; i < h.storeys; i++) {
      // Each floor steps out over the one below on a carved band and beam ends.
      b.add('ice', block(uw + 0.3, 0.2, ud + 0.3, 0.05), 0, y - 0.1, 0, { tint: BAND })
      uw += 0.24
      ud += 0.3
      const n = Math.round(uw / 0.85)
      for (let k = 0; k <= n; k++) for (const s of [-1, 1]) b.add('timber', slab(0.13, 0.15, 0.3), -uw / 2 + 0.1 + (k / n) * (uw - 0.2), y - 0.24, s * (ud / 2 - 0.08))
      const f = 2.45
      // Lime render between the timbers: the snow's soft grain in a duller colour.
      b.add('snow', slab(uw, f, ud), 0, y + 0.08, 0, { tint: 0xb3aea4 })
      timberFrame(inner, uw, ud, y + 0.08, f)
      for (const s of [-1, 1]) window(inner, s * uw * 0.25, y + 0.88, ud / 2, 0.78, 1.05, i % 2 ? 'shutters' : 'plain')
      for (const s of [-1, 1]) b.at((s * uw) / 2, 0, 0, (s * Math.PI) / 2, () => window(inner, 0, y + 0.9, 0, 0.72, 0.95, 'plain'))
      b.at(0, 0, -ud / 2, Math.PI, () => window(inner, -uw * 0.22, y + 0.9, 0, 0.72, 0.95, 'plain'))
      y += f + 0.08
    }
    b.add('ice', block(uw + 0.16, 0.16, ud + 0.16, 0.04), 0, y - 0.12, 0, { tint: BAND })
    const ridge = gableRoof(inner, uw, ud, y, pitch, 0.42)
    chimney(inner, -left * uw * 0.3, y + 0.4, -ud * 0.2, ridge - y + 0.5, 0.66)
    if (rnd() < 0.6) dormer(inner, left * uw * 0.18, y + 0.15, ud / 2 - 0.35, pitch)
    if (c.theme.spires > 0) b.sprout((rnd() < 0.5 ? -1 : 1) * (uw / 2 + 0.2), ridge - 0.12, 0, 0.75 + rnd() * 0.4, 3, 0.09)
  })
}

/** Dark posts, rails and braces proud of an upper floor. */
function timberFrame(c: Ctx, w: number, d: number, y: number, h: number): void {
  const side = (len: number): void => {
    for (const k of [0, h - 0.17]) c.b.add('timber', slab(len + 0.1, 0.17, 0.09), 0, y + k, 0.02)
    c.b.add('timber', slab(len, 0.12, 0.08), 0, y + 0.66, 0.02)
    for (const t of [-0.5, 0, 0.5]) c.b.add('timber', slab(0.17, h, 0.1), t * (len - 0.14), y, 0.02)
    for (const s of [-1, 1]) {
      const x0 = s * (len / 2 - 0.16)
      const f: P3[] = [[x0, y + 0.14, 0], [x0 - s * 0.16, y + 0.14, 0], [x0 - s * 0.72, y + 0.66, 0], [x0 - s * 0.56, y + 0.66, 0]]
      c.b.add('timber', hexa(f, f.map((p) => [p[0], p[1], 0.06] as const)))
    }
  }
  for (let q = 0; q < 4; q++) {
    const a = (q * Math.PI) / 2
    const out = q % 2 ? w / 2 : d / 2
    c.b.at(Math.sin(a) * out, 0, Math.cos(a) * out, a, () => side(q % 2 ? d : w))
  }
}

function dormer(c: Ctx, x: number, y: number, z: number, pitch: number): void {
  const { b } = c
  const w = 1.15
  const h = 0.95
  const back = 1.5
  b.add('stone', slab(w, h, back), x, y, z - back / 2)
  window(c, x, y + 0.2, z, 0.6, 0.6, 'plain')
  const top = y + h
  const rise = (w / 2 + 0.2) * pitch * 0.85
  const face: P3[] = [[-w / 2, top, 0], [w / 2, top, 0], [0, top + rise * 0.8, 0]]
  b.add('stone', hexa(face, face.map((p) => [p[0], p[1], -back] as const)), x, 0, z)
  for (const s of [-1, 1]) {
    const f: P3[] = [[0, top + rise - 0.06, 0.22], [0, top + rise - 0.06, -back], [s * (w / 2 + 0.2), top - 0.06, -back], [s * (w / 2 + 0.2), top - 0.06, 0.22]]
    b.add('slate', hexa(f, f.map((p) => [p[0], p[1] + 0.1, p[2]] as const)), x, 0, z)
    if (c.drip > 0) b.fringe([x + s * (w / 2 + 0.2), top - 0.04, z - back * 0.6], [x + s * (w / 2 + 0.2), top - 0.04, z + 0.2], 0.3, c.drip)
  }
  roll(c, [x, top + rise + 0.04, z - back], [x, top + rise + 0.04, z + 0.2], 0.12)
}

export function buildHouses(theme: TideTheme, plan: TidePlan): Builder {
  const c = context(theme, 3)
  for (const h of plan.houses) house(c, h)
  for (const e of plan.empty) {
    lie(c, 5.4, 5, 0.85, e.x, 0, e.z)
    // A footing somebody has started on, half buried.
    for (const s of [-1, 1]) c.b.add('stone', block(4.4, 0.5, 0.4, 0.05), e.x, 0, e.z + s * 1.9)
  }
  const smithy = plan.layout.solids.find((s) => s.id === 'smithy')
  if (smithy) workshop(c, solidRect(smithy))
  return c.b
}

/** The smiths' hall: the layout's own footprint and height, its door on the side the street comes in by. */
function workshop(c: Ctx, r: Rect): void {
  const x = (r.minX + r.maxX) / 2
  const z = (r.minZ + r.maxZ) / 2
  const depth = r.maxX - r.minX - 0.5
  const w = r.maxZ - r.minZ - 0.5
  const { b } = c
  // Its front looks at the plaza.
  b.at(x, 0, z, x > 0 ? -Math.PI / 2 : Math.PI / 2, () => {
    const h = 3.6
    b.add('stone', block(w + 0.3, 0.6, depth + 0.3, 0.06), 0, 0, 0, { tint: 0xb9c6d0 })
    b.add('stone', slab(w, h, depth))
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) quoins(c, (sx * w) / 2, (sz * depth) / 2, sx, sz, h)
    doorway(c, 0, depth / 2, 1.7, 2.4, false)
    for (const s of [-1, 1]) window(c, s * w * 0.32, 1.1, depth / 2, 1.3, 1.4, 'shutters')
    for (const s of [-1, 1]) b.at((s * w) / 2, 0, 0, (s * Math.PI) / 2, () => { for (const k of [-1, 1]) window(c, k * depth * 0.24, 1.2, 0, 0.9, 1.3, 'plain') })
    b.add('ice', block(w + 0.2, 0.2, depth + 0.2, 0.05), 0, h - 0.18, 0, { tint: BAND })
    const ridge = gableRoof(c, w, depth, h, 0.72, 0.4)
    for (const s of [-1, 1]) chimney(c, s * w * 0.3, h + 0.5, -depth * 0.2, ridge - h + 1.2, 1.05)
  })
}

/** One straight run of the city wall, inside the layout's own strip. */
function wallRun(c: Ctx, r: Rect, height: number, inward: Point, merlons: Merlon[]): void {
  const { b } = c
  const alongX = r.maxX - r.minX > r.maxZ - r.minZ
  const len = alongX ? r.maxX - r.minX : r.maxZ - r.minZ
  const thick = alongX ? r.maxZ - r.minZ : r.maxX - r.minX
  const yaw = Math.atan2(-inward.x, -inward.z)
  b.at((r.minX + r.maxX) / 2, 0, (r.minZ + r.maxZ) / 2, yaw, () => {
    // Local +z looks out of the city.
    const bays = Math.max(1, Math.round(len / 7.6))
    const bay = len / bays
    b.add('stone', block(len, 0.95, thick, 0.08), 0, 0, 0, { tint: 0xb4c3ce })
    for (let i = 0; i < bays; i++) {
      const x = -len / 2 + (i + 0.5) * bay
      b.add('stone', slab(bay, height - 0.9, thick - 0.36), x, 0.9, 0, { tint: i % 2 ? 0xf2f7fa : 0xffffff })
      for (const s of [-1, 1]) {
        const z = s * (thick / 2 - 0.04)
        // A sunken panel of clear ice between the piers, under a pointed head.
        const w = bay * 0.46
        const f = z - s * 0.12
        const panel: P3[] = [[-w / 2, 1.7, f], [w / 2, 1.7, f], [w / 2, height - 3, f], [0, height - 2.1, f], [-w / 2, height - 3, f]]
        b.add('ice', hexa(panel, panel.map((p) => [p[0], p[1], p[2] - s * 0.1] as const)), x, 0, 0)
        b.add('stone', block(w + 0.5, 0.2, 0.2, 0.04), x, 1.52, z - s * 0.08)
        lie(c, w + 0.3, 0.2, 0.09, x, 1.72, z - s * 0.06)
        for (const e of [-1, 1]) {
          b.add('stone', slab(0.2, height - 4.6, 0.16), x + e * (w / 2 + 0.1), 1.7, z - s * 0.08)
          const h: P3[] = [[e * (w / 2), height - 3, 0], [e * (w / 2 + 0.2), height - 2.95, 0], [0, height - 1.85, 0], [0, height - 2.1, 0]]
          b.add('stone', hexa(h, h.map((p) => [p[0], p[1], s * 0.16] as const)), x, 0, z - s * 0.16)
        }
        if (c.drip > 0) b.fringe([x - bay / 2, height - 1.18, z], [x + bay / 2, height - 1.18, z], 0.7, c.drip * 0.8)
        // Now and then a whole sheet of seep has frozen on the way down.
        if (c.drip > 0 && c.rnd() < 0.4) {
          const at = x + (c.rnd() - 0.5) * bay * 0.7
          for (let k = 0; k < 7; k++) b.hang(at + (k - 3) * 0.2, height - 1.15, z - s * 0.04, (0.35 + c.rnd() * 0.5) * (height - 1.4), 1.1)
        }
      }
    }
    for (let i = 0; i <= bays; i++) {
      const x = Math.max(-len / 2 + 0.5, Math.min(len / 2 - 0.5, -len / 2 + i * bay))
      b.add('stone', block(1, height - 1.1, thick, 0.07, 0.99), x, 0, 0, { tint: 0xe3ebf1 })
      b.add('stone', block(1.25, 0.8, thick + 0.02, 0.07), x, 0, 0, { tint: 0xb4c3ce })
    }
    b.add('ice', block(len, 0.3, thick + 0.06, 0.07), 0, height - 1.15, 0, { tint: BAND })
    b.add('stone', block(len, 0.85, thick, 0.06), 0, height - 0.85, 0)
    b.add('stone', block(len, 0.8, 0.5, 0.05), 0, height, thick / 2 - 0.25)
    b.add('stone', block(len, 0.35, 0.3, 0.05), 0, height, -thick / 2 + 0.15)
    lie(c, len, thick - 0.9, 0.16, 0, height - 0.02, -0.1)
    const n = Math.round(len / 1.7)
    for (let i = 0; i < n; i++) {
      const lx = -len / 2 + ((i + 0.5) * len) / n
      const cos = Math.cos(yaw)
      const sin = Math.sin(yaw)
      const lz = thick / 2 - 0.25
      merlons.push({ x: (r.minX + r.maxX) / 2 + lx * cos + lz * sin, y: height + 0.76, z: (r.minZ + r.maxZ) / 2 - lx * sin + lz * cos, yaw, size: 1 })
    }
  })
}

export interface Merlon {
  x: number
  y: number
  z: number
  yaw: number
  size: number
}

/** A round-the-corner tower: eight-sided, corbelled out at the top, crowned with ice. */
function cornerTower(c: Ctx, x: number, z: number, height: number, merlons: Merlon[], f: Fittings): void {
  const { b } = c
  const r = 3
  const top = height + 3
  b.at(x, 0, z, 0, () => {
    b.add('stone', drum(8, r + 0.35, r + 0.1, 1.3), 0, 0, 0, { tint: 0xb4c3ce })
    b.add('stone', drum(8, r, r * 0.93, top - 1), 0, 1, 0)
    for (const y of [height * 0.55, top - 1.1]) b.add('ice', drum(8, r * 1.02, r * 1.02, 0.3), 0, y, 0, { tint: BAND })
    b.add('stone', drum(8, r * 0.95, r * 1.16, 0.8), 0, top - 0.8, 0, { tint: 0xd5e0e8 })
    b.add('stone', drum(8, r * 1.16, r * 1.16, 0.7), 0, top, 0)
    lie(c, r * 1.7, r * 1.7, 0.4, 0, top + 0.66, 0)
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2
      const out = r * 1.16 * Math.cos(Math.PI / 8)
      merlons.push({ x: x + Math.sin(a) * (out - 0.25), y: top + 0.66, z: z + Math.cos(a) * (out - 0.25), yaw: a, size: 1.05 })
      b.at(Math.sin(a) * r * 0.885, 0, Math.cos(a) * r * 0.885, a, () => {
        if (i % 2 === 0) window(c, 0, top - 3.6, 0, 0.42, 1.25, 'lancet')
        if (c.drip > 0) b.fringe([-1.1, top - 0.02, r * 0.19], [1.1, top - 0.02, r * 0.19], 0.8, c.drip)
      })
    }
    if (c.theme.spires > 0) b.sprout(0, top + 0.5, 0, (4.2 + c.theme.spec.crown * 0.35) * (0.5 + 0.5 * c.theme.spires), c.theme.spec.crown, 1.05)
    else f.beacons.push({ x, y: top + 1.1, z, size: 1.7 })
  })
}

export function buildWalls(theme: TideTheme, plan: TidePlan, f: Fittings): { b: Builder; merlons: Merlon[] } {
  const c = context(theme, 1)
  const merlons: Merlon[] = []
  const { walls } = plan.layout
  const h = theme.spec.wallHeight
  const inward: Record<string, Point> = { back: { x: 0, z: 1 }, left: { x: 1, z: 0 }, right: { x: -1, z: 0 } }
  for (const s of walls.segments) {
    wallRun(c, solidRect({ ...s, zone: 'war-gate', height: h }), h, inward[s.id] ?? { x: 0, z: -1 }, merlons)
  }
  const o = walls.outer
  const t = walls.thickness / 2
  for (const x of [o.minX + t, o.maxX - t]) for (const z of [o.minZ + t, o.maxZ - t]) cornerTower(c, x, z, h, merlons, f)
  return { b: c.b, merlons: merlons.filter((m) => !(Math.abs(m.x) < 8.6 && m.z > 30) && !nearCorner(m, o, h)) }
}

/** Merlons of a run that would stand inside a corner tower. */
function nearCorner(m: Merlon, o: Rect, h: number): boolean {
  if (m.y > h + 2) return false
  return Math.min(Math.abs(m.x - o.minX), Math.abs(m.x - o.maxX)) < 4.6 && Math.min(Math.abs(m.z - o.minZ), Math.abs(m.z - o.maxZ)) < 4.6
}

/** The War Gate: two towers, an arch of stone and ice between piers, and a raised portcullis of iron. */
export function buildGate(theme: TideTheme, plan: TidePlan, f: Fittings): { b: Builder; merlons: Merlon[] } {
  const c = context(theme, 2)
  const { b } = c
  const merlons: Merlon[] = []
  const gate = plan.layout.walls.gateOpening
  const zMid = (gate.minZ + gate.maxZ) / 2
  const thick = gate.maxZ - gate.minZ
  const half = gate.maxX
  const h = theme.spec.wallHeight
  const top = h + 2.2
  const spring = 3.6
  const crown = 6.3

  // Piers over the wall ends.
  for (const s of [-1, 1]) {
    b.add('stone', block(3.4, top, thick + 0.5, 0.1), s * (half + 1.7), 0, zMid)
    b.add('stone', block(3.7, 1.2, thick + 0.8, 0.1), s * (half + 1.85), 0, zMid, { tint: 0xb4c3ce })
    b.add('ice', block(3.6, 0.32, thick + 0.7, 0.08), s * (half + 1.7), h - 1.15, zMid, { tint: BAND })
  }
  // The arch: wedges of the wall above the curve, then the ring stones, every other one of ice.
  const n = 14
  const curve = (i: number, grow = 0): [number, number] => {
    const a = Math.PI * (1 - i / n)
    return [Math.cos(a) * (half + grow), spring + Math.sin(a) * (crown - spring + grow)]
  }
  for (let i = 0; i < n; i++) {
    const [x0, y0] = curve(i)
    const [x1, y1] = curve(i + 1)
    const wedge: P3[] = [[x0, y0, -thick / 2], [x1, y1, -thick / 2], [x1, top, -thick / 2], [x0, top, -thick / 2]]
    b.add('stone', hexa(wedge, wedge.map((p) => [p[0], p[1], thick / 2] as const)), 0, 0, zMid)
    const [u0, v0] = curve(i, 0.75)
    const [u1, v1] = curve(i + 1, 0.75)
    for (const s of [-1, 1]) {
      const z = s * (thick / 2)
      const ring: P3[] = [[x0, y0, z], [x1, y1, z], [u1, v1, z], [u0, v0, z]]
      b.add(i % 2 ? 'stone' : 'ice', hexa(ring, ring.map((p) => [p[0], p[1], p[2] + s * (i % 2 ? 0.16 : 0.24)] as const)), 0, 0, zMid, { tint: i % 2 ? 0xe3ebf1 : BAND })
    }
    if (c.drip > 0) for (const s of [-1, 1]) b.fringe([x0, y0 + 0.04, zMid + s * (thick / 2 + 0.08)], [x1, y1 + 0.04, zMid + s * (thick / 2 + 0.08)], 0.8, c.drip)
  }
  // The faction's sign over the arch: three rising crests cut in ice on a dark roundel.
  for (const s of [-1, 1]) {
    b.at(0, 0, zMid + s * (thick / 2 + 0.02), s > 0 ? 0 : Math.PI, () => {
      const y = (crown + 0.75 + top) / 2 + 0.05
      const r = Math.min(1, (top - crown - 0.8) / 2)
      const disc = Array.from({ length: 16 }, (_, i): P3 => [Math.sin((i / 16) * Math.PI * 2) * r, y + Math.cos((i / 16) * Math.PI * 2) * r, 0])
      b.add('metal', hexa(disc, disc.map((p) => [p[0], p[1], 0.14] as const)))
      for (let k = -1; k <= 1; k++) crest(b, k * r * 0.42, y - r * 0.45, 0.14, r * (k === 0 ? 1.05 : 0.7))
    })
  }
  b.add('stone', block(half * 2 + 7.2, 0.4, thick + 0.9, 0.08), 0, top - 0.2, zMid, { tint: 0xd5e0e8 })
  b.add('stone', block(half * 2 + 7, 0.7, 0.5, 0.05), 0, top + 0.1, gate.maxZ + 0.1)
  lie(c, half * 2 + 6.6, thick, 0.2, 0, top + 0.18, zMid)
  if (c.drip > 0) b.fringe([-half - 3.5, top - 0.16, gate.maxZ + 0.42], [half + 3.5, top - 0.16, gate.maxZ + 0.42], 0.9, c.drip)
  for (let i = 0; i < 9; i++) merlons.push({ x: (i - 4) * 1.9, y: top + 0.76, z: gate.maxZ + 0.1, yaw: 0, size: 1.1 })

  // Portcullis, drawn up so its teeth show under the crown of the arch.
  for (let i = -9; i <= 9; i++) {
    const x = i * 0.5
    const over = spring + Math.sqrt(Math.max(0, 1 - (x / half) ** 2)) * (crown - spring)
    const foot = Math.max(4.75, 0)
    if (over - foot < 0.2) continue
    b.add('metal', slab(0.12, over - foot + 0.3, 0.12), x, foot, zMid)
    b.add('metal', drum(4, 0.01, 0.1, 0.34), x, foot - 0.32, zMid)
  }
  b.add('metal', slab(7.6, 0.14, 0.18), 0, 5.05, zMid)

  for (const t of plan.layout.solids.filter((s) => s.id.startsWith('gate-tower'))) gateTower(c, t, merlons, f)
  return { b, merlons }
}

/** One breaking crest of the Tide sign, foot at (x, y). */
function crest(b: Builder, x: number, y: number, z: number, s: number): void {
  const f: P3[] = [[-0.16 * s, 0, 0], [0.16 * s, 0, 0], [0.2 * s, 0.42 * s, 0], [0.02 * s, 0.95 * s, 0], [-0.1 * s, 0.5 * s, 0]]
  b.add('ice', hexa(f, f.map((p) => [p[0] * 0.75, p[1], 0.1] as const)), x, y, z, { tint: BAND })
}

function gateTower(c: Ctx, s: Solid, merlons: Merlon[], f: Fittings): void {
  const r = solidRect(s)
  const x = (r.minX + r.maxX) / 2
  const z = (r.minZ + r.maxZ) / 2
  const w = r.maxX - r.minX
  const d = r.maxZ - r.minZ
  const h = Math.max(s.height, c.theme.spec.wallHeight + 1.6)
  const { b } = c
  b.at(x, 0, z, 0, () => {
    b.add('stone', block(w, 1.1, d, 0.08), 0, 0, 0, { tint: 0xb4c3ce })
    b.add('stone', slab(w - 0.3, h - 1, d - 0.3), 0, 1, 0)
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.add('stone', block(0.55, h - 1.6, 0.55, 0.06), sx * (w / 2 - 0.28), 1, sz * (d / 2 - 0.28), { tint: 0xe3ebf1 })
    b.add('ice', block(w - 0.1, 0.28, d - 0.1, 0.06), 0, h * 0.5, 0, { tint: BAND })
    b.add('stone', block(w + 0.7, 0.9, d + 0.7, 0.3), 0, h - 0.7, 0, { tint: 0xd5e0e8 })
    b.add('stone', block(w + 0.7, 0.5, d + 0.7, 0.05), 0, h + 0.1, 0)
    for (const side of [-1, 1]) {
      b.at((side * (w - 0.3)) / 2, 0, 0, (side * Math.PI) / 2, () => window(c, 0, h * 0.62, 0, 0.5, 1.4, 'lancet'))
      b.at(0, 0, (side * (d - 0.3)) / 2, side > 0 ? 0 : Math.PI, () => {
        window(c, 0, h * 0.62, 0, 0.5, 1.4, 'lancet')
        if (side < 0 && c.theme.spec.banners) banner(c, 0, h * 0.5 - 0.2, 0.05, 1.05, 2.7)
      })
      if (c.drip > 0) {
        b.fringe([-w / 2 - 0.3, h - 0.45, side * (d / 2 + 0.3)], [w / 2 + 0.3, h - 0.45, side * (d / 2 + 0.3)], 0.8, c.drip)
        b.fringe([side * (w / 2 + 0.3), h - 0.45, -d / 2 - 0.3], [side * (w / 2 + 0.3), h - 0.45, d / 2 + 0.3], 0.8, c.drip)
      }
    }
    lie(c, w + 0.3, d + 0.3, 0.3, 0, h + 0.56, 0)
    b.add('metal', drum(8, 0.3, 0.75, 0.55), 0, h + 0.6, 0)
    f.beacons.push({ x, y: h + 1.1, z, size: 1.9 })
  })
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) merlons.push({ x: x + sx * (w / 2 + 0.05), y: h + 0.56, z: z + sz * (d / 2 + 0.05), yaw: 0, size: 0.8 })
}

/** A hanging banner on a wall that looks along +z: rod, folds, swallow tail and the crest. */
function banner(c: Ctx, x: number, y: number, z: number, w: number, h: number): void {
  const { b } = c
  b.add('metal', slab(w + 0.3, 0.07, 0.07), x, y, z + 0.1)
  const n = 6
  const fold = (i: number): number => z + 0.12 + 0.045 * Math.sin((i / n) * Math.PI * 3)
  for (let i = 0; i < n; i++) {
    const u0 = i / n - 0.5
    const u1 = (i + 1) / n - 0.5
    const tail = (u: number): number => y - h + (0.5 - Math.abs(u)) * 0.6
    const f: P3[] = [[x + u0 * w, tail(u0), fold(i)], [x + u1 * w, tail(u1), fold(i + 1)], [x + u1 * w, y, fold(i + 1)], [x + u0 * w, y, fold(i)]]
    b.add('cloth', hexa(f, f.map((p) => [p[0], p[1], p[2] + 0.015] as const)))
  }
  for (const k of [-1, 0, 1]) crest(b, x + k * w * 0.2, y - h * 0.55, z + 0.17, k ? 0.5 : 0.75)
}

/** The Citadel, on the layout's keep: stone cut like ice below, a crown of living ice above. */
export function buildCitadel(theme: TideTheme, plan: TidePlan, f: Fittings): Builder {
  const c = context(theme, 4)
  const { b } = c
  const keep = plan.layout.solids.find((s) => s.id === 'keep')
  if (!keep) return b
  const r = solidRect(keep)
  const cx = (r.minX + r.maxX) / 2
  const cz = (r.minZ + r.maxZ) / 2
  const w = r.maxX - r.minX
  const d = r.maxZ - r.minZ
  const h = keep.height
  const body = h * 0.7
  b.at(cx, 0, cz, 0, () => {
    b.add('stone', block(w, 0.9, d, 0.12), 0, 0, 0, { tint: 0xa9b9c5 })
    b.add('stone', slab(w - 0.8, body - 0.8, d - 0.8), 0, 0.8, 0)
    b.add('ice', block(w - 0.45, 0.34, d - 0.45, 0.08), 0, body * 0.52, 0, { tint: BAND })
    b.add('stone', block(w - 0.2, 0.6, d - 0.2, 0.16), 0, body - 0.35, 0, { tint: 0xd5e0e8 })
    lie(c, w - 0.5, d - 0.5, 0.28, 0, body + 0.24, 0)

    // Turrets on the four corners, inside the footprint.
    const tr = 1.15
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) {
        const x = sx * (w / 2 - tr)
        const z = sz * (d / 2 - tr)
        b.add('stone', drum(8, tr, tr * 0.94, h - 1.4), x, 0, z)
        for (const y of [body * 0.52, body, h - 2]) b.add('ice', drum(8, tr * 1.05, tr * 1.05, 0.24), x, y, z, { tint: BAND })
        b.add('stone', drum(8, tr * 0.95, tr * 1.25, 0.6), x, h - 1.4, z, { tint: 0xd5e0e8 })
        b.add('slate', drum(8, tr * 1.32, 0.05, 2.7), x, h - 0.8, z)
        if (c.drip > 0) for (let i = 0; i < 8; i++) {
          const a0 = Math.PI / 8 + (i / 8) * Math.PI * 2
          const a1 = a0 + Math.PI / 4
          b.fringe([x + Math.sin(a0) * tr * 1.3, h - 0.78, z + Math.cos(a0) * tr * 1.3], [x + Math.sin(a1) * tr * 1.3, h - 0.78, z + Math.cos(a1) * tr * 1.3], 0.6, c.drip)
        }
        if (theme.spires > 0) b.sprout(x, h + 1.6, z, 1.6 + theme.tier * 0.2, 3, 0.16)
        b.at(x, 0, z, sz > 0 ? 0 : Math.PI, () => window(c, 0, h - 3.6, tr * 0.88, 0.36, 1, 'lancet'))
      }
    }

    // The second stage, set back behind a skirt of slate.
    const w2 = w * 0.62
    const d2 = d * 0.6
    const y2 = body + 0.25
    const skirt = (k: number, y: number): P3[] => {
      const x = w2 / 2 + (w / 2 - 0.75 - w2 / 2) * k
      const z = d2 / 2 + (d / 2 - 0.75 - d2 / 2) * k
      return [[-x, y, -z], [x, y, -z], [x, y, z], [-x, y, z]]
    }
    b.add('slate', hexa(skirt(1, y2), skirt(0, y2 + 1.5)))
    b.add('stone', slab(w2, h - y2 + 0.6, d2), 0, y2, 0)
    for (let q = 0; q < 4; q++) {
      const a = (q * Math.PI) / 2
      const out = (q % 2 ? w2 : d2) / 2
      const len = q % 2 ? d2 : w2
      b.at(Math.sin(a) * out, 0, Math.cos(a) * out, a, () => {
        for (let k = -1; k <= 1; k++) window(c, k * len * 0.3, y2 + 1.7, 0, 0.5, 1.2, 'lancet')
        for (const s of [-1, 1]) b.add('stone', block(0.5, h - y2 + 0.5, 0.35, 0.06), s * (len / 2 - 0.2), y2, 0.04, { tint: 0xe3ebf1 })
        if (c.drip > 0) b.fringe([-len / 2 - 0.2, h + 0.5, 0.28], [len / 2 + 0.2, h + 0.5, 0.28], 1.1, c.drip)
      })
    }
    b.add('stone', block(w2 + 0.6, 0.5, d2 + 0.6, 0.14), 0, h + 0.5, 0, { tint: 0xd5e0e8 })
    lie(c, w2 + 0.4, d2 + 0.4, 0.35, 0, h + 0.98, 0)

    // The crown.
    b.add('stone', drum(8, 2.5, 2.3, 1.5), 0, h + 0.9, 0)
    b.add('ice', drum(8, 2.5, 2.5, 0.3), 0, h + 2.2, 0, { tint: BAND })
    const rise = theme.spec.citadelRise * (0.45 + 0.55 * theme.spires)
    b.sprout(0, h + 2, 0, rise, 5 + theme.tier, 1.35)
    b.sprout(0, h + 2.1, 0, rise * 0.45, 7, 1.95)

    // Tall windows and buttresses round the lower stage.
    const face = (len: number, front: boolean): void => {
      const xs = front ? [-0.24, 0.24] : [-0.26, 0, 0.26]
      for (const k of xs) window(c, k * len, 1.7, 0, 0.72, 1.75, 'lancet')
      for (const k of front ? [-0.24, 0, 0.24] : [-0.26, 0, 0.26]) window(c, k * len, body * 0.6, 0, 0.66, 1.35, 'lancet')
      for (const k of [-0.13, 0.13]) if (!front) b.add('stone', block(0.55, body - 0.6, 0.4, 0.08, 0.95), k * len, 0, 0.1, { tint: 0xe3ebf1 })
      if (c.drip > 0) b.fringe([-len / 2, body - 0.3, 0.3], [len / 2, body - 0.3, 0.3], 1, c.drip)
      if (theme.spec.falls && !front && c.drip > 0) {
        for (const k of [-0.36, 0.36]) {
          for (let i = 0; i < 11; i++) b.hang(k * len + (i - 5) * 0.13, body - 0.25, 0.18 + 0.12 * Math.cos(i), (0.5 + 0.48 * Math.sin((i / 10) * Math.PI) - c.rnd() * 0.15) * (body - 0.3), 0.85)
        }
      }
    }
    for (let q = 0; q < 4; q++) {
      const a = (q * Math.PI) / 2
      const out = (q % 2 ? w : d) / 2 - 0.4
      b.at(Math.sin(a) * out, 0, Math.cos(a) * out, a, () => face((q % 2 ? d : w) - 0.8, q === 0))
    }

    // The door, flush with the plinth so nobody walks through a step.
    const z = d / 2 - 0.02
    b.add('stone', block(3.7, 4.2, 0.5, 0.07), 0, 0, z - 0.25, { tint: 0xe3ebf1 })
    b.add('timber', slab(1.9, 2.9, 0.06), 0, 0.02, z - 0.01, { tint: 0x8fa2ba })
    const arch: P3[] = [[-0.95, 0, 0], [0.95, 0, 0], [0.6, 0.62, 0], [0, 0.95, 0], [-0.6, 0.62, 0]]
    b.add('timber', hexa(arch, arch.map((p) => [p[0], p[1], 0.06] as const)), 0, 2.92, z - 0.04, { tint: 0x8fa2ba })
    b.add('timber', slab(0.05, 2.9, 0.09), 0, 0.02, z, { tint: 0x55606e })
    for (const y of [0.6, 1.5, 2.4]) for (const s of [-1, 1]) b.add('metal', slab(0.8, 0.09, 0.04), s * 0.5, y, z + 0.03)
    for (const s of [-1, 1]) {
      b.add('ice', drum(6, 0.2, 0.15, 3.1), s * 1.18, 0, z - 0.02, { tint: BAND })
      b.add('ice', drum(6, 0.17, 0.3, 0.26), s * 1.18, 3.08, z - 0.02, { tint: BAND })
      if (theme.spec.banners) banner(c, s * w * 0.13 + s * 1.28, body * 0.52 + 0.1, d / 2 - 0.38, 0.8, 0.9 + 2.2)
    }
    const hood: P3[] = [[-2.1, 4.1, 0], [2.1, 4.1, 0], [0, 5.3, 0]]
    b.add('stone', hexa(hood, hood.map((p) => [p[0], p[1], 0.55] as const)), 0, 0, z - 0.52)
    for (let k = -1; k <= 1; k++) crest(b, k * 0.36, 4.2, z + 0.02, k ? 0.55 : 0.85)
    for (const s of [-1, 1]) roll(c, [0, 5.32, z - 0.25], [s * 2.05, 4.16, z - 0.25], 0.13)
    if (c.drip > 0) b.fringe([-2, 4.12, z + 0.02], [2, 4.12, z + 0.02], 0.45, c.drip)
  })
  for (const s of [-1, 1]) f.beacons.push({ x: cx + s * (w * 0.31 - 0.5), y: h + 1.35, z: cz + d * 0.3 - 0.4, size: 1.5 })
  for (const s of [-1, 1]) b.add('metal', drum(8, 0.2, 0.55, 0.45), cx + s * (w * 0.31 - 0.5), h + 0.95, cz + d * 0.3 - 0.4)
  return b
}

/** The market's stalls, and the low ice-topped rail round the ring. */
export function buildStalls(theme: TideTheme, plan: TidePlan): Builder {
  const c = context(theme, 5)
  const { b } = c
  for (const s of plan.layout.solids) {
    const r = solidRect(s)
    const x = (r.minX + r.maxX) / 2
    const z = (r.minZ + r.maxZ) / 2
    if (s.id.startsWith('rail')) {
      // The layout's own four corners, so what is drawn is what stops you.
      const ring = (y: number): P3[] => s.area.map((p) => [p.x, y, p.z] as const)
      b.add('stone', hexa(ring(0), ring(s.height * 0.72)))
      b.add('ice', hexa(ring(s.height * 0.72), ring(s.height * 0.84)), 0, 0, 0, { tint: BAND })
      const [p, q] = s.area
      const o = s.area[2]
      b.add('stone', drum(8, 0.3, 0.26, s.height), (q.x + o.x) / 2, 0, (q.z + o.z) / 2, { tint: 0xe3ebf1 })
      const len = Math.hypot(q.x - p.x, q.z - p.z)
      const mx = s.area.reduce((n, k) => n + k.x, 0) / 4
      const mz = s.area.reduce((n, k) => n + k.z, 0) / 4
      b.at(mx, 0, mz, Math.atan2(-(q.z - p.z), q.x - p.x), () => lie(c, len, 0.36, 0.08, 0, s.height * 0.84 - 0.01, 0))
    } else if (s.id.startsWith('stall')) {
      const w = r.maxZ - r.minZ
      const d = r.maxX - r.minX
      b.at(x, 0, z, x > 0 ? -Math.PI / 2 : Math.PI / 2, () => {
        b.add('timber', slab(w - 0.1, s.height - 0.08, d - 0.3), 0, 0, 0, { tint: 0xb9b4ae })
        for (let i = 0; i <= 5; i++) b.add('timber', slab(0.1, s.height - 0.08, 0.06), -w / 2 + 0.1 + (i / 5) * (w - 0.2), 0, d / 2 - 0.13)
        b.add('timber', block(w, 0.09, d, 0.02), 0, s.height - 0.09, 0)
        for (const sx of [-1, 1]) {
          b.add('timber', slab(0.12, 2.7, 0.12), sx * (w / 2 - 0.08), 0, d / 2 - 0.08)
          b.add('timber', slab(0.12, 3.1, 0.12), sx * (w / 2 - 0.08), 0, -d / 2 + 0.08)
        }
        // A sagging awning, snow caught in the sag.
        const n = 6
        const sag = (t: number): number => 3.1 - t * 0.5 - Math.sin(t * Math.PI) * 0.12
        for (let i = 0; i < n; i++) {
          const t0 = i / n
          const t1 = (i + 1) / n
          const z0 = -d / 2 - 0.1 + t0 * (d + 0.7)
          const z1 = -d / 2 - 0.1 + t1 * (d + 0.7)
          const q: P3[] = [[-w / 2 - 0.15, sag(t0), z0], [w / 2 + 0.15, sag(t0), z0], [w / 2 + 0.15, sag(t1), z1], [-w / 2 - 0.15, sag(t1), z1]]
          b.add('cloth', hexa(q, q.map((p) => [p[0], p[1] + 0.02, p[2]] as const)))
        }
        for (let i = 0; i < 9; i++) {
          const x0 = -w / 2 - 0.15 + (i / 9) * (w + 0.3)
          const x1 = x0 + (w + 0.3) / 9
          const q: P3[] = [[x0, 2.6, d / 2 + 0.6], [x1, 2.6, d / 2 + 0.6], [(x0 + x1) / 2, 2.3, d / 2 + 0.62]]
          b.add('cloth', hexa(q, q.map((p) => [p[0], p[1], p[2] + 0.02] as const)), 0, 0, 0, { tint: i % 2 ? 0xffffff : 0xb8cadb })
        }
        lie(c, w * 0.85, d * 0.8, 0.12, 0, 2.83, 0.1)
        // Goods: iced crates and a heap of cut ice.
        for (let i = 0; i < 3; i++) {
          const gx = (i - 1) * w * 0.29
          b.add('timber', slab(0.72, 0.2, 0.5), gx, s.height, 0.1)
          for (let k = 0; k < 5; k++) b.add(i === 1 ? 'ice' : 'metal', block(0.17 + c.rnd() * 0.08, 0.13, 0.15, 0.03), gx + (c.rnd() - 0.5) * 0.45, s.height + 0.15 + (k % 2) * 0.06, 0.1 + (c.rnd() - 0.5) * 0.26)
        }
        if (c.drip > 0) b.fringe([-w / 2, 2.84, -d / 2 + 0.05], [w / 2, 2.84, -d / 2 + 0.05], 0.25, c.drip * 0.6)
      })
    }
  }
  return b
}

/** The one merlon every parapet is instanced from: a stone tooth under a cap of ice, foot at y = 0. */
export function merlonGeometry(): Builder {
  const b = new Builder(makeRng(5))
  b.add('stone', block(0.95, 0.85, 0.5, 0.05))
  const top: P3[] = [[-0.52, 0.85, -0.3], [0.52, 0.85, -0.3], [0.52, 0.85, 0.3], [-0.52, 0.85, 0.3]]
  b.add('ice', solid([top, [top[0], top[1], [0.3, 1.2, 0], [-0.3, 1.2, 0]], [top[2], top[3], [-0.3, 1.2, 0], [0.3, 1.2, 0]], [top[1], top[2], [0.3, 1.2, 0]], [top[3], top[0], [-0.3, 1.2, 0]]]), 0, 0, 0, { tint: BAND })
  return b
}

