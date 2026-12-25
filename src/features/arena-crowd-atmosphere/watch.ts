// Reads the duel that is on through the game's own hooks, and says what the crowd has to know: a big blow, a round won, a
// round begun. Nothing of the game is written to or wrapped. (Not `combatInfo` / `combatLog`: those switch its lab on.)
import { toFaction, type FactionId } from '../../bases/core/index.ts'
import { HOLD, chargeNow } from '../../game/hold-charge.ts'
import type { FeatureContext } from '../types.ts'
import { BLOW, bigness, isHeavy } from './rules.ts'
import { TeamWatch, type Spot } from './teams.ts'

export interface Side { id: number; x: number; z: number; hp: number }
interface DuelNow { active: boolean; phase?: string; round?: number; wins?: readonly [number, number]; player?: Side; foe?: Side & { maxHp: number } }
interface FightEvent { t: number; kind: string; by: number }

export interface Told {
  /** `by` struck `on` at (x, z) along the unit vector (dx, dz) */
  blow(by: FactionId, on: FactionId, big: number, x: number, z: number, dx: number, dz: number): void
  /** null: a draw. (x, z): where the one who lost it stands or lies */
  round(won: FactionId | null, lost: FactionId | null, ko: boolean, x: number, z: number): void
  start(): void
  /** the player's charged move goes off where they stand, whether it strikes anybody or not */
  slam(charge: number, x: number, z: number): void
}

export class DuelWatch {
  private readonly ctx: FeatureContext
  private readonly told: Told
  private me = -1
  private foe = -1
  private mine: FactionId = 'stone'
  private theirs: FactionId = 'stone'
  private myHp = 0
  private foeHp = 0
  private wins: [number, number] = [0, 0]
  private phase = ''
  private wait = 0
  private t = 0
  /** the last happening of the fight's log that was seen, and when either last began a heavy move */
  private seen: FightEvent | null = null
  private myHeavy = -99
  private foeHeavy = -99
  /** the player's charged throws and blows that were seen, and the last one's charge with when it was thrown */
  private throws = 0
  private blows = 0
  private charge = 0
  private thrownAt = -99
  /** set while others than the duel's two are about */
  private team: TeamWatch | null = null

  constructor(ctx: FeatureContext, told: Told) {
    this.ctx = ctx
    this.told = told
  }

  update(dt: number): void {
    this.t += dt
    if ((this.wait -= dt) > 0) return
    this.wait = BLOW.every
    const d = this.ctx.hook<DuelNow>('duelInfo')
    const { player: me, foe } = d
    if (!d.active || !me || !foe || !d.wins) return
    if (me.id !== this.me || foe.id !== this.foe) return this.meet(d, me, foe)
    this.heavies()
    this.charges(me)
    const held = this.t - this.thrownAt < BLOW.heavyFor ? this.charge : 0
    const spots = this.ctx.hook<Spot[]>('fighterSpots')
    if (!this.team && spots.some((s) => s.id !== foe.id)) this.team = new TeamWatch(this.ctx, this.told, this.mine, this.theirs)
    if (this.team) return this.team.update(me, spots, held, d.wins)
    const dealt = this.foeHp - foe.hp
    const taken = this.myHp - me.hp
    this.foeHp = foe.hp
    this.myHp = me.hp
    if (dealt > 0) this.struck(this.mine, this.theirs, me, foe, dealt / foe.maxHp, this.myHeavy, held)
    if (taken > 0) this.struck(this.theirs, this.mine, foe, me, taken / (this.ctx.player()?.maxHp || foe.maxHp), this.foeHeavy)
    const [w, l] = d.wins
    const phase = d.phase ?? ''
    if (phase !== this.phase) {
      // (told by the round's end, not by the marks: a draw that would end the match takes one back from both)
      if (this.phase === 'fight' && phase === 'outro') {
        const won = w > this.wins[0]
        const lost = l > this.wins[1]
        const ko = me.hp <= 0 || foe.hp <= 0
        if (won && !lost) this.told.round(this.mine, this.theirs, ko, foe.x, foe.z)
        else if (lost && !won) this.told.round(this.theirs, this.mine, ko, me.x, me.z)
        else this.told.round(null, null, ko, (me.x + foe.x) / 2, (me.z + foe.z) / 2)
      } else if (phase === 'fight') this.told.start()
      this.phase = phase
    }
    this.wins = [w, l]
  }

  /** Two fighters not seen before: a match has begun, or a rematch. */
  private meet(d: DuelNow, me: Side, foe: Side): void {
    this.me = me.id
    this.foe = foe.id
    this.myHp = me.hp
    this.foeHp = foe.hp
    this.wins = [d.wins![0], d.wins![1]]
    this.phase = d.phase ?? ''
    this.mine = toFaction(this.ctx.element)
    this.theirs = toFaction(this.ctx.hook<Spot[]>('fighterSpots').find((f) => f.id === foe.id)?.f ?? this.ctx.element)
    this.team = null
    this.seen = null
    this.throws = chargeNow.match.throws
    this.blows = chargeNow.match.blows
    this.thrownAt = -99
    this.myHeavy = this.foeHeavy = -99
  }

  /** The player's held button (src/game/hold-charge.ts; the computer's fighters do not charge). */
  private charges(me: Side): void {
    const { throws, blows, thrown } = chargeNow.match
    if (throws !== this.throws) {
      this.throws = throws
      this.charge = thrown
      this.thrownAt = this.t
    }
    if (blows === this.blows) return
    this.blows = blows
    if (this.charge >= HOLD.shock) this.told.slam(this.charge, me.x, me.z)
  }

  /** Has either begun a heavy, charged or surging move? The log's last five are handed out, the newest at the end. */
  private heavies(): void {
    const { last } = this.ctx.hook<{ last: readonly FightEvent[] }>('fightInfo')
    for (let i = last.length - 1; i >= 0 && last[i] !== this.seen; i--) {
      if (!isHeavy(last[i].kind)) continue
      if (last[i].by === this.me) this.myHeavy = this.t
      else if (last[i].by === this.foe) this.foeHeavy = this.t
    }
    this.seen = last[last.length - 1] ?? null
  }

  private struck(by: FactionId, on: FactionId, from: Side, at: Side, share: number, heavy: number, charge = 0): void {
    const big = bigness(share, this.t - heavy < BLOW.heavyFor, charge)
    if (!big) return
    const far = Math.hypot(at.x - from.x, at.z - from.z) || 1
    this.told.blow(by, on, big, at.x, at.z, (at.x - from.x) / far, (at.z - from.z) / far)
  }
}
