// The torches: fittings in one instanced mesh; flames, their halos, the light on the wall behind and on the ground below in
// another. Two draw calls (one by day), no light and no texture. Which torch burns is worked out in the shader from one number.
import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import type { FactionId } from '../../bases/core/index.ts'
import { CATCH, torchColours, type Torch } from './rules.ts'

/** From the wall to the middle of the coals (m). */
const COALS = { y: 0.34, z: 0.3 } as const
/** What each torch is drawn with: [kind, half size]. 0 flame, 1 halo, 2 on the wall, 3 on the ground. */
const CARDS = [[0, 0.3], [0, 0.22], [1, 0.95], [2, 1.7], [3, 3.1]] as const
/** Over the street and its kerbs: light a little too high does not show, too low and the paving hides it. */
const GROUND = 0.15

function fitting(metal: string): THREE.BufferGeometry {
  const parts: [THREE.BufferGeometry, string][] = [
    [new THREE.BoxGeometry(0.15, 0.44, 0.05).translate(0, 0, 0.025), metal],
    [new THREE.BoxGeometry(0.05, 0.05, 0.26).translate(0, -0.02, 0.15), metal],
    [new THREE.CylinderGeometry(0.035, 0.025, 0.56, 6).translate(0, 0.02, COALS.z), '#4a3422'],
    [new THREE.CylinderGeometry(0.12, 0.05, 0.17, 7, 1, true).translate(0, 0.27, COALS.z), metal],
  ]
  const geometry = mergeGeometries(parts.map(([g, hex]) => {
    const c = new THREE.Color(hex)
    const n = g.getAttribute('position').count
    g.setAttribute('color', new THREE.Float32BufferAttribute(Array.from({ length: n }, () => [c.r, c.g, c.b]).flat(), 3))
    return g
  }))
  for (const [g] of parts) g.dispose()
  return geometry
}

const VERTEX = /* glsl */ `
attribute vec4 aAt;  // the wall behind it, phase
attribute vec4 aWay; // the way it faces (x, z), kind, half size
attribute float aMark;
uniform float uTime, uDusk, uFogK, uFlicker;
varying vec2 vP;
varying float vKind, vLevel, vPhase, vHaze;
void main() {
  vP = position.xy;
  vKind = aWay.z;
  vPhase = aAt.w;
  float lit = clamp((uDusk - aMark) / ${CATCH.over.toFixed(3)}, 0.0, 1.0);
  float t = uTime + aAt.w * 7.3;
  float waver = 1.0 + (sin(t * 2.7) * 0.4 + sin(t * 6.1 + 1.7) * 0.35 + sin(t * 13.7 + aAt.w) * 0.25) * 0.24 * uFlicker;
  // it flares as it catches
  vLevel = lit * waver * (1.0 + 0.7 * lit * (1.0 - lit) * 4.0);
  vec3 way = vec3(aWay.x, 0.0, aWay.y);
  vec3 side = vec3(aWay.y, 0.0, -aWay.x);
  vec3 coals = aAt.xyz + way * ${COALS.z.toFixed(2)} + vec3(0.0, ${COALS.y.toFixed(2)}, 0.0);
  float s = lit > 0.0 ? aWay.w : 0.0;
  vec4 mv;
  if (aWay.z < 0.5) {
    mv = viewMatrix * vec4(coals, 1.0);
    vec3 up = normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz);
    vec3 across = normalize(cross(up, normalize(-mv.xyz)));
    float h = position.y * 0.5 + 0.5;
    mv.xyz += across * (position.x * 0.62 + sin(t * 3.1 + h * 3.0) * 0.12 * h * uFlicker) * s + up * (h * 2.3 * lit * waver - 0.15) * s;
  } else if (aWay.z < 1.5) {
    mv = viewMatrix * vec4(coals + vec3(0.0, 0.16, 0.0), 1.0);
    mv.xyz += vec3(position.xy * s, 0.0) + normalize(-mv.xyz) * 0.3;
  } else if (aWay.z < 2.5) {
    mv = viewMatrix * vec4(aAt.xyz + way * 0.03 + side * position.x * s + vec3(0.0, 0.3 + position.y * s * 0.85, 0.0), 1.0);
  } else {
    // half of a round patch: the wall keeps the rest
    vec3 at = aAt.xyz + way * (position.y * 0.5 + 0.5) * s + side * position.x * s;
    mv = viewMatrix * vec4(at.x, ${GROUND.toFixed(2)}, at.z, 1.0);
    vP.y = position.y * 0.5 + 0.5;
  }
  float d = uFogK * length(mv.xyz);
  vHaze = exp(-d * d);
  gl_Position = projectionMatrix * mv;
}`

const FRAGMENT = /* glsl */ `
uniform float uTime, uFlicker, uWall;
uniform vec3 uFire;
varying vec2 vP;
varying float vKind, vLevel, vPhase, vHaze;
void main() {
  vec3 c = uFire;
  float a;
  float glow = 1.0;
  if (vKind < 0.5) {
    float h = vP.y * 0.5 + 0.5;
    float t = uTime * mix(0.25, 1.0, uFlicker) + vPhase * 3.7;
    // tongues: two waves running up it at different speeds
    float n = sin(h * 7.0 - t * 7.5 + vP.x * 3.0) * 0.5 + sin(h * 13.0 - t * 11.0 - vP.x * 5.0 + 1.3) * 0.3;
    float wide = mix(0.8, 0.05, pow(h, 0.9)) * smoothstep(-0.02, 0.16, h);
    float heat = 1.0 - abs(vP.x + n * 0.22 * h) / max(wide, 0.02) + n * 0.25 * h;
    a = smoothstep(0.0, 0.4, heat) * smoothstep(1.0, 0.75, h) * 0.9;
    c = mix(uFire * 1.5, uFire * 0.6 + vec3(0.95, 0.86, 0.68), smoothstep(0.3, 1.0, heat) * (1.0 - h * 0.7));
    glow = 0.72;
  } else {
    float r = max(0.0, 1.0 - length(vP));
    // the light on stone is paler than the flame
    if (vKind > 1.5) c = mix(uFire, vec3(1.0, 0.8, 0.55) * max(uFire.r, max(uFire.g, uFire.b)), 0.3);
    a = vKind < 1.5 ? pow(r, 2.4) * 0.5 : uWall * (vKind < 2.5 ? r * r * 0.6 : r * r * (3.0 - 2.0 * r) * 0.4);
  }
  a *= vLevel * vHaze;
  if (a < 0.003) discard;
  gl_FragColor = vec4(c, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  a = min(a, 1.0);
  gl_FragColor = vec4(gl_FragColor.rgb * a, a * (1.0 - glow));
}`

export class Torches {
  readonly group = new THREE.Group()
  readonly count: number
  private readonly posts: THREE.InstancedMesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>
  private readonly fires: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial>
  private readonly u = { uTime: { value: 0 }, uDusk: { value: 0 }, uFogK: { value: 0 }, uFlicker: { value: 1 }, uWall: { value: 1 }, uFire: { value: new THREE.Color() } }

  /** `onDrawn`: told whenever the city has drawn them, by day too. `calm`: hardly a flicker. */
  constructor(faction: FactionId, spots: readonly Torch[], calm: boolean, onDrawn: () => void) {
    this.count = spots.length
    this.group.name = 'day-night-torches'
    const { fire, metal, wall } = torchColours(faction)
    this.u.uWall.value = wall
    this.u.uFire.value.set(fire)
    this.u.uFlicker.value = calm ? 0.15 : 1

    this.posts = new THREE.InstancedMesh(fitting(metal), new THREE.MeshStandardMaterial({ name: 'day-night-torch', vertexColors: true, metalness: 0.35, roughness: 0.6, side: THREE.DoubleSide }), spots.length)
    const m = new THREE.Matrix4()
    spots.forEach((t, i) => this.posts.setMatrixAt(i, m.makeRotationY(t.yaw).setPosition(t.x, t.y, t.z)))
    // (never culled: it is also how the city's frames are heard)
    this.posts.frustumCulled = false
    this.posts.onBeforeRender = onDrawn

    const at: number[] = []
    const way: number[] = []
    const mark: number[] = []
    for (const t of spots) for (const [kind, size] of CARDS) {
      at.push(t.x, t.y, t.z, t.phase + size * 9)
      way.push(Math.sin(t.yaw), Math.cos(t.yaw), kind, size)
      mark.push(t.mark)
    }
    const g = new THREE.InstancedBufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3))
    g.setIndex([0, 1, 2, 0, 2, 3])
    g.setAttribute('aAt', new THREE.InstancedBufferAttribute(new Float32Array(at), 4))
    g.setAttribute('aWay', new THREE.InstancedBufferAttribute(new Float32Array(way), 4))
    g.setAttribute('aMark', new THREE.InstancedBufferAttribute(new Float32Array(mark), 1))
    g.instanceCount = mark.length
    this.fires = new THREE.Mesh(g, new THREE.ShaderMaterial({
      name: 'day-night-fire', uniforms: this.u, vertexShader: VERTEX, fragmentShader: FRAGMENT,
      transparent: true, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    }))
    this.fires.frustumCulled = false
    this.fires.renderOrder = 5
    this.group.add(this.posts, this.fires)
  }

  update(dt: number, dusk: number, fog: number): void {
    const { u } = this
    u.uTime.value = (u.uTime.value + dt) % 7200
    u.uDusk.value = dusk
    u.uFogK.value = fog
    this.fires.visible = dusk > CATCH.first
  }

  dispose(): void {
    this.group.removeFromParent()
    this.posts.dispose()
    for (const m of [this.posts, this.fires]) {
      m.geometry.dispose()
      m.material.dispose()
    }
  }
}
