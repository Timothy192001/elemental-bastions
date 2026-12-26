// The Arena and the Duel as a contest of skill, one on one and in teams: the computer's fighters pay for their attacks, show
// them and rest after them, no move is worth its full weight twice in a row, and the player's timing (three in a rhythm, the
// answer to a parry, a charge let go as it is full) makes an element move hit harder. And a fight opens on a still picture.
// No buttons, nothing that stays on the page. See README.md.
import * as THREE from 'three'
import { AudioBus } from '../../game/audio.ts'
import { CombatRunner } from '../../game/combat-run.ts'
import { DUEL_ELEMENT } from '../../game/duel-pace.ts'
import { ELEMENTS } from '../../game/elements.ts'
import type { ElementId } from '../../game/elements.ts'
import { GameFeel } from '../../game/feel.ts'
import { chargeNow } from '../../game/hold-charge.ts'
import { ReactionWords } from '../../game/reaction-words.ts'
import { TellVisuals } from '../../game/tell-visuals.ts'
import { heightAt } from '../../game/terrain.ts'
import type { FeatureContext, FeaturePlugin } from '../types.ts'
import { Foes, type Body } from './foes.ts'
import { beside } from '../elemental-surge-ult/beside.ts'
import { follow, swap } from './listen.ts'
import { BEAT, ChargeBeat, FLOW, Memory, Rhythm, SETTLE, repeatDamage, settleShare } from './rules.ts'

/** the one mode of the Arena's three sizes */
const MODE = 'duel'
const WORD = { winded: 0xffd76a, stale: 0xb9bcc4, beat: 0xfff2d0, answer: 0x9fe8ff } as const

type Place = (id: number, out: THREE.Vector3) => boolean
interface MoveInfo { me?: { move: string | null } | null }

/** The object a hook reads its answer from: whoever `proto[name]` is called on while the hook runs. */
function behind<T extends object, K extends keyof T>(ctx: FeatureContext, proto: T, name: K, hook: string): T | null {
  let found: T | null = null
  const stop = follow(proto, name, (self) => void (found = self))
  try {
    ctx.hook(hook)
  } catch {
    // (then the rest goes on without it)
  } finally {
    stop()
  }
  return found
}

export class ArenaBalance {
  readonly foes: Foes
  readonly rhythm = new Rhythm()
  readonly memory = new Memory()
  readonly beat = new ChargeBeat()
  readonly count = { flows: 0, answers: 0, beats: 0, stale: 0, parries: 0, tells: 0 }
  private readonly ctx: FeatureContext
  private readonly audio: AudioBus | null
  private readonly feel: GameFeel | null
  private readonly offs: (() => void)[] = []
  private words: ReactionWords | null = null
  private tells: TellVisuals | null = null
  private tellAt = 0
  private readonly shown = new Map<number, Body>()
  private live = false
  // the player's element move that is landing
  private move = ''
  private sinceMove = 99
  private worth = 1
  private closing = false
  private answering = false
  /** a blow of it is on its way through the game's rules in this very tick */
  private striking = false
  private counted = false
  private throws = 0
  private beatT = 0
  // the first picture
  private readonly from = new THREE.Vector3()
  private readonly turn = new THREE.Quaternion()
  private readonly at = new THREE.Quaternion()
  private opening = false
  private settleT = -1

  constructor(ctx: FeatureContext) {
    this.ctx = ctx
    this.audio = behind(ctx, AudioBus.prototype, 'getMixer', 'audioDebug')
    this.feel = behind(ctx, GameFeel.prototype, 'info', 'punchInfo')
    this.foes = new Foes({
      tell: (b, seconds) => {
        this.count.tells++
        this.shown.set(b.id, b)
        this.tells?.add(b.id, 'heavy', b.faction, seconds, this.tellAt)
      },
      winded: (b) => this.say('WINDED', WORD.winded, b),
    })
    this.offs.push(
      beside(CombatRunner.prototype, 'update', (_s, dt: number) => this.tick(dt)),
      follow(CombatRunner.prototype, 'balanceParry', (_s, [defender, attacker]) => {
        if (!this.live) return
        if (attacker) this.foes.parried(attacker.id)
        if (defender.player) {
          this.count.parries++
          this.rhythm.parried()
        } else if (attacker?.player) this.rhythm.drop()
      }),
      follow(CombatRunner.prototype, 'resetFighter', () => this.fresh()),
      follow(GameFeel.prototype, 'onHit', () => this.landed()),
      follow(GameFeel.prototype, 'onPlayerHurt', () => this.rhythm.struck()),
      // (the first thing in a frame, after everybody's `update` and before the first tick)
      beside(GameFeel.prototype, 'remove', () => {
        if (this.live) this.foes.ready()
      }),
      beside(GameFeel.prototype, 'apply', (_s, dt: number) => this.settle(dt)),
      beside(ReactionWords.prototype, 'update', (self) => void (this.words = self)),
      // the game places only the glints it lit itself
      swap(TellVisuals.prototype, 'update', (own) => {
        const keep = (self: TellVisuals, time: number, place: Place): Place => {
          this.tells = self
          this.tellAt = time
          this.theirs = place
          return this.shown.size ? this.place : place
        }
        return function (this: TellVisuals, time: number, place: Place): void {
          own.call(this, time, keep(this, time, place))
        }
      }),
      ...(Object.keys(DUEL_ELEMENT) as ElementId[]).map((el) => this.weigh(el)),
    )
  }

  /** The Duel's table says what the player's element moves do, and is read as each blow of one lands: there it is weighed. */
  private weigh(el: ElementId): () => void {
    const row = DUEL_ELEMENT[el]
    let base = row.power
    Object.defineProperty(row, 'power', { configurable: true, enumerable: true, get: () => (this.live ? base * this.strike() : base), set: (v: number) => void (base = v) })
    return () => Object.defineProperty(row, 'power', { configurable: true, enumerable: true, writable: true, value: base })
  }

  /** A blow of an element move of the player's is landing: what it is worth. */
  private strike(): number {
    if (this.striking) return this.worth // (the same tick: two at once are struck by one move)
    this.striking = true
    const now = this.ctx.hook<MoveInfo | null>('trial2Info')?.me?.move
    // (a shot of the last move's may land when that is over, or in the middle of a dodge)
    const move = now && now !== 'dodge' ? now : this.move || 'move'
    if (move !== this.move || this.sinceMove > FLOW.same) {
      this.move = move
      this.counted = false
      const again = this.memory.use(move)
      this.closing = this.rhythm.closes(move)
      this.answering = this.rhythm.answers
      this.worth = repeatDamage(again) * (this.closing ? FLOW.bonus : this.answering ? FLOW.answerBonus : 1) * (this.beatT > 0 ? BEAT.bonus : 1)
      if (again > 0) this.count.stale++
      if (again > 1) this.say('STALE', WORD.stale)
    }
    this.sinceMove = 0
    return this.worth
  }

  /** ... and it went through, or a plain blow did. */
  private landed(): void {
    if (!this.live) return
    if (!this.striking) {
      this.rhythm.blow()
      return
    }
    if (this.counted) {
      this.rhythm.goesOn()
      return
    }
    this.counted = true
    const el = this.ctx.element
    if (this.rhythm.move(this.move)) {
      this.count.flows++
      this.say('FLOW', ELEMENTS[el].accent)
      this.feel?.hitStop(0.1)
      this.audio?.comboFinish(el)
    } else if (this.answering) {
      this.count.answers++
      this.say('ANSWER', WORD.answer)
      this.feel?.hitStop(0.08)
    }
  }

  private tick(dt: number): void {
    if (!this.live) return
    this.striking = false
    this.sinceMove += dt
    this.rhythm.step(dt)
    this.memory.step(dt)
    this.beatT = Math.max(0, this.beatT - dt)
    const charge = chargeNow.match
    if (charge.throws !== this.throws) {
      this.throws = charge.throws
      if (this.beat.thrown(charge.thrown)) {
        this.beatT = BEAT.lasts
        this.count.beats++
        const p = this.ctx.player()
        if (p) this.words?.show('PERFECT CHARGE', WORD.beat, p.x, heightAt(p.x, p.z) + p.y + 2.5, p.z)
        this.feel?.hitStop(BEAT.hold)
      }
    }
    if (this.beat.step(dt, charge.on, charge.level)) this.audio?.chime()
    this.foes.step(dt)
  }

  private theirs: Place = () => false
  private readonly place: Place = (id, out) => {
    const b = this.shown.get(id)
    if (!b) return this.theirs(id, out)
    if (!b.alive || b.stunT > 0) {
      this.shown.delete(id)
      return false
    }
    out.set(b.x + Math.sin(b.yaw) * 0.55, heightAt(b.x, b.z) + b.mv.y + 1.5, b.z + Math.cos(b.yaw) * 0.55)
    return true
  }

  /** A word over a fighter; over the foe nearest the player if none is named. */
  private say(word: string, colour: number, b: Body | null = this.nearest()): void {
    if (b) this.words?.show(word, colour, b.x, heightAt(b.x, b.z) + b.mv.y + 2.5, b.z)
  }

  private nearest(): Body | null {
    const { host } = this.foes
    const p = this.ctx.player()
    if (!host || !p) return null
    let best: Body | null = null
    let d = Infinity
    for (const b of host.units()) {
      const far = b.alive && b.role !== 'player' && host.foe(b.faction, this.ctx.element) ? Math.hypot(b.x - p.x, b.z - p.z) : Infinity
      if (far < d) {
        d = far
        best = b
      }
    }
    return best
  }

  /** The end of a frame, just before it is drawn: the camera glides from where the intro left it to its place. */
  private settle(dt: number): void {
    const { ctx } = this
    if (ctx.mode !== MODE) return
    const { camera } = ctx
    if (ctx.phase === 'intro') {
      this.from.copy(camera.position)
      this.turn.copy(camera.quaternion)
      this.opening = true
      return
    }
    if (ctx.phase !== 'play') {
      this.opening = false
      this.settleT = -1
      return
    }
    if (this.opening) {
      this.opening = false
      this.settleT = 0
      if (this.from.distanceTo(camera.position) > SETTLE.far) {
        this.from.copy(camera.position)
        this.turn.copy(camera.quaternion)
      }
    }
    if (this.settleT < 0) return
    const k = settleShare((this.settleT += Math.min(dt, 0.05)))
    if (k >= 1) {
      this.settleT = -1
      return
    }
    this.at.copy(camera.quaternion)
    camera.position.lerpVectors(this.from, camera.position, k)
    camera.quaternion.slerpQuaternions(this.turn, this.at, k)
    camera.updateMatrixWorld()
  }

  /** Once a frame: is there a fight? */
  update(): void {
    const { ctx } = this
    const on = ctx.mode === MODE && ctx.phase === 'play'
    if (on === this.live) return
    this.live = on
    this.fresh()
    this.foes.clear()
    if (!on) return
    // (null where there is no whole game behind the hooks: then it is a plain fight)
    const setup = ctx.hook<{ setup?: { difficulty?: string; duel?: { dojo?: string | null } } } | null>('snapshot')?.setup
    this.foes.skill = setup?.difficulty ?? 'samurai'
    // (a practice dummy does what it was set to)
    this.foes.on = !setup?.duel?.dojo
  }

  private fresh(): void {
    this.rhythm.drop()
    this.memory.clear()
    this.shown.clear()
    this.move = ''
    this.sinceMove = 99
    this.worth = 1
    this.beatT = 0
    this.striking = this.counted = false
    this.throws = chargeNow.match.throws
  }

  dispose(): void {
    this.live = false
    this.foes.dispose()
    for (const off of this.offs.reverse()) off()
  }
}

let on: ArenaBalance | null = null

const plugin: FeaturePlugin & { info(): unknown } = {
  id: 'arena-combat-balance',
  label: 'Arena combat balance',

  mount(ctx) {
    on = new ArenaBalance(ctx)
    return () => {
      on?.dispose()
      on = null
    }
  },

  update() {
    on?.update()
  },

  /** For checks. */
  info: () => on && { ...on.count, links: on.rhythm.links, minds: on.foes.minds(), log: on.foes.log.length },
}

export default plugin
