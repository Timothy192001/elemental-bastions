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
