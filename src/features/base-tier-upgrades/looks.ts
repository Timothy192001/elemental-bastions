// The three materials of the upgrades and their one small picture. No light is added: what glows does so by itself.
import * as THREE from 'three'
import { makeRng } from '../../bases/core/index.ts'

const KEY = 'base-tier-upgrades'
const N = 128

/** Fine pitted grain that repeats without a seam: stone, wood and cloth alike take it as wear. */
export function paintGrain(): Uint8Array<ArrayBuffer> {
  const rnd = makeRng(53)
  const v = new Float32Array(N * N)
  for (const [cells, k] of [[4, 0.3], [16, 0.3], [64, 0.4]] as const) {
    const grid = Array.from({ length: cells * cells }, rnd)
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const [u, w] = [(x / N) * cells, (y / N) * cells]
      const [i, j] = [Math.floor(u), Math.floor(w)]
      const [fu, fw] = [THREE.MathUtils.smoothstep(u - i, 0, 1), THREE.MathUtils.smoothstep(w - j, 0, 1)]
      const at = (a: number, b: number): number => grid[(b % cells) * cells + (a % cells)]
      v[y * N + x] += k * ((at(i, j) * (1 - fu) + at(i + 1, j) * fu) * (1 - fw) + (at(i, j + 1) * (1 - fu) + at(i + 1, j + 1) * fu) * fw)
    }
  }
  const px = new Uint8Array(N * N * 4)
  v.forEach((a, i) => px.fill(Math.round(255 * Math.min(1, 0.52 + a * 0.8)), i * 4, i * 4 + 3).fill(255, i * 4 + 3, i * 4 + 4))
  return px
}

const swap = (text: string, line: string, by: string): string => {
  if (!text.includes(line)) throw new Error(`no ${line} in the shader`)
  return text.replace(line, by)
}

export type Uniforms = Readonly<Record<'uTime' | 'uLamps' | 'uFogK', { value: number }>>

/** Per corner: roughness, metal, lamplight and embers; and how far the wind carries it. */
export function worksShader(s: { vertexShader: string; fragmentShader: string; uniforms: Record<string, THREE.IUniform> }, u: Uniforms): void {
  s.uniforms.uTime = u.uTime
  s.uniforms.uLamps = u.uLamps
  s.vertexShader = swap(s.vertexShader, '#include <common>', '#include <common>\nattribute vec4 aFinish;\nattribute vec4 aSway;\nvarying vec4 vBtFinish;\nuniform float uTime;')
  s.vertexShader = swap(s.vertexShader, '#include <begin_vertex>', `#include <begin_vertex>
vBtFinish = aFinish;
transformed += aSway.xyz * (sin(uTime * 1.9 + aSway.w) + 0.4 * sin(uTime * 3.7 + aSway.w * 2.1));`)
  s.fragmentShader = swap(s.fragmentShader, '#include <common>', '#include <common>\nvarying vec4 vBtFinish;\nuniform float uTime;\nuniform float uLamps;')
  s.fragmentShader = swap(s.fragmentShader, '#include <roughnessmap_fragment>', 'float roughnessFactor = vBtFinish.x;')
  s.fragmentShader = swap(s.fragmentShader, '#include <metalnessmap_fragment>', 'float metalnessFactor = vBtFinish.y;')
  s.fragmentShader = swap(s.fragmentShader, '#include <emissivemap_fragment>', `#include <emissivemap_fragment>
totalEmissiveRadiance += vColor * vBtFinish.z * (0.12 + uLamps);
totalEmissiveRadiance += vec3(1.5, 0.3, 0.04) * vBtFinish.w * (0.85 + 0.15 * sin(uTime * 2.3 + vBtFinish.w * 40.0));`)
}

export class Looks {
  readonly uniforms: Uniforms = { uTime: { value: 0 }, uLamps: { value: 0 }, uFogK: { value: 0 } }
  readonly floor: THREE.MeshStandardMaterial
  readonly works: THREE.MeshStandardMaterial
  readonly cards: THREE.ShaderMaterial
  private readonly grain: THREE.DataTexture

  constructor(glow: number, sharp: boolean) {
    const grain = (this.grain = new THREE.DataTexture(paintGrain(), N, N))
    grain.wrapS = grain.wrapT = THREE.RepeatWrapping
    grain.magFilter = THREE.LinearFilter
    grain.minFilter = THREE.LinearMipmapLinearFilter
    grain.generateMipmaps = true
    grain.anisotropy = sharp ? 4 : 1
    grain.needsUpdate = true
    // It lies on the earth as paint does: over it, but never in the way of the shadows and marks that others lay there.
    this.floor = new THREE.MeshStandardMaterial({
      name: `${KEY}-floor`, vertexColors: true, map: grain, bumpMap: grain, bumpScale: 0.6, roughness: 0.88,
      depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -4,
    })
    this.works = new THREE.MeshStandardMaterial({ name: `${KEY}-works`, vertexColors: true, map: grain, side: THREE.DoubleSide })
    this.works.onBeforeCompile = (s) => worksShader(s, this.uniforms)
    this.works.customProgramCacheKey = () => KEY
    this.cards = new THREE.ShaderMaterial({
      name: `${KEY}-cards`, uniforms: { ...this.uniforms, uGlow: { value: new THREE.Color(glow) } },
      // (a flame covers what is behind it, so that it stays orange before snow; a halo only adds its light)
      transparent: true, depthWrite: false, premultipliedAlpha: true,
      vertexShader: `
        attribute vec4 aCard;
        uniform float uFogK;
        varying vec4 vCard;
        varying float vFog;
        void main() {
          vCard = aCard;
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          float fire = aCard.z;
          mv.xy += aCard.xy * mix(vec2(1.0), vec2(0.48, 0.62), fire);
          mv.y += fire * 0.32;
          // (a halo stands before its own lantern)
          mv.z += 0.35;
          float d = uFogK * length(mv.xyz);
          vFog = exp(-d * d);
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: `
        uniform float uTime, uLamps;
        uniform vec3 uGlow;
        varying vec4 vCard;
        varying float vFog;
        float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float noise(vec2 p) {
          vec2 i = floor(p), f = fract(p);
          f = f * f * (3.0 - 2.0 * f);
          return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
        }
        void main() {
          vec3 c;
          float cover = 0.0;
          if (vCard.z > 0.5) {
            float up = vCard.y * 0.5 + 0.5;
            vec2 q = vec2(vCard.x * 2.2 + vCard.w, up * 2.4 - uTime * 1.9);
            float n = noise(q) * 0.65 + noise(q * 2.3 + 5.0) * 0.35;
            float x = vCard.x + (n - 0.5) * 0.9 * up;
            float body = 1.0 - abs(x) / max(0.02, 0.85 * sqrt(smoothstep(0.0, 0.16, up)) * pow(1.0 - up, 0.75));
            float a = smoothstep(0.0, 0.55, body - (n - 0.35) * up * 0.9);
            c = mix(vec3(0.9, 0.13, 0.01), vec3(1.0, 0.5, 0.1), smoothstep(0.25, 1.0, body) * (1.0 - up * 0.7)) * a;
            cover = a * 0.9;
          } else {
            float r = length(vCard.xy);
            c = uGlow * pow(max(0.0, 1.0 - r), 2.4) * 0.5 * uLamps * (0.95 + 0.05 * sin(uTime * 5.0 + vCard.w));
          }
          gl_FragColor = vec4(c * vFog, cover * vFog);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    })
  }

  dispose(): void {
    for (const o of [this.floor, this.works, this.cards, this.grain]) o.dispose()
  }
}
