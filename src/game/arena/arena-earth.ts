// Arena Duel's earth moves (m4), pure: the Rock Throw (rocks pulled out of the ground and lobbed at the rival) and the
// Slab Shield (a rough stone slab that stops incoming shots). Nothing here touches the DOM or three.js; the runner
// (arena-earth-run.ts) draws them and the game (game.ts) calls the runner only in Arena Duel.
//
// Controls (Arena Duel, earth): hold the element-attack button (E / right mouse / phone "Rock", pad Y) to pull rocks up
// out of the ground and let go to throw them at the locked-on rival; tap the skill button (F / phone "Slab", pad D-pad up)
// to raise the slab.

export const ARENA_EARTH = {
  rock: {
    /** seconds a rock takes to rise from the ground to its hover point */
    lift: 0.3,
    hoverHeight: 1.7,
    /** horizontal speed (m/s) and gravity (m/s^2): a lob you can see coming */
    speed: 21,
    gravity: 16,
    /** hit radius round the rock and its size (m) by charge level 0 .. 1 */
    radius: 0.85,
    size: [0.5, 0.8],
    /** damage per rock by charge level, knock, stun and the burst round where it lands */
    damage: [11, 18],
    knock: 9,
    stun: 0.4,
    splash: 2.3,
    splashShare: 0.5,
    /** rocks thrown at once (a charged throw pulls up more) and the gap between their releases */
    count: [1, 3],
    gap: 0.11,
    /** most rocks held or flying together */
    max: 6,
    /** how long a held rock may be held before it is dropped (s) */
    holdMax: 2.2,
  },
  slab: {
    ahead: 2.7,
    /** half width along the slab, half thickness, height (m) */
    half: 2.3,
    thick: 0.6,
    height: 2.6,
    /** the slab's strength and how long it stands (s) */
    hp: 90,
    life: 6,
    rise: 0.25,
    /** how long a struck slab shudders (s) */
    shudder: 0.18,
    /** share of a shot's damage the slab takes (a shot is stopped whatever it is) */
    takes: 1.4,
  },
} as const

/** The charge level a held button reaches (0 .. 1) from the seconds held after a tap. */
export function rockLevel(held: number, tap: number, full: number): number {
  if (!(held > tap)) return 0
  return Math.min(1, (held - tap) / Math.max(0.01, full - tap))
}

/** Rocks pulled up at charge level `level` (1 for a tap, up to 3 when fully charged). */
export function rockCount(level: number): number {
  const [a, b] = ARENA_EARTH.rock.count
  return Math.min(b, a + Math.floor(level * (b - a + 0.999)))
}

/** Size and damage of one rock at `level`. */
export function rockSize(level: number): number {
  const [a, b] = ARENA_EARTH.rock.size
  return a + (b - a) * Math.min(1, Math.max(0, level))
}
export function rockDamage(level: number): number {
  const [a, b] = ARENA_EARTH.rock.damage
  return a + (b - a) * Math.min(1, Math.max(0, level))
}

/**
 * Launch velocity for a lob from (0, 0, 0) to (dx, dy, dz) at horizontal speed `speed` under gravity `g`:
 * the flight takes dist / speed seconds and the vertical speed is chosen so the rock arrives on the target.
 */
export function lobVelocity(dx: number, dy: number, dz: number, speed: number, g: number): { vx: number; vy: number; vz: number; t: number } {
  const d = Math.hypot(dx, dz)
  const t = Math.max(0.12, d / speed)
  const k = d > 1e-6 ? speed / d : 0
  return { vx: dx * k, vz: dz * k, vy: (dy + 0.5 * g * t * t) / t, t }
}

/** Where the rock hovers (world x, z) for rock `i` of `n`, in front of the caster at yaw `yaw`, spread sideways. */
export function hoverSpot(cx: number, cz: number, yaw: number, i: number, n: number): { x: number; z: number } {
  const side = (i - (n - 1) / 2) * 1.25
  const fx = Math.sin(yaw)
  const fz = Math.cos(yaw)
  const out = 1.5 - Math.abs(side) * 0.15
  return { x: cx + fx * out + fz * side, z: cz + fz * out - fx * side }
}

export interface Slab {
  /** centre on the ground (x, z) and the direction it faces (yaw: 0 faces +z) */
  x: number
  z: number
  yaw: number
  /** the team that raised it: it only stops shots from other teams */
  team: string
  hp: number
  t: number
  life: number
  /** hits taken (the runner watches this to shudder and spit rock) and the latest hit's point */
  struck: number
  hitX: number
  hitZ: number
  broken: boolean
}

export function makeSlab(x: number, z: number, yaw: number, team: string): Slab {
  const S = ARENA_EARTH.slab
  return { x, z, yaw, team, hp: S.hp, t: 0, life: S.life, struck: 0, hitX: x, hitZ: z, broken: false }
}

/**
 * Does the shot's step (ax, az) -> (bx, bz) with radius `r` cross the slab? Returns the point where it first touches
 * (on the slab's front or back face) or null. Done in the slab's own frame: u along it, v across it.
 */
export function slabCross(s: Slab, ax: number, az: number, bx: number, bz: number, r: number): { x: number; z: number } | null {
  const S = ARENA_EARTH.slab
  const fx = Math.sin(s.yaw)
  const fz = Math.cos(s.yaw)
  // the slab's across axis (u) is perpendicular to its facing (f)
  const ux = fz
  const uz = -fx
  const toLocal = (x: number, z: number) => ({ u: (x - s.x) * ux + (z - s.z) * uz, v: (x - s.x) * fx + (z - s.z) * fz })
  const a = toLocal(ax, az)
  const b = toLocal(bx, bz)
  const hu = S.half + r
  const hv = S.thick + r
  // slab test: clip the segment a->b against the box [-hu, hu] x [-hv, hv]
  let t0 = 0
  let t1 = 1
  const du = b.u - a.u
  const dv = b.v - a.v
  for (const [p, q] of [[-du, a.u + hu], [du, hu - a.u], [-dv, a.v + hv], [dv, hv - a.v]] as const) {
    if (Math.abs(p) < 1e-9) {
      if (q < 0) return null
    } else {
      const k = q / p
      if (p < 0) {
        if (k > t1) return null
        if (k > t0) t0 = k
      } else {
        if (k < t0) return null
        if (k < t1) t1 = k
      }
    }
  }
  const u = a.u + du * t0
  const v = a.v + dv * t0
  return { x: s.x + ux * u + fx * v, z: s.z + uz * u + fz * v }
}

/** The slab takes `damage` from a blocked shot; broken when its strength is gone. */
export function slabTake(s: Slab, damage: number, x: number, z: number): void {
  if (s.broken) return
  s.hp -= damage * ARENA_EARTH.slab.takes
  s.struck++
  s.hitX = x
  s.hitZ = z
  if (s.hp <= 0) s.broken = true
}

/** The slabs standing now (the runner keeps this list; the game's shot loops read it through `slabBlock`). */
export const SLABS: Slab[] = []

/**
 * The first standing slab, of another team, that the shot's step touches: the shot stops at the returned point and the
 * slab takes `damage`. `null` = nothing in the way.
 */
export function slabBlock(ax: number, az: number, bx: number, bz: number, r: number, team: string, damage: number): { x: number; z: number } | null {
  for (const s of SLABS) {
    if (s.broken || s.team === team) continue
    const p = slabCross(s, ax, az, bx, bz, r)
    if (!p) continue
    slabTake(s, damage, p.x, p.z)
    return p
  }
  return null
}

/** How far up the slab is (0 .. 1) at age `t` with `life` s: rises, then sinks in its last 0.4 s. */
export function slabRise(t: number, life: number): number {
  const S = ARENA_EARTH.slab
  const up = Math.min(1, t / S.rise)
  const down = Math.min(1, Math.max(0, (life - t) / 0.4))
  return up * (2 - up) * down
}
