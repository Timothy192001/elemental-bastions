// The marks themselves: one mesh and one program for all of a kind, fogged like the ground under them. Each lies on the ground
// as it is drawn; where it lies is written once, and what it shows is one `vec4` a picture.
import * as THREE from 'three'
import type { FactionId } from '../../bases/core/index.ts'
import { FLOW_GLSL, noiseUniform } from '../../game/element-glsl.ts'
import { MARK, type Look } from './rules.ts'

/** As the fight's own marks were: the shot in the air has the same colour. */
export const TINT: Readonly<Record<FactionId, number>> = { stone: 0x9dff6a, flame: 0xff7a24, tide: 0x5fd0ff, gale: 0xffe9a0 }

const VERTS = 1 + MARK.rings * MARK.spokes
const CORNERS = MARK.spokes * 3 + (MARK.rings - 1) * MARK.spokes * 6

const PARS = /* glsl */ `
  uniform float uMarkT;
  varying vec2 vMarkP;
  varying vec4 vMarkI; // kind, seed, radius
  varying vec4 vMarkS; // near, there, dark, hot
  varying vec3 vMarkA;
  varying vec3 vMarkB;
  ${FLOW_GLSL}
  vec2 smHash(vec2 p) {
    p = fract(p * vec2(0.1031, 0.1030) + 0.13);
    p += dot(p, p.yx + 33.33);
    return fract((p.xx + p.yx) * p.xy);
  }
  // broken ground: how far the nearest crack is, and a number for the piece
  vec2 smCracks(vec2 p) {
    vec2 c = floor(p);
    vec2 f = p - c;
    vec3 o = vec3(8.0, 8.0, 0.0);
    for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
      vec2 g = vec2(float(i), float(j));
      vec2 h = smHash(c + g + 57.0);
      vec2 d = g + h - f;
      float l = dot(d, d);
      if (l < o.x) o = vec3(l, o.x, h.x);
      else if (l < o.y) o.y = l;
    }
    return vec2(sqrt(o.y) - sqrt(o.x), o.z);
  }
  // one colour laid over another, each with its cover
  void smOver(inout vec4 under, vec3 col, float a) {
    float all = a + under.a * (1.0 - a);
    under = vec4(mix(under.rgb, col, a / max(all, 1e-4)), all);
  }
  vec4 smPlace(float r, float R) {
    float taken = vMarkS.x, fought = vMarkS.z;
    float px = max(fwidth(r), 0.004);
    float turn = fract(atan(vMarkP.x, vMarkP.y) / 6.2831853 + 1.0);
    // a slim ring in twelve stones, with a dark bed that shows it on pale paving
    float along = abs(fract(turn * 12.0) - 0.5) * 2.0;
    float gap = 1.0 - smoothstep(0.93, 0.93 + px * 4.0 / r + 0.02, along);
    float off = abs(r - (R - 0.09));
    float line = (1.0 - smoothstep(0.055, 0.055 + px, off)) * gap;
    float bed = (1.0 - smoothstep(0.06, 0.2, off)) * 0.42;
    float got = 1.0 - step(taken, turn);
    float beat = 0.5 + 0.5 * sin(uMarkT * 6.0);
    vec4 c = vec4(0.0);
    smOver(c, vec3(0.012, 0.011, 0.01), bed);
    // what is taken shines in the attackers' colour, and lies as a faint sheen in the ring
    smOver(c, vMarkB, got * smoothstep(R * 0.35, R, r) * (1.0 - step(R - 0.09, r)) * 0.2);
    smOver(c, mix(vMarkA * 0.75, vMarkB * 1.25, got) * mix(1.0, 0.45 + 0.75 * beat, fought), line * mix(0.7, 0.96, got));
    return c;
  }
  vec4 smShot(float r, float R) {
    float kind = vMarkI.x, seed = vMarkI.y;
    float near = vMarkS.x, shade = vMarkS.z, hot = vMarkS.w;
    vec2 p = vMarkP;
    float q = r / R;
    float px = max(fwidth(r), 0.004);
    vec4 big = ebNoise(p * 0.13 + seed);
    vec4 fine = ebNoise(p * 0.41 - seed);
    // (what is read at arm's length: grit, and cracks that do not run smooth)
    vec4 grit = ebNoise(p * 1.7 + seed);
    float inside = 1.0 - smoothstep(R - px, R + px, r);
    // the ground gives way from the middle outward: at the line as the blow lands
    float reach = near * 1.06;
    float ragged = (big.g - 0.5) * 0.34 + (fine.r - 0.5) * 0.2 + (grit.a - 0.5) * 0.07;
    float edge = q + ragged * mix(1.0, 0.35, smoothstep(0.75, 1.0, near));
    float open = (1.0 - smoothstep(reach - 0.1, reach, edge)) * inside;
    float front = exp(-pow((edge - near) * R / 0.1, 2.0)) * inside * step(0.02, near) * (1.0 - hot);
    vec4 c = vec4(0.0);
    // a breath of colour on all of it, so that one who stands in it sees so
    smOver(c, vMarkA * 0.8, inside * mix(0.035, 0.07, near) * (1.0 - hot));
    if (kind < 0.5) {
      // Flame: the ground chars and splits, embers in the cracks
      vec2 v = smCracks(p * 1.15 + (big.rg - 0.5) * 0.9 + (fine.rg - 0.5) * 0.35 + (grit.ga - 0.5) * 0.12 + seed);
      float crack = 1.0 - smoothstep(0.0, 0.12, v.x);
      smOver(c, vec3(0.018, 0.012, 0.01) * (0.5 + v.y) * (0.4 + 1.6 * grit.r), open * 0.74);
      float heat = clamp(crack * (0.2 + 0.72 * ebNoise(p * 0.2 + uMarkT * 0.05).r) + hot * 0.25 * fine.r, 0.0, 1.0);
      smOver(c, ebFire(heat) * 1.1, open * smoothstep(0.1, 0.45, heat));
    } else if (kind < 1.5) {
      // Stone: the ground itself splits into slabs that lift and settle: its own picture stays on them
      vec2 v = smCracks(p * 0.85 + (big.rg - 0.5) * 0.8 + (fine.rg - 0.5) * 0.3 + (grit.ga - 0.5) * 0.06 + seed);
      float crack = 1.0 - smoothstep(0.025, 0.09, v.x);
      smOver(c, vec3(0.03, 0.026, 0.02), open * (0.2 + 0.42 * v.y) * (0.75 + 0.5 * grit.r));
      smOver(c, vec3(0.03, 0.026, 0.02), open * (1.0 - smoothstep(0.05, 0.3, v.x)) * 0.5);
      smOver(c, vec3(0.42, 0.38, 0.3), open * smoothstep(0.08, 0.11, v.x) * (1.0 - smoothstep(0.11, 0.2, v.x)) * (0.2 + 0.6 * v.y) * grit.g);
      smOver(c, vec3(0.008, 0.007, 0.005), open * crack * 0.96);
      smOver(c, vMarkA * 0.5, open * (1.0 - smoothstep(0.0, 0.03, v.x)) * 0.35 * near);
    } else if (kind < 2.5) {
      // Tide: it freezes over, in ferns
      float fern = max(big.b, ebNoise(p * 0.31 + seed * 1.7).b);
      float white = clamp(fern * 0.75 + ebNoise(p * 0.8 - seed).b * 0.3 + (grit.b - 0.4) * 0.3, 0.0, 1.0);
      smOver(c, mix(vec3(0.02, 0.09, 0.15), vec3(0.62, 0.84, 0.95), white), open * (0.4 + 0.45 * white));
      vec2 v = smCracks(p * 0.7 + (fine.rg - 0.5) * 0.3 + seed);
      smOver(c, vec3(0.03, 0.14, 0.22), open * (1.0 - smoothstep(0.0, 0.05, v.x)) * 0.6);
    } else {
      // Gale: the dust is drawn round
      float turn = log(q + 0.12) * 2.6 - uMarkT * 2.6;
      float cs = cos(turn), sn = sin(turn);
      vec2 way = mat2(cs, sn, -sn, cs) * (p / max(r, 0.001));
      float arm = smoothstep(0.36, 0.8, ebNoise(way * 0.34 + seed).r * 0.7 + ebNoise(way * 0.95 - seed).g * 0.4);
      smOver(c, mix(vec3(0.05, 0.042, 0.03), vec3(0.62, 0.56, 0.42), arm), open * (0.22 + 0.55 * arm) * (0.45 + 0.45 * fine.g + 0.35 * grit.r));
    }
    // the shadow of what is coming: wide and faint, then small and black
    float wide = mix(1.0, 0.55, shade);
    smOver(c, vec3(0.0), (1.0 - smoothstep(wide * 0.3, wide, q)) * shade * 0.6);
    smOver(c, vMarkA * 1.2, front * 0.38);
    // the line that counts: outside it nobody is struck. Slim, a little uneven, dark on both sides
    float off = abs(r - R + 0.05);
    smOver(c, vec3(0.01, 0.009, 0.008), (1.0 - smoothstep(0.05, 0.17, off)) * 0.6);
    float beat = 0.86 + 0.14 * sin(uMarkT * mix(4.0, 9.0, step(0.7, near)));
    smOver(c, vMarkA * 1.3 * beat, (1.0 - smoothstep(0.045, 0.045 + px, off)) * (0.72 + 0.28 * smoothstep(0.25, 0.5, fine.g)));
    return c;
  }
  vec4 smMark() {
    float r = max(length(vMarkP), 0.001);
    vec4 c = vMarkI.x > 3.5 ? smPlace(r, vMarkI.z) : smShot(r, vMarkI.z);
    c.a *= vMarkS.y;
    return c;
  }
`

export type Ground = (x: number, z: number) => number

export class GroundMarks {
  readonly mesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>
  readonly time = { value: 0 }
  private readonly state: THREE.Vector4[] = Array.from({ length: MARK.slots }, () => new THREE.Vector4())
  private readonly pos = new THREE.BufferAttribute(new Float32Array(MARK.slots * VERTS * 3), 3)
  private readonly at = new THREE.BufferAttribute(new Float32Array(MARK.slots * VERTS * 2), 2)
  private readonly what = new THREE.BufferAttribute(new Float32Array(MARK.slots * VERTS * 4), 4)
  private readonly one = new THREE.BufferAttribute(new Float32Array(MARK.slots * VERTS * 3), 3)
  private readonly two = new THREE.BufferAttribute(new Float32Array(MARK.slots * VERTS * 3), 3)
  private last = 0

  constructor(name: string) {
    const g = new THREE.BufferGeometry()
    const slot = new Float32Array(MARK.slots * VERTS)
    const index = new Uint16Array(MARK.slots * CORNERS)
    let k = 0
    for (let s = 0; s < MARK.slots; s++) {
      slot.fill(s, s * VERTS, (s + 1) * VERTS)
      const at = (ring: number, spoke: number): number => s * VERTS + (ring ? 1 + (ring - 1) * MARK.spokes + (spoke % MARK.spokes) : 0)
      for (let j = 0; j < MARK.spokes; j++) {
        index[k++] = at(0, 0); index[k++] = at(1, j); index[k++] = at(1, j + 1)
        for (let i = 1; i < MARK.rings; i++) {
          index[k++] = at(i, j); index[k++] = at(i + 1, j); index[k++] = at(i + 1, j + 1)
          index[k++] = at(i, j); index[k++] = at(i + 1, j + 1); index[k++] = at(i, j + 1)
        }
      }
    }
    g.setAttribute('position', this.pos)
    g.setAttribute('aMarkP', this.at)
    g.setAttribute('aMarkI', this.what)
    g.setAttribute('aMarkA', this.one)
    g.setAttribute('aMarkB', this.two)
    g.setAttribute('aMarkSlot', new THREE.BufferAttribute(slot, 1))
    g.setIndex(new THREE.BufferAttribute(index, 1))
    const mat = new THREE.MeshBasicMaterial({ name: 'siege-strike-mark', transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 })
    mat.onBeforeCompile = (s) => {
      s.uniforms.uMark = { value: this.state }
      s.uniforms.uMarkT = this.time
      s.uniforms.uNoise = noiseUniform()
      s.vertexShader = s.vertexShader
        .replace('#include <common>', `#include <common>
          attribute vec2 aMarkP; attribute vec4 aMarkI; attribute vec3 aMarkA; attribute vec3 aMarkB; attribute float aMarkSlot;
          uniform vec4 uMark[${MARK.slots}];
          varying vec2 vMarkP; varying vec4 vMarkI; varying vec4 vMarkS; varying vec3 vMarkA; varying vec3 vMarkB;`)
        .replace('#include <begin_vertex>', `#include <begin_vertex>
          vMarkP = aMarkP; vMarkI = aMarkI; vMarkA = aMarkA; vMarkB = aMarkB; vMarkS = uMark[int(aMarkSlot + 0.5)];`)
      s.fragmentShader = s.fragmentShader
        .replace('#include <common>', `#include <common>\n${PARS}`)
        .replace('#include <map_fragment>', 'diffuseColor = smMark();\n if (diffuseColor.a < 0.004) discard;')
    }
    mat.customProgramCacheKey = () => 'eb-siege-strike-mark'
    this.mesh = new THREE.Mesh(g, mat)
    this.mesh.name = name
    this.mesh.frustumCulled = false
    this.mesh.renderOrder = 3
    this.end()
  }

  /** Lays a mark on the ground, once. `flat`: a height it lies at instead (the walk on a wall). */
  lay(slot: number, kind: number, x: number, z: number, r: number, a: number, b: number, ground: Ground, flat: number | null = null): void {
    const one = new THREE.Color(a)
    const two = new THREE.Color(b)
    const seed = (Math.abs(Math.round(x * 7) + Math.round(z * 13) * 31) % 97) * 0.173
    for (let i = 0; i < VERTS; i++) {
      const ring = i ? 1 + Math.floor((i - 1) / MARK.spokes) : 0
      const turn = i ? (((i - 1) % MARK.spokes) / MARK.spokes) * Math.PI * 2 : 0
      const d = (ring / MARK.rings) * r * MARK.over
      const px = Math.sin(turn) * d
      const pz = Math.cos(turn) * d
      const v = slot * VERTS + i
      this.pos.setXYZ(v, x + px, (flat ?? ground(x + px, z + pz)) + MARK.lift, z + pz)
      this.at.setXY(v, px, pz)
      this.what.setXYZW(v, kind, seed, r, 0)
      this.one.setXYZ(v, one.r, one.g, one.b)
      this.two.setXYZ(v, two.r, two.g, two.b)
    }
    for (const attr of [this.pos, this.at, this.what, this.one, this.two]) attr.needsUpdate = true
  }

  begin(dt: number): void {
    this.last = 0
    this.time.value = (this.time.value + dt) % 3600
    for (const s of this.state) s.set(0, 0, 0, 0)
  }

  show(slot: number, l: Look): void {
    if (l.there <= 0) return
    this.state[slot].set(l.near, l.there, l.dark, l.hot)
    this.last = Math.max(this.last, slot + 1)
  }

  /** (-1: the program is made behind the loading screen, and nothing is drawn.) */
  end(): void {
    this.mesh.geometry.setDrawRange(0, this.last > 0 ? this.last * CORNERS : -1)
  }

  get shown(): number {
    return this.last
  }

  dispose(): void {
    this.mesh.removeFromParent()
    this.mesh.geometry.dispose()
    this.mesh.material.dispose()
  }
}
