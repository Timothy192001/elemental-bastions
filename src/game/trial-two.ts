// Seconds are relative to the fight cue. The clip is a reference, not a scripted replay.
export function tideStride(t: number, dx: number, dz: number, speed: number) {
  const d = Math.hypot(dx, dz)
  if (!d) return { x: speed, z: 0 }
  const rush = t % 24 >= 19 && t % 24 < 21
  const radial = Math.max(-0.92, Math.min(0.88, ((rush ? 3 : 12) - d) / 4))
  const side = (Math.floor(t / 4.5) % 2 ? -1 : 1) * (rush ? 0.18 : 0.48)
  const k = speed / (d * Math.max(1, Math.hypot(radial, side)))
  return { x: (radial * dx - side * dz) * k, z: (radial * dz + side * dx) * k }
}

export function tideMove(turn: number, distance: number, canUseKit: boolean, incoming: boolean) {
  if (distance < 3.8) return 'back'
  if (canUseKit && (incoming || turn % 6 === 2)) return 'wall'
  if (canUseKit && turn % 3 === 1 && distance < 15) return 'control'
  return turn % 2 ? 'forward' : 'neutral'
}

// Seven launch lanes. Keep the combined damage budget of the original three stones.
export const stoneFan = [
  { side: 0, radius: .72, lift: 2.35, delay: 0 },
  { side: -1, radius: .48, lift: 1.35, delay: .08 },
  { side: 1, radius: .53, lift: 1.55, delay: .13 },
  { side: -2, radius: .57, lift: 2.65, delay: .21 },
  { side: 2, radius: .42, lift: 2.45, delay: .25 },
  { side: -3, radius: .36, lift: 1.62, delay: .32 },
  { side: 3, radius: .45, lift: 1.85, delay: .37 },
] as const
