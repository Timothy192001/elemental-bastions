// What the crowd's mood does to a body and to the pennant in its hand: one set of uniforms and one piece of GLSL for both
// meshes, so a hand and what it holds always move together. Nothing is worked out per spectator on the processor.
import * as THREE from 'three'
import type { CrowdMood } from './rules.ts'

/** how far somebody goes down to sit, and how high they hop (m) */
export const SIT = 0.42
export const HOP = 0.2

export class Feeling {
  readonly uniforms = {
    uCheer: { value: new THREE.Vector4() },
    uGroan: { value: new THREE.Vector4() },
    /** the wave's crest (rad) and height, how lively they may move (Reduce motion), and the gust */
    uWave: { value: new THREE.Vector4(0, 0, 1, 0) },
    uNow: { value: 0 },
  }

  constructor(calm: boolean) {
    this.uniforms.uWave.value.z = calm ? 0.25 : 1
  }

  set(mood: CrowdMood, dt: number, gust: number): void {
    const { uCheer, uGroan, uWave, uNow } = this.uniforms
    uCheer.value.fromArray(mood.cheer)
    uGroan.value.fromArray(mood.groan)
    uWave.value.x = mood.waveAt
    uWave.value.y = uWave.value.z < 1 ? 0 : mood.wave
    uWave.value.w = gust
    uNow.value += dt
  }

  /** `material` drawn by its own program with `edit` made to its shader, and these uniforms in it. */
  into(material: THREE.Material, key: string, edit: (shader: { vertexShader: string; fragmentShader: string }) => void): void {
    material.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, this.uniforms)
      edit(shader)
    }
    material.customProgramCacheKey = () => key
  }
}

export const FEELING_GLSL = /* glsl */ `
uniform vec4 uCheer;
uniform vec4 uGroan;
uniform vec4 uWave;
uniform float uNow;
vec4 ebcaMask(float fan) { return vec4(lessThan(abs(vec4(fan) - vec4(0.0, 1.0, 2.0, 3.0)), vec4(0.5))); }
// 0-1: how much they are up and cheering; everybody starts in their own time
float ebcaUp(float seed, float fan, vec2 at) {
  float c = clamp(dot(uCheer, ebcaMask(fan)) * 1.4 - seed * 0.4, 0.0, 1.0);
  float off = abs(mod(atan(at.x, at.y) - uWave.x + 9.42478, 6.28319) - 3.14159);
  return max(c, uWave.y * (1.0 - smoothstep(0.08, 0.6, off)));
}
float ebcaDown(float seed, float fan, float up) {
  return clamp(dot(uGroan, ebcaMask(fan)) * 1.25 - seed * 0.25, 0.0, 1.0) * (1.0 - up);
}
// where their feet are: sunk while they sit (a few always stand), off the floor while they hop
float ebcaFeet(float seed, float up, float down) {
  float sits = step(0.22, fract(seed * 7.31));
  return -${SIT} * sits * (1.0 - smoothstep(0.06, 0.34, max(up, down * 0.5)))
    + ${HOP} * uWave.z * smoothstep(0.3, 0.8, up) * abs(sin(uNow * (5.2 + 2.0 * seed) + seed * 40.0));
}
`
