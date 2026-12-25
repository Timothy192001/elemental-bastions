// The page over a bout: the live numbers, the personal bests, the four elements, the two blows, and the damage that floats
// off the dummy. Built once per bout; in a frame only what has changed is written.
import { FACTION_TOKENS } from '../../art/faction-tokens.ts'
import { FACTION_IDS, FACTION_NAMES, type FactionId } from '../../bases/core/index.ts'
import type { Reaction } from '../../game/aura.ts'
import type { Best, Feat } from './records.ts'
import { NOTE, POWER, ROUND, type Blow, type Bout, type Result } from './rules.ts'

/** In the order of the keys 1-4. */
export const WRAPS: readonly FactionId[] = ['flame', 'tide', 'stone', 'gale']
const TINT: Readonly<Record<FactionId, string>> = { flame: '#ff7a3a', tide: '#4db4f0', stone: '#d6a45c', gale: '#8fe0c0' }
const FEAT: Readonly<Record<Feat, string>> = { dps: 'DPS', combo: 'Combo', hit: 'Best hit' }
const HELLO = "Strike to begin. Lay one element's mark, then set it off with another."
/** Seconds a reaction's note stays, and how many numbers float at once. */
const TIP = 3.2
const NUMBERS = 10

export interface Hands {
  strike(down: boolean): void
  burst(): void
  wrap(f: FactionId): void
  leave(): void
}

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', text = ''): HTMLElementTagNameMap[K] => {
  const e = document.createElement(tag)
  if (cls) e.className = cls
  if (text) e.textContent = text
  return e
}
const word = (r: Reaction): string => r[0].toUpperCase() + r.slice(1)

export class Hud {
  readonly layer = el('div', 'ebpd-layer')
  private readonly root: HTMLElement
  private readonly calm: boolean
  private readonly dps = el('b')
  private readonly combo = el('b')
  private readonly hit = el('b')
  private readonly dpsName = el('i')
  private readonly time = el('div', 'ebpd-time')
  private readonly clock = el('span')
  private readonly tip = el('p', 'ebpd-tip')
  private readonly strike: HTMLButtonElement
  private readonly burst: HTMLButtonElement
  private readonly wraps: HTMLButtonElement[]
  private readonly bests = {} as Record<Feat, { box: HTMLElement; n: HTMLElement }>
  private readonly nums: HTMLElement[] = []
  private readonly was = new Map<HTMLElement, string>()
  private next = 0
  private tipLeft = 0
  /** what the line says when no note is up */
  private line = HELLO
  private left = -1
  private cool = -1

  constructor(root: HTMLElement, faction: FactionId, best: Best, hands: Hands, calm: boolean) {
    this.root = root
    this.calm = calm
    const { layer } = this
    layer.setAttribute('role', 'dialog')
    layer.setAttribute('aria-modal', 'true')
    layer.setAttribute('aria-label', 'Practice Dummy')
    layer.tabIndex = -1
    layer.style.setProperty('--c', FACTION_TOKENS[faction].hud.accent)

    const button = (cls: string, text: string, key: string): HTMLButtonElement => {
      const b = el('button', cls, text)
      b.type = 'button'
      if (key) b.append(el('kbd', '', key))
      return b
    }
    const leave = button('ebpd-leave', 'Leave', '')
    leave.addEventListener('click', hands.leave)

    const board = el('div', 'ebpd-board')
    for (const [n, name] of [[this.dps, this.dpsName], [this.combo, el('i', '', 'Combo')], [this.hit, el('i', '', 'Best hit')]] as const) {
      const d = el('div')
      d.append(n, name)
      board.append(d)
    }
    this.time.append(el('u'), this.clock)
    board.append(this.time)

    const bests = el('div', 'ebpd-best')
    bests.append(el('h2', '', `${FACTION_NAMES[faction]} personal best`))
    for (const f of ['dps', 'combo', 'hit'] as const) {
      const box = el('div')
      const n = el('b')
      box.append(n, el('i', '', FEAT[f]))
      bests.append(box)
      this.bests[f] = { box, n }
    }
    this.tip.setAttribute('role', 'status')

    const wraps = el('div', 'ebpd-wraps')
    wraps.setAttribute('role', 'radiogroup')
    wraps.setAttribute('aria-label', 'Element of your blows')
    this.wraps = WRAPS.map((f, i) => {
      const b = button('', FACTION_NAMES[f], String(i + 1))
      b.setAttribute('role', 'radio')
      b.style.setProperty('--e', TINT[f])
      b.addEventListener('pointerdown', () => hands.wrap(f))
      b.addEventListener('click', () => hands.wrap(f))
      wraps.append(b)
      return b
    })

    // (a blow goes off as the finger comes down; a click without one is a screen reader's, or the controller's)
    this.strike = button('ebpd-strike', 'Strike', 'J')
    this.burst = button('ebpd-burst', 'Burst', 'K')
    this.strike.addEventListener('pointerdown', (e) => {
      if (e.button) return
      try {
        this.strike.setPointerCapture(e.pointerId)
      } catch {
        /* the finger is gone already */
      }
      hands.strike(true)
    })
    for (const up of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) this.strike.addEventListener(up, () => hands.strike(false))
    this.burst.addEventListener('pointerdown', (e) => void (e.button || hands.burst()))
    for (const [b, act] of [[this.strike, () => { hands.strike(true); hands.strike(false) }], [this.burst, hands.burst]] as const) {
      b.addEventListener('click', (e) => void (e.detail === 0 && act()))
    }
    layer.addEventListener('pointerdown', (e) => {
      if (e.target === layer && !e.button) {
        hands.strike(true)
        hands.strike(false)
      }
    })
    // nothing of a bout reaches the walk under it
    for (const t of ['pointerdown', 'pointermove', 'pointerup', 'pointercancel', 'click', 'dblclick', 'mousedown', 'mousemove', 'mouseup', 'touchstart', 'touchmove', 'touchend', 'contextmenu', 'wheel'] as const) {
      layer.addEventListener(t, (e) => {
        e.stopPropagation()
        // (a mouse takes no focus: Space stays the strike)
        if (t === 'contextmenu' || t === 'mousedown') e.preventDefault()
      }, { passive: t !== 'contextmenu' && t !== 'mousedown' })
    }

    for (let i = 0; i < NUMBERS; i++) {
      const n = el('span', 'ebpd-num')
      n.setAttribute('aria-hidden', 'true')
      this.nums.push(n)
    }
    layer.append(...this.nums, board, bests, this.tip, wraps, this.burst, this.strike, leave)
    root.classList.add('ebpd-on')
    root.append(layer)
    layer.focus({ preventScroll: true })
    this.best(best, [])
    this.say(HELLO)
  }

  private text(e: HTMLElement, s: string): void {
    if (this.was.get(e) === s) return
    this.was.set(e, s)
    e.textContent = s
  }

  private say(s: string, name = '', color = ''): void {
    const key = `${name}|${s}`
    if (this.was.get(this.tip) === key) return
    this.was.set(this.tip, key)
    this.tip.textContent = ''
    if (name) {
      const b = el('b', '', name)
      b.style.color = color
      this.tip.append(b, ' ')
    }
    this.tip.append(s)
  }

  best(best: Best, fresh: readonly Feat[]): void {
    for (const f of Object.keys(this.bests) as Feat[]) {
      this.text(this.bests[f].n, best[f] ? String(best[f]) : '–')
      this.bests[f].box.classList.toggle('new', fresh.includes(f))
    }
  }

  /** A frame. */
  show(b: Bout, dt: number): void {
    const run = b.phase === 'run'
    this.text(this.dps, String(Math.round(b.phase === 'done' ? b.total / ROUND.seconds : b.live)))
    this.text(this.dpsName, b.phase === 'done' ? 'Round DPS' : 'Live DPS')
    this.text(this.combo, String(run ? b.row : b.count.best))
    this.text(this.hit, String(b.top))
    this.text(this.clock, `${Math.ceil(b.left)} s`)
    const left = Math.round((b.left / ROUND.seconds) * 200) / 200
    if (left !== this.left) this.time.style.setProperty('--left', String((this.left = left)))
    const cool = Math.round((b.cool / POWER.cooldown) * 40) / 40
    if (cool !== this.cool) {
      this.burst.style.setProperty('--cool', String((this.cool = cool)))
      this.burst.classList.toggle('cool', cool > 0)
    }
    this.strike.classList.toggle('down', b.held)
    if (this.was.get(this.layer) !== b.wrap) {
      this.was.set(this.layer, b.wrap)
      this.layer.style.setProperty('--w', TINT[b.wrap])
      WRAPS.forEach((f, i) => this.wraps[i].setAttribute('aria-checked', String(f === b.wrap)))
    }
    if (run && this.line) this.line = ''
    if (this.tipLeft > 0) this.tipLeft -= dt
    if (this.tipLeft <= 0) this.say(this.line)
  }

  /** `x`, `y`: where the blow went in, in the page's pixels. */
  blow(b: Blow, x: number, y: number): void {
    const color = TINT[b.of]
    this.float(String(b.damage), x + (this.next % 2 ? 26 : -26) + (Math.random() - 0.5) * 16, y - 18, `color-mix(in srgb,${color} 45%,#fff)`, b.burst || b.finisher || b.reaction ? ' big' : '')
    if (!b.reaction) return
    this.float(word(b.reaction).toUpperCase(), x, y - 56, color, ' word')
    this.say(NOTE[b.reaction], `${word(b.reaction)}.`, `color-mix(in srgb,${color} 60%,#fff)`)
    this.tipLeft = TIP
  }

  private float(text: string, x: number, y: number, color: string, cls: string): void {
    const n = this.nums[(this.next = (this.next + 1) % NUMBERS)]
    n.textContent = text
    n.className = `ebpd-num${cls}`
    n.style.color = color
    // (clear of the board and the page's edge)
    n.style.left = `${Math.round(Math.min(innerWidth - 70, Math.max(70, x)))}px`
    n.style.top = `${Math.round(y)}px`
    const at = 'translate(-50%,-50%)'
    // (a word stays below the note over it)
    const up = this.calm || cls === ' word' ? '' : ' translateY(-30px)'
    n.getAnimations?.().forEach((a) => a.cancel())
    n.animate?.([
      { transform: `${at} scale(${this.calm ? 1 : 1.35})`, opacity: 1 },
      { transform: `${at} scale(1)`, opacity: 1, offset: 0.14 },
      { transform: `${at}${up}`, opacity: 0 },
    ], { duration: cls === ' word' ? 1100 : 800, easing: 'ease-out' })
  }

  over(r: Result, fresh: readonly Feat[]): void {
    const what = fresh.map((f) => f === 'dps' ? FEAT[f] : FEAT[f].toLowerCase())
    const list = what.length > 1 ? `${what.slice(0, -1).join(', ')} and ${what.at(-1)}` : what[0]
    this.line = `${r.reactions} reaction${r.reactions === 1 ? '' : 's'}. Strike to go again.`
    this.tipLeft = 0
    if (list) this.line = `${list}. ${this.line}`
    this.say(this.line, list ? 'New record:' : 'Round over.', '#ffe08a')
    this.tipLeft = Infinity
  }

  /** A new round: the last one's words go. */
  again(best: Best): void {
    this.tipLeft = 0
    this.line = ''
    this.best(best, [])
  }

  dispose(): void {
    this.layer.remove()
    this.root.classList.remove('ebpd-on')
  }
}

// (a faction more would need a button of its own)
if (WRAPS.length !== FACTION_IDS.length) throw new Error('practice dummy: an element without a button')
