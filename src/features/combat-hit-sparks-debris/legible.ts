// Small things that fly have to be seen on a phone: a chip of rock 3 cm wide is one pixel there. The shader makes whatever
// would be too few pixels wide bigger, less and less the bigger it is already, so small ones stay smaller than big ones and
// a large screen shows them as they are.
import * as THREE from 'three'

/** `ebSeen(w, least)`: times as big for something `w` pixels in half width that should be about `least`. */
export const SEEN_GLSL = /* glsl */ `
float ebSeen(float w, float least) { return min(2.4, sqrt(1.0 + least * least / max(w * w, 1e-4))); }`

const size = new THREE.Vector2()

/** How many of the page's pixels one metre is, seen from one metre off (the page's, not the card's: it is about eyes). */
export const pixelsPerMetre = (renderer: Pick<THREE.WebGLRenderer, 'getSize'>, camera: THREE.Camera): number =>
  renderer.getSize(size).y * 0.5 * camera.projectionMatrix.elements[5]
