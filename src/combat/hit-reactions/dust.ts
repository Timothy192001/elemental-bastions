// What a reaction throws up from the ground and off the body, with the game's own pooled particles.
import type { FxBus } from '../../game/fx.ts'
import type { Essence } from './config.ts'
import type { ReactionMachine } from './machine.ts'

export type DustKit = { glow: Pick<FxBus, 'land' | 'spark' | 'spray' | 'droplet' | 'pebble' | 'leaf'>; haze: Pick<FxBus, 'smoke' | 'mist'> }

const AMOUNT = { strike: 5, impact: 8, launch: 0.75, stone: 1, plain: 0.55, trail: 26 } as const
const spread = (k: number) => (Math.random() - 0.5) * 2 * k

function throwOff(e: Essence, n: number, x: number, y: number, z: number, floor: number, up: number, fx: DustKit): void {
  for (let i = 0; i < n; i++) {
    const vx = spread(1.6)
    const vz = spread(1.6)
    const vy = up * (0.5 + Math.random())
    if (e === 'flame') fx.glow.spark(x, y, z, vx * 1.5, vy * 1.6, vz * 1.5, floor)
    else if (e === 'tide') fx.glow.droplet(x, y, z, vx, vy, vz, floor)
    else if (e === 'stone') fx.glow.pebble(x, y, z, floor, vx, vz)
    else fx.glow.leaf(x, y, z, vx * 1.6, vy, vz * 1.6)
  }
}

export function reactionDust(m: ReactionMachine, dt: number, s: { baseY: number; height: number }, at: { x: number; z: number }, fx: DustKit): void {
  const b = m.blow
  const g = s.baseY
  const e = b?.essence ?? null
  const hard = b?.tier === 'launch' || b?.tier === 'down'
  for (const beat of m.beats) {
    if (beat === 'strike' && e && b?.tier !== 'light') throwOff(e, AMOUNT.strike, at.x, g + s.height + 1.2, at.z, g, 1, fx)
    if (beat === 'impact' && s.height < 0.4) {
      fx.glow.land(at.x, at.z, e === 'stone' ? AMOUNT.stone : AMOUNT.plain, false)
      if (e) throwOff(e, AMOUNT.impact, at.x, g + 0.15, at.z, g, 1.8, fx)
    }
  }
  if (!b || m.phase !== 'skid' || (!hard && b.tier !== 'medium') || s.height > 0.1) return
  // dust from under the sliding feet, by the second and not by the frame
  if (Math.random() > dt * AMOUNT.trail) return
  const x = at.x + spread(0.25)
  const z = at.z + spread(0.25)
  if (e === 'tide') fx.haze.mist(x, g + 0.1, z, spread(0.4), 0.3, spread(0.4), 0.6, 14)
  else fx.haze.smoke(x, g + 0.1, z, spread(0.5), 0.35, spread(0.5), 0.7, 14, 0.55)
}
