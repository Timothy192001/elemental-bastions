// Four things that are no number once lit, each a few pixels wide on a grey page, through the glow as the game has it.
// `window.lab()` says how bright the page's far corner is without them, with them, and with them and the guard.
import * as THREE from 'three'
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js'
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js'
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js'
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js'
import { LuminosityHighPassShader } from 'three/addons/shaders/LuminosityHighPassShader.js'
import { POST } from '../../../game/post.ts'
import { guardGlow, guardLight } from '../guard.ts'

const chunk = THREE.ShaderChunk as unknown as Record<string, string>
const plain = { light: chunk.opaque_fragment, glow: LuminosityHighPassShader.fragmentShader }
const W = 256
const H = 128

type Fault = 'none' | 'no normal' | 'no slope' | 'endless' | 'own shader'

function spoilt(fault: Fault): THREE.Mesh {
  const g = new THREE.PlaneGeometry(0.05, 0.05)
  if (fault === 'no normal') g.getAttribute('normal').array.fill(0)
  if (fault === 'own shader') return new THREE.Mesh(g, new THREE.ShaderMaterial({
    uniforms: { z: { value: 0 } },
    vertexShader: 'void main() { gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: 'uniform float z; void main() { gl_FragColor = vec4(normalize(vec3(z)), 1.0); }',
  }))
  const m = new THREE.MeshStandardMaterial({ color: 0x888888 })
  m.onBeforeCompile = (sh) => {
    sh.uniforms.z = { value: 0 }
    sh.fragmentShader = 'uniform float z;\n' + sh.fragmentShader
      // what a bump of our own does where a part is thinner than a pixel (siege/turrets-visuals/models.ts)
      .replace('#include <normal_fragment_maps>', fault === 'no slope' ? 'normal = normalize(z * normal);' : '#include <normal_fragment_maps>')
      .replace('#include <opaque_fragment>', `${fault === 'endless' ? 'outgoingLight /= z;' : ''}\n#include <opaque_fragment>`)
  }
  m.customProgramCacheKey = () => `lab-${fault}`
  return new THREE.Mesh(g, m)
}

function corner(fault: Fault, guard: boolean): number[] {
  chunk.opaque_fragment = guard ? guardLight(plain.light) : plain.light
  LuminosityHighPassShader.fragmentShader = guard ? guardGlow(plain.glow) : plain.glow
  const renderer = new THREE.WebGLRenderer({ preserveDrawingBuffer: true })
  renderer.setSize(W, H)
  const scene = new THREE.Scene()
  scene.background = new THREE.Color(0x808080)
  // (light from above and below, as every field has it: it is this one that a facing that is no number spoils; a sun makes it black)
  scene.add(new THREE.HemisphereLight(0xbfd4ff, 0x5a4a38, 1))
  const sun = new THREE.DirectionalLight(0xffffff, 3)
  sun.position.set(0, 0, 1)
  scene.add(sun)
  if (fault !== 'none') scene.add(spoilt(fault))
  const camera = new THREE.PerspectiveCamera(50, W / H, 0.1, 10)
  camera.position.z = 2
  const c = new EffectComposer(renderer, new THREE.WebGLRenderTarget(W, H, { type: THREE.HalfFloatType }))
  c.addPass(new RenderPass(scene, camera))
  c.addPass(new UnrealBloomPass(new THREE.Vector2(W / 2, H / 2), POST.bloomStrength, POST.bloomRadius, POST.bloomThreshold))
  c.addPass(new OutputPass())
  c.render()
  const gl = renderer.getContext()
  const px = new Uint8Array(4)
  const at = (x: number, y: number): number => (gl.readPixels(x, y, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px), Math.max(px[0], px[1], px[2]))
  const seen = [at(W / 2 - 30, H / 2), at(W / 2, H / 2)]
  renderer.dispose()
  renderer.forceContextLoss()
  return seen
}

/** Per fault: how bright (0-255) the page is 30 pixels beside it and right on it, without the guard and with it. */
;(window as unknown as { lab: () => unknown }).lab = () =>
  Object.fromEntries((['none', 'no normal', 'no slope', 'endless', 'own shader'] as const).map((f) => [f, { without: corner(f, false), guarded: corner(f, true) }]))
