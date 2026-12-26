// The first minutes on a phone: where the thumbs go, shown in the base and in the first match until the player moves, and
// a way back into the base whatever closed it. Nothing stays on the page and no button is added. README.md.
import { getAccount } from '../../game/account-panel.ts'
import { getSettings } from '../../game/settings.ts'
import { GUIDE, readProgress } from '../../bases/onboarding/steps.ts'
import type { FeatureContext, FeaturePlugin } from '../types.ts'
import { GuideAside } from './guide-aside.ts'
import { HINT, ThumbHint, fieldOf, isDue, readSeen, type Field, type Seen } from './rules.ts'
import { Thumbs } from './thumbs.ts'
import { DrawHooks, answerLost } from './way-back.ts'

/** Whatever lies over a field and wants an answer first. The city itself says it is a dialog. An open Orders drawer and the
 *  Build sheet reach over where the thumbs are shown. (Those that say they are hidden need not be measured.) */
const OVER = ':is([role="dialog"],[aria-modal="true"],.ebod-drawer,.ebct-builder):not(.ebct-root,[hidden])'

function covered(): boolean {
  for (const e of document.querySelectorAll(OVER)) if (e.getClientRects().length) return true
  return false
}

const touch = (): boolean => typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches

let seen: Seen | null = null
function load(): Seen {
  if (seen) return seen
  let text: string | null = null
  let walked = false
  try {
    text = localStorage.getItem(HINT.key)
    const guide = readProgress(localStorage.getItem(GUIDE.key))
    walked = guide.over || guide.done.includes('walk')
  } catch {
    // no storage: it lasts until the page closes
  }
  seen = readSeen(text)
  // (somebody who played before there were thumbs to see knows where they go)
  if (text === null) {
    if (walked) seen.base = HINT.showings
    if (getAccount().matches > 0) seen.fight = HINT.showings
  }
  return seen
}
function keep(f: Field, n: number): void {
  const s = load()
  s[f] = Math.min(HINT.showings, n)
  try {
    localStorage.setItem(HINT.key, JSON.stringify(s))
  } catch {
    // see load
  }
}

/** The hint of one field, from arriving there until it is gone. */
class Due {
  readonly field: Field
  private readonly hint: ThumbHint
  private thumbs: Thumbs | null = null
  private thumb = false
  private beat = 0
  /** the page's width: asked for while a thumb moves, it would have the page laid out at once, every frame */
  private wide = innerWidth

  constructor(field: Field) {
    this.field = field
    this.hint = new ThumbHint(field)
    for (const type of ['touchstart', 'touchmove', 'touchend', 'touchcancel'] as const) addEventListener(type, this.fingers, { capture: true, passive: true })
    addEventListener('resize', this.sized)
    addEventListener('blur', this.away)
    document.addEventListener('visibilitychange', this.away)
  }

  get over(): boolean {
    return this.hint.phase === 'gone'
  }

  private readonly sized = (): void => void (this.wide = innerWidth)

  /** Is a finger on the stick's side? Only listened to, and only while this hint is due. */
  private readonly fingers = (e: TouchEvent): void => {
    this.thumb = false
    // (a cancel that another feature sends to a button may come without its list: nobody is on the glass then)
    const on = e.touches as TouchList | undefined
    if (on) for (let i = 0; i < on.length; i++) this.thumb ||= on[i].clientX < this.wide * 0.46
  }

  /** Another window, or the app put away: the browser may never tell of the finger again. */
  private readonly away = (): void => void (this.thumb = false)

  update(ctx: FeatureContext, dt: number): void {
    if ((this.beat += dt) < HINT.look) return
    const t = this.beat
    this.beat = 0
    const { hint } = this
    const at = this.where(ctx)
    const clear = !!at && !covered()
    this.thumbs?.aside(!clear)
    if (!hint.step(t, clear, this.thumb, at?.x ?? 0, at?.z ?? 0)) return
    if (hint.phase === 'up') {
      const parent = this.field === 'base' ? document.querySelector<HTMLElement>('.ebct-root') : ctx.hud
      if (parent) {
        this.thumbs = new Thumbs(parent, this.field, getSettings().reduceMotion)
        // (a frame later, or there is nothing to fade in from)
        requestAnimationFrame(() => this.thumbs?.show(hint.phase === 'up'))
      }
      keep(this.field, load()[this.field] + 1)
    } else this.thumbs?.show(false)
    if (hint.learned) keep(this.field, HINT.showings)
  }

  /** Where the hero stands while their hands are free, else null. */
  private where(ctx: FeatureContext): { x: number; z: number } | null {
    if (this.field === 'fight') return ctx.phase === 'play' && !ctx.paused ? ctx.player() : null
    const city = ctx.hook<{ ready: boolean; defense: unknown; at: { x: number; z: number } | null } | null>('cityInfo')
    return city?.ready && !city.defense ? city.at : null
  }

  dispose(): void {
    for (const type of ['touchstart', 'touchmove', 'touchend', 'touchcancel'] as const) removeEventListener(type, this.fingers, { capture: true })
    removeEventListener('resize', this.sized)
    removeEventListener('blur', this.away)
    document.removeEventListener('visibilitychange', this.away)
    this.thumbs?.dispose()
    this.thumbs = null
  }
}

let due: Due | null = null
let hooks = new DrawHooks()
const guide = new GuideAside()
/** the walkable base's layer on the page, from its opening until it has been looked after */
let city: HTMLElement | null = null

const drop = (): void => {
  due?.dispose()
  due = null
}

const plugin: FeaturePlugin = {
  id: 'mobile-first-run-polish',
  label: 'First minutes on a phone',

  mount() {
    seen = null
    hooks = new DrawHooks()
    return () => {
      drop()
      guide.back()
      city = null
    }
  },

  onModeChange(_ctx, mode) {
    drop()
    guide.back()
    if (mode === 'city') {
      hooks.opened()
      city = document.querySelector<HTMLElement>('.ebct-root')
    } else if (city) {
      answerLost(city)
      city = null
    }
    const field = fieldOf(mode)
    if (field && touch() && isDue(load(), field)) due = new Due(field)
  },

  update(ctx, dt) {
    if (ctx.mode !== 'city' && ctx.mode !== 'visit') hooks.outside()
    if (city && ctx.mode === 'city') guide.update(dt, city, covered)
    if (due) {
      due.update(ctx, dt)
      if (due.over) drop()
    }
  },
}

export default plugin
