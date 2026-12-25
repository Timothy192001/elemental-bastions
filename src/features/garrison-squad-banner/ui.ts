// The Squads button in the city and its panel. It decides nothing: live.ts is told what was pressed.
import { MOTIFS, divisionPolys, shieldOutline, svgPath, type DivisionId, type MotifId } from '../../bases/city-expansion/heraldry-editor/index.ts'
import type { FactionId } from '../../bases/core/index.ts'
import {
  CHOICES, SORT, SQUADS, choiceName, colorOf, isOpen, liveryOf, needs, nextAt, type Part, type ShapeId, type SquadId, type SquadSave,
} from './rules.ts'

function make<K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', text = ''): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag)
  if (cls) e.className = cls
  if (text) e.textContent = text
  return e
}

function button(text: string, press: () => void): HTMLButtonElement {
  const b = make('button', '', text)
  b.type = 'button'
  b.addEventListener('click', press)
  return b
}

const css = (n: number): string => `#${n.toString(16).padStart(6, '0')}`
const victories = (n: number): string => `${n} ${n === 1 ? 'victory' : 'victories'}`

type Page = 'banner' | 'shield' | 'trim'
const PAGES: Readonly<Record<Page, { name: string; parts: readonly (readonly [Part, string])[] }>> = {
  banner: { name: 'Banner', parts: [['motif', 'Emblem'], ['field', 'Cloth'], ['division', 'Pattern'], ['second', 'Pattern dye']] },
  shield: { name: 'Shield', parts: [['shape', 'Shape'], ['face', 'Face']] },
  trim: { name: 'Trim', parts: [['trim', 'Trim, thread and rim'], ['cape', 'Capes']] },
}

export interface PanelHost {
  open(): void
  close(): void
  /** the squad that is looked at now */
  look(squad: SquadId): void
  /** `wrong`: a sentence if it could not be kept. `save`: what is worn now */
  pick(squad: SquadId, part: Part, id: string): { wrong: string | null; save: SquadSave }
  plain(squad: SquadId): { wrong: string | null; save: SquadSave }
}

/** A small picture of an emblem, a pattern or a shield. */
function picture(part: Part, id: string): SVGSVGElement | null {
  const sort = SORT[part]
  if (sort === 'dye') return null
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
  svg.setAttribute('aria-hidden', 'true')
  const add = (d: string, fill: string): void => {
    const p = document.createElementNS('http://www.w3.org/2000/svg', 'path')
    p.setAttribute('d', d)
    p.setAttribute('fill', fill)
    p.setAttribute('fill-rule', 'evenodd')
    svg.append(p)
  }
  if (sort === 'motif') {
    const m = MOTIFS[id as MotifId]
    svg.setAttribute('viewBox', '-1.1 -1.1 2.2 2.2')
    add(svgPath(m.main, true), '#f3e6c8')
    add(svgPath(m.accent, true), '#8d7e5e')
  } else if (sort === 'division') {
    svg.setAttribute('viewBox', '0 0 1 1.2')
    add('M0 0H1V1.2H0Z', '#5b513f')
    add(svgPath(divisionPolys(id as DivisionId, 1, 1.2)), '#f3e6c8')
  } else {
    svg.setAttribute('viewBox', '0 0 1 1.2')
    add(svgPath([shieldOutline(id as ShapeId)]), '#f3e6c8')
  }
  return svg
}

export class SquadPanel {
  private readonly opener: HTMLButtonElement
  private readonly badge = make('b')
  private readonly layer = make('div', 'ebqb-layer')
  private readonly name = make('small')
  private readonly squads = make('div', 'ebqb-row')
  private readonly pages = make('div', 'ebqb-row')
  private readonly list = make('div', 'ebqb-list')
  private readonly plain: HTMLButtonElement
  private readonly line = make('p')
  private readonly root: HTMLElement
  private readonly faction: FactionId
  private readonly host: PanelHost
  private save: SquadSave | null = null
  private page: Page = 'banner'
  squad: SquadId = 'gate'

  constructor(root: HTMLElement, faction: FactionId, host: PanelHost) {
    this.root = root
    this.faction = faction
    this.host = host
    this.opener = button('Squads', () => host.open())
    this.opener.className = 'ebqb-open'
    this.opener.setAttribute('aria-haspopup', 'dialog')
    this.badge.hidden = true
    this.opener.append(this.badge)

    const { layer } = this
    layer.hidden = true
    layer.setAttribute('role', 'dialog')
    layer.setAttribute('aria-modal', 'true')
    layer.setAttribute('aria-label', 'Dress the garrison squads')
    const panel = make('section', 'ebqb-panel')
    const head = make('header')
    const title = make('h2', '', 'Squads')
    title.append(this.name)
    head.append(title, button('Done', () => host.close()))
    for (const s of SQUADS) {
      const b = button(s.name, () => this.turnTo(s.id))
      b.dataset.squad = s.id
      b.title = s.who
      this.squads.append(b)
    }
    for (const id of Object.keys(PAGES) as Page[]) {
      const b = button(PAGES[id].name, () => {
        this.page = id
        this.list.scrollTop = 0
        this.draw()
      })
      b.dataset.page = id
      this.pages.append(b)
    }
    for (const [e, label] of [[this.squads, 'Squad'], [this.pages, 'What to change']] as const) {
      e.setAttribute('role', 'group')
      e.setAttribute('aria-label', label)
    }
    this.plain = button('Reset', () => this.take(host.plain(this.squad), 'In the city\'s own colours'))
    this.plain.title = 'This squad in the city\'s own colours'
    this.line.setAttribute('role', 'status')
    const foot = make('div', 'ebqb-foot')
    foot.append(this.line, this.plain)
    panel.append(head, this.squads, this.pages, this.list, foot)
    layer.append(panel)

    // (a finger on these is not one that walks or looks)
    for (const e of [this.opener, layer]) for (const type of ['pointerdown', 'pointermove', 'wheel', 'click'] as const) e.addEventListener(type, (ev) => ev.stopPropagation(), { passive: true })
    root.append(this.opener, layer)
  }

  get isOpen(): boolean {
    return !this.layer.hidden
  }

  /** How many things came open since the panel was last looked at: a number on the button. */
  news(n: number): void {
    this.badge.hidden = n < 1
    this.badge.textContent = String(n)
    this.opener.setAttribute('aria-label', n < 1 ? 'Squads' : `Squads, ${n} new`)
  }

  open(name: string, save: SquadSave): void {
    this.layer.hidden = false
    this.root.classList.add('ebqb-on')
    this.show(name, save)
    this.squads.querySelector<HTMLElement>(`[data-squad="${this.squad}"]`)?.focus()
  }

  /** What is kept, as it is now. */
  show(name: string, save: SquadSave): void {
    this.name.textContent = name
    this.save = save
    this.draw()
  }

  close(): void {
    if (!this.isOpen) return
    this.layer.hidden = true
    this.root.classList.remove('ebqb-on')
    // (the keys walk again)
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur()
  }

  private turnTo(id: SquadId): void {
    this.squad = id
    this.draw(SQUADS.find((s) => s.id === id)!.who)
    this.host.look(id)
  }

  private take({ wrong, save }: { wrong: string | null; save: SquadSave }, done: string): void {
    this.save = save
    this.draw(wrong ?? done, !!wrong)
  }

  private record(): string {
    const { wins } = this.save!
    const next = nextAt(this.faction, wins)
    return `${victories(wins)}. ${next === null ? 'Everything is open.' : `More opens at ${next}.`}`
  }

  private draw(say?: string, bad = false): void {
    const { save, faction, squad, page, list } = this
    if (!save) return
    const had = this.layer.contains(document.activeElement) ? (document.activeElement as HTMLElement).dataset.pick : undefined
    const top = list.scrollTop
    for (const b of this.squads.children as HTMLCollectionOf<HTMLElement>) b.setAttribute('aria-pressed', String(b.dataset.squad === squad))
    for (const b of this.pages.children as HTMLCollectionOf<HTMLElement>) b.setAttribute('aria-pressed', String(b.dataset.page === page))
    const worn = liveryOf(save, faction, squad)
    list.replaceChildren(...PAGES[page].parts.flatMap(([part, title]) => {
      const grid = make('div', 'ebqb-grid')
      grid.setAttribute('role', 'group')
      grid.setAttribute('aria-label', title)
      const sort = SORT[part]
      // (what is open first, then by what it takes)
      const all = [...CHOICES[sort]].sort((a, b) => needs(faction, sort, a) - needs(faction, sort, b))
      grid.append(...all.map((id) => this.option(part, id, worn[part] === id, save.wins)))
      return [make('h3', '', title), grid]
    }))
    list.scrollTop = top
    this.plain.disabled = !save.picks[squad]
    this.line.textContent = say ?? this.record()
    this.line.classList.toggle('bad', bad)
    if (had) list.querySelector<HTMLElement>(`[data-pick="${had}"]`)?.focus({ preventScroll: true })
  }

  private option(part: Part, id: string, on: boolean, wins: number): HTMLButtonElement {
    const sort = SORT[part]
    const at = needs(this.faction, sort, id)
    const open = isOpen(this.faction, sort, id, wins)
    const name = choiceName(sort, id)
    const b = button('', () => {
      if (open) this.take(this.host.pick(this.squad, part, id), name)
      else this.draw(`${name} opens at ${victories(at)}: ${at - wins} more.`)
    })
    b.dataset.pick = `${part}:${id}`
    b.title = name
    b.setAttribute('aria-label', open ? name : `${name}, opens at ${victories(at)}`)
    b.setAttribute('aria-pressed', String(on))
    if (sort === 'dye') b.style.setProperty('--ebqb-c', css(colorOf(id)))
    else b.append(picture(part, id)!)
    if (!open) {
      b.setAttribute('aria-disabled', 'true')
      b.append(make('i', '', String(at)))
    }
    return b
  }

  /** While it is open the keys are the panel's: Escape closes it, and nobody walks. */
  key(e: KeyboardEvent): void {
    if (!this.isOpen) return
    e.stopImmediatePropagation()
    if (e.key === 'Escape') {
      e.preventDefault()
      this.host.close()
    } else if (e.key === 'Tab') {
      const all = [...this.layer.querySelectorAll<HTMLButtonElement>('button:not(:disabled)')].filter((b) => b.offsetParent)
      const at = all.indexOf(document.activeElement as HTMLButtonElement)
      e.preventDefault()
      all[(at + (e.shiftKey ? -1 : 1) + all.length) % all.length]?.focus()
    }
  }

  dispose(): void {
    this.close()
    this.opener.remove()
    this.layer.remove()
  }
}
