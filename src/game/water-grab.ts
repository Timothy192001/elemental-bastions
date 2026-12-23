// Seeing through water and ice: what stands behind them, bent. Once a frame, just before the first
// piece of water or ice is drawn, the picture made so far (ground, fighters, sky) is copied on the card, and every
// water and ice shader looks it up a little to one side, the way its surface leans. No water on screen: no copy.
//
// It is a uniform, not another program (a shader made in the middle of a fight freezes a phone), and it is off on Low
// and on phones below High: there the copy would make the card write its whole tile memory out and read it back, and
// the plain see-through blend is used as before.
import * as THREE from 'three'
import { elementNoise } from './element-noise.ts'

export const GRAB = {
  uGrab: { value: null as THREE.Texture | null },
  /** x: 1 while there is a copy of this frame, y / z: one over its size in pixels, w: width / height */
  uGrabAt: { value: new THREE.Vector4(0, 1, 1, 1) },
}

let wanted = false
let copy: THREE.WebGLRenderTarget | null = null
let frame = -1
let from: THREE.WebGLRenderTarget | null = null
/** How many copies were made (test hook). */
export const grabInfo = { copies: 0, on: () => wanted }

/** Whether this quality on this device sees through water. */
export function grabFor(tier: 'low' | 'medium' | 'high', touch: boolean): boolean {
  return tier === 'high' || (tier === 'medium' && !touch)
}

export function setGrabTier(tier: 'low' | 'medium' | 'high'): void {
  wanted = grabFor(tier, typeof matchMedia !== 'undefined' && matchMedia('(pointer: coarse)').matches)
  if (!wanted) GRAB.uGrabAt.value.x = 0
}

interface Bound { __webglFramebuffer?: WebGLFramebuffer; __webglMultisampledFramebuffer?: WebGLFramebuffer }

function grab(renderer: THREE.WebGLRenderer): void {
  const at = GRAB.uGrabAt.value
  const rt = renderer.getRenderTarget()
  if (!wanted || !rt || rt.texture.type !== THREE.HalfFloatType) {
    at.x = 0
    return
  }
  const now = renderer.info.render.frame
  if (now === frame && rt === from) return
  frame = now
  from = rt
  const gl = renderer.getContext() as WebGL2RenderingContext
  const src = renderer.properties.get(rt) as Bound
  const read = src.__webglMultisampledFramebuffer ?? src.__webglFramebuffer
  if (!read) {
    at.x = 0
    return
  }
  if (!copy) {
    copy = new THREE.WebGLRenderTarget(rt.width, rt.height, { type: THREE.HalfFloatType, depthBuffer: false, generateMipmaps: false })
    copy.texture.name = 'behind-water'
  } else if (copy.width !== rt.width || copy.height !== rt.height) copy.setSize(rt.width, rt.height)
  if (!(renderer.properties.get(copy) as Bound).__webglFramebuffer) {
    renderer.initRenderTarget(copy)
    renderer.state.bindFramebuffer(gl.FRAMEBUFFER, read)
  }
  const to = (renderer.properties.get(copy) as Bound).__webglFramebuffer
  if (!to) {
    at.x = 0
    return
  }
  // (straight on the context, then put back: the renderer believes nothing has moved, and it is right)
  gl.bindFramebuffer(gl.READ_FRAMEBUFFER, read)
  gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, to)
  gl.blitFramebuffer(0, 0, rt.width, rt.height, 0, 0, rt.width, rt.height, gl.COLOR_BUFFER_BIT, gl.NEAREST)
  gl.bindFramebuffer(gl.FRAMEBUFFER, read)
  GRAB.uGrab.value = copy.texture
  at.set(1, 1 / rt.width, 1 / rt.height, rt.width / rt.height)
  grabInfo.copies++
}

/** Give a water or ice material the picture behind it. */
export function useGrab(m: THREE.ShaderMaterial): void {
  GRAB.uGrab.value ??= elementNoise() // (something to bind until the first copy)
  m.onBeforeRender = (renderer: THREE.WebGLRenderer) => grab(renderer)
}

/** Shader functions; needs `uNoise` (element-noise.ts) declared before it. */
export const GRAB_PARS = /* glsl */ `
  uniform sampler2D uGrab;
  uniform vec4 uGrabAt;

  // sunlight gathered by a moving surface: bright threads where two rolling noises cross, two sizes of them
  float ebCaustic(vec2 p, float t) {
    float a = texture2D(uNoise, p * 0.31 + vec2(t * 0.031, t * 0.022)).b - texture2D(uNoise, p * 0.27 + vec2(0.4 - t * 0.026, t * 0.029)).b;
    float b = texture2D(uNoise, p * 0.66 + vec2(-t * 0.05, 0.3 + t * 0.037)).b - texture2D(uNoise, p * 0.59 + vec2(t * 0.044, 0.7 - t * 0.041)).b;
    float x = 1.0 - smoothstep(0.0, 0.2, abs(a)), y = 1.0 - smoothstep(0.0, 0.2, abs(b));
    return x * x * (0.55 + 0.75 * y) + 0.35 * y * y;
  }
  // c: colour and cover as if nothing could be seen through it. Lays the bent picture behind it into that cover:
  // n its facing, bend how far it bends (m), dim what the water or ice keeps of the light, split how far apart the colours come
  vec4 ebSee(vec4 c, vec3 n, float bend, vec3 dim, float split) {
    if (uGrabAt.x < 0.5) return c;
    vec2 lean = (viewMatrix * vec4(n, 0.0)).xy;
    vec2 off = -lean * bend * 0.9 * gl_FragCoord.w * vec2(1.0 / uGrabAt.w, 1.0);
    vec2 uv = gl_FragCoord.xy * uGrabAt.yz;
    // (it bends less toward the picture's edges, where there is nothing further to see)
    vec2 e = smoothstep(vec2(0.0), vec2(0.06), uv) * smoothstep(vec2(0.0), vec2(0.06), 1.0 - uv);
    off *= e.x * e.y;
    vec3 back = texture2D(uGrab, clamp(uv + off, 0.001, 0.999)).rgb;
    if (split > 0.0) {
      back.r = texture2D(uGrab, clamp(uv + off * (1.0 - split), 0.001, 0.999)).r;
      back.b = texture2D(uGrab, clamp(uv + off * (1.0 + split), 0.001, 0.999)).b;
    }
    back = min(back, vec3(4.0)) * dim;
    float full = mix(c.a, 1.0, smoothstep(0.0, 0.25, c.a));
    return vec4((c.rgb * c.a + back * (full - c.a)) / max(full, 1e-3), full);
  }
`
