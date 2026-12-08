// Footprints and drag marks (MASTER_PLAN 3.4): pure rules for when a fighter leaves a mark on the
// ground and how marks fade. The drawing lives in ground-marks.ts.

export const TRACKS = {
  /** Metres between footprints (one boot, then the other). */
  stride: 0.8,
  /** How far each boot print sits to the side of the path, metres. */
  side: 0.13,
  /** Metres between drag-mark segments while skidding or rolling. */
  dragEvery: 0.45,
  /** Seconds a mark lasts in full, then the seconds it takes to fade (gone at 20 s). */
  fadeFrom: 13,
  life: 20,
  /** Marks kept at once (the oldest is reused first). */
  maxMarks: 320,
  /** Only fighters this close to the camera leave marks (metres). */
  near: 45,
  /** A jump in position bigger than this in one step is a teleport or respawn, not a walk. */
  teleport: 3,
}

export interface TrackState {
  x: number
  z: number
  /** Metres walked since the last footprint, and since the last drag segment. */
  walked: number
  dragged: number
  left: boolean
  started: boolean
}

export interface Mark {
  kind: 'foot' | 'drag'
  x: number
  z: number
  /** Direction of travel (radians, atan2(dx, dz)). */
  yaw: number
  /** Length along the path (drag marks stretch over the segment). */
  len: number
}

export function makeTrackState(): TrackState {
  return { x: 0, z: 0, walked: 0, dragged: 0, left: false, started: false }
}

/**
 * Step one fighter's tracks. `grounded`: feet on the ground (not in the air, not in water).
 * `skidding`: sliding along the ground (dodge roll, knock-back, guard skid) — leaves a drag mark
 * instead of footprints. Pushes any new marks into `out`.
 */
export function stepTracks(s: TrackState, x: number, z: number, grounded: boolean, skidding: boolean, out: Mark[]): void {
  const dx = x - s.x
  const dz = z - s.z
  const d = Math.hypot(dx, dz)
  if (!s.started || d > TRACKS.teleport) {
    s.started = true
    s.x = x
    s.z = z
    s.walked = 0
    s.dragged = 0
    return
  }
  if (d < 1e-4) return
  const yaw = Math.atan2(dx, dz)
  if (!grounded) {
    // in the air: nothing, and the next landing starts a fresh stride
    s.walked = TRACKS.stride * 0.5
    s.dragged = 0
  } else if (skidding) {
    s.dragged += d
    if (s.dragged >= TRACKS.dragEvery) {
      // a streak covering the stretch since the last one, centred on it
      const len = s.dragged
      out.push({ kind: 'drag', x: x - (dx / d) * len * 0.5, z: z - (dz / d) * len * 0.5, yaw, len })
      s.dragged = 0
    }
    s.walked = 0
  } else {
    s.dragged = 0
    s.walked += d
    if (s.walked >= TRACKS.stride) {
      s.walked -= TRACKS.stride
      s.left = !s.left
      // to the side of the path: right of travel is (-cos yaw, sin yaw) in this game's axes
      const k = s.left ? -TRACKS.side : TRACKS.side
      out.push({ kind: 'foot', x: x - Math.cos(yaw) * k, z: z + Math.sin(yaw) * k, yaw, len: 0.3 })
    }
  }
  s.x = x
  s.z = z
}

/** How strongly a mark shows at `age` seconds: full, then a smooth fade to nothing at TRACKS.life. */
export function markAlpha(age: number): number {
  if (age < 0) return 0
  if (age <= TRACKS.fadeFrom) return 1
  if (age >= TRACKS.life) return 0
  const t = (age - TRACKS.fadeFrom) / (TRACKS.life - TRACKS.fadeFrom)
  return 1 - t * t * (3 - 2 * t)
}
