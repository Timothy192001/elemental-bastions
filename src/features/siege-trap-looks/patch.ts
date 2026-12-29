// The ground of a siege's traps: one mesh and one program for every trap on the field, lit, shadowed and fogged like the
// ground round it. What each looks like right now is four numbers a trap in one uniform, so nothing is sent to the card but
// those while a trap lies there; a trap's place is written once, when it is laid.
import * as THREE from 'three'
import { FLOW_GLSL, noiseUniform } from '../../game/element-glsl.ts'
import { TRAPS, TRAP_KINDS, type TrapKind } from '../../bases/siege/defense/traps/index.ts'
import { LOOK } from './rules.ts'

const VERTS = 1 + LOOK.rings * LOOK.spokes
const CORNERS = LOOK.spokes * 3 + (LOOK.rings - 1) * LOOK.spokes * 6

const PARS = /* glsl */ `
  uniform float uTrapT;
  varying vec2 vTrapP;
  varying vec4 vTrapI;
  varying vec4 vTrapS;
  ${FLOW_GLSL}
  vec2 tpHash(vec2 p) {
    p = fract(p * vec2(0.1031, 0.1030) + 0.13);
    p += dot(p, p.yx + 33.33);
    return fract((p.xx + p.yx) * p.xy);
  }
  // plates: how far the nearest one's middle is, how far the next, and a number of its own
  vec3 tpPlates(vec2 p) {
    vec2 c = floor(p);
    vec2 f = p - c;
    vec3 o = vec3(8.0, 8.0, 0.0);
    for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
      vec2 g = vec2(float(i), float(j));
      vec2 h = tpHash(c + g + 57.0);
      vec2 d = g + h - f;
      float l = dot(d, d);
      if (l < o.x) o = vec3(l, o.x, h.x);
      else if (l < o.y) o.y = l;
    }
    return vec3(sqrt(o.x), sqrt(o.y), o.z);
  }
  vec3 tpGlow; float tpRough; float tpHigh;
  vec4 tpGround() {
    vec2 p = vTrapP;
    float kind = vTrapI.x, seed = vTrapI.y, open = vTrapS.x, glow = vTrapS.y;
    float r = length(p) / vTrapI.z;
    float ext = mix(vTrapI.w, 1.0, open);
    vec4 big = ebNoise(p * 0.11 + seed);
    vec4 fine = ebNoise(p * 0.37 - seed);
    float edge = r + (big.r - 0.5) * 0.3 + (fine.g - 0.5) * 0.16;
    vec3 col; float a;
    tpGlow = vec3(0.0); tpRough = 0.95; tpHigh = 0.0;
    if (kind < 0.5) {
      // Flame: baked earth with embers in its cracks; open, a pool of slag whose skin drifts, tears and closes
      vec2 q = p * 1.25 + vec2(sin(uTrapT * 0.23 + big.g * 6.0), cos(uTrapT * 0.19 + big.r * 6.0)) * 0.3 * open + (fine.rg - 0.5) * 0.55;
      vec3 v = tpPlates(q);
      float gap = v.y - v.x;
      float crack = 1.0 - smoothstep(0.015, 0.17, gap);
      float pool = open * (1.0 - smoothstep(ext - 0.2, ext - 0.05, edge));
      float skin = smoothstep(0.05, 0.22, gap) * smoothstep(0.27, 0.47, ebNoise(q * 0.13 + v.z * 3.0 + uTrapT * 0.017).r + (1.0 - glow) * 0.6);
      float melt = 0.36 + 0.42 * ebNoise(p * 0.21 + vec2(uTrapT * 0.045, -uTrapT * 0.03)).r + 0.2 * crack;
      float heat = clamp(melt - skin * 0.66, 0.0, 1.0) * pool * glow;
      float bed = 1.0 - smoothstep(ext - 0.24, ext - 0.02, edge);
      heat = max(heat, crack * bed * glow * (1.0 - open) * mix(0.45, 1.0, vTrapS.w));
      float rim = open * smoothstep(ext - 0.2, ext - 0.06, edge);
      heat = max(heat, crack * rim * glow * 0.5 * (1.0 - smoothstep(ext - 0.05, ext + 0.12, edge)));
      col = mix(vec3(0.045, 0.031, 0.024), vec3(0.115, 0.08, 0.058), fine.r);
      col = mix(col, vec3(0.02, 0.016, 0.016) * (0.6 + v.z), max(pool, crack * 0.8));
      a = (1.0 - smoothstep(ext - 0.1, ext + mix(0.12, 0.26, open), edge)) * mix(0.82, 0.97, open);
      tpGlow = ebFire(heat) * smoothstep(0.02, 0.3, heat) * 0.95;
      tpRough = mix(0.95, 0.62, pool);
      tpHigh = mix(0.6, 1.0, open) * smoothstep(0.0, 0.2, gap);
    } else if (kind < 1.5) {
      // Stone: slabs that do not quite fit; open, they are torn apart over the dark
      vec3 v = tpPlates(p * 0.95 + (big.rg - 0.5) * 0.7 + seed);
      float gap = v.y - v.x;
      float crack = 1.0 - smoothstep(mix(0.02, 0.07, open), mix(0.09, 0.2, open), gap);
      col = mix(vec3(0.12, 0.104, 0.08), vec3(0.27, 0.24, 0.195), v.z) * (0.65 + 0.6 * fine.r);
      col = mix(col, vec3(0.022, 0.018, 0.014), crack);
      a = (1.0 - smoothstep(ext - 0.1, ext + 0.16, edge + (v.z - 0.5) * 0.28)) * mix(0.8, 0.96, open);
      tpGlow = vec3(0.16, 0.42, 0.12) * crack * glow * (1.0 - open) * mix(0.6, 1.0, vTrapS.w);
      tpHigh = smoothstep(0.0, 0.18, gap) * (0.5 + v.z);
    } else if (kind < 2.5) {
      // Tide: rime in ferns; open, a sheet of ice that ran out in tongues and cracked
      vec2 way = p / max(length(p), 0.001);
      float tongue = r + (0.5 - ebNoise(way * 0.42 + seed).b) * 0.34 + (big.r - 0.5) * 0.1;
      float fern = max(big.b, ebNoise(p * 0.29 + seed * 1.7).b);
      float needle = ebNoise(p * 0.83 - seed).b;
      vec3 v = tpPlates(p * 0.8 + (fine.rg - 0.5) * 0.35 + seed);
      float line = (1.0 - smoothstep(0.0, 0.05, v.y - v.x)) * open;
      float white = clamp(fern * mix(0.6, 0.34, open) + needle * mix(0.35, 0.14, open) + line * 0.9 + smoothstep(ext - 0.26, ext, tongue) * 0.6, 0.0, 1.0);
      col = mix(mix(vec3(0.07, 0.2, 0.28), vec3(0.09, 0.3, 0.44), v.z), vec3(0.74, 0.87, 0.93), mix(0.35 + 0.65 * white, white, open));
      a = (1.0 - smoothstep(ext - 0.2, ext + 0.02, tongue)) * mix(0.25 + 0.6 * white, 0.8 + 0.16 * white, open);
      tpGlow = vec3(0.1, 0.34, 0.5) * glow * (line + white * 0.4) * mix(0.5, 1.0, vTrapS.w);
      tpRough = mix(0.8, mix(0.1, 0.7, white), open);
      tpHigh = white * 0.45 + v.z * 0.4 * open;
    } else {
      // Gale: a spiral swept in the dust; open, it spins
      float turn = log(r + 0.12) * 2.7 - uTrapT * mix(0.35, 7.0, open * glow);
      float c = cos(turn), s = sin(turn);
      vec2 way = mat2(c, s, -s, c) * (p / max(length(p), 0.001));
      float arm = smoothstep(0.34, 0.84, ebNoise(way * 0.34 + seed).r * 0.7 + ebNoise(way * 0.95 - seed).g * 0.4);
      float hub = 1.0 - smoothstep(0.04, 0.2, r);
      col = mix(vec3(0.15, 0.12, 0.085), vec3(0.5, 0.44, 0.33), arm) * (0.75 + 0.45 * fine.r);
      col = mix(col, vec3(0.07, 0.06, 0.045), hub * 0.8);
      a = (1.0 - smoothstep(ext - 0.3, ext + 0.1, edge)) * max(0.22 + 0.6 * arm, hub) * 0.88;
      tpGlow = vec3(0.34, 0.42, 0.44) * glow * arm * 0.5 * mix(0.5, 1.0, vTrapS.w);
      tpHigh = arm * 0.5;
    }
    a *= vTrapS.z * (1.0 - smoothstep(${(LOOK.over - 0.12).toFixed(3)}, ${LOOK.over.toFixed(3)}, r));
    tpGlow *= vTrapS.z;
    return vec4(col, a);
  }
  // the height above as a tilt of the light, from the picture's own neighbours
  vec3 tpTilt(vec3 n, vec3 at) {
    vec3 sx = dFdx(at), sy = dFdy(at);
    vec3 r1 = cross(sy, n), r2 = cross(n, sx);
    float det = dot(sx, r1);
    vec3 g = sign(det) * (dFdx(tpHigh) * r1 + dFdy(tpHigh) * r2) * 0.05;
    return normalize(abs(det) * n - g);
  }
`

export class TrapPatch {
  readonly mesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>
  /** open, glow, opacity, the player's own (1) or a foe's (0): a trap each */
  readonly state: THREE.Vector4[] = Array.from({ length: LOOK.slots }, () => new THREE.Vector4())
  readonly time = { value: 0 }
  private readonly pos: THREE.BufferAttribute
  private readonly norm: THREE.BufferAttribute
  private readonly at: THREE.BufferAttribute
  private readonly what: THREE.BufferAttribute

  constructor() {
    const g = new THREE.BufferGeometry()
    const n = LOOK.slots * VERTS
    this.pos = new THREE.BufferAttribute(new Float32Array(n * 3), 3)
    this.norm = new THREE.BufferAttribute(new Float32Array(n * 3), 3)
    this.at = new THREE.BufferAttribute(new Float32Array(n * 2), 2)
    this.what = new THREE.BufferAttribute(new Float32Array(n * 4), 4)
    const slot = new Float32Array(n)
    const index = new Uint16Array(LOOK.slots * CORNERS)
    let k = 0
    for (let s = 0; s < LOOK.slots; s++) {
      slot.fill(s, s * VERTS, (s + 1) * VERTS)
      const at = (ring: number, spoke: number): number => s * VERTS + (ring ? 1 + (ring - 1) * LOOK.spokes + (spoke % LOOK.spokes) : 0)
      for (let j = 0; j < LOOK.spokes; j++) {
        index[k++] = at(0, 0); index[k++] = at(1, j); index[k++] = at(1, j + 1)
        for (let i = 1; i < LOOK.rings; i++) {
          index[k++] = at(i, j); index[k++] = at(i + 1, j); index[k++] = at(i + 1, j + 1)
          index[k++] = at(i, j); index[k++] = at(i + 1, j + 1); index[k++] = at(i, j + 1)
        }
      }
    }
    g.setAttribute('position', this.pos)
    g.setAttribute('normal', this.norm)
    g.setAttribute('aTrapP', this.at)
    g.setAttribute('aTrapI', this.what)
    g.setAttribute('aTrapSlot', new THREE.BufferAttribute(slot, 1))
    g.setIndex(new THREE.BufferAttribute(index, 1))
    const mat = new THREE.MeshStandardMaterial({ transparent: true, depthWrite: false, roughness: 1, metalness: 0, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 })
    mat.onBeforeCompile = (s) => {
      s.uniforms.uTrap = { value: this.state }
      s.uniforms.uTrapT = this.time
      s.uniforms.uNoise = noiseUniform()
      s.vertexShader = s.vertexShader
        .replace('#include <common>', `#include <common>
          attribute vec2 aTrapP; attribute vec4 aTrapI; attribute float aTrapSlot;
          uniform vec4 uTrap[${LOOK.slots}];
          varying vec2 vTrapP; varying vec4 vTrapI; varying vec4 vTrapS;`)
        .replace('#include <begin_vertex>', `#include <begin_vertex>
          vTrapP = aTrapP; vTrapI = aTrapI; vTrapS = uTrap[int(aTrapSlot + 0.5)];`)
      s.fragmentShader = s.fragmentShader
        .replace('#include <common>', `#include <common>\n${PARS}`)
        .replace('#include <map_fragment>', 'diffuseColor = tpGround();\n if (diffuseColor.a < 0.004) discard;')
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = tpRough;')
        .replace('#include <normal_fragment_maps>', 'normal = tpTilt(normal, -vViewPosition);')
        .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += tpGlow;')
    }
    mat.customProgramCacheKey = () => 'eb-siege-trap'
    this.mesh = new THREE.Mesh(g, mat)
    this.mesh.name = 'siege-trap-ground'
    this.mesh.frustumCulled = false
    this.mesh.receiveShadow = true
    this.mesh.renderOrder = 2
    this.show(0)
  }

  /** The first `n` places are drawn. (-1: the program is made behind the loading screen, and nothing is drawn.) */
  show(n: number): void {
    this.mesh.geometry.setDrawRange(0, n > 0 ? n * CORNERS : -1)
  }

  /** A trap is laid: its piece of the ground, once. */
  lay(slot: number, kind: TrapKind, x: number, z: number, seed: number, ground: (x: number, z: number) => number): void {
    const { radius, trigger } = TRAPS[kind]
    const id = TRAP_KINDS.indexOf(kind)
    const e = 0.5
    for (let i = 0; i < VERTS; i++) {
      const ring = i ? 1 + Math.floor((i - 1) / LOOK.spokes) : 0
      const a = i ? (((i - 1) % LOOK.spokes) / LOOK.spokes) * Math.PI * 2 : 0
      const d = (ring / LOOK.rings) * radius * LOOK.over
      const px = Math.sin(a) * d
      const pz = Math.cos(a) * d
      const v = slot * VERTS + i
      this.pos.setXYZ(v, x + px, ground(x + px, z + pz) + LOOK.lift, z + pz)
      const nx = ground(x + px - e, z + pz) - ground(x + px + e, z + pz)
      const nz = ground(x + px, z + pz - e) - ground(x + px, z + pz + e)
      const l = Math.sqrt(nx * nx + 4 * e * e + nz * nz)
      this.norm.setXYZ(v, nx / l, (2 * e) / l, nz / l)
      this.at.setXY(v, px, pz)
      this.what.setXYZW(v, id, seed, radius, trigger / radius)
    }
    for (const b of [this.pos, this.norm, this.at, this.what]) b.needsUpdate = true
  }

  dispose(): void {
    this.mesh.removeFromParent()
    this.mesh.geometry.dispose()
    this.mesh.material.dispose()
  }
}
