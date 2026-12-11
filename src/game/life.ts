// Look plan Step 77: life in the world. Birds wheel high over the field and scatter from a big blast; past the
// far hills an old war flickers (faint element flashes on the far ridges, Medium / High only, no sound).
// Both are drawn on the GPU from fixed attributes and a few shared uniforms: no work on the CPU per frame.
import * as THREE from 'three'
import { FAR_RIDGES, ridgeHeight } from './skyline.ts'
import { WORLD_HALF } from './elements.ts'
import type { ConcreteTier } from './perf.ts'

export const BIRDS = {
  /** flock centres as a share of the field's half size, so every map gets them over its own field */
  flocks: [
    [-0.3, 0.25],
    [0.35, -0.15],
    [0.05, 0.45],
  ] as [number, number][],
  perFlock: 7,
  height: [26, 40],
  radius: [12, 28],
  speed: 0.32,
  flap: 9,
  size: 0.55,
  color: 0x1c1b1d,
  /** a blast within `reach` m startles them for `time` s: up `lift` m and out `out` m */
  startle: { reach: 40, time: 7, lift: 16, out: 26, rise: 0.6 },
}

export const FAR_BATTLE = {
  spots: 12,
  /** on the middle ridge layer, part way up its slopes */
  layer: 1,
  up: 0.55,
  size: 22,
  /** flashes: how sharp (higher = shorter), the slow glow between, and how fast each spot pulses */
  sharp: 24,
  glow: 0.06,
  rate: [0.35, 0.9],
  strength: 0.55,
  colors: [0xff7a2a, 0x7ad0ff, 0xc9b27a, 0xe8f4ff],
}

const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)))
  return t * t * (3 - 2 * t)
}

/** How startled a flock is `age` s after a blast (0..1): quick up, slow settle. */
export function startleK(age: number): number {
  if (age < 0) return 0
  const S = BIRDS.startle
  return smooth(0, S.rise, age) * (1 - smooth(S.time * 0.45, S.time, age))
}

const STARTLE_GLSL = `
float ebStartle(float age) {
  if (age < 0.0) return 0.0;
  return smoothstep(0.0, ${BIRDS.startle.rise.toFixed(2)}, age) * (1.0 - smoothstep(${(BIRDS.startle.time * 0.45).toFixed(2)}, ${BIRDS.startle.time.toFixed(2)}, age));
}`

let seed = 7
const rnd = () => {
  seed = (seed * 16807) % 2147483647
  return (seed - 1) / 2147483646
}

export interface Life {
  update(time: number): void
  /** a big blast at (x, z), strength 0..1 */
  startle(x: number, z: number, strength: number): void
  setTier(tier: ConcreteTier): void
}

export function buildLife(scene: THREE.Scene, farBattle: boolean): Life {
  seed = 7
  const time = { value: 0 }
  const startleU = { value: new THREE.Vector4(0, 0, -100, 0) }
  const on = { value: 1 }

  // ---- birds: two wing triangles each, flapping and circling in the vertex shader
  const n = BIRDS.flocks.length * BIRDS.perFlock
  const wing = new THREE.BufferGeometry()
  wing.setAttribute(
    'position',
    new THREE.Float32BufferAttribute([0, 0, 0.25, -1, 0, -0.1, 0, 0, -0.3, 0, 0, 0.25, 0, 0, -0.3, 1, 0, -0.1], 3),
  )
  const bg = new THREE.InstancedBufferGeometry()
  bg.setAttribute('position', wing.getAttribute('position'))
  const a1 = new Float32Array(n * 4)
  const a2 = new Float32Array(n * 4)
  BIRDS.flocks.forEach(([fx, fz], f) => {
    for (let k = 0; k < BIRDS.perFlock; k++) {
      const i = f * BIRDS.perFlock + k
      a1.set([fx * WORLD_HALF, fz * WORLD_HALF, BIRDS.radius[0] + rnd() * (BIRDS.radius[1] - BIRDS.radius[0]), rnd() * Math.PI * 2], i * 4)
      a2.set([BIRDS.height[0] + rnd() * (BIRDS.height[1] - BIRDS.height[0]), 0.8 + rnd() * 0.4, rnd() * 6.28, f % 2 ? -1 : 1], i * 4)
    }
  })
  bg.setAttribute('aB', new THREE.InstancedBufferAttribute(a1, 4))
  bg.setAttribute('aB2', new THREE.InstancedBufferAttribute(a2, 4))
  bg.instanceCount = n
  const birdMat = new THREE.ShaderMaterial({
    uniforms: { uTime: time, uStartle: startleU, uColor: { value: new THREE.Color(BIRDS.color) } },
    vertexShader: `
      uniform float uTime;
      uniform vec4 uStartle;
      attribute vec4 aB;
      attribute vec4 aB2;
      ${STARTLE_GLSL}
      void main() {
        float a = aB.w + uTime * ${BIRDS.speed.toFixed(2)} * aB2.y * aB2.w;
        vec2 c = aB.xy + vec2(cos(a), sin(a)) * aB.z;
        vec2 fwd = normalize(vec2(-sin(a), cos(a)) * aB2.w);
        vec2 rgt = vec2(fwd.y, -fwd.x);
        float y = aB2.x + sin(uTime * 0.7 + aB.w) * 1.5;
        float d = distance(c, uStartle.xy);
        float k = ebStartle(uTime - uStartle.z) * uStartle.w * (1.0 - smoothstep(0.0, ${BIRDS.startle.reach.toFixed(1)}, d));
        c += normalize(c - uStartle.xy + 0.001) * k * ${BIRDS.startle.out.toFixed(1)};
        y += k * ${BIRDS.startle.lift.toFixed(1)};
        float flap = sin(uTime * ${BIRDS.flap.toFixed(1)} * (1.0 + k) + aB2.z) * 0.7;
        vec3 p = position * ${BIRDS.size.toFixed(2)};
        float yy = abs(position.x) * flap * ${BIRDS.size.toFixed(2)};
        vec3 w = vec3(c.x, y, c.y) + vec3(rgt.x, 0.0, rgt.y) * p.x + vec3(fwd.x, 0.0, fwd.y) * p.z + vec3(0.0, yy, 0.0);
        gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0);
      }`,
    fragmentShader: `
      uniform vec3 uColor;
      void main() { gl_FragColor = vec4(uColor, 1.0); }`,
    side: THREE.DoubleSide,
  })
  birdMat.customProgramCacheKey = () => 'eb-birds'
  const birds = new THREE.Mesh(bg, birdMat)
  birds.frustumCulled = false
  birds.userData.onTerrain = true
  birds.userData.noAO = true
  scene.add(birds)

  // ---- the far battle: billboards on the far ridge, flashing in element colours
  if (farBattle) {
    const L = FAR_RIDGES[FAR_BATTLE.layer]
    const quad = new THREE.PlaneGeometry(1, 1)
    const fg = new THREE.InstancedBufferGeometry()
    fg.index = quad.index
    fg.setAttribute('position', quad.getAttribute('position'))
    fg.setAttribute('uv', quad.getAttribute('uv'))
    const m = FAR_BATTLE.spots
    const p = new Float32Array(m * 4)
    const cl = new Float32Array(m * 3)
    const c = new THREE.Color()
    for (let i = 0; i < m; i++) {
      const a = rnd() * Math.PI * 2
      const r = L.r - 6
      p.set([Math.sin(a) * r, ridgeHeight(FAR_BATTLE.layer, a) * FAR_BATTLE.up * (0.6 + rnd() * 0.6), Math.cos(a) * r, rnd() * 100], i * 4)
      c.setHex(FAR_BATTLE.colors[i % FAR_BATTLE.colors.length])
      cl.set([c.r, c.g, c.b], i * 3)
    }
    fg.setAttribute('aP', new THREE.InstancedBufferAttribute(p, 4))
    fg.setAttribute('aC', new THREE.InstancedBufferAttribute(cl, 3))
    fg.instanceCount = m
    const fm = new THREE.ShaderMaterial({
      uniforms: { uTime: time, uOn: on },
      vertexShader: `
        uniform float uTime;
        attribute vec4 aP;
        attribute vec3 aC;
        varying vec2 vUv;
        varying vec3 vC;
        varying float vK;
        void main() {
          float rate = ${FAR_BATTLE.rate[0].toFixed(2)} + fract(aP.w * 0.37) * ${(FAR_BATTLE.rate[1] - FAR_BATTLE.rate[0]).toFixed(2)};
          float f = pow(max(0.0, sin(uTime * rate * 6.2832 + aP.w)), ${FAR_BATTLE.sharp.toFixed(1)});
          float f2 = pow(max(0.0, sin(uTime * rate * 4.1 + aP.w * 2.3)), ${FAR_BATTLE.sharp.toFixed(1)}) * 0.6;
          vK = (${FAR_BATTLE.glow.toFixed(2)} + max(f, f2)) * ${FAR_BATTLE.strength.toFixed(2)};
          vC = aC;
          vUv = uv;
          vec4 mv = viewMatrix * vec4(aP.xyz, 1.0);
          mv.xy += position.xy * ${FAR_BATTLE.size.toFixed(1)} * (0.7 + max(f, f2) * 0.5);
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: `
        uniform float uOn;
        varying vec2 vUv;
        varying vec3 vC;
        varying float vK;
        void main() {
          float d = length(vUv - 0.5) * 2.0;
          float a = (1.0 - smoothstep(0.0, 1.0, d)) * vK * uOn;
          gl_FragColor = vec4(vC * a, a);
        }`,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    })
    fm.customProgramCacheKey = () => 'eb-far-battle'
    const fb = new THREE.Mesh(fg, fm)
    fb.frustumCulled = false
    fb.renderOrder = 1
    fb.userData.onTerrain = true
    fb.userData.noAO = true
    scene.add(fb)
  }

  return {
    update(t: number) {
      time.value = t
    },
    startle(x: number, z: number, strength: number) {
      // a stronger blast wins; a weaker one while they are still up is ignored
      const age = time.value - startleU.value.z
      if (strength < startleU.value.w * startleK(age)) return
      startleU.value.set(x, z, time.value, Math.min(1, strength))
    },
    setTier(tier: ConcreteTier) {
      on.value = tier === 'low' ? 0 : 1
    },
  }
}
