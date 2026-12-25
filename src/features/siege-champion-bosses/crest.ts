// The four crests, one drawing each: cut out of metal over a champion's back, and painted beside its name.
import * as THREE from 'three'
import type { FactionId } from '../../bases/core/index.ts'

type P = readonly [number, number]
/** A closed line of curves: from each point to the next through the control between them. */
function curl(start: P, ...to: readonly (readonly [cx: number, cy: number, x: number, y: number])[]): THREE.Shape {
  const s = new THREE.Shape()
  s.moveTo(...start)
  for (const [cx, cy, x, y] of to) s.quadraticCurveTo(cx, cy, x, y)
  s.closePath()
  return s
}

const turned = (s: THREE.Shape, a: number): THREE.Shape =>
  new THREE.Shape(s.getPoints(8).map((p) => new THREE.Vector2(p.x * Math.cos(a) - p.y * Math.sin(a), p.x * Math.sin(a) + p.y * Math.cos(a))))

const mirrored = (s: THREE.Shape): THREE.Shape => new THREE.Shape(s.getPoints(8).map((p) => new THREE.Vector2(-p.x, p.y)).reverse())

/** Each within -1..1, y up. */
export const CRESTS: Readonly<Record<FactionId, () => THREE.Shape[]>> = {
  // three tongues of flame over a brazier's rim
  flame: () => {
    const side = curl([0.36, -0.55], [0.3, -0.1, 0.62, 0.55], [0.62, 0.15, 0.98, 0.1], [0.98, -0.5, 0.36, -0.55])
    return [curl([0, -0.6], [-0.62, -0.1, -0.12, 0.35], [-0.1, 0.7, 0.12, 1], [0.16, 0.6, 0.34, 0.3], [0.5, -0.2, 0, -0.6]), side, mirrored(side),
      curl([-0.9, -0.72], [0, -0.6, 0.9, -0.72], [0.6, -1, 0.3, -1], [0, -0.96, -0.3, -1], [-0.6, -1, -0.9, -0.72])]
  },
  // a wave that breaks to its left, over a second one
  tide: () => [
    curl([-0.95, -0.35], [-0.6, 0.95, 0.35, 0.95], [0.95, 0.9, 1, 0.3], [0.75, 0.6, 0.45, 0.42], [0.1, 0.15, 0.42, -0.3], [-0.2, -0.05, -0.95, -0.35]),
    curl([-1, -0.62], [-0.5, -0.25, 0, -0.55], [0.5, -0.85, 1, -0.45], [0.6, -1.05, 0, -0.85], [-0.5, -0.65, -1, -0.62]),
  ],
  // two peaks, split by a fault
  stone: () => {
    const s = (...p: P[]): THREE.Shape => new THREE.Shape(p.map(([x, y]) => new THREE.Vector2(x, y)))
    return [s([-1, -0.75], [-0.12, -0.75], [0.02, -0.2], [-0.16, 0.15], [-0.02, 0.62], [-0.22, 0.95], [-0.52, 0.4]), s([0.08, -0.75], [1, -0.75], [0.55, 0.3], [0.36, 0.42], [0.16, 0.05], [0.24, -0.2])]
  },
  // three blades of wind round an eye
  gale: () => {
    const b = curl([0.16, 0.26], [0.75, 0.42, 0.78, -0.12], [1.12, 0.62, 0.42, 0.88], [-0.12, 0.98, -0.42, 0.62], [0.08, 0.72, 0.16, 0.26])
    return [0, 1, 2].map((i) => turned(b, (i * Math.PI * 2) / 3))
  },
}

/** Cut from a sheet of metal, facing +z. */
export function crestGeometry(faction: FactionId): THREE.BufferGeometry {
  return new THREE.ExtrudeGeometry(CRESTS[faction](), { depth: 0.12, bevelEnabled: true, bevelSize: 0.035, bevelThickness: 0.035, bevelSegments: 1, curveSegments: 6 }).translate(0, 0, -0.06)
}

/** The same on a page's canvas, `r` pixels each way from (x, y). */
export function paintCrest(g: CanvasRenderingContext2D, faction: FactionId, x: number, y: number, r: number): void {
  g.beginPath()
  for (const s of CRESTS[faction]()) {
    s.getPoints(10).forEach((p, i) => (i ? g.lineTo(x + p.x * r, y - p.y * r) : g.moveTo(x + p.x * r, y - p.y * r)))
    g.closePath()
  }
}
