// The soft room that lights a fighter shown by itself (main menu, character designer, dojo, stations). It is painted on
// the graphics card, so three.js cannot bring it back when a phone has taken the picture and given it back: the fighter
// stood there without it, dull and dark. Here it is painted again.
import * as THREE from 'three'
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js'
import { checkShadersWhileThere } from './shader-check.ts'

/** Lights `scene` for as long as `renderer` lives; the returned function frees it. */
export function roomLight(renderer: THREE.WebGLRenderer, scene: THREE.Scene): () => void {
  checkShadersWhileThere(renderer)
  let now: THREE.WebGLRenderTarget
  const paint = (): void => {
    const maker = new THREE.PMREMGenerator(renderer)
    const room = new RoomEnvironment()
    now = maker.fromScene(room, 0.04)
    room.dispose()
    maker.dispose()
    scene.environment = now.texture
  }
  paint()
  // (after three.js's own listener, which has made the renderer whole by then; the old light went with the old picture)
  const { domElement } = renderer
  domElement.addEventListener('webglcontextrestored', paint)
  return () => {
    domElement.removeEventListener('webglcontextrestored', paint)
    now.dispose()
  }
}
