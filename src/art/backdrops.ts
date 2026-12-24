import { FACTION_IDS, toElement, type FactionId } from '../bases/core/index.ts'
import { isFactionId } from '../bases/factions/save/index.ts'
import { portraitSvg } from './hud-art.ts'
import { keyArtSvg } from './key-art.ts'

const fromElement = (el: unknown) => FACTION_IDS.find(f => toElement(f) === el)

// Keep faction illustrations local to the picker. Boot and the title have their own photography.
const sources = new Map<FactionId, string>()
function backdrop(host: HTMLElement) {
  const layer = document.createElement('div')
  layer.className = 'eb-art-land'
  layer.setAttribute('aria-hidden', 'true')
  host.append(layer)
  let wanted: FactionId | undefined
  let current: HTMLImageElement | undefined
  let revision = 0
  return async (faction?: FactionId) => {
    if (wanted === faction) return
    wanted = faction
    const request = ++revision
    let next: HTMLImageElement | undefined
    if (faction) {
      try {
        let url = sources.get(faction)
        if (!url) {
          url = 'data:image/svg+xml,' + encodeURIComponent(keyArtSvg(faction))
          sources.set(faction, url)
        }
        next = new Image()
        next.alt = ''
        next.src = url
        await next.decode()
      } catch {
        next = undefined
      }
      if (request !== revision || !host.isConnected) return
      if (!next) wanted = undefined
    }
    const previous = current
    current = next
    if (next) layer.append(next)
    const fade = next ?? previous
    if (fade?.animate && !matchMedia('(prefers-reduced-motion: reduce)').matches && !host.closest('.ebfp-still')) {
      const animation = fade.animate({ opacity: next ? [0, 1] : [1, 0] }, 340)
      await animation.finished.catch(() => {})
    }
    previous?.remove()
  }
}

export function decorateHub(hub: HTMLElement) {
  const group = hub.querySelector('.ebhub-els')!
  for (const button of group.querySelectorAll<HTMLElement>('button')) {
    const faction = fromElement(button.dataset.el)
    if (faction) button.insertAdjacentHTML('afterbegin', portraitSvg(faction))
  }
}

export function decoratePicker(root: HTMLElement) {
  const show = backdrop(root)
  const update = () => {
    if (root.hidden) return
    const f = root.querySelector<HTMLElement>('.ebfp-card[aria-checked=true]')?.dataset.faction
    const faction = isFactionId(f) ? f : undefined
    void show(faction)
  }
  const watch = new MutationObserver(update)
  watch.observe(root, { attributeFilter: ['hidden'] })
  watch.observe(root.querySelector('.ebfp-cards')!, {
    subtree: true, attributeFilter: ['aria-checked'],
  })
  update()
}
