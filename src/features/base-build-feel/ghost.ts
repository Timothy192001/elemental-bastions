// The ghost of what would be built: an outline drawn as crisp lines, thin glowing walls, and nothing of its inside. It slides
// onto the chosen plot and clicks into place, turns red where it cannot stand, and is the mould the real building fills as
// it comes up. One shader for its two passes; in a frame only numbers are set.
import * as THREE from 'three'
import type { CityWorld } from '../../bases/integration/city-details/city.ts'
import type { Building } from '../../bases/integration/city-details/construction.ts'
import { shapeOf, type GhostShape } from './shape.ts'
import { NO_HUE, SNAP, arrival, settle } from './rules.ts'

const VERTEX = /* glsl */ `
attribute vec3 aEdge;
varying vec3 vEdge;
varying vec3 vFace;
varying vec3 vEye;
varying float vHigh;
void main() {
  vEdge = aEdge;
  vFace = normal;
  vec4 at = modelMatrix * vec4(position, 1.0);
  vHigh = at.y;
  vEye = cameraPosition - at.xyz;
  gl_Position = projectionMatrix * viewMatrix * at;
}`

const FRAGMENT = /* glsl */ `
uniform vec3 uColor;
uniform vec3 uNo;
uniform float uCover;  // 0: not there
uniform float uFlash;  // the click, 1 to 0
uniform float uBad;    // 1: it cannot stand here
uniform float uFill;   // how high the real building has come (m): under that the ghost is gone
uniform float uTop;
uniform float uTime;
uniform float uStill;
varying vec3 vEdge;
varying vec3 vFace;
varying vec3 vEye;
varying float vHigh;
void main() {
  if (vHigh < uFill) discard;
  vec3 wide = fwidth(vEdge);
  vec3 e = smoothstep(wide * 0.7, wide * 1.8, vEdge);
  float line = 1.0 - min(e.x, min(e.y, e.z));
  // (a face only a few pixels wide would be nothing but its own outline)
  line *= 1.0 - smoothstep(0.2, 0.5, max(wide.x, max(wide.y, wide.z)));
  float rim = 1.0 - abs(dot(normalize(vFace), normalize(vEye)));
  // a slow band of light climbs it
  float band = (vHigh - (fract(uTime * 0.3) * (uTop + 3.0) - 1.5)) * 2.2;
  float scan = exp(-band * band) * (1.0 - uStill);
  // brightest where it stands, and where the real one is coming up in it
  float seam = exp(-max(0.0, vHigh - max(uFill, 0.0)) * 1.6);
  float a = 0.15 + rim * rim * 0.24 + seam * 0.22 + scan * 0.16 + uFlash * 0.4;
  // (a wall right before the eye would only tint the whole picture: there its lines say enough)
  a *= 0.35 + 0.65 * smoothstep(2.0, 7.0, length(vEye));
  a = min(0.98, a + line * (0.58 + 0.2 * scan)) * uCover;
  vec3 c = mix(uColor, uNo, uBad);
  c = mix(c, vec3(1.0), clamp(line * 0.18 + scan * 0.14 + uFlash * 0.6, 0.0, 1.0));
  // (as it is, whatever the hour: a sign, not a thing in the light)
  gl_FragColor = vec4(c, 1.0);
  #include <colorspace_fragment>
  gl_FragColor = vec4(gl_FragColor.rgb * a, a * 0.82);
}`

const keyOf = (b: Building): string => `${b.kind}:${b.level}`

/** How it comes: slid onto another plot, grown on the same one, or only faded in. */
export type Entrance = 'snap' | 'swap' | 'fade'

export class Ghost {
  readonly group = new THREE.Group()
  /** 1 as it clicks into place */
  clicked = false
  private readonly u = {
    uColor: { value: new THREE.Color() }, uNo: { value: new THREE.Color(NO_HUE) }, uCover: { value: 0 }, uFlash: { value: 0 }, uBad: { value: 0 },
    uFill: { value: -100 }, uTop: { value: 1 }, uTime: { value: 0 }, uStill: { value: 0 },
  }
  private readonly under: THREE.ShaderMaterial
  private readonly over: THREE.ShaderMaterial
  private readonly meshes: THREE.Mesh[]
  private readonly none = new THREE.BufferGeometry()
  private readonly kept = new Map<string, GhostShape>()
  private readonly world: CityWorld
  private shape: GhostShape | null = null
  private key = ''
  private plot = -1
  /** the plot's middle, and where it comes from (m) */
  private x = 0
  private z = 0
  private fromX = 0
  private fromY = 0
  private fromZ = 0
  private how: Entrance = 'fade'
  private age = 9
  private shown = false
  private refused = 9
  private sideX = 1
  private sideZ = 0
  private bad = 0
  private flash = 0

  constructor(world: CityWorld, color: THREE.ColorRepresentation, time: THREE.IUniform<number>) {
    this.world = world
    this.u.uColor.value.set(color)
    this.u.uTime = time as { value: number }
    const look = { name: 'build-ghost', uniforms: this.u, vertexShader: VERTEX, fragmentShader: FRAGMENT, transparent: true, polygonOffset: true, polygonOffsetFactor: 1.5, polygonOffsetUnits: 6 } as const
    // First only how far away it is, then its look where it is nearest: so nothing shows through from its far side. A
    // little further off than it is, or it would flicker over the building that it only adds a storey to.
    this.under = new THREE.ShaderMaterial({ ...look, colorWrite: false })
    this.over = new THREE.ShaderMaterial({
      ...look, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    })
    this.none.setAttribute('position', new THREE.Float32BufferAttribute(9, 3))
    this.none.setAttribute('normal', new THREE.Float32BufferAttribute(9, 3))
    this.none.setAttribute('aEdge', new THREE.Float32BufferAttribute(9, 3))
    this.meshes = [this.under, this.over].map((m, i) => {
      const mesh = new THREE.Mesh(this.none, m)
      mesh.name = 'build-ghost'
      mesh.renderOrder = 19 + i
      mesh.frustumCulled = false
      mesh.raycast = () => undefined
      this.group.add(mesh)
      return mesh
    })
    this.group.name = 'build-ghost'
    this.group.visible = false
  }

  /** Is it of this, on this plot. */
  is(plot: number, b: Building): boolean {
    return this.shown && plot === this.plot && this.key === keyOf(b)
  }

  /** Is it out (or on its way in). */
  get out(): boolean {
    return this.shown
  }

  /** How red it is, 0 to 1. */
  get red(): number {
    return this.group.visible ? this.bad : 0
  }

  info() {
    const { x, y, z } = this.group.position
    return { of: this.shown ? `${this.plot}:${this.key}` : null, x, y, z, cover: this.u.uCover.value, fill: this.u.uFill.value, red: this.red, kept: this.kept.size }
  }

  get solids(): GhostShape['solids'] {
    return this.shape?.solids ?? []
  }

  private take(at: { x: number; z: number }, b: Building): GhostShape {
    // (a building faces the middle of the yard: those behind it are other shapes than those before it)
    const key = `${keyOf(b)}:${at.z > 0}`
    let s = this.kept.get(key)
    if (s) this.kept.delete(key)
    else {
      s = shapeOf(this.world, at, b)
      for (const [old, { geometry }] of this.kept) {
        if (this.kept.size < SNAP.keep) break
        this.kept.delete(old)
        geometry.dispose()
      }
    }
    this.kept.set(key, s)
    return s
  }

  /** `from`: the plot that was chosen before. */
  show(plot: number, at: { x: number; z: number }, b: Building, how: Entrance, from?: { x: number; z: number }): void {
    if (this.is(plot, b)) return
    this.shape = this.take(at, b)
    for (const m of this.meshes) m.geometry = this.shape.geometry
    this.u.uTop.value = this.shape.top
    this.u.uFill.value = -100
    this.plot = plot
    this.key = keyOf(b)
    this.x = at.x
    this.z = at.z
    this.how = how
    this.age = 0
    this.refused = 9
    this.bad = this.flash = 0
    this.u.uCover.value = 0
    this.fromX = this.fromZ = 0
    this.fromY = how === 'snap' ? SNAP.above : 0
    if (how === 'snap' && from) {
      const dx = from.x - at.x
      const dz = from.z - at.z
      const l = Math.sqrt(dx * dx + dz * dz) || 1
      this.fromX = (dx / l) * SNAP.from
      this.fromZ = (dz / l) * SNAP.from
    }
    this.shown = this.group.visible = true
    this.stand()
  }

  hide(): void {
    this.shown = false
  }

  /** The real one comes up in it: `top` is how high it is by now. */
  fill(top: number): void {
    this.u.uFill.value = top
  }

  light(): void {
    this.flash = 1
  }

  /** It cannot stand here: it shakes its head. `side`: the camera's right hand; 0, 0 for one that only turns red. */
  refuse(sideX: number, sideZ: number): void {
    this.refused = 0
    this.sideX = sideX
    this.sideZ = sideZ
  }

  /** With Reduce Motion no light climbs it. */
  still(calm: boolean): void {
    this.u.uStill.value = calm ? 1 : 0
  }

  /** `blocked`: somebody stands in the way. Sets numbers, makes nothing. */
  update(dt: number, blocked: boolean): void {
    this.clicked = false
    if (!this.group.visible) return
    const { u } = this
    const was = this.age
    this.age += dt
    this.refused += dt
    const cover = u.uCover.value + (this.shown ? dt : -dt) / SNAP.fade
    u.uCover.value = cover < 0 ? 0 : cover > 1 ? 1 : cover
    if (!this.shown && cover <= 0) {
      this.group.visible = false
      return
    }
    const click = this.how === 'fade' ? 0 : SNAP.time * arrival(SNAP.past)
    if (this.how !== 'fade' && was < click && this.age >= click) {
      this.clicked = true
      this.flash = 1
    }
    this.flash = Math.max(0, this.flash - dt / SNAP.flash)
    const want = blocked || this.refused < SNAP.no ? 1 : 0
    this.bad += (want - this.bad) * Math.min(1, dt * 14)
    u.uFlash.value = this.flash * this.flash
    u.uBad.value = this.bad
    this.stand()
  }

  private stand(): void {
    const { group, x, z } = this
    const p = this.age >= SNAP.time ? 1 : settle(this.age / SNAP.time, SNAP.past)
    const slide = this.how === 'snap' ? 1 - p : 0
    let shake = 0
    if (this.refused < SNAP.no) {
      const t = this.refused / SNAP.no
      shake = Math.sin(t * Math.PI * 2 * SNAP.swings) * (1 - t) * SNAP.shake
    }
    group.position.set(x + this.fromX * slide + this.sideX * shake, Math.max(0, this.fromY * slide), z + this.fromZ * slide + this.sideZ * shake)
    group.scale.set(1, this.how === 'swap' ? SNAP.swap + (1 - SNAP.swap) * p : 1, 1)
  }

  dispose(): void {
    this.group.removeFromParent()
    for (const { geometry } of this.kept.values()) geometry.dispose()
    this.kept.clear()
    this.none.dispose()
    this.under.dispose()
    this.over.dispose()
  }
}
