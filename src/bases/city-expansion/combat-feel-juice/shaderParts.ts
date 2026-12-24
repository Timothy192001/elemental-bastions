// What both of this module's shaders share.
import * as THREE from 'three'

/** Everything here is premultiplied: one program both glows (flame) and hides (dust, water). */
export function glowMaterial(vertexShader: string, fragmentShader: string, uniforms: Record<string, THREE.IUniform>): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    vertexShader, fragmentShader, uniforms, transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true,
    blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
  })
}

/** Tells the graphics card which places of `list` changed; many small pieces become one whole. */
export function touched(list: readonly THREE.BufferAttribute[], from: number, count: number): void {
  for (const a of list) {
    if (a.updateRanges.length >= 8) {
      a.clearUpdateRanges()
      a.addUpdateRange(0, a.array.length)
    } else a.addUpdateRange(from * a.itemSize, count * a.itemSize)
    a.needsUpdate = true
  }
}

export const NOISE = /* glsl */ `
  float h21(vec2 p) { p = fract(p * vec2(0.1031, 0.1030)); p += dot(p, p.yx + 33.33); return fract((p.x + p.y) * p.x); }
  float vn(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(mix(h21(i), h21(i + vec2(1.0, 0.0)), u.x), mix(h21(i + vec2(0.0, 1.0)), h21(i + 1.0), u.x), u.y);
  }`

export const PAINT_OUT = /* glsl */ `
  #include <tonemapping_fragment>
  #include <colorspace_fragment>`
