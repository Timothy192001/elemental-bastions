// Window outlines, worked out from one rule: how far the edge is from the middle, by angle. Pure.
import type { WindowShape } from './themes.ts'
import type { V2 } from './mesh-kit.ts'

const cutOf = (w: number, h: number): number => Math.min(w, h) * 0.27

export function edgeAt(shape: WindowShape, w: number, h: number, angle: number): number {
  const c = Math.cos(angle)
  const s = Math.sin(angle)
  const rect = Math.min(w / 2 / Math.max(1e-9, Math.abs(c)), h / 2 / Math.max(1e-9, Math.abs(s)))
  const oval = 1 / Math.hypot(c / (w / 2), s / (h / 2))
  if (shape === 'round') return oval
  if (shape === 'arch') return s > 0 ? oval : rect
  if (shape === 'octagon') return Math.min(rect, (w / 2 + h / 2 - cutOf(w, h)) / (Math.abs(c) + Math.abs(s)))
  return rect
}

/** Angles round the outline, corners of the outline and of the hole it is cut from included. */
export function outlineAngles(shape: WindowShape, w: number, h: number): number[] {
  const corner = Math.atan2(h, w)
  const set = [corner, Math.PI - corner, Math.PI + corner, 2 * Math.PI - corner]
  if (shape === 'octagon') {
    const c = cutOf(w, h)
    for (const [x, y] of [[w / 2, h / 2 - c], [w / 2 - c, h / 2]]) {
      const a = Math.atan2(y, x)
      set.push(a, Math.PI - a, Math.PI + a, 2 * Math.PI - a)
    }
  } else if (shape !== 'rect') {
    const n = 12
    for (let i = 0; i < n; i++) if (shape === 'round' || i <= n / 2) set.push((i / n) * Math.PI * 2)
  }
  set.sort((a, b) => a - b)
  return set.filter((a, i) => i === 0 || a - set[i - 1] > 1e-4)
}

export function outline(shape: WindowShape, w: number, h: number, inset = 0): V2[] {
  return outlineAngles(shape, w, h).map((a) => {
    // Straight sides stay parallel: a smaller outline of the same kind, not a scaled one.
    const r = edgeAt(shape, w - inset * 2, h - inset * 2, a)
    return [Math.cos(a) * r, Math.sin(a) * r]
  })
}

/** The piece of the line through (x, y) along (dx, dy) that lies inside the outline, or null. */
export function clipLine(shape: WindowShape, w: number, h: number, x: number, y: number, dx: number, dy: number): [V2, V2] | null {
  const inside = (t: number): boolean => {
    const px = x + dx * t
    const py = y + dy * t
    return Math.hypot(px, py) <= edgeAt(shape, w, h, Math.atan2(py, px)) + 1e-9
  }
  const reach = Math.hypot(w, h)
  const mid = -(x * dx + y * dy) / (dx * dx + dy * dy)
  if (!inside(mid)) return null
  const far = (sign: number): V2 => {
    let a = 0
    let b = reach
    for (let i = 0; i < 24; i++) {
      const m = (a + b) / 2
      if (inside(mid + sign * m)) a = m
      else b = m
    }
    return [x + dx * (mid + sign * a), y + dy * (mid + sign * a)]
  }
  return [far(-1), far(1)]
}
