// The Dojo Trials, whole: pick one, play it, see the medal. Fetched when somebody first opens it (register.ts), which
// calls `update` once a frame, hands it the keys while it is open and holds the city meanwhile.
import { FACTION_COLORS, toElement, type FactionId } from '../../bases/core/index.ts'
import { BUTTON, PAD_MAP, isDown, padStyle } from '../../game/gamepad.ts'
import { getSettings } from '../../game/settings.ts'
import { readProgression } from '../../progression/store.ts'
import { DojoHud, type Device } from './hud.ts'
import { award, loadRecords } from './medals.ts'
import { DojoSound } from './sound.ts'
import { makeStage, type Stage, type StageOptions } from './stage.ts'
import { TRIALS, pressRun, resultOf, runOver, scoreOf, startRun, stepRun, type Act, type Judgement, type Run, type TrialId } from './trials.ts'

const KEYS: Readonly<Record<string, Act>> = { KeyK: 'block', KeyJ: 'strike', Space: 'jump' }
const PAD: readonly [Act, readonly number[]][] = [['block', PAD_MAP.block], ['strike', PAD_MAP.strike], ['jump', PAD_MAP.jump]]
/** A press is never counted later than this after the last frame (s): a page that hung is not the player's fault. */
const LATE = 0.1

export class Dojo {
  private readonly faction: FactionId
  private readonly onClose: () => void
  private readonly hud: DojoHud
  private readonly sound = new DojoSound()
  private stage: Stage | null = null
  private run: Run | null = null
  private device: Device = matchMedia('(pointer: coarse)').matches ? 'touch' : 'keys'
  private seen = 0
  private pad: boolean[] | null = null
  private nav = false
  private picking = true
  private line = 'Setting up the ring…'
  private gone = false

  constructor(faction: FactionId, onClose: () => void, stage: (o: StageOptions) => Promise<Stage | null> = makeStage) {
    this.faction = faction
    this.onClose = onClose
    const { reduceMotion, quality } = getSettings()
    this.hud = new DojoHud(`#${FACTION_COLORS[faction].accent.toString(16).padStart(6, '0')}`, reduceMotion, {
      start: (t) => this.start(t), press: (a) => this.press(a), menu: () => this.picker(), stop: () => this.stop(), leave: () => this.close(),
    })
    const { root } = this.hud
    // (nothing underneath hears of a finger or a click up here)
    for (const type of ['pointerdown', 'pointermove', 'pointerup', 'click', 'wheel', 'contextmenu'] as const) root.addEventListener(type, (e) => e.stopPropagation())
    root.addEventListener('contextmenu', (e) => e.preventDefault())
    root.addEventListener('pointerdown', this.down)
    window.addEventListener('resize', this.fit)
    this.picker()
    stage({
      faction, canvas: this.hud.canvas, light: quality === 'low' || matchMedia('(pointer: coarse)').matches, sound: this.sound.play,
    }).then((s) => {
      if (this.gone) return s?.dispose()
      this.stage = s
      this.line = s ? '' : 'Your hero could not be loaded. Check your connection, then leave and try again.'
      s?.fit()
      if (this.picking) this.picker()
    }).catch((e) => {
      console.error('dojo trials', e)
      this.line = 'The ring could not be drawn on this device.'
      if (!this.gone) this.picker()
    })
  }

  private readonly fit = (): void => {
    this.hud.fit()
    this.stage?.fit()
  }

  /** A click or a tap beside the buttons counts too where a trial has only one. */
  private readonly down = (e: PointerEvent): void => {
    this.use(e.pointerType === 'mouse' ? 'keys' : 'touch')
    if (!this.run || e.button > 0 || (e.target as Element).closest('button')) return
    const { acts } = TRIALS[this.run.trial]
    if (acts.length === 1) this.press(acts[0])
  }

  private use(d: Device): void {
    if (d === this.device) return
    this.device = d
    this.hud.device(d)
  }

  private picker(): void {
    this.run = null
    this.picking = true
    this.stage?.set(null)
    this.hud.picker(loadRecords(), readProgression().coins, this.line)
  }

  start(trial: TrialId, seed = Math.floor(Math.random() * 1e9)): void {
    if (!this.stage || this.gone) return
    this.sound.start()
    this.picking = false
    this.run = startRun(trial, toElement(this.faction), seed)
    this.stage.set(this.run, trial)
    this.hud.begin(this.run, this.device)
  }

  /** Given up: no medal. */
  private stop(): void {
    this.picker()
  }

  press(act: Act): void {
    const { run } = this
    if (!run) return
    const after = this.seen ? Math.min(LATE, Math.max(0, (performance.now() - this.seen) / 1000)) : 0
    this.take(run, pressRun(run, act, after), true)
  }

  private take(run: Run, all: readonly Judgement[], pressed: boolean): void {
    for (const j of all) {
      this.stage?.judged(run, j, pressed)
      this.hud.judged(j.verdict)
    }
  }

  /** Once a frame, seconds. */
  update(dt: number): void {
    if (this.gone) return
    this.hands()
    const { run, stage } = this
    if (this.gone || !stage) return
    this.seen = performance.now()
    if (run) {
      this.take(run, stepRun(run, dt), false)
      this.hud.frame(run, scoreOf(run))
      if (runOver(run)) this.finish(run)
    }
    stage.update(dt)
    stage.draw()
  }

  private finish(run: Run): void {
    this.run = null
    const r = resultOf(run)
    const a = award(run.trial, r)
    this.stage?.set(null)
    if (r.medal) this.stage?.celebrate()
    this.hud.result(run.trial, r, a)
  }

  /** A key went down, or up. It is ours whatever it is; the page's own (Tab, Enter) still work in the panels. */
  key(e: KeyboardEvent): void {
    if (e.ctrlKey || e.metaKey || e.altKey) return
    if (e.type === 'keyup') {
      if (this.run && e.code === 'Space') e.preventDefault()
      return
    }
    if (e.code === 'Escape') {
      e.preventDefault()
      if (!e.repeat) this.back()
      return
    }
    if (!this.run) {
      const step = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1, Tab: e.shiftKey ? -1 : 1 }[e.key] as 1 | -1 | undefined
      if (step) {
        e.preventDefault()
        this.hud.focus(step)
      }
      return
    }
    const act = KEYS[e.code]
    if (!act) return
    e.preventDefault()
    if (e.repeat) return
    this.use('keys')
    this.press(act)
  }

  private back(): void {
    if (this.run) this.stop()
    else if (this.picking) this.close()
    else this.picker()
  }

  private hands(): void {
    const p = navigator.getGamepads?.().find((q) => q?.connected && q.mapping === 'standard')
    if (!p) return void (this.pad = null)
    const down = p.buttons.map((b, i) => isDown(b, i))
    // (what is still held from before is no press)
    const was = this.pad ?? down.map(() => true)
    this.pad = down
    const edge = (i: number): boolean => !!down[i] && !was[i]
    if (down.some((_, i) => edge(i))) this.use(padStyle(p.id))
    if (edge(BUTTON.start)) return this.back()
    if (this.run) {
      for (const [act, buttons] of PAD) if (buttons.some(edge)) this.press(act)
      return
    }
    if (edge(BUTTON.b)) return this.back()
    if (edge(BUTTON.a)) return this.hud.click()
    const x = p.axes[0] ?? 0
    const y = p.axes[1] ?? 0
    const nav = down[BUTTON.right] || down[BUTTON.down] || x > 0.5 || y > 0.5 ? 1 : down[BUTTON.left] || down[BUTTON.up] || x < -0.5 || y < -0.5 ? -1 : 0
    if (nav && !this.nav) this.hud.focus(nav)
    this.nav = nav !== 0
  }

  close(): void {
    if (this.gone) return
    this.gone = true
    this.run = null
    window.removeEventListener('resize', this.fit)
    this.sound.stop()
    this.stage?.dispose()
    this.stage = null
    this.hud.dispose()
    this.onClose()
  }

  /** For checks. */
  info() {
    const { run } = this
    return { ready: !!this.stage, line: this.line, trial: run?.trial ?? null, t: run?.t ?? 0, next: run?.beats[run.next] ?? null, verdicts: run ? [...run.verdicts] : [], stage: this.stage?.info() ?? null }
  }
}
