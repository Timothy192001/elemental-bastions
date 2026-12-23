// The air of Trial 2's canyon meadow: dust that hangs in the sunlight and thin banks of ground mist drifting over the
// grass. Two draw calls, moved entirely on the graphics card; both are in the scene from the start, so nothing is
// compiled during a match. Neither covers the fight: the motes are specks, the mist keeps away from the lens.
import * as THREE from 'three'
import { mulberry } from './bending-world.ts'
import { surfaceAt } from './terrain.ts'
import { WIND } from './wind.ts'

export const ARENA_AIR = {
  /** specks of dust round the camera, and the box they fill (m across, m high) */
  motes: 420, touchMotes: 200, box: 34, high: 9,
  /** banks of mist, how far out they lie (m from the middle), and how thick one is at its thickest (0..1) */
  banks: 26, touchBanks: 12, from: 10, to: 84, thick: 0.17,
}

const END = '#include <tonemapping_fragment>\n#include <colorspace_fragment>'

/** `sun`: the way to the sun (unit), `warm`: its colour. */
export function buildArenaAir(group: THREE.Object3D, sun: readonly [number, number, number], warm: THREE.Color): (time: number) => void {
  const touch = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches
  const rnd = mulberry(5150)
  const shared = { uTime: { value: 0 }, uSun: { value: new THREE.Vector3(...sun) }, uWarm: { value: warm }, uWind: { value: new THREE.Vector2(WIND.dirX, WIND.dirZ) } }

  // ---- motes ----
  const n = touch ? ARENA_AIR.touchMotes : ARENA_AIR.motes
  const at = new Float32Array(n * 3)
  const kind = new Float32Array(n)
  for (let i = 0; i < n; i++) {
    at.set([rnd(), rnd(), rnd()], i * 3)
    kind[i] = rnd()
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.BufferAttribute(at, 3))
  g.setAttribute('aKind', new THREE.BufferAttribute(kind, 1))
  const box = ARENA_AIR.box.toFixed(1), high = ARENA_AIR.high.toFixed(1)
  const motes = new THREE.Points(g, new THREE.ShaderMaterial({
    uniforms: shared,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    vertexShader: /* glsl */ `
      uniform float uTime; uniform vec2 uWind; uniform vec3 uSun;
      attribute float aKind; varying float vA;
      void main() {
        // the box goes with the camera, the dust does not: each speck wraps round to its other side
        vec3 size = vec3(${box}, ${high}, ${box});
        vec3 p = position * size;
        p.xz += uWind * uTime * (0.35 + 0.5 * aKind);
        p.y += uTime * 0.05 * (aKind - 0.35);
        p += vec3(sin(uTime * 0.7 + aKind * 40.0), sin(uTime * 0.5 + aKind * 90.0), cos(uTime * 0.6 + aKind * 60.0)) * 0.25;
        vec3 c = cameraPosition - size * vec3(0.5, 0.42, 0.5);
        p = c + mod(p - c, size);
        vec4 mv = viewMatrix * vec4(p, 1.0);
        float d = -mv.z;
        // it glitters toward the sun
        float to = pow(max(dot(normalize(p - cameraPosition), uSun) * 0.5 + 0.5, 0.0), 3.0);
        vA = smoothstep(0.8, 2.5, d) * (1.0 - smoothstep(10.0, 16.0, d)) * (0.18 + 0.75 * to) * (0.55 + 0.45 * sin(uTime * (1.0 + aKind) + aKind * 70.0));
        gl_Position = projectionMatrix * mv;
        gl_PointSize = clamp((0.012 + 0.022 * aKind * aKind) * projectionMatrix[1][1] * 420.0 / max(d, 0.5), 1.0, 7.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uWarm; varying float vA;
      void main() {
        float d = length(gl_PointCoord - 0.5) * 2.0;
        gl_FragColor = vec4(uWarm * 0.8, (1.0 - smoothstep(0.2, 1.0, d)) * vA);
        ${END}
      }`,
  }))
  ;(motes.material as THREE.ShaderMaterial).customProgramCacheKey = () => 'eb-air-motes'
  motes.frustumCulled = false
  motes.renderOrder = 3.2
  motes.name = 'arena-motes'

  // ---- mist ----
  const m = touch ? ARENA_AIR.touchBanks : ARENA_AIR.banks
  const quad = new THREE.PlaneGeometry(1, 1)
  const geo = new THREE.InstancedBufferGeometry()
  geo.setIndex(quad.index)
  geo.setAttribute('position', quad.attributes.position)
  const a = new Float32Array(m * 4), b = new Float32Array(m * 4)
  for (let i = 0; i < m; i++) {
    const turn = ((i + rnd() * 0.8) / m) * Math.PI * 2 * 3
    const r = ARENA_AIR.from + (ARENA_AIR.to - ARENA_AIR.from) * Math.sqrt((i + 0.5) / m)
    const x = Math.sin(turn) * r, z = Math.cos(turn) * r
    a.set([x, surfaceAt(x, z) - 0.4, z, rnd()], i * 4)
    b.set([16 + rnd() * 16, 2.2 + rnd() * 2.4, 0.6 + rnd() * 0.4, rnd() * 6.28], i * 4)
  }
  geo.setAttribute('iA', new THREE.InstancedBufferAttribute(a, 4))
  geo.setAttribute('iB', new THREE.InstancedBufferAttribute(b, 4))
  geo.instanceCount = m
  const mist = new THREE.Mesh(geo, new THREE.ShaderMaterial({
    uniforms: shared,
    transparent: true,
    depthWrite: false,
    vertexShader: /* glsl */ `
      uniform float uTime; uniform vec2 uWind;
      attribute vec4 iA, iB; varying vec2 vU; varying vec3 vK;
      void main() {
        vec3 c = iA.xyz;
        c.xz += uWind * sin(uTime * 0.05 + iB.w) * 7.0;
        vec3 to = cameraPosition - c; to.y = 0.0;
        float d = length(to); to /= max(d, 0.01);
        vec3 side = vec3(to.z, 0.0, -to.x);
        vec3 p = c + side * position.x * iB.x + vec3(0.0, (position.y + 0.5) * iB.y, 0.0);
        vU = position.xy + 0.5;
        vK = vec3(iA.w, iB.z * smoothstep(9.0, 26.0, d) * (1.0 - smoothstep(90.0, 150.0, d)), uTime);
        gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uWarm; varying vec2 vU; varying vec3 vK;
      float h(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float n(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h(i), h(i + vec2(1.0, 0.0)), f.x), mix(h(i + vec2(0.0, 1.0)), h(i + vec2(1.0, 1.0)), f.x), f.y); }
      void main() {
        vec2 q = vU * vec2(5.0, 1.6) + vec2(vK.x * 40.0 + vK.z * 0.05, vK.x * 9.0 - vK.z * 0.02);
        float t = n(q) * 0.62 + n(q * 2.3 + 7.0) * 0.38;
        // lies on the grass, thins upward and to both ends; its foot fades, so the ground never cuts it with a line
        float shape = smoothstep(0.0, 0.32, vU.y) * (1.0 - smoothstep(0.32, 1.0, vU.y)) * smoothstep(0.0, 0.35, vU.x) * (1.0 - smoothstep(0.65, 1.0, vU.x));
        float a = shape * smoothstep(0.3, 0.8, t) * vK.y * ${ARENA_AIR.thick.toFixed(3)};
        if (a < 0.003) discard;
        gl_FragColor = vec4(mix(vec3(0.78, 0.8, 0.82), uWarm, 0.55), a);
        ${END}
      }`,
  }))
  ;(mist.material as THREE.ShaderMaterial).customProgramCacheKey = () => 'eb-air-mist'
  mist.frustumCulled = false
  mist.renderOrder = 2.9
  mist.name = 'arena-mist'
  for (const o of [motes, mist]) {
    o.userData.noAO = true
    o.userData.onTerrain = true
    group.add(o)
  }
  return (time) => {
    shared.uTime.value = time % 3600
  }
}
