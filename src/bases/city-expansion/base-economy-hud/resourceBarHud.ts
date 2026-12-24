// The resource pills: an icon, the number, and how full its store is. Numbers count over to a new value.
import { resourceIcon } from './icons.ts'
import { RESOURCE_IDS, pillView, type Caps, type Holdings, type ResourceId } from './rules.ts'
import { el } from './styles.ts'

const COUNT_MS = 600

export interface ResourceBar {
  /** Shows these. `count`: the numbers run over to them. */
  show(held: Readonly<Holdings>, caps: Caps, count: boolean): void
  /** Where a pill stands on the page; null while it is away. */
  place(id: ResourceId): DOMRect | null
  /** A short swell as something arrives or leaves. */
  bump(id: ResourceId): void
  destroy(): void
}

export function createResourceBar(strip: HTMLElement, colors: Readonly<Record<ResourceId, string>>): ResourceBar {
  const pills = RESOURCE_IDS.map((id) => {
    const root = el('div', `ebeh-pill ebeh-${id}`)
    root.setAttribute('role', 'img')
    root.style.setProperty('--c', colors[id])
    root.innerHTML = resourceIcon(id)
    const value = el('span', 'ebeh-value')
    const fill = el('span', 'ebeh-fill')
    fill.append(el('i', ''))
    root.append(value, fill)
    strip.append(root)
    return { id, root, value, fill, from: 0, to: 0, shown: 0, began: 0 }
  })
  const pill = (id: ResourceId) => pills[RESOURCE_IDS.indexOf(id)]
  let frame = 0

  // (by the clock, not by the frame: a page that was away comes back to the right number)
  function tick(now: number): void {
    frame = 0
    for (const p of pills) {
      if (p.shown === p.to) continue
      const k = Math.min(1, Math.max(0, (now - p.began) / COUNT_MS))
      p.shown = k >= 1 ? p.to : Math.round(p.from + (p.to - p.from) * (1 - (1 - k) ** 3))
      p.value.textContent = pillView(p.id, p.shown).value
      if (p.shown !== p.to) frame ||= requestAnimationFrame(tick)
    }
  }

  return {
    show(held, caps, count) {
      for (const p of pills) {
        const n = held[p.id]
        const was = p.root.hidden
        p.root.hidden = n === null
        if (n === null) continue
        const v = pillView(p.id, n, caps[p.id])
        p.root.setAttribute('aria-label', v.spoken)
        p.root.classList.toggle('full', v.full)
        p.fill.hidden = v.fill === null
        p.fill.style.setProperty('--fill', String(v.fill ?? 0))
        if (n === p.to && p.shown === p.to && p.value.textContent) continue
        p.to = n
        if (count && !was) {
          p.from = p.shown
          p.began = performance.now()
          frame ||= requestAnimationFrame(tick)
        } else {
          p.shown = n
          p.value.textContent = v.value
        }
      }
    },
    place(id) {
      const { root } = pill(id)
      const r = root.getBoundingClientRect()
      return r.width > 0 ? r : null
    },
    bump(id) {
      pill(id).root.animate([{ transform: 'scale(1)' }, { transform: 'scale(1.1)', offset: 0.35 }, { transform: 'scale(1)' }], { duration: 320, easing: 'ease-out' })
    },
    destroy() {
      cancelAnimationFrame(frame)
    },
  }
}
