// The camp as it is drawn: one mesh of cloth, one of wood and one of flames; the smoke is the game's own. No light. Made with the siege's
// world, behind the loading screen, so its programs are ready before anybody marches. Nothing is allocated in a frame.
import * as THREE from 'three'
import type { FactionId } from '../../bases/core/index.ts'
import { woodLook } from '../../game/city-look.ts'
import { FLOW_GLSL, OVER_AND_GLOW, noiseUniform } from '../../game/element-glsl.ts'
import type { FxBus } from '../../game/fx.ts'
import { DYES, HEARTH, build, join } from './shapes.ts'
import type { Pitch } from './rules.ts'

/** Woven cloth, tiling: threads across and along, slubs, and soft stains of a long march. Grey, for the dyes to colour. */
export function canvasBytes(size = 256): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(size * size * 4)
  const lat = (x: number, y: number, s: number): number => {
    let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(s, 1274126177)
    h = Math.imul(h ^ (h >>> 13), 1274126177)
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296
  }
  const soft = (x: number, y: number, n: number, s: number): number => {
    const u = (x / size) * n
    const v = (y / size) * n
    const i = Math.floor(u)
    const k = Math.floor(v)
    const a = (u - i) ** 2 * (3 - 2 * (u - i))
    const b = (v - k) ** 2 * (3 - 2 * (v - k))
    const p = (q: number, r: number): number => lat(q % n, r % n, s)
    return (p(i, k) * (1 - a) + p(i + 1, k) * a) * (1 - b) + (p(i, k + 1) * (1 - a) + p(i + 1, k + 1) * a) * b
  }
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const over = (Math.floor(x / 2) + Math.floor(y / 2)) % 2
    const thread = over ? lat(Math.floor(x / 2), 0, 1) : lat(0, Math.floor(y / 2), 2)
    const stain = soft(x, y, 3, 3) * 0.55 + soft(x, y, 8, 4) * 0.45
    const k = 0.8 + 0.07 * over + 0.06 * thread + 0.15 * stain - 0.03 * lat(x, y, 5)
    out.fill(Math.round(Math.min(1, k) * 255), (y * size + x) * 4, (y * size + x) * 4 + 3)
    out[(y * size + x) * 4 + 3] = 255
  }
  return out
}

/** Each fire lets go a puff this often (s), of this life (s) and size (the particles' own), seen from this far (m). */
export const SMOKE = { each: 0.55, life: 2.6, size: 16, seen: 70 } as const

function flameMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    name: 'camp-fire',
    ...OVER_AND_GLOW,
    side: THREE.DoubleSide,
    forceSinglePass: true,
    uniforms: { uNoise: noiseUniform(), uTime: { value: 0 } },
    vertexShader: /* glsl */ `
      attribute float aSeed;
      varying vec2 vAt; varying float vSeed;
      void main() { vAt = uv; vSeed = aSeed; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */ `
      ${FLOW_GLSL}
      uniform float uTime;
      varying vec2 vAt; varying float vSeed;
      void main() {
        float y = vAt.y;
        float n = ebNoise(vec2(vAt.x * 0.22 + vSeed, y * 0.2 - uTime * 0.62)).r;
        float m = ebNoise(vec2(vAt.x * 0.45 - vSeed, y * 0.42 - uTime)).g;
        float x = abs(vAt.x - 0.5 + (m - 0.5) * 0.3 * y) * 2.0;
        float body = 1.0 - x / max(0.05, (1.0 - y) * (0.55 + 0.45 * smoothstep(0.0, 0.22, y)) + 0.02);
        float heat = clamp(body * 0.75 + (n - 0.5) * 1.1 + (m - 0.5) * 0.5 - y * 0.28, 0.0, 1.0);
        float a = smoothstep(0.04, 0.3, heat) * smoothstep(1.0, 0.8, y);
        gl_FragColor = vec4(ebFire(heat) * a, a * 0.7);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  })
}

export class CampLooks {
  readonly group = new THREE.Group()
  private readonly own: { dispose(): void }[] = []
  private readonly fire: THREE.ShaderMaterial
  private readonly hearths: readonly { x: number; y: number; z: number }[]
  private wait = 0
  private turn = 0

  constructor(plan: readonly Pitch[], faction: FactionId, ground: (x: number, z: number) => number) {
    this.group.name = 'siege-war-camp'
    const dyes = DYES[faction]
    const canvas: THREE.BufferGeometry[] = []
    const timber: THREE.BufferGeometry[] = []
    const flames: THREE.BufferGeometry[] = []
    for (const p of plan) {
      const y = ground(p.x, p.z)
      const kit = build(p.kind, dyes, p.seed)
      for (const g of [...kit.canvas, ...kit.timber]) g.rotateY(p.yaw).translate(p.x, y, p.z)
      canvas.push(...kit.canvas)
      timber.push(...kit.timber)
      if (p.kind !== 'fire') continue
      for (let i = 0; i < 3; i++) {
        const g = new THREE.PlaneGeometry(HEARTH.wide, HEARTH.high).translate(0, HEARTH.high / 2 + HEARTH.y, 0).rotateY((i * Math.PI) / 3).translate(p.x, y, p.z)
        g.setAttribute('aSeed', new THREE.BufferAttribute(new Float32Array(4).fill((p.seed % 97) / 97 + i * 0.31), 1))
        flames.push(g)
      }
    }
    const size = 256
    const weave = new THREE.DataTexture(canvasBytes(size), size, size, THREE.RGBAFormat)
    weave.wrapS = weave.wrapT = THREE.RepeatWrapping
    weave.colorSpace = THREE.SRGBColorSpace
    weave.generateMipmaps = true
    weave.minFilter = THREE.LinearMipmapLinearFilter
    weave.magFilter = THREE.LinearFilter
    weave.anisotropy = 4
    weave.needsUpdate = true
    const cloth = new THREE.MeshStandardMaterial({ name: 'camp-canvas', vertexColors: true, map: weave, roughness: 0.93, metalness: 0, side: THREE.DoubleSide })
    const wood = woodLook(new THREE.MeshStandardMaterial({ name: 'camp-timber', vertexColors: true, roughness: 0.78 }))
    this.fire = flameMaterial()
    this.own.push(weave, cloth, wood, this.fire)
    this.add(canvas, cloth, 'camp-canvas')
    this.add(timber, wood, 'camp-timber')
    const f = this.add(flames, this.fire, 'camp-fires')
    if (f) {
      f.castShadow = f.receiveShadow = false
      f.renderOrder = 4
    }
    this.hearths = plan.filter((p) => p.kind === 'fire').map((p) => ({ x: p.x, y: ground(p.x, p.z) + 1.3, z: p.z }))
    this.group.updateMatrixWorld(true)
  }

  private add(parts: THREE.BufferGeometry[], mat: THREE.Material, name: string): THREE.Mesh | null {
    if (!parts.length) return null
    const m = new THREE.Mesh(join(parts), mat)
    m.name = name
    m.castShadow = m.receiveShadow = true
    m.matrixAutoUpdate = false
    this.own.push(m.geometry)
    this.group.add(m)
    return m
  }

  /** `eye`: smoke rises only where somebody is near enough to see it. */
  update(dt: number, eye: THREE.Vector3, smoke: Pick<FxBus, 'smoke'>): void {
    const t = this.fire.uniforms.uTime as { value: number }
    t.value = (t.value + dt) % 50
    if ((this.wait -= dt) > 0 || !this.hearths.length || !(dt > 0)) return
    this.wait = SMOKE.each / this.hearths.length
    const h = this.hearths[(this.turn = (this.turn + 1) % this.hearths.length)]
    const dx = h.x - eye.x
    const dz = h.z - eye.z
    if (dx * dx + dz * dz < SMOKE.seen * SMOKE.seen) smoke.smoke(h.x, h.y, h.z, 0.25, 0.95, 0.12, SMOKE.life, SMOKE.size, 0.85)
  }

  dispose(): void {
    this.group.removeFromParent()
    for (const o of this.own) o.dispose()
    this.own.length = 0
  }
}
