// The board in the courtyard: where it stands (pure numbers), its prompt for the walker, and the thing itself.
import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { FACTION_COLORS, makeRng, type FactionId } from '../../core/index.ts'
import { distanceToPolygon, distanceToSegment, polygonsOverlap, type BaseLayout, type Polygon } from '../../layout/index.ts'
import type { InteractionPoint } from '../../walker/index.ts'

export const BOUNTY_ZONE = 'bounty-board'

/** Metres. `front`: where the reader stands before it. */
export const BOARD_SIZE = { width: 2.6, depth: 0.7, height: 2.75, front: 1.5 } as const

export interface BoardSpot {
  x: number
  z: number
  /** The face looks along +z at 0. */
  yaw: number
  /** The ground it covers, for colliders and for whoever places things after it. */
  area: Polygon
  point: InteractionPoint
}

/** Round the Spawn Plaza, the likeliest first: where a hero coming down either street sees it. */
const PLACES: readonly (readonly [number, number])[] = [
  [6.6, 14.2], [-6.6, 14.2], [7.4, -3.4], [-7.4, -3.4], [8, 1.5], [-8, 1.5], [5.6, -9.5], [-5.6, -9.5], [5.6, 19], [-5.6, 19],
]

function spotAt(x: number, z: number, yaw: number): BoardSpot {
  const s = Math.sin(yaw)
  const c = Math.cos(yaw)
  const w = BOARD_SIZE.width / 2
  const d = BOARD_SIZE.depth / 2
  const area = ([[-w, -d], [w, -d], [w, d], [-w, d]] as const).map(([a, b]) => ({ x: x + a * c + b * s, z: z + b * c - a * s }))
  const { front } = BOARD_SIZE
  return { x, z, yaw, area, point: { zoneId: BOUNTY_ZONE, label: 'Bounty Board', x: x + s * front, z: z + c * front, range: 2 } }
}

/** The first place by the plaza that is clear of the streets, of everybody who stands somewhere, of every other prompt
 *  and of `taken` (what stands there already). It faces the avenue. Null if there is none. */
export function findBoardSpot(layout: BaseLayout, taken: readonly Polygon[] = [], points: readonly InteractionPoint[] = []): BoardSpot | null {
  const solid = [...layout.solids.map((s) => s.area), ...taken]
  const people = [...layout.npcs, ...layout.interactions, layout.spawn]
  for (const [x, z] of PLACES) {
    const spot = spotAt(x, z, x > 0 ? -Math.PI / 2 : Math.PI / 2)
    const { area, point } = spot
    if (
      area.every((p) => layout.paths.every((w) => distanceToSegment(w.start, w.end, p.x, p.z) >= w.width / 2)) &&
      people.every((p) => distanceToPolygon(area, p.x, p.z) >= 1) &&
      points.every((p) => Math.hypot(p.x - point.x, p.z - point.z) >= 4) &&
      solid.every((s) => !polygonsOverlap(s, area) && distanceToPolygon(s, point.x, point.z) >= 0.6)
    ) return spot
  }
  return null
}

export interface BountyBoardProp {
  object: THREE.Group
  /** Something waits to be collected: the lantern over the board is lit. */
  setReady(on: boolean): void
  dispose(): void
}

const WOOD = 0x5a3f27
const WOOD_DARK = 0x3b2918
const PAPER = [0xe6d5ae, 0xdcc89b, 0xeee0bf]

/** Posts, planks, a little roof in the faction's colour, three notices with their seals, and a lantern. Two draw calls. */
export function createBountyBoardProp(faction: FactionId, o: { shadows?: boolean; seed?: number } = {}): BountyBoardProp {
  const rng = makeRng(o.seed ?? 81)
  const { main, dark, accent } = FACTION_COLORS[faction]
  const parts: THREE.BufferGeometry[] = []
  const put = (g: THREE.BufferGeometry, color: number, x: number, y: number, z: number, rx = 0, rz = 0): void => {
    g.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, 0, rz)).setPosition(x, y, z))
    const shade = new THREE.Color(color).multiplyScalar(0.9 + rng() * 0.2)
    const n = g.attributes.position.count
    g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(n * 3).map((_, i) => shade.toArray()[i % 3]), 3))
    parts.push(g)
  }
  const box = (w: number, h: number, d: number): THREE.BufferGeometry => new THREE.BoxGeometry(w, h, d)

  for (const side of [-1, 1]) {
    put(box(0.3, 0.24, 0.5), 0x77706a, side * 1.12, 0.1, 0)
    put(box(0.15, 2.45, 0.15), WOOD_DARK, side * 1.12, 1.22, 0)
  }
  for (let i = 0; i < 5; i++) put(box(2.2, 0.28, 0.06 - (i % 2) * 0.012), WOOD, 0, 0.86 + i * 0.28, 0.02)
  for (const y of [0.68, 2.16]) put(box(2.36, 0.09, 0.14), WOOD_DARK, 0, y, 0.03)
  for (const side of [-1, 1]) {
    put(box(2.75, 0.06, 0.5), main, 0, 2.5, side * 0.2, side * 0.48)
    put(box(2.79, 0.08, 0.06), dark, 0, 2.39, side * 0.42)
  }
  put(box(2.85, 0.1, 0.12), dark, 0, 2.62, 0)
  for (let i = 0; i < 3; i++) {
    const x = (i - 1) * 0.68
    const tilt = (rng() - 0.5) * 0.12
    put(box(0.5, 0.74, 0.012), PAPER[i], x, 1.45, 0.062, 0, tilt)
    for (let line = 0; line < 4; line++) put(box(line ? 0.34 : 0.24, 0.025, 0.004), 0x4a3a28, x, 1.67 - line * 0.1, 0.071, 0, tilt)
    const seal = new THREE.CylinderGeometry(0.06, 0.06, 0.02, 12)
    put(seal, main, x + 0.12, 1.2, 0.075, Math.PI / 2)
  }
  put(box(0.03, 0.14, 0.03), WOOD_DARK, 0, 2.3, 0.44)
  for (const y of [2.23, 1.99]) put(box(0.2, 0.03, 0.2), WOOD_DARK, 0, y, 0.44)

  const body = new THREE.Mesh(mergeGeometries(parts), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 }))
  for (const g of parts) g.dispose()
  const light = new THREE.MeshStandardMaterial({ color: 0x8a7a5c, emissive: accent, emissiveIntensity: 0, roughness: 0.6 })
  const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.2, 0.14).translate(0, 2.11, 0.44), light)
  body.castShadow = body.receiveShadow = !!o.shadows
  const object = new THREE.Group()
  object.name = BOUNTY_ZONE
  object.add(body, lamp)
  return {
    object,
    setReady(on) {
      light.emissiveIntensity = on ? 2.2 : 0
    },
    dispose() {
      object.removeFromParent()
      for (const m of [body, lamp]) {
        m.geometry.dispose()
        m.material.dispose()
      }
    },
  }
}
