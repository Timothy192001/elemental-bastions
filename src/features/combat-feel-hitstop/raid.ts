// The raid on the walkable city ("Defend"), read from its own public state once a frame: whose health went down and by how
// much, who was stunned in the middle of a blow, how the hero stands. Nothing of the raid is wrapped or written.
import * as THREE from 'three'
import { toElement, type FactionId } from '../../bases/core/index.ts'
import { RAIDERS, type CityDefense } from '../../bases/integration/city-defense/index.ts'
import type { ElementId } from '../../game/elements.ts'
import type { Feel } from './feel.ts'
import { Row, TELL } from './rules.ts'

/** More raiders than this are never on the road at once (45 in the last wave, and the fallen). */
const SLOTS = 256
/** The hero's whole health (defense.ts `HERO.hp`), and a blow of it that staggers. */
const WHOLE = 100
const HARD = 24

interface Hero { x: number; y: number; z: number }

export class RaidReader {
  readonly raid: CityDefense
  readonly row = new Row()
  private readonly feel: Feel
  private readonly mine: ElementId
  private readonly theirs: ElementId
  /** by the raider's number: whose place it is, and how they stood a frame ago */
  private readonly ids = new Int32Array(SLOTS).fill(-1)
  private readonly hp = new Float32Array(SLOTS)
  private readonly stun = new Float32Array(SLOTS)
  private health: number
  private phase: string
  private readonly at = { x: 0, y: 0, z: 0 }
  private scene: THREE.Scene | null = null
  private before: THREE.Scene['onBeforeRender'] | null = null

  constructor(raid: CityDefense, faction: FactionId, feel: Feel) {
    this.raid = raid
    this.feel = feel
    this.mine = toElement(faction)
    this.theirs = toElement(RAIDERS[faction])
    this.health = raid.health
    this.phase = raid.raid.phase
    feel.camera = null
    this.listen()
  }

  /** No hook hands out the city's camera: the raid's scene is told of it with every picture. */
  private listen(): void {
    let top: THREE.Object3D = this.raid.group
    while (top.parent) top = top.parent
    if (!(top as THREE.Scene).isScene) return
    this.scene = top as THREE.Scene
    this.before = this.scene.onBeforeRender
    this.scene.onBeforeRender = this.seen
  }

  private readonly seen: THREE.Scene['onBeforeRender'] = (...args) => {
    this.before?.apply(this.scene!, args)
    if (this.scene && !this.feel.camera) this.feel.camera = args[2]
  }

  /** Where the hero is: private to the raid, so if it is gone one day only what is near them is no longer told apart. */
  private get hero(): Hero | null {
    return (this.raid as unknown as { hero?: Hero | null }).hero ?? null
  }

  update(dt: number): void {
    const { raid, feel, at, row } = this
    const { hero } = this
    const T = TELL.raid
    row.step(dt)
    const manning = !!raid.walls.manning
    let sum = 0
    let n = 0
    let most = 0
    let own = false
    let parried = false
    const lost = this.health - raid.health
    this.health = raid.health
    for (const r of raid.raid.raiders) {
      const i = r.id % SLOTS
      if (this.ids[i] !== r.id) {
        this.ids[i] = r.id
        this.hp[i] = r.hp
        this.stun[i] = r.stun
        continue
      }
      const took = this.hp[i] - r.hp
      const stunned = r.stun - this.stun[i]
      this.hp[i] = r.hp
      this.stun[i] = r.stun
      const far = hero ? Math.hypot(r.x - hero.x, r.z - hero.z) : Infinity
      if (took >= T.number) {
        // (what a blow took beyond their last breath is not told)
        sum += r.hp < 0 ? took + r.hp : took
        n++
        own ||= far < T.near
        if (took > most) {
          most = took
          at.x = r.x
          at.y = r.y + 1.7
          at.z = r.z
        }
      } else if (hero && took < 1 && lost < 1 && far < T.parryNear && r.since < T.parrySince && stunned > T.parryStun) {
        parried = true
        this.parry(hero, r.x, r.z)
      }
    }
    if (n) this.landed(sum, n, most, own, manning)
    if (parried) feel.hold('parry')
    if (lost > TELL.blow) this.struck(lost)
    // (a health made whole at once: they were struck down and carried inside)
    else if (lost < -WHOLE / 2) this.struck(HARD * 2)
    const { phase } = raid.raid
    if (phase !== this.phase && (phase === 'rest' || phase === 'held')) {
      // the wave is beaten
      const k = phase === 'held' ? 1 : 0.6
      feel.swell(this.mine, k)
    }
    this.phase = phase
  }

  private landed(sum: number, n: number, most: number, own: boolean, manning: boolean): void {
    const { feel, at } = this
    const heavy = most >= TELL.raid.heavy
    feel.damage(sum, n, heavy, at)
    if (!own) return
    if (heavy && !manning) feel.hold('heavy')
    const say = this.row.hit(n)
    if (say) feel.row(say, this.mine, at)
  }

  private parry(hero: Hero, x: number, z: number): void {
    const { feel } = this
    const s = { x: (hero.x + x) / 2, y: hero.y + 1.3, z: (hero.z + z) / 2 }
    feel.parry(this.mine, true, false, s)
    feel.word('parry', 'PARRY', feel.tint(this.mine), s)
  }

  private struck(lost: number): void {
    this.row.drop()
    this.feel.hurt(this.theirs, lost / HARD)
    if (lost >= HARD) this.feel.hold('heavy')
  }

  dispose(): void {
    const { scene } = this
    if (scene && scene.onBeforeRender === this.seen && this.before) scene.onBeforeRender = this.before
    this.feel.camera = null
  }
}
