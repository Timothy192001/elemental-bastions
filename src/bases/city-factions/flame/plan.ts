// Where every piece of a Flame city stands, as plain numbers. Pure: no DOM, no Three.
//
// Metres round the city's middle, the gate toward +z, as in `starterBaseLayout`: the ramparts stand on that base's own
// wall lines, so its zones, paths and spots stay clear. A piece's own +z looks outward; yaw is the game's.
import { makeRng, type FactionId } from '../../core/index.ts'
import { LAYOUT } from '../../layout/index.ts'
import { FLAME_TIERS, resolveTheme, type FlameTheme, type FlameThemeOverrides, type FlameTier, type TierLook } from './theme.ts'

export interface Place {
  x: number
  y: number
  z: number
  yaw: number
  /** Tilt toward the piece's own front and side. */
  rx: number
  rz: number
  sx: number
  sy: number
  sz: number
  /** Brightness of this one, about 1. */
  tint: number
}

export interface FlameCollider {
  id: string
  minX: number
  maxX: number
  minZ: number
  maxZ: number
  height: number
}

/** Somewhere light comes from, for the city's own pool of lights: this kit adds none itself. */
export interface GlowSpot {
  x: number
  y: number
  z: number
  /** Metres it reaches. */
  reach: number
  kind: 'lava' | 'brazier' | 'stack'
}

export interface FlameCityConfig {
  seed: number
  tier: FlameTier
  variations?: Partial<FlameThemeOverrides>
  /** Whose colours it wears. Default 'flame'. */
  faction?: FactionId
  /** Default 'lite' on touch devices, else 'full'. */
  detail?: 'full' | 'lite'
  /** Half the clear ground inside the walls, in metres. Default: the starter base's 37 x 40. */
  halfWidth?: number
  halfDepth?: number
  /** Pixels a side of the painted surfaces, a power of two. Default 256 for 'lite', else 512. */
  textureSize?: number
}

export const PIECES = [
  'wall', 'merlon', 'column', 'bladeA', 'bladeB', 'pike', 'band', 'drum', 'stack', 'kerb', 'grate', 'brazier', 'banner', 'spout', 'glow',
] as const
export type PieceId = (typeof PIECES)[number]

/** A flat rectangle of lava, `y` above the ground, flowing along its longer side. */
export interface LavaPool {
  minX: number
  maxX: number
  minZ: number
  maxZ: number
  y: number
}

export interface FlameCityPlan {
  config: Readonly<Required<Omit<FlameCityConfig, 'variations' | 'textureSize'>>>
  look: Readonly<TierLook>
  theme: FlameTheme
  pieces: Readonly<Record<PieceId, readonly Place[]>>
  lava: readonly LavaPool[]
  /** The paved way through the gate. */
  paving: Readonly<LavaPool>
  colliders: readonly FlameCollider[]
  glowSpots: readonly GlowSpot[]
  /** Where smoke leaves the stacks. */
  smoke: readonly { x: number; y: number; z: number }[]
}

export const FLAME = {
  /** A stretch of wall between two joints, before it is fitted. */
  module: 6,
  /** The moat's inner and outer edge, from the wall's outer face. */
  moatNear: 5.2,
  moatFar: 8.2,
  moatY: 0.3,
  /** Walkers cross flush lava on grates whose top is here. */
  grateY: 0.1,
  gutterX: 3.65,
  gutterWidth: 0.8,
  grateLength: 1.5,
  gateTowerX: LAYOUT.gateHalf + 2.75,
  /** The basalt columns are this long; what is not wanted stands under the ground. */
  columnLength: 14,
} as const

const place = (x: number, y: number, z: number, yaw = 0, more: Partial<Place> = {}): Place => ({
  x, y, z, yaw, rx: 0, rz: 0, sx: 1, sy: 1, sz: 1, tint: 1, ...more,
})

const usable = (v: number | undefined, or: number, least: number): number => (v !== undefined && Number.isFinite(v) ? Math.max(least, v) : or)

/** The same config always gives the same plan; the seed breaks the stone differently and never moves a wall. */
export function planFlameCity(config: FlameCityConfig): FlameCityPlan {
  const tier = Math.min(5, Math.max(1, Math.round(config.tier) || 1)) as FlameTier
  const seed = Number.isFinite(config.seed) ? Math.trunc(config.seed) : 1
  const faction = config.faction ?? 'flame'
  const detail = config.detail ?? 'full'
  const halfWidth = usable(config.halfWidth, LAYOUT.halfWidth, 20)
  const halfDepth = usable(config.halfDepth, LAYOUT.halfDepth, 20)
  const look = FLAME_TIERS[tier]
  const theme = resolveTheme(faction, config.variations)
  const lite = detail === 'lite'
  const rnd = makeRng(Math.imul(seed, 7919) + tier)
  const jitter = (by: number): number => (rnd() - 0.5) * 2 * by
  const pieces = Object.fromEntries(PIECES.map((id) => [id, [] as Place[]])) as Record<PieceId, Place[]>
  const colliders: FlameCollider[] = []
  const glowSpots: GlowSpot[] = []
  const smoke: { x: number; y: number; z: number }[] = []
  const lava: LavaPool[] = []
  const H = look.wallHeight
  const t = LAYOUT.wallThickness
  const outX = halfWidth + t
  const outZ = halfDepth + t
  const midX = halfWidth + t / 2
  const midZ = halfDepth + t / 2
  const collide = (id: string, x: number, z: number, hx: number, hz: number, height: number): void => {
    colliders.push({ id, minX: x - hx, maxX: x + hx, minZ: z - hz, maxZ: z + hz, height })
  }
  const glow = (x: number, z: number, size: number, tint: number): void => {
    pieces.glow.push(place(x, 0.06, z, 0, { sx: size, sz: size, tint }))
  }
  const brazier = (x: number, y: number, z: number, scale: number, yaw = rnd() * 6): void => {
    pieces.brazier.push(place(x, y, z, yaw, { sx: scale, sy: scale, sz: scale, tint: 0.9 + rnd() * 0.2 }))
    glowSpots.push({ x, y: y + 1.6 * scale, z, reach: 9 * scale, kind: 'brazier' })
    if (y < 1) {
      glow(x, z, 5.5 * scale, 0.55)
      collide(`brazier-${pieces.brazier.length}`, x, z, 0.5 * scale, 0.5 * scale, 1.5 * scale)
    }
  }
  const blade = (x: number, y: number, z: number, yaw: number, lean: number, size: number): void => {
    pieces[rnd() < 0.5 ? 'bladeA' : 'bladeB'].push(
      place(x, y, z, yaw, { rx: lean, rz: jitter(0.2), sx: size * (0.75 + rnd() * 0.5), sy: size, sz: size * (0.75 + rnd() * 0.5), tint: 0.85 + rnd() * 0.3 }),
    )
  }
  const column = (x: number, z: number, top: number, radius: number): void => {
    pieces.column.push(place(x, top - FLAME.columnLength, z, Math.floor(rnd() * 6) * (Math.PI / 3) + jitter(0.05), { sx: radius, sz: radius, tint: 0.78 + rnd() * 0.44 }))
  }

  // Forge stacks stand against the wall's outer face: the back first, then the sides.
  const stackAt = [
    { x: -halfWidth * 0.52, z: -(outZ + 1.4), yaw: Math.PI },
    { x: halfWidth * 0.52, z: -(outZ + 1.4), yaw: Math.PI },
    { x: outX + 1.4, z: -halfDepth * 0.1, yaw: Math.PI / 2 },
    { x: -(outX + 1.4), z: -halfDepth * 0.1, yaw: -Math.PI / 2 },
    { x: outX + 1.4, z: halfDepth * 0.5, yaw: Math.PI / 2 },
    { x: -(outX + 1.4), z: halfDepth * 0.5, yaw: -Math.PI / 2 },
  ]
  // A lone stack may stand on either side.
  if (look.stacks === 1 && rnd() < 0.5) stackAt.reverse().splice(0, 4)
  const stacks = stackAt.slice(0, look.stacks)
  stacks.forEach((s, i) => {
    const sy = 0.88 + rnd() * 0.24
    pieces.stack.push(place(s.x, 0, s.z, s.yaw, { sy, tint: 0.85 + rnd() * 0.25 }))
    collide(`stack-${i + 1}`, s.x, s.z, 2.7, 2.7, look.stackHeight * sy)
    smoke.push({ x: s.x, y: look.stackHeight * sy, z: s.z })
    glowSpots.push({ x: s.x, y: look.stackHeight * sy + 1, z: s.z, reach: 14, kind: 'stack' })
    glow(s.x + Math.sin(s.yaw) * 3.4, s.z + Math.cos(s.yaw) * 3.4, 7, 0.7)
    for (let k = 0; k < (lite ? 5 : 9); k++) {
      const a = s.yaw + Math.PI / 2 + ((k + 0.5) / (lite ? 5 : 9) - 0.5) * 1.5 + (k % 2 ? Math.PI : 0)
      const r = 2.75 + rnd() * 0.3
      column(s.x + Math.sin(a) * r, s.z + Math.cos(a) * r, 1.4 + rnd() * (H - 1.5), 0.4 + rnd() * 0.12)
    }
  })
  const nearStack = (x: number, z: number, by: number): boolean => stacks.some((s) => Math.hypot(s.x - x, s.z - z) < by)

  // The ramparts, run by run. `ox`, `oz` point outward; the run goes along (oz, -ox).
  const gx = FLAME.gateTowerX
  const runs = [
    { id: 'front-left', ax: -midX, az: midZ, bx: -gx, bz: midZ, yaw: 0 },
    { id: 'front-right', ax: gx, az: midZ, bx: midX, bz: midZ, yaw: 0 },
    { id: 'right', ax: midX, az: midZ, bx: midX, bz: -midZ, yaw: Math.PI / 2 },
    { id: 'back', ax: midX, az: -midZ, bx: -midX, bz: -midZ, yaw: Math.PI },
    { id: 'left', ax: -midX, az: -midZ, bx: -midX, bz: midZ, yaw: -Math.PI / 2 },
  ]
  let stretch = Math.floor(rnd() * 4)
  for (const run of runs) {
    const length = Math.hypot(run.bx - run.ax, run.bz - run.az)
    const n = Math.max(1, Math.round(length / FLAME.module))
    const each = length / n
    const ux = (run.bx - run.ax) / length
    const uz = (run.bz - run.az) / length
    const ox = Math.round(Math.sin(run.yaw))
    const oz = Math.round(Math.cos(run.yaw))
    const along = Math.abs(ux) > 0.5
    collide(`wall-${run.id}`, (run.ax + run.bx) / 2, (run.az + run.bz) / 2, along ? length / 2 : t / 2, along ? t / 2 : length / 2, H + 1.2)
    /** A point `s` metres along the run and `out` metres outward from the wall's middle. */
    const at = (s: number, out: number): [number, number] => [run.ax + ux * s + ox * out, run.az + uz * s + oz * out]
    for (let i = 0; i < n; i++, stretch++) {
      const s = (i + 0.5) * each
      const [x, z] = at(s, 0)
      const clear = !nearStack(x, z, 5)
      pieces.wall.push(place(x, 0, z, run.yaw, { sx: each / FLAME.module, tint: 0.88 + rnd() * 0.24 }))
      for (let k = 0; k < look.bands; k++) pieces.band.push(place(x, k === 0 ? H * 0.62 : H * 0.3, z, run.yaw, { sx: each / FLAME.module }))
      for (const side of [-1, 1]) {
        const [mx, mz] = at(s + (side * each) / 4, 1.42)
        pieces.merlon.push(place(mx, H + 1.15, mz, run.yaw, { sx: 0.95 + jitter(0.07), sy: 0.9 + rnd() * 0.3, tint: 0.85 + rnd() * 0.3 }))
      }
      const pikes = lite ? Math.min(1, look.pikes) : look.pikes
      for (let k = 0; k < pikes; k++) {
        const [px, pz] = at(s + (k - (pikes - 1) / 2) * 0.5, 1.42)
        pieces.pike.push(place(px, H + 1.1, pz, run.yaw, { rx: 0.22 + jitter(0.05), sy: 1 + jitter(0.12) }))
      }
      if (clear && stretch % look.bannerEvery === 0) {
        const [bx, bz] = at(s, 1.78)
        pieces.banner.push(place(bx, H - 0.95, bz, run.yaw, { tint: 0.9 + rnd() * 0.2 }))
        const [cx, cz] = at(s, -1.52)
        pieces.banner.push(place(cx, H - 0.95, cz, run.yaw + Math.PI, { tint: 0.9 + rnd() * 0.2 }))
      } else if (clear && look.spoutEvery > 0 && stretch % look.spoutEvery === 0) {
        pieces.spout.push(place(x, 0, z, run.yaw))
        const [lx, lz] = at(s, 7.4)
        glowSpots.push({ x: lx, y: 1.5, z: lz, reach: 10, kind: 'lava' })
      }
      if (stretch % (lite ? 6 : 4) === 1) brazier(...withY(at(s, -0.35), H), 0.75)

      // The joint after this stretch: a broken stair of basalt columns with obsidian grown between them.
      if (i === n - 1) continue
      const j = (i + 1) * each
      if (nearStack(...at(j, 0), 4.2)) continue
      const rows = lite ? Math.min(2, look.columnRows) : look.columnRows
      for (let r = 0; r < rows; r++) {
        const count = r % 2 ? 4 : 3
        for (let k = 0; k < count; k++) {
          const top = (r === 0 ? H + 1.7 : r === 1 ? H * 0.62 : H * 0.3) * (1 - rnd() * theme.jagged * 0.42)
          column(...at(j + (k - (count - 1) / 2) * 0.78, 1.78 + r * 0.68), Math.max(0.5, top), 0.45)
        }
      }
      const blades = lite ? Math.ceil(look.blades / 2) : look.blades
      for (let k = 0; k < blades; k++) {
        const side = k % 2 ? 1 : -1
        blade(...withY(at(j + side * (1.3 + rnd() * 0.8), 2 + rnd() * 1.1), -0.15), run.yaw + side * 0.5, 0.25 + rnd() * 0.35, 1.3 + rnd() * 1.5)
      }
      blade(...withY(at(j, 1.35), H + 0.7), run.yaw, 0.22 + rnd() * 0.15, 1.7 + rnd() * 0.7 + tier * 0.14)
    }
  }

  // Towers at the corners and either side of the gate.
  const towers = [
    { id: 'tower-front-left', x: -midX, z: midZ, gate: false },
    { id: 'tower-front-right', x: midX, z: midZ, gate: false },
    { id: 'tower-back-right', x: midX, z: -midZ, gate: false },
    { id: 'tower-back-left', x: -midX, z: -midZ, gate: false },
    { id: 'gate-tower-left', x: -gx, z: midZ, gate: true },
    { id: 'gate-tower-right', x: gx, z: midZ, gate: true },
  ]
  for (const tw of towers) {
    const sy = tw.gate ? 1.14 : 1
    const top = (H + 3) * sy
    const r = tw.gate ? 0.92 : 1
    pieces.drum.push(place(tw.x, 0, tw.z, 0, { sx: r, sy, sz: r, tint: 0.95 + rnd() * 0.15 }))
    collide(tw.id, tw.x, tw.z, 2.9 * r, 2.9 * r, top)
    brazier(tw.x, top, tw.z, tw.gate ? 1.7 : 1.4)
    const out = tw.gate ? 0 : Math.atan2(tw.x, tw.z)
    // Columns climb the outward side only, clear of the ground inside and of the gate's opening.
    const around = lite ? 9 : 14
    for (let ring = 0; ring < Math.min(2, look.columnRows); ring++) {
      for (let k = 0; k < around; k++) {
        const a = out + ((k + (ring ? 0.5 : 0)) / around - 0.5) * (tw.gate ? 2.6 : 3.9)
        const d = 2.85 * r + ring * 0.7
        const x = tw.x + Math.sin(a) * d
        const z = tw.z + Math.cos(a) * d
        // Clear of the opening, and of the banner on its face.
        if (tw.gate && (Math.abs(x) < LAYOUT.gateHalf + 0.6 || Math.abs(a) < 0.62)) continue
        column(x, z, Math.max(0.6, (ring ? H * 0.45 : H + 1.4) * (1 - rnd() * theme.jagged * 0.6)), 0.46)
      }
    }
    const crown = 8
    for (let k = 0; k < crown; k++) {
      const a = (k / crown) * Math.PI * 2 + 0.2
      blade(tw.x + Math.sin(a) * 2.4 * r, top + 0.45, tw.z + Math.cos(a) * 2.4 * r, a, 0.32, 1.5 + rnd() * 0.5 + tier * 0.1)
    }
    if (tw.gate) {
      for (const yaw of [0, Math.PI]) {
        const cz = Math.cos(yaw)
        pieces.banner.push(place(tw.x, H + 1.3, tw.z + cz * 2.55, yaw, { sx: 1.25, sy: 1.35 }))
      }
    }
  }
  // Teeth of the raised portcullis, and blades over the arch.
  for (let k = 0; k < 13; k++) pieces.pike.push(place((k - 6) * 0.72, 6.6 - Math.abs(k - 6) * 0.1, midZ, 0, { rx: Math.PI, sy: 0.75 }))
  for (let k = 0; k < 7; k++) blade((k - 3) * 1.35, H + 2, midZ + 0.9, 0, 0.18, 2.2 - Math.abs(k - 3) * 0.25)

  // Gutters of lava under grates, either side of the avenue, where the starter base's paths leave them room.
  const gutter = (x: number, from: number, to: number): void => {
    const n = Math.max(1, Math.round(Math.abs(to - from) / FLAME.grateLength))
    const each = (to - from) / n
    lava.push({ minX: x - FLAME.gutterWidth / 2, maxX: x + FLAME.gutterWidth / 2, minZ: Math.min(from, to), maxZ: Math.max(from, to), y: 0.03 })
    for (let i = 0; i < n; i++) {
      pieces.grate.push(place(x, 0, from + (i + 0.5) * each, 0, { sx: FLAME.gutterWidth / 0.8, sz: Math.abs(each) / FLAME.grateLength }))
      if (i % 3 === 1) glow(x, from + (i + 0.5) * each, 4.2, 0.35)
    }
    glowSpots.push({ x, y: 0.4, z: (from + to) / 2, reach: 7, kind: 'lava' })
  }
  const deep = halfDepth / LAYOUT.halfDepth
  for (const side of [-1, 1]) {
    gutter(side * FLAME.gutterX, 13.5 * deep, 25.5 * deep)
    gutter(side * FLAME.gutterX, -9.5 * deep, -20 * deep)
    for (const z of tier > 2 ? [13, 26, -9, -20.6] : [26, -9]) brazier(side * 4.6, 0, z * deep, 1.05)
    brazier(side * 6.6, 0, outZ + 3.4, 1.35)
  }

  if (look.moat) {
    const near = FLAME.moatNear
    const far = FLAME.moatFar
    const gap = 6
    const y = FLAME.moatY
    const nx = outX + near
    const nz = outZ + near
    const fx = outX + far
    const fz = outZ + far
    lava.push(
      { minX: -fx, maxX: -gap, minZ: nz, maxZ: fz, y },
      { minX: gap, maxX: fx, minZ: nz, maxZ: fz, y },
      { minX: -fx, maxX: fx, minZ: -fz, maxZ: -nz, y },
      { minX: nx, maxX: fx, minZ: -nz, maxZ: nz, y },
      { minX: -fx, maxX: -nx, minZ: -nz, maxZ: nz, y },
      // Under the grates before the gate.
      { minX: -gap, maxX: gap, minZ: nz + 0.3, maxZ: fz - 0.3, y: 0.055 },
    )
    const kerb = (ax: number, az: number, bx: number, bz: number): void => {
      const length = Math.hypot(bx - ax, bz - az)
      const n = Math.max(1, Math.round(length / 3))
      const yaw = Math.atan2(-(bz - az), bx - ax)
      for (let i = 0; i < n; i++) {
        const k = (i + 0.5) / n
        pieces.kerb.push(place(ax + (bx - ax) * k, 0, az + (bz - az) * k, yaw, { sx: length / n / 3, sy: 0.94 + rnd() * 0.18, tint: 0.8 + rnd() * 0.4 }))
      }
      colliders.push({
        id: `kerb-${colliders.length}`, height: 0.7,
        minX: Math.min(ax, bx) - 0.35, maxX: Math.max(ax, bx) + 0.35, minZ: Math.min(az, bz) - 0.35, maxZ: Math.max(az, bz) + 0.35,
      })
    }
    for (const [x, z] of [[nx, nz], [fx, fz]]) {
      kerb(-x, z, -gap, z)
      kerb(gap, z, x, z)
      kerb(x, z, x, -z)
      kerb(x, -z, -x, -z)
      kerb(-x, -z, -x, z)
    }
    for (const side of [-1, 1]) kerb(side * gap, nz, side * gap, fz)
    for (let k = 0; k < 8; k++) pieces.grate.push(place((k - 3.5) * ((gap * 2 - 0.7) / 8), 0, (nz + fz) / 2, 0, { sx: (gap * 2 - 0.7) / 8 / 0.8, sz: (far - near - 0.5) / FLAME.grateLength }))
    // Iron catwalks over the open moat.
    for (const side of [-1, 1]) {
      for (const k of [-0.55, 0.05, 0.6]) {
        pieces.grate.push(place(side * (nx + fx) / 2, 0.62, k * halfDepth, Math.PI / 2, { sx: 2, sz: (far - near + 0.5) / FLAME.grateLength }))
      }
    }
    const spread = (x: number, z: number): void => {
      glow(x, z, 9, 0.5)
      glowSpots.push({ x, y: 0.8, z, reach: 11, kind: 'lava' })
    }
    for (let x = -outX; x <= outX; x += 9) {
      if (Math.abs(x) > gap + 2) spread(x, (nz + fz) / 2)
      spread(x, -(nz + fz) / 2)
    }
    for (let z = -outZ + 6; z <= outZ - 4; z += 9) for (const side of [-1, 1]) spread((side * (nx + fx)) / 2, z)
  }

  return {
    config: { seed, tier, faction, detail, halfWidth, halfDepth },
    look,
    theme,
    pieces,
    lava,
    paving: { minX: -LAYOUT.gateHalf + 0.05, maxX: LAYOUT.gateHalf - 0.05, minZ: halfDepth - 1, maxZ: outZ + (look.moat ? FLAME.moatNear + 0.3 : 5), y: 0.05 },
    colliders,
    glowSpots,
    smoke,
  }
}

function withY(p: [number, number], y: number): [number, number, number] {
  return [p[0], y, p[1]]
}
