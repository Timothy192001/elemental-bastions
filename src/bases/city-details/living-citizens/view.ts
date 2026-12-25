// Who of the people is in the picture. Their bodies are instanced, a whole trade in one draw call, so three.js draws all of
// them or none: on a phone, hundreds of thousands of triangles a frame for people behind the player's back. Phones' cities
// (`low`, without shadows) therefore leave out whoever the camera did not have in view, and do not pose them either.
//
// The view is the one the last picture was drawn with, whoever moved the camera since; each body's bound is wide enough for
// how far a view turns in a frame. A scene that says nothing of its pictures has everybody drawn.
import * as THREE from 'three'

export const PEOPLE = {
  /** Beyond `NEAR` people are posed every so many frames. A phone short of time may raise it (`mobile-fps-smoothness`). */
  every: 3,
  /** a body with what it carries (m), and what is added for each metre it is away: two or three frames of a fast turn */
  reach: 2.6,
  widen: 0.12,
}

const pictures = new WeakMap<THREE.Object3D, { frustum: THREE.Frustum; eye: THREE.Vector3; n: number }>()
const m = new THREE.Matrix4()
const ball = new THREE.Sphere()

/** Call it on a scene once: from then on it tells which people its pictures have in view. */
export function watchPictures(scene: THREE.Scene): void {
  const p = { frustum: new THREE.Frustum(), eye: new THREE.Vector3(), n: 0 }
  pictures.set(scene, p)
  const before = scene.onBeforeRender
  scene.onBeforeRender = function (...args) {
    before.apply(this, args)
    const camera = args[2]
    // (only what goes to the screen: not a mirror's or a portrait's own look at the scene)
    if ((args[3] as unknown) !== null) return
    p.eye.setFromMatrixPosition(camera.matrixWorld)
    p.frustum.setFromProjectionMatrix(m.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse))
    p.n++
  }
}

export class PeopleView {
  private last = 0
  private now: ReturnType<typeof pictures.get>

  /** Before a round of `has`: true if there has been a picture since the last one, so that it can be told. */
  look(of: THREE.Object3D): boolean {
    let root = of
    while (root.parent) root = root.parent
    this.now = pictures.get(root)
    if (!this.now || this.now.n === this.last) {
      this.now = undefined
      return false
    }
    this.last = this.now.n
    return true
  }

  /** Is somebody who stands here (in the world) in view, or nearly? */
  has(x: number, y: number, z: number): boolean {
    const { now } = this
    if (!now) return true
    ball.center.set(x, y + 1.2, z)
    ball.radius = PEOPLE.reach + ball.center.distanceTo(now.eye) * PEOPLE.widen
    return now.frustum.intersectsSphere(ball)
  }
}
