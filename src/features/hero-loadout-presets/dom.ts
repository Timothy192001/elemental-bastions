import type { FactionId } from '../../bases/core/index.ts'
import { shownColor } from '../../bases/city-expansion/hero-outfit-wardrobe/index.ts'
import type { Loadout } from './rules.ts'

export function make<K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', text = ''): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag)
  if (cls) e.className = cls
  if (text) e.textContent = text
  return e
}

export function button(cls: string, text: string, press: () => void): HTMLButtonElement {
  const b = make('button', cls, text)
  b.type = 'button'
  b.addEventListener('click', press)
  return b
}

/** Robe, sash and trim at a glance. */
export function trio(f: FactionId, l: Loadout): HTMLElement {
  const box = make('span', 'ebhl-trio')
  for (const part of ['fabric', 'sash', 'metal'] as const) {
    const i = make('i')
    i.style.setProperty('--dye', `#${shownColor(f, part, l.outfit[part]).toString(16).padStart(6, '0')}`)
    box.append(i)
  }
  return box
}
