// The practice dummy in the walkable city's Training Yard: strike it with all four elements, see what it is worth a second,
// and beat your own best. See README.md.
import * as THREE from 'three'
import { type FactionId } from '../../bases/core/index.ts'
import type { CaptainState } from '../../game/captain.ts'
import { COMBOS } from '../../game/combo.ts'
import { BUTTON, PAD_MAP } from '../../game/gamepad.ts'
import { ART_CLIP } from '../../game/move-anim.ts'
import { getSettings } from '../../game/settings.ts'
import type { FeatureContext, FeaturePlugin } from '../types.ts'
import { CityDummy } from './city.ts'
import { Hud, WRAPS } from './hud.ts'
import { boutShot } from './place.ts'
import { RecordBook, type Store } from './records.ts'
import { Bout, type Blow } from './rules.ts'
import { BoutSound } from './sound.ts'
import { addStyles } from './styles.ts'

/** How slow the world is while a blow lands. */
const STOP = 0.1

function storage(): Store | null {
  try {
    return localStorage
  } catch {
    return null
  }
}

const bits = (list: readonly number[]): number => list.reduce((m, b) => m | (1 << b), 0)
const PAD_STRIKE = bits(PAD_MAP.strike)

class Running {
  readonly city: CityDummy
  readonly book = new RecordBook(storage())
  bout: Bout | null = null
  hud: Hud | null = null
  private readonly ctx: FeatureContext
  private readonly sound = new BoutSound()
  private readonly unstyle = addStyles()
  private readonly v = new THREE.Vector3()
  private pad = 0
  private keyDown = false
  private stop = 0
  /** the settings drawer's Shadows; it comes in the drawer's own download */
  private shadows = true
  private quiet: (() => void) | null = null
  private gone = false

  constructor(ctx: FeatureContext) {
    this.ctx = ctx
    this.city = new CityDummy({
      here: () => ctx.mode === 'city',
      reduceMotion: () => getSettings().reduceMotion,
      phone: () => typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches,
      shadows: () => this.shadows,
      ask: () => this.open(),
      fight: (dt, s) => this.fight(dt, s),
    })
    import('../../bases/city-expansion/graphics-settings-menu/index.ts').then(({ baseSettings }) => {
      if (this.gone) return
      const tell = (): void => void (this.shadows = baseSettings.get().shadows)
      this.quiet = baseSettings.onChange(tell)
      tell()
    }).catch((e) => console.warn('duel-practice-dummy: no settings', e))
    // (at once, and not when a city opens: the city listens on the window too, and Escape would leave it)
    addEventListener('keydown', this.key, true)
    addEventListener('keyup', this.key, true)
    addEventListener('resize', this.aim)
    addEventListener('blur', this.letGo)
  }

  private open(): void {
    const { root, dummy, faction } = this.city
    if (this.bout || !root || !dummy) return
    this.bout = new Bout(faction)
    this.stop = 0
    this.keyDown = false
    this.pad = ~0 // (the press that opened it is no blow)
    this.hud = new Hud(root, faction, this.book.best(faction), {
      strike: (down) => (down ? this.strike() : this.letGo()),
      burst: () => this.bout?.burst(),
      wrap: (f) => this.wrap(f),
      leave: () => this.close(),
    }, getSettings().reduceMotion)
    this.city.fight(true)
    this.sound.start()
    this.aim()
  }

  close(): void {
    const { hud } = this
    if (!hud) return
    this.bout = this.hud = null
    hud.dispose()
    this.sound.stop()
    this.city.fight(false)
    this.ctx.hook('cityView', null)
    this.city.root?.querySelector('canvas')?.focus({ preventScroll: true })
  }

  private readonly aim = (): void => {
    if (!this.hud) return
    const { from, to } = boutShot(innerHeight > innerWidth)
    this.ctx.hook('cityView', from, to)
  }

  private strike(): void {
    const { bout } = this
    if (!bout) return
    bout.strike()
    bout.held = true
  }

  private readonly letGo = (): void => {
    this.keyDown = false
    if (this.bout) this.bout.held = false
  }

  private wrap(f: FactionId): void {
    if (this.bout) this.bout.wrap = f
  }

  /** On the window, so ahead of the city's own: in a bout no key goes further. */
  private readonly key = (e: KeyboardEvent): void => {
    const { bout, hud } = this
    if (!bout || !hud) return
    e.stopImmediatePropagation()
    const { code } = e
    const strike = code === 'KeyJ' || (code === 'Space' && !(e.target instanceof HTMLButtonElement))
    if (e.type === 'keyup') {
      if (strike && this.keyDown) this.letGo()
      return
    }
    if (e.ctrlKey || e.metaKey || e.altKey) return
    if (code === 'Escape') {
      e.preventDefault()
      return this.close()
    }
    const digit = /^(?:Digit|Numpad)([1-4])$/.exec(code)
    if (!strike && code !== 'KeyK' && !digit) return
    e.preventDefault()
    if (e.repeat) return
    if (strike) {
      this.keyDown = true
      this.strike()
    } else if (digit) this.wrap(WRAPS[Number(digit[1]) - 1])
    else bout.burst()
  }

  private stepPad(bout: Bout): void {
    const pad = navigator.getGamepads?.().find((p) => p?.connected && p.mapping === 'standard')
    if (!pad) return
    let now = 0
    for (let i = 0; i < pad.buttons.length; i++) if (pad.buttons[i].pressed) now |= 1 << i
    const down = now & ~this.pad
    const up = this.pad & ~now
    this.pad = now
    const hit = (b: number): boolean => (down & (1 << b)) !== 0
    if (hit(BUTTON.b)) return this.close()
    if (down & PAD_STRIKE) this.strike()
    else if (up & PAD_STRIKE && !(now & PAD_STRIKE)) this.letGo()
    if (hit(BUTTON.y)) bout.burst()
    const turn = (hit(BUTTON.rb) || hit(BUTTON.right) ? 1 : 0) - (hit(BUTTON.lb) || hit(BUTTON.left) ? 1 : 0)
    if (turn) this.wrap(WRAPS[(WRAPS.indexOf(bout.wrap) + turn + WRAPS.length) % WRAPS.length])
  }

  /** A frame of the bout, inside the city's own: the blows, the hero who throws them, the dummy, the page. */
  private fight(real: number, s: CaptainState): number {
    const { bout, hud, city } = this
    const { dummy } = city
    if (!bout || !hud || !dummy) return real
    // the world holds its breath as a blow lands, the round's clock too: a record is the same with or without it
    const slow = Math.min(real, this.stop)
    this.stop -= slow
    const dt = real - slow * (1 - STOP)
    const was = bout.phase
    bout.step(dt)
    s.cast = ''
    for (const e of bout.events) {
      if (e.kind === 'swing') this.sound.swing(COMBOS[bout.el][e.step].limb === 'foot')
      else if (e.kind === 'gather') {
        s.cast = ART_CLIP[bout.el]
        s.castLead = bout.burstLead
        this.sound.swing(false)
      } else if (e.kind === 'blow') this.landed(e)
      else {
        const fresh = this.book.settle(city.faction, e.result)
        hud.best(this.book.best(city.faction), fresh)
        hud.over(e.result, fresh)
        this.keyDown = false
        if (fresh.length) this.sound.best()
      }
    }
    if (was === 'done' && bout.phase === 'run') hud.again(this.book.best(city.faction))
    const { combo } = bout
    s.comboStep = combo.step
    s.comboT = combo.t
    s.comboDur = combo.step >= 0 ? COMBOS[bout.el][combo.step].dur : 0
    dummy.update(dt, bout.auraKind, bout.frozen)
    hud.show(bout, real)
    return dt
  }

  private landed(b: Blow): void {
    const dummy = this.city.dummy!
    dummy.struck(b)
    this.sound.blow(b)
    if (!getSettings().reduceMotion) this.stop = Math.max(this.stop, b.stop)
    if (!dummy.seen) return
    const p = dummy.group.localToWorld(this.v.copy(dummy.at)).applyMatrix4(dummy.eye)
    this.hud!.blow(b, (p.x * 0.5 + 0.5) * innerWidth, (0.5 - p.y * 0.5) * innerHeight)
  }

  update(): void {
    const { bout } = this
    if (!bout) return
    // (the city went from under it)
    if (!this.city.dummy || !this.city.root) return this.close()
    this.stepPad(bout)
  }

  leave(): void {
    this.close()
    this.city.leave()
  }

  dispose(): void {
    this.gone = true
    this.quiet?.()
    this.leave()
    this.city.dispose()
    this.unstyle()
    removeEventListener('keydown', this.key, true)
    removeEventListener('keyup', this.key, true)
    removeEventListener('resize', this.aim)
    removeEventListener('blur', this.letGo)
  }
}

let on: Running | null = null

const plugin: FeaturePlugin & { readonly running: Running | null } = {
  id: 'duel-practice-dummy',
  label: 'Practice Dummy',

  mount(ctx) {
    const mine = (on = new Running(ctx))
    return () => {
      mine.dispose()
      if (on === mine) on = null
    }
  },

  update() {
    on?.update()
  },

  onModeChange(_ctx, mode) {
    if (!on) return
    // (the base's own screens lie over the city, which is still there under them)
    if (mode === 'base') on.close()
    else if (mode !== 'city') on.leave()
  },

  /** What runs now, for checks. */
  get running() {
    return on
  },
}

export default plugin
