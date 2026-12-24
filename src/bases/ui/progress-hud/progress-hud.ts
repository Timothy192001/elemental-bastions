// The base's top bar: Base Gold, Elemental Essence, Cosmetic Shards, trophies and league, hero level with unspent
// Skill Points, and the ready army. It only shows what it is given; it reads no save and no wallet.
import { iconSvg } from './icons.ts'
import { addStyles } from './styles.ts'
import { PROGRESS_ITEMS, leagueColor, pointsBadge, progressCells, type ProgressHudState, type ProgressItem } from './view.ts'

export interface ProgressHudProps {
  state: ProgressHudState
  /** Makes the hero cell a button, for opening the skill tree. Without it the whole bar lets touches through. */
  onHero?: () => void
  /** Where the bar goes; the page's body by default. */
  parent?: HTMLElement
  /** No glow on a number that rises. Left out: the device's own setting. */
  reduceMotion?: boolean
}

export interface ProgressHud {
  readonly root: HTMLElement
  /** Shows new values; what is left out stays as it was. */
  update(change: Partial<ProgressHudState>): void
  setVisible(on: boolean): void
  /** Takes the bar off the page for good. */
  destroy(): void
}

const COLORS: Record<Exclude<ProgressItem, 'league'>, string> = {
  gold: '#f2c14e',
  essence: '#6fe0cf',
  shards: '#d7a6ff',
  hero: '#f3e6c8',
  army: '#ff9d6b',
}

/** The number in each cell that glows when it rises. */
const RISES: Record<ProgressItem, (s: ProgressHudState) => number> = {
  gold: (s) => s.gold,
  essence: (s) => s.essence,
  shards: (s) => s.shards,
  league: (s) => s.trophies,
  hero: (s) => s.heroLevel,
  army: (s) => s.army.ready,
}

function span(cls: string): HTMLSpanElement {
  const e = document.createElement('span')
  e.className = cls
  return e
}

export function createProgressHud(props: ProgressHudProps): ProgressHud {
  addStyles(document)
  let state = props.state

  const root = document.createElement('div')
  root.className = 'ebph-root'
  const bar = document.createElement('div')
  bar.className = 'ebph-bar'
  bar.setAttribute('role', 'group')
  bar.setAttribute('aria-label', 'Base progress')
  root.append(bar)

  const points = span('ebph-points')
  const cells = PROGRESS_ITEMS.map((item) => {
    const tappable = item === 'hero' && props.onHero !== undefined
    const cell = document.createElement(tappable ? 'button' : 'div')
    cell.className = `ebph-cell ebph-${item}`
    if (cell instanceof HTMLButtonElement) {
      cell.type = 'button'
      cell.addEventListener('click', () => props.onHero?.())
    } else {
      cell.setAttribute('role', 'img')
    }
    if (item !== 'league') cell.style.setProperty('--c', COLORS[item])
    cell.innerHTML = iconSvg(item)
    const text = span('ebph-text')
    const line = span('ebph-line')
    const value = span('ebph-value')
    const label = span('ebph-label')
    const long = span('ebph-long')
    const short = span('ebph-short')
    line.append(value)
    if (item === 'hero') line.append(points)
    label.append(long, short)
    text.append(line, label)
    cell.append(text)
    bar.append(cell)
    return { item, cell, value, long, short }
  })

  function draw(): void {
    const shown = progressCells(state)
    for (const c of cells) {
      const { value, label, short, spoken } = shown[c.item]
      c.value.textContent = value
      c.long.textContent = label
      c.short.textContent = short
      c.cell.setAttribute('aria-label', spoken)
      if (c.item === 'league') c.cell.style.setProperty('--c', leagueColor(state.league.id))
    }
    points.textContent = pointsBadge(state.skillPoints)
    points.hidden = points.textContent === ''
  }

  draw()
  ;(props.parent ?? document.body).append(root)

  return {
    root,
    update(change) {
      const before = state
      state = { ...state, ...change }
      draw()
      if (props.reduceMotion ?? matchMedia('(prefers-reduced-motion: reduce)').matches) return
      for (const c of cells) {
        if (RISES[c.item](state) <= RISES[c.item](before)) continue
        const color = getComputedStyle(c.cell).getPropertyValue('--c')
        c.value.animate([{ color, textShadow: `0 0 10px ${color}` }, {}], { duration: 700, easing: 'ease-out' })
      }
    },
    setVisible(on) {
      root.hidden = !on
    },
    destroy() {
      root.remove()
    },
  }
}
