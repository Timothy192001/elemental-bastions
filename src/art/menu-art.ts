import './artwork.css'
import { structures, type Structure } from '../bases/integration/city-details/construction.ts'
import { buildingSvg } from './buildings.ts'
import { stampSvg } from './faction-crests.ts'
import { bannerSvg, cornerSvg } from './heraldry.ts'
import { modeSvg } from './mode-scenes.ts'
import { bootBackdrop, decorateHub, decorateOutpost, decoratePicker } from './backdrops.ts'
import { abilitySvg, type Ability } from './hud-art.ts'

function decorateControls() {
  const touch = document.getElementById('touch')!
  const actions: Record<string, Ability> = {
    attack: 'strike', block: 'guard', dodge: 'dodge', jump: 'flip',
    art: 'cast', art2: 'cast', dash: 'dash',
  }
  for (const [key, action] of Object.entries(actions)) {
    const button = touch.querySelector(`#pad #btn-${key}`)
    if (!button) continue
    button.insertAdjacentHTML('afterbegin', abilitySvg(action))
    // The game assigns textContent on kit and vehicle changes. Reuse the SVG,
    // leaving the button, its gesture handlers and the new text in place.
    const icon = button.firstElementChild!
    new MutationObserver(() => {
      if (!button.contains(icon)) button.prepend(icon)
    }).observe(button, { childList: true })
  }
  onChild(touch, '#ebb-heavy', b => b.insertAdjacentHTML('afterbegin', abilitySvg('heavy')))
  onChild(document.getElementById('hud')!, '.ebsg-root', hud => {
    const mark = hud.querySelector('.ebsg-order svg')
    if (mark) mark.outerHTML = abilitySvg('orders')
  })
}

function decorateModes(menu: Element) {
  for (const card of menu.querySelectorAll<HTMLButtonElement>(
    '.choice[data-mode], .ebhub-mode[data-mode], .ebmn-games [data-act^="classic-"]',
  )) {
    if (card.querySelector('.eb-art-scene')) continue
    const mode = card.dataset.mode ?? card.dataset.act!.slice('classic-'.length)
    card.insertAdjacentHTML('afterbegin', modeSvg(mode))
  }
}

function decorateBuilder(panel: HTMLElement) {
  const select = panel.querySelector('select')!
  const preview = document.createElement('i')
  preview.setAttribute('aria-hidden', 'true')
  preview.className = 'eb-art-model'
  select.parentElement!.prepend(preview)

  // BuildHud repaints all six accessible labels after every selection or edit.
  // Only observe those labels, so inserting an illustration never triggers a repaint.
  const plots = panel.querySelectorAll<HTMLButtonElement>('.ebct-plots button')
  const kinds = Object.keys(structures) as Structure[]
  function paint() {
    for (const plot of plots) {
      const [, name, level] = plot.getAttribute('aria-label')?.split(' · ') ?? []
      const built = kinds.find(k => structures[k] === name)
      if (plot.dataset.model !== built) {
        plot.querySelector('svg')?.remove()
        if (built) {
          plot.dataset.model = built
          plot.insertAdjacentHTML('afterbegin', buildingSvg(built))
        } else delete plot.dataset.model
      }
      if (plot.getAttribute('aria-pressed') !== 'true') continue
      const kind = built ?? kinds.find(k => k === select.value)
      if (!kind) continue
      if (preview.dataset.model !== kind) {
        preview.dataset.model = kind
        preview.innerHTML = buildingSvg(kind)
      }
      preview.dataset.tier = level === 'Lv 3' ? 'III' : level === 'Lv 2' ? 'II' : 'I'
    }
  }
  new MutationObserver(paint).observe(panel.querySelector('.ebct-plots')!, {
    subtree: true, attributes: true, attributeFilter: ['aria-label', 'aria-pressed'],
  })
  select.addEventListener('change', paint)
  paint()
}

// The city root mounts before its world has loaded. Watch only direct children
// at each step, leaving per-frame HUD, pin and canvas updates alone.
function onChild(parent: Element, selector: string, mount: (el: HTMLElement) => void) {
  const visit = (node: Node) => {
    if (node instanceof HTMLElement && node.matches(selector)) mount(node)
  }
  new MutationObserver(records => {
    for (const record of records) record.addedNodes.forEach(visit)
  }).observe(parent, { childList: true })
  Array.from(parent.children).forEach(visit)
}

export function initArtwork() {
  for (const f of ['flame', 'tide', 'stone', 'gale'] as const) {
    const stamp = document.querySelector(`#boot [data-crest="${f}" i]`)
    if (stamp) stamp.innerHTML = stampSvg(f)
  }
  const menu = document.getElementById('menu')!
  const boot = bootBackdrop()
  onChild(menu, '.ebhub', hub => decorateHub(hub, boot))
  onChild(document.body, '.ebfp-root', picker => decoratePicker(picker, boot))
  decorateControls()
  const update = () => decorateModes(menu)
  const cards = new MutationObserver(update)
  cards.observe(menu, { childList: true })
  cards.observe(document.getElementById('choices')!, { childList: true })
  update()

  onChild(document.body, '.ebct-root', root => {
    root.querySelector('.ebct-top [data-do="build"]')?.insertAdjacentHTML('afterbegin', abilitySvg('build'))
    const stage = root.querySelector<HTMLElement>('.ebl-stage')
    if (stage) decorateOutpost(stage)
    onChild(root, '.ebct-builder', decorateBuilder)
  })
  document.querySelector('#end .sheet')?.insertAdjacentHTML('afterbegin', cornerSvg.repeat(2) + bannerSvg())

  // Wave titles share the countdown node. Preserve the game's text and pop animation.
  for (const id of ['ebf-count', 'hint']) {
    const line = document.getElementById(id)!
    new MutationObserver(() => {
      line.classList.toggle('eb-art-wave', /^Wave [0-9]+/.test(line.textContent ?? ''))
    }).observe(line, { childList: true })
  }
}
