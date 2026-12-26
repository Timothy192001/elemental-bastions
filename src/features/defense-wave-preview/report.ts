// The report on the page (`ebwp-`): a table of who comes in which wave, a plan of the ways they take, the order to give
// first. It lies over the raid's whole page, which is hidden meanwhile, and goes by itself unless somebody is reading.
import { FACTION_COLORS, FACTION_NAMES } from '../../bases/core/index.ts'
import { RAIDERS, type CityDefense } from '../../bases/integration/city-defense/index.ts'
import { advise, coming, forecast, type FoeKind, type Siblings, type Wave } from './forecast.ts'
import { siblings } from './siblings.ts'
import { addStyles } from './styles.ts'

/** Seconds until it goes by itself. */
export const SHOWN = 12

/** Paths on a 24 x 24 grid. */
const ICONS: Readonly<Record<FoeKind, string>> = {
  blade: '<path d="M19 3l-9 9 2 2 9-9V3zM8 11l5 5M9.5 14.500L4 20"/>',
  torch: '<path d="M10 13h4l-1 8h-2zM12 3c3 3 4 5 4 7a4 4 0 0 1-8 0c0-2 1-3 2-4 0 1 1 2 1 2 1-1 1-3 1-5z"/>',
  champion: '<path d="M4 18V7l4 4 4-7 4 7 4-4v11zM4 21h16"/>',
  ram: '<path d="M2 10h15l4 3-4 3H2zM6 10L9 4h4l3 6M6 16v4M14 16v4"/>',
  trebuchet: '<path d="M3 21h18M6 21l5-10 5 10M4 4l16 9M4 4l-1 5h3zM20 13v4"/>',
  ladder: '<path d="M8 2v20M16 2v20M8 6h8M8 11h8M8 16h8"/>',
  rope: '<path d="M12 9v13M12 9c-5 0-7-2-7-6M12 9c5 0 7-2 7-6M12 9V3M3 5l2-2 2 2M17 5l2-2 2 2"/>',
}
const icon = (k: FoeKind): string => `<svg viewBox="0 0 24 24" aria-hidden="true">${ICONS[k]}</svg>`

/** The field as seen from above, the city at the bottom: only the ways that are taken in this raid. */
export function plan(kinds: ReadonlySet<FoeKind>): string {
  const mark = (k: FoeKind, x: number, y: number): string => (kinds.has(k) ? `<g class="ebwp-${k}" transform="translate(${x - 9} ${y - 9}) scale(.75)">${ICONS[k]}</g>` : '')
  const climbs = kinds.has('ladder') || kinds.has('rope')
  const heavy = kinds.has('ram') || kinds.has('champion')
  return `<svg class="ebwp-plan" viewBox="0 0 200 190" role="img" aria-label="The ways they take: up the gate road to the gate${kinds.has('torch') ? ', a line before it from which fire is thrown' : ''}${kinds.has('trebuchet') ? ', trebuchets far off beside it' : ''}${climbs ? ', and up the wall on both sides' : ''}">
    <path class="ebwp-road" d="M66 0h68l-16 160H82z"/>
    <path class="ebwp-stone" d="M4 158h78v14H4zM118 158h78v14h-78z"/><path class="ebwp-stone" d="M76 152h10v24H76zM114 152h10v24h-10z"/>
    <g class="ebwp-blade"><path class="ebwp-way" d="M76 14L90 146M124 14L110 146"/><path class="ebwp-tip" d="M90.5 153l-5-9 8-1zM109.5 153l5-9-8-1z"/></g>
    ${heavy ? '<g class="ebwp-ram"><path class="ebwp-way ebwp-heavy" d="M100 14v130"/><path class="ebwp-tip" d="M100 154l-6-10h12z"/></g>' : ''}
    ${kinds.has('torch') ? '<g class="ebwp-torch"><path class="ebwp-line" d="M58 104h84"/><path class="ebwp-lob" d="M64 104C54 84 34 100 30 152M136 104c10-20 30-4 34 48"/></g>' : ''}
    ${climbs ? '<g class="ebwp-ladder"><path class="ebwp-way" d="M70 24C50 50 52 110 54 146M130 24c20 26 18 86 16 122"/><path class="ebwp-tip" d="M54 154l-5-9h10zM146 154l-5-9h10z"/></g>' : ''}
    ${mark('blade', 82, 60)}${mark('ram', 100, 34)}${mark('champion', 100, 78)}${mark('torch', 100, 104)}${mark('trebuchet', 158, 24)}${kinds.has('ladder') ? mark('ladder', 53, 74) + mark(kinds.has('rope') ? 'rope' : 'ladder', 147, 74) : mark('rope', 53, 74) + mark('rope', 147, 74)}
    <text x="100" y="186">War Gate</text><text x="34" y="186">Wall</text><text x="166" y="186">Wall</text></svg>`
}

function html(raid: CityDefense, waves: readonly Wave[], s: Siblings): string {
  const foes = coming(waves)
  const tip = advise(waves, s)
  const from = RAIDERS[raid.walls.faction]
  const cell = (n: number, i: number): string => `<td${i ? '' : ' class="ebwp-now"'}>${n || '<i aria-label="none">·</i>'}</td>`
  const rows = (engine: boolean): string => foes.filter((f) => f.engine === engine).map((f) => `<tr class="ebwp-${f.kind}"><th scope="row">${icon(f.kind)}<span><b>${f.name}</b><small>${f.way}</small></span></th>${waves.map((w, i) => cell(w[f.kind], i)).join('')}</tr>`).join('')
  return `<div class="ebwp-card" role="dialog" aria-modal="true" aria-labelledby="ebwp-title" aria-describedby="ebwp-tip">
    <header><h2 id="ebwp-title">Scouts' report</h2><p><b>${FACTION_NAMES[from]}</b> raiders on the gate road. Numbers are the scouts' guess.</p></header>
    ${plan(new Set(foes.map((f) => f.kind)))}
    <table><thead><tr><th scope="col">Wave</th>${waves.map((_, i) => `<th scope="col"${i ? '' : ' class="ebwp-now"'}>${i + 1}</th>`).join('')}</tr></thead><tbody>${rows(false)}</tbody><tbody><tr class="ebwp-group"><th scope="rowgroup">Siege engines</th>${waves.map((_, i) => `<td${i ? '' : ' class="ebwp-now"'}></td>`).join('')}</tr>${rows(true)}</tbody></table>
    <p class="ebwp-tip" id="ebwp-tip"><b>Orders tip: ${tip.name} <kbd>${tip.key}</kbd></b> ${tip.why}</p>
    <button type="button" class="ebwp-go"><span>To the walls</span><small></small></button></div>`
}

const MODIFIERS: ReadonlySet<string> = new Set(['Shift', 'Control', 'Alt', 'Meta', 'CapsLock'])

export class Report {
  readonly root = document.createElement('div')
  private readonly city: Element
  private readonly count: HTMLElement
  private left = SHOWN
  private told = -1
  /** somebody has touched it: it stays until it is sent away */
  private read = false
  private done = false
  private shown = false

  constructor(raid: CityDefense, city: Element, s: Siblings) {
    addStyles()
    this.city = city
    const { root } = this
    root.className = 'ebwp'
    root.hidden = true
    root.style.setProperty('--foe', `#${FACTION_COLORS[RAIDERS[raid.walls.faction]].accent.toString(16).padStart(6, '0')}`)
    root.innerHTML = html(raid, forecast(s), s)
    this.count = root.querySelector<HTMLElement>('.ebwp-go small')!
    // (a press here is no look about, and no blow)
    root.addEventListener('pointerdown', (e) => {
      e.stopPropagation()
      this.read = true
    })
    root.addEventListener('wheel', () => (this.read = true), { passive: true })
    root.addEventListener('click', (e) => {
      e.stopPropagation()
      if (e.target === root || (e.target as Element).closest('.ebwp-go')) this.done = true
    })
    city.append(root)
  }

  /** Once a frame, real seconds. False: it is done with. */
  update(dt: number): boolean {
    if (!this.shown) {
      this.shown = true
      this.root.hidden = false
      this.city.classList.add('ebwp-on')
      this.root.querySelector<HTMLElement>('.ebwp-go')!.focus({ preventScroll: true })
    }
    if (!this.read) this.left -= dt
    const n = this.read ? 0 : Math.ceil(this.left)
    if (n !== this.told) {
      this.told = n
      this.count.textContent = n > 0 ? `by itself in ${n} s` : 'when you are ready'
    }
    return !this.done && this.left > 0
  }

  /** 'done': it goes, and the key was for it. 'leave': it goes, and the raid has the key (an order, a step). */
  key(e: KeyboardEvent): 'mine' | 'done' | 'leave' | 'pass' {
    if (!this.shown || e.ctrlKey || e.metaKey || e.altKey || MODIFIERS.has(e.key)) return 'pass'
    if (e.key === 'Tab') return 'mine'
    if (e.key === 'Enter' || e.key === ' ' || e.key === 'Escape') return e.repeat ? 'mine' : 'done'
    return e.repeat ? 'pass' : 'leave'
  }

  dispose(): void {
    this.root.remove()
    if (!this.shown) return
    this.city.classList.remove('ebwp-on')
    this.city.querySelector('canvas')?.focus({ preventScroll: true })
  }
}

/** Null: the raid has left the page meanwhile. */
export async function openReport(raid: CityDefense): Promise<Report | null> {
  const s = await siblings()
  const city = raid.walls.hud?.root.closest('.ebct-root')
  return city ? new Report(raid, city, s) : null
}
