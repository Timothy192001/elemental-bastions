import {
  BASE_POS,
  CAP,
  COST,
  FIELD_LIMIT,
  ORDER,
  RIVAL,
  type ElementId,
} from './elements.ts'

export interface Circle {
  x: number
  z: number
  r: number
}

export interface Strike {
  damage: number
  burn: number
  burnDps: number
  slow: number
  knock: number
}

export function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v))
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t
}

export function smoothstep(t: number): number {
  const x = clamp(t, 0, 1)
  return x * x * (3 - 2 * x)
}

export function approachAngle(current: number, target: number, maxStep: number): number {
  const d = Math.atan2(Math.sin(target - current), Math.cos(target - current))
  return current + clamp(d, -maxStep, maxStep)
}

export function distToSegment(
  px: number,
  pz: number,
  x1: number,
  z1: number,
  x2: number,
  z2: number,
): number {
  const vx = x2 - x1
  const vz = z2 - z1
  const l2 = vx * vx + vz * vz
  if (l2 < 1e-6) return Math.hypot(px - x1, pz - z1)
  const t = clamp(((px - x1) * vx + (pz - z1) * vz) / l2, 0, 1)
  return Math.hypot(px - (x1 + vx * t), pz - (z1 + vz * t))
}

export function strikeFor(el: ElementId, baseDamage: number, structure: boolean): Strike {
  const damage = structure && el === 'earth' ? baseDamage * 1.4 : baseDamage
  if (el === 'fire') return { damage, burn: 3.2, burnDps: baseDamage * 0.2, slow: 0, knock: 0 }
  if (el === 'air') return { damage, burn: 0, burnDps: 0, slow: 0, knock: 14 }
  if (el === 'water') return { damage, burn: 0, burnDps: 0, slow: 2.3, knock: 1 }
  return { damage, burn: 0, burnDps: 0, slow: 0, knock: 2.2 }
}

export function resist(defender: ElementId, strike: Strike): Strike {
  const damage = defender === 'earth' ? strike.damage * 0.78 : strike.damage
  let { burn, slow, knock } = strike
  if (defender === 'fire') burn = 0
  if (defender === 'water') slow = 0
  if (defender === 'earth') knock *= 0.4
  if (defender === 'air') knock *= 1.1
  return { damage, burn, burnDps: strike.burnDps, slow, knock }
}

export function coreDamageTaken(faction: ElementId, amount: number): number {
  return faction === 'earth' ? amount * 0.82 : amount
}

export function inMeleeArc(
  ax: number,
  az: number,
  yaw: number,
  tx: number,
  tz: number,
  reach: number,
  minDot = 0.34,
): boolean {
  const dx = tx - ax
  const dz = tz - az
  const d = Math.hypot(dx, dz)
  if (d > reach || d < 0.001) return false
  const dot = (dx * Math.sin(yaw) + dz * Math.cos(yaw)) / d
  return dot > minDot
}

export type MatchPhase = 'play' | 'win' | 'lose'

export function matchStatus(
  cores: { faction: ElementId; hp: number; player: boolean }[],
): MatchPhase {
  const mine = cores.find((c) => c.player)
  if (!mine || mine.hp <= 0) return 'lose'
  if (cores.every((c) => c.player || c.hp <= 0)) return 'win'
  return 'play'
}

export function rivalTarget(
  faction: ElementId,
  living: Record<ElementId, boolean>,
): ElementId | null {
  const primary = RIVAL[faction]
  if (living[primary]) return primary
  let best: ElementId | null = null
  let bestD = Infinity
  const home = BASE_POS[faction]
  for (const id of ORDER) {
    if (id === faction || !living[id]) continue
    const d = Math.hypot(BASE_POS[id].x - home.x, BASE_POS[id].z - home.z)
    if (d < bestD) {
      bestD = d
      best = id
    }
  }
  return best
}

export function resolveCircle(
  x: number,
  z: number,
  radius: number,
  circles: readonly Circle[],
  limit = FIELD_LIMIT,
): { x: number; z: number } {
  let px = x
  let pz = z
  for (let pass = 0; pass < 2; pass++) {
    for (const c of circles) {
      let ox = px - c.x
      let oz = pz - c.z
      const min = c.r + radius
      // squared distance first: most colliders in the list are not touching, and a square root costs
      const dd = ox * ox + oz * oz
      if (dd < min * min) {
        let d = Math.sqrt(dd)
        if (d < 1e-5) {
          ox = 1
          oz = 0
          d = 1
        }
        const push = min - d
        px += (ox / d) * push
        pz += (oz / d) * push
      }
    }
  }
  const m = limit - radius
  return { x: clamp(px, -m, m), z: clamp(pz, -m, m) }
}

/**
 * The same push apart for big armies (MASTER_PLAN 8.3): bodies go into cells as wide as the widest pair
 * can touch, and only bodies in the same or neighbouring cells are compared (400 fighters: ~80k pairs
 * become ~2k). Under `small` bodies it just calls separatePairs. Pairs are visited in a different order,
 * so where three or more touch the result differs a little; each overlapping pair is still pushed once.
 */
export function separatePairsGrid(bodies: { x: number; z: number; radius: number }[], small = 48): void {
  if (bodies.length <= small) {
    separatePairs(bodies)
    return
  }
  let maxR = 0
  for (const b of bodies) maxR = Math.max(maxR, b.radius)
  const size = Math.max(0.5, maxR * 2 * 0.92)
  const cells = new Map<number, number[]>()
  const key = (cx: number, cz: number) => (cx + 4096) * 8192 + (cz + 4096)
  const cxOf = new Int32Array(bodies.length), czOf = new Int32Array(bodies.length)
  for (let i = 0; i < bodies.length; i++) {
    const cx = Math.floor(bodies[i].x / size), cz = Math.floor(bodies[i].z / size)
    cxOf[i] = cx
    czOf[i] = cz
    const k = key(cx, cz)
    let list = cells.get(k)
    if (!list) cells.set(k, (list = []))
    list.push(i)
  }
  for (let i = 0; i < bodies.length; i++) {
    for (let dx = -1; dx <= 1; dx++) {
      for (let dz = -1; dz <= 1; dz++) {
        const list = cells.get(key(cxOf[i] + dx, czOf[i] + dz))
        if (!list) continue
        for (const j of list) {
          if (j <= i) continue
          pushApart(bodies[i], bodies[j])
        }
      }
    }
  }
}

function pushApart(a: { x: number; z: number; radius: number }, b: { x: number; z: number; radius: number }): void {
  let ox = b.x - a.x
  let oz = b.z - a.z
  const min = (a.radius + b.radius) * 0.92
  const dd = ox * ox + oz * oz
  if (dd >= min * min) return
  let d = Math.sqrt(dd)
  if (d < 1e-5) {
    ox = 1
    oz = 0
    d = 1
  }
  const push = (min - d) * 0.5
  const nx = ox / d
  const nz = oz / d
  a.x -= nx * push
  a.z -= nz * push
  b.x += nx * push
  b.z += nz * push
}

export function separatePairs(bodies: { x: number; z: number; radius: number }[]): void {
  for (let i = 0; i < bodies.length; i++) {
    for (let j = i + 1; j < bodies.length; j++) {
      const a = bodies[i]
      const b = bodies[j]
      let ox = b.x - a.x
      let oz = b.z - a.z
      const min = (a.radius + b.radius) * 0.92
      const dd = ox * ox + oz * oz
      if (dd < min * min) {
        let d = Math.sqrt(dd)
        if (d < 1e-5) {
          ox = 1
          oz = 0
          d = 1
        }
        const push = (min - d) * 0.5
        const nx = ox / d
        const nz = oz / d
        a.x -= nx * push
        a.z -= nz * push
        b.x += nx * push
        b.z += nz * push
      }
    }
  }
}

/** Drop the part of a velocity that is pushing into a nearby circle so units slide along walls. */
export function slideVelocity(
  x: number,
  z: number,
  vx: number,
  vz: number,
  radius: number,
  circles: readonly Circle[],
): { vx: number; vz: number } {
  let ox = vx
  let oz = vz
  for (const c of circles) {
    const dx = x - c.x
    const dz = z - c.z
    const reach = c.r + radius + 0.45
    const dd = dx * dx + dz * dz
    if (dd > reach * reach) continue
    const d = Math.sqrt(dd) || 1
    const nx = dx / d
    const nz = dz / d
    const into = ox * nx + oz * nz
    if (into < 0) {
      ox -= nx * into
      oz -= nz * into
    }
  }
  return { vx: ox, vz: oz }
}

export function desiredVelocity(
  x: number,
  z: number,
  tx: number,
  tz: number,
  speed: number,
  radius: number,
  circles: readonly Circle[],
): { vx: number; vz: number } {
  let dx = tx - x
  let dz = tz - z
  const len = Math.hypot(dx, dz) || 1
  dx /= len
  dz /= len
  let ax = dx
  let az = dz
  for (const c of circles) {
    const ox = x - c.x
    const oz = z - c.z
    const influence = c.r + radius + 2.6
    const dd = ox * ox + oz * oz
    if (dd < influence * influence) {
      const d = Math.sqrt(dd) || 0.0001
      const push = (influence - d) / influence
      ax += (ox / d) * push * 1.85
      az += (oz / d) * push * 1.85
    }
  }
  const mag = Math.hypot(ax, az) || 1
  return { vx: (ax / mag) * speed, vz: (az / mag) * speed }
}

export function placementIssue(o: {
  kind: 'wall' | 'tower'
  x: number
  z: number
  faction: ElementId
  ore: number
  wallCount: number
  towerCount: number
  circles: readonly Circle[]
  hazards: readonly Circle[]
}): string | null {
  const cost = o.kind === 'wall' ? COST.wall : COST.tower
  if (o.ore < cost) return 'Not enough ore'
  if (o.kind === 'wall' && o.wallCount >= CAP.wall) return 'No room for another wall'
  if (o.kind === 'tower' && o.towerCount >= CAP.tower) return 'No room for another tower'
  const home = BASE_POS[o.faction]
  const dCore = Math.hypot(o.x - home.x, o.z - home.z)
  if (dCore > 30) return 'Too far from your core'
  if (dCore < 6.2) return 'Too close to the core'
  if (Math.abs(o.x) > FIELD_LIMIT - 1.6 || Math.abs(o.z) > FIELD_LIMIT - 1.6) {
    return 'Outside the field'
  }
  const radius = o.kind === 'wall' ? 1.25 : 0.95
  for (const c of o.circles) {
    if (Math.hypot(o.x - c.x, o.z - c.z) < c.r + radius + 0.35) return 'Blocked'
  }
  for (const h of o.hazards) {
    if (Math.hypot(o.x - h.x, o.z - h.z) < h.r + 1.1) return 'Unstable ground'
  }
  return null
}

export function cameraPull(
  px: number,
  pz: number,
  cx: number,
  cz: number,
  circles: readonly Circle[],
): number {
  const dx = cx - px
  const dz = cz - pz
  const targetLen = Math.hypot(dx, dz)
  if (targetLen < 0.001) return targetLen
  const dirx = dx / targetLen
  const dirz = dz / targetLen
  let allowed = targetLen
  for (const c of circles) {
    const ox = c.x - px
    const oz = c.z - pz
    const proj = ox * dirx + oz * dirz
    if (proj <= 0.4 || proj >= allowed) continue
    const perp = Math.hypot(ox - dirx * proj, oz - dirz * proj)
    const pad = c.r + 0.35
    if (perp < pad) {
      const back = Math.sqrt(Math.max(0, pad * pad - perp * perp))
      const hit = proj - back
      if (hit > 0.8 && hit < allowed) allowed = hit
    }
  }
  return allowed
}
