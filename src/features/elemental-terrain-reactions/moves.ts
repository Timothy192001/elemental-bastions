// Where the player's element moves lie on the field: every wall, wave, jet and flying stone the game keeps in its one list
// of things, told as marks. Read only, and only through `charged-techniques/seam.ts`.
import { toFaction } from '../../bases/core/index.ts'
import type { Field } from '../charged-techniques/seam.ts'
import type { Reactions, Side } from './rules.ts'

type Thing = Field['things'][number]

/** Still in the hands, under the feet or round a body: no element on the ground yet. */
const HELD: ReadonlySet<string> = new Set(['wedge', 'gauntlets', 'pull', 'orb', 'ride', 'slab', 'face', 'prison'])
/** From the hands outward, `len` long. */
const LONG: ReadonlySet<string> = new Set(['jet', 'stream', 'whip'])

/** Seconds between two looks, and how long what was seen counts: a little longer, so that nothing standing has gaps. */
export const EVERY = 0.1
const STANDS = 0.16
/** Higher over the ground than this it touches nothing (m). */
const HIGH = 2.6

const powerOf = (t: Thing): number => Math.min(1, 0.4 + 0.2 * Math.max(t.half, t.r) + (t.boost ? 0.25 : 0))

/** `sideOf`: whose thing it is. */
export function noteThings(things: readonly Thing[], sideOf: (by: number) => Side, to: Reactions): void {
  for (const t of things) {
    // (one that was cast away is loose, whatever it was)
    const loose = t.vx !== 0 || t.vz !== 0
    if (t.phase === 'end' || t.pt < 0 || t.y > HIGH || (HELD.has(t.kind) && !loose)) continue
    const faction = toFaction(t.el)
    const side = sideOf(t.by)
    const power = powerOf(t)
    const sin = Math.sin(t.yaw)
    const cos = Math.cos(t.yaw)
    if (LONG.has(t.kind)) {
      // a line of three: near its end, where it works, and on the way there
      for (let i = 1; i <= 3; i++) to.note(faction, side, t.x + (sin * t.len * i) / 3, t.z + (cos * t.len * i) / 3, 0.6 + t.r, power, sin, cos, STANDS)
    } else if (loose) {
      const v = Math.hypot(t.vx, t.vz)
      to.note(faction, side, t.x, t.z, Math.max(0.7, t.half, t.r), power, t.vx / v, t.vz / v, STANDS)
    } else to.note(faction, side, t.x, t.z, Math.max(0.7, t.half, t.r), power, sin, cos, STANDS)
  }
}
