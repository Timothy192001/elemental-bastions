// The fires' light on stone and people, as numbers in the shaders: no light is added to the scene, so no other material is
// built again. The ring is the same eight times over (left and right of each gate), so three fires stand for all 24.
import * as THREE from 'three'
import type { Fire } from './plan.ts'

export class Fires {
  readonly uniforms = {
    uFire: { value: [new THREE.Vector4(), new THREE.Vector4(), new THREE.Vector4()] },
    /** how bright they burn now */
    uBlaze: { value: 1 },
  }

  constructor(fires: readonly Fire[]) {
    fires.forEach((f, i) => this.uniforms.uFire.value[i].set(Math.sin(f.a) * f.r, f.y + 0.5 * f.size, Math.cos(f.a) * f.r - 0.35, f.size))
  }

  into(material: THREE.Material, key: string, edit: (shader: { vertexShader: string; fragmentShader: string }) => void): void {
    material.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, this.uniforms)
      edit(shader)
    }
    material.customProgramCacheKey = () => key
  }
}

export const FIRELIGHT_GLSL = /* glsl */ `
uniform vec4 uFire[3];
uniform float uBlaze;
// into the first eighth of the ring: turned to the gate at +z, then its left side laid over its right
vec3 ebcvFold(vec3 v, vec2 at) {
  if (abs(at.x) > abs(at.y)) { v.xz = vec2(-v.z, v.x); at = vec2(-at.y, at.x); }
  v.xz *= at.y < 0.0 ? -1.0 : 1.0;
  float side = at.x * at.y < 0.0 ? -1.0 : 1.0;
  v.x *= side;
  return v;
}
vec3 ebcvFirelight(vec3 at, vec3 n) {
  vec3 p = ebcvFold(at, at.xz);
  vec3 m = ebcvFold(n, at.xz);
  float sum = 0.0;
  for (int i = 0; i < 3; i++) {
    vec3 to = uFire[i].xyz - p;
    float d2 = dot(to, to);
    sum += uFire[i].w * max(dot(m, to) / sqrt(d2 + 0.01), 0.0) / (1.0 + 0.32 * d2);
  }
  return vec3(3.6, 1.45, 0.42) * sum * uBlaze;
}
`
