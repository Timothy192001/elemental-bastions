// Puts a base walker on screen: the only file here that knows three.js (types only, so node can still load it).
import type * as THREE from 'three'
import type { BaseWalker } from './walker.ts'

/** Stands the figure where the walker is and the camera behind it. Call after `walker.update`. */
export function placeWalker(walker: BaseWalker, figure: THREE.Object3D, camera: THREE.Camera): void {
  const s = walker.state
  figure.position.set(s.x, walker.groundY, s.z)
  figure.rotation.y = s.yaw
  const c = walker.cameraSpot()
  camera.position.set(c.x, c.y, c.z)
  camera.lookAt(c.aimX, c.aimY, c.aimZ)
}
