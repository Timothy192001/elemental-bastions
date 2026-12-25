// The marks as they are drawn: one instanced mesh for all four factions, one material, one painted picture. A new mark
// writes its own place in the buffers; growing, cooling and fading are worked out on the graphics card from one clock, so
// a frame in which nothing lands uploads nothing. With no mark on the ground nothing is drawn.
import * as THREE from 'three'
import { FACTION_IDS, makeRng, type FactionId } from '../../bases/core/index.ts'
import { fitDecal } from '../../game/decals.ts'
import { CELL, MARK, MarkRing, radiusOf, type Tier } from './rules.ts'

/** The floor a mark is laid on. */
export interface Floor {
  heightAt(x: number, z: number): number
  /** metres to the nearest wall */
  clearAt(x: number, z: number): number
}

/** Over the ground (m), and how far to either side the slope is read. */
const LIFT = 0.045
const SLOPE = 0.7
/** "Not told to go early", as the card is told. */
const NEVER = 1e6

/** dark, pale, glow; how rough it is; seconds until it lies there whole, how small it begins, turns it makes, bump */
const LOOK: Readonly<Record<FactionId, { dark: number; pale: number; glow: number; rough: number; grow: number; from: number; turn: number; bump: number }>> = {
  flame: { dark: 0x0b0807, pale: 0x57504a, glow: 0xff5a14, rough: 1, grow: 0.22, from: 0.5, turn: 0, bump: 0.5 },
  tide: { dark: 0x4f9fc4, pale: 0xeaf8ff, glow: 0x9fe4ff, rough: 0.16, grow: 0.3, from: 0.3, turn: 0, bump: 1 },
  stone: { dark: 0x17100b, pale: 0x9a8468, glow: 0x000000, rough: 1, grow: 0.1, from: 0.7, turn: 0, bump: 1.5 },
  gale: { dark: 0x54432c, pale: 0xf4ead0, glow: 0x000000, rough: 1, grow: 0.7, from: 0.35, turn: 1.5, bump: 0.35 },
}
const ORDER = [...FACTION_IDS].sort((a, b) => CELL[a] - CELL[b])

const VERT_HEAD = /* glsl */ `
attribute vec4 aMark; // cell, born, life, told to go
uniform float uNow;
uniform float uCalm;
uniform vec3 uDark[4];
uniform vec3 uPale[4];
uniform vec3 uGlow[4];
uniform vec4 uWay[4]; // seconds to grow, size it begins at, turn, bump
uniform float uRough[4];
varying vec2 vAt;
varying vec4 vHow; // fade, glow, roughness, bump
varying vec3 vDark;
varying vec3 vPale;
varying vec3 vGlow;
varying vec3 vAlong;
varying vec3 vAcross;
`
const VERT = /* glsl */ `
#include <begin_vertex>
int cell = int(aMark.x + 0.5);
float age = uNow - aMark.y;
float share = age / max(aMark.z, 0.001);
float seen = (age >= 0.0 && share < 1.0 ? 1.0 - smoothstep(${MARK.hold.toFixed(3)}, 1.0, share) : 0.0) * (1.0 - smoothstep(0.0, ${MARK.hurry.toFixed(3)}, uNow - aMark.w));
vec4 way = uWay[cell];
float grown = 1.0 - pow(1.0 - clamp(age / way.x, 0.0, 1.0), 3.0);
float turn = way.z * (1.0 - exp(-age * 1.6)) * uCalm;
float tc = cos(turn), ts = sin(turn);
// (what is over is drawn with no size at all)
transformed.xz = mat2(tc, -ts, ts, tc) * transformed.xz * mix(way.y, 1.0, grown) * step(0.002, seen);
vAt = (vec2(mod(float(cell), 2.0), float(cell / 2)) + uv) * 0.5;
// coals: bright at first, dull red, out well before the soot is gone; they breathe a little, each mark in its own time
float heat = exp(-age * 0.42) * (1.0 - smoothstep(0.45, 0.8, share));
heat *= 1.0 + 0.18 * uCalm * sin(uNow * 5.0 + aMark.y * 7.0) * sin(uNow * 3.1 + aMark.y);
vHow = vec4(seen, heat, uRough[cell], way.w);
vDark = uDark[cell];
vPale = uPale[cell];
vGlow = cell == 0 ? mix(vec3(0.5, 0.02, 0.0), uGlow[cell], clamp(heat * 1.4, 0.0, 1.0)) * 5.0 : uGlow[cell] * 0.35;
mat3 lie = mat3(modelViewMatrix) * mat3(instanceMatrix);
vAlong = normalize(lie * vec3(tc, 0.0, -ts));
vAcross = normalize(lie * vec3(-ts, 0.0, -tc));
`
const FRAG_HEAD = /* glsl */ `
uniform sampler2D uAtlas;
varying vec2 vAt;
varying vec4 vHow;
varying vec3 vDark;
varying vec3 vPale;
varying vec3 vGlow;
varying vec3 vAlong;
varying vec3 vAcross;
`

export function markMaterial(atlas: THREE.Texture, now: { value: number }, calm: { value: number }): THREE.MeshStandardMaterial {
  const color = (k: 'dark' | 'pale' | 'glow') => ({ value: ORDER.map((f) => new THREE.Color(LOOK[f][k])) })
  const uniforms = {
    uAtlas: { value: atlas }, uNow: now, uCalm: calm, uDark: color('dark'), uPale: color('pale'), uGlow: color('glow'),
    uRough: { value: ORDER.map((f) => LOOK[f].rough) },
    uWay: { value: ORDER.map((f) => new THREE.Vector4(LOOK[f].grow, LOOK[f].from, LOOK[f].turn, LOOK[f].bump)) },
  }
  const m = new THREE.MeshStandardMaterial({
    name: 'combat-ground-decals', transparent: true, depthWrite: false, roughness: 1, metalness: 0,
    polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -8,
  })
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, uniforms)
    s.vertexShader = VERT_HEAD + s.vertexShader.replace('#include <begin_vertex>', VERT)
    s.fragmentShader = FRAG_HEAD + s.fragmentShader
      .replace('#include <color_fragment>', /* glsl */ `
vec4 mark = texture2D(uAtlas, vAt);
diffuseColor = vec4(mix(vDark, vPale, mark.g), mark.r * vHow.x);
if (diffuseColor.a < 0.004) discard;`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = vHow.z;')
      .replace('#include <normal_fragment_maps>', /* glsl */ `
float right = texture2D(uAtlas, vAt + vec2(${(1 / 512).toFixed(6)}, 0.0)).a - mark.a;
float up = texture2D(uAtlas, vAt + vec2(0.0, ${(1 / 512).toFixed(6)})).a - mark.a;
normal = normalize(normal - (normalize(vAlong) * right + normalize(vAcross) * up) * vHow.w * 9.0 * vHow.x);`)
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += vGlow * mark.b * vHow.y;')
  }
  m.customProgramCacheKey = () => 'eb-combat-ground-decals'
  return m
}

export class DecalField {
  readonly mesh: THREE.InstancedMesh<THREE.PlaneGeometry, THREE.MeshStandardMaterial>
  readonly ring: MarkRing
  /** laid so far, by faction */
  readonly made: Record<FactionId, number> = { stone: 0, tide: 0, flame: 0, gale: 0 }
  private readonly marks: THREE.InstancedBufferAttribute
  private readonly atlas: THREE.DataTexture
  private readonly now = { value: 0 }
  private readonly calm = { value: 1 }
  private readonly rnd = makeRng(4117)
  private readonly m = new THREE.Matrix4()
  private readonly q = new THREE.Quaternion()
  private readonly spin = new THREE.Quaternion()
  private readonly n = new THREE.Vector3()
  private readonly p = new THREE.Vector3()
  private readonly s = new THREE.Vector3()
  /** drawn once already, so its program is there */
  private ready = false
  private gone = false

  constructor(parent: THREE.Object3D, picture: Uint8Array<ArrayBuffer>, edge: number, tier: Tier, calm = false) {
    const size = MARK.most.high
    this.ring = new MarkRing(size, MARK.most[tier])
    this.calm.value = calm ? 0 : 1
    const atlas = (this.atlas = new THREE.DataTexture(picture, edge, edge, THREE.RGBAFormat))
    atlas.magFilter = THREE.LinearFilter
    atlas.minFilter = THREE.LinearMipmapLinearFilter
    atlas.generateMipmaps = true
    atlas.anisotropy = 4
    atlas.needsUpdate = true
    const plane = new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2)
    this.marks = new THREE.InstancedBufferAttribute(new Float32Array(size * 4), 4)
    this.marks.setUsage(THREE.DynamicDrawUsage)
    plane.setAttribute('aMark', this.marks)
    const mesh = (this.mesh = new THREE.InstancedMesh(plane, markMaterial(atlas, this.now, this.calm), size))
    mesh.name = 'combat-ground-decals'
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
    mesh.count = 0
    mesh.frustumCulled = false
    mesh.castShadow = false
    mesh.receiveShadow = true
    mesh.renderOrder = 1
    // (shown with no marks in it until the first picture: that makes its program, and draws nothing)
    mesh.onAfterRender = () => void (this.ready = true)
    parent.add(mesh)
  }

  /** Lays a mark `r` m in radius at (x, z). False: there is one already, or the ground there has no room for it. */
  add(f: FactionId, x: number, z: number, r: number, floor: Floor): boolean {
    if (this.gone) return false
    const { ring, now, n, m } = this
    const heightAt = (a: number, b: number): number => floor.heightAt(a, b)
    const y = heightAt(x, z)
    r = radiusOf(r)
    if (ring.covered(CELL[f], x, y, z, r, now.value)) return false
    const k = fitDecal(x, z, r * 2, r * 2, heightAt, (a, b) => floor.clearAt(a, b))
    // (a scrap of a mark in a corner is worse than none)
    if (r * k < MARK.radius[0] * 0.6) return false
    r *= k
    const i = ring.take(CELL[f], x, y, z, r, now.value)
    n.set(heightAt(x - SLOPE, z) - heightAt(x + SLOPE, z), 2 * SLOPE, heightAt(x, z - SLOPE) - heightAt(x, z + SLOPE)).normalize()
    this.q.setFromUnitVectors(THREE.Object3D.DEFAULT_UP, n).multiply(this.spin.setFromAxisAngle(THREE.Object3D.DEFAULT_UP, this.rnd() * Math.PI * 2))
    m.compose(this.p.set(x, y + LIFT, z), this.q, this.s.set(r, 1, r))
    this.mesh.setMatrixAt(i, m)
    this.mesh.instanceMatrix.addUpdateRange(i * 16, 16)
    this.mesh.instanceMatrix.needsUpdate = true
    this.tell(i)
    if (ring.hurried >= 0) this.tell(ring.hurried)
    this.mesh.count = Math.max(this.mesh.count, i + 1)
    this.mesh.visible = true
    this.made[f]++
    return true
  }

  private tell(i: number): void {
    const { ring, marks } = this
    marks.setXYZW(i, ring.cell[i], ring.born[i], ring.life[i], Math.min(NEVER, ring.out[i]))
    marks.addUpdateRange(i * 4, 4)
    marks.needsUpdate = true
  }

  get live(): number {
    return this.gone ? 0 : this.ring.count(this.now.value)
  }

  /** One frame of the fight's time. */
  step(dt: number): void {
    if (this.gone) return
    this.now.value += dt
    if (this.mesh.count && !this.live) {
      // the ground is clean again: from the beginning, so the clock never grows long
      this.ring.clear()
      this.mesh.count = 0
      this.now.value = 0
    }
    this.mesh.visible = this.mesh.count > 0 || !this.ready
  }

  /** Has the program made before the first blow, for the target the match is drawn into. */
  warm(renderer: THREE.WebGLRenderer, camera: THREE.Camera, scene: THREE.Scene): void {
    const was = renderer.getRenderTarget()
    const target = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType })
    renderer.setRenderTarget(target)
    try {
      renderer.compile(this.mesh, camera, scene)
    } finally {
      renderer.setRenderTarget(was)
      target.dispose()
    }
  }

  dispose(): void {
    if (this.gone) return
    this.gone = true
    this.mesh.removeFromParent()
    this.mesh.geometry.dispose()
    this.mesh.material.dispose()
    this.mesh.dispose()
    this.atlas.dispose()
  }
}
