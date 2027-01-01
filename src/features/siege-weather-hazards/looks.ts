// The weather as it is drawn: one instanced mesh and one program for all four, moved on the graphics card. Its air goes along
// with the camera, so little is drawn that nobody sees. A tick writes a few numbers and allocates nothing; in clear air
// nothing is drawn. No light, no shadow, no texture of its own.
import * as THREE from 'three'
import { makeRng } from '../../bases/core/index.ts'
import { noiseUniform } from '../../game/element-glsl.ts'
import { CALM, gustAt } from '../city-weather-events/rules.ts'
import { BUDGET, WEATHERS, type Tier, type WeatherId } from './rules.ts'

const MOST = BUDGET.high

const VERTEX = /* glsl */ `
attribute vec3 aHome;
attribute vec4 aSalt; // which kind 0..1, two for its own way, 1 for a bank
attribute float aRank;
uniform float uTime, uFogK, uGround, uOther, uSway;
uniform vec3 uGoA, uGoB, uWayA, uWayB; // how far the wind has carried each kind, and where to
uniform vec4 uSize, uKind; // sizes of either kind; long A, long B, glow A, glow B
uniform vec2 uFill, uAlpha, uBank; // uFill: ranks seen, of the small things and of the banks
varying vec2 vP;
varying vec4 vLook; // other, bank, glow, own salt
varying float vLevel, vLong;
void main() {
  vP = position.xy;
  float bank = aSalt.w;
  float other = step(aSalt.x, uOther);
  vLook = vec4(other, bank, mix(uKind.z, uKind.w, other), aSalt.y);
  vLong = mix(uKind.x, uKind.y, other);
  // the air before the camera: x and z about a middle ahead of it, y from a little below it
  vec3 box = mix(vec3(24.0, 11.0, 24.0), vec3(46.0, 1.0, 46.0), bank);
  vec2 to = -vec2(viewMatrix[0][2], viewMatrix[2][2]);
  vec3 low = vec3(cameraPosition.xz + to / max(length(to), 0.05) * mix(8.0, 17.0, bank), cameraPosition.y - 5.0).xzy - vec3(0.5, 0.0, 0.5) * box;
  float w = uTime * (0.6 + aSalt.y * 0.8) + aSalt.z * 6.28;
  vec3 p = aHome * box + mix(uGoA, uGoB, other) * (0.75 + 0.5 * aSalt.y) * mix(1.0, 0.35, bank);
  p += vec3(sin(w), 0.35 * sin(w * 1.3 + 2.0), cos(w * 0.8)) * uSway * (1.0 - bank);
  vec3 in01 = fract((p - low) / box);
  p = low + in01 * box;
  // (where one comes in again on the other side it is not seen)
  vec2 off = abs(in01.xz - 0.5);
  float edge = 1.0 - smoothstep(0.36, 0.49, max(off.x, off.y));
  float there = smoothstep(aRank, aRank + 0.06, mix(uFill.x, uFill.y, bank));
  vec4 mv;
  float near;
  if (bank > 0.5) {
    vec2 look = cameraPosition.xz - p.xz;
    float d = max(length(look), 0.01);
    vec2 size = uBank * (0.7 + 0.6 * aSalt.z);
    p.xz += vec2(look.y, -look.x) / d * position.x * size.x;
    p.y = uGround + (position.y * 0.5 + 0.5) * size.y * 2.0 - 0.2;
    mv = viewMatrix * vec4(p, 1.0);
    near = smoothstep(6.0, 12.0, d); // (a near one would cover the whole picture, and cost it)
  } else {
    mv = viewMatrix * vec4(p, 1.0);
    float d = length(mv.xyz);
    float size = mix(mix(uSize.x, uSize.y, aSalt.z), mix(uSize.z, uSize.w, aSalt.z), other);
    vec2 card = position.xy * size;
    if (vLong > 1.5) {
      vec3 way = (viewMatrix * vec4(mix(uWayA, uWayB, other), 0.0)).xyz;
      // (as the eye sees it move: foreshortened when it comes at one; never thinner than the picture can show)
      way -= mv.xyz / d * dot(way, mv.xyz / d);
      vec2 along = way.xy / max(length(way.xy), 0.001);
      card = along * card.y * vLong * max(0.15, length(way)) + vec2(-along.y, along.x) * card.x * max(1.0, d * 0.12);
    } else {
      float a = w * 1.6;
      card.x *= 0.35 + 0.65 * abs(cos(uTime * (1.5 + aSalt.y * 2.0) + aSalt.z * 9.0));
      card = mat2(cos(a), sin(a), -sin(a), cos(a)) * card;
    }
    mv.xy += card;
    near = smoothstep(1.4, 3.2, d) * smoothstep(0.0, 0.05, in01.y) * (1.0 - smoothstep(0.85, 1.0, in01.y));
  }
  float far = uFogK * length(mv.xyz);
  vLevel = there * edge * near * exp(-far * far) * mix(mix(uAlpha.x, uAlpha.y, other), 1.0, bank);
  gl_Position = vLevel > 0.004 ? projectionMatrix * mv : vec4(2.0, 2.0, 2.0, 1.0);
}`

const FRAGMENT = /* glsl */ `
uniform sampler2D uNoise;
uniform float uTime, uBankK;
uniform vec3 uColorA, uColorB, uColorC, uLight;
varying vec2 vP;
varying vec4 vLook;
varying float vLevel, vLong;
void main() {
  vec3 c;
  float spot;
  float glow = vLook.z;
  if (vLook.y > 0.5) {
    vec2 at = vec2(vP.x * 0.3 + vLook.w * 2.6, vP.y * 0.13 + vLook.w * 4.3);
    float n = texture2D(uNoise, at - vec2(uTime * 0.03, uTime * 0.006)).r * 0.65 + texture2D(uNoise, at * 2.1 - vec2(uTime * 0.05, 0.0)).g * 0.35;
    spot = max(0.0, 1.0 - vP.x * vP.x) * (1.0 - smoothstep(-0.5, 1.0, vP.y)) * smoothstep(-1.0, -0.72, vP.y) * smoothstep(0.22, 0.8, n) * uBankK;
    c = uColorC;
    glow = 0.0;
  } else {
    c = mix(uColorA, uColorB, vLook.x) * mix(0.75 + 0.5 * vLook.w, 1.0, glow);
    if (vLong > 1.5) spot = max(0.0, 1.0 - vP.y * vP.y) * (1.0 - smoothstep(0.3, 1.0, abs(vP.x)));
    else {
      // a pointed leaf, a torn flake, or a spark that is white-hot in the middle
      float r = vLong > 1.1 ? abs(vP.x) * 1.9 + vP.y * vP.y * 0.85 : length(vP) * (1.0 + 0.2 * sin(atan(vP.y, vP.x) * 3.0 + vLook.w * 20.0) * (1.0 - glow));
      spot = mix(1.0 - smoothstep(0.6, 0.85, r), (1.0 - smoothstep(0.1, 1.0, r)) * (1.0 - smoothstep(0.1, 1.0, r)), glow);
      c += vec3(0.9, 0.55, 0.2) * step(0.9, glow) * (1.0 - smoothstep(0.0, 0.45, r));
    }
  }
  float a = clamp(spot * vLevel, 0.0, 1.0);
  if (a < 0.004) discard;
  gl_FragColor = vec4(c * mix(uLight, vec3(1.6), glow), 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  gl_FragColor = vec4(gl_FragColor.rgb * a, a * (1.0 - step(0.9, glow) * 0.9));
}`

export class SiegeWeatherLook {
  readonly mesh: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial>
  tier: Tier
  /** how much of the budget the frame rate leaves, 0..1 */
  share = 1
  private readonly calm: boolean
  private sun: THREE.DirectionalLight | null = null
  private sky: THREE.HemisphereLight | null = null
  private shift = 0
  private fill = 0
  private readonly u = {
    uTime: { value: 0 }, uFill: { value: new THREE.Vector2() }, uFogK: { value: 0.012 }, uGround: { value: 0 }, uOther: { value: 0 }, uSway: { value: 0 }, uBankK: { value: 0 },
    uGoA: { value: new THREE.Vector3() }, uGoB: { value: new THREE.Vector3() }, uWayA: { value: new THREE.Vector3(0, -1, 0) }, uWayB: { value: new THREE.Vector3(0, -1, 0) },
    uSize: { value: new THREE.Vector4() }, uKind: { value: new THREE.Vector4(1, 1, 0, 0) }, uAlpha: { value: new THREE.Vector2() }, uBank: { value: new THREE.Vector2() },
    uColorA: { value: new THREE.Color() }, uColorB: { value: new THREE.Color() }, uColorC: { value: new THREE.Color() }, uLight: { value: new THREE.Color(1, 1, 1) },
    uNoise: noiseUniform(),
  }

  /** `calm`: Reduce motion. */
  constructor(parent: THREE.Object3D, tier: Tier, calm: boolean, seed: number) {
    this.tier = tier
    this.calm = calm
    const rnd = makeRng(seed)
    const n = MOST.banks + MOST.flakes
    const home = new Float32Array(n * 3)
    const salt = new Float32Array(n * 4)
    const rank = new Float32Array(n)
    for (let i = 0; i < n; i++) {
      const bank = i < MOST.banks
      home.set([rnd(), rnd(), rnd()], i * 3)
      // (the first is spread evenly, so that the second kind's share holds however many are drawn)
      salt.set([(0.03 + i * 0.618034) % 1, rnd(), rnd(), bank ? 1 : 0], i * 4)
      rank[i] = bank ? i / MOST.banks : (i - MOST.banks) / MOST.flakes
    }
    const card = new THREE.PlaneGeometry(2, 2)
    const g = new THREE.InstancedBufferGeometry()
    g.index = card.index
    g.setAttribute('position', card.getAttribute('position'))
    g.setAttribute('aHome', new THREE.InstancedBufferAttribute(home, 3))
    g.setAttribute('aSalt', new THREE.InstancedBufferAttribute(salt, 4))
    g.setAttribute('aRank', new THREE.InstancedBufferAttribute(rank, 1))
    g.instanceCount = 0
    this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({
      name: 'siege-weather', vertexShader: VERTEX, fragmentShader: FRAGMENT, uniforms: this.u,
      transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true,
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    }))
    this.mesh.name = 'siege-weather'
    this.mesh.frustumCulled = false
    this.mesh.renderOrder = 8
    this.mesh.visible = false
    parent.add(this.mesh)
  }

  /** Has its program made before the first weather, for the target a match is drawn into. */
  warm(renderer: THREE.WebGLRenderer, camera: THREE.Camera, scene: THREE.Scene): void {
    const was = renderer.getRenderTarget()
    const target = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType })
    this.mesh.visible = true
    renderer.setRenderTarget(target)
    try {
      renderer.compile(this.mesh, camera, scene)
    } finally {
      this.mesh.visible = false
      renderer.setRenderTarget(was)
      target.dispose()
    }
  }

  /** `level` 0..1 of `id`; `shift` goes up with each new weather; `ground`: how high the ground is about the player. */
  update(dt: number, id: WeatherId, level: number, shift: number, ground: number): void {
    const { u, mesh, calm } = this
    if (level <= 0) {
      mesh.visible = false
      this.fill = 0
      return
    }
    const w = WEATHERS[id]
    if (shift !== this.shift) this.turn(id, shift, ground)
    const step = dt * (calm ? CALM.pace : 1)
    u.uTime.value += step
    // (softly: up on a wall and down again)
    u.uGround.value += (ground - u.uGround.value) * Math.min(1, dt * 1.5)
    const wind = step * (calm ? 1 : 0.75 + 0.8 * gustAt(u.uTime.value * 1.6))
    this.carry(u.uGoA.value, w.kinds[0].go, wind, step)
    this.carry(u.uGoB.value, w.kinds[1].go, wind, step)
    // what a slow phone gives up goes softly, not in one frame
    const want = this.share * (calm ? CALM.share : 1)
    this.fill = this.fill ? this.fill + (want - this.fill) * Math.min(1, dt * 2) : want
    // (the ranks go over the largest budget: this tier has the first part of them)
    const { flakes, banks } = BUDGET[this.tier]
    const k = this.fill * level
    u.uFill.value.set((k * flakes) / MOST.flakes, (k * banks) / MOST.banks)
    mesh.geometry.instanceCount = MOST.banks + Math.ceil(k * flakes)
    mesh.visible = true
    this.light()
  }

  private carry(at: THREE.Vector3, go: readonly [number, number, number], wind: number, step: number): void {
    at.x += go[0] * wind
    at.y += go[1] * step
    at.z += go[2] * wind
  }

  private turn(id: WeatherId, shift: number, ground: number): void {
    const { u } = this
    u.uGround.value = ground
    const { kinds: [a, b], bank, other, sway } = WEATHERS[id]
    this.shift = shift
    // the numbers start small again: a phone's half floats lose the fine part of large ones
    u.uTime.value = 0
    u.uGoA.value.setScalar(0)
    u.uGoB.value.setScalar(0)
    u.uWayA.value.set(...a.go).normalize()
    u.uWayB.value.set(...b.go).normalize()
    u.uSize.value.set(a.size[0], a.size[1], b.size[0], b.size[1])
    u.uKind.value.set(a.long, b.long, a.glow, b.glow)
    u.uAlpha.value.set(a.alpha, b.alpha)
    u.uBank.value.set(bank.size[0], bank.size[1])
    u.uBankK.value = bank.alpha
    u.uOther.value = other
    u.uSway.value = sway
    u.uColorA.value.set(a.color)
    u.uColorB.value.set(b.color)
    u.uColorC.value.set(bank.color)
    this.sun = this.sky = null
    let top: THREE.Object3D = this.mesh
    while (top.parent) top = top.parent
    top.traverse((o) => {
      if (!this.sun && o instanceof THREE.DirectionalLight) this.sun = o
      if (!this.sky && o instanceof THREE.HemisphereLight) this.sky = o
    })
  }

  /** Lit by the field's own sun and sky, so that rain at night does not shine. */
  private light(): void {
    const { sun, sky } = this
    if (!sun || !sky) return
    const a = sun.intensity * 0.22
    const b = sky.intensity * 0.32
    this.u.uLight.value.setRGB(sun.color.r * a + sky.color.r * b, sun.color.g * a + sky.color.g * b, sun.color.b * a + sky.color.b * b)
  }

  dispose(): void {
    this.mesh.removeFromParent()
    this.mesh.geometry.dispose()
    this.mesh.material.dispose()
  }
}
