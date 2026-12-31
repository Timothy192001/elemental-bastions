// The bank of smoke on the field: soft cards of the game's own pool, let go over the road all the while it lies there. No mesh,
// light, shader or draw call of its own, and nothing is made in a frame.
import { makeRng } from '../../bases/core/index.ts'
import { plumes } from '../../game/plumes.ts'
import { BANK, SCREEN, VEIL } from './rules.ts'
import type { SmokeScreen } from './siege.ts'

interface Point { readonly x: number; readonly y: number; readonly z: number }

/** Squared distance over the ground from (x, z) to the way from a to b. */
export function besides(x: number, z: number, ax: number, az: number, bx: number, bz: number): number {
  const ex = bx - ax, ez = bz - az, long = ex * ex + ez * ez
  let u = long > 0 ? ((x - ax) * ex + (z - az) * ez) / long : 0
  u = u < 0 ? 0 : u > 1 ? 1 : u
  const dx = x - ax - ex * u, dz = z - az - ez * u
  return dx * dx + dz * dz
}

export class Bank {
  /** Cards let go so far, for checks. */
  made = 0
  private readonly rng = makeRng(7717)
  private due = 0

  /** With each step of the siege, `dt` of its seconds. `eye`: the camera. */
  update(dt: number, screen: SmokeScreen, tier: 'low' | 'medium' | 'high', ground: (x: number, z: number) => number, eye: Point): void {
    const p = plumes()
    if (!screen.road || !p || screen.t > SCREEN.rise + SCREEN.life - BANK.last) {
      this.due = 0
      return
    }
    const { rng } = this
    const each = (BANK.life[0] + BANK.life[1]) / 2
    this.due += (dt * BANK.live[tier] * (screen.t < SCREEN.rise ? BANK.rush : 1)) / each
    const hero = screen.match.hero
    const { tones } = VEIL[screen.match.o.attacker]
    while (this.due >= 1) {
      this.due--
      let x = 0, z = 0, free = false
      for (let i = 0; i < BANK.tries && !free; i++) {
        z = screen.from + 1 + rng() * (SCREEN.deep - 3.5)
        x = screen.across(z) + (rng() * 2 - 1) * (SCREEN.half - 1)
        free = !hero || besides(x, z, hero.x, hero.z, eye.x, eye.z) >= BANK.clear * BANK.clear
      }
      if (!free) continue
      const a = rng(), b = rng(), c = rng()
      const floor = ground(x, z)
      p.smoke(
        x, floor + 1 + a * 1.6, z, (b - 0.5) * 1.6, 0.25, (c - 0.5) * 1.6,
        BANK.life[0] + (BANK.life[1] - BANK.life[0]) * b, BANK.size[0] + (BANK.size[1] - BANK.size[0]) * c,
        floor, tones[a < 0.5 ? 0 : 1], BANK.strength, 0.1,
      )
      this.made++
    }
  }
}
