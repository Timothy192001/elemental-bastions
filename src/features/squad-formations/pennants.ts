// The pennants squad leaders carry on their backs: each faction's own cut and colours, with the formation's sign on it.
// One `InstancedMesh`, one draw call, one program, in the scene from the battle's start with nothing in it.
import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { FACTION_COLORS, FACTION_IDS, type FactionId } from '../../bases/core/index.ts'
import { TACTICS, type Tactic } from './formations.ts'

export const PENNANT = {
  most: 40,
  /** m: the pole's top, the cloth, and how far behind the back it stands */
  pole: 3.05,
  cloth: [1.25, 0.66],
  back: 0.24,
} as const

const VERT_HEAD = /* glsl */ `#include <common>
attribute float aPart; // 0 pole, 1 cloth
attribute vec2 aLook; // faction, sign
uniform float uTime;
varying vec2 vCloth;
varying vec2 vLook;
varying float vPart;`
const VERT = /* glsl */ `#include <begin_vertex>
vCloth = uv;
vLook = aLook;
vPart = aPart;
{
  float k = aPart * uv.x;
  float a = uTime * 6.5 - uv.x * 5.0 + uv.y * 0.8 + instanceMatrix[3].x * 0.9 + instanceMatrix[3].z * 0.6;
  transformed.x += sin(a) * 0.12 * k;
  transformed.y -= k * k * 0.12;
}`
const FRAG_HEAD = /* glsl */ `#include <common>
uniform vec3 uMain[4];
uniform vec3 uDark[4];
varying vec2 vCloth;
varying vec2 vLook;
varying float vPart;`
// Stone's cloth ends in merlons, Flame's in a deep fork, Gale's in one long point, Tide's in a wave (`FACTION_IDS`' order).
const FRAG = /* glsl */ `#include <color_fragment>
{
  int who = int(vLook.x + 0.5);
  vec3 c = uDark[who];
  if (vPart > 0.5) {
    vec2 p = vec2(vCloth.x, vCloth.y - 0.5);
    float h = abs(p.y);
    float room = who == 0 ? (h > 0.3 || h < 0.1 ? 1.0 : 0.85) - p.x
      : who == 1 ? 0.6 + h * 0.8 - p.x
      : who == 2 ? (1.0 - p.x) * 0.62 - h
      : 0.91 + 0.08 * sin(p.y * 13.0) - p.x;
    if (room < 0.0) discard;
    if (h < 0.42 && room > 0.06 && p.x > 0.05) c = uMain[who];
    // the sign: three shields, a chevron, or three men apart
    vec2 s = vec2(p.x - 0.3, p.y);
    float on = 0.0;
    if (vLook.y > 2.5) on = min(length(s - vec2(-0.07, 0.2)), min(length(s - vec2(0.07, 0.0)), length(s - vec2(-0.07, -0.2)))) < 0.065 ? 1.0 : 0.0;
    else if (vLook.y > 1.5) on = abs(s.x + abs(s.y) * 0.6 - 0.09) < 0.055 && abs(s.y) < 0.28 ? 1.0 : 0.0;
    else if (vLook.y > 0.5) on = abs(s.x) < 0.075 && abs(s.y) < 0.28 && abs(abs(s.y) - 0.095) > 0.02 ? 1.0 : 0.0;
    c = mix(c, who == 2 ? uDark[who] : vec3(1.0, 0.9, 0.68), on);
  }
  diffuseColor.rgb = c;
}`

function shape(): THREE.BufferGeometry {
  const [w, h] = PENNANT.cloth
  const part = (g: THREE.BufferGeometry, v: number): THREE.BufferGeometry =>
    g.setAttribute('aPart', new THREE.BufferAttribute(new Float32Array(g.getAttribute('position').count).fill(v), 1))
  // (the cloth streams back from the pole; seen from both sides)
  const parts = [
    part(new THREE.CylinderGeometry(0.022, 0.032, PENNANT.pole - 0.7, 5).translate(0, (PENNANT.pole + 0.7) / 2, 0), 0),
    part(new THREE.ConeGeometry(0.055, 0.2, 5).translate(0, PENNANT.pole + 0.1, 0), 0),
    part(new THREE.PlaneGeometry(w, h, 6, 2).translate(w / 2, 0, 0).rotateY(Math.PI / 2).translate(0, PENNANT.pole - h / 2 - 0.05, 0), 1),
  ]
  const all = mergeGeometries(parts)
  for (const p of parts) p.dispose()
  return all
}

export class Pennants {
  readonly mesh: THREE.InstancedMesh<THREE.BufferGeometry, THREE.MeshLambertMaterial>
  private readonly look: THREE.InstancedBufferAttribute
  private readonly time = { value: 0 }
  private readonly m = new THREE.Matrix4()
  private readonly p = new THREE.Vector3()
  private readonly q = new THREE.Quaternion()
  private readonly s = new THREE.Vector3(1, 1, 1)
  private readonly up = new THREE.Vector3(0, 1, 0)
  private n = 0

  constructor() {
    const material = new THREE.MeshLambertMaterial({ side: THREE.DoubleSide })
    material.name = 'squad-pennants'
    const uMain = { value: FACTION_IDS.map((f) => new THREE.Color(FACTION_COLORS[f].main)) }
    const uDark = { value: FACTION_IDS.map((f) => new THREE.Color(FACTION_COLORS[f].dark)) }
    material.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, { uTime: this.time, uMain, uDark })
      sh.vertexShader = sh.vertexShader.replace('#include <common>', VERT_HEAD).replace('#include <begin_vertex>', VERT)
      sh.fragmentShader = sh.fragmentShader.replace('#include <common>', FRAG_HEAD).replace('#include <color_fragment>', FRAG)
    }
    material.customProgramCacheKey = () => 'eb-squad-pennants'
    const geometry = shape()
    this.look = new THREE.InstancedBufferAttribute(new Float32Array(PENNANT.most * 2), 2).setUsage(THREE.DynamicDrawUsage)
    geometry.setAttribute('aLook', this.look)
    this.mesh = new THREE.InstancedMesh(geometry, material, PENNANT.most)
    this.mesh.name = 'squad-pennants'
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
    this.mesh.count = 0
    this.mesh.frustumCulled = false
  }

  begin(): void {
    this.n = 0
  }

  /** On the back of somebody who stands at (x, y, z) and looks along `yaw`. */
  add(x: number, y: number, z: number, yaw: number, faction: FactionId, tactic: Tactic | null): void {
    if (this.n >= PENNANT.most) return
    const sin = Math.sin(yaw)
    const cos = Math.cos(yaw)
    // (a rotation by `yaw` turns +z to where they look; the cloth lies along -z, behind them)
    this.m.compose(this.p.set(x - sin * PENNANT.back, y, z - cos * PENNANT.back), this.q.setFromAxisAngle(this.up, yaw), this.s)
    this.mesh.setMatrixAt(this.n, this.m)
    this.look.setXY(this.n++, FACTION_IDS.indexOf(faction), tactic ? TACTICS.indexOf(tactic) + 1 : 0)
  }

  /** `time`: seconds for the wind; stands still with Reduce motion. */
  end(time: number): void {
    this.time.value = time
    this.mesh.count = this.n
    if (!this.n) return
    this.mesh.instanceMatrix.needsUpdate = true
    this.look.needsUpdate = true
  }

  dispose(): void {
    this.mesh.removeFromParent()
    this.mesh.geometry.dispose()
    this.mesh.material.dispose()
    this.mesh.dispose()
  }
}
