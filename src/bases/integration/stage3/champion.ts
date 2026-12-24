// The hero the computer leads in a siege (the player's own is the game's fighter). Pure: where it goes is the match's
// to say; here are its walk, its blows, its wounds and its way back.
import type { SiegeSide } from '../../siege/core/index.ts'

export const CHAMPION = {
  hp: 900, perLevel: 45,
  speed: 5.4,
  damage: 26, every: 0.95, reach: 2.6, hitAt: 0.35,
  /** Down this long, then back at home, this often. */
  back: 22, times: 2,
  radius: 0.5, scale: 1.18,
} as const

export interface Champion {
  side: SiegeSide
  x: number
  z: number
  yaw: number
  hp: number
  maxHp: number
  power: number
  up: boolean
  /** Seconds dead, seconds since the last hit, seconds into a blow (-1 none), seconds until the next. */
  deadT: number
  hitT: number
  swing: number
  cool: number
  struck: boolean
  stun: number
  pace: number
  kx: number
  kz: number
  left: number
}

export function makeChampion(side: SiegeSide, x: number, z: number, yaw: number, level: number): Champion {
  const maxHp = CHAMPION.hp + CHAMPION.perLevel * (level - 1)
  return { side, x, z, yaw, hp: maxHp, maxHp, power: 1 + 0.05 * (level - 1), up: true, deadT: 0, hitT: 9, swing: -1, cool: 1, struck: false, stun: 0, pace: 0, kx: 0, kz: 0, left: CHAMPION.times }
}

/** One tick of walking to a point; `stop` metres short of it is there. */
export function walkChampion(c: Champion, to: { x: number; z: number } | null, stop: number, dt: number, collide: (p: Champion, r: number) => void): void {
  c.hitT += dt
  c.cool -= dt
  c.stun = Math.max(0, c.stun - dt)
  if (c.swing >= 0 && (c.swing += dt) > 0.6) c.swing = -1
  const x0 = c.x
  const z0 = c.z
  if (to && c.up && c.stun <= 0) {
    const dx = to.x - c.x
    const dz = to.z - c.z
    const d = Math.hypot(dx, dz)
    if (d > 0.05) {
      const want = Math.atan2(dx, dz)
      c.yaw += Math.atan2(Math.sin(want - c.yaw), Math.cos(want - c.yaw)) * Math.min(1, 9 * dt)
    }
    if (d > stop && c.swing < 0) {
      const v = Math.min(CHAMPION.speed * dt, d - stop)
      c.x += (dx / d) * v
      c.z += (dz / d) * v
    }
  }
  c.x += c.kx * dt
  c.z += c.kz * dt
  const fade = Math.exp(-3.2 * dt)
  c.kx *= fade
  c.kz *= fade
  collide(c, CHAMPION.radius)
  c.pace = Math.hypot(c.x - x0, c.z - z0) / dt
}

/** True when the blow falls in this tick. */
export function swingChampion(c: Champion, wants: boolean): boolean {
  if (c.up && wants && c.cool <= 0 && c.swing < 0 && c.stun <= 0) {
    c.swing = 0
    c.cool = CHAMPION.every
    c.struck = false
  }
  if (c.swing < CHAMPION.hitAt || c.struck) return false
  c.struck = true
  return true
}

/** True when it falls. */
export function hurtChampion(c: Champion, damage: number, knock: number, fromX: number, fromZ: number, stun = 0): boolean {
  if (!c.up || !(damage > 0)) return false
  c.hp -= damage
  c.hitT = 0
  c.stun = Math.max(c.stun, Math.min(1.2, stun))
  const d = Math.hypot(c.x - fromX, c.z - fromZ) || 1
  c.kx += ((c.x - fromX) / d) * knock * 0.4
  c.kz += ((c.z - fromZ) / d) * knock * 0.4
  if (c.hp > 0) return false
  c.hp = 0
  c.up = false
  c.deadT = 0
  c.swing = -1
  return true
}
