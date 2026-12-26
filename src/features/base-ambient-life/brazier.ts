// A tinker's brazier at the end of the small market: an iron bowl of live coals on three legs, with a breath of sparks off
// it. One mesh on one material, and the smithy's own sparks (living-city.ts), whose shader the city has already.
import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { makeRng, type Rng } from '../../bases/core/index.ts'
import { ForgeSparks } from '../../bases/integration/city-details/living-city.ts'
import type { BaseCollider } from '../../bases/walker/index.ts'
import { BRAZIER, type Quality, type Spot } from './rules.ts'

const IRON = 0x2b2826
const EMBER = 0xc8431a

/** Colour and glow in one attribute each, so iron and coals are one draw call. */
function part(g: THREE.BufferGeometry, colour: number, glow: number, shade = 1): THREE.BufferGeometry {
  const plain = g.index ? g.toNonIndexed() : g
  if (plain !== g) g.dispose()
  plain.deleteAttribute('uv')
  const c = new THREE.Color(colour).multiplyScalar(shade)
  const n = plain.attributes.position.count
  const colours = new Float32Array(n * 3)
  for (let i = 0; i < n; i++) colours.set([c.r, c.g, c.b], i * 3)
  plain.setAttribute('color', new THREE.BufferAttribute(colours, 3))
  plain.setAttribute('aGlow', new THREE.BufferAttribute(new Float32Array(n).fill(glow), 1))
  return plain
}

function shape(rnd: Rng): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = []
  const bowl = [[0.1, 0.6], [0.26, 0.66], [0.36, 0.8], [0.38, 0.9], [0.34, 0.9], [0.31, 0.82]].map(([x, y]) => new THREE.Vector2(x, y))
  parts.push(part(new THREE.LatheGeometry(bowl, 14), IRON, 0))
  for (let i = 0; i < 3; i++) {
    const leg = new THREE.CylinderGeometry(0.022, 0.028, 0.88, 5).rotateX(-0.2).translate(0, 0.42, 0.27).rotateY((i * Math.PI * 2) / 3)
    parts.push(part(leg, IRON, 0, 0.8))
  }
  parts.push(part(new THREE.TorusGeometry(0.27, 0.016, 5, 14).rotateX(Math.PI / 2).translate(0, 0.3, 0), IRON, 0, 0.9))
  parts.push(part(new THREE.CircleGeometry(0.33, 12).rotateX(-Math.PI / 2).translate(0, 0.83, 0), EMBER, 0.75, 0.5))
  for (let i = 0; i < 13; i++) {
    const a = i * 2.4
    const r = 0.27 * Math.sqrt(i / 13)
    const coal = new THREE.IcosahedronGeometry(0.055 + rnd() * 0.025, 0).rotateX(rnd() * 3).rotateY(rnd() * 3)
    parts.push(part(coal.translate(Math.cos(a) * r, 0.86 + rnd() * 0.03, Math.sin(a) * r), EMBER, rnd() < 0.35 ? 0.15 : 0.9, 0.35 + rnd() * 0.4))
  }
  const whole = mergeGeometries(parts)
  for (const p of parts) p.dispose()
  if (!whole) throw new Error('base ambient life: the brazier could not be joined')
  return whole
}

export class Brazier {
  readonly group = new THREE.Group()
  readonly sparks: ForgeSparks
  readonly solid: BaseCollider
  private readonly body: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>
  private readonly rnd: Rng
  private wait: number = BRAZIER.crackle[0]

  constructor(at: Spot, quality: Quality, seed: number, shadows: boolean) {
    this.rnd = makeRng(seed + 7331)
    const iron = new THREE.MeshStandardMaterial({ name: 'ambient-brazier', vertexColors: true, roughness: 0.72, metalness: 0.35 })
    iron.onBeforeCompile = (s) => {
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float aGlow;\nvarying float vGlow;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvGlow = aGlow;')
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vGlow;')
        .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += vec3(0.62, 0.085, 0.008) * vGlow;')
    }
    iron.customProgramCacheKey = () => 'eb-ambient-brazier'
    this.body = new THREE.Mesh(shape(this.rnd), iron)
    this.body.name = 'ambient-brazier'
    this.body.position.set(at.x, 0, at.z)
    this.body.castShadow = this.body.receiveShadow = shadows
    this.sparks = new ForgeSparks(BRAZIER.sparks[quality], { x: at.x, y: BRAZIER.coals, z: at.z }, seed + 13)
    this.group.name = 'base-ambient-life'
    this.group.add(this.body, this.sparks.mesh)
    const r = BRAZIER.radius
    this.solid = { kind: 'box', minX: at.x - r, maxX: at.x + r, minZ: at.z - r, maxZ: at.z + r, height: BRAZIER.height }
  }

  /** `pace`: under 1 for Reduce motion, and then the coals do not crackle. */
  update(dt: number, pace: number): void {
    this.sparks.update(dt * pace)
    if (pace < 1 || (this.wait -= dt) > 0) return
    const [from, to] = BRAZIER.crackle
    this.wait = from + this.rnd() * (to - from)
    const { x, z } = this.body.position
    this.sparks.strike(x, BRAZIER.coals, z)
  }

  dispose(): void {
    this.sparks.dispose()
    this.body.geometry.dispose()
    this.body.material.dispose()
    this.group.removeFromParent()
  }
}
