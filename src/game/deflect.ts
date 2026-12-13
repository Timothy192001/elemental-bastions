// Deflected shots (Tim, 13 Dec: "when you block an element ... it slides off the side and diminishes"), pure.
// A blocked or parried element shot no longer bursts on the guard: it glances off. It keeps the sideways part of
// its flight, is turned a little outward off the guard, slows, sinks and shrinks away while trailing its element.

export const DEFLECT = {
  /** seconds a glancing shot lives (blocked / parried) */
  life: 0.6,
  parryLife: 0.45,
  /** share of its speed it keeps at the moment it glances (blocked / parried: a parry flicks it away harder) */
  keep: 0.7,
  parryKeep: 0.95,
  /** how strongly it is turned outward off the guard, against its sideways run (0 = slides along the guard) */
  out: 0.45,
  /** at least this share of the turn goes sideways when the shot came in dead straight */
  headOnSide: 1,
  /** speed falls off by e^(-drag t) */
  drag: 2.2,
  /** the glance's lift (m/s) and how fast it then sinks (m/s²) */
  lift: 1.2,
  sink: 6,
  /** its size at the end of its life (share of the start) */
  endScale: 0.1,
  /** turns a second it tumbles */
  spin: 2.5,
  /** element trail particles a second at full size */
  trailRate: 40,
  /** never faster than this (m/s): a sniper-fast shot still reads as sliding off */
  maxSpeed: 22,
  /** contact sparks at the guard */
  sparks: 8,
}

export interface Glance2D {
  /** unit direction it glances away in */
  dx: number
  dz: number
  /** the side it went: +1 to the blocker's left of the incoming line, -1 to the right */
  side: number
}

/**
 * Which way a shot glances. (vx, vz): its velocity coming in. (nx, nz): from the blocker to where it struck (the
 * guard's outward normal; need not be unit). `pick` (-1 / +1) chooses the side for a dead-straight shot.
 */
export function glanceDir(vx: number, vz: number, nx: number, nz: number, pick = 1): Glance2D {
  let nl = Math.hypot(nx, nz)
  const vl = Math.hypot(vx, vz)
  if (nl < 1e-6) {
    // struck dead centre: the guard faces back along the shot
    if (vl < 1e-6) return { dx: 0, dz: 1, side: pick >= 0 ? 1 : -1 }
    nx = -vx
    nz = -vz
    nl = vl
  }
  nx /= nl
  nz /= nl
  // the sideways part of its flight along the guard
  const vn = vx * nx + vz * nz
  let tx = vx - vn * nx
  let tz = vz - vn * nz
  let tl = Math.hypot(tx, tz)
  if (tl < 0.12 * Math.max(vl, 1e-6) * DEFLECT.headOnSide) {
    // came in straight: sent off to one side
    const s = pick >= 0 ? 1 : -1
    tx = -nz * s
    tz = nx * s
    tl = 1
  }
  tx /= tl
  tz /= tl
  let dx = tx + nx * DEFLECT.out
  let dz = tz + nz * DEFLECT.out
  const dl = Math.hypot(dx, dz)
  dx /= dl
  dz /= dl
  // which side of the incoming line it went (cross of the incoming direction with the glance)
  const side = vl < 1e-6 ? 1 : Math.sign((vx * dz - vz * dx) / vl) || 1
  return { dx, dz, side }
}

/** Speed (m/s) `t` seconds into the glance from an incoming speed. */
export function glanceSpeed(incoming: number, t: number, parried: boolean): number {
  const v0 = Math.min(DEFLECT.maxSpeed, Math.abs(incoming) * (parried ? DEFLECT.parryKeep : DEFLECT.keep))
  return v0 * Math.exp(-DEFLECT.drag * Math.max(0, t))
}

/** Size (share of the start) `t` seconds into a glance of `life` seconds: holds at first, then shrinks away. */
export function glanceScale(t: number, life: number): number {
  const u = Math.max(0, Math.min(1, t / Math.max(1e-6, life)))
  return 1 - (1 - DEFLECT.endScale) * u * u * (3 - 2 * u)
}

export function glanceLife(parried: boolean): number {
  return parried ? DEFLECT.parryLife : DEFLECT.life
}
