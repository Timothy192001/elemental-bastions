// A one-on-one match (Duel, Trial, Trial 2), read through the game's hooks. The game has a feel of its own there: it holds
// the world on the player's blows, writes the numbers, PARRY and the hits in a row. None of that is said twice. This adds
// what it leaves out: a hold where it makes none (a foe's parry, a blow swallowed by the one before), a flash at every
// parry, the foe's element at the edge, COUNTER, and the player's own element while awakened.
import type { ElementId } from '../../game/elements.ts'
import { heightAt } from '../../game/terrain.ts'
import type { FeatureContext } from '../types.ts'
import type { Feel } from './feel.ts'
import { TELL, weightOf } from './rules.ts'

interface Side { id: number; x: number; z: number; hp: number; alive: boolean }
interface DuelInfo { active: boolean; phase?: string; player?: Side; foe?: Side & { maxHp: number } }

const DUELS: ReadonlySet<string> = new Set(['duel', 'trial', 'trial2'])
export const isDuel = (mode: string): boolean => DUELS.has(mode)

/** What costs the game more to tell is asked this often (s): parries while the two are apart, and the awakening. */
const SLOW = 0.2
const CLOSE = 8
/** the height a blow lands at (m) */
const CHEST = 1.3

export class DuelReader {
  private readonly ctx: FeatureContext
  private readonly feel: Feel
  private foeId = -1
  private foeEl: ElementId = 'earth'
  private myHp = 0
  private foeHp = 0
  /** the game's counters as they last stood; -1: not looked at yet */
  private struck = -1
  private parried = -1
  private perfectAt = -1
  private slow = 0
  private sinceParry = 99
  private readonly at = { x: 0, y: 0, z: 0 }

  constructor(ctx: FeatureContext, feel: Feel) {
    this.ctx = ctx
    this.feel = feel
    feel.camera = ctx.camera
  }

  /** Once a frame while the match runs. */
  update(dt: number): void {
    const d = this.ctx.hook<DuelInfo>('duelInfo')
    const { player: me, foe } = d
    if (!d.active || !me || !foe) return
    if (foe.id !== this.foeId) this.meet(me, foe)
    this.sinceParry += dt
    this.slow -= dt
    const often = this.slow <= 0
    if (often) this.slow = SLOW

    const dealt = this.foeHp - foe.hp
    const taken = this.myHp - me.hp
    this.foeHp = foe.hp
    this.myHp = me.hp
    // (in a team fight the duel's own foe is off the field, and every parry is told of as it happens: a hold that comes
    // a fifth of a second after the blow is a hitch)
    const dx = me.x - foe.x
    const dz = me.z - foe.z
    if (often || !foe.alive || dx * dx + dz * dz < CLOSE * CLOSE) this.guards(me, foe)
    if (dealt > TELL.blow) this.landed(dealt, foe)
    if (taken > TELL.blow) this.taken(taken)
    // (Trial 2 has no awakening)
    if (often && this.ctx.mode !== 'trial2') this.feel.awakened(me.alive && this.ctx.hook<{ awakened: boolean }>('awakenInfo').awakened, this.ctx.element)
  }

  private meet(me: Side, foe: Side): void {
    this.foeId = foe.id
    this.foeEl = this.ctx.hook<{ id: number; f: ElementId }[]>('fighterSpots').find((f) => f.id === foe.id)?.f ?? this.ctx.element
    this.myHp = me.hp
    this.foeHp = foe.hp
    this.struck = this.parried = this.perfectAt = -1
    this.sinceParry = 99
  }

  private spot(x: number, z: number, up: number) {
    this.at.x = x
    this.at.z = z
    this.at.y = heightAt(x, z) + up
    return this.at
  }

  /** Seconds the game's own hold still has. */
  private get own(): number {
    return this.ctx.hook<{ feel: { stop: number } }>('punchInfo').feel.stop
  }

  private landed(lost: number, foe: Side & { maxHp: number }): void {
    if (weightOf(lost, foe.maxHp) >= 1) this.feel.hold('heavy', this.own)
    if (this.sinceParry > TELL.counter) return
    this.sinceParry = 99
    this.feel.word('parry', 'COUNTER', 0xffd76a, this.spot(foe.x, foe.z, CHEST))
  }

  private taken(lost: number): void {
    const most = this.ctx.player()?.maxHp ?? 0
    const w = weightOf(lost, most)
    this.feel.hurt(this.foeEl, w)
    if (w >= 1) this.feel.hold('heavy', this.own)
  }

  /** A blow met a guard: the game counts its sounds, and only a parry between these two has this one. */
  private guards(me: Side, foe: Side): void {
    const { ctx } = this
    const { struck } = ctx.hook<{ made: { struck: number } }>('guardInfo').made
    if (struck === this.struck) return
    this.struck = struck
    const n = ctx.hook<{ sounds: Record<string, number> }>('mixInfo').sounds['hit:parried/me'] ?? 0
    const was = this.parried
    this.parried = n
    let by = -1
    let at = Math.max(0, this.perfectAt)
    for (const e of ctx.hook<{ last: { t: number; kind: string; by: number }[] }>('fightInfo').last) {
      if (e.kind !== 'perfect-parry' || e.t <= at) continue
      at = e.t
      by = e.by
    }
    const first = this.perfectAt < 0
    this.perfectAt = at
    if (first || was < 0 || n <= was) return
    const perfect = by >= 0
    const mine = perfect ? by === me.id : this.mine(me, foe)
    const who = mine ? me : foe
    const to = mine ? foe : me
    // (between the two, nearer the one who caught it)
    const far = Math.hypot(to.x - who.x, to.z - who.z) || 1
    const k = Math.min(0.5, 0.7 / far)
    if (mine) this.sinceParry = 0
    this.feel.parry(mine ? ctx.element : this.foeEl, mine, perfect, this.spot(who.x + (to.x - who.x) * k, who.z + (to.z - who.z) * k, CHEST))
    this.feel.hold(perfect ? 'perfect' : 'parry', this.own)
  }

  /** Whose parry it was: whoever struck is held in it; a shot holds nobody, so then by whose guard is up. */
  private mine(me: Side, foe: Side): boolean {
    const { ctx } = this
    if (ctx.mode === 'trial2') return !!ctx.hook<{ me?: { guard?: boolean } | null }>('trial2Info').me?.guard
    const stun = (id: number): number => ctx.hook<{ stunT: number } | null>('unit', id)?.stunT ?? 0
    const a = stun(me.id)
    const b = stun(foe.id)
    return a === b ? !!ctx.hook<{ player: { blocking?: boolean } | null }>('snapshot').player?.blocking : b > a
  }
}

