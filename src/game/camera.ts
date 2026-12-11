// Camera feel (MASTER_PLAN 2.8): pure rules for the third-person camera, no Three.js.
// game.ts owns the camera itself; it asks this module how far back to sit, how wide to look,
// where to aim when a foe is close, and how high the camera must be to stay clear of the ground.

export const CAMERA = {
  // How fast the camera position catches up with where it wants to be (per second). Lower = more lag.
  lag: 9,
  // Over-the-shoulder offset to the right (m).
  shoulder: 0.72,
  // Base field of view (degrees).
  fov: 58,
  // At a sprint (from sprintFrom to sprintFull m/s) the camera eases back by sprintZoom m and widens by sprintFov°.
  sprintFrom: 6,
  sprintFull: 8.5,
  sprintZoom: 0.8,
  sprintFov: 3,
  // In flight: further back and wider.
  flyZoom: 2.2,
  flyFov: 6,
  // How fast zoom and field of view follow (per second): slow, so it feels like a film camera.
  zoomEase: 2.2,
  // Fights: a foe within frameRange m (and not behind the camera) pulls the aim frameShare of the way
  // toward it (at most frameMaxShift m) and backs the camera off by framePerM per metre of distance
  // (at most frameMaxZoom), so both fighters stay in frame. Eased in and out at frameEase per second.
  frameRange: 8,
  frameShare: 0.35,
  frameMaxShift: 2.2,
  framePerM: 0.14,
  frameMaxZoom: 1.1,
  frameEase: 3,
  // The camera stays this far above the ground under it and around it, and the line from the aim
  // point to the camera stays lineClear above the ground.
  groundClear: 0.7,
  lineClear: 0.35,
  // Shake: camera shake only for hits this big (trauma per hit); smaller hits do not shake.
  shakeMin: 0.25,
} as const

export interface CamFeel {
  // Extra distance behind the player (m), field of view (degrees).
  zoom: number
  fov: number
  // Framing weight 0..1 and the aim shift it is easing toward / holding (world x, z offset).
  frameW: number
  shiftX: number
  shiftZ: number
}

export function makeCamFeel(): CamFeel {
  return { zoom: 0, fov: CAMERA.fov, frameW: 0, shiftX: 0, shiftZ: 0 }
}

export interface CamInput {
  // Player's horizontal speed (m/s) and whether they are flying.
  speed: number
  flying: boolean
  // Offset from the player to the nearest foe worth framing (null = none).
  foeX: number | null
  foeZ: number | null
  // Camera forward on the ground (sin yaw, cos yaw).
  fwdX: number
  fwdZ: number
  reduceMotion: boolean
  // Step 39: the foe is the lock-on target (framed at any range up to LOCK_CAM.range, backing off by lockPull)
  locked?: boolean
}

const ease = (rate: number, dt: number) => 1 - Math.exp(-rate * Math.max(0, dt))
const clamp01 = (v: number) => Math.max(0, Math.min(1, v))

/** Should this foe be framed? Close enough and not behind the camera. */
export function frames(dx: number, dz: number, fwdX: number, fwdZ: number): boolean {
  const d = Math.hypot(dx, dz)
  if (d > CAMERA.frameRange || d < 0.01) return false
  return (dx * fwdX + dz * fwdZ) / d > -0.25
}

/** Step the camera feel one frame. */
export function stepCamFeel(st: CamFeel, dt: number, it: CamInput): void {
  const sprint = clamp01((it.speed - CAMERA.sprintFrom) / (CAMERA.sprintFull - CAMERA.sprintFrom))
  const hasFoe = it.foeX !== null && it.foeZ !== null && (it.locked ? Math.hypot(it.foeX, it.foeZ) <= LOCK_CAM.range : frames(it.foeX, it.foeZ, it.fwdX, it.fwdZ))
  // framing: ease the weight; while a foe is framed, keep its offset (so easing out does not jump)
  st.frameW += ((hasFoe ? 1 : 0) - st.frameW) * ease(CAMERA.frameEase, dt)
  if (hasFoe) {
    const dx = it.foeX as number
    const dz = it.foeZ as number
    const d = Math.hypot(dx, dz)
    const shift = Math.min(CAMERA.frameMaxShift, d * CAMERA.frameShare)
    st.shiftX = (dx / d) * shift
    st.shiftZ = (dz / d) * shift
  }
  const foeD = Math.hypot(st.shiftX, st.shiftZ) / CAMERA.frameShare
  const lockD = it.locked && hasFoe ? Math.hypot(it.foeX as number, it.foeZ as number) : 0
  const frameZoom = Math.max(Math.min(CAMERA.frameMaxZoom, foeD * CAMERA.framePerM), lockPull(lockD)) * st.frameW
  const wantZoom = it.flying ? CAMERA.flyZoom : sprint * CAMERA.sprintZoom
  // the zoom follows the largest wish (flight / sprint, or a fight)
  const target = Math.max(wantZoom, frameZoom)
  st.zoom += (target - st.zoom) * ease(CAMERA.zoomEase, dt)
  // a wider view only without Reduce Motion (a changing field of view can upset some players)
  const wantFov = it.reduceMotion ? CAMERA.fov : CAMERA.fov + (it.flying ? CAMERA.flyFov : sprint * CAMERA.sprintFov)
  st.fov += (wantFov - st.fov) * ease(CAMERA.zoomEase, dt)
}

/**
 * The lowest height the camera may sit at so it is not in the ground: clear of the ground under it
 * and around it, and the line from the aim point (ax, ay, az) to the camera (cx, cz) clear of
 * the hills in between.
 */
export function cameraFloor(
  ax: number,
  ay: number,
  az: number,
  cx: number,
  cz: number,
  ground: (x: number, z: number) => number,
): number {
  let floor = -Infinity
  const r = 0.5
  for (const [ox, oz] of [[0, 0], [r, 0], [-r, 0], [0, r], [0, -r]]) floor = Math.max(floor, ground(cx + ox, cz + oz) + CAMERA.groundClear)
  // the sight line: at fraction t from the aim point, its height is ay + (camY - ay) * t, which must be
  // above ground + lineClear, so camY >= ay + (g + lineClear - ay) / t
  for (const t of [0.35, 0.55, 0.75, 0.9]) {
    const g = ground(ax + (cx - ax) * t, az + (cz - az) * t) + CAMERA.lineClear
    if (g > ay) floor = Math.max(floor, ay + (g - ay) / t)
  }
  return floor
}

/** Camera shake: only big hits count (each hit's trauma must reach CAMERA.shakeMin). */
export function shakes(trauma: number): boolean {
  return trauma >= CAMERA.shakeMin
}

/**
 * Look plan Step 39: the camera in the fight stance. It swings round to keep you and the lock-on target in
 * frame (the target `offset` radians off the centre line, on the side away from the shoulder), never faster
 * than `maxTurn` rad/s (`reduceTurn` with Reduce Motion), easing in at `ease`; a look by hand pauses it for
 * `handPause` s. It backs off `perM` m per metre past `pullFrom` (at most `maxPull`).
 */
export const LOCK_CAM = { offset: 0.16, maxTurn: 2.2, reduceTurn: 1.1, ease: 3.2, handPause: 0.7, pullFrom: 5, perM: 0.16, maxPull: 2.6, range: 24 }

/** The camera yaw after one frame of the lock-on swing (`bearing`: yaw from the player to the target). */
export function lockSwing(camYaw: number, bearing: number, dt: number, reduceMotion: boolean): number {
  const want = bearing + LOCK_CAM.offset
  const diff = Math.atan2(Math.sin(want - camYaw), Math.cos(want - camYaw))
  const max = (reduceMotion ? LOCK_CAM.reduceTurn : LOCK_CAM.maxTurn) * Math.max(0, dt)
  const step = diff * ease(LOCK_CAM.ease, dt)
  return camYaw + Math.max(-max, Math.min(max, step))
}

/** How far the camera backs off for a lock-on target `dist` m away. */
export function lockPull(dist: number): number {
  return Math.min(LOCK_CAM.maxPull, Math.max(0, dist - LOCK_CAM.pullFrom) * LOCK_CAM.perM)
}

/** Look plan Step 50: phone camera help. `CamAssist` is the setting (Controls tab "Camera follow"). */
export type CamAssist = 'off' | 'gentle' | 'strong'

export function normalizeAssist(v: unknown): CamAssist {
  return v === 'off' || v === 'strong' ? v : 'gentle'
}

export const RECENTER = {
  /** seconds without touching the look area before the camera starts to follow */
  wait: 1.5,
  /** running at least this fast (m/s) */
  minSpeed: 3,
  /** how fast it eases behind the run (share of the gap a second) and its cap (rad/s), per setting */
  ease: { off: 0, gentle: 0.9, strong: 2.2 } as Record<CamAssist, number>,
  maxTurn: { off: 0, gentle: 0.7, strong: 1.6 } as Record<CamAssist, number>,
  /** never swing round for a run toward the camera: only when the run is within this of the view (rad) */
  within: 2.2,
  /** look-ahead: the camera aims this many seconds of the run ahead, at most `aheadMax` m, eased */
  ahead: 0.12,
  aheadMax: 1.2,
  aheadEase: 3,
}

/** The camera's yaw after easing behind a run (`runYaw`, atan2(vx, vz)); unchanged while looking by hand. */
export function recenterYaw(camYaw: number, runYaw: number, idle: number, speed: number, mode: CamAssist, dt: number): number {
  if (mode === 'off' || idle < RECENTER.wait || speed < RECENTER.minSpeed) return camYaw
  let d = runYaw - camYaw
  d = Math.atan2(Math.sin(d), Math.cos(d))
  if (Math.abs(d) > RECENTER.within) return camYaw
  // eases in over the first half second after the wait, so it never starts with a jerk
  const k = Math.min(1, (idle - RECENTER.wait) / 0.5)
  const max = RECENTER.maxTurn[mode] * dt * k
  const step = Math.max(-max, Math.min(max, d * (1 - Math.exp(-RECENTER.ease[mode] * dt))))
  return camYaw + step
}

/** Where the camera aims ahead of the run (m along x, z). */
export function lookAhead(vx: number, vz: number): [number, number] {
  const x = vx * RECENTER.ahead
  const z = vz * RECENTER.ahead
  const m = Math.hypot(x, z)
  if (m <= RECENTER.aheadMax) return [x, z]
  return [(x / m) * RECENTER.aheadMax, (z / m) * RECENTER.aheadMax]
}

/** Step 50.3: touch look gain by finger speed: slow drags precise, fast flicks turn far. `px` moved in `ms`. */
export const TOUCH_LOOK = { slow: 0.8, fast: 1.7, from: 250, to: 2200 }

export function touchLookGain(px: number, ms: number): number {
  const speed = Math.abs(px) / Math.max(1, ms) * 1000
  const u = Math.max(0, Math.min(1, (speed - TOUCH_LOOK.from) / (TOUCH_LOOK.to - TOUCH_LOOK.from)))
  return TOUCH_LOOK.slow + (TOUCH_LOOK.fast - TOUCH_LOOK.slow) * u * u * (3 - 2 * u)
}

/** Look plan Step 52.3: shakes do not stack past a cap. A new shake on top of one already running adds only
 *  `stack` of the smaller one to the larger, never past `cap`. */
export const SHAKE = { cap: 0.85, stack: 0.35 }

export function stackTrauma(cur: number, add: number): number {
  if (!(add > 0)) return cur
  const hi = Math.max(cur, add)
  const lo = Math.min(cur, add)
  return Math.min(SHAKE.cap, hi + lo * SHAKE.stack)
}

/** Look plan Step 52.2: a short low camera when a core breaks near you: 1 s, skippable, not with Reduce Motion.
 *  The camera drops low beside the line from you to the core and looks up at it. */
export const CORE_CAM = { time: 1.0, ease: 0.25, range: 70, back: 6.5, side: 2.4, height: 0.7, lookUp: 2.6 }

/** Where the core-break camera sits (x, y above the ground there, z) and looks (x, y above the core's ground, z). */
export function coreCamSpot(px: number, pz: number, cx: number, cz: number, t: number): { x: number; y: number; z: number; lx: number; ly: number; lz: number } {
  let dx = cx - px
  let dz = cz - pz
  const d = Math.hypot(dx, dz) || 1
  dx /= d
  dz /= d
  // from the core back toward you, a little to the side, drifting sideways over the shot
  const back = Math.min(CORE_CAM.back, d * 0.8)
  const side = CORE_CAM.side * (0.7 + 0.6 * Math.min(1, t / CORE_CAM.time))
  return {
    x: cx - dx * back + -dz * side,
    y: CORE_CAM.height,
    z: cz - dz * back + dx * side,
    lx: cx,
    ly: CORE_CAM.lookUp,
    lz: cz,
  }
}

export function wantsCoreCam(dist: number, reduceMotion: boolean, pinned: boolean): boolean {
  return !reduceMotion && !pinned && dist <= CORE_CAM.range
}
