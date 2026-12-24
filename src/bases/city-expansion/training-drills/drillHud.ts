// The drills on the page: the panel to pick one, the note track with score and combo meter while it runs, the buttons, and
// the result. It decides nothing: trainingDrills.ts tells it what to show and hears its buttons.
import { icon, shortName } from '../../../game/bend-icons.ts'
import { PHONE_PAD, keyCap, padCaps, PAGE_KEYS, phoneScale, type PhoneSpot } from '../../../game/bending-input.ts'
import { BEND_MOVES, type BendMoveId } from '../../../game/bending-moves.ts'
import { COMBOS } from '../../../game/combo.ts'
import type { ElementId } from '../../../game/elements.ts'
import { PAD_NAMES, type PadStyle } from '../../../game/gamepad.ts'
import type { FlipDir } from '../../../game/flip-arc.ts'
import type { Resources } from '../../core/index.ts'
import { meterFill, timesFor, type ComboMeter, type DrillResult } from './comboMeter.ts'
import { DRILL_IDS, DRILL_LEVELS, isHit, type Ask, type DrillId, type DrillLevel, type DrillRun, type Judgement } from './drillSequence.ts'
import type { Best } from './drillRewards.ts'
import { addDrillStyles } from './styles.ts'

export type Device = 'keys' | 'touch' | PadStyle

export const DRILL_NAMES: Readonly<Record<DrillId, { name: string; about: string }>> = {
  combo: { name: 'Combo timing', about: 'Land your five-blow chain on the dummy, each blow on its beat.' },
  abilities: { name: 'Ability targets', about: 'Hit each target with the move it asks for as its ring closes.' },
  flips: { name: 'Flip practice', about: 'Jump, boost and flip: backflips and side flips, in time.' },
}
const LEVEL_NAMES: Readonly<Record<DrillLevel, string>> = { novice: 'Novice', adept: 'Adept', master: 'Master' }
const FLIP_NAMES: Readonly<Record<FlipDir, string>> = { front: 'Front flip', back: 'Backflip', left: 'Left side flip', right: 'Right side flip' }
const FLIP_ARROWS: Readonly<Record<FlipDir, string>> = { front: '↑', back: '↓', left: '←', right: '→' }
const FLIP_KEYS: Readonly<Record<FlipDir, string>> = { front: 'W', back: 'S', left: 'A', right: 'D' }

const TRACK = { /** seconds of track ahead of the ring */ ahead: 2.6, at: 0.18, passed: 0.3 } as const

/** What the next beat wants, in the words of the hands that play. */
export function askLine(ask: Ask, el: ElementId, page: readonly BendMoveId[], device: Device): string {
  const pad = device === 'ps' || device === 'xbox' ? PAD_NAMES[device] : null
  if (ask.kind === 'punch') {
    const hits = COMBOS[el]
    const what = hits[ask.step].limb === 'foot' ? 'Kick' : 'Punch'
    return `${ask.step === hits.length - 1 ? 'Finisher' : what}: ${pad ? pad.x : device === 'touch' ? 'tap' : 'J or click'}`
  }
  if (ask.kind === 'move') {
    const id = page[ask.slot]
    if (!id) return ''
    const how = pad ? `hold ${pad.lb} + ${padCaps(id, page, device as PadStyle).face}` : device === 'touch' ? 'tap it' : keyCap(PAGE_KEYS[0][ask.slot])
    return `${BEND_MOVES[id].name}: ${how}`
  }
  const jump = pad ? pad.a : device === 'touch' ? 'Jump' : 'Space'
  if (ask.kind === 'jump') return ask.stage === 'jump' ? `Jump: ${device === 'touch' ? 'tap it' : jump}` : `Boost: ${jump} again`
  return `${FLIP_NAMES[ask.dir]}: ${device === 'keys' ? `hold ${FLIP_KEYS[ask.dir]}` : `stick ${FLIP_ARROWS[ask.dir]}`} + ${jump}`
}

export interface PickerView {
  level: DrillLevel
  best: Readonly<Record<DrillId, Best | undefined>>
  left: Resources
}
export interface ResultView extends DrillResult {
  drill: DrillId
  level: DrillLevel
  record: boolean
  /** what went into the vault, and why if it was less than the grade is worth */
  gain: Resources
  short: 'day' | 'vault' | null
  /** the grade the next pay starts at was not reached */
  unpaid: boolean
}
export interface HudActions {
  level(l: DrillLevel): void
  start(d: DrillId): void
  again(): void
  menu(): void
  stop(): void
  leave(): void
}

const amount = (r: Resources): string => [r.gold ? `${r.gold} gold` : '', r.essence ? `${r.essence} essence` : ''].filter(Boolean).join(' and ')

export class DrillHud {
  readonly root = document.createElement('div')
  private readonly panel = document.createElement('div')
  private readonly run = document.createElement('div')
  private readonly notes: (HTMLElement | null)[] = []
  private readonly el: ElementId
  private track!: HTMLElement
  private hit!: HTMLElement
  private ask!: HTMLElement
  private word!: HTMLElement
  private score!: HTMLElement
  private streak!: HTMLElement
  private bar!: HTMLElement
  private stick!: HTMLElement
  private hands: HTMLElement | null = null
  private drill: DrillId = 'combo'
  private page: readonly BendMoveId[] = []
  private device: Device = 'keys'
  private shown = ''
  private count = 0
  private width = 0

  constructor(parent: HTMLElement, el: ElementId, color: string, still: boolean, act: HudActions) {
    addDrillStyles()
    this.el = el
    const { root, panel, run } = this
    root.className = `ebdr-root${still ? ' ebdr-still' : ''}`
    root.style.setProperty('--el', color)
    panel.className = 'ebdr-panel'
    panel.setAttribute('role', 'dialog')
    panel.setAttribute('aria-label', 'Training yard drills')
    run.className = 'ebdr-run'
    run.hidden = true
    run.innerHTML = `<div class="ebdr-top"><button type="button" class="ebdr-btn" data-do="stop">Stop</button>
      <div class="ebdr-mid"><div class="ebdr-track" aria-hidden="true"><div class="ebdr-hit"></div></div><p class="ebdr-ask"></p></div>
      <div class="ebdr-score"><b>0</b><span></span><div class="ebdr-bar"><i></i></div></div></div>
      <div class="ebdr-word" role="status"></div><div class="ebdr-stick" hidden><i></i></div>`
    const get = (q: string): HTMLElement => run.querySelector<HTMLElement>(q)!
    this.track = get('.ebdr-track')
    this.hit = get('.ebdr-hit')
    this.ask = get('.ebdr-ask')
    this.word = get('.ebdr-word')
    this.score = get('.ebdr-score b')
    this.streak = get('.ebdr-score span')
    this.bar = get('.ebdr-bar')
    this.stick = get('.ebdr-stick')
    root.append(run, panel)
    root.addEventListener('click', (e) => {
      const b = (e.target as Element).closest<HTMLElement>('[data-do]')
      if (!b) return
      const [what, arg] = b.dataset.do!.split(':')
      if (what === 'level') act.level(arg as DrillLevel)
      else if (what === 'start') act.start(arg as DrillId)
      else if (what === 'again') act.again()
      else if (what === 'menu') act.menu()
      else if (what === 'stop') act.stop()
      else if (what === 'leave') act.leave()
    })
    parent.append(root)
    addEventListener('resize', this.fit)
    this.fit()
  }

  dispose(): void {
    removeEventListener('resize', this.fit)
    this.root.remove()
  }

  private readonly fit = (): void => {
    this.root.style.setProperty('--pad', String(phoneScale(innerWidth, innerHeight)))
    this.width = this.track.clientWidth
  }

  // ---- panels ----

  private show(html: string, focus: string): void {
    this.run.hidden = true
    this.panel.hidden = false
    this.panel.innerHTML = html
    this.panel.querySelector<HTMLElement>(focus)?.focus({ preventScroll: true })
  }

  picker(v: PickerView, focus = '.ebdr-card'): void {
    const left = amount(v.left)
    this.show(`<h2>Training yard</h2><p>${left ? `Good drills still pay up to ${left} today.` : 'You have earned all of today’s practice pay. Scores still count.'}</p>
      <div class="ebdr-row" role="group" aria-label="Level">${DRILL_LEVELS.map((l) => `<button type="button" class="ebdr-btn" data-do="level:${l}" aria-pressed="${l === v.level}">${LEVEL_NAMES[l]}</button>`).join('')}<span class="grow"></span><button type="button" class="ebdr-btn" data-do="leave">Leave</button></div>
      <div class="ebdr-cards">${DRILL_IDS.map((d) => {
        const b = v.best[d]
        return `<button type="button" class="ebdr-card" data-do="start:${d}"><b>${DRILL_NAMES[d].name}</b><span>${DRILL_NAMES[d].about}</span><i>${b ? `Best ${b.score.toLocaleString('en')} · ${b.grade}` : 'Not tried yet'}</i></button>`
      }).join('')}</div>`, focus)
  }

  result(v: ResultView): void {
    const ms = Math.round(v.off * 1000)
    const stat = (n: string, x: string | number): string => `<div><dt>${n}</dt><dd>${x}</dd></div>`
    const gain = amount(v.gain)
    const why = v.short === 'day' ? 'That is all the yard pays today.' : v.short === 'vault' ? 'Your vault is full.' : v.unpaid ? 'Grade C or better pays gold and essence.' : ''
    this.show(`<h2>${DRILL_NAMES[v.drill].name}, ${LEVEL_NAMES[v.level]}</h2>${v.record ? '<p>A new best score.</p>' : ''}
      <div class="ebdr-end"><div class="ebdr-grade" role="img" aria-label="Grade ${v.grade}">${v.grade}</div><dl>
      ${stat('Score', v.score.toLocaleString('en'))}${stat('Perfect', v.perfect)}${stat('Good', v.good)}${stat('Missed', v.missed)}${stat('Longest streak', v.best)}
      ${stat('Your timing', !(v.perfect + v.good) ? 'None' : Math.abs(ms) < 8 ? 'On the beat' : `${Math.abs(ms)} ms ${ms < 0 ? 'early' : 'late'}`)}</dl></div>
      ${gain || why ? `<p class="ebdr-gain">${gain ? `${gain} added to your base. ` : ''}${why}</p>` : ''}
      <div class="ebdr-row"><button type="button" class="ebdr-btn main" data-do="again">Again</button><button type="button" class="ebdr-btn" data-do="menu">Other drills</button><button type="button" class="ebdr-btn" data-do="leave">Leave</button></div>`, '[data-do=again]')
  }

  /** For the controller: the panel's next or last button. */
  focus(step: 1 | -1): void {
    const all = [...this.panel.querySelectorAll<HTMLElement>('button')]
    const at = all.indexOf(document.activeElement as HTMLElement)
    all[at < 0 ? 0 : (at + step + all.length) % all.length]?.focus()
  }

  click(): void {
    const b = document.activeElement
    if (b instanceof HTMLElement && this.panel.contains(b)) b.click()
  }

  // ---- the drill ----

  begin(run: DrillRun, page: readonly BendMoveId[], device: Device): void {
    this.panel.hidden = true
    this.panel.innerHTML = ''
    this.run.hidden = false
    ;(document.activeElement as HTMLElement | null)?.blur()
    this.drill = run.setup.drill
    this.page = page
    for (const n of this.notes) n?.remove()
    this.notes.length = 0
    this.shown = ''
    this.count = 0
    this.word.textContent = ''
    this.word.className = 'ebdr-word'
    this.hit.className = 'ebdr-hit'
    this.buttons(device)
    this.fit()
  }

  /** The buttons and caps of whatever the hands are on. */
  buttons(device: Device): void {
    this.device = device
    this.shown = ''
    this.hands?.remove()
    const touch = device === 'touch'
    const h = (this.hands = document.createElement('div'))
    const key = (press: string, cls: string, inner: string, name: string): string =>
      `<button type="button" tabindex="-1" class="ebdr-key ${cls}" data-press="${press}" aria-label="${name}">${inner}</button>`
    const move = (id: BendMoveId, i: number): string => {
      const cap = touch ? '' : `<kbd>${device === 'keys' ? keyCap(PAGE_KEYS[0][i]) : `${PAD_NAMES[device].lb} ${padCaps(id, this.page, device).face}`}</kbd>`
      return key(String(i), `ebe-${BEND_MOVES[id].family}`, `${cap}${icon(id)}<span>${shortName(id)}</span>`, BEND_MOVES[id].name)
    }
    if (touch) {
      h.className = 'ebdr-pad'
      h.innerHTML = this.drill === 'combo' ? key('punch', 'round', '<span>Punch</span>', 'Punch') : this.drill === 'flips' ? key('jump', 'round', '<span>Jump</span>', 'Jump') : this.page.map(move).join('')
      const spots: PhoneSpot[] = this.drill === 'combo' ? ['punch'] : this.drill === 'flips' ? ['punch'] : ['m0', 'm1', 'm2', 'm3', 'm4']
      h.querySelectorAll<HTMLElement>('button').forEach((b, i) => {
        const r = PHONE_PAD[spots[i]]
        b.style.cssText = `right:${r.x - r.w / 2}px;bottom:${r.y - r.h / 2}px;width:${r.w}px;height:${r.h}px${this.drill === 'abilities' ? '' : ';--c:var(--el)'}`
      })
    } else if (this.drill === 'abilities') {
      h.className = 'ebdr-keys'
      h.innerHTML = this.page.map(move).join('')
    } else {
      h.className = 'ebdr-hint'
      const n = device === 'keys' ? null : PAD_NAMES[device]
      h.textContent = this.drill === 'combo'
        ? `${n ? n.x : 'J or a click'} on each beat. Squares are kicks, the ringed one is the finisher.`
        : `${n ? n.a : 'Space'} three times: jump, boost, flip. ${n ? 'The stick' : 'W A S D'} picks which way.`
    }
    if (touch && this.drill === 'flips') {
      const p = document.createElement('p')
      p.className = 'ebdr-hint'
      p.style.cssText = `position:absolute;left:auto;right:120px;bottom:22px;transform:none;width:170px;max-width:none`
      p.textContent = 'Left thumb picks the way of the flip'
      h.append(p)
    }
    this.run.append(h)
  }

  private note(ask: Ask): HTMLElement {
    const n = document.createElement('div')
    n.className = 'ebdr-note'
    if (ask.kind === 'punch') {
      const h = COMBOS[this.el]
      n.textContent = String(ask.step + 1)
      n.classList.toggle('kick', h[ask.step].limb === 'foot')
      n.classList.toggle('last', ask.step === h.length - 1)
    } else if (ask.kind === 'move') {
      const id = this.page[ask.slot]
      n.classList.add(`ebe-${BEND_MOVES[id].family}`)
      n.innerHTML = icon(id)
    } else {
      n.textContent = ask.kind === 'flip' ? FLIP_ARROWS[ask.dir] : ask.stage === 'jump' ? '1' : '2'
      n.classList.toggle('last', ask.kind === 'flip')
    }
    this.track.append(n)
    return n
  }

  /** Once a frame while the drill runs. `stick`: the thumb's, or null. */
  frame(r: DrillRun, m: ComboMeter, stick: readonly [number, number] | null): void {
    const px = (this.width * (1 - TRACK.at)) / TRACK.ahead
    for (let i = 0; i < r.beats.length; i++) {
      const left = r.beats[i].at - r.t
      const on = !r.verdicts[i] && left < TRACK.ahead + 0.2 && left > -TRACK.passed
      if (!on) {
        this.notes[i]?.remove()
        this.notes[i] = null
        continue
      }
      const n = (this.notes[i] ??= this.note(r.beats[i].ask))
      n.style.transform = `translateX(${(this.width * TRACK.at + left * px).toFixed(1)}px)`
    }
    const next = r.beats[r.next]
    const line = next ? askLine(next.ask, this.el, this.page, this.device) : 'Done'
    if (line !== this.shown) {
      this.shown = line
      this.ask.textContent = line
      const slot = next?.ask.kind === 'move' ? next.ask.slot : -1
      if (this.drill === 'abilities') this.hands?.querySelectorAll('button').forEach((b, i) => b.classList.toggle('now', i === slot))
    }
    const score = m.score.toLocaleString('en')
    if (this.score.textContent !== score) this.score.textContent = score
    const streak = m.streak ? `x${timesFor(m.streak)} · ${m.streak} in a row` : 'x1'
    if (this.streak.textContent !== streak) this.streak.textContent = streak
    this.bar.style.setProperty('--fill', String(meterFill(m.streak)))
    const left = Math.ceil(r.beats[0].at - r.t - 0.001)
    if (left !== this.count && left > 0) this.say(String(left), '', '')
    this.count = left
    this.stick.hidden = !stick
    if (stick) (this.stick.firstElementChild as HTMLElement).style.transform = `translate(${stick[0] * 30}px,${stick[1] * 30}px)`
  }

  private say(word: string, small: string, cls: string): void {
    const w = this.word
    w.textContent = word
    if (small) {
      const s = document.createElement('small')
      s.textContent = small
      w.append(s)
    }
    w.className = `ebdr-word ${cls}`
    void w.offsetWidth // (starts the pop over)
    w.classList.add('pop')
  }

  judged(j: Judgement): void {
    if (j.verdict === 'lost') return
    const hit = isHit(j.verdict)
    const ms = Math.round(j.off * 1000)
    const off = Math.abs(ms) < 1 || j.verdict === 'wrong' ? '' : `${Math.abs(ms)} ms ${ms < 0 ? 'early' : 'late'}`
    const word = { perfect: 'Perfect', good: 'Good', early: 'Too early', late: 'Missed', wrong: this.drill === 'flips' ? 'Wrong way' : 'Wrong move', lost: '' }[j.verdict]
    this.say(word, off, hit ? j.verdict : 'miss')
    this.hit.className = `ebdr-hit ${hit ? 'good' : 'bad'}`
  }
}
