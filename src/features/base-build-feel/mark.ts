// The chosen plot on the ground: four corners that close in on it, a faint raster between them, and a ring that runs out
// when something clicks into place or stands. One sheet and one shader; in a frame only numbers are set.
import * as THREE from 'three'
import { MARK, NO_HUE, SNAP, settle } from './rules.ts'

const n = (v: number): string => v.toFixed(3)

const VERTEX = /* glsl */ `
varying vec2 vAt;
void main() {
  vAt = position.xz;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`

const FRAGMENT = /* glsl */ `
uniform vec3 uColor;
uniform vec3 uNo;
uniform float uCover;
uniform float uGrow;  // the corners' distance: 1 where they belong
uniform float uFlash;
uniform float uBad;
uniform vec2 uRing;   // how far it has run (0 to 1), how strong it is
varying vec2 vAt;
void main() {
  vec2 px = fwidth(vAt);
  float w = max(px.x, px.y);
  vec2 room = vec2(${n(MARK.wide)}, ${n(MARK.deep)}) * uGrow;
  vec2 off = abs(vAt) - room;
  float d = length(max(off, 0.0)) + min(max(off.x, off.y), 0.0);
  // (never thinner than about a pixel)
  float half_ = max(${n(MARK.line)}, w * 0.6);
  float line = 1.0 - smoothstep(half_, half_ + w, abs(d));
  vec2 arm = smoothstep(vec2(w), vec2(-w), -off - ${n(MARK.arm)});
  line *= arm.x * arm.y;
  float inside = 1.0 - smoothstep(-0.5, 0.0, d);
  vec2 cell = abs(fract(vAt + 0.5) - 0.5);
  float raster = (1.0 - smoothstep(0.012, 0.012 + w * 1.5, min(cell.x, cell.y))) * (1.0 - smoothstep(0.05, 0.2, w));
  float r = length(vAt);
  float far = mix(1.2, ${n(MARK.ring)}, uRing.x);
  float ring = (1.0 - smoothstep(0.0, mix(0.55, 0.16, uRing.x) + w, abs(r - far))) * uRing.y * (1.0 - uRing.x) * (1.0 - uRing.x);
  float a = line * 0.95 + inside * (0.07 + raster * 0.12 + uFlash * 0.22) + ring * 0.8;
  a = min(a, 1.0) * uCover;
  if (a < 0.004) discard;
  vec3 c = mix(uColor, uNo, uBad);
  gl_FragColor = vec4(mix(c, vec3(1.0), clamp(uFlash * 0.7 + line * 0.25, 0.0, 1.0)), 1.0);
  #include <colorspace_fragment>
  gl_FragColor = vec4(gl_FragColor.rgb * a, a * 0.8);
}`

export class PlotMark {
  readonly mesh: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>
  private readonly u = {
    uColor: { value: new THREE.Color() }, uNo: { value: new THREE.Color(NO_HUE) }, uCover: { value: 0 }, uGrow: { value: 1 }, uFlash: { value: 0 },
    uBad: { value: 0 }, uRing: { value: new THREE.Vector2(1, 0) },
  }
  private shown = false
  private age = 9
  private ran = 9
  private flash = 0

  constructor(color: THREE.ColorRepresentation) {
    this.u.uColor.value.set(color)
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(MARK.sheet, MARK.sheet).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({
      name: 'build-mark', uniforms: this.u, vertexShader: VERTEX, fragmentShader: FRAGMENT,
      transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
      polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4,
    }))
    this.mesh.name = 'build-mark'
    this.mesh.renderOrder = 3
    this.mesh.raycast = () => undefined
    this.mesh.visible = false
  }

  /** `moving`: the corners close in; else they are there. */
  to(x: number, z: number, moving: boolean): void {
    this.mesh.position.set(x, MARK.up, z)
    this.shown = this.mesh.visible = true
    this.age = moving ? 0 : 9
    this.u.uCover.value = 0
  }

  hide(): void {
    this.shown = false
  }

  /** A ring runs out over the ground; `strength` 0 to 1. */
  ring(strength: number): void {
    this.ran = 0
    this.u.uRing.value.y = strength
    this.flash = strength
  }

  /** `bad`: 0 to 1, as red as the ghost is. */
  update(dt: number, bad: number): void {
    if (!this.mesh.visible) return
    const { u } = this
    this.age += dt
    this.ran += dt
    const cover = u.uCover.value + (this.shown ? dt : -dt) / SNAP.fade
    u.uCover.value = cover < 0 ? 0 : cover > 1 ? 1 : cover
    if (!this.shown && cover <= 0) {
      this.mesh.visible = false
      return
    }
    this.flash = Math.max(0, this.flash - dt / SNAP.flash)
    u.uFlash.value = this.flash * this.flash
    u.uGrow.value = this.age >= SNAP.time ? 1 : MARK.far + (1 - MARK.far) * settle(this.age / SNAP.time, SNAP.past)
    const run = this.ran >= SNAP.ring ? 1 : this.ran / SNAP.ring
    u.uRing.value.x = 1 - (1 - run) * (1 - run)
    u.uBad.value = bad
  }

  dispose(): void {
    this.mesh.removeFromParent()
    this.mesh.geometry.dispose()
    this.mesh.material.dispose()
  }
}
