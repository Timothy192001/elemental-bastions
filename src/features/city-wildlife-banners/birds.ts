// Birds circling far over the city: one instanced mesh, flown, banked and flapped in the vertex shader.
import * as THREE from 'three'
import { makeRng, type FactionId } from '../../bases/core/index.ts'
import type { CityAir } from './air.ts'
import { BIRDS, type BirdLook } from './looks.ts'

export interface Flight {
  /** the middle of its circle */
  x: number
  y: number
  z: number
  radius: number
  /** radians at the start, and a second (below 0: the other way round) */
  phase: number
  turn: number
  /** wing beats' own phase, and its size */
  beat: number
  size: number
}

/** A flock shares its circle and its way round; its birds fly a little apart. */
export function planFlights(faction: FactionId, seed: number, count: number): Flight[] {
  const look = BIRDS[faction]
  const rnd = makeRng(seed + 577)
  const within = ([a, b]: readonly [number, number]): number => a + (b - a) * rnd()
  const flocks = Array.from({ length: look.flocks }, (_, i) => {
    const a = ((i + rnd() * 0.6) / look.flocks) * Math.PI * 2
    return { x: Math.sin(a) * 16, z: Math.cos(a) * 16, y: within(look.height), radius: within(look.radius), phase: a + rnd() * 0.8, way: i % 2 ? -1 : 1 }
  })
  return Array.from({ length: count }, (_, i) => {
    const f = flocks[i % flocks.length]
    const row = Math.floor(i / flocks.length)
    const radius = f.radius + (rnd() - 0.5) * 9
    return {
      x: f.x, z: f.z, y: f.y + (rnd() - 0.5) * 5, radius,
      phase: f.phase + ((row + rnd() * 0.5) * 4.5) / f.radius,
      // (one speed for the flock's whole circle, or it would come apart)
      turn: (f.way * look.speed) / f.radius,
      beat: rnd() * 6.28, size: look.size * (0.85 + rnd() * 0.3),
    }
  })
}

/** Body, tail and two-jointed wings, one unit from the middle to a wing's tip, flying along +z. */
export function birdShape(): THREE.BufferGeometry {
  const half = [
    // body
    [0, 0, 0.42], [0.09, 0, 0.12], [0, 0, -0.32],
    // tail
    [0, 0, -0.22], [0.13, 0, -0.56], [0, 0, -0.5],
    // arm
    [0.05, 0, 0.18], [0.48, 0, 0.24], [0.05, 0, -0.14], [0.48, 0, 0.24], [0.45, 0, -0.06], [0.05, 0, -0.14],
    // hand
    [0.48, 0, 0.24], [1, 0, -0.12], [0.45, 0, -0.06],
  ]
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute([...half, ...half.map(([x, y, z]) => [-x, y, z])].flat(), 3))
  return g
}

const vertex = (l: BirdLook): string => /* glsl */ `
attribute vec4 aFly; // radius, phase, turn, beat
uniform float uTime;
uniform float uFogK;
varying float vFog;
varying float vUp;
void main() {
  vec3 middle = instanceMatrix[3].xyz;
  float size = length(instanceMatrix[0].xyz);
  float a = aFly.y + uTime * aFly.z;
  float way = sign(aFly.z);
  vec3 out3 = vec3(cos(a), 0.0, sin(a));
  vec3 ahead = vec3(-out3.z, 0.0, out3.x) * way;
  vec3 side = vec3(ahead.z, 0.0, -ahead.x);
  vec3 at = middle + out3 * aFly.x + vec3(0.0, sin(uTime * 0.31 + aFly.w) * 2.2, 0.0);
  // a few beats, then a glide with the wings a little up
  float beats = smoothstep(${(l.glide - 0.12).toFixed(2)}, ${(l.glide + 0.12).toFixed(2)}, 0.5 + 0.5 * sin(uTime * 0.7 + aFly.w * 2.0));
  float w = uTime * ${(l.beat * 6.2832).toFixed(3)} + aFly.w;
  float far = abs(position.x);
  float lift = far * mix(0.16, 0.62 * sin(w), beats) + max(0.0, far - 0.46) * mix(0.1, 0.7 * sin(w - 0.9), beats);
  // leaning into the turn: the outer wing is the higher one
  float bank = 0.38 * position.x * dot(side, out3);
  vec3 p = side * position.x + ahead * position.z + vec3(0.0, lift + bank, 0.0);
  vec4 mv = viewMatrix * vec4(at + p * size, 1.0);
  float d = length(mv.xyz);
  vFog = 1.0 - exp(-uFogK * uFogK * d * d);
  vUp = lift;
  gl_Position = projectionMatrix * mv;
}`

const FRAGMENT = /* glsl */ `
uniform vec3 uColor;
uniform vec3 uLight;
uniform vec3 uFog;
varying float vFog;
varying float vUp;
void main() {
  // seen from below, against the sky: their shaded side
  gl_FragColor = vec4(mix(uColor * uLight * (0.42 + 0.25 * vUp), uFog, vFog * 0.55), 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`

export type Birds = THREE.InstancedMesh<THREE.BufferGeometry, THREE.ShaderMaterial>

export function makeBirds(faction: FactionId, seed: number, count: number, time: THREE.IUniform<number>, air: CityAir): Birds {
  const look = BIRDS[faction]
  const flights = planFlights(faction, seed, count)
  const g = birdShape()
  g.setAttribute('aFly', new THREE.InstancedBufferAttribute(new Float32Array(flights.flatMap((f) => [f.radius, f.phase, f.turn, f.beat])), 4))
  const m = new THREE.ShaderMaterial({
    name: 'city-birds',
    uniforms: { ...air.uniforms, uTime: time, uColor: { value: new THREE.Color(look.color) } },
    vertexShader: vertex(look),
    fragmentShader: FRAGMENT,
    side: THREE.DoubleSide,
  })
  const mesh = new THREE.InstancedMesh(g, m, count)
  mesh.name = 'city-birds'
  const at = new THREE.Matrix4()
  flights.forEach((f, i) => mesh.setMatrixAt(i, at.makeScale(f.size, f.size, f.size).setPosition(f.x, f.y, f.z)))
  mesh.frustumCulled = false
  return mesh
}
