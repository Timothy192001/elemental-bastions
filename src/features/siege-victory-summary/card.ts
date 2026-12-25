// The scorecard on the page (`ebvs-`). It is the raid's own end card with more on it: the same box, the same two buttons
// (so whatever else goes by them still finds them), and the score between the words and the buttons.
import { FACTION_NAMES } from '../../bases/core/index.ts'
import { SOURCES, bestSquad, clock, percent, type Payout, type RaidScore } from './rules.ts'
import { addStyles } from './styles.ts'

/** A press this soon (ms) was still meant for the fight. */
export const EARLY = 450

const ICONS = {
  cannon: '<path d="M3 13l13-6 3 5-13 5z"/><circle cx="9" cy="18" r="3"/><path d="M20 6l2-1M21 10h2"/>',
  squad: '<path d="M5 21V3l12 4-12 5M17 21l4-4M17 17l4 4"/>',
  wall: '<path d="M3 21V9h3v3h3V9h3v3h3V9h3v3h3V9M3 21h18V9"/><path d="M9 21v-4a3 3 0 0 1 6 0v4"/>',
}
const icon = (k: keyof typeof ICONS): string => `<svg viewBox="0 0 24 24" aria-hidden="true">${ICONS[k]}</svg>`

const meter = (name: string, v: number): string => `<span class="ebvs-meter"><i>${name}</i><u${v < 0.35 ? ' data-low' : ''}><s style="transform:scaleX(${v.toFixed(3)})"></s></u><b>${percent(v)}</b></span>`

function waves(s: RaidScore): string {
  const all = Array.from({ length: s.waves }, (_, i) => s.list.find((w) => w.wave === i + 1) ?? null)
  const row = (name: string, cell: (w: NonNullable<(typeof all)[number]>) => string): string => `<tr><th scope="row">${name}</th>${all.map((w) => `<td${w ? (w.beaten ? '' : ' class="ebvs-broke"') : ' class="ebvs-none"'}>${w ? cell(w) : '–'}</td>`).join('')}</tr>`
  const head = all.map((w, i) => `<th scope="col"${w ? (w.beaten ? ' class="ebvs-won"' : ' class="ebvs-broke"') : ''}><span aria-hidden="true">${w ? (w.beaten ? '✓' : '✕') : ''}</span>${i + 1}<em>${w ? (w.beaten ? ' beaten' : ' lost') : ' did not come'}</em></th>`).join('')
  return `<table class="ebvs-waves"><thead><tr><th scope="col">Wave</th>${head}</tr></thead><tbody>${row('Felled', (w) => (w.beaten ? `${w.felled}` : `${w.felled}<small>/${w.of}</small>`))}${row('Time', (w) => clock(w.seconds))}${row('Gate left', (w) => percent(w.gate))}</tbody></table>`
}

function tiles(s: RaidScore): string {
  const best = bestSquad(s.squads)
  const mvp = best
    ? `<strong>${best.name}</strong><small>${best.felled} felled${best.byCannon ? `, ${best.byCannon === best.felled ? 'all' : best.byCannon} by cannon` : ''}<br>${best.alive} of ${best.of} standing</small>`
    : '<strong>None</strong><small>No squad drew blood</small>'
  return `<article><h4>${icon('cannon')}Cannon kills</h4><strong>${s.by.cannons}</strong><small>of ${s.felled} raiders${s.ownCannon ? `<br>${s.ownCannon} by your own hand` : ''}</small></article>
    <article class="ebvs-mvp"><h4>${icon('squad')}MVP squad</h4>${mvp}</article>
    <article class="ebvs-wall"><h4>${icon('wall')}Wall integrity</h4>${meter('Gate', s.gate)}${meter('Walls', s.walls)}${s.held ? `<small>Gate at its worst ${percent(s.gateLow)}</small>` : ''}</article>`
}

/** Who felled them, as one bar and its key. */
function sources(s: RaidScore): string {
  const all = SOURCES.reduce((n, o) => n + s.by[o.id], 0)
  if (!all) return ''
  const some = SOURCES.filter((o) => s.by[o.id] > 0)
  return `<section class="ebvs-by" aria-label="Who felled them"><u aria-hidden="true">${some.map((o) => `<s class="ebvs-${o.id}" style="flex-grow:${s.by[o.id]}"></s>`).join('')}</u><p>${some.map((o) => `<span class="ebvs-${o.id}">${o.name} <b>${s.by[o.id]}</b></span>`).join('')}</p></section>`
}

const sign = (n: number): string => (n > 0 ? `+${n}` : n < 0 ? `−${-n}` : '0')

function pay({ lines, total, purse }: Payout & { purse: number }): string {
  return `<section class="ebvs-pay" aria-label="Coins paid"><h4>Coins</h4><dl>${lines.map((l) => `<dt>${l.what}</dt><dd${l.coins ? '' : ' class="ebvs-nil"'}>${sign(l.coins)}</dd>`).join('')}<dt class="ebvs-total">Paid</dt><dd class="ebvs-total">${sign(total)}</dd></dl><p>You now have ${purse} Coins</p></section>`
}

/** The score as HTML. All of it is numbers and words of our own. */
export const body = (s: RaidScore, p: Payout & { purse: number }): string => `<section class="ebvs-score">${waves(s)}<section class="ebvs-tiles">${tiles(s)}</section>${sources(s)}</section>${pay(p)}`

export class ScoreCard {
  private readonly city: Element
  private readonly end: HTMLElement
  private readonly shown = performance.now()
  private readonly early = (e: Event): void => {
    if (performance.now() - this.shown > EARLY) return
    e.preventDefault()
    e.stopImmediatePropagation()
  }

  /** `end`: the raid's end card, on the page. Throws if it is made in another way now: then it stays as it was. */
  constructor(end: HTMLElement, score: RaidScore, paid: Payout & { purse: number }, reduceMotion: boolean) {
    const box = end.querySelector<HTMLElement>(':scope>div')
    const title = box?.querySelector('h3')
    const line = box?.querySelector('p')
    const again = box?.querySelector<HTMLElement>('[data-end=again]')
    const leave = box?.querySelector<HTMLElement>('[data-end=leave]')
    const city = end.closest('.ebct-root')
    if (!box || !title || !line || !again || !leave || !city) throw new Error('the raid ends on another card now')
    addStyles()
    this.city = city
    this.end = end
    title.id = 'ebvs-title'
    line.textContent = score.held
      ? `All ${score.waves} waves turned back from the ${FACTION_NAMES[score.faction]} gate.`
      : `The ${FACTION_NAMES[score.faction]} gate was broken in wave ${score.wave} of ${score.waves}.`
    line.insertAdjacentHTML('afterend', body(score, paid))
    const row = document.createElement('footer')
    row.append(again, leave)
    box.querySelector('.ebvs-pay')!.after(row)
    again.textContent = 'Replay'
    leave.textContent = 'Return to City'
    const first = score.held ? leave : again
    first.classList.add('ebvs-first')
    end.setAttribute('aria-modal', 'true')
    end.removeAttribute('aria-label')
    end.setAttribute('aria-labelledby', 'ebvs-title')
    end.classList.add('ebvs-end', score.held ? 'ebvs-held' : 'ebvs-lost')
    if (reduceMotion) end.classList.add('ebvs-still')
    end.addEventListener('click', this.early, true)
    // the rest of the raid's page has nothing more to say, and the score needs the room
    city.classList.add('ebvs-on')
    first.focus({ preventScroll: true })
  }

  /** (the card itself goes with the raid's page) */
  dispose(): void {
    this.end.removeEventListener('click', this.early, true)
    this.city.classList.remove('ebvs-on')
  }
}
