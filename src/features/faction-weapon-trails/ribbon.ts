// Draws one hero's strips: one mesh, one program for all four factions, one draw call while something shows and none
// otherwise. No light, texture or canvas of its own: the noise is the one the game's fire and wind already share.
import * as THREE from 'three'
import { FLOW_GLSL, OVER_AND_GLOW, noiseUniform } from '../../game/element-glsl.ts'
import type { Style } from './rules.ts'
import { makeStrips, maxRows, type Strips, type Trails } from './trails.ts'

const VERTEX = /* glsl */ `
attribute vec4 aWay;
attribute vec4 aLook;
uniform float uTime;
uniform float uWind;
varying vec4 vLook;
void main() {
  vLook = aLook;
  vec4 v = viewMatrix * vec4(position, 1.0);
  if (aWay.w > 0.0) {
    // broadside to the eye, whichever way the limb went
    vec3 side = cross((viewMatrix * vec4(aWay.xyz, 0.0)).xyz, v.xyz);
    side /= max(length(side), 1e-5);
    float coil = uWind * aLook.x * sin(aLook.x * 9.0 - uTime * 15.0 + aLook.w * 40.0);
    v.xyz += side * aWay.w * (aLook.y + coil);
  }
  gl_Position = projectionMatrix * v;
}`

const FRAGMENT = /* glsl */ `
uniform float uTime;
uniform float uLit;
uniform float uStyle;
varying vec4 vLook; // age 0-1, across -1..1, alpha, chance
${FLOW_GLSL}
void main() {
  float u = vLook.x, v = vLook.y, sd = vLook.w;
  float off = abs(v);
  // a clean edge, one pixel soft at any distance
  float edge = 1.0 - smoothstep(1.0 - min(0.5, fwidth(v) * 1.5), 1.0, off);
  float a;
  float cover;
  vec3 c;
  if (uStyle < 0.5) {
    // Flame: a white-hot thread in a torn ribbon that burns away from its edges, embers in what is left
    float n = ebNoise(vec2(u * 0.5 - uTime * 1.1 + sd, v * 0.15 + sd * 3.0)).r;
    float body = smoothstep(0.0, 0.16, n + 0.42 - off * 0.55 - u * 0.85);
    float ember = smoothstep(0.80, 0.90, ebNoise(vec2(u * 1.6 - uTime * 0.5 + sd, v * 0.35 + sd)).a) * smoothstep(0.2, 0.5, u);
    float heat = 1.02 - u * 0.8 - off * 0.5 + (n - 0.5) * 0.5 + (1.0 - smoothstep(0.0, 0.25, off)) * (1.0 - u) * 0.3;
    c = ebFire(clamp(max(heat, ember * 0.85), 0.0, 1.0));
    a = max(body, ember);
    cover = 0.6;
  } else if (uStyle < 1.5) {
    // Tide: a clear sheet with bright rims and running light, and ice that glints in it
    float n = ebNoise(vec2(u * 0.45 - uTime * 0.7 + sd, v * 0.13 + sd * 2.0)).g;
    float vein = smoothstep(0.55, 0.92, ebNoise(vec2(u * 0.6 - uTime * 0.45 + sd, v * 0.18 - uTime * 0.12)).b);
    float rim = smoothstep(0.55, 0.88, off + (n - 0.5) * 0.25);
    float ice = smoothstep(0.84, 0.94, ebNoise(vec2(u * 1.3 + sd, v * 0.4 + sd * 5.0)).a) * (0.5 + 0.5 * sin(uTime * 30.0 + u * 50.0));
    float bright = clamp(rim * 0.8 + vein * 0.6 + ice, 0.0, 1.0);
    c = mix(vec3(0.01, 0.17, 0.4), vec3(0.85, 1.12, 1.2), bright) * uLit;
    a = (0.55 + 0.45 * bright) * smoothstep(0.0, 0.14, n + 0.55 - u * 0.95);
    cover = 0.88;
  } else if (uStyle < 2.5) {
    // Stone: a pale shock down the middle, dust round it that breaks up, chips with hard edges
    float n = ebNoise(vec2(u * 0.6 - uTime * 0.25 + sd, v * 0.2 + sd * 4.0)).r;
    float shock = (1.0 - smoothstep(0.08, 0.26, off)) * (1.0 - u);
    float dust = smoothstep(0.0, 0.3, n + 0.3 - off * 0.55 - u * 0.65);
    vec2 cell = vec2(u * 15.0 - uTime * 3.0, v * 2.5 + 20.0);
    vec2 in_ = abs(fract(cell) - 0.5);
    float chip = step(0.72, fract(sin(dot(floor(cell), vec2(12.99, 78.23)) + floor(sd * 50.0)) * 4375.5)) * (1.0 - step(0.42, in_.x + in_.y * 0.8));
    c = mix(vec3(0.1, 0.07, 0.045), vec3(0.42, 0.3, 0.19), n);
    c = mix(c, vec3(0.05, 0.045, 0.04), chip * 0.85);
    c = mix(c, vec3(1.05, 0.93, 0.72), shock) * uLit;
    a = max(max(dust * 0.9, chip * (1.0 - u * 0.5)), shock);
    cover = 0.92;
  } else {
    // Gale: two threads wound round each other, a breath of streaked air between them
    float turn = u * 12.0 - uTime * 17.0 + sd * 30.0;
    float one = 1.0 - smoothstep(0.08, 0.28, abs(v - sin(turn) * 0.66));
    float two = 1.0 - smoothstep(0.08, 0.28, abs(v + sin(turn) * 0.66));
    // (whichever goes behind is fainter)
    float thread = max(one * (0.7 + 0.3 * cos(turn)), two * (0.7 - 0.3 * cos(turn)));
    vec2 air = ebStreak(vec2(u * 0.5 - uTime * 0.9, 0.0), vec2(v * 0.12, sd));
    c = ebWind(clamp(thread + air.y * 0.5, 0.0, 1.0)) * uLit;
    a = clamp(thread * 0.85 + air.x * 0.36 * (1.0 - off), 0.0, 1.0);
    cover = 0.62;
  }
  a *= edge * vLook.z;
  if (a < 0.004) discard;
  gl_FragColor = vec4(c, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  gl_FragColor = vec4(gl_FragColor.rgb * a, a * cover);
}`

/** How bright the scene is, 0.28-1: dust, water and wind are no brighter than the day (flame is). */
function daylight(scene: THREE.Object3D): number {
  let sun = 0
  let sky = 0
  scene.traverseVisible((o) => {
    if ((o as THREE.DirectionalLight).isDirectionalLight) sun = Math.max(sun, (o as THREE.DirectionalLight).intensity)
    else if ((o as THREE.HemisphereLight).isHemisphereLight) sky = Math.max(sky, (o as THREE.HemisphereLight).intensity)
  })
  // (nothing lit by these: a scene lit by pictures alone)
  return sun + sky > 0 ? Math.min(1, Math.max(0.28, sun * 0.26 + sky * 0.3)) : 1
}

export class RibbonMesh {
  readonly mesh: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>
  readonly scene: THREE.Object3D
  private strips: Strips
  private attributes: THREE.BufferAttribute[] = []
  private smooth: number
  /** what goes to the card of each attribute: made once (three.js's own way makes one a frame each) */
  private readonly ranges = [0, 1, 2].map(() => ({ start: 0, count: 0 }))
  /** drawn once already: its program is made in a quiet frame, not with the first blow */
  private seen = false

  constructor(scene: THREE.Object3D, smooth: number) {
    this.scene = scene
    this.smooth = smooth
    this.strips = makeStrips(smooth)
    const material = new THREE.ShaderMaterial({
      name: 'faction-trails', vertexShader: VERTEX, fragmentShader: FRAGMENT, side: THREE.DoubleSide, ...OVER_AND_GLOW,
      uniforms: { uTime: { value: 0 }, uLit: { value: 1 }, uStyle: { value: 0 }, uWind: { value: 0 }, uNoise: noiseUniform() },
    })
    this.mesh = new THREE.Mesh(this.shape(), material)
    this.mesh.name = 'faction-trails'
    this.mesh.frustumCulled = false
    this.mesh.matrixAutoUpdate = false
    this.mesh.renderOrder = 7
    this.mesh.onAfterRender = () => {
      this.seen = true
    }
    scene.add(this.mesh)
  }

  private shape(): THREE.BufferGeometry {
    const { place, way, look } = this.strips
    const g = new THREE.BufferGeometry()
    this.attributes = [new THREE.BufferAttribute(place, 3), new THREE.BufferAttribute(way, 4), new THREE.BufferAttribute(look, 4)]
    ;['position', 'aWay', 'aLook'].forEach((n, i) => g.setAttribute(n, this.attributes[i].setUsage(THREE.DynamicDrawUsage)))
    const rows = maxRows(this.smooth)
    const index = new Uint16Array((rows - 1) * 6)
    for (let i = 0; i < rows - 1; i++) index.set([0, 1, 2, 1, 3, 2].map((k) => i * 2 + k), i * 6)
    g.setIndex(new THREE.BufferAttribute(index, 1))
    g.setDrawRange(0, 3)
    return g
  }

  /** Finer or coarser curves (the quality has changed). */
  resolve(smooth: number): void {
    if (smooth === this.smooth) return
    this.smooth = smooth
    this.strips = makeStrips(smooth)
    this.mesh.geometry.dispose()
    this.mesh.geometry = this.shape()
  }

  /** After the body has been posed. */
  draw(trails: Trails, style: Style, dt: number, alpha: number): void {
    const { mesh } = this
    const { uniforms } = mesh.material
    const rows = trails.write(this.strips, style, this.smooth, alpha)
    if (!rows) return this.hide()
    if (mesh.geometry.drawRange.count <= 3) uniforms.uLit.value = daylight(this.scene)
    mesh.visible = true
    mesh.geometry.setDrawRange(0, (rows - 1) * 6)
    // (starts over long before a phone's numbers grow coarse)
    uniforms.uTime.value = (uniforms.uTime.value + dt) % 200
    uniforms.uStyle.value = style.look
    uniforms.uWind.value = style.wind
    for (let i = 0; i < this.attributes.length; i++) {
      const a = this.attributes[i]
      const range = this.ranges[i]
      range.start = 0
      range.count = rows * 2 * a.itemSize
      a.updateRanges[0] = range
      a.updateRanges.length = 1
      a.needsUpdate = true
    }
  }

  hide(): void {
    this.mesh.geometry.setDrawRange(0, 3)
    if (this.seen) this.mesh.visible = false
  }

  dispose(): void {
    this.mesh.removeFromParent()
    this.mesh.geometry.dispose()
    this.mesh.material.dispose()
  }
}
