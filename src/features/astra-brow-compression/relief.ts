import { DynamicDrawUsage, InstancedBufferAttribute, type BufferGeometry } from 'three'
import { ramp } from '../../game/motion-math.ts'
import type { HeroFace } from '../hero-facial-expressions/hero-face.ts'

type Skin = HeroFace['worn'][number]
const attribute = 'astraBrow'

// Find the most responsive patch on each inner brow in the measured skin
// morph. Calibrate against its travel on this sculpt, even when the first
// visible pose is already under load.
function anchor(skin: Skin, eye: number, sign: number) {
  const knit = skin.morphs.knit!
  let at = -1, travel = 0, drop = 0
  for (let i = 0; i < knit.verts.length; i++) {
    const k = knit.verts[i] * 3
    const x = sign * skin.base[k] * 1000, y = skin.base[k + 1] * 1000 - eye
    if (x < 9 || x > 21 || y < 13 || y > 22 || skin.base[k + 2] < 0.045) continue
    const span = -sign * knit.move[i * 3] * 1000
    if (span <= travel) continue
    at = k
    travel = span
    drop = knit.move[i * 3 + 1] * 1000
  }
  return travel > 1 ? { at, travel, drop } : null
}

type Anchor = NonNullable<ReturnType<typeof anchor>>

export class Relief {
  // One record per draw. A divisor of one reads record zero throughout
  // a non-instanced draw, including consecutive uses of one material.
  readonly signal = new InstancedBufferAttribute(new Float32Array(2), 2).setUsage(DynamicDrawUsage)
  private readonly levels = new Set<BufferGeometry>()

  private constructor(private readonly skin: Skin, private readonly eye: number,
    private readonly left: Anchor, private readonly right: Anchor) {}

  static fit(face: HeroFace): Relief | null {
    const skin = face['worn'].find(w => w.morphs.knit && w.morphs.lid && !Array.isArray(w.mesh.material)
      && w.mesh.material.userData.heroSkin)
    const eyes = face['worn'].find(w => w.morphs.yaw && !Array.isArray(w.mesh.material)
      && w.mesh.material.userData.heroEyes)
    if (!skin || !eyes) return null
    const g = eyes.mesh.geometry
    if (!g.boundingBox) g.computeBoundingBox()
    const eye = (g.boundingBox!.min.y + g.boundingBox!.max.y) * 500
    const left = anchor(skin, eye, -1), right = anchor(skin, eye, 1)
    return left && right ? new Relief(skin, eye, left, right) : null
  }

  sample(show: boolean): void {
    const skin = this.skin, g = skin.mesh.geometry
    if (g.attributes.position !== skin.own.position) return
    if (g.attributes[attribute] !== this.signal) {
      g.setAttribute(attribute, this.signal)
      this.levels.add(g)
    }
    const p = skin.own.position.array, base = skin.base, l = this.left, r = this.right
    // Change in separation rejects a common translation. Subtract the
    // usual descent of a knit to pick up the extra lift of a strained guard.
    const inward = ((p[l.at] - base[l.at]) - (p[r.at] - base[r.at])) * 1000 / (l.travel + r.travel)
    const dy = ((p[l.at + 1] - base[l.at + 1]) + (p[r.at + 1] - base[r.at + 1])) * 500
    const lift = dy - inward * (l.drop + r.drop) * 0.5
    const load = show ? ramp(inward, 0.37, 1.28) * (0.94 + 0.46 * ramp(lift, 0.1, 1.0)) : 0
    const strength = Math.fround(Math.min(1, load))
    const center = strength ? Math.fround(this.eye + 19 + dy * 0.55) : 0
    if (this.signal.array[0] === center && this.signal.array[1] === strength) return
    this.signal.setXY(0, center, strength)
    this.signal.needsUpdate = true
  }

  clear(): void {
    this.signal.setXY(0, 0, 0)
    this.signal.needsUpdate = true
    for (const g of this.levels) if (g.attributes[attribute] === this.signal) g.deleteAttribute(attribute)
    this.levels.clear()
  }
}
