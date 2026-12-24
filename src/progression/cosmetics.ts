// How the rewards look on a fighter: gold rim light, embers, frost and the crest on the ground. One set for the match
// and one for the character designer. The particles are one draw call and the crest another; nothing is drawn, and
// nothing worked out, while neither is worn.

import * as THREE from 'three'
import type { RewardId } from './rules.ts'

/** rgb and strength for the captain's own rim light (captain.ts `rimU`) */
export const GOLD_RIM = [1, 0.66, 0.16, 1.15] as const

export const LOOK = {
  max: 90,
  ember: { rate: 24, life: 1.5, size: 0.05, rise: 0.75, radius: 0.55 },
  /** `rate` a second standing, `run` more for each m/s */
  frost: { rate: 5, run: 6, life: 1.9, size: 0.12, spread: 0.3 },
  crest: { size: 1.9, spin: 0.35, alpha: 0.9 },
}

const VERT = `
attribute vec4 aLook; // size, alpha, kind (0 ember, 1 frost), turn
uniform float uH;
varying vec3 vLook;
void main() {
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = min(64.0, aLook.x * uH * 0.5 * projectionMatrix[1][1] / max(0.2, -mv.z));
  vLook = aLook.yzw;
}`
const FRAG = `
varying vec3 vLook;
void main() {
  vec2 p = gl_PointCoord * 2.0 - 1.0;
  float r = length(p);
  if (r > 1.0) discard;
  float soft = (1.0 - r) * (1.0 - r);
  float spoke = pow(abs(cos(3.0 * (atan(p.y, p.x) + vLook.z))), 14.0) * (1.0 - r);
  vec3 ember = mix(vec3(1.0, 0.24, 0.03), vec3(1.0, 0.85, 0.45), soft) * 1.8;
  vec3 frost = mix(vec3(0.45, 0.8, 1.0), vec3(1.0), spoke) * 1.15;
  float a = vLook.x * mix(soft * 1.6, min(1.0, spoke + soft * 0.55), vLook.y);
  a = min(a, 1.0);
  // (covers a little of what is behind it, so it also reads by day)
  gl_FragColor = vec4(mix(ember, frost, vLook.y) * a, a * mix(0.35, 0.75, vLook.y));
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`

let crestTex: THREE.CanvasTexture | null = null
/** The crest: a ring, four petals for the elements, and a star in the middle. */
function crestTexture(): THREE.CanvasTexture {
  if (crestTex) return crestTex
  const c = document.createElement('canvas')
  c.width = c.height = 256
  const g = c.getContext('2d')!
  g.translate(128, 128)
  g.strokeStyle = g.fillStyle = '#ffd56a'
  g.shadowColor = '#ffb52e'
  g.shadowBlur = 8
  for (const [r, w] of [[116, 5], [102, 2]]) {
    g.lineWidth = w
    g.beginPath()
    g.arc(0, 0, r, 0, Math.PI * 2)
    g.stroke()
  }
  for (let i = 0; i < 4; i++) {
    g.save()
    g.rotate((i * Math.PI) / 2)
    g.lineWidth = 4
    g.beginPath()
    g.moveTo(0, -96)
    g.quadraticCurveTo(38, -62, 0, -30)
    g.quadraticCurveTo(-38, -62, 0, -96)
    g.stroke()
    g.rotate(Math.PI / 4)
    g.beginPath()
    g.moveTo(0, -92)
    g.lineTo(6, -72)
    g.lineTo(0, -52)
    g.lineTo(-6, -72)
    g.fill()
    g.restore()
  }
  g.beginPath()
  for (let i = 0; i < 16; i++) g.lineTo(Math.sin((i * Math.PI) / 8) * (i % 2 ? 9 : 25), -Math.cos((i * Math.PI) / 8) * (i % 2 ? 9 : 25))
  g.fill()
  crestTex = new THREE.CanvasTexture(c)
  crestTex.colorSpace = THREE.SRGBColorSpace
  return crestTex
}

export interface Wearer {
  x: number
  y: number
  z: number
  /** m/s over the ground */
  speed: number
  alive: boolean
}

export class Cosmetics {
  private readonly points: THREE.Points
  private readonly crest: THREE.Mesh
  private readonly pos = new Float32Array(LOOK.max * 3)
  private readonly look = new Float32Array(LOOK.max * 4)
  private readonly vel = new Float32Array(LOOK.max * 3)
  /** seconds left and whole life of each */
  private readonly life = new Float32Array(LOOK.max * 2)
  private next = 0
  private live = 0
  private owe = { ember: 0, frost: 0 }
  private turn = 0
  private readonly up = new THREE.Vector3()

  /** `ground`: the height of the drawn ground, for the crest and the frost. */
  constructor(private readonly ground: (x: number, z: number) => number) {
    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage))
    geo.setAttribute('aLook', new THREE.BufferAttribute(this.look, 4).setUsage(THREE.DynamicDrawUsage))
    const uH = { value: 720 }
    const mat = new THREE.ShaderMaterial({
      vertexShader: VERT, fragmentShader: FRAG, uniforms: { uH }, transparent: true, depthWrite: false,
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    })
    this.points = new THREE.Points(geo, mat)
    this.points.frustumCulled = false
    this.points.visible = false
    const view = new THREE.Vector4()
    this.points.onBeforeRender = (r) => {
      uH.value = r.getCurrentViewport(view).w
    }
    this.crest = new THREE.Mesh(
      new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ map: crestTexture(), transparent: true, opacity: LOOK.crest.alpha, depthWrite: false, fog: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }),
    )
    this.crest.scale.setScalar(LOOK.crest.size)
    this.crest.visible = false
    // (over the marks and rings on the ground)
    this.crest.renderOrder = 3
    this.points.renderOrder = 4
  }

  addTo(parent: THREE.Object3D): void {
    parent.add(this.points, this.crest)
  }

  update(dt: number, w: Wearer | null, worn: readonly RewardId[]): void {
    const on = w?.alive ? w : null
    this.showCrest(dt, on && worn.includes('grandmaster-crest') ? on : null)
    const E = LOOK.ember, F = LOOK.frost
    if (on && worn.includes('ember-aura')) {
      for (this.owe.ember += E.rate * dt; this.owe.ember >= 1; this.owe.ember--) {
        const a = Math.random() * Math.PI * 2
        const r = E.radius * (0.55 + Math.random() * 0.6)
        this.make(0, on.x + Math.sin(a) * r, on.y + 0.1 + Math.random() * 1.1, on.z + Math.cos(a) * r, Math.cos(a) * 0.35, E.rise * (0.6 + Math.random() * 0.8), -Math.sin(a) * 0.35, E.life, E.size)
      }
    }
    if (on && worn.includes('frost-trail')) {
      for (this.owe.frost += (F.rate + F.run * Math.min(8, on.speed)) * dt; this.owe.frost >= 1; this.owe.frost--) {
        const a = Math.random() * Math.PI * 2
        const r = F.spread * (0.4 + Math.random())
        const x = on.x + Math.sin(a) * r, z = on.z + Math.cos(a) * r
        // (in the air it falls from the feet)
        const y = Math.max(this.ground(x, z), on.y) + 0.06 + Math.random() * 0.3
        this.make(1, x, y, z, 0, 0.06, 0, F.life, F.size)
      }
    }
    if (this.live > 0) this.move(dt)
    this.points.visible = this.live > 0
  }

  private make(kind: 0 | 1, x: number, y: number, z: number, vx: number, vy: number, vz: number, life: number, size: number): void {
    const i = this.next
    this.next = (i + 1) % LOOK.max
    if (this.life[i * 2] <= 0) this.live++
    this.pos.set([x, y, z], i * 3)
    this.vel.set([vx, vy, vz], i * 3)
    const t = life * (0.7 + Math.random() * 0.6)
    this.life.set([t, t], i * 2)
    this.look.set([size * (0.6 + Math.random() * 0.8), 0, kind, Math.random() * 6], i * 4)
  }

  private move(dt: number): void {
    this.live = 0
    for (let i = 0; i < LOOK.max; i++) {
      const left = (this.life[i * 2] = Math.max(0, this.life[i * 2] - dt))
      const u = this.life[i * 2 + 1] ? left / this.life[i * 2 + 1] : 0
      this.look[i * 4 + 1] = Math.min(1, (1 - u) * 6) * Math.min(1, u * 2)
      if (left <= 0) continue
      this.live++
      for (let k = 0; k < 3; k++) this.pos[i * 3 + k] += this.vel[i * 3 + k] * dt
    }
    this.points.geometry.attributes.position.needsUpdate = true
    this.points.geometry.attributes.aLook.needsUpdate = true
  }

  /** Lies on the ground under the fighter, tilted with it; fades as they leave it. */
  private showCrest(dt: number, w: Wearer | null): void {
    const c = this.crest
    c.visible = !!w
    if (!w) return
    const h = this.ground(w.x, w.z), d = 0.6
    this.up.set(this.ground(w.x - d, w.z) - this.ground(w.x + d, w.z), 2 * d, this.ground(w.x, w.z - d) - this.ground(w.x, w.z + d)).normalize()
    this.turn += dt * LOOK.crest.spin
    c.quaternion.setFromUnitVectors(UP, this.up)
    c.rotateY(this.turn)
    c.position.set(w.x, h + 0.05, w.z)
    ;(c.material as THREE.MeshBasicMaterial).opacity = LOOK.crest.alpha * Math.max(0.15, 1 - Math.max(0, w.y - h) / 3)
  }

  /** A new match: nothing of the last one hangs about. */
  clear(): void {
    this.life.fill(0)
    this.live = 0
    this.points.visible = this.crest.visible = false
  }

  dispose(): void {
    for (const o of [this.points, this.crest]) {
      o.removeFromParent()
      o.geometry.dispose()
      ;(o.material as THREE.Material).dispose()
    }
  }
}
const UP = new THREE.Vector3(0, 1, 0)
