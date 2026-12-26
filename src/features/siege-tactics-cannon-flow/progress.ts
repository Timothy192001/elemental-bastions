// How far it has come, on the cards that are there already (`ebtf-` CSS): a strip of waves and the army's strength on the
// raid's state card, and one line under the troops on the base siege's (the foes left, and inside how much of the plaza is taken). No button, no card of its own. Writes only what
// changed.
import type { CityDefense } from '../../bases/integration/city-defense/index.ts'
import type { SiegeMatch } from '../../bases/integration/stage3/index.ts'
import { FLOW, percent, waveDone } from './rules.ts'

const CSS = `
.ebtf-waves{display:flex;gap:3px;height:4px;margin:0 0 5px}
.ebtf-waves i{flex:1;border-radius:2px;overflow:hidden;background:rgba(255,255,255,.16)}
.ebtf-waves u{display:block;height:100%;background:#f3e6c8;transform:scaleX(0);transform-origin:0 50%}
.ebcw-state:has(.ebtf-waves)>span{margin-bottom:4px}
.ebcw-state:has(.ebtf-waves) .ebcw-next{margin-top:6px}
/* (upright, the orders' banner comes right under the card: between waves the squads' own numbers have to do) */
@media (max-width:675px) and (orientation:portrait){.ebcw-state:has(.ebcw-next:not([hidden])) .ebtf-army{display:none}.ebcw-state:has(.ebtf-waves) .ebcw-next{margin-top:5px}}
.ebsg-status .ebtf-line{font-variant-numeric:tabular-nums}
.ebtf-line [data-low]{color:#ffb03a}
`

/** For whoever cannot see the bars; the numbers are asked for, not called out. */
const label = (el: HTMLElement, text: string): void => {
  if (el.getAttribute('aria-label') !== text) el.setAttribute('aria-label', text)
}
const put = (el: HTMLElement, text: string): void => {
  if (el.textContent !== text) el.textContent = text
}
const low = (el: HTMLElement, on: boolean): void => {
  if (el.hasAttribute('data-low') !== on) el.toggleAttribute('data-low', on)
}

abstract class Progress {
  private readonly style = document.createElement('style')
  private wait = 0

  constructor() {
    this.style.textContent = CSS
    document.head.append(this.style)
  }

  /** Once a frame, real seconds. */
  update(dt: number): void {
    if ((this.wait -= dt) > 0) return
    this.wait = FLOW.every
    this.show()
  }

  protected abstract show(): void

  dispose(): void {
    this.style.remove()
  }
}

export class RaidProgress extends Progress {
  private readonly raid: Pick<CityDefense, 'raid' | 'walls'>
  private readonly strip = document.createElement('div')
  private readonly pips: HTMLElement[]
  /** what each bar shows (hundredths), and how many waves the strip says are beaten */
  private readonly was: number[] = []
  private beaten = -1
  private readonly army = document.createElement('div')
  private readonly bar: HTMLElement
  private wave = 0
  private most = 0
  private men = -1

  /** `card`: the raid's `.ebcw-state`. */
  constructor(raid: Pick<CityDefense, 'raid' | 'walls'>, card: HTMLElement, waves: number) {
    super()
    this.raid = raid
    this.strip.className = 'ebtf-waves'
    this.strip.setAttribute('role', 'img')
    this.strip.innerHTML = '<i><u></u></i>'.repeat(waves)
    this.pips = [...this.strip.querySelectorAll('u')]
    // (in the look of the bars it stands under)
    this.army.className = 'ebcw-bar ebtf-army'
    this.army.innerHTML = 'Army<i><u></u></i>'
    this.bar = this.army.querySelector('u')!
    card.querySelector(':scope>span')!.after(this.strip)
    card.querySelectorAll('.ebcw-bar')[1].after(this.army)
    this.show()
  }

  protected show(): void {
    const { raid, walls } = this.raid
    const left = raid.remaining
    if (raid.wave !== this.wave) this.most = 0
    this.wave = raid.wave
    this.most = Math.max(this.most, left)
    // (before the first there is none to be beaten)
    const wave = raid.phase === 'muster' ? 0 : raid.wave
    const fighting = raid.phase === 'wave' || raid.phase === 'lost'
    let beaten = 0
    for (let i = 0; i < this.pips.length; i++) {
      const v = waveDone(i + 1, wave, fighting, left, this.most)
      if (v >= 1) beaten++
      const k = Math.round(v * 100)
      if (this.was[i] !== k) this.pips[i].style.transform = `scaleX(${(this.was[i] = k) / 100})`
    }
    if (beaten !== this.beaten) label(this.strip, `${(this.beaten = beaten)} of ${this.pips.length} waves beaten`)
    const all = walls.garrison.soldiers
    let men = 0
    for (const s of all) if (s.hp > 0) men++
    if (men === this.men) return
    this.men = men
    const share = all.length ? men / all.length : 0
    this.bar.style.transform = `scaleX(${share.toFixed(3)})`
    low(this.army, share < FLOW.low)
    label(this.army, `Army: ${men} of ${all.length} standing`)
  }

  dispose(): void {
    super.dispose()
    this.strip.remove()
    this.army.remove()
  }
}

export class SiegeProgress extends Progress {
  private readonly match: SiegeMatch
  private readonly line = document.createElement('div')
  private readonly goal = document.createElement('span')
  private readonly foes = document.createElement('span')

  /** `card`: the siege's `.ebsg-status`. */
  constructor(match: SiegeMatch, card: HTMLElement) {
    super()
    this.match = match
    this.line.className = 'ebtf-line'
    this.line.append(this.foes, this.goal)
    card.querySelector('.ebsg-bar')!.after(this.line)
    this.show()
  }

  protected show(): void {
    const { match: m } = this
    const { left, total } = m.own(m.o.player === 'defender' ? 'attacker' : 'defender')
    put(this.foes, `Foes ${Math.max(0, left)} / ${total}`)
    // (outside, each road's own button says how its wall stands)
    let plaza: { taken: boolean; progress: number } | undefined
    if (m.stage === 'inner' && m.inner) for (const z of m.inner.zones) if (z.id === 'plaza') plaza = z
    put(this.goal, plaza ? (plaza.taken ? 'Plaza taken' : `Plaza ${percent(plaza.progress)}`) : '')
    low(this.goal, m.o.player === 'defender' && !!plaza && (plaza.taken || plaza.progress > 1 - FLOW.low))
  }

  dispose(): void {
    super.dispose()
    this.line.remove()
  }
}
