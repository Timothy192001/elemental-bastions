// The ground of a changed arena: one sheet laid exactly on the drawn ground (same corners, same split), one material.
// Ice, the molten cracks and the pull of heavy ground are all in it, so that any mix of them is one draw call.
import * as THREE from 'three'
import { FLOW_GLSL, OVER_AND_GLOW, noiseUniform } from '../../game/element-glsl.ts'
import { GROUND_CELL, surfaceAt } from '../../game/terrain.ts'
import { MOLTEN, heat, warning, type ModifierId, type Pool } from './rules.ts'

/** Half the sheet's side (m; whole ground cells), and how far over the ground it lies. */
const HALF = 26
const LIFT = 0.04

/** The modifiers that show on the ground. */
export const onGround = (on: readonly ModifierId[]): boolean => on.some((id) => id !== 'high-wind')

export function sheetGeometry(at: (x: number, z: number) => number = surfaceAt): THREE.BufferGeometry {
  const n = (HALF * 2) / GROUND_CELL
  const row = n + 1
  const pos = new Float32Array(row * row * 3)
  const index = new Uint16Array(n * n * 6)
  for (let j = 0, o = 0; j < row; j++) {
    for (let i = 0; i < row; i++) {
      const x = -HALF + i * GROUND_CELL
      const z = -HALF + j * GROUND_CELL
      pos[o++] = x
      pos[o++] = at(x, z) + LIFT
      pos[o++] = z
    }
  }
  for (let j = 0, o = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const a = j * row + i
      // (split from (x, z + 1) to (x + 1, z), as surfaceAt is)
      index.set([a, a + row, a + 1, a + 1, a + row, a + row + 1], o)
      o += 6
    }
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3))
  g.setIndex(new THREE.BufferAttribute(index, 1))
  return g
}

const VERT = /* glsl */ `
  varying vec3 vAt;
  void main() {
    vAt = position;
    gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0);
  }`

const FRAG = /* glsl */ `
  #define POOLS ${MOLTEN.pools}
  ${FLOW_GLSL}
  uniform float uTime, uFrost, uHeavy, uCalm;
  uniform vec4 uPool[POOLS]; // x, z, radius, how molten
  uniform float uWarn[POOLS];
  varying vec3 vAt;
  void main() {
    vec2 p = vAt.xz;
    float d = length(p);
    float rim = 1.0 - smoothstep(20.0, 25.0, d + (ebNoise(p * 0.05).g - 0.5) * 4.0);
    vec3 glow = vec3(0.0);
    float cover = 0.0;
    vec4 big = ebNoise(p * 0.031);
    vec4 fine = ebNoise(p * 0.17 + big.rg * 0.12);

    if (uFrost > 0.0) {
      // clear ice between drifts of rime, white veins in it, and a glint here and there as the eye moves
      float rime = smoothstep(0.35, 0.8, big.r * 0.65 + fine.g * 0.45);
      float vein = smoothstep(0.72, 0.96, ebNoise(p * 0.055 + 0.37).b);
      vec3 look = normalize(cameraPosition - vAt);
      float skim = pow(1.0 - clamp(look.y, 0.0, 1.0), 3.0);
      float k = (0.3 + 0.32 * rime + 0.3 * vein + 0.22 * skim) * rim * uFrost;
      vec3 ice = mix(vec3(0.2, 0.42, 0.62), vec3(0.72, 0.87, 0.98), clamp(rime * 0.75 + vein + skim * 0.5, 0.0, 1.0));
      float spark = smoothstep(0.93, 1.0, ebNoise(p * 0.9 + look.xz * 0.35).a);
      glow += ice * k + vec3(0.9, 1.0, 1.1) * spark * 0.55 * rim * uFrost;
      cover = k;
    }

    if (uHeavy > 0.0) {
      // rings drawn inward to the middle, and dark ground pressed down between them
      float ring = fract(d * 0.16 + uTime * 0.22 + (big.g - 0.5) * 0.12);
      float line = smoothstep(0.8, 0.97, ring) * (1.0 - smoothstep(0.97, 1.0, ring));
      float k = rim * uHeavy * smoothstep(1.0, 5.0, d);
      glow = glow * (1.0 - 0.2 * k) + vec3(0.42, 0.28, 0.95) * line * k * (0.45 + 0.4 * fine.r);
      cover = 1.0 - (1.0 - cover) * (1.0 - 0.2 * k);
    }

    for (int i = 0; i < POOLS; i++) {
      vec4 q = uPool[i];
      float warn = uWarn[i];
      if (warn + q.w <= 0.0) continue;
      vec2 off = p - q.xy;
      float u = length(off) / q.z + (fine.r - 0.5) * 0.24;
      if (u > 1.25) continue;
      float inside = 1.0 - smoothstep(0.86, 1.0, u);
      float cracks = smoothstep(0.55, 0.95, ebNoise(off * 0.11 + q.xy * 0.13).b);
      // the warning: cracks light up from the middle, and an edge that shows how far it will reach
      float beat = 0.75 + 0.25 * sin(uTime * 14.0) * uCalm;
      float edge = smoothstep(0.86, 0.96, u) * (1.0 - smoothstep(0.98, 1.1, u));
      float lit = cracks * inside * smoothstep(0.0, 0.25, warn * 1.3 - u);
      vec3 c = vec3(1.7, 0.5, 0.07) * (lit * beat + edge * (0.35 + 0.65 * warn)) * step(0.001, warn);
      float a = (0.45 * inside * warn + edge * 0.5 * step(0.001, warn));
      // molten: a dark crust adrift on it
      vec2 flow = off * 0.13 + vec2(uTime * 0.012, -uTime * 0.009) + q.xy * 0.07;
      float crust = smoothstep(0.42, 0.62, ebNoise(flow).r * 0.75 + ebNoise(flow * 2.7).g * 0.25);
      float hot = q.w * (1.0 - crust * 0.72) * (0.8 + 0.2 * inside);
      c += ebFire(hot) * inside * smoothstep(0.0, 0.1, q.w) + vec3(1.5, 0.36, 0.04) * edge * q.w * 0.8;
      a = max(a, inside * smoothstep(0.0, 0.25, q.w));
      a = clamp(a, 0.0, 1.0);
      glow = glow * (1.0 - a) + c;
      cover = 1.0 - (1.0 - cover) * (1.0 - a);
    }
    if (cover + glow.r + glow.b < 0.004) discard;
    gl_FragColor = vec4(glow, cover);
  }`

export class ArenaGround {
  readonly mesh: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>
  private readonly pool = Array.from({ length: MOLTEN.pools }, () => new THREE.Vector4(0, 0, 1, 0))
  private readonly warn = new Array<number>(MOLTEN.pools).fill(0)

  constructor(on: readonly ModifierId[], calm: boolean) {
    const material = new THREE.ShaderMaterial({
      name: 'arena-modifier-ground',
      vertexShader: VERT,
      fragmentShader: FRAG,
      uniforms: {
        uNoise: noiseUniform(),
        uTime: { value: 0 },
        uCalm: { value: calm ? 0 : 1 },
        uFrost: { value: on.includes('frost-slick') ? 1 : 0 },
        uHeavy: { value: on.includes('heavy-gravity') ? 1 : 0 },
        uPool: { value: this.pool },
        uWarn: { value: this.warn },
      },
      ...OVER_AND_GLOW,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    })
    this.mesh = new THREE.Mesh(sheetGeometry(), material)
    this.mesh.name = 'arena-modifier-ground'
    this.mesh.frustumCulled = false
    this.mesh.renderOrder = 1
  }

  update(time: number, pools: readonly Pool[] | null): void {
    this.mesh.material.uniforms.uTime.value = time
    if (!pools) return
    for (let i = 0; i < pools.length; i++) {
      const p = pools[i]
      this.pool[i].set(p.x, p.z, p.r || 1, heat(p.t))
      this.warn[i] = warning(p.t)
    }
  }

  dispose(): void {
    this.mesh.removeFromParent()
    this.mesh.geometry.dispose()
    this.mesh.material.dispose()
  }
}
