// One team duel from its first frame to its end screen.
import { BOT_COMBAT } from '../../game/bot-combat.ts'
import { DIFFICULTY_ORDER, type Difficulty } from '../../game/bot-skill.ts'
import { BRAIN } from '../../game/brain.ts'
import { DUEL } from '../../game/duel.ts'
import { ELEMENTS, ORDER } from '../../game/elements.ts'
import { styledSkill } from '../../game/fight-style.ts'
import type { FeatureContext } from '../types.ts'
import { TeamHud, dressEnd } from './hud.ts'
import { Signs } from './signs.ts'
import { makeTeams, type Body, type Member, type Teams } from './roster.ts'
import { DODGES, MINDS, SIZE_TEXT, TEAM, lace, restAfter, standing, stepIn, stepOut, verdict, type TeamSize } from './rules.ts'

interface Snapshot { setup: { difficulty?: string; duel?: { dojo?: string | null } } }

type Table = Record<string, number>

/** The game's tables for the length of the fight. A captain who is not a rival plays at Medium whatever was picked
 *  (`levelOf`), so Medium is for now what was picked: for both sides alike. */
function tune(level: Difficulty): (() => void)[] {
  const as = (o: unknown): Table => o as Table
  const { perfectDodge } = BOT_COMBAT[level]
  return [
    lace(as(BRAIN), MINDS),
    lace(as(BOT_COMBAT.samurai), { ...BOT_COMBAT[level], perfectDodge: Math.max(DODGES, perfectDodge) }),
    // (nobody takes off to cross a ring of 22 m)
    ...ORDER.map((el) => lace(as(styledSkill('samurai', el)), { ...as(styledSkill(level, el)), flyChance: 0 })),
  ]
}

/** A push along (`x`, `z`), `len` long, brought up to `v` m/s and never past it. The game lets it die down by itself. */
function shove(b: Body, x: number, z: number, len: number, v: number, dt: number): void {
  if (v <= 0 || len < 0.01) return
  const add = Math.max(0, Math.min(v - (b.kx * x + b.kz * z) / len, 14 * dt))
  b.kx += (x / len) * add
  b.kz += (z / len) * add
}

export class TeamFight {
  readonly teams: Teams
  readonly size: TeamSize
  left: number = TEAM.time
  result: 'win' | 'lose' | null = null
  private readonly ctx: FeatureContext
  private readonly hud: TeamHud
  private readonly signs: Signs
  private readonly back: (() => void)[]
  private readonly cool = new Map<number, number>()
  private readonly me: Body
  private mineUp: Body[]
  private theirsUp: Body[]
  private over = 0
  private callT = 0
  private begun = false
  private down = false

  private constructor(ctx: FeatureContext, size: TeamSize, teams: Teams, level: Difficulty) {
    this.ctx = ctx
    this.size = size
    this.teams = teams
    this.me = teams.mine[0].body
    this.mineUp = teams.mine.map((m) => m.body)
    this.theirsUp = teams.theirs.map((m) => m.body)
    const color = (m: Member): number => ELEMENTS[m.body.faction].accent
    this.hud = new TeamHud(teams, color(teams.mine[0]), color(teams.theirs[0]))
    this.signs = new Signs(ctx, teams, color(teams.mine[0]), color(teams.theirs[0]))
    this.back = tune(level)
  }

  /** The duel that has just begun as a team fight; null when it is practice, or stays a duel. */
  static begin(ctx: FeatureContext, size: TeamSize): TeamFight | null {
    const { setup } = ctx.hook<Snapshot>('snapshot')
    if (size === 1 || setup.duel?.dojo) return null
    const level = DIFFICULTY_ORDER.find((d) => d === setup.difficulty) ?? 'samurai'
    const teams = makeTeams(ctx, size, level)
    return teams && new TeamFight(ctx, size, teams, level)
  }

  /** One frame. False: this fight is over, or another match has begun. */
  update(dt: number, playerId: number | undefined): boolean {
    const { ctx } = this
    if (playerId !== this.me.id || (ctx.phase !== 'intro' && ctx.phase !== 'play')) return false
    this.signs.update()
    this.hud.update(this.left)
    if (ctx.phase !== 'play' || ctx.paused) return true
    const { countT } = ctx.hook<{ countT: number }>('flow')
    if (!this.begun) {
      // (the count before the match runs with the world standing still)
      if (countT >= 0 && countT < 3) return true
      this.begun = true
      this.say(SIZE_TEXT[this.size].tag)
    }
    if (this.callT > 0 && (this.callT -= dt) <= 0) this.hud.say('')
    if (this.result) {
      if ((this.over += dt) >= TEAM.ending) this.finish(this.result)
      return this.over < TEAM.ending
    }
    this.left = Math.max(0, this.left - dt)
    this.space(this.mineUp, this.theirsUp, dt)
    this.space(this.theirsUp, this.mineUp, dt)
    if (!this.me.alive && !this.down) {
      this.down = true
      if (standing(this.mineUp)) this.say(this.size === 2 ? 'You are down. Your ally fights on' : 'You are down. Your allies fight on', 3)
    }
    this.result = verdict(this.mineUp, this.theirsUp, this.left)
    if (this.result) this.say(this.left <= 0 ? 'Time' : this.result === 'win' ? 'Victory' : 'Defeat', TEAM.ending + 1)
    return true
  }

  private say(text: string, seconds: number = TEAM.call): void {
    this.hud.say(text)
    this.callT = seconds
  }

  /** What the computer's fighters do beyond the game's own brain: between two exchanges they step back out of reach of
   *  whom they fight, and they stay in the ring. */
  private space(side: readonly Body[], foes: readonly Body[], dt: number): void {
    for (const b of side) {
      if (!b.alive || b === this.me) continue
      // an exchange just over: a breath longer than the game gives, so that it does not go blow on blow
      b.cooldown += restAfter(this.cool.get(b.id) ?? b.cooldown, b.cooldown, Math.random())
      this.cool.set(b.id, b.cooldown)
      if (b.stunT > 0 || !b.mv.grounded) continue
      const { centre, ring } = DUEL
      const r = Math.hypot(b.x - centre.x, b.z - centre.z)
      shove(b, centre.x - b.x, centre.z - b.z, r, stepIn(r, ring), dt)
      let near: Body | null = null
      let d = Infinity
      for (const f of foes) {
        const at = f.alive ? Math.hypot(f.x - b.x, f.z - b.z) : Infinity
        if (at < d) {
          d = at
          near = f
        }
      }
      if (near) shove(b, b.x - near.x, b.z - near.z, d, stepOut(d, b.cooldown, b.swing >= 0), dt)
    }
  }

  private finish(result: 'win' | 'lose'): void {
    // the match's record is the duel's own: one round, won or lost
    const { wins } = this.ctx.hook<{ wins?: number[] }>('duelInfo')
    if (wins) {
      wins[0] = result === 'win' ? 1 : 0
      wins[1] = result === 'win' ? 0 : 1
    }
    this.ctx.hook('forceEnd', result)
    dressEnd(this.size, result === 'win', standing(this.mineUp), standing(this.theirsUp), this.left <= 0)
  }

  dispose(): void {
    for (const back of this.back) back()
    this.hud.dispose()
    this.signs.dispose()
  }
}
