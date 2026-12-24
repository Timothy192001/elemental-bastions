// The Training Yard's drills, whole: pick one, play it, see how it went, get paid. The host lends the hero, the camera and
// the page while it is open, and calls `update` once a frame in place of its own walk.
import type * as THREE from 'three'
import { useBendKit } from '../../../game/bending-input.ts'
import { kitFor, type BendMoveId } from '../../../game/bending-moves.ts'
import { getPages } from '../../../game/loadouts.ts'
import { FACTION_COLORS, toElement, type FactionId, type Resources } from '../../core/index.ts'
import type { BaseHero } from '../../hero/index.ts'
import type { BaseLayout } from '../../layout/index.ts'
import { payIntoBase } from './baseResources.ts'
import { meterTake, newMeter, resultOf, type ComboMeter } from './comboMeter.ts'
import { DrillHud, type Device } from './drillHud.ts'
import { DrillInput } from './drillInput.ts'
import { allowance, bestKey, dayOf, drillPay, keepBest, loadLog, onDay, payable, saveLog, usePay, type DrillLog } from './drillRewards.ts'
import { isHit, pressRun, runOver, startRun, stepRun, type DrillId, type DrillLevel, type DrillRun, type Judgement, type Press } from './drillSequence.ts'
import { DrillSound } from './drillSound.ts'
import { DrillStage } from './drillStage.ts'
import { yardSpots } from './yardSpots.ts'

export interface TrainingDrillsOptions {
  /** in the scene already; theirs until `onClose` */
  hero: BaseHero
  faction: FactionId
  layout: BaseLayout
  camera: THREE.PerspectiveCamera
  /** where the page goes: positioned, and over the city's canvas */
  parent: HTMLElement
  groundAt(x: number, z: number): number
  /** puts the gain into the base and says what went in (left out: the player's own saved base) */
  pay?(gain: Readonly<Resources>): Resources
  reduceMotion?(): boolean
  /** closed, by the player or by `close`: the hero stands at `at` */
  onClose?(at: { x: number; z: number; yaw: number }): void
}

/** Seconds a press may lie after the frame before it: more is a stall, not a slow hand. */
const LATE = 0.05

export class TrainingDrills {
  private readonly o: TrainingDrillsOptions
  private readonly sound = new DrillSound()
  private hud: DrillHud | null = null
  private stage: DrillStage | null = null
  private input: DrillInput | null = null
  private run: DrillRun | null = null
  private meter: ComboMeter = newMeter()
  private page: readonly BendMoveId[] = []
  private drill: DrillId = 'combo'
  private level: DrillLevel = 'novice'
  private device: Device = 'keys'
  private showing: 'picker' | 'drill' | 'result' = 'picker'
  private seen = 0

  constructor(o: TrainingDrillsOptions) {
    this.o = o
  }

  get isOpen(): boolean {
    return !!this.hud
  }

  /** Where the hero stands while open, for the city's light and crowd. */
  get place(): { readonly x: number; readonly z: number; readonly yaw: number } | null {
    return this.stage?.place ?? null
  }

  /** `at`: where the hero stands now. False if this base has no dummies to practise on. */
  open(at: { x: number; z: number; yaw: number }): boolean {
    const { o } = this
    const spots = yardSpots(o.layout)
    if (this.hud || !spots) return false
    const el = toElement(o.faction)
    const still = (): boolean => o.reduceMotion?.() ?? matchMedia('(prefers-reduced-motion:reduce)').matches
    this.page = getPages(kitFor(el))[0]
    // (the controller's Triangle / Y is this element's shot, as it will be in the next match)
    useBendKit(kitFor(el))
    this.hud = new DrillHud(o.parent, el, `#${FACTION_COLORS[o.faction].accent.toString(16).padStart(6, '0')}`, still(), {
      level: (l) => {
        this.level = l
        this.picker(`[data-do="level:${l}"]`)
      },
      start: (d) => this.start(d),
      again: () => this.start(this.drill),
      menu: () => this.picker(),
      stop: () => this.stop(),
      leave: () => this.close(),
    })
    this.stage = new DrillStage({ faction: o.faction, hero: o.hero, spots, camera: o.camera, groundAt: o.groundAt, reduceMotion: still, sound: (id, p) => this.sound.play(id, p) }, at)
    this.input = new DrillInput(this.hud.root, {
      drill: () => (this.run ? this.drill : null),
      page: () => this.page,
      press: (p) => this.press(p, Math.min(LATE, Math.max(0, (performance.now() - this.seen) / 1000))),
      back: () => (this.run ? this.stop() : this.showing === 'result' ? this.picker() : this.close()),
      focus: (s) => this.hud?.focus(s),
      click: () => this.hud?.click(),
    })
    this.device = this.input.device
    this.picker()
    return true
  }

  close(): void {
    if (!this.hud) return
    const { x, z, yaw } = this.stage!.place
    this.run = null
    this.input?.dispose()
    this.stage?.dispose()
    this.hud.dispose()
    this.sound.stop()
    this.hud = this.stage = this.input = null
    this.o.onClose?.({ x, z, yaw })
  }

  dispose(): void {
    this.close()
  }

  private log(): DrillLog {
    return onDay(loadLog(), dayOf(new Date()))
  }

  private picker(focus?: string): void {
    this.showing = 'picker'
    const log = this.log()
    const best = (d: DrillId) => log.best[bestKey(this.o.faction, d, this.level)]
    this.hud?.picker({ level: this.level, best: { combo: best('combo'), abilities: best('abilities'), flips: best('flips') }, left: allowance(log) }, focus)
  }

  start(drill: DrillId, level: DrillLevel = this.level, seed = Math.floor(Math.random() * 1e9)): void {
    if (!this.hud || !this.stage) return
    this.sound.start()
    this.drill = drill
    this.level = level
    this.meter = newMeter()
    this.run = startRun({ drill, level, element: toElement(this.o.faction), seed, slots: this.page.length })
    this.showing = 'drill'
    this.stage.set(drill)
    this.hud.begin(this.run, this.page, this.device)
  }

  /** Given up: no score and no pay. */
  private stop(): void {
    this.run = null
    this.stage?.clear()
    this.picker()
  }

  /** A press, `after` seconds after the last frame. */
  press(p: Press, after = 0): void {
    const { run, stage } = this
    if (!run || !stage) return
    const got = pressRun(run, p, after)
    const j = got[0]
    if (p.kind === 'jump') stage.leap(p.dir)
    else if (j) {
      const { ask } = run.beats[j.beat]
      if (ask.kind === 'punch') stage.punch(ask.step, isHit(j.verdict))
      else if (p.kind === 'move' && this.page[p.slot]) stage.cast(this.page[p.slot], isHit(j.verdict))
    }
    this.take(got)
  }

  private take(all: readonly Judgement[]): void {
    for (const j of all) {
      meterTake(this.meter, j)
      this.hud?.judged(j)
    }
  }

  /** Once a frame while open, seconds. */
  update(dt: number): void {
    const { stage, input } = this
    if (!stage || !input || !(dt > 0)) return
    input.update(dt)
    if (!this.hud) return // (left by the controller)
    this.seen = performance.now()
    const { run } = this
    if (run) {
      if (input.device !== this.device) this.hud.buttons((this.device = input.device))
      this.take(stepRun(run, dt))
      const next = run.beats[run.next]
      if (next?.ask.kind === 'move') stage.show(next.ask.lane, next.at - run.t)
      else stage.show(-1, 0)
      this.hud.frame(run, this.meter, input.stick)
      if (runOver(run)) this.finish(run)
    }
    stage.update(dt)
  }

  private finish(run: DrillRun): void {
    this.run = null
    this.stage?.clear()
    this.showing = 'result'
    const r = resultOf(this.meter, run.beats.length)
    const { drill, level } = run.setup
    const log = this.log()
    const full = drillPay(r.grade, level)
    const want = payable(log, r.grade, level)
    const gain = want.gold || want.essence ? (this.o.pay ?? payIntoBase)(want) : want
    const kept = keepBest(usePay(log, gain), bestKey(this.o.faction, drill, level), r)
    saveLog(kept.log)
    const less = (a: Resources, b: Resources): boolean => a.gold < b.gold || a.essence < b.essence
    if (r.grade === 'S' || r.grade === 'A') this.stage?.celebrate()
    this.hud?.result({ ...r, drill, level, record: kept.record, gain, short: less(gain, want) ? 'vault' : less(want, full) ? 'day' : null, unpaid: !full.gold && !full.essence })
  }

  /** For checks. */
  info() {
    const { run, meter } = this
    const next = run?.beats[run.next]
    return {
      open: this.isOpen, showing: this.showing, drill: this.drill, level: this.level, page: this.page, t: run?.t ?? 0, end: run?.end ?? 0,
      next: next ? { at: next.at, ask: next.ask } : null, score: meter.score, streak: meter.streak, counts: { ...meter.counts },
      place: this.stage ? { ...this.stage.place } : null, stage: this.stage?.info() ?? null,
    }
  }
}

export const createTrainingDrills = (o: TrainingDrillsOptions): TrainingDrills => new TrainingDrills(o)
