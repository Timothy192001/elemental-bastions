// The sparring captain in the starter base's training yard: walk up, use the prompt, and practise the three-hit combo, the
// timed parry and the charged strike, with the game's own timing. Adds no button to the page. See README.md.
import type { CaptainState } from '../../game/captain.ts'
import { BUTTON, PAD_MAP } from '../../game/gamepad.ts'
import { chargeNow, showCharge, tellThrown } from '../../game/hold-charge.ts'
import { ART_CLIP } from '../../game/move-anim.ts'
import { getSettings } from '../../game/settings.ts'
import type { FeatureContext, FeaturePlugin } from '../types.ts'
import { Drill, STAND, shot } from './drill.ts'
import { Page, addStyles } from './page.ts'
import { DrillSound } from './sound.ts'
import { Yard } from './yard.ts'

/** How slow the world is while a blow lands. */
const STOP = 0.1
/** Punch, Block and the first move, as in a match; each of them is the hand. */
const KEYS: readonly string[] = ['KeyJ', 'KeyK', 'Space', 'Digit1', 'Numpad1']
const PAD_HAND = [...PAD_MAP.strike, ...PAD_MAP.block, BUTTON.y].reduce((m, b) => m | (1 << b), 0)
const phone = (): boolean => typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches

class Practice {
  readonly yard: Yard
  drill: Drill | null = null
  private page: Page | null = null
  private readonly ctx: FeatureContext
  private readonly sound = new DrillSound()
  private readonly unstyle = addStyles()
  private key = ''
  private pad = 0
  private stop = 0

  constructor(ctx: FeatureContext) {
    this.ctx = ctx
    this.yard = new Yard({
      here: () => ctx.mode === 'city',
      reduceMotion: () => getSettings().reduceMotion,
      phone,
      use: () => (this.drill ? this.close() : this.open()),
      gone: () => this.close(),
      drill: (dt, s) => this.step(dt, s),
    })
    // (at once, and not when a city opens: the city listens on the window too, and Escape would leave it)
    addEventListener('keydown', this.pressed, true)
    addEventListener('keyup', this.let, true)
    addEventListener('resize', this.aim)
    addEventListener('blur', this.lost)
  }

  private open(): void {
    const { root, captain, faction } = this.yard
    if (!root || !captain) return
    const drill = (this.drill = new Drill(faction))
    this.key = ''
    this.stop = 0
    this.pad = ~0 // (the press that opened it is no blow)
    this.page = new Page(root, faction, { down: () => drill.press(), up: () => drill.release(), lost: () => drill.drop() }, { calm: getSettings().reduceMotion, touch: phone() })
    this.yard.drill(true)
    this.sound.start()
    this.aim()
  }

  close(): void {
    if (!this.drill) return
    this.drill = null
    this.page?.dispose()
    this.page = null
    this.sound.stop()
    showCharge(chargeNow.wall, false)
    this.yard.drill(false)
    this.ctx.hook('cityView', null)
    this.yard.root?.querySelector('canvas')?.focus({ preventScroll: true })
  }

  private readonly aim = (): void => {
    if (!this.drill) return
    const { from, to } = shot(innerHeight > innerWidth)
    this.ctx.hook('cityView', from, to)
  }

  private readonly lost = (): void => {
    this.key = ''
    this.drill?.drop()
  }

  /** On the window, so ahead of the city's own: in a drill no key press goes further. */
  private readonly pressed = (e: KeyboardEvent): void => {
    const { drill } = this
    if (!drill) return
    e.stopImmediatePropagation()
    if (e.ctrlKey || e.metaKey || e.altKey) return
    if (e.code === 'Escape' || e.code === 'KeyE') {
      e.preventDefault()
      if (!e.repeat) this.close()
    } else if (KEYS.includes(e.code)) {
      e.preventDefault()
      if (e.repeat || this.key) return
      this.key = e.code
      drill.press()
    }
  }

  /** (Goes on to the city, which may still wait for the key one walked here with.) */
  private readonly let = (e: KeyboardEvent): void => {
    if (!this.key || e.code !== this.key) return
    this.key = ''
    this.drill?.release()
  }

  private stepPad(drill: Drill): void {
    const pad = navigator.getGamepads?.().find((p) => p?.connected && p.mapping === 'standard')
    if (!pad) return
    let now = 0
    for (let i = 0; i < pad.buttons.length; i++) if (pad.buttons[i].pressed) now |= 1 << i
    const was = this.pad
    this.pad = now
    if (now & ~was & (1 << BUTTON.b)) return this.close()
    if (now & ~was & PAD_HAND) drill.press()
    else if (was !== ~0 && was & PAD_HAND && !(now & PAD_HAND)) drill.release()
  }

  /** A frame of the drill, inside the city's own: the hand, the hero, the captain, the page. */
  private step(real: number, s: CaptainState): number {
    const { drill: d, page, sound } = this
    const { captain } = this.yard
    if (!d || !page || !captain) return real
    // the world holds its breath as a blow lands
    const slow = Math.min(real, this.stop)
    this.stop -= slow
    const dt = real - slow * (1 - STOP)
    const threw = d.threw
    d.threw = false
    d.update(dt)

    s.cast = ''
    const v = chargeNow.wall
    if (threw) {
      s.cast = ART_CLIP[d.el]
      s.castLead = d.lead
      tellThrown(v, d.faction, d.thrown)
    }
    showCharge(v, d.hold.charging, d.faction, d.hold.level, STAND.yaw)
    s.comboStep = d.step
    s.comboT = d.combo.t
    s.comboDur = d.stepLong
    s.blocking = d.guard.holding
    if (d.power > 0) {
      captain.struck(d.power, d.finisher)
      if (d.word === 'full') v.blows++
    }
    if (d.met === 'parried') {
      s.parries++
      captain.parried(d.word === 'perfect')
    } else if (d.met === 'blocked') s.guardHits++
    else if (d.met === 'hit') {
      s.hits++
      s.hitSide = 'front'
      s.hitWeight = 0.2
    }
    if (d.stop > 0 && !getSettings().reduceMotion) this.stop = Math.max(this.stop, d.stop)
    captain.update(dt, d.wind, d.open)
    sound.heard(d)
    page.show(d)
    return dt
  }

  update(): void {
    const { drill } = this
    if (!drill) return
    // (through, or the city went from under it)
    if (drill.over || !this.yard.captain || !this.yard.root) return this.close()
    this.stepPad(drill)
  }

  leave(): void {
    this.close()
    this.yard.leave()
  }

  dispose(): void {
    this.leave()
    this.yard.dispose()
    this.unstyle()
    removeEventListener('keydown', this.pressed, true)
    removeEventListener('keyup', this.let, true)
    removeEventListener('resize', this.aim)
    removeEventListener('blur', this.lost)
  }
}

let on: Practice | null = null

const plugin: FeaturePlugin & { readonly now: Practice | null } = {
  id: 'training-yard-drills',
  label: 'Sparring Captain',

  mount(ctx) {
    const mine = (on = new Practice(ctx))
    return () => {
      mine.dispose()
      if (on === mine) on = null
    }
  },

  update() {
    on?.update()
  },

  onModeChange(_ctx, mode) {
    // (the base's own screens lie over the yard, which is still there under them)
    if (mode === 'base') on?.close()
    else if (mode !== 'city') on?.leave()
  },

  /** What runs now, for checks. */
  get now() {
    return on
  },
}

export default plugin
