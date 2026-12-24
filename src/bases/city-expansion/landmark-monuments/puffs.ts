// Flames, smoke, spray, snow, leaves and embers: camera-facing cards moved entirely on the graphics card, one draw
// call per kind.
import * as THREE from 'three'
import type { Rng } from '../../core/index.ts'
import type { Surfaces } from './surfaces.ts'

export interface PuffSpec {
  count: number
  /** They start between these distances from the middle, or on `spots` (x, y, z, reach). */
  ring?: readonly [number, number]
  spots?: readonly (readonly [number, number, number, number])[]
  y: number
  /** Spread of the starting height. */
  tall?: number
  /** Metres risen (or fallen, below 0) in a life. */
  rise: number
  /** Seconds a life lasts. */
  life: number
  size: readonly [number, number]
  /** Outward drift in a life (m), and turns round the middle. */
  out?: number
  turn?: number
  /** Side-to-side wander (m). */
  wander?: number
  /** How much taller than wide. */
  stretch?: number
  colors: readonly [number, number, number]
  /** Brightness on top of the colours: above 1 blooms. */
  bright?: number
  alpha: number
  add?: boolean
  /** Shines by itself, so night does not dim it (`add` always does). */
  own?: boolean
  /** 0 a soft puff, 1 torn like flame, 2 a small hard speck. */
  look: 0 | 1 | 2
  /** The world's wind carries them this far (m) in a life. */
  drift?: number
}

export function makePuffs(s: Surfaces, p: PuffSpec, rnd: Rng): THREE.Mesh {
  const n = p.count
  const g = new THREE.InstancedBufferGeometry()
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3))
  g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array([0, 0, 1, 0, 1, 1, 0, 1]), 2))
  g.setIndex([0, 1, 2, 0, 2, 3])
  g.instanceCount = n
  const from = new Float32Array(n * 4)
  const luck = new Float32Array(n * 4)
  let reach = 0
  for (let i = 0; i < n; i++) {
    const a = rnd() * Math.PI * 2
    let x: number, y = p.y + (rnd() - 0.5) * (p.tall ?? 0), z: number
    if (p.spots) {
      const c = p.spots[i % p.spots.length]
      const r = Math.sqrt(rnd()) * c[3]
      x = c[0] + Math.sin(a) * r
      y += c[1]
      z = c[2] + Math.cos(a) * r
    } else {
      const [r0, r1] = p.ring ?? [0, 1]
      const r = Math.sqrt(r0 * r0 + rnd() * (r1 * r1 - r0 * r0))
      x = Math.sin(a) * r
      z = Math.cos(a) * r
    }
    from.set([x, y, z, rnd()], i * 4)
    luck.set([rnd(), rnd(), rnd(), rnd()], i * 4)
    reach = Math.max(reach, Math.hypot(x, z))
  }
  g.setAttribute('aFrom', new THREE.InstancedBufferAttribute(from, 4))
  g.setAttribute('aLuck', new THREE.InstancedBufferAttribute(luck, 4))
  const low = Math.min(p.y, p.y + p.rise) - (p.tall ?? 0)
  const high = Math.max(p.y, p.y + p.rise) + (p.tall ?? 0) + Math.max(0, ...(p.spots ?? []).map((c) => c[1]))
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, (low + high) / 2, 0),
    Math.hypot(reach + (p.out ?? 0) + (p.drift ?? 0) + (p.wander ?? 0), (high - low) / 2) + p.size[1] * (p.stretch ?? 1))

  const m = new THREE.MeshBasicMaterial({
    transparent: true, depthWrite: false, blending: p.add ? THREE.AdditiveBlending : THREE.NormalBlending, fog: !p.add, side: THREE.DoubleSide,
  })
  const v4 = (a: number, b: number, c: number, d: number): THREE.IUniform => ({ value: new THREE.Vector4(a, b, c, d) })
  const col = (c: number): THREE.IUniform => ({ value: new THREE.Color(c).multiplyScalar(p.bright ?? 1) })
  const uniforms = s.common({
    uMove: v4(p.rise, p.life, p.out ?? 0, (p.turn ?? 0) * Math.PI * 2),
    uShape: v4(p.size[0], p.size[1], p.stretch ?? 1, p.wander ?? 0),
    uC0: col(p.colors[0]), uC1: col(p.colors[1]), uC2: col(p.colors[2]),
    uAlpha: { value: p.alpha }, uLook: { value: p.look }, uDrift: { value: p.drift ?? 0 }, uOwn: { value: p.add || p.own ? 1 : 0 },
  })
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, uniforms)
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>
        attribute vec4 aFrom; attribute vec4 aLuck; varying vec2 vPuff; varying vec2 vLife;
        uniform float uTime; uniform vec4 uMove; uniform vec4 uShape; uniform float uLook; uniform float uDrift;`)
      .replace('#include <project_vertex>', `
        float lifeT = fract(uTime / (uMove.y * (0.75 + 0.5 * aLuck.x)) + aFrom.w);
        vec3 c = aFrom.xyz;
        float r = length(c.xz);
        float turn = uMove.w * lifeT * (0.6 + 0.8 * aLuck.y);
        c.xz = mat2(cos(turn), sin(turn), -sin(turn), cos(turn)) * c.xz;
        c.xz *= 1.0 + uMove.z * lifeT / max(r, 0.6);
        float go = uMove.x < 0.0 ? lifeT * mix(1.0, lifeT, 0.25) : lifeT;
        c.y += uMove.x * go * (0.7 + 0.6 * aLuck.z);
        c.x += uShape.w * sin(uTime * (0.7 + aLuck.x) + aLuck.w * 6.28) * lifeT;
        c.z += uShape.w * cos(uTime * (0.6 + aLuck.y) + aLuck.z * 6.28) * lifeT;
        vec4 mvPosition = modelViewMatrix * vec4(c, 1.0);
        mvPosition.xyz += (viewMatrix * vec4(uDrift * lifeT * lifeT, 0.0, uDrift * 0.45 * lifeT * lifeT, 0.0)).xyz;
        float scale = length(modelMatrix[0].xyz);
        float s = mix(uShape.x, uShape.y, lifeT) * (0.7 + 0.6 * aLuck.w) * scale;
        float spin = uLook > 0.5 && uLook < 1.5 ? (aLuck.x - 0.5) * 0.5 : aLuck.x * 6.28 + (aLuck.y - 0.5) * lifeT * (uLook > 1.5 ? 14.0 : 1.4);
        vec2 q = mat2(cos(spin), sin(spin), -sin(spin), cos(spin)) * (position.xy * vec2(1.0, uShape.z));
        mvPosition.xy += q * s;
        vPuff = position.xy; vLife = vec2(lifeT, aLuck.z + aLuck.w);
        gl_Position = projectionMatrix * mvPosition;`)
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec2 vPuff; varying vec2 vLife; uniform sampler2D uNoise; uniform float uTime; uniform float uGlow;
        uniform vec3 uC0; uniform vec3 uC1; uniform vec3 uC2; uniform float uAlpha; uniform float uLook; uniform float uDay; uniform float uOwn;`)
      .replace('#include <map_fragment>', `
        float d = length(vPuff);
        float t = vLife.x;
        float a;
        if (uLook > 1.5) a = 1.0 - smoothstep(0.45, 1.0, d);
        else {
          vec2 w = vPuff * (uLook > 0.5 ? vec2(0.16, 0.09) : vec2(0.13)) + vLife.y * 3.7;
          float n = texture2D(uNoise, w - vec2(0.0, uTime * (uLook > 0.5 ? 0.22 : 0.01))).r * 0.65 + texture2D(uNoise, w * 2.3 - vec2(0.0, uTime * 0.05)).b * 0.35;
          float body = uLook > 0.5 ? 1.0 - length(vPuff * vec2(1.0 + max(0.0, vPuff.y) * 1.1, 0.95)) : 1.0 - d;
          a = smoothstep(0.0, 0.55, body + (n - 0.5) * 1.1 * smoothstep(0.0, 0.25, 1.0 - d)) * smoothstep(0.0, 0.18, 1.0 - d);
        }
        a *= smoothstep(0.0, 0.14, t) * (1.0 - smoothstep(0.5, 1.0, t));
        diffuseColor.rgb = t < 0.45 ? mix(uC0, uC1, t / 0.45) : mix(uC1, uC2, (t - 0.45) / 0.55);
        diffuseColor.rgb *= mix(uDay, 0.75 + 0.25 * uGlow, uOwn);
        diffuseColor.a = a * uAlpha;
        if (diffuseColor.a < 0.004) discard;`)
  }
  m.customProgramCacheKey = () => 'eb-landmark-puffs'
  const mesh = new THREE.Mesh(g, m)
  mesh.renderOrder = p.add ? 4 : 3
  mesh.userData.puffs = true
  return mesh
}
