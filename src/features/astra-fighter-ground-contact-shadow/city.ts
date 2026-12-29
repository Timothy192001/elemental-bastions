// The walkable Base (its own scene and renderer): the hero, measured from the bones of its boots the way game.ts measures a
// captain, and the townsfolk near the player, from the same blended pose the district writes into their instanced figures.
// The hero's crisp soles are hero-boot-grounding's; this adds the penumbra and the body's shade. The townsfolk had no
// contact of their own at all: they get a crisp sole too.
import * as THREE from 'three'
import type { BaseHero } from '../../bases/hero/index.ts'
import { FOOT, P, type Pose } from '../../bases/city-details/living-citizens/rig.ts'
import type { CityWorld } from '../../bases/integration/city-details/city.ts'
import { FOLK, Field, PROP_IN, SOLE_IN, YARD } from './field.ts'
import type { BaseCollider } from '../../bases/walker/collide.ts'
import { SHADE, heelLift, toeLift } from './rules.ts'

/** What a living-citizens figure keeps that is read here (it says nothing of its feet in public). */
interface Figure {
  away: boolean
  mind: { x: number; z: number; yaw: number }
  outfit: { breadth: number; height: number }
  shown: Pose
}
interface Folk {
  figures?: readonly Figure[]
  groundAt?: (x: number, z: number) => number
}
interface District {
  citizens?: Folk | null
  solids?: readonly BaseCollider[]
}

/** numbers a footprint keeps: middle x, z, long way dx, dz, half width, half length */
const FOOT_N = 6

/** A townsperson's foot (rig.ts, poses.ts): the ankle 0.085 over the ground on a flat foot, the ball 0.12 ahead of it and
 *  0.065 under it, in the figure's own units; a positive pitch tips the toes down. */
const FOLK_FOOT = { ankle: 0.085, ball: 0.02, ahead: 0.12, under: 0.065 }
/** the hero's boots are a little broader than a field captain's (hero-boot-grounding's soles are 1.16) */
const HERO_SIZE = 1.1
/** a step or a rampart's edge between the samples: no one plane can lie on that */
const STEEP = 0.6

const _a = new THREE.Vector3()
const _b = new THREE.Vector3()

function flat(): number {
  return 0
}

export class Yard {
  readonly world: CityWorld
  readonly field: Field
  hero: BaseHero | null = null
  /** the props' footprints, made again only when the district's solids change */
  private feet = new Float64Array(0)
  private footN = 0
  private footOf: readonly BaseCollider[] | null = null
  private footLen = -1

  constructor(world: CityWorld, name: string) {
    this.world = world
    this.field = new Field(world.scene, name)
  }

  /** After the city's own frame. `x, z`: the player, who is also the eye the shortlist is kept round. */
  frame(x: number, z: number): void {
    const { field, world } = this
    // the Base draws its sun's shadows at medium and high
    field.budget(world.quality, world.quality !== 'low')
    field.look(x, z)
    const hero = this.hero
    if (hero && hero.root.visible && hero.state.alive && !hero.captain.animator.lite && this.inScene(hero.root)) this.heroFrame(hero)
    const districts = world['districts'] as Record<string, District | undefined> | undefined
    const district = districts?.[world['current'] as string]
    const folk = district?.citizens
    const list = folk?.figures
    if (list) {
      const ground = typeof folk.groundAt === 'function' ? folk.groundAt : flat
      for (let i = 0; i < list.length; i++) this.folkFrame(list[i], ground, x, z)
    }
    const solids = district?.solids
    if (solids) this.propFrame(solids, x, z)
    field.finish()
  }

  /** Footprints of what is small and stands on the ground, from the walker's solids (boxes, and polygons along their first
   *  side); a house, a wall or a flat paving piece is left out. Made once for a list, not in a frame. */
  private measure(solids: readonly BaseCollider[]): void {
    const P = SHADE.prop
    const feet = new Float64Array(solids.length * FOOT_N)
    let n = 0
    for (const c of solids) {
      if (c.height === undefined || c.height < P.low) continue
      let cx: number
      let cz: number
      let dx: number
      let dz: number
      let half: number
      let long: number
      if (c.kind === 'box') {
        const w = c.maxX - c.minX
        const d = c.maxZ - c.minZ
        cx = (c.minX + c.maxX) * 0.5
        cz = (c.minZ + c.maxZ) * 0.5
        const alongZ = d >= w
        dx = alongZ ? 0 : 1
        dz = alongZ ? 1 : 0
        half = (alongZ ? w : d) * 0.5
        long = (alongZ ? d : w) * 0.5
      } else {
        const pts = c.points
        if (pts.length < 3) continue
        let ux = pts[1][0] - pts[0][0]
        let uz = pts[1][1] - pts[0][1]
        const l = Math.sqrt(ux * ux + uz * uz)
        if (l < 1e-4) continue
        ux /= l
        uz /= l
        let a0 = Infinity
        let a1 = -Infinity
        let b0 = Infinity
        let b1 = -Infinity
        for (const [px, pz] of pts) {
          const a = px * ux + pz * uz
          const b = px * uz - pz * ux
          a0 = Math.min(a0, a)
          a1 = Math.max(a1, a)
          b0 = Math.min(b0, b)
          b1 = Math.max(b1, b)
        }
        const am = (a0 + a1) * 0.5
        const bm = (b0 + b1) * 0.5
        cx = am * ux + bm * uz
        cz = am * uz - bm * ux
        const ha = (a1 - a0) * 0.5
        const hb = (b1 - b0) * 0.5
        const alongU = ha >= hb
        dx = alongU ? ux : uz
        dz = alongU ? uz : -ux
        half = alongU ? hb : ha
        long = alongU ? ha : hb
      }
      if (long * 2 > P.most || half < 0.04) continue
      const o = n++ * FOOT_N
      feet[o] = cx
      feet[o + 1] = cz
      feet[o + 2] = dx
      feet[o + 3] = dz
      feet[o + 4] = half
      feet[o + 5] = long
    }
    this.feet = feet
    this.footN = n
    this.footOf = solids
    this.footLen = solids.length
  }

  private propFrame(solids: readonly BaseCollider[], x: number, z: number): void {
    if (solids !== this.footOf || solids.length !== this.footLen) this.measure(solids)
    const ground = this.world.floor.drawn
    const reach = SHADE.prop.reach
    const v = this.feet
    const I = PROP_IN
    for (let i = 0; i < this.footN; i++) {
      const o = i * FOOT_N
      const px = v[o]
      const pz = v[o + 1]
      const ex = px - x
      const ez = pz - z
      if (ex * ex + ez * ez >= reach * reach) continue
      const sx = (ground(px + 0.4, pz) - ground(px - 0.4, pz)) * 1.25
      const sz = (ground(px, pz + 0.4) - ground(px, pz - 0.4)) * 1.25
      if (sx > STEEP || sx < -STEEP || sz > STEEP || sz < -STEEP) continue
      I[0] = px
      I[1] = pz
      I[2] = ground(px, pz)
      I[3] = sx
      I[4] = sz
      I[5] = v[o + 2]
      I[6] = v[o + 3]
      I[7] = v[o + 4]
      I[8] = v[o + 5]
      this.field.prop()
    }
  }

  private inScene(o: THREE.Object3D): boolean {
    const scene = this.world.scene
    for (let p = o.parent, k = 0; p && k < 6; p = p.parent, k++) if (p === scene) return true
    return false
  }

  private heroFrame(hero: BaseHero): void {
    const boots = hero.captain.animator.touching().boots
    if (boots.length !== 2) return
    const ground = hero.state.groundAt ?? this.world.floor.drawn
    const hx = hero.root.matrixWorld.elements[12]
    const hz = hero.root.matrixWorld.elements[14]
    const sx = (ground(hx + 0.25, hz) - ground(hx - 0.25, hz)) * 2
    const sz = (ground(hx, hz + 0.25) - ground(hx, hz - 0.25)) * 2
    if (sx > STEEP || sx < -STEEP || sz > STEEP || sz < -STEEP) return
    const p = this.field.next
    p.open(hx, hz, HERO_SIZE, YARD, true)
    p.slope(sx, sz)
    for (let i = 0; i < 2; i++) {
      _a.setFromMatrixPosition(boots[i].foot.matrixWorld)
      _b.setFromMatrixPosition(boots[i].ball.matrixWorld)
      const ga = ground(_a.x, _a.z)
      const gb = ground(_b.x, _b.z)
      const I = SOLE_IN
      I[0] = _a.x
      I[1] = _a.z
      I[2] = _b.x
      I[3] = _b.z
      I[4] = ga
      I[5] = gb
      I[6] = heelLift(_a.y - ga, 1)
      I[7] = toeLift(_b.y - gb, 1)
      I[8] = HERO_SIZE
      p.sole()!.read()
    }
    // the hero is always kept first
    this.field.take(true)
  }

  private folkFrame(f: Figure, ground: (x: number, z: number) => number, x: number, z: number): void {
    const m = f.mind
    const ex = m.x - x
    const ez = m.z - z
    if (f.away || ex * ex + ez * ez >= 256) return
    const h = f.outfit.height
    const w = f.outfit.breadth
    const c = Math.cos(m.yaw)
    const s = Math.sin(m.yaw)
    const g = ground(m.x, m.z)
    const p = this.field.next
    p.open(m.x, m.z, h, FOLK, true)
    const pose = f.shown
    const F = FOLK_FOOT
    for (let j = 0; j < 2; j++) {
      const k = j === 0 ? P.fL : P.fR
      const pitch = pose[k + FOOT.pitch]
      const yaw = m.yaw + pose[k + FOOT.yaw]
      const across = pose[k] * w
      const forward = pose[k + FOOT.z] * h
      const ax = m.x + c * across + s * forward
      const az = m.z - s * across + c * forward
      const cp = Math.cos(pitch)
      const sp = Math.sin(pitch)
      const ahead = (F.ahead * cp - F.under * sp) * h
      const ux = Math.sin(yaw)
      const uz = Math.cos(yaw)
      const ankle = pose[k + FOOT.y]
      const ball = ankle - F.under * cp - F.ahead * sp
      const I = SOLE_IN
      I[0] = ax
      I[1] = az
      I[2] = ax + ux * ahead
      I[3] = az + uz * ahead
      I[4] = g
      I[5] = g
      I[6] = (ankle - F.ankle) * h
      I[7] = (ball - F.ball) * h
      I[8] = h
      p.sole()!.read()
    }
    this.field.take()
  }
}
