// The combat sound pack's player. Every sound is made on the device (combat-sounds.ts), kept as a few short buffers,
// and played as ONE source node, so a big fight stays cheap on a phone.
//
// In the game it is plugged into the mixer (`attach`), so the sliders, the mute button, the limiter and the distance
// rules hold for it as for every other sound. On its own (`unlock`) it brings its own context and limiter:
//
//   const combat = new CombatAudio()
//   unlockOnGesture(window, () => combat.unlock(), () => combat.context)
//   combat.play('earth-pillar')          // later, from the game's events
//   button.onclick = () => { button.textContent = combat.toggleMute() ? 'Sound off' : 'Sound' }

import { bakeAll, type Baker } from './baker.ts'
import { COMBAT_SOUNDS, type CombatSound, type Recipe, type SoundFamily } from './combat-sounds.ts'
import { RATE } from './dsp.ts'
import { audioContextClass } from './unlock.ts'

export const PACK = {
  /** loudness of a sound of level 1 and size 1, before the mixer */
  gain: 0.24,
  /** sounds at once, and how many more the player's own (without a place) may add */
  voices: 14,
  ownVoices: 6,
  /** of one sound at once (a recipe's `max` says otherwise): the oldest fades out for the newest */
  each: 3,
  /** of one family at once: a running crowd is not a fight. No room for another's; your own takes the oldest's */
  family: { step: 5 } as Partial<Record<SoundFamily, number>>,
  /** s in which a sound that makes room fades */
  steal: 0.015,
  /** how far two plays of one take may differ in pitch */
  spread: 0.05,
  /** the same sound again within this share of its length (at most `gapMax` s) is one sound, not two */
  gap: 0.25,
  gapMax: 0.3,
  /** s in which a family counts as just heard (`heard`) */
  fresh: 0.09,
  /** s a mute or a volume change takes: at once to the ear, but without a click */
  fade: 0.012,
  /** the flip's whip: how far it crosses from side to side, and its pitch over a forward flip (back: reversed) */
  whip: { pan: 0.75, from: 0.86, to: 1.16 },
} as const

export type WhipDir = 'front' | 'back' | 'left' | 'right'

export interface PlayOptions {
  /** 1 = the move's normal size; bigger is louder and lower (0.3 .. 2) */
  size?: number
  gain?: number
  /** s from now */
  delay?: number
  /** where it is, as the listener hears it (mix.ts `falloff`); none = here, at full level */
  place?: { gain: number; pan: number; lowpass: number } | null
  /** share sent to the room's reverb, where there is one */
  wet?: number
  /** which way a flip goes: the whip crosses that way */
  whip?: WhipDir
}

interface Voice {
  id: CombatSound
  family: SoundFamily
  /** when it ends (audio clock) */
  end: number
  loud: number
  src: AudioBufferSourceNode
  amp: GainNode
}

export class CombatAudio {
  private ctx: BaseAudioContext | null = null
  private own: AudioContext | null = null
  private out: GainNode | null = null
  private room: AudioNode | null = null
  private buffers = new Map<CombatSound, AudioBuffer[]>()
  private lastTake = new Map<CombatSound, number>()
  private lastAt = new Map<CombatSound, number>()
  private familyAt = new Map<SoundFamily, number>()
  private voices: Voice[] = []
  private readonly bake: Baker
  muted = false
  volume = 1
  /** for checks: takes ready, sounds played, left out because too many played, and faded to make room */
  readonly made = { takes: 0, played: 0, dropped: 0, stolen: 0 }

  constructor(bake: Baker = bakeAll) {
    this.bake = bake
  }

  /** The context of its own, if `unlock` made one. */
  get context(): AudioContext | null {
    return this.own
  }

  /** Plug into a mixer. The sounds are made from here on; until one is ready `play` answers false. */
  attach(ctx: BaseAudioContext, into: AudioNode, room: AudioNode | null = null): void {
    if (this.ctx) return
    this.ctx = ctx
    this.room = room
    this.out = ctx.createGain()
    this.out.gain.value = this.level()
    this.out.connect(into)
    this.bake((id, _take, data) => {
      const buf = ctx.createBuffer(1, data.length, RATE)
      buf.getChannelData(0).set(data)
      const list = this.buffers.get(id) ?? []
      list.push(buf)
      this.buffers.set(id, list)
      this.made.takes++
    })
  }

  /** Stand alone: call inside a gesture (unlock.ts). Makes the context the first time; null without Web Audio. */
  unlock(): AudioContext | null {
    if (!this.ctx) {
      const AC = audioContextClass()
      if (!AC) return null
      const ctx = new AC()
      const limiter = ctx.createDynamicsCompressor()
      limiter.threshold.value = -8
      limiter.ratio.value = 12
      limiter.attack.value = 0.002
      limiter.release.value = 0.12
      limiter.connect(ctx.destination)
      this.own = ctx
      this.attach(ctx, limiter)
    }
    return this.own
  }

  private level(): number {
    return this.muted ? 0 : this.volume
  }

  private applyLevel(): void {
    if (!this.ctx || !this.out) return
    const g = this.out.gain
    const t = this.ctx.currentTime
    g.cancelScheduledValues(t)
    g.setValueAtTime(g.value, t)
    g.linearRampToValueAtTime(this.level(), t + PACK.fade)
  }

  setMuted(muted: boolean): void {
    this.muted = muted
    this.applyLevel()
  }

  /** Sound off / on; true when it is off now. */
  toggleMute(): boolean {
    this.setMuted(!this.muted)
    return this.muted
  }

  /** 0..1. Turning it up also ends a mute, as a person moving a slider expects. */
  setVolume(volume: number): void {
    this.volume = Math.min(1, Math.max(0, Number.isFinite(volume) ? volume : 1))
    if (this.volume > 0) this.muted = false
    this.applyLevel()
  }

  ready(id: CombatSound): boolean {
    return this.buffers.has(id)
  }

  /** Did a sound of this family start a moment ago? (then an event has its voice already) */
  heard(family: SoundFamily): boolean {
    const at = this.familyAt.get(family)
    return !!this.ctx && at !== undefined && this.ctx.currentTime - at < PACK.fresh
  }

  /** Plays one sound. False when it cannot be made yet (so the caller may play something else); true when it plays,
   *  or is left out on purpose (muted, the same sound a moment ago, too many at once). */
  play(id: CombatSound, o: PlayOptions = {}): boolean {
    const ctx = this.ctx
    const list = this.buffers.get(id)
    if (!ctx || !this.out || !list) return false
    if (this.level() <= 0) return true
    const r = COMBAT_SOUNDS[id]
    const now = ctx.currentTime
    const t = now + Math.max(0, o.delay ?? 0)
    const last = this.lastAt.get(id)
    if (last !== undefined && Math.abs(t - last) < (r.gap ?? Math.min(PACK.gapMax, r.seconds * PACK.gap))) return true
    if (!this.makeRoom(id, r, now, !o.place)) {
      this.made.dropped++
      return true
    }

    // never the same take twice running
    let take = Math.floor(Math.random() * list.length)
    if (list.length > 1 && take === this.lastTake.get(id)) take = (take + 1) % list.length
    this.lastTake.set(id, take)
    this.lastAt.set(id, t)
    this.familyAt.set(r.family, now)

    const k = Math.min(2, Math.max(0.3, o.size ?? 1))
    const rate = (1 / (0.85 + 0.15 * k)) * (1 + (Math.random() * 2 - 1) * PACK.spread)
    const place = o.place ?? null
    const src = ctx.createBufferSource()
    src.buffer = list[take]
    src.playbackRate.setValueAtTime(rate, t)
    let tail: AudioNode = src
    if (place && place.lowpass < RATE / 2) {
      const far = ctx.createBiquadFilter()
      far.type = 'lowpass'
      far.frequency.value = place.lowpass
      far.Q.value = 0.5
      tail.connect(far)
      tail = far
    }
    const amp = ctx.createGain()
    const loud = PACK.gain * r.level * Math.sqrt(k) * (o.gain ?? 1) * (place?.gain ?? 1)
    amp.gain.value = loud
    tail.connect(amp)
    if (this.room && o.wet) {
      const send = ctx.createGain()
      send.gain.value = o.wet * this.level()
      amp.connect(send)
      send.connect(this.room)
    }
    const long = list[take].duration / rate
    const side = o.whip === 'left' ? -1 : o.whip === 'right' ? 1 : 0
    if (o.whip && !side) {
      // over forward the whip rises, over backward it falls
      const back = o.whip === 'back'
      src.playbackRate.setValueAtTime(rate * (back ? PACK.whip.to : PACK.whip.from), t)
      src.playbackRate.linearRampToValueAtTime(rate * (back ? PACK.whip.from : PACK.whip.to), t + long)
    }
    const pan = place?.pan ?? 0
    // (Safari before 14.1 has no StereoPanner: then it plays in the middle)
    if ((side || Math.abs(pan) > 0.02) && typeof ctx.createStereoPanner === 'function') {
      const p = ctx.createStereoPanner()
      p.pan.setValueAtTime(side ? -side * PACK.whip.pan : pan, t)
      if (side) p.pan.linearRampToValueAtTime(side * PACK.whip.pan, t + long * 0.8)
      amp.connect(p)
      p.connect(this.out)
    } else {
      amp.connect(this.out)
    }
    src.start(t)
    this.voices.push({ id, family: r.family, end: t + long, loud, src, amp })
    this.made.played++
    return true
  }

  /** Is there room for one more of `id`? Too many of the same: the oldest goes. All voices taken: the player's own
   *  sound takes the quietest one's, anybody else's is left out. */
  private makeRoom(id: CombatSound, r: Recipe, now: number, own: boolean): boolean {
    this.voices = this.voices.filter((v) => v.end > now)
    const same = this.voices.filter((v) => v.id === id)
    if (same.length >= (r.max ?? PACK.each)) this.steal(same[0], now)
    const most = PACK.family[r.family]
    if (most !== undefined) {
      const kin = this.voices.filter((v) => v.family === r.family)
      if (kin.length >= most) {
        if (!own) return false
        this.steal(kin[0], now)
      }
    }
    if (this.voices.length < PACK.voices + (own ? PACK.ownVoices : 0)) return true
    if (!own) return false
    this.steal(this.voices.reduce((a, b) => (b.loud < a.loud ? b : a)), now)
    return true
  }

  private steal(v: Voice, now: number): void {
    v.amp.gain.setValueAtTime(v.loud, now)
    v.amp.gain.linearRampToValueAtTime(0, now + PACK.steal)
    v.src.stop(now + PACK.steal + 0.005)
    this.voices = this.voices.filter((o) => o !== v)
    this.made.stolen++
  }
}
