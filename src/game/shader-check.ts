// three.js reads each shader's log the first time it is drawn with. A phone takes a picture at any moment and the browser
// tells of it only later; a frame drawn in between got null for a log, and threw in the middle of the picture.
import type * as THREE from 'three'

/** Look for shader errors only while there is a picture to ask. Anything else the renderer does with a lost one is harmless. */
export function checkShadersWhileThere(renderer: THREE.WebGLRenderer): void {
  const gl = renderer.getContext()
  let wanted = renderer.debug.checkShaderErrors
  Object.defineProperty(renderer.debug, 'checkShaderErrors', {
    configurable: true,
    enumerable: true,
    get: () => wanted && !gl.isContextLost(),
    set: (on: boolean) => void (wanted = on),
  })
}
