// First steps (OV-80): a small list in the walkable base for whoever is new there: build something, train a soldier, launch
// a siege. It ticks itself off from the player's own save, waits until the guide has had its say, and is gone for good once
// all is done or its cross is pressed. No button is added to the HUD. README.md.
import { settlementStore } from '../../bases/integration/city-details/construction.ts'
import { loadProfile } from '../../bases/integration/stage2/profile.ts'
import { FACTION_IDS } from '../../bases/core/index.ts'
import type { FeaturePlugin } from '../types.ts'
import { Banner, addStyles } from './banner.ts'
import { FIRST, begin, doneIn, mark, nextStep, readProgress, type Base, type Progress, type StepId } from './rules.ts'

/** Something else has the base: its Build sheet, a raid, the tour, decorating, the emote wheel. */
const AWAY = '.ebct-building,.ebct-defend,.ebct-manning,.ebcs-touring,.ebcu-on,.ebem-on'
/** One voice at a time: the curtain, the new player's guide, photo mode, the report on a fight, a title or a quest that was
 *  just won (building the first house wins one). They come and go by themselves. */
const FIRST_OTHERS = '.ebct-veil,.ebgd-root:not([hidden]),.ebpt-bar,.ebhr-card:not([hidden]),.ebtl-toast.on,.ebdq-note.on'

/** A building's screen or a sheet lies over the base. Asked only while the last words are up: they wait to be seen. */
function covered(): boolean {
  for (const e of document.querySelectorAll('[aria-modal="true"]:not([hidden],.ebct-root)')) if (e.checkVisibility()) return true
  return false
}

function readBase(): Base {
  const { levels, camps, rosters } = loadProfile(Date.now())
  return { built: FACTION_IDS.some((f) => settlementStore(f).buildings.some(Boolean)), levels, camps, rosters }
}

class FirstSteps {
  /** null until it is first needed: a player who only plays matches costs nothing */
  private progress: Progress | null = null
  private unstyle: (() => void) | null = null
  private root: HTMLElement | null = null
  private banner: Banner | null = null
  private listening = false
  private timer: ReturnType<typeof setTimeout> | undefined
  private beat = 0
  private clear = 0
  private said = 0

  /** True once there is nothing left to do, for good. */
  get over(): boolean {
    return !!this.progress?.over
  }

  enter(mode: string): void {
    if (this.over) return
    this.leave()
    const siege = mode === 'siege' && document.body.classList.contains('eb-siege') // (not the main menu's older siege mode)
    if (!siege && mode !== 'city' && mode !== 'base') return
    this.timer = setTimeout(() => this.look(siege ? ['siege'] : []))
    if (siege) return
    this.listening = true
    document.addEventListener('click', this.pressed, true)
  }

  leave(): void {
    clearTimeout(this.timer)
    if (this.listening) document.removeEventListener('click', this.pressed, true)
    this.listening = false
    this.banner?.dispose()
    this.banner = this.root = null
    this.beat = this.clear = this.said = 0
  }

  /** The save is read on arriving and after a press, on a timer and never in a frame: it is one long text, and reading it
   *  makes garbage by the kilobyte. */
  private readonly pressed = (): void => {
    clearTimeout(this.timer)
    this.timer = setTimeout(() => this.look([]), FIRST.after)
  }

  private look(more: readonly StepId[]): void {
    let p = this.progress
    if (!p) {
      let text: string | null = null
      try {
        text = localStorage.getItem(FIRST.key)
      } catch {
        // no storage: it lasts until the page closes
      }
      p = readProgress(text)
      if (p?.over) {
        this.progress = p
        return this.leave()
      }
    }
    const base = readBase()
    const now = p ? mark(p, [...doneIn(base), ...more]) : mark(begin(base), more)
    if (now === this.progress) return
    this.keep(now)
    if (now.over) this.leave()
    else this.banner?.paint(now)
  }

  private keep(p: Progress): void {
    this.progress = p
    try {
      localStorage.setItem(FIRST.key, JSON.stringify(p))
    } catch {
      // see look
    }
  }

  private readonly finish = (): void => {
    this.keep({ over: true, done: this.progress?.done ?? [] })
    const { root } = this
    this.leave()
    this.dispose()
    // (the keys belong to the walk again, not to a cross that is gone)
    root?.querySelector<HTMLElement>('canvas')?.focus({ preventScroll: true })
  }

  /** Every frame in the base. */
  update(dt: number): void {
    if ((this.beat += dt) < FIRST.look) return
    const since = this.beat
    this.beat = 0
    if (!this.root?.isConnected) {
      this.banner?.dispose()
      this.banner = null
      this.root = document.querySelector<HTMLElement>('.ebct-root')
      if (!this.root) return
    }
    const { progress } = this
    // (the War Gate's Defend, and the menu's: the raid is fought here, not in a match of its own)
    if (progress && !progress.done.includes('siege') && this.root.matches('.ebct-defend')) {
      clearTimeout(this.timer)
      this.timer = setTimeout(() => this.look(['siege']))
    }
    const free = !this.root.matches(AWAY) && !document.querySelector(FIRST_OTHERS)
    this.clear = free ? this.clear + since : 0
    const on = this.clear >= FIRST.settle
    if (!progress) return
    if (on && !this.banner) {
      this.unstyle ??= addStyles()
      this.banner = new Banner(this.root, progress, this.finish)
    }
    this.banner?.show(on)
    // the last words, then nothing of it is left
    if (on && !nextStep(progress) && !covered() && (this.said += since) >= FIRST.bye) this.finish()
  }

  dispose(): void {
    this.leave()
    this.unstyle?.()
    this.unstyle = null
  }
}

let on: FirstSteps | null = null

const plugin: FeaturePlugin = {
  id: 'ov80-base-onboarding-prompts',
  label: 'First steps in the base',
  modes: ['city'],

  mount() {
    const mine = (on = new FirstSteps())
    return () => {
      mine.dispose()
      if (on === mine) on = null
    }
  },

  onModeChange(_ctx, mode) {
    on?.enter(mode)
  },

  update(ctx, dt) {
    // (the frame in which the mode changes is everybody's)
    if (on && !on.over && ctx.mode === 'city') on.update(dt)
  },
}

export default plugin
