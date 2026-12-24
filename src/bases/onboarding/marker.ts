// Where the guide's marker goes on the screen (pure): over its place while that is in view, else at the edge of the
// view on the side to turn to. `elements` are three.js matrices (column by column); nothing is allocated.

export interface GuideCamera {
  matrixWorldInverse: { elements: ArrayLike<number> }
  projectionMatrix: { elements: ArrayLike<number> }
}

export interface MarkerSpot {
  /** pixels from the top left */
  x: number
  y: number
  /** at the edge, pointing to a place out of view */
  edge: boolean
  /** at the edge: the way it points (radians, clockwise from up) */
  turn: number
}

/** How near the edges it may come (px): clear of the hint at the top and the prompt at the bottom. */
export interface MarkerRoom {
  top: number
  side: number
  bottom: number
}

export function placeMarker(cam: GuideCamera, x: number, y: number, z: number, w: number, h: number, room: MarkerRoom, out: MarkerSpot): MarkerSpot {
  const v = cam.matrixWorldInverse.elements
  const p = cam.projectionMatrix.elements
  const vx = v[0] * x + v[4] * y + v[8] * z + v[12]
  const vy = v[1] * x + v[5] * y + v[9] * z + v[13]
  const vz = v[2] * x + v[6] * y + v[10] * z + v[14]
  const depth = -vz
  const midX = w / 2
  const midY = (room.top + h - room.bottom) / 2
  if (depth > 0.1) {
    const sx = ((p[0] * vx) / depth + 1) * midX
    const sy = (1 - (p[5] * vy) / depth) * (h / 2)
    if (sx >= room.side && sx <= w - room.side && sy <= h - room.bottom && sy >= 0) {
      out.x = sx
      // (close up the place's head goes under the hint: the marker waits just below it)
      out.y = Math.max(room.top, sy)
      out.edge = false
      out.turn = 0
      return out
    }
  }
  // out of view: to the side it is on, lower the more it is behind
  const a = Math.atan2(vx, depth)
  const dx = Math.sin(a)
  const dy = -Math.cos(a)
  const kx = Math.abs(dx) > 1e-6 ? (midX - room.side) / Math.abs(dx) : Infinity
  const ky = Math.abs(dy) > 1e-6 ? (h - room.top - room.bottom) / 2 / Math.abs(dy) : Infinity
  const k = Math.max(0, Math.min(kx, ky))
  out.x = midX + dx * k
  out.y = midY + dy * k
  out.edge = true
  out.turn = a
  return out
}
