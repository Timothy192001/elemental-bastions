// What the page shows during a drill, and only then (`ebyd-`): the lesson, its marks and the last word. No button: the whole
// picture takes the hand's one press, and the walk's own prompt ends the drill.
import { FACTION_TOKENS } from '../../art/faction-tokens.ts'
import type { FactionId } from '../../bases/core/index.ts'
import { GOAL, type Drill, type Lesson, type Word } from './drill.ts'

const CSS = `
.ebyd-layer{position:absolute;inset:0;outline:none;overflow:hidden;touch-action:none;cursor:default;color:#f3e6c8;user-select:none;-webkit-user-select:none;-webkit-touch-callout:none;-webkit-tap-highlight-color:transparent}
/* in a drill nothing else of the walk is in the picture */
.ebyd-on>:not(canvas):not(.ebyd-layer):not(.ebwk-prompt):not(.ebch){visibility:hidden!important}
.ebyd-card{position:absolute;top:calc(10px + env(safe-area-inset-top,0px));left:50%;box-sizing:border-box;width:min(330px,calc(100% - 24px));transform:translateX(-50%);padding:8px 14px 10px;border:1px solid color-mix(in srgb,var(--c) 55%,transparent);border-radius:14px;background:rgba(20,17,14,.84);text-align:center;font:400 14px/1.3 "Avenir Next","Segoe UI",sans-serif;pointer-events:none}
.ebyd-card h2{margin:0;font:600 19px/1.2 "Iowan Old Style","Palatino Linotype",Palatino,Georgia,serif;color:color-mix(in srgb,var(--c) 45%,#fff3d6)}
.ebyd-card p{margin:3px 0 0}
.ebyd-marks{display:flex;justify-content:center;gap:9px;margin-top:8px}
.ebyd-marks i{width:11px;height:11px;border:1.5px solid rgba(243,230,200,.6);border-radius:50%;box-sizing:border-box}
.ebyd-marks i.on{border-color:var(--c);background:var(--c);box-shadow:0 0 8px var(--c)}
.ebyd-marks i[hidden]{display:none}
.ebyd-word{position:absolute;top:calc(112px + env(safe-area-inset-top,0px));left:0;right:0;text-align:center;font:700 23px/1.1 "Avenir Next","Segoe UI",sans-serif;text-shadow:0 1px 3px #000,0 0 9px rgba(0,0,0,.75);opacity:0;pointer-events:none}
.ebyd-word.good{color:color-mix(in srgb,var(--c) 40%,#fff)}
.ebyd-word.off{color:#e9d9b6;font-size:18px}
`

/** Puts the styles on the page; what comes back takes them off. */
export function addStyles(): () => void {
  const s = document.createElement('style')
  s.id = 'ebyd-css'
  s.textContent = CSS
  document.head.append(s)
  return () => s.remove()
}

const TITLE: Readonly<Record<Lesson, string>> = { combo: 'Three-hit combo', parry: 'Timed parry', charge: 'Charged strike', done: 'Well fought' }
const TOUCH: Readonly<Record<Lesson, string>> = {
  combo: 'Tap three times, one blow after the other', parry: 'Tap as the ring turns white', charge: 'Hold until the bar is full, then let go', done: '',
}
const KEYS: Readonly<Record<Lesson, string>> = {
  combo: 'Press J three times, one blow after the other', parry: 'Press K as the ring turns white', charge: 'Hold 1 until the bar is full, then let go', done: '',
}
const WORDS: Readonly<Record<Word, readonly [text: string, good: boolean]>> = {
  combo: ['Combo!', true],
  dropped: ['Too slow: keep the blows flowing', false],
  perfect: ['Perfect parry!', true],
  parried: ['Parried!', true],
  blocked: ['Blocked: press a little later', false],
  hit: ['Missed: press as it turns white', false],
  full: ['Full charge!', true],
  short: ['Hold it longer', false],
}

export interface Hand {
  down(): void
  up(): void
  /** the finger was taken away: nothing is thrown */
  lost(): void
}

export class Page {
  private readonly layer = document.createElement('div')
  private readonly root: HTMLElement
  private readonly calm: boolean
  private readonly lines: Readonly<Record<Lesson, string>>
  private readonly title = document.createElement('h2')
  private readonly line = document.createElement('p')
  private readonly marks: HTMLElement[] = []
  private readonly word = document.createElement('div')
  private lesson: Lesson | null = null
  private count = -1
  private finger = -1

  constructor(root: HTMLElement, faction: FactionId, hand: Hand, o: { calm: boolean; touch: boolean }) {
    this.root = root
    this.calm = o.calm
    this.lines = o.touch ? TOUCH : KEYS
    const { layer } = this
    layer.className = 'ebyd-layer'
    layer.setAttribute('role', 'dialog')
    layer.setAttribute('aria-modal', 'true')
    layer.setAttribute('aria-label', 'Sparring practice')
    layer.tabIndex = -1
    layer.style.setProperty('--c', FACTION_TOKENS[faction].hud.accent)
    const card = document.createElement('div')
    card.className = 'ebyd-card'
    card.setAttribute('role', 'status')
    const row = document.createElement('div')
    row.className = 'ebyd-marks'
    for (let i = 0; i < Math.max(...Object.values(GOAL)); i++) this.marks.push(document.createElement('i'))
    row.append(...this.marks)
    card.append(this.title, this.line, row)
    this.word.className = 'ebyd-word'
    this.word.setAttribute('role', 'status')
    layer.append(card, this.word)

    layer.addEventListener('pointerdown', (e) => {
      if (e.button || this.finger >= 0) return
      this.finger = e.pointerId
      try {
        layer.setPointerCapture(e.pointerId)
      } catch {
        /* the finger is gone already */
      }
      hand.down()
    })
    const ends = (what: () => void) => (e: PointerEvent): void => {
      if (e.pointerId !== this.finger) return
      this.finger = -1
      what()
    }
    layer.addEventListener('pointerup', ends(hand.up))
    layer.addEventListener('pointercancel', ends(hand.lost))
    layer.addEventListener('lostpointercapture', ends(hand.lost))
    // nothing of a drill reaches the walk under it
    for (const t of ['pointerdown', 'pointermove', 'pointerup', 'pointercancel', 'click', 'dblclick', 'mousedown', 'mousemove', 'mouseup', 'touchstart', 'touchmove', 'touchend', 'contextmenu', 'wheel'] as const) {
      const holds = t === 'contextmenu' || t === 'mousedown'
      layer.addEventListener(t, (e) => {
        e.stopPropagation()
        if (holds) e.preventDefault()
      }, { passive: !holds })
    }
    // under everything the walk has, so that its prompt stays on top
    root.querySelector('canvas')!.after(layer)
    root.classList.add('ebyd-on')
    layer.focus({ preventScroll: true })
  }

  /** A frame: only what has changed is written. */
  show(d: Drill): void {
    if (d.lesson !== this.lesson) {
      this.lesson = d.lesson
      this.count = -1
      this.title.textContent = TITLE[d.lesson]
      this.line.textContent = d.lesson === 'done' ? `Combos, parries (${d.perfect} perfect) and charges: all done.` : this.lines[d.lesson]
      this.marks.forEach((m, i) => (m.hidden = i >= GOAL[d.lesson]))
    }
    if (d.count !== this.count) {
      this.count = d.count
      this.marks.forEach((m, i) => m.classList.toggle('on', i < d.count))
    }
    if (d.word) this.say(...WORDS[d.word])
  }

  private say(text: string, good: boolean): void {
    const { word } = this
    word.textContent = text
    word.className = `ebyd-word ${good ? 'good' : 'off'}`
    word.getAnimations?.().forEach((a) => a.cancel())
    word.animate?.([
      { transform: `scale(${this.calm ? 1 : 1.3})`, opacity: 1 },
      { transform: 'scale(1)', opacity: 1, offset: 0.12 },
      { transform: 'scale(1)', opacity: 1, offset: 0.75 },
      { transform: 'scale(1)', opacity: 0 },
    ], { duration: good ? 1000 : 1500, easing: 'ease-out' })
  }

  dispose(): void {
    this.layer.remove()
    this.root.classList.remove('ebyd-on')
  }
}
