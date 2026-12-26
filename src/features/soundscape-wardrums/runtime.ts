// Joins it: reads the game, and has the engine play the drums, the elements and the street. Hooks that answer with a
// large object are asked only when there is news or a few times a second: made 32 times a second they were most of what
// this left for the browser to clear away.
import { THEME } from '../../audio/soundtrack.ts'
import { MENU_STEP } from '../../audio/soundtrack-score.ts'
import { toElement, type FactionId } from '../../bases/core/index.ts'
import type { ElementId } from '../../game/elements.ts'
import type { MixVolumes } from '../../game/mix.ts'
import { stepSeconds, type Mood } from '../../game/score.ts'
import type { FeatureContext } from '../types.ts'
import { DrumClock, WAR, bandGain, easeTo, handAt, isSiege, matchIntensity, raidIntensity, type RaidNow } from './drums.ts'
import type { DrumEngine } from './engine.ts'
import { BodyWatch, CastWatch, CountWatch, Street, foeGain, type Body, type Caster } from './listen.ts'
import { DRUMS, FOLEY, SKIN, WHOOSH } from './recipes.ts'

/** s between two looks at the game: the switches and the beat; how fierce it is; and whose bodies are fighting. */
const LOOK = { fast: 1 / 32, slow: 0.2, bodies: 0.5 } as const
/** s the score plans ahead (SCHEDULE_AHEAD_SEC in game/music.ts, which keeps it to itself; the test compares them) */
export const SCORE_AHEAD = 0.3
/** s before the same element is heard again from the same fighter */
const AGAIN = 0.14

type Ctx = Pick<FeatureContext, 'phase' | 'mode' | 'element' | 'paused' | 'hook'>
type Engine = Pick<DrumEngine, 'play' | 'setLevels' | 'running' | 'now' | 'info'>

/** What is read straight from the game's sound and its fighters (register.ts). Nothing here makes an object. */
export interface Game {
  readonly muted: boolean
  /** how often each sound was made */
  readonly tally: Readonly<Record<string, number>>
  /** the background music: made yet, playing by its own clock, and the step it plans next */
  readonly music: { readonly ready: boolean; readonly alone: boolean; readonly step: number }
  /** who fights, one on one; asked now and then */
  bodies(): { me: Body | null; foe: Body | null }
}

interface MusicInfo {
  playing: boolean
  mood: Mood
}

export class Soundscape {
  private readonly ctx: Ctx
  private readonly engine: Engine
  private readonly volumes: () => MixVolumes
  private readonly game: Game
  private readonly drums = new DrumClock()
  private readonly street = new Street()
  private readonly mine = new CastWatch()
  private readonly foes = new CastWatch()
  private readonly mineMoves = new BodyWatch()
  private readonly foeMoves = new BodyWatch()
  private readonly throws = new CountWatch('el:blade/me')
  private fastT = 0
  private slowT = 0
  private bodyT = 0
  private me: Body | null = null
  private foe: Body | null = null
  private music: MusicInfo | null = null
  private readonly now = { step: 0, dur: 0, ahead: 0 }
  private want = 0
  private intensity = 0
  private raid = false
  private side: ElementId = 'earth'
  private mineAt = -1
  private foeAt = -1

  constructor(ctx: Ctx, engine: Engine, volumes: () => MixVolumes, game: Game) {
    this.ctx = ctx
    this.engine = engine
    this.volumes = volumes
    this.game = game
    this.levels()
  }

  /** Every frame, real seconds. */
  update(dt: number): void {
    this.slowT -= dt
    if (this.slowT <= 0) {
      this.slowT = LOOK.slow
      this.siege()
    }
    if (!this.engine.running) return
    this.fastT -= dt
    const look = this.fastT <= 0
    if (look) this.levels()
    if (this.fighting) this.listen(dt, look)
    if (look) {
      this.fastT = LOOK.fast
      if (this.want > 0 || this.intensity > 0) this.hearMusic()
    }
    this.beat(dt)
    if ((this.ctx.mode === 'city' || this.ctx.mode === 'visit') && !this.raid) {
      const s = this.street.step(dt)
      if (s) this.engine.play(s.id, FOLEY[s.id], 'ambience', s)
    }
  }

  onModeChange(): void {
    this.want = this.intensity = 0
    this.raid = false
    this.slowT = 0
    this.drums.stop()
    this.street.restart()
    this.quiet()
  }

  info() {
    return { intensity: this.intensity, want: this.want, raid: this.raid, following: this.drums.following, ...this.engine.info() }
  }

  /** There is a fight on the screen that is not held. */
  private get fighting(): boolean {
    const { mode, phase, paused } = this.ctx
    if (mode === 'city') return this.raid
    return phase === 'play' && !paused && mode !== 'visit' && mode !== 'base' && mode !== 'menu'
  }

  private levels(): void {
    this.engine.setLevels(this.volumes(), this.game.muted)
  }

  /** How fierce it is. */
  private siege(): void {
    const { ctx } = this
    this.music = null
    const defense = ctx.mode === 'city' ? ctx.hook<{ report(): RaidNow } | null>('cityRaid') : null
    if (!!defense !== this.raid) this.quiet()
    this.raid = !!defense
    if (defense) {
      const faction = ctx.hook<{ faction: FactionId } | null>('cityInfo')?.faction
      if (faction) this.side = toElement(faction)
      this.want = raidIntensity(defense.report())
    } else if (this.fighting && isSiege(ctx.mode)) {
      this.side = ctx.element
      this.music = ctx.hook<MusicInfo>('musicInfo')
      this.want = matchIntensity(this.music.mood)
    } else this.want = 0
  }

  private quiet(): void {
    this.throws.forget()
    this.bodyT = 0
  }

  /** Every frame of a fight; `look`: 32 times a second. */
  private listen(dt: number, look: boolean): void {
    if (this.raid) {
      // (up on the wall there is one throw, the city's own element)
      if (this.throws.sees(this.game.tally)) this.whoosh(this.side, 1, true)
      return
    }
    this.bodyT -= dt
    if (this.bodyT <= 0) {
      this.bodyT = LOOK.bodies
      const { me, foe } = this.game.bodies()
      this.me = me
      this.foe = foe
    }
    // (both are looked at, or the second one's news would be told a frame late)
    const mine = this.mineMoves.begins(this.me)
    const theirs = this.foeMoves.begins(this.foe)
    if (!mine && !theirs && (this.me || !look)) return
    const b = this.ctx.hook<{ on: boolean; me?: Caster | null; foe?: Caster | null }>('trial2Info')
    const me = (b.on && b.me) || null
    const foe = (b.on && b.foe) || null
    if (this.mine.sees(me, this.mineMoves.again)) this.whoosh(me!.el, 1, true)
    if (this.foes.sees(foe, this.foeMoves.again)) this.whoosh(foe!.el, me ? foeGain(foe!.x - me.x, foe!.z - me.z) : 0, false)
  }

  private whoosh(el: ElementId, gain: number, mine: boolean): void {
    const { now } = this.engine
    if (gain <= 0 || now - (mine ? this.mineAt : this.foeAt) < AGAIN) return
    if (mine) this.mineAt = now
    else this.foeAt = now
    this.engine.play(`cast-${el}`, WHOOSH[el], 'effects', { gain, rate: 0.94 + Math.random() * 0.12 })
  }

  /** Which beat the music is on, for the drums. */
  private hearMusic(): void {
    const { music: m, now } = this
    const { ready, step, alone } = this.game.music
    if (!ready) return
    if (alone) {
      now.dur = MENU_STEP
      now.ahead = THEME.ahead
    } else if (m?.playing) {
      now.dur = stepSeconds(m.mood, this.ctx.element)
      now.ahead = SCORE_AHEAD
    } else return
    now.step = step
    this.drums.beat.hear(this.engine.now, now)
  }

  private beat(dt: number): void {
    // (a match that is held or over stops the band at once; a raid that is won lets it die away)
    if (this.ctx.mode !== 'city' && !this.fighting) this.want = this.intensity = 0
    this.intensity = easeTo(this.intensity, this.want, dt)
    if (this.intensity < WAR.rest) {
      this.drums.stop()
      return
    }
    this.drums.run(this.engine.now, this.intensity, this.strike)
  }

  private readonly strike = (hand: number, at: number): void => {
    const loud = bandGain(this.intensity)
    handAt(hand, this.intensity, (drum, hard) => {
      this.engine.play(drum, DRUMS[drum], 'music', { at, gain: loud * hard, rate: SKIN[this.side], pan: PAN[drum] })
    })
  }
}

const PAN = { great: 0, frame: -0.3, stick: 0.35 } as const
