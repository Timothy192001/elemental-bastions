// The shots in the picture. `SiegeWorld` has a mesh of glowing dots for them; the same dots are drawn out along their way here,
// each faction's in a shape of its own, and burst where they land. No mesh, material or draw call is added.
import type * as THREE from 'three'
import { toElement, type FactionId } from '../../bases/core/index.ts'
import type { SiegeWorld } from '../../bases/integration/stage3/siege-world.ts'
import type { FxBus } from '../../game/fx.ts'
import { LOOKS, SHOTS, timeOf } from './rules.ts'
import type { Shot } from './watch.ts'

/** A shot as siege-world.ts keeps it, and whether it goes for the player. */
type Flying = SiegeWorld['flying'][number] & { hero?: boolean; owed?: number }

/** Those thrown since the last picture; the oldest go first when there are too many. */
export class Thrown {
  private readonly list: Shot[] = []

  add(s: Shot): void {
    if (this.list.length >= SHOTS.kept) this.list.shift()
    this.list.push(s)
  }

  clear(): void {
    this.list.length = 0
  }

  get size(): number {
    return this.list.length
  }

  /** Hands them to the siege's world, which flies them. */
  fly(w: SiegeWorld): void {
    if (!this.list.length) return
    const { heightAt } = w['d']
    const flying: Flying[] = w['flying']
    for (const s of this.list) {
      // (one at the player is always seen: whoever flew longest makes room)
      if (s.aim === 'hero' && flying.length >= w['bolts'].instanceMatrix.count / 3) flying.shift()
      const had = flying.length
      w['throwBolt'](s.ax, s.ay + heightAt(s.ax, s.az), s.az, s.bx, s.aim === 'turret' ? s.by : s.by + heightAt(s.bx, s.bz), s.bz, s.faction)
      if (flying.length === had) continue
      const b = flying[had]
      b.time = timeOf(Math.hypot(b.bx - b.ax, b.by - b.ay, b.bz - b.az))
      b.hero = s.aim === 'hero'
    }
    this.clear()
  }
}

/** Where a shot is (0-2) and the way it goes (3-5, one long). Everything here is worked out in place: a vector or a broken number
 *  handed about is garbage for each shot in each picture. */
export const P = new Float64Array(6)

/** Works out `P` for a shot, `P[0]` (0-1) of its way done. */
export function wayOf(b: Pick<Flying, 'ax' | 'ay' | 'az' | 'bx' | 'by' | 'bz'>): void {
  const u = P[0]
  const x = b.bx - b.ax
  const z = b.bz - b.az
  const y = b.by - b.ay + Math.cos(u * Math.PI) * Math.PI * SHOTS.arc
  const long = Math.sqrt(x * x + y * y + z * z)
  P[0] = b.ax + x * u
  P[1] = b.ay + (b.by - b.ay) * u + Math.sin(u * Math.PI) * SHOTS.arc
  P[2] = b.az + z * u
  P[3] = long > 1e-6 ? x / long : 0
  P[4] = long > 1e-6 ? y / long : 0
  P[5] = long > 1e-6 ? z / long : 1
}

/** Half as thick, half as long, how far behind `P`. */
const D = new Float64Array(3)

/** Number `n` of the mesh: drawn out along `P`'s way by `D`. */
function put(m: THREE.TypedArray, n: number): void {
  const o = n * 16
  const x = P[3], y = P[4], z = P[5]
  const flat = Math.sqrt(x * x + z * z)
  const c = flat > 1e-6 ? z / flat : 1
  const s = flat > 1e-6 ? x / flat : 0
  const r = D[0]
  const l = D[1]
  // across (level), up from it, along
  m[o] = c * r
  m[o + 1] = 0
  m[o + 2] = -s * r
  m[o + 4] = -y * s * r
  m[o + 5] = (z * c + x * s) * r
  m[o + 6] = -y * c * r
  m[o + 8] = x * l
  m[o + 9] = y * l
  m[o + 10] = z * l
  m[o + 12] = P[0] - x * D[2]
  m[o + 13] = P[1] - y * D[2]
  m[o + 14] = P[2] - z * D[2]
  m[o + 3] = m[o + 7] = m[o + 11] = 0
  m[o + 15] = 1
}

const some = (n: number): number => (Math.random() - 0.5) * n

/** Bits of the element where a shot lands: back the way it came and up. */
export function burst(fx: FxBus, smoke: FxBus, f: FactionId, x: number, y: number, z: number, wx: number, wz: number, floor: number): void {
  const { bits } = LOOKS[f]
  for (let i = 0; i < bits; i++) {
    const vx = -wx * 1.6 + some(3.4)
    const vy = 1 + Math.random() * 2.2
    const vz = -wz * 1.6 + some(3.4)
    if (f === 'flame') i < 2 ? fx.flame(x, y, z, vx * 0.4, vy * 0.5, vz * 0.4, 0.28, 17) : fx.spark(x, y, z, vx, vy, vz, floor)
    else if (f === 'tide') i < 1 ? fx.spray(x, y, z, vx * 0.3, 0.8, vz * 0.3, 0.45, 0.9) : fx.droplet(x, y, z, vx, vy, vz, floor)
    else if (f === 'stone') i < 1 ? smoke.dust(x, y, z, vx * 0.3, 0.5, vz * 0.3, 0.6, 0.7) : fx.grit(x, y, z, vx, vy, vz, floor)
    else fx.trail(toElement(f), x + some(0.3), y + some(0.3), z + some(0.3), vx * 1.6, vy * 0.6, vz * 1.6)
  }
}

/** Before the siege's own drawing of its shots, which forgets those that land in this picture. */
export function land(w: SiegeWorld, dt: number): void {
  const { fx, smoke, heightAt } = w['d']
  let n = 0
  for (const b of w['flying'] as Flying[]) {
    if (b.t + dt < b.time) {
      if (!b.hero) continue
      P[0] = b.t / b.time
      wayOf(b)
      b.owed = (b.owed ?? 0) + dt * SHOTS.trail
      for (; b.owed >= 1; b.owed--) fx.trail(toElement(b.f), P[0], P[1], P[2], P[3] * 3, P[4] * 3, P[5] * 3)
    } else if (b.hero || n < SHOTS.bursts) {
      n++
      P[0] = 1
      wayOf(b)
      burst(fx, smoke, b.f, b.bx, b.by, b.bz, P[3], P[5], heightAt(b.bx, b.bz))
    }
  }
}

/**
 * After it: the dots of the soldiers' shots made into heads, drawn out along their way, and a dim tail behind each. (The turrets'
 * answer comes first in the mesh and stays as it is.)
 */
export function draw(w: SiegeWorld): number {
  const bolts = w['bolts']
  const flying = w['flying'] as Flying[]
  const { shots } = w['match'].counter
  const m = bolts.instanceMatrix.array
  const c = bolts.instanceColor!.array
  const most = bolts.instanceMatrix.count
  const { count } = bolts
  let n = 0
  for (let i = 0; i < shots.length; i++) n += Math.min(3, shots[i].count)
  let end = count
  let drawn = 0
  // (the last thrown was put there first)
  for (let i = flying.length - 1; i >= 0 && n < count; i--, n++) {
    const b = flying[i]
    const look = LOOKS[b.f]
    const k = b.hero ? SHOTS.hero : 1
    P[0] = Math.min(1, b.t / b.time)
    wayOf(b)
    D[0] = look.thick * k
    D[1] = look.long * k
    D[2] = 0
    put(m, n)
    drawn++
    if (end < most) {
      const x = P[0] - b.ax
      const z = P[2] - b.az
      // (it reaches back from the head, no further than the hand it left)
      D[0] = look.wide * k
      D[1] = D[2] = Math.min(look.tail * k, 0.05 + Math.sqrt(x * x + z * z) / 2)
      put(m, end)
      for (let q = 0; q < 3; q++) c[end * 3 + q] = c[n * 3 + q] * SHOTS.dim
      end++
    }
    for (let q = 0; q < 3; q++) c[n * 3 + q] += (1 - c[n * 3 + q]) * SHOTS.white
  }
  bolts.count = end
  return drawn
}
