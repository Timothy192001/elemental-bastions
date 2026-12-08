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
  const hasFoe = it.foeX !== null && it.foeZ !== null && frames(it.foeX, it.foeZ, it.fwdX, it.fwdZ)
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
  const frameZoom = Math.min(CAMERA.frameMaxZoom, foeD * CAMERA.framePerM) * st.frameW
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
