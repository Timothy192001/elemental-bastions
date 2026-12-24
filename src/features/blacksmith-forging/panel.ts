// The forging screen: pick a piece and a bar, work it, see what came of it. It knows the base only through `PanelHost`.
import { makeRng, type FactionId } from '../../bases/core/index.ts'
import {
  BLOWS, ForgeRun, GAIN, MOST_LEVELS, PIECE_KINDS, STAT_NAMES, TAPS, gradeOf, levelNow, pieceOf, quality, statsOf,
  type Grade, type LiveStat, type Mark, type Phase, type PieceKind, type Temper, type Tempers,
} from './rules.ts'
import { ForgeScene } from './scene.ts'
import type { ForgeSound } from './sound.ts'
import type { Kept } from './store.ts'

export interface ForgeView {
  faction: FactionId
  accent: string
  /** the save slot, and the name of its base */
  slot: string
  base: string
  tempers: Tempers
  /** each piece's tier at the Blacksmith (0: not made), and whether the hero carries it */
  pieces: Readonly<Record<PieceKind, { tier: number; carried: boolean }>>
}

export interface PanelHost {
  view(): ForgeView | null
  keep(slot: string, piece: string, stat: LiveStat, grade: Grade, tier: number): Kept
  reduceMotion(): boolean
  /** It has closed itself. */
  closed(): void
}

const KIND_NAMES: Readonly<Record<PieceKind, string>> = { weapon: 'Weapon', gauntlets: 'Gauntlets' }
const TIER_WORDS = ['', 'Rough', 'Tempered', 'Honed', 'Masterwork', 'Ancestral']
const ASK: Readonly<Record<Phase, string>> = {
  heat: 'Take it out when the needle is in the gold',
  strike: 'Strike when the needle is in the gold',
  quench: 'Lift it out when the needle is in the gold',
  done: '',
}
const DO: Readonly<Record<Phase, string>> = { heat: 'Take out', strike: 'Strike', quench: 'Lift out', done: 'Done' }
const TOLD: Readonly<Record<Mark, string>> = { perfect: 'Perfect', good: 'Good', rough: 'Rough', miss: 'Missed' }
const LOST: Readonly<Record<Phase, string>> = { heat: 'Burnt', strike: 'Too late', quench: 'Too cold', done: '' }
const GRADES: Readonly<Record<Grade, string>> = { flawless: 'Flawless', sound: 'Sound work', flawed: 'Flawed' }

function make<K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', text = ''): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag)
  if (cls) e.className = cls
  if (text) e.textContent = text
  return e
}

function button(cls: string, text: string, press: () => void): HTMLButtonElement {
  const b = make('button', cls, text)
  b.type = 'button'
  b.addEventListener('click', press)
  return b
}

const HELD_BACK = ['pointerdown', 'pointermove', 'pointerup', 'mousedown', 'mousemove', 'mouseup', 'touchstart', 'touchmove', 'touchend', 'wheel', 'contextmenu', 'click']

/** The longest step of a run (s): a tab that comes back goes on where it was. */
const LONGEST = 0.1

interface Work { run: ForgeRun; scene: ForgeScene; view: ForgeView; kind: PieceKind; stat: LiveStat; last: number; asked: Phase; resting: boolean }

export class ForgePanel {
  private readonly root = make('div', 'ebfo-root')
  private readonly title = make('h2', '', 'Tempering')
  private readonly sub = make('small')
  private readonly leave: HTMLButtonElement
  private readonly pickPage = make('div', 'ebfo-pick')
  private readonly workPage = make('div', 'ebfo-work')
  private readonly endPage = make('div', 'ebfo-end')
  private readonly viewBox = make('div', 'ebfo-view')
  private readonly say = make('p', 'ebfo-say')
  private readonly marks = make('div', 'ebfo-marks')
  private readonly act: HTMLButtonElement
  private readonly host: PanelHost
  private readonly sound: ForgeSound
  private kind: PieceKind = 'weapon'
  private stat: LiveStat | null = null
  private work: Work | null = null
  private back: HTMLElement | null = null

  constructor(host: PanelHost, sound: ForgeSound) {
    this.host = host
    this.sound = sound
    const { root } = this
    root.hidden = true
    root.setAttribute('role', 'dialog')
    root.setAttribute('aria-modal', 'true')
    root.setAttribute('aria-label', 'Tempering')
    const head = make('header', 'ebfo-head')
    const words = make('div')
    words.append(this.title, this.sub)
    this.leave = button('', 'Back', () => this.stepBack())
    head.append(words, this.leave)
    // (`detail` is 0 for a key's or a controller's click; a finger's tap has been taken when it came down)
    this.act = button('ebfo-go', '', () => undefined)
    this.act.addEventListener('click', (e) => {
      if (e.detail === 0) this.tap()
    })
    this.say.setAttribute('role', 'status')
    this.marks.setAttribute('aria-hidden', 'true')
    const bar = make('div', 'ebfo-bar')
    bar.append(this.say, this.act, this.marks)
    this.workPage.append(this.viewBox, bar)
    this.workPage.addEventListener('pointerdown', (e) => {
      if (e.button === 0 && e.isPrimary) this.tap()
    })
    root.append(head, this.pickPage, this.workPage, this.endPage)
    for (const type of HELD_BACK) root.addEventListener(type, (e) => e.stopPropagation(), { passive: true })
    document.body.append(root)
  }

  get isOpen(): boolean {
    return !this.root.hidden
  }

  /** The run that is on, for checks. */
  get run(): ForgeRun | null {
    return this.work?.run ?? null
  }

  open(): void {
    if (this.isOpen) return
    this.back = document.activeElement instanceof HTMLElement ? document.activeElement : null
    this.root.hidden = false
    if (!this.pick()) this.close()
  }

  close(): void {
    if (!this.isOpen) return
    this.drop()
    this.sound.stop()
    this.root.hidden = true
    if (this.back?.isConnected) this.back.focus({ preventScroll: true })
    this.back = null
    this.host.closed()
  }

  dispose(): void {
    this.close()
    this.root.remove()
  }

  private show(page: HTMLElement): void {
    for (const p of [this.pickPage, this.workPage, this.endPage]) p.hidden = p !== page
  }

  private drop(): void {
    this.work?.scene.canvas.remove()
    this.work = null
  }

  /** From the work back to the choice, from the choice to the Blacksmith. A run that is left changes nothing. */
  private stepBack(): void {
    if (this.pickPage.hidden) this.pick()
    else this.close()
  }

  // ---- the choice -----------------------------------------------------------------------------------------------------

  private pick(): boolean {
    this.drop()
    const v = this.host.view()
    if (!v) return false
    this.root.style.setProperty('--c', v.accent)
    if (!v.pieces[this.kind].tier) this.kind = PIECE_KINDS.find((k) => v.pieces[k].tier) ?? this.kind
    this.title.textContent = 'Tempering'
    this.sub.textContent = `Kept with ${v.base}`
    this.leave.textContent = 'Back'
    this.show(this.pickPage)
    this.choices(v)
    this.pickPage.querySelector<HTMLElement>('.ebfo-go:not(:disabled),.ebfo-card')?.focus({ preventScroll: true })
    return true
  }

  private choices(v: ForgeView): void {
    const cards = make('div', 'ebfo-cards')
    for (const kind of PIECE_KINDS) {
      const { tier } = v.pieces[kind]
      const piece = pieceOf(v.faction, kind)
      const t = v.tempers[piece.id]
      const c = button('ebfo-card', '', () => {
        this.kind = kind
        this.stat = null
        this.choices(v)
        this.pickPage.querySelector<HTMLElement>(`[data-kind="${kind}"]`)?.focus({ preventScroll: true })
      })
      c.dataset.kind = kind
      c.setAttribute('aria-pressed', String(kind === this.kind))
      c.append(make('small', '', `${KIND_NAMES[kind]}, ${tier ? TIER_WORDS[tier] : 'not made yet'}`), make('b', '', piece.name), this.pips(t, tier), make('em', '', effect(t, tier)))
      cards.append(c)
    }
    const { tier, carried } = v.pieces[this.kind]
    const piece = pieceOf(v.faction, this.kind)
    const t = v.tempers[piece.id]
    const can = statsOf(piece)
    const stat = this.stat && can.includes(this.stat) ? this.stat : (t?.stat ?? can[0])
    const stats = make('div', 'ebfo-stats')
    stats.setAttribute('role', 'group')
    stats.setAttribute('aria-label', 'Temper it for')
    stats.append(make('span', '', 'Temper it for'))
    for (const s of can) {
      const b = button('', STAT_NAMES[s], () => {
        this.stat = s
        this.choices(v)
        this.pickPage.querySelector<HTMLElement>(`[data-stat="${s}"]`)?.focus({ preventScroll: true })
      })
      b.dataset.stat = s
      b.setAttribute('aria-pressed', String(s === stat))
      stats.append(b)
    }
    const go = button('ebfo-go', 'Light the forge', () => this.begin(v, stat))
    go.disabled = !tier
    this.pickPage.replaceChildren(cards, stats, make('p', 'ebfo-note', note(t, stat, tier, carried)), go)
  }

  private pips(t: Temper | undefined, tier: number): HTMLElement {
    const p = make('span', 'ebfo-pips')
    const n = levelNow(t, tier)
    for (let i = 0; i < MOST_LEVELS; i++) p.append(make('i', i < n ? 'on' : i < tier ? 'can' : ''))
    return p
  }

  // ---- the work -------------------------------------------------------------------------------------------------------

  private begin(view: ForgeView, stat: LiveStat): void {
    this.drop()
    this.sound.start()
    const { kind } = this
    const piece = pieceOf(view.faction, kind)
    const level = levelNow(view.tempers[piece.id], view.pieces[kind].tier)
    this.stat = stat
    const run = new ForgeRun(level, makeRng((Date.now() ^ (level << 20)) >>> 0))
    const scene = new ForgeScene(kind, view.faction, view.accent, this.host.reduceMotion())
    this.work = { run, scene, view, kind, stat, last: performance.now(), asked: 'done', resting: false }
    this.title.textContent = piece.name
    this.sub.textContent = `For ${STAT_NAMES[stat]}`
    this.leave.textContent = 'Stop'
    this.marks.replaceChildren(...Array.from({ length: TAPS }, () => make('i')))
    this.viewBox.append(scene.canvas)
    this.show(this.workPage)
    this.act.focus({ preventScroll: true })
    this.ask()
    scene.resize(this.viewBox.clientWidth, this.viewBox.clientHeight)
    scene.draw(run, 0)
  }

  /** The words for the part that is on, when it has changed. */
  private ask(): void {
    const w = this.work
    if (!w || (w.asked === w.run.phase && !w.resting)) return
    w.resting = false
    if (w.run.over) return
    w.asked = w.run.phase
    this.act.textContent = DO[w.run.phase]
    this.say.textContent = w.run.phase === 'strike' ? `${ASK.strike} (${w.run.marks.length} of ${BLOWS})` : ASK[w.run.phase]
  }

  /** Brings the run up to this moment, so that a tap counts from when it came and not from the last picture. */
  private catchUp(w: Work): number {
    const now = performance.now()
    const dt = Math.min(LONGEST, Math.max(0, (now - w.last) / 1000))
    w.last = now
    const part = w.run.phase
    const lost = w.run.step(dt)
    if (lost) this.marked(w, part, lost, LOST[part])
    return dt
  }

  private tap(): void {
    const w = this.work
    if (!w) return
    this.catchUp(w)
    const part = w.run.phase
    const m = w.run.tap()
    if (m) this.marked(w, part, m, m === 'perfect' || part === 'strike' ? TOLD[m] : `${TOLD[m]}, ${w.run.value < w.run.band.at === (part !== 'quench') ? 'a little early' : 'a little late'}`)
  }

  private marked(w: Work, part: Phase, m: Mark, text: string): void {
    w.resting = true
    this.marks.children[w.run.marks.length - 1]?.classList.add(m)
    this.say.textContent = text
    w.scene.struck(part, m, w.run.value)
    if (part === 'heat') this.sound.draw(m)
    else if (part === 'strike') this.sound.blow(m)
    else this.sound.quench(m)
  }

  /** Every frame while it is open. */
  frame(): void {
    const w = this.work
    if (!w) return
    const dt = this.catchUp(w)
    if (w.run.rest <= 0) this.ask()
    if (w.run.over) return this.end(w)
    w.scene.resize(this.viewBox.clientWidth, this.viewBox.clientHeight)
    w.scene.draw(w.run, dt)
  }

  // ---- what came of it ------------------------------------------------------------------------------------------------

  private end(w: Work): void {
    const { view, kind, stat } = w
    const piece = pieceOf(view.faction, kind)
    const { tier } = view.pieces[kind]
    const grade = gradeOf(quality(w.run.marks))
    const was = view.tempers[piece.id]
    const { temper, error } = this.host.keep(view.slot, piece.id, stat, grade, tier)
    this.drop()
    this.sound.done(grade !== 'flawed' && !error)
    const line = make('p', error ? 'bad' : '', error ? `Your work was not kept: ${error}.` : outcome(piece.name, was, temper, tier, grade))
    line.setAttribute('role', 'status')
    const row = make('div')
    const fresh = this.host.view()
    const again = button('ebfo-go', 'Again', () => (fresh ? this.begin(fresh, stat) : this.close()))
    row.append(again, button('', 'Done', () => this.stepBack()))
    this.endPage.replaceChildren(make('h3', '', GRADES[grade]), line, row)
    this.leave.textContent = 'Back'
    this.show(this.endPage)
    again.focus({ preventScroll: true })
  }

  // ---- keys -----------------------------------------------------------------------------------------------------------

  /** While it is open the keys are the forge's, and nobody else hears them. */
  key(e: KeyboardEvent): void {
    if (!this.isOpen || e.ctrlKey || e.metaKey || e.altKey) return
    e.stopImmediatePropagation()
    const press = e.key === ' ' || e.key === 'Enter'
    if (e.type === 'keyup') {
      if (press && this.work) e.preventDefault()
      return
    }
    if (e.key === 'Escape') {
      e.preventDefault()
      this.stepBack()
    } else if (press && (e.repeat || (this.work && document.activeElement !== this.leave))) {
      // (a key held down is one tap)
      e.preventDefault()
      if (!e.repeat) this.tap()
    } else if (e.key === 'Tab') {
      e.preventDefault()
      const all = [...this.root.querySelectorAll<HTMLButtonElement>('button:not(:disabled)')].filter((b) => b.offsetParent)
      const at = all.indexOf(document.activeElement as HTMLButtonElement)
      all[(at + (e.shiftKey ? -1 : 1) + all.length) % all.length]?.focus()
    }
  }
}

const effect = (t: Temper | undefined, tier: number): string => (levelNow(t, tier) ? `+${levelNow(t, tier)}% ${STAT_NAMES[t!.stat]}` : 'No temper yet')

/** What the player should know before lighting the forge. */
export function note(t: Temper | undefined, stat: LiveStat, tier: number, carried: boolean): string {
  if (!tier) return 'Forge this piece at the Blacksmith first.'
  const n = levelNow(t, tier)
  const full = n >= Math.min(tier, MOST_LEVELS)
  const lines: string[] = []
  if (t && n && t.stat !== stat) lines.push(`Sound work moves the temper from ${STAT_NAMES[t.stat]} to ${STAT_NAMES[stat]}.`)
  else if (full) lines.push(tier < MOST_LEVELS ? 'As good as this tier allows. Upgrade the piece to go on.' : 'As good as it gets. Work it again for practice.')
  else lines.push(`Sound work adds ${GAIN.sound}%, flawless work ${GAIN.flawless}%. Flawed work costs nothing.`)
  lines.push(carried ? 'It counts in fights you start from your base.' : 'Your hero does not carry this weapon now: choose it under Gear in Your Base.')
  return lines.join(' ')
}

/** A finished run in a sentence. */
export function outcome(name: string, was: Temper | undefined, now: Temper | undefined, tier: number, grade: Grade): string {
  if (grade === 'flawed') return `The ${name} is as it was. Try again: nothing is lost.`
  const n = levelNow(now, tier)
  if (!now || (was?.stat === now.stat && levelNow(was, tier) === n)) return `The ${name} is already as good as its tier allows.`
  return `${name}: ${levelNow(was, tier) ? `${effect(was, tier)} → ` : ''}+${n}% ${STAT_NAMES[now.stat]}`
}
