// What a flight says on screen: the city, its tier, what is passing by, and a way out.
import type { FactionId } from '../../core/index.ts'
import { emblemSvg } from '../../factions/picker/index.ts'
import { addStyles, paint } from './styles.ts'

export interface CaptionOptions {
  /** The page's body by default. */
  parent?: HTMLElement
  faction: FactionId
  title: string
  tier: number
  onSkip: () => void
}

export interface Caption {
  readonly root: HTMLElement
  say(line: string): void
  dispose(): void
}

export function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, text = ''): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag)
  e.className = cls
  if (text) e.textContent = text
  return e
}

export function button(cls: string, text: string, act: () => void): HTMLButtonElement {
  const b = el('button', cls, text)
  b.type = 'button'
  b.addEventListener('click', act)
  return b
}

export function createCaption(o: CaptionOptions): Caption {
  addStyles(document)
  const root = el('div', 'ebfv-caption')
  paint(root, o.faction)
  const card = el('div', 'ebfv-card')
  const mark = el('span', 'ebfv-mark')
  mark.innerHTML = emblemSvg(o.faction)
  const words = el('div', 'ebfv-words')
  const line = el('div', 'ebfv-line')
  line.setAttribute('role', 'status')
  words.append(el('div', 'ebfv-title', o.title), line)
  card.append(mark, words)
  line.textContent = `Level ${o.tier}`
  root.append(card, button('ebfv-btn ebfv-skip', 'Skip', o.onSkip))
  const parent = o.parent ?? document.body
  parent.append(root)
  return {
    root,
    say(text) {
      line.textContent = `Level ${o.tier} · ${text}`
    },
    dispose: () => root.remove(),
  }
}
