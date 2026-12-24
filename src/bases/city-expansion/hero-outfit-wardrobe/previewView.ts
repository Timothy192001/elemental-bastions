// While the panel is open: the hero stands still and faces the camera, which goes to the side with room for the
// whole hero (told of no walls, it stays on the line it already saw them along). A drag, or `turnRound`, shows the back.
import * as THREE from 'three'
import { buildShapes, castLine, type BaseCollider, type Shape } from '../../walker/index.ts'

export interface WardrobeStage {
  camera: THREE.PerspectiveCamera
  /** What the host stands and turns, feet at its origin (`BaseHero.root`). */
  figure: THREE.Object3D
  /** Drags on this turn the hero: the canvas. */
  surface: HTMLElement
  /** The walls and things round the hero, as the walker knows them. */
  colliders?: () => readonly BaseCollider[]
}

export const VIEW = {
  /** what it looks at, over the feet, and how much height must fit (m) */
  aim: 0.95,
  tall: 2.7,
  /** with walls known: its height over the feet, what it keeps off them, and the sides it tries (m, m) */
  eye: 1.35,
  pad: 0.3,
  sides: 24,
  /** radians a pixel of drag, and how fast hero and camera settle (1/s) */
  drag: 0.01,
  ease: 7,
} as const

/** How far off the camera has the whole hero in the picture; `share` of its height is free. */
export function viewDistance(fov: number, share: number): number {
  return VIEW.tall / (2 * Math.tan((fov * Math.PI) / 360) * Math.max(0.2, share))
}

/** The side to look from: the first with `far` metres free, starting at `yaw` and going round both ways; else the longest. */
export function clearSide(shapes: readonly Shape[], x: number, z: number, yaw: number, far: number): { yaw: number; room: number } {
  let best = { yaw, room: -1 }
  for (let i = 0; i < VIEW.sides; i++) {
    const a = yaw + (Math.ceil(i / 2) * (i % 2 ? 1 : -1) * Math.PI * 2) / VIEW.sides
    const dx = Math.sin(a)
    const dz = Math.cos(a)
    let room = far
    for (const s of [0, -VIEW.pad, VIEW.pad]) room = Math.min(room, castLine(shapes, x + dz * s, z - dx * s, dx, dz, far + VIEW.pad, VIEW.aim, 0) - VIEW.pad)
    if (room > best.room + 1e-3) best = { yaw: a, room }
    if (room >= far - 1e-3) break
  }
  return best
}

type Edges = Pick<DOMRect, 'left' | 'top' | 'width'>
/** Upright phones: the panel is a sheet at the bottom. */
const isSheet = (panel: Edges, w: number): boolean => panel.left <= 0 && panel.width >= w

/** Shifts the picture so that its middle is the middle of what the panel leaves free. `null`: the whole screen again. */
export function frameBeside(camera: THREE.PerspectiveCamera, w: number, h: number, panel: Edges | null): void {
  if (!panel) return void camera.clearViewOffset()
  const sheet = isSheet(panel, w)
  camera.setViewOffset(w, h, sheet ? 0 : (w - panel.left) / 2, sheet ? (h - panel.top) / 2 : 0, w, h)
}

export class PreviewView {
  private readonly stage: WardrobeStage
  private readonly from = new THREE.Vector3()
  private readonly feet = new THREE.Vector3()
  private readonly spot = new THREE.Vector3()
  private readonly look = new THREE.Vector3()
  private room = 0
  private yawWas = 0
  private facing = 0
  private turn = 0
  private finger = -1
  private fingerX = 0
  private on = false

  constructor(stage: WardrobeStage) {
    this.stage = stage
  }

  begin(w: number, h: number, panel: Edges): void {
    if (this.on) return
    this.on = true
    const { camera, figure, surface, colliders } = this.stage
    figure.getWorldPosition(this.feet)
    this.look.copy(this.feet)
    this.look.y += VIEW.aim
    this.spot.copy(camera.position)
    this.from.subVectors(camera.position, this.look)
    this.room = Math.max(0.5, this.from.length())
    if (colliders) {
      const side = clearSide(buildShapes(colliders()), this.feet.x, this.feet.z, Math.atan2(this.from.x, this.from.z), this.wanted(w, h, panel))
      this.room = Math.max(0.5, side.room)
      this.from.set(Math.sin(side.yaw) * this.room, VIEW.eye - VIEW.aim, Math.cos(side.yaw) * this.room)
      // (a cut: on the way there it could pass through a wall)
      this.spot.copy(this.look).add(this.from)
    }
    this.from.normalize()
    this.yawWas = figure.rotation.y
    this.facing = Math.atan2(this.from.x, this.from.z)
    this.turn = 0
    surface.addEventListener('pointerdown', this.down)
    window.addEventListener('pointermove', this.move)
    window.addEventListener('pointerup', this.up)
    window.addEventListener('pointercancel', this.up)
  }

  /** Every frame while open, before the picture is drawn. */
  update(dt: number, w: number, h: number, panel: Edges): void {
    if (!this.on) return
    const { camera, figure } = this.stage
    const k = 1 - Math.exp(-dt * VIEW.ease)
    const left = this.facing + this.turn - figure.rotation.y
    figure.rotation.y += Math.atan2(Math.sin(left), Math.cos(left)) * k
    const far = Math.min(this.room, this.wanted(w, h, panel))
    const to = this.from.clone().multiplyScalar(far).add(this.look)
    camera.position.copy(this.spot.lerp(to, k))
    camera.lookAt(this.look)
    frameBeside(camera, w, h, panel)
    camera.updateMatrixWorld()
  }

  private wanted(w: number, h: number, panel: Edges): number {
    return viewDistance(this.stage.camera.fov, isSheet(panel, w) ? panel.top / h : 1)
  }

  turnRound(): void {
    this.turn += Math.PI
  }

  end(): void {
    if (!this.on) return
    this.on = false
    this.finger = -1
    const { camera, figure, surface } = this.stage
    figure.rotation.y = this.yawWas
    camera.clearViewOffset()
    surface.removeEventListener('pointerdown', this.down)
    window.removeEventListener('pointermove', this.move)
    window.removeEventListener('pointerup', this.up)
    window.removeEventListener('pointercancel', this.up)
  }

  private readonly down = (e: PointerEvent): void => {
    if (this.finger >= 0) return
    this.finger = e.pointerId
    this.fingerX = e.clientX
  }

  private readonly move = (e: PointerEvent): void => {
    if (e.pointerId !== this.finger) return
    this.turn += (e.clientX - this.fingerX) * VIEW.drag
    this.fingerX = e.clientX
  }

  private readonly up = (e: PointerEvent): void => {
    if (e.pointerId === this.finger) this.finger = -1
  }
}
