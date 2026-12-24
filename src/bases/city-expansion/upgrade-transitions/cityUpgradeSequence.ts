// One upgrade from the press to the banner: the scaffolding and the dust, the change of buildings, the sounds, the news.
// Nothing waits for it: the upgrade is bought before it starts, the player keeps the controls, and it can be cut short
// at any time, by its Skip button, by `skip()`, or by the next upgrade.
import type * as THREE from 'three'
import type { FactionId } from '../../core/index.ts'
import { FANFARE_GAP, fanfare, playSound, workSounds, type UpgradeAudio, type UpgradeSound } from './fanfare.ts'
import { bannerText, type UpgradeKind, type UpgradeNews } from './news.ts'
import { QUICK, SECONDS, type EffectTier } from './plan.ts'
import { ScaffoldingEffect, type ScaffoldingOptions, type UpgradeSite } from './scaffoldingEffect.ts'
import { createUpgradeToast, type UpgradeToast } from './upgradeBannerToast.ts'

/** `quick`: the same in under half the time. `instant`: the new building and the banner, at once. */
export type UpgradePace = 'full' | 'quick' | 'instant'

/** An upgrade this soon after another is a quick one. */
export const REPEAT_WITHIN = 12

export interface UpgradeRequest {
  news: UpgradeNews
  /** What is worked on, the most important first. With none (a menu with no scene) there is the banner and the sound. */
  sites?: readonly UpgradeSite[]
  /**
   * The moment to change the city over, under the thickest dust; for hosts that grow their own (`shell.upgradeTo(level,
   * { seconds })`, `ring.setTier(tier)`). `seconds` is the time until the last stone; 0 is at once. Called once, always.
   */
  onSwap?: (seconds: number) => void
  /** Once, when it is over; `skipped` if it was cut short: bring anything of your own that still moves to its end. */
  onDone?: (skipped: boolean) => void
}

export interface CityUpgradeOptions extends ScaffoldingOptions {
  faction: FactionId
  /** Left out: banner and sound only. */
  scene?: THREE.Object3D
  /** The game's `AudioBus`: its mute, sliders and voice budget all hold. */
  audio?: UpgradeAudio
  /** Play the celebration yourself, in place of the game's horn and drums. */
  onFanfare?: (faction: FactionId, kind: UpgradeKind, sounds: readonly UpgradeSound[]) => void
  /** The player's wish. 'full' (the default) still turns quick when upgrades follow each other. */
  pace?: () => UpgradePace
  /** The game's Reduce Motion: nothing flies about, the new building simply stands there. */
  reduceMotion?: () => boolean
  /** Where the banner goes; the page's body by default. */
  parent?: HTMLElement
  /** Another banner than the usual one. */
  toast?: UpgradeToast
}

interface Run {
  request: UpgradeRequest
  kind: UpgradeKind
  swapped: boolean
  topped: boolean
  /** From the swap to the last stone. */
  growing: number
}

export class CityUpgradeSequence {
  private readonly options: CityUpgradeOptions
  private readonly effect: ScaffoldingEffect | null
  private readonly toast: UpgradeToast
  private faction: FactionId
  private run: Run | null = null
  private clock = 0
  private lastPlay = -Infinity
  private lastFanfare = -Infinity
  private due: { at: number; sound: UpgradeSound }[] = []

  /** Make it with the scene, before the shaders are warmed up: then nothing is compiled when an upgrade is bought. */
  constructor(options: CityUpgradeOptions) {
    this.options = options
    this.faction = options.faction
    this.effect = options.scene ? new ScaffoldingEffect(options.scene, options) : null
    this.toast = options.toast ?? createUpgradeToast({ parent: options.parent, reduceMotion: options.reduceMotion?.(), onSkip: () => this.skip() })
  }

  get playing(): boolean {
    return this.run !== null
  }

  setFaction(faction: FactionId): void {
    this.faction = faction
  }

  setTier(tier: EffectTier): void {
    this.effect?.setTier(tier)
  }

  /** How the next upgrade will be played, unless `play` is told otherwise. */
  nextPace(): UpgradePace {
    if (this.options.reduceMotion?.()) return 'instant'
    const wish = this.options.pace?.() ?? 'full'
    return wish === 'full' && this.clock - this.lastPlay < REPEAT_WITHIN ? 'quick' : wish
  }

  /** Show an upgrade that has been bought. One still being shown is brought to its end first. */
  play(request: UpgradeRequest, pace: UpgradePace = this.nextPace()): void {
    this.skip()
    this.lastPlay = this.clock
    const kind = request.news.kind
    const run: Run = { request, kind, swapped: false, topped: false, growing: 0 }
    this.run = run
    const sites = request.sites ?? []
    if (pace === 'instant' || !this.effect || !sites.length) {
      this.effect?.begin(sites, this.faction, 1)
      this.end(run, false)
      return
    }
    const seconds = SECONDS[kind] * (pace === 'quick' ? QUICK : 1)
    run.growing = this.effect.begin(sites, this.faction, seconds)
    this.toast.working(bannerText(request.news).working)
    this.sound(workSounds(this.faction, 'start'))
  }

  /** Straight to the end: the new buildings stand and the banner is up. */
  skip(): void {
    if (this.run) this.end(this.run, true)
  }

  /** Each frame, in seconds. */
  update(dt: number): void {
    const step = Math.max(0, Math.min(dt, 0.1))
    this.clock += step
    this.toast.update(step)
    const run = this.run
    if (run && this.effect) {
      const e = this.effect.update(step)
      if (e.swapped) {
        this.sound(workSounds(this.faction, 'swap'))
        this.swap(run, run.growing)
      }
      // (the host may have skipped it, or begun another, from its own callback)
      if (e.topped && this.run === run) this.top(run)
      if (e.done && this.run === run) this.end(run, false)
    }
    this.playDue()
  }

  /** Leave the city: whatever is being built stands finished; nobody is told. */
  dispose(): void {
    this.run = null
    this.due = []
    this.effect?.dispose()
    this.toast.dispose()
  }

  private swap(run: Run, seconds: number): void {
    if (run.swapped) return
    run.swapped = true
    run.request.onSwap?.(seconds)
  }

  private top(run: Run): void {
    if (run.topped) return
    run.topped = true
    this.toast.show(bannerText(run.request.news), this.faction)
    let sounds = fanfare(this.faction, run.kind)
    if (this.clock - this.lastFanfare < FANFARE_GAP) sounds = sounds.filter((s) => 'element' in s)
    else {
      this.lastFanfare = this.clock
      if (this.options.onFanfare) {
        this.options.onFanfare(this.faction, run.kind, sounds)
        return
      }
    }
    this.sound(sounds)
  }

  private end(run: Run, skipped: boolean): void {
    this.effect?.finish()
    // (over before anybody is told: they may start the next one)
    this.run = null
    if (skipped) this.due = this.due.filter((d) => 'event' in d.sound)
    this.toast.rest()
    // (the banner before the host's callbacks, or it would lie over the next one's)
    this.top(run)
    this.swap(run, 0)
    run.request.onDone?.(skipped)
  }

  private sound(sounds: readonly UpgradeSound[]): void {
    for (const s of sounds) this.due.push({ at: this.clock + s.at, sound: s })
    this.playDue()
  }

  private playDue(): void {
    if (!this.due.some((d) => d.at <= this.clock)) return
    const now = this.due.filter((d) => d.at <= this.clock)
    this.due = this.due.filter((d) => d.at > this.clock)
    if (this.options.audio) for (const d of now) playSound(this.options.audio, d.sound)
  }
}
