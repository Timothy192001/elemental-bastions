// The shadows of `cast.ts` in a scene: soft cards on the ground, all in one draw call, on every quality. No light and no
// shadow map: phones have none. They darken what `night-lighting-plus` lights, so they lie over its patches and under the
// people's own; an open flame makes them sway.
import * as THREE from 'three'
import type { Shadow } from './cast.ts'

const LIFT = 0.032

const VERTEX = /* glsl */ `
attribute vec4 aFoot; // x, y, z, half width
attribute vec4 aFall; // way (x, z), length, half width at the end
attribute vec4 aLamp; // darkness, phase, flame, ground at the end
uniform float uTime;
uniform float uFogK;
uniform vec2 uLit; // lanterns, open flames
varying vec4 vS; // metres off its middle line, half width there, 0..1 along it, darkness
void main() {
  float along = position.y;
  float t = uTime + aLamp.y * 7.3;
  float waver = sin(t * 2.3) * 0.5 + sin(t * 5.9 + 1.7) * 0.3 + sin(t * 11.3 + 4.0) * 0.2;
  float moves = mix(0.012, 0.075, aLamp.z);
  // the flame leans, and the far end swings the other way
  float len = aFall.z * (1.0 + waver * moves);
  float swing = sin(t * 1.9 + 2.6) * moves * aFall.z * along;
  float w = mix(aFoot.w, aFall.w, along);
  vec2 side = vec2(-aFall.y, aFall.x);
  vec2 at = aFoot.xz + aFall.xy * len * along + side * (position.x * w + swing);
  vec4 mv = viewMatrix * vec4(at.x, mix(aFoot.y, aLamp.w, along) + ${LIFT}, at.y, 1.0);
  float f = uFogK * length(mv.xyz);
  // (metres, not shares: a card that widens would crease its picture along the seam of its two triangles)
  vS = vec4(position.x * w, w, along, aLamp.x * mix(uLit.x, uLit.y, aLamp.z) * exp(-f * f) * (1.0 + waver * moves * 1.5));
  gl_Position = projectionMatrix * mv;
}`

const FRAGMENT = /* glsl */ `
varying vec4 vS;
void main() {
  // crisp at the thing's foot, a wide half-shade at the far end
  float soft = mix(0.14, 0.7, vS.z);
  float side = 1.0 - smoothstep(1.0 - soft, 1.0, abs(vS.x) / max(vS.y, 1e-3));
  float end = 1.0 - smoothstep(0.45, 1.0, vS.z);
  gl_FragColor = vec4(0.012, 0.012, 0.028, clamp(vS.w * side * end, 0.0, 0.9));
}`

export class LampShadows {
  readonly mesh: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial>
  /** the settings drawer's Shadows */
  on = true
  private readonly rows: THREE.InstancedBufferAttribute[]
  private readonly most: number
  private readonly pace: number

  /** `most`: how many there may be. `calm`: they stand still. */
  constructor(most: number, calm = false) {
    this.most = most
    this.pace = calm ? 0 : 1
    const g = new THREE.InstancedBufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0], 3))
    g.setIndex([0, 1, 2, 0, 2, 3])
    this.rows = ['aFoot', 'aFall', 'aLamp'].map((name) => {
      const a = new THREE.InstancedBufferAttribute(new Float32Array(most * 4), 4)
      g.setAttribute(name, a)
      return a
    })
    g.instanceCount = 0
    this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({
      name: 'faction-lamp-shadows', vertexShader: VERTEX, fragmentShader: FRAGMENT,
      uniforms: { uTime: { value: 0 }, uFogK: { value: 0 }, uLit: { value: new THREE.Vector2() } },
      transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true, toneMapped: false, fog: false,
      polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
    }))
    this.mesh.name = 'faction-lamp-shadows'
    this.mesh.frustumCulled = false
    // over the lamps' patches (-2), under the people's shadows (-1)
    this.mesh.renderOrder = -1.5
  }

  set(shadows: readonly Shadow[]): void {
    const [foot, fall, lamp] = this.rows
    const n = Math.min(this.most, shadows.length)
    for (let i = 0; i < n; i++) {
      const s = shadows[i]
      foot.setXYZW(i, s.x, s.y, s.z, s.from)
      fall.setXYZW(i, s.dx, s.dz, s.length, s.to)
      lamp.setXYZW(i, s.dark, s.phase, s.flame ? 1 : 0, s.endY)
    }
    for (const a of this.rows) a.needsUpdate = true
    this.mesh.geometry.instanceCount = n
  }

  /** `lantern`, `flame`: how brightly each kind burns against the dark, 0..1. Allocates nothing. */
  update(dt: number, lantern: number, flame: number, fog: number): void {
    const { uTime, uFogK, uLit } = this.mesh.material.uniforms
    uTime.value = (uTime.value + dt * this.pace) % 3600
    uFogK.value = fog
    ;(uLit.value as THREE.Vector2).set(Math.min(1, lantern), Math.min(1, flame))
    this.mesh.visible = this.on && lantern + flame > 0.02
  }

  dispose(): void {
    this.mesh.removeFromParent()
    this.mesh.geometry.dispose()
    this.mesh.material.dispose()
  }
}
