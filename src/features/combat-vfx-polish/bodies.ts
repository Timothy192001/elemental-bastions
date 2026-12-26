// Whose limbs trail: in a match every full body but the player's (theirs trails already: faction-weapon-trails), met where it
// is posed; in a base siege the striking hand of the soldiers and champions near the hero, read off the crowd's own frames.
import * as THREE from 'three'
import { toFaction, type FactionId } from '../../bases/core/index.ts'
import type { Stage3 } from '../../bases/integration/stage3/index.ts'
import type { CaptainState } from '../../game/captain.ts'
import type { Crowd } from '../../game/crowd.ts'
import type { ElementId } from '../../game/elements.ts'
import { GATE, LOOK, doing, strengthOf } from './rules.ts'
import { BODIES, HANDS, LIMBS, TRAIL, handTrack, type Trails } from './trails.ts'

/** Joints of the shared skeleton, a point between two of them each: hands at the knuckles, feet at the ball. */
const JOINTS = ['middle_01_l', 'middle_01_r', 'ball_l', 'ball_r'] as const
/** Further from the player than this nobody trails (m). */
export const FAR = 24
const NEAR = 15
/** seconds without being posed until a body gives its place away */
const AWAY = 0.3
/** m/s of a soldier's fist, on the frames of the crowd */
const FIST = 1.2

interface Body {
  root: THREE.Object3D | null
  joints: readonly THREE.Object3D[] | null
  look: number
  cast: number
  away: number
  fresh: boolean
  readonly at: THREE.Vector3
  /** each limb's last place, against the body */
  readonly was: Float32Array
}

const _p = new THREE.Vector3()

export class Limbs {
  private readonly trails: Trails
  private readonly known = new WeakMap<THREE.Object3D, readonly THREE.Object3D[] | null>()
  private readonly bodies: readonly Body[] = Array.from({ length: BODIES }, () => ({ root: null, joints: null, look: 0, cast: 0, away: 0, fresh: true, at: new THREE.Vector3(), was: new Float32Array(LIMBS * 3) }))
  private readonly keys = new Int32Array(HANDS)
  private readonly fists = new Float32Array(HANDS * 3)
  /** the list of a siege's figures: it fills the same one again each time it draws */
  private siege: Stage3['match'] | null = null
  private figures: ReturnType<Stage3['match']['figures']> = []

  constructor(trails: Trails) {
    this.trails = trails
  }

  clear(): void {
    for (const b of this.bodies) b.root = b.joints = null
    this.keys.fill(0)
    this.siege = null
    this.figures = []
    this.trails.clear()
  }

  step(dt: number): void {
    for (let i = 0; i < BODIES; i++) {
      const b = this.bodies[i]
      if (b.root && (b.away += dt) > AWAY) b.root = b.joints = null
    }
  }

  private jointsOf(root: THREE.Object3D): readonly THREE.Object3D[] | null {
    let j = this.known.get(root)
    if (j === undefined) {
      const found = JOINTS.map((n) => root.getObjectByName(n))
      this.known.set(root, (j = found.every(Boolean) ? (found as THREE.Object3D[]) : null))
    }
    return j
  }

  /** The place of `root`, or -1. */
  private placeOf(root: THREE.Object3D | null): number {
    for (let i = 0; i < BODIES; i++) if (this.bodies[i].root === root) return i
    return -1
  }

  /** The body `root` has just been posed; it stands at `at`. `faction` is only asked when it takes a place. */
  posed(root: THREE.Object3D, at: THREE.Vector3, dt: number, s: CaptainState, faction: (x: number, z: number) => FactionId | null): void {
    const { trails } = this
    let i = this.placeOf(root)
    const casts = !!s.cast
    if (i < 0) {
      // (a place is only given to whoever is fighting)
      if (doing(s, casts ? 1 : 0) < 1 && s.foeDist > 6) return
      i = this.placeOf(null)
      const joints = i < 0 ? null : this.jointsOf(root)
      const f = joints && faction(at.x, at.z)
      if (!joints || !f) return
      Object.assign(this.bodies[i], { root, joints, look: LOOK[f], cast: 0, fresh: true })
      for (let l = 0; l < LIMBS; l++) trails.drop(i * LIMBS + l)
    }
    const b = this.bodies[i]
    b.away = 0
    b.cast = casts ? s.castLead + GATE.after : Math.max(0, b.cast - dt)
    const what = doing(s, b.cast)
    if (what < 0) b.cast = 0
    for (let l = 0; l < LIMBS; l++) {
      const j = b.joints![l]
      j.updateWorldMatrix(true, false)
      _p.setFromMatrixPosition(j.matrixWorld)
      const x = _p.x - at.x
      const y = _p.y - at.y
      const z = _p.z - at.z
      const o = l * 3
      const speed = b.fresh ? 0 : Math.sqrt((x - b.was[o]) ** 2 + (y - b.was[o + 1]) ** 2 + (z - b.was[o + 2]) ** 2) / dt
      b.was[o] = x
      b.was[o + 1] = y
      b.was[o + 2] = z
      const { now } = trails
      now[0] = _p.x
      now[1] = _p.y
      now[2] = _p.z
      now[3] = strengthOf(what, speed, l > 1)
      now[4] = l > 1 ? TRAIL.foot : TRAIL.hand
      trails.put(i * LIMBS + l, b.look)
    }
    b.fresh = false
  }

  /** A base siege has just been drawn. */
  soldiers(stage: Stage3, crowd: Crowd, dt: number, heightAt: (x: number, z: number) => number): void {
    const { match } = stage
    if (this.siege !== match) {
      this.siege = match
      this.figures = match.figures()
    }
    const { hero } = match
    if (!hero || stage.cutscene || !(dt > 0)) return
    for (let k = 0; k < this.figures.length; k++) {
      const f = this.figures[k]
      if (!f.alive || f.swing < 0 || f.swing > 0.6 || f.role === 'ranged' || Math.abs(f.x - hero.x) > NEAR || Math.abs(f.z - hero.z) > NEAR) continue
      const el = ELEMENT[f.side === 'attacker' ? match.o.attacker : match.o.defender]
      const grips = crowd.grips(el)
      const long = crowd.clipLengths(el)?.punch
      if (!grips || !long) continue
      let i = this.keys.indexOf(f.key)
      const fresh = i < 0
      if (fresh) {
        for (i = 0; i < HANDS && this.keys[i] && trailing(this.trails, i); i++);
        if (i === HANDS) continue
        this.keys[i] = f.key
        this.trails.drop(handTrack(i))
      }
      const g = crowd.gripAt(el, 'punch', Math.min(1, f.swing / 0.6) * long, 0)
      if (g < 0) continue
      const s = f.scale
      const c = Math.cos(f.yaw)
      const n = Math.sin(f.yaw)
      const gx = grips[g + 12] * s
      const gy = grips[g + 13] * s
      const gz = grips[g + 14] * s
      const o = i * 3
      const far = Math.sqrt((gx - this.fists[o]) ** 2 + (gy - this.fists[o + 1]) ** 2 + (gz - this.fists[o + 2]) ** 2)
      this.fists[o] = gx
      this.fists[o + 1] = gy
      this.fists[o + 2] = gz
      // (the crowd's frames come 20 times a second: on those between them the hand stands still)
      if (!fresh && far < 1e-4) continue
      const { now } = this.trails
      now[0] = f.x + gx * c + gz * n
      now[1] = heightAt(f.x, f.z) + f.lift + gy
      now[2] = f.z - gx * n + gz * c
      now[3] = fresh ? 0 : Math.min(1, (far * 20) / FIST) * (f.key < 0 ? 1 : 0.7)
      now[4] = TRAIL.hand * s
      this.trails.put(handTrack(i), LOOK[f.side === 'attacker' ? match.o.attacker : match.o.defender])
    }
  }
}

const ELEMENT: Readonly<Record<FactionId, ElementId>> = { stone: 'earth', tide: 'water', flame: 'fire', gale: 'air' }
const trailing = (t: Trails, i: number): boolean => t.shows(handTrack(i))

/** Who stands at (x, z), by the game's list of everybody but the player. */
export function factionAt(spots: readonly { f: ElementId; x: number; z: number }[], x: number, z: number): FactionId | null {
  let best = 1
  let f: ElementId | null = null
  for (const s of spots) {
    const d = Math.hypot(s.x - x, s.z - z)
    if (d < best) {
      best = d
      f = s.f
    }
  }
  return f && toFaction(f)
}
