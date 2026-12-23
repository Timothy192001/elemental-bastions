// The sound of a fight as a whole: how hot it is (clash.ts), the drums and motifs over the score (fight-music.ts) and
// the elements' beds (element-beds.ts). game/audio.ts owns one and tells it what is heard; the game says each tick who
// fights and whether a round is on; game/music.ts gives it the beat.

import type { ElementId } from '../game/elements.ts'
import type { MatchMood } from '../game/score.ts'
import type { JobBaker } from './baker.ts'
import { Clash, type ClashEvent } from './clash.ts'
import { ElementBeds } from './element-beds.ts'
import { FightMusic } from './fight-music.ts'

export interface FightState {
  mine: ElementId
  /** the one opponent of a duel; null on a battlefield */
  foe: ElementId | null
  /** a round is on */
  fighting: boolean
}

export class FightSound {
  readonly clash = new Clash()
  readonly music: FightMusic
  readonly beds: ElementBeds
  private now: FightState = { mine: 'earth', foe: null, fighting: false }
  private since = 0

  constructor(bake?: JobBaker) {
    this.music = new FightMusic(bake)
    this.beds = new ElementBeds(bake)
  }

  attach(ctx: BaseAudioContext, music: AudioNode, ambience: AudioNode): void {
    this.music.attach(ctx, music)
    this.beds.attach(ctx, ambience)
  }

  heard(e: ClashEvent): void {
    this.clash.add(e)
  }

  /** Each tick of a match. Returns the heat, 0..1. */
  update(dt: number, now: FightState): number {
    this.now = now
    const heat = this.clash.step(dt, now.fighting)
    this.since += dt
    if (this.since >= 0.2) {
      this.since = 0
      this.beds.set(now.mine, now.foe, heat)
    }
    return heat
  }

  /** The score's beat (MusicBus.onStep). */
  step(n: number, when: number, dur: number, state: MatchMood): void {
    this.music.step(n, when, dur, state, { heat: this.clash.heat, mine: this.now.mine, foe: this.now.foe })
  }

  /** The match is over. */
  stop(): void {
    this.clash.reset()
    this.beds.stop()
  }

  /** For checks. */
  info() {
    return { heat: +this.clash.heat.toFixed(3), fighting: this.now.fighting, ready: this.music.ready, played: { ...this.music.played }, beds: { ...this.beds.levels }, loops: this.beds.running }
  }
}
