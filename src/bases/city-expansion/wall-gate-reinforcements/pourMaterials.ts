// The falling curtain and what it leaves on the ground: pitch with fire in its cracks, or icy water and rime. Both are
// three's own lit material with a few lines put in, so they take the sun, the shade and the fog like the wall behind.
import * as THREE from 'three'
import { noiseUniform } from '../../../game/element-glsl.ts'

export type Liquid = 'pitch' | 'frost'

export interface PourUniforms {
  /** Seconds in the air of the curtain's front and of its end. */
  uHead: { value: number }
  uTail: { value: number }
  uTime: { value: number }
  /** What lies on the ground: spread 0-1, heat (or fresh rime) 0-1, how much is left of it 0-1. */
  uPool: { value: THREE.Vector3 }
  /** Half the pool's size, m. */
  uSize: { value: THREE.Vector2 }
  uNoise: { value: THREE.Texture | null }
}

export function pourUniforms(halfX: number, halfZ: number): PourUniforms {
  return {
    uHead: { value: 0 }, uTail: { value: 0 }, uTime: { value: 0 },
    uPool: { value: new THREE.Vector3() }, uSize: { value: new THREE.Vector2(halfX, halfZ) }, uNoise: noiseUniform(),
  }
}

/** Swaps lines of three's shader; a line that is gone (another three version) is an error, not a silent grey sheet. */
function patch(src: string, changes: readonly (readonly [string, string])[]): string {
  let out = src
  for (const [find, put] of changes) {
    if (!out.includes(find)) throw new Error(`pour material: ${find} is not in the shader`)
    out = out.replace(find, put)
  }
  return out
}

/** A curtain's shape: unit rings (cos, share of the fall, sin) set at `lips` along x. `pourMaterial` lets it fall. */
export function pourGeometry(lips: readonly number[], rows = 26, around = 14): THREE.BufferGeometry {
  const pos: number[] = []
  const lip: number[] = []
  const idx: number[] = []
  lips.forEach((x, n) => {
    const base = n * (rows + 1) * (around + 1)
    for (let j = 0; j <= rows; j++) {
      for (let i = 0; i <= around; i++) {
        const a = (i / around) * Math.PI * 2
        pos.push(Math.cos(a), j / rows, Math.sin(a))
        lip.push(x, n * 3.7)
        if (j < rows && i < around) {
          const at = base + j * (around + 1) + i
          idx.push(at, at + around + 1, at + 1, at + 1, at + around + 1, at + around + 2)
        }
      }
    }
  })
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute('normal', new THREE.Float32BufferAttribute(pos.map((v, i) => (i % 3 === 1 ? 0 : v)), 3))
  g.setAttribute('aLip', new THREE.Float32BufferAttribute(lip, 2))
  g.setIndex(idx)
  return g
}

const COLD = 'vec3(0.62, 0.8, 0.9)'

/** `lipY`, `lipZ`: where the lips are; `out`: how fast it leaves them; `wide`: half a curtain's width there. */
export function pourMaterial(liquid: Liquid, u: PourUniforms, lipY: number, lipZ: number, out: number, wide: number): THREE.MeshStandardMaterial {
  const pitch = liquid === 'pitch'
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: pitch ? 0.35 : 0.12, metalness: 0, transparent: !pitch, side: THREE.DoubleSide, flatShading: true })
  const f = (v: number): string => v.toFixed(4)
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, u)
    sh.vertexShader = patch(sh.vertexShader, [
      ['#include <common>', '#include <common>\nattribute vec2 aLip;\nuniform float uHead, uTail;\nvarying vec4 vFall;'],
      ['#include <begin_vertex>', /* glsl */ `
        float air = mix(uTail, uHead, position.y);
        float sway = sin(air * 9.0 + aLip.y + position.x * 2.0) * 0.5 + sin(air * 17.0 - aLip.y * 2.0 + position.z * 3.0) * 0.3;
        // it leaves as a flat tongue and comes apart as it falls
        vec2 thick = vec2(${f(wide)} * (1.0 + air * 0.75), 0.07 + air * 0.24) * (1.0 + sway * (0.1 + air * 0.3));
        vec3 transformed = vec3(aLip.x + position.x * thick.x, ${f(lipY)} - 4.905 * air * air, ${f(lipZ)} + ${f(out)} * air + position.z * thick.y);
        vFall = vec4(position.x + aLip.y, air, position.y, transformed.y);`],
    ])
    sh.fragmentShader = patch(sh.fragmentShader, [
      ['#include <common>', '#include <common>\nuniform sampler2D uNoise;\nuniform float uTime;\nvarying vec4 vFall;'],
      ['#include <color_fragment>', /* glsl */ `#include <color_fragment>
        // read along the fall by distance, drawn out long: strings, not blotches
        vec2 at = vec2(vFall.x * 0.2, 4.905 * vFall.y * vFall.y * 0.035 - uTime * 0.35);
        vec4 n = texture2D(uNoise, at);
        vec4 n2 = texture2D(uNoise, at * vec2(3.1, 2.3) + 0.3);
        float ends = smoothstep(0.0, 0.3, vFall.z) * smoothstep(1.0, 0.7, vFall.z);
        if (vFall.w < 0.0 || n.r * 0.6 + n2.g * 0.4 < 0.14 + vFall.y * 0.2 + (1.0 - ends) * 0.4) discard;
        ${pitch
          ? 'float hot = smoothstep(0.4, 0.95, n.b * 0.55 + n2.b * 0.5 + 0.1 - vFall.y * 0.06);\n        diffuseColor.rgb = vec3(0.03, 0.018, 0.012);\n        vec3 own = mix(vec3(0.3, 0.02, 0.0), vec3(2.6, 0.75, 0.07), hot) * (0.2 + hot);'
          : `float foam = smoothstep(0.45, 0.8, n2.g * 0.6 + n.b * 0.5 + vFall.y * 0.15);\n        diffuseColor.rgb = mix(vec3(0.2, 0.45, 0.6), ${COLD} * 1.2, foam);\n        diffuseColor.a = 0.55 + 0.4 * foam;\n        vec3 own = vec3(0.0);`}`],
      ['#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += own;'],
    ])
  }
  m.customProgramCacheKey = () => `eb-gate-pour-${liquid}-${[lipY, lipZ, out, wide].map(f).join()}`
  return m
}

/** Lies on a flat plane of `uSize`; made for a PlaneGeometry(2, 2) laid down. */
export function poolMaterial(liquid: Liquid, u: PourUniforms): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, metalness: 0, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 })
  const pitch = liquid === 'pitch'
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, u)
    sh.vertexShader = patch(sh.vertexShader, [
      ['#include <common>', '#include <common>\nuniform vec2 uSize;\nvarying vec2 vAt;'],
      ['#include <begin_vertex>', 'vAt = position.xz * uSize;\nvec3 transformed = vec3(vAt.x, position.y, vAt.y);'],
    ])
    sh.fragmentShader = patch(sh.fragmentShader, [
      ['#include <common>', '#include <common>\nuniform sampler2D uNoise;\nuniform float uTime;\nuniform vec3 uPool;\nuniform vec2 uSize;\nvarying vec2 vAt;'],
      ['#include <color_fragment>', /* glsl */ `#include <color_fragment>
        vec4 n = texture2D(uNoise, vAt * 0.07);
        vec4 n2 = texture2D(uNoise, vAt * 0.23 + 0.4);
        // it runs out from where it struck: a ragged edge, round at the corners
        vec2 q = abs(vAt) - uSize + 2.0;
        float edge = 2.0 - length(max(q, 0.0)) - min(max(q.x, q.y), 0.0) - 0.2 - n.r * 1.3 - n2.g * 0.5;
        float reach = mix(-0.5, 1.0, uPool.x) * uSize.y;
        edge = min(edge, reach + 0.6 - length(vec2(max(abs(vAt.x) - uSize.x * 0.6 * uPool.x, 0.0), vAt.y)) + n2.r * 0.8);
        float body = smoothstep(0.0, 0.16, edge) * smoothstep(1.02 - uPool.z, 1.2 - uPool.z, 0.2 + n2.r * 0.5 + n.g * 0.5);
        ${pitch
          ? `float seam = 1.0 - smoothstep(0.0, 0.16, abs(texture2D(uNoise, vAt * 0.13 + (n2.rg - 0.5) * 0.05).r - 0.5));
        float alive = uPool.y * (0.55 + 0.45 * sin(uTime * 3.0 + n.g * 20.0));
        diffuseColor.rgb = mix(vec3(0.02, 0.016, 0.014), vec3(0.06, 0.03, 0.02), n2.g);
        diffuseColor.a = body * 0.94;
        float rough = mix(0.8, 0.25, uPool.y);
        vec3 own = body * uPool.y * (vec3(2.0, 0.42, 0.03) * seam * seam * (0.35 + alive) + vec3(0.4, 0.04, 0.0) * n2.r * alive);`
          : `float crack = 1.0 - smoothstep(0.004, 0.026, abs(texture2D(uNoise, vAt * 0.1 + 0.2).g - 0.5));
        float rime = clamp(smoothstep(0.35, 0.8, n2.g * 0.6 + n.r * 0.5) + (1.0 - smoothstep(0.0, 0.7, edge)) * 0.6, 0.0, 1.0);
        diffuseColor.rgb = mix(vec3(0.16, 0.34, 0.44), vec3(0.82, 0.91, 0.96), max(rime, crack * 0.6));
        diffuseColor.a = body * mix(0.6, 0.92, max(rime, crack));
        float rough = mix(0.06, 0.7, rime);
        vec3 own = vec3(0.0);`}
        if (diffuseColor.a < 0.01) discard;`],
      ['#include <roughnessmap_fragment>', 'float roughnessFactor = rough;'],
      ['#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += own;'],
    ])
  }
  m.customProgramCacheKey = () => `eb-gate-pool-${liquid}`
  return m
}
