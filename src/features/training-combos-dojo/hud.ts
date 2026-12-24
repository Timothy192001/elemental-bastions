// The trials' page: the choice of three, the track with its beats and the big buttons, and the result. It decides nothing.
import { PAD_NAMES, type PadStyle } from '../../game/gamepad.ts'
import { coinsFor, type Award, type Records } from './medals.ts'
import { MEDALS, MEDAL_AT, MEDAL_NAME, TRIALS, TRIAL_IDS, isHit, type Act, type Medal, type Result, type Run, type TrialId, type Verdict } from './trials.ts'

/** What the player's hands are on. */
export type Device = 'keys' | 'touch' | PadStyle

const ACT_NAME: Readonly<Record<Act, string>> = { block: 'Block', strike: 'Strike', jump: 'Jump' }
const ACT_KEY: Readonly<Record<Act, string>> = { block: 'K', strike: 'J', jump: 'Space' }
const ACT_PAD = { block: 'lt', strike: 'x', jump: 'a' } as const
const WORD: Readonly<Record<Verdict, string>> = { perfect: 'Perfect!', good: 'Good', early: 'Too early', late: 'Too late', wrong: 'Wrong button', lost: '' }

const keyOf = (act: Act, d: Device): string => (d === 'touch' ? '' : d === 'keys' ? ACT_KEY[act] : PAD_NAMES[d][ACT_PAD[act]])

/** Where on the track a beat is met, as a share of its width. */
const HIT = 0.14

function make<K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', text = ''): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag)
  if (cls) e.className = cls
  if (text) e.textContent = text
  return e
}

export interface HudHost {
  start(t: TrialId): void
  press(a: Act): void
  menu(): void
  stop(): void
  leave(): void
}

const medalRow = (medal: Medal | null): HTMLElement => {
  const row = make('div', 'ebdt-medals')
  row.setAttribute('role', 'img')
  row.setAttribute('aria-label', medal ? `Best medal: ${MEDAL_NAME[medal]}` : 'No medal yet')
  const upTo = medal ? MEDALS.indexOf(medal) : -1
  MEDALS.forEach((m, i) => row.append(make('i', `${m}${i <= upTo ? ' won' : ''}`, MEDAL_NAME[m][0])))
  return row
}

const nextMedal = (had: Medal | null): Medal | undefined => MEDALS[had ? MEDALS.indexOf(had) + 1 : 0]

export class DojoHud {
  readonly root = make('div', 'ebdt-root')
  readonly canvas = make('canvas')
  private readonly host: HudHost
  private view: HTMLElement | null = null
  private notes: HTMLElement[] = []
  private track: HTMLElement | null = null
  private wide = 0
  private score: HTMLElement | null = null
  private shown = -1
  private word: HTMLElement | null = null
  private tip: HTMLElement | null = null
  private keys: HTMLElement | null = null

  constructor(accent: string, still: boolean, host: HudHost) {
    this.host = host
    const { root } = this
    root.style.setProperty('--c', accent)
    root.classList.toggle('ebdt-still', still)
    root.setAttribute('role', 'dialog')
    root.setAttribute('aria-modal', 'true')
    root.setAttribute('aria-label', 'Dojo Trials')
    root.append(this.canvas)
    document.body.append(root)
  }

  dispose(): void {
    this.root.remove()
  }

  private show(view: HTMLElement): void {
    this.view?.remove()
    this.view = view
    this.track = this.score = this.word = this.tip = this.keys = null
    this.notes = []
    this.root.append(view)
  }

  private button(text: string, press: () => void, cls = 'ebdt-btn'): HTMLButtonElement {
    const b = make('button', cls, text)
    b.type = 'button'
    b.addEventListener('click', press)
    return b
  }

  /** `line`: what is still going on, or went wrong; the trials cannot be begun until it is gone. */
  picker(records: Records, coins: number, line: string): void {
    const p = make('section', 'ebdt-panel')
    const head = make('header')
    head.append(make('h2', '', 'Dojo Trials'), this.button('Leave', () => this.host.leave()))
    const about = make('p', '', line || `Three quick trials. Each medal pays Mastery Coins once. You have ${coins}.`)
    about.setAttribute('role', 'status')
    const cards = make('div', 'ebdt-cards')
    for (const id of TRIAL_IDS) {
      const { best, medal } = records[id]
      const next = nextMedal(medal)
      const card = this.button('', () => this.host.start(id), 'ebdt-card')
      card.dataset.trial = id
      card.disabled = !!line
      card.append(
        make('b', '', TRIALS[id].name), make('span', '', TRIALS[id].line), medalRow(medal),
        make('em', '', `${best ? `Best ${best}. ` : ''}${next ? `${MEDAL_NAME[next]}: ${MEDAL_AT[next]} points, +${coinsFor(medal, next)} coins` : 'All medals won'}`),
      )
      cards.append(card)
    }
    p.append(head, about, cards)
    this.show(p)
    ;(p.querySelector<HTMLElement>('.ebdt-card:not(:disabled)') ?? p.querySelector<HTMLElement>('button'))?.focus({ preventScroll: true })
  }

  begin(run: Run, device: Device): void {
    const v = make('div')
    this.show(v)
    const top = make('div', 'ebdt-top')
    this.track = make('div', 'ebdt-track')
    this.track.append(make('div', 'ebdt-hit'))
    this.notes = run.beats.map((b) => {
      const n = make('div', `ebdt-note ${b.act}`, run.trial === 'flow' ? String(b.step + 1) : '')
      n.hidden = true
      return n
    })
    this.track.append(...this.notes)
    const score = make('div', 'ebdt-score')
    this.score = make('b', '', '0')
    this.shown = 0
    score.append(this.score)
    top.append(this.button('Stop', () => this.host.stop()), this.track, score)
    this.word = make('div', 'ebdt-word')
    this.word.setAttribute('aria-live', 'polite')
    this.tip = make('p', 'ebdt-tip', TRIALS[run.trial].line)
    this.keys = make('div', 'ebdt-keys')
    for (const act of TRIALS[run.trial].acts) {
      const b = make('button', 'ebdt-key')
      b.type = 'button'
      b.dataset.act = act
      b.append(make('span', '', ACT_NAME[act]), make('kbd'))
      // (as the finger comes down: a click comes too late)
      b.addEventListener('pointerdown', (e) => {
        if (e.button > 0) return
        e.preventDefault()
        this.host.press(act)
      })
      this.keys.append(b)
    }
    v.append(top, this.word, this.tip, this.keys)
    this.device(device)
    this.fit()
    // (Space and Enter are the trial's, not a button's)
    ;(document.activeElement as HTMLElement | null)?.blur()
  }

  device(d: Device): void {
    this.keys?.querySelectorAll<HTMLElement>('button').forEach((b) => {
      const kbd = b.querySelector('kbd')!
      kbd.textContent = keyOf(b.dataset.act as Act, d)
      kbd.hidden = d === 'touch'
    })
  }

  fit(): void {
    this.wide = this.track?.clientWidth ?? 0
  }

  frame(run: Run, score: number): void {
    run.beats.forEach((b, i) => {
      const left = b.at - run.t
      const on = i >= run.next && left <= b.show
      const n = this.notes[i]
      if (!n) return
      if (n.hidden === on) n.hidden = !on
      if (on) n.style.transform = `translateX(${(this.wide * (HIT + (left / b.show) * (1.04 - HIT))).toFixed(1)}px)`
    })
    if (score !== this.shown && this.score) this.score.textContent = String((this.shown = score))
    if (this.tip && run.t > run.beats[0].at - 0.4) {
      this.tip.classList.add('gone')
      this.tip = null
    }
  }

  judged(v: Verdict): void {
    const w = this.word
    if (!w || !WORD[v]) return
    w.textContent = WORD[v]
    w.className = `ebdt-word ${isHit(v) ? v : 'miss'}`
    void w.offsetWidth // (the same word twice pops twice)
    w.classList.add('pop')
  }

  result(trial: TrialId, r: Result, a: Award): void {
    const p = make('section', 'ebdt-panel')
    const end = make('div', 'ebdt-end')
    const dl = make('dl')
    for (const [k, n] of [['Score', r.score], ['Perfect', r.perfect], ['Good', r.good], ['Missed', r.missed]] as const) {
      const box = make('div')
      box.append(make('dt', '', k), make('dd', '', String(n)))
      dl.append(box)
    }
    end.append(make('div', `ebdt-big ${r.medal ?? ''}`, r.medal ? MEDAL_NAME[r.medal] : 'No medal'), dl)
    const next = nextMedal(r.medal)
    const said = a.coins ? `+${a.coins} Mastery Coins` : a.record ? 'New best score' : ''
    const gain = make('p', 'ebdt-gain', [said, next ? `${MEDAL_NAME[next]} at ${MEDAL_AT[next]}` : ''].filter(Boolean).join('. '))
    gain.setAttribute('role', 'status')
    const row = make('div', 'ebdt-row')
    const again = this.button('Try again', () => this.host.start(trial), 'ebdt-btn main')
    row.append(again, this.button('All trials', () => this.host.menu()), make('span', 'grow'), this.button('Leave', () => this.host.leave()))
    p.append(make('h2', '', TRIALS[trial].name), end, gain, row)
    this.show(p)
    again.focus({ preventScroll: true })
  }

  /** The controller (and the arrow keys) in the panels: on to the next button, or back to the last. */
  focus(step: 1 | -1): void {
    const all = [...this.root.querySelectorAll<HTMLButtonElement>('.ebdt-panel button:not(:disabled)')]
    if (!all.length) return
    const at = all.findIndex((b) => b === document.activeElement)
    all[(Math.max(0, at) + step + all.length) % all.length].focus()
  }

  click(): void {
    const b = document.activeElement
    if (b instanceof HTMLButtonElement && this.root.contains(b)) b.click()
  }
}
