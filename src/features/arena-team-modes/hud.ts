// The health of both sides, put into the duel's own bar at the top: the player's bar, Balance and Surge stay as they are,
// allies come under it as thin bars, the rivals take the other side, and the clock is the team fight's.
import type { Member, Teams } from './roster.ts'
import { clock, endText, shareOf, standing, type TeamSize } from './rules.ts'

const css = (c: number): string => `#${c.toString(16).padStart(6, '0')}`

function make(cls: string, parent?: HTMLElement): HTMLElement {
  const e = document.createElement('div')
  e.className = cls
  parent?.append(e)
  return e
}

class Bar {
  private readonly root: HTMLElement
  private readonly fill: HTMLElement
  private was = -1

  constructor(private readonly who: Member, parent: HTMLElement) {
    this.root = make('ebtm-bar', parent)
    make('ebtm-name', this.root).textContent = who.name
    this.root.setAttribute('role', 'img')
    this.fill = make('ebtm-fill', make('ebtm-hp', this.root))
  }

  update(): void {
    const s = Math.ceil(shareOf(this.who.body) * 100)
    if (s === this.was) return
    this.was = s
    this.fill.style.transform = `scaleX(${s / 100})`
    this.root.classList.toggle('down', s === 0)
    this.root.setAttribute('aria-label', `${this.who.name}: ${s ? `${s}%` : 'down'}`)
  }
}

export class TeamHud {
  private readonly bars: Bar[]
  private readonly added: HTMLElement[]
  private readonly time: HTMLElement
  private readonly count: HTMLElement
  private readonly call: HTMLElement
  private placed = false
  private told = ''

  constructor(private readonly teams: Teams, mine: number, theirs: number) {
    const allies = make('ebtm-side mine')
    const foes = make('ebtm-side theirs')
    const mid = make('ebtm-mid')
    allies.style.setProperty('--t', css(mine))
    foes.style.setProperty('--t', css(theirs))
    this.time = make('ebtm-time', mid)
    this.count = make('ebtm-count', mid)
    this.call = make('ebtm-call')
    this.call.setAttribute('role', 'status')
    this.call.hidden = true
    this.bars = [...teams.mine.slice(1).map((m) => new Bar(m, allies)), ...teams.theirs.map((m) => new Bar(m, foes))]
    this.added = [allies, mid, foes, this.call]
    document.body.classList.add('ebtm-on')
    this.place()
  }

  /** Into the duel's bar, once there is one (it is made with the page's first duel). */
  private place(): void {
    const hud = document.getElementById('ebd-hud')
    const [me, foe] = [hud?.querySelector('.ebd-side.me'), hud?.querySelector('.ebd-side.foe')]
    const mid = hud?.querySelector('.ebd-mid')
    if (!hud || !me || !foe || !mid) return
    me.append(this.added[0])
    mid.prepend(this.added[1])
    foe.append(this.added[2])
    hud.parentElement?.append(this.call)
    this.placed = true
  }

  update(left: number): void {
    if (!this.placed) this.place()
    for (const b of this.bars) b.update()
    const t = clock(left)
    if (this.time.textContent !== t) this.time.textContent = t
    const n = `${standing(this.teams.mine.map(bodyOf))} v ${standing(this.teams.theirs.map(bodyOf))}`
    if (n !== this.told) this.count.textContent = this.told = n
  }

  say(text: string): void {
    this.call.textContent = text
    this.call.hidden = !text
    this.call.classList.toggle('long', text.length > 12)
  }

  dispose(): void {
    for (const e of this.added) e.remove()
    document.body.classList.remove('ebtm-on')
  }
}

const bodyOf = (m: Member): Member['body'] => m.body

/** The end screen speaks of one foe and rounds: here it is told what was fought. */
export function dressEnd(size: TeamSize, won: boolean, mine: number, theirs: number, timeUp: boolean): void {
  const t = endText(size, won, won ? mine : theirs, timeUp)
  for (const [id, text] of [['endkicker', t.kicker], ['endtitle', t.title], ['endbody', t.body]] as const) {
    const e = document.getElementById(id)
    if (e) e.textContent = text
  }
  const row = [...document.querySelectorAll('#endstats .stat')].find((s) => s.querySelector('dt')?.textContent === 'Rounds')
  if (row) {
    row.querySelector('dt')!.textContent = 'Left standing'
    row.querySelector('dd')!.textContent = `${mine} – ${theirs}`
  }
}
