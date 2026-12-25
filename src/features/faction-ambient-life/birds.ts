// Large birds on rising air far beyond the walls: one instanced shape, flown in the vertex shader.
import * as THREE from 'three'
import type { FactionId } from '../../bases/core/index.ts'
import { airMaterial, pool, type Air, type Pool } from './air.ts'
import { BIRDS } from './looks.ts'
import { planBirds } from './places.ts'

/** Flying along +z, its wings one unit long: body, fanned tail, broad arm and fingered hand. */
export function hawkShape(): THREE.BufferGeometry {
  const half = [
    [0, 0, 0.4], [0.08, 0, 0.14], [0, 0, -0.24], [0.08, 0, 0.14], [0.07, 0, -0.18], [0, 0, -0.24],
    [0, 0, -0.18], [0.17, 0, -0.52], [0, 0, -0.56],
    [0.05, 0, 0.2], [0.5, 0, 0.25], [0.05, 0, -0.16], [0.5, 0, 0.25], [0.52, 0, -0.14], [0.05, 0, -0.16],
    [0.5, 0, 0.25], [0.98, 0, 0.06], [0.52, 0, -0.14], [0.98, 0, 0.06], [0.92, 0, -0.14], [0.52, 0, -0.14],
  ]
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute([...half, ...half.map(([x, y, z]) => [-x, y, z])].flat(), 3))
  return g
}

export function makeBirds(faction: FactionId, seed: number, count: number, air: Air, pace: number): Pool {
  const look = BIRDS[faction]
  const birds = planBirds(faction, seed, count)
  const m = airMaterial('ambient-birds', air, pace, { uColor: { value: new THREE.Color(look.color) } }, /* glsl */ `
    attribute vec4 aHome; // the middle of its circle, and the circle's radius
    attribute vec4 aFly;  // phase, turn, beat, size
    varying float vLift;
    void main() {
      float t = uTime * uPace;
      float a = aFly.x + t * aFly.y;
      vec3 out3 = vec3(cos(a), 0.0, sin(a));
      vec3 ahead = vec3(-out3.z, 0.0, out3.x) * sign(aFly.y);
      vec3 side = vec3(ahead.z, 0.0, -ahead.x);
      // the column of air leans and breathes: up on it, then down again outside
      float breath = sin(t * 0.09 + aFly.z);
      vec3 at = aHome.xyz + out3 * aHome.w * (1.0 + 0.16 * breath) + vec3(0.0, breath * 5.0, 0.0);
      float beats = smoothstep(${(look.glide - 0.1).toFixed(2)}, ${Math.min(0.99, look.glide + 0.1).toFixed(2)}, 0.5 + 0.5 * sin(t * 0.43 + aFly.z * 3.0));
      float w = t * ${(look.beat * Math.PI * 2).toFixed(3)} + aFly.z;
      float far = abs(position.x);
      // held in a shallow V, with now and then a few beats
      vLift = far * mix(0.2, 0.55 * sin(w), beats) + max(0.0, far - 0.5) * mix(0.12, 0.6 * sin(w - 0.9), beats);
      float lean = 0.42 * position.x * dot(side, out3);
      vec3 p = side * position.x + ahead * position.z + vec3(0.0, vLift + lean, 0.0);
      vec4 mv = modelViewMatrix * vec4(at + p * aFly.w, 1.0);
      vClear = clearAt(mv);
      gl_Position = projectionMatrix * mv;
    }`, /* glsl */ `
    uniform vec3 uColor;
    varying float vLift;
    void main() {
      // from below, against the sky: their shaded side, and never quite lost in the haze
      vec3 c = uColor * (uSky * 0.5 + uSunCol * 0.09) * (0.8 + 0.3 * vLift);
      paint(mix(uFog, c, 0.45 + 0.55 * vClear), 1.0, 0.0);
    }`, true)
  return pool('ambient-birds', hawkShape(), {
    aHome: [birds.flatMap((b) => [b.x, b.y, b.z, b.radius]), 4],
    aFly: [birds.flatMap((b) => [b.phase, b.turn, b.beat, b.size]), 4],
  }, m, 0)
}
