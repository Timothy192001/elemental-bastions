// Draws the petals and sparks: every piece a small card that faces the camera, all in one instanced draw, none while the air
// is clear. A piece's place comes from its age alone (petals.ts `pieceAt` is the same sum).
import * as THREE from 'three'
import type { FactionId } from '../../bases/core/index.ts'
import { WIND } from '../../game/wind.ts'
import { CLOTH } from '../arena-crowd-atmosphere/rules.ts'
import { FLY, PIECE, Petals } from './petals.ts'

const VERTEX = /* glsl */ `
attribute vec4 aFrom;
attribute vec4 aGo;
attribute vec4 aPiece; // half size, seed, spark, shade
uniform float uNow;
varying vec2 vAt;
varying vec4 vPiece; // seed, spark, shade, how much is left of it
void main() {
  float age = uNow - aFrom.w;
  float t = age / aGo.w;
  if (age < 0.0 || t >= 1.0) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
  float go = (1.0 - exp(-${FLY.drag.toFixed(3)} * age)) / ${FLY.drag.toFixed(3)};
  vec3 at = aFrom.xyz + aGo.xyz * go;
  at.xz += vec2(${WIND.dirX.toFixed(4)}, ${WIND.dirZ.toFixed(4)}) * ${FLY.wind.toFixed(3)} * age;
  float swing = (1.0 - aPiece.z) * ${FLY.swing.toFixed(3)} * min(1.0, age) * sin(age * (2.0 + 1.5 * aPiece.y) + aPiece.y * 40.0);
  at.x += swing;
  at.z -= swing * 0.6;
  at.y -= mix(${FLY.sink.toFixed(3)} * age, ${(FLY.fall / 2).toFixed(3)} * age * age, aPiece.z);
  vec4 v = viewMatrix * vec4(at, 1.0);
  // (never so small that it flickers between two pixels)
  float size = max(aPiece.x, -v.z * 0.0034);
  vec2 p = position.xy;
  if (aPiece.z < 0.5) {
    // a petal tumbles: it turns, and shows its edge
    p.x *= 0.25 + 0.75 * abs(cos(age * (3.0 + 3.0 * aPiece.w) + aPiece.y * 20.0));
    float a = aPiece.y * 6.283 + age * (1.6 * aPiece.w - 0.8);
    p = mat2(cos(a), sin(a), -sin(a), cos(a)) * p;
  }
  v.xy += p * size;
  vAt = position.xy;
  vPiece = vec4(aPiece.yzw, (1.0 - smoothstep(0.7, 1.0, t)) * smoothstep(0.8, 3.0, -v.z));
  gl_Position = projectionMatrix * v;
}`

const FRAGMENT = /* glsl */ `
uniform vec3 uMain;
uniform vec3 uTrim;
uniform vec3 uLight;
varying vec2 vAt;
varying vec4 vPiece;
void main() {
  vec4 c;
  float r;
  if (vPiece.y > 0.5) {
    r = length(vAt);
    float glow = pow(max(0.0, 1.0 - r), 2.0) * vPiece.w * (0.7 + 0.3 * sin(vPiece.x * 80.0 + vPiece.w * 30.0));
    c = vec4(mix(vec3(3.4, 1.5, 0.4), vec3(3.6, 2.6, 1.3), vPiece.z) * glow, 0.0);
  } else {
    // narrower where it was held, pale at its edge
    r = length(vec2(vAt.x * (1.45 - 0.35 * vAt.y), vAt.y));
    vec3 cloth = vPiece.x < 0.45 ? uMain : vPiece.x < 0.75 ? uTrim : vec3(0.82, 0.68, 0.62);
    float a = (1.0 - smoothstep(0.8, 1.0, r)) * vPiece.w;
    c = vec4(mix(cloth, vec3(0.85, 0.8, 0.74), 0.3 * smoothstep(0.3, 1.0, r)) * (1.0 + 0.5 * vPiece.z) * uLight, a);
  }
  if (r >= 1.0) discard;
  gl_FragColor = vec4(c.rgb, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  // (premultiplied: petals cover, sparks glow)
  gl_FragColor = vPiece.y > 0.5 ? vec4(gl_FragColor.rgb, 0.0) : vec4(gl_FragColor.rgb * c.a, c.a);
}`

/** Light that comes back off a white surface; what stands for the sky's picture, as the crowd's own dust has it. */
const OFF = 1 / Math.PI
const FILL = 0.12

export class Bursts {
  readonly mesh: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial>
  readonly pool: Petals
  private readonly rows: THREE.InstancedInterleavedBuffer
  private readonly scene: THREE.Object3D
  private readonly part = new THREE.Color()

  constructor(most: number, faction: FactionId, scene: THREE.Object3D) {
    this.scene = scene
    this.pool = new Petals(most)
    const g = new THREE.InstancedBufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3))
    g.setIndex([0, 1, 2, 0, 2, 3])
    this.rows = new THREE.InstancedInterleavedBuffer(this.pool.data, PIECE, 1)
    this.rows.setUsage(THREE.DynamicDrawUsage)
    ;['aFrom', 'aGo', 'aPiece'].forEach((name, i) => g.setAttribute(name, new THREE.InterleavedBufferAttribute(this.rows, 4, i * 4)))
    g.instanceCount = 0
    const { main, accent } = CLOTH[faction]
    this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({
      name: 'arena-cheers-petals', vertexShader: VERTEX, fragmentShader: FRAGMENT,
      transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true,
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
      uniforms: { uNow: { value: 0 }, uMain: { value: new THREE.Color(main) }, uTrim: { value: new THREE.Color(accent) }, uLight: { value: new THREE.Color(0.8, 0.8, 0.8) } },
    }))
    this.mesh.name = 'arena-cheers-petals'
    // (in the scene from the start: its program is made behind the loading screen, not at the first cheer)
    this.mesh.frustumCulled = false
    this.mesh.matrixAutoUpdate = false
    this.mesh.renderOrder = 2
  }

  /** The scene's own sun and sky as one colour: no light is added. */
  private light(): void {
    const out = this.mesh.material.uniforms.uLight.value as THREE.Color
    let sun: THREE.DirectionalLight | null = null
    let sky: THREE.HemisphereLight | null = null
    for (const o of this.scene.children) {
      const l = o as THREE.DirectionalLight
      if (l.isDirectionalLight && (!sun || l.intensity > sun.intensity)) sun = l
      if ((o as THREE.HemisphereLight).isHemisphereLight) sky ??= o as THREE.HemisphereLight
    }
    if (!sun && !sky) return void out.setScalar(0.8)
    out.setScalar(0)
    if (sun) out.add(this.part.copy(sun.color).multiplyScalar(sun.intensity * OFF * 0.6))
    if (sky) out.add(this.part.copy(sky.color).lerp(sky.groundColor, 0.35).multiplyScalar(sky.intensity * OFF + FILL))
  }

  /** Once a frame, `t` in the feature's own seconds. */
  draw(t: number): void {
    const { pool, mesh, rows } = this
    mesh.material.uniforms.uNow.value = t
    mesh.geometry.instanceCount = pool.live(t) ? pool.max : 0
    if (!pool.count) return
    this.light()
    // only the new rows go to the card: in two pieces when they run round the end
    const end = pool.from + pool.count
    rows.clearUpdateRanges()
    rows.addUpdateRange(pool.from * PIECE, (Math.min(end, pool.max) - pool.from) * PIECE)
    if (end > pool.max) rows.addUpdateRange(0, (end - pool.max) * PIECE)
    rows.needsUpdate = true
    pool.count = 0
  }

  dispose(): void {
    this.mesh.removeFromParent()
    this.mesh.geometry.dispose()
    this.mesh.material.dispose()
  }
}
