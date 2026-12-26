// Two places where three.js throws once a phone has taken a picture, or its screen was closed while it was being made ready.
import type * as THREE from 'three'

/**
 * three.js reads each shader's log the first time it is drawn with. A phone takes a picture at any moment and the browser
 * tells of it only later: a frame drawn in between got null for a log. Errors are looked for only while there is a picture.
 */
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

/**
 * For a renderer that comes and goes with its screen. three.js's `compileAsync` goes on asking after every material's
 * program and throws where one was freed meanwhile, and whoever waits waits for ever. Here a freed one is forgotten, and a
 * lost picture is waited for no longer. (The match's renderer has the like of it in game.ts, `compileIntoScene`.)
 */
export function steadyRenderer(renderer: THREE.WebGLRenderer): void {
  checkShadersWhileThere(renderer)
  const gl = renderer.getContext()
  renderer.compileAsync = (scene, camera, target = null) => {
    const left = renderer.compile(scene, camera, target)
    return new Promise((done) => {
      const look = (): void => {
        for (const m of left) {
          const { currentProgram: p } = renderer.properties.get(m) as { currentProgram?: { isReady(): boolean } }
          if (!p || p.isReady()) left.delete(m)
        }
        if (!left.size || gl.isContextLost()) done(scene)
        else setTimeout(look, 10)
      }
      look()
    })
  }
}
