// Two small helpers for building the screens.

/** An element with a class and, if given, plain text. */
export function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', text = ''): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag)
  if (cls) e.className = cls
  if (text) e.textContent = text
  return e
}

export function button(text: string, onClick: () => void, cls = ''): HTMLButtonElement {
  const b = el('button', cls, text)
  b.type = 'button'
  b.addEventListener('click', onClick)
  return b
}

export const hex = (color: number): string => `#${color.toString(16).padStart(6, '0')}`
