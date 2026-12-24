import { FACTION_IDS, toElement, type FactionId } from '../bases/core/index.ts'
import { isFactionId, loadBasesSave } from '../bases/factions/save/index.ts'
import { HUB_KEY } from '../hub/modes.ts'
import { portraitSvg } from './hud-art.ts'
import { keyArtSvg } from './key-art.ts'

const fromElement = (el: unknown) => FACTION_IDS.find(f => toElement(f) === el)

function savedFaction() {
  const base = loadBasesSave().faction
  if (base) return base
  // readChoice supplies a default even on first launch. Leave the splash alone then.
  try {
    return fromElement(JSON.parse(localStorage.getItem(HUB_KEY) ?? 'null')?.el)
  } catch {
    return undefined
  }
}

// A standalone image keeps the gradients private even when baseLoad clones #boot.
// Decode offscreen so an invalid or superseded image can never cover the fallback.
const sources = new Map<FactionId, string>()
function backdrop(host: HTMLElement) {
  const layer = document.createElement('div')
  layer.className = 'eb-art-land'
  layer.setAttribute('aria-hidden', 'true')
  if (!host.matches('.ebl-stage')) {
    const splash = document.querySelector('#boot picture')
    if (splash) layer.append(splash.cloneNode(true))
  }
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

export function bootBackdrop() {
  const stage = document.querySelector<HTMLElement>('#boot .ebl-stage')
  if (!stage) return () => {}
  const show = backdrop(stage)
  void show(savedFaction())
  // Match setup can override the hub. showMatchLoad writes "mode · Faction".
  const kicker = document.querySelector('#boot .ebl-kicker')
  if (kicker) new MutationObserver(() => {
    const name = kicker.textContent?.split(' · ').pop()?.toLowerCase()
    void show(isFactionId(name) ? name : undefined)
  }).observe(kicker, { childList: true })
  return show
}

export function decorateHub(hub: HTMLElement, boot: ReturnType<typeof bootBackdrop>) {
  const group = hub.querySelector('.ebhub-els')!
  const show = backdrop(hub)
  for (const button of group.querySelectorAll<HTMLElement>('button')) {
    const faction = fromElement(button.dataset.el)
    if (faction) button.insertAdjacentHTML('afterbegin', portraitSvg(faction))
  }
  const selected = () => fromElement(group.querySelector<HTMLElement>('[aria-checked=true]')?.dataset.el)
  void show(selected())
  new MutationObserver(() => {
    const f = selected()
    void show(f)
    void boot(f)
  }).observe(group, { subtree: true, attributeFilter: ['aria-checked'] })
}

export function decoratePicker(root: HTMLElement, boot: ReturnType<typeof bootBackdrop>) {
  const show = backdrop(root)
  const update = () => {
    if (root.hidden) {
      void boot(savedFaction())
      return
    }
    const f = root.querySelector<HTMLElement>('.ebfp-card[aria-checked=true]')?.dataset.faction
    const faction = isFactionId(f) ? f : undefined
    void show(faction)
    void boot(faction)
  }
  const watch = new MutationObserver(update)
  watch.observe(root, { attributeFilter: ['hidden'] })
  watch.observe(root.querySelector('.ebfp-cards')!, {
    subtree: true, attributeFilter: ['aria-checked'],
  })
  update()
}

export function decorateOutpost(stage: HTMLElement) {
  // The city can be entered synchronously from the picker, before the hub repaints.
  stage.querySelector('.eb-art-land')?.remove()
  void backdrop(stage)(savedFaction())
}
